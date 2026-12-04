import test from 'node:test';
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
import http from 'node:http';
import {gunzipSync,brotliDecompressSync} from 'node:zlib';
import {createWorldV1Server} from '../world-v1-server.mjs';
import {getWorldSurface,resolveWorldStep} from '../src/world-v1/game-rules.js';
import {getRideSeatPose,worldPathLength,worldDistance} from '../src/world-v1/game-rules.js';
import {getWorldEnvironment} from '../src/world-v1/environment.js';
import fs from 'node:fs';
async function connect(port,room,name,options={}){const ws=new WebSocket(`ws://127.0.0.1:${port}/ws`),messages=[];ws.on('message',b=>messages.push(JSON.parse(b)));await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});const wait=async predicate=>{const deadline=Date.now()+3000;while(Date.now()<deadline){const value=messages.find(predicate);if(value)return value;await new Promise(r=>setTimeout(r,10));}throw new Error('Timed out: '+JSON.stringify(messages.slice(-3)));};ws.send(JSON.stringify({type:'join',room,name,...options}));return{ws,messages,wait,welcome:await wait(m=>m.type==='welcome'),send:m=>ws.send(JSON.stringify(m))};}
test('two real WebSocket clients share authoritative clock/actions, host controls, room isolation and safe HTTP',async t=>{
  let time=1.79e9;const app=await createWorldV1Server({port:0,host:'127.0.0.1',now:()=>time});t.after(()=>app.close());const a=await connect(app.port,'test','Alice'),b=await connect(app.port,'test','Bob'),other=await connect(app.port,'other','Other');
  assert.equal(a.welcome.hostId,a.welcome.id);assert.equal(b.welcome.players.length,2);assert.equal(other.welcome.players.length,1);assert.equal(b.welcome.time,time);
  const api=await(await fetch(`http://127.0.0.1:${app.port}/api/world`)).json();assert.ok(api.worldColliders.length>1000);assert.ok(api.walkSurfaces.length);assert.ok(api.npcs.some(n=>n.id==='sky-host'));assert.ok(api.limits.roomCapacity===50);
  for(const url of ['/server.mjs','/AGENTS.md','/assets/park/crafted-entrance.glb','/node_modules/three/package.json','/src/%2e%2e/package.json','/vendor/three/build/%2e%2e/%2e%2e/package.json'])assert.equal((await fetch(`http://127.0.0.1:${app.port}${url}`)).status,404,url);
  assert.equal((await fetch(`http://127.0.0.1:${app.port}/src/world-v1/game-rules.js`)).status,200);assert.equal((await fetch(`http://127.0.0.1:${app.port}/vendor/three/build/three.module.js`)).status,200);
  b.send({type:'host',action:'night'});await b.wait(m=>m.type==='notice'&&m.message.includes('主持'));a.send({type:'host',action:'night'});await a.wait(m=>m.type==='state'&&m.dayMode==='night'&&m.timeMode==='night');
  const initial=a.welcome.players.find(p=>p.id===a.welcome.id).position;
  a.send({type:'input',seq:10,forward:1,strafe:0,lift:0,yaw:.5,pitch:.2,sprint:false});await new Promise(r=>setTimeout(r,20));time+=.05;app.tick();const state=await b.wait(m=>m.type==='state'&&m.time===time);const self=state.players.find(p=>p.id===a.welcome.id);assert.ok(self.position.z<initial.z-.1);assert.equal(self.lastSeq,10);
  a.send({type:'action',kind:'cast',element:'fire',direction:{x:0,y:0,z:-1},startAt:0,effectAt:0});const action=await b.wait(m=>m.type==='action'&&m.playerId===a.welcome.id);assert.equal(action.action.startAt,time);assert.ok(action.action.effectAt>time+.5);assert.ok(action.action.endAt>action.action.recoverAt);
  a.send({type:'host',action:'fireworks'});const show=await b.wait(m=>m.type==='state'&&m.fireworks?.id?.startsWith('host:'));assert.equal(show.fireworks.startAt,time+3);assert.equal(typeof show.fireworks.seed,'number');assert.equal(other.messages.some(m=>m.type==='action'),false);
  a.send({type:'input',seq:11,forward:1,strafe:0,lift:0,yaw:1,pitch:.3,sprint:false});await new Promise(r=>setTimeout(r,20));time+=.05;app.tick();const turned=await b.wait(m=>m.type==='state'&&m.time===time);assert.equal(turned.players.find(p=>p.id===a.welcome.id).yaw,1);
  a.ws.close();await b.wait(m=>m.type==='state'&&m.hostId===b.welcome.id);b.ws.close();other.ws.close();
});
test('main park room admits fifty real sockets and invalid controls do not authorize movement',async t=>{
  const app=await createWorldV1Server({port:0,host:'127.0.0.1',parkScope:'main',walletDb:':memory:'});t.after(()=>app.close());const clients=[];for(let i=0;i<50;i++)clients.push(await connect(app.port,'full','P'+i,{aoi:1}));const denied=new WebSocket(`ws://127.0.0.1:${app.port}/ws`);await new Promise(r=>denied.once('open',r));const rejection=new Promise(r=>denied.once('message',b=>r(JSON.parse(b))));denied.send(JSON.stringify({type:'join',room:'full',name:'Overflow'}));assert.ok((await rejection).message.includes('50'));
  const full=clients.at(-1);
  assert.equal(full.welcome.playerCount,50);
  assert.equal(full.welcome.roster.length,50);
  assert.equal(full.welcome.players.length,50);
  assert.deepEqual(full.welcome.aoi,{});
  assert.match(full.ws.extensions,/permessage-deflate/);
  const host=clients[0];
  const distant=app.rooms.get('full').players.get(full.welcome.id);
  distant.position={x:0,y:50,z:-170};
  distant.mode='fly';
  app.tick();
  const removal=await host.wait(m=>m.type==='state'&&m.aoi?.removed?.includes(distant.id));
  assert.equal(removal.playerCount,50);
  assert.ok(!removal.players.some(p=>p.id===distant.id));
  const far=await full.wait(m=>m.type==='state'&&m.aoi?.removed?.includes(host.welcome.id));
  assert.equal(far.hostId,host.welcome.id);
  assert.equal(far.selfId,distant.id);
  assert.equal(far.isHost,false);
  assert.equal(far.players.length,1);
  const c=clients[0];c.send({type:'input',seq:99,forward:999,strafe:0,lift:0,yaw:0,pitch:0,sprint:false,position:{x:500,y:140,z:-900}});await c.wait(m=>m.type==='notice'&&m.message.includes('输入'));assert.ok(app.rooms.get('full').players.get(c.welcome.id).position.x<10);for(const q of clients)q.ws.close();denied.close();
});
test('authoritative timed fishing settles success and map travel is trusted, delayed and cancellable',async t=>{
  let time=1.79e9;const app=await createWorldV1Server({port:0,host:'127.0.0.1',now:()=>time});t.after(()=>app.close());const c=await connect(app.port,'services','Fisher'),room=app.rooms.get('services'),p=room.players.get(c.welcome.id);
  const serviceCatalog=await fetch(`http://127.0.0.1:${app.port}/api/world`).then(r=>r.json()),fisher=serviceCatalog.npcs.find(n=>n.id==='moon-fisher');assert.ok(fisher,'Actual authored fishing station must exist');p.position={...fisher.position};
  c.send({type:'interact',npcId:'moon-fisher',choice:'fish-cast'});const cast=await c.wait(m=>m.type==='action'&&m.action.kind==='fishing-cast');assert.ok(Math.abs(cast.action.recoverAt-cast.action.effectAt-.85)<.00001);const fishing=room.players.get(p.id).fishing;assert.deepEqual(fishing.origin,p.position);assert.equal(fishing.releaseAt,cast.action.effectAt);
  time=fishing.biteAt+.2;app.tick();c.send({type:'interact',npcId:'moon-fisher',choice:'fish-reel'});const reel=await c.wait(m=>m.type==='action'&&m.action.kind==='fishing-reel');assert.equal(reel.action.success,true);time=reel.action.endAt+.1;app.tick();assert.equal(room.players.get(p.id).quest.fish,1);
  const api=await(await fetch(`http://127.0.0.1:${app.port}/api/world`)).json(),env=getWorldEnvironment({colliders:api.worldColliders,walkSurfaces:api.walkSurfaces,dayColliders:api.dayColliders,nightColliders:api.nightColliders,dayWalkSurfaces:api.dayWalkSurfaces,nightWalkSurfaces:api.nightWalkSurfaces},c.welcome.dayMode);
  const beforeTravelY=room.players.get(p.id).position.y;c.send({type:'travel',destination:'sky',position:{x:0,y:999,z:0}});const travel=await c.wait(m=>m.type==='action'&&m.action.kind==='zone-transit');const landing=travel.action.target;assert.ok(Math.abs(landing.y-100)<.05);assert.equal(landing.y,getWorldSurface(landing,env).height);assert.ok(travel.action.recoverAt-travel.action.startAt>=5);time=travel.action.startAt+2;app.tick();assert.equal(room.players.get(p.id).position.y,beforeTravelY);
  c.send({type:'cancel'});await c.wait(m=>m.type==='notice'&&m.message.includes('取消'));assert.equal(room.players.get(p.id).action,null);
  c.send({type:'travel',destination:'sky'});await new Promise(r=>setTimeout(r,20));const pending=room.players.get(p.id).action;time=pending.endAt+.2;app.tick();const arrived=room.players.get(p.id);assert.deepEqual(arrived.position,pending.target);assert.equal(arrived.mode,'walk');assert.equal(arrived.fishing,null);assert.ok(arrived.travelEpoch===1);c.ws.close();
});
test('six real clients start 3v3, a travelling fireball scores only on arrival and roster changes end the match',async t=>{
  let time=1.79e9;const app=await createWorldV1Server({port:0,host:'127.0.0.1',now:()=>time});t.after(()=>app.close());const clients=[];for(let i=0;i<6;i++)clients.push(await connect(app.port,'arena','F'+i));const room=app.rooms.get('arena');
  for(const c of clients){const p=room.players.get(c.welcome.id);p.position={x:-224,y:getWorldSurface({x:-224,y:10,z:-675}).height,z:-675};c.send({type:'interact',npcId:'academy-arena',choice:'arena-join'});await new Promise(r=>setTimeout(r,10));}
  assert.equal(room.arena.phase,'running');assert.equal(room.players.get(clients[0].welcome.id).arena.team,0);assert.equal(room.players.get(clients[3].welcome.id).arena.team,1);time=room.arena.startAt+.1;app.tick();
  const a=room.players.get(clients[0].welcome.id),b=room.players.get(clients[3].welcome.id);a.position={x:-285,y:getWorldSurface({x:-285,y:10,z:-675}).height,z:-675};b.position={x:-285,y:getWorldSurface({x:-285,y:10,z:-680}).height,z:-680};a.velocity={x:0,y:0,z:0};b.velocity={x:0,y:0,z:0};a.yaw=0;a.pitch=Math.atan2(b.position.y+.9-a.position.y-1.3,5);b.arena.hp=20;
  clients[0].send({type:'action',kind:'cast',element:'fire',direction:{x:0,y:0,z:-1}});await clients[0].wait(m=>m.type==='action'&&m.action.element==='fire');time+=.6;app.tick();assert.equal(room.arena.scores[0],0);assert.equal(room.players.get(b.id).arena.hp,20);time+=.25;app.tick();assert.equal(room.arena.scores[0],1);assert.equal(room.players.get(b.id).arena.hp,0);
  // The public map exit is also the escape from an instance; no arbitrary coords.
  clients[0].send({type:'travel',destination:'entry'});await new Promise(r=>setTimeout(r,20));assert.equal(room.arena.phase,'waiting');for(const p of room.players.values())assert.equal(p.arena,null);for(const c of clients)c.ws.close();
});
test('world API gzip is negotiated with exact transferred lengths and a working identity response',async t=>{
  const app=await createWorldV1Server({port:0,host:'127.0.0.1'});t.after(()=>app.close());const request=encoding=>new Promise((resolve,reject)=>{http.get({hostname:'127.0.0.1',port:app.port,path:'/api/world',headers:{'Accept-Encoding':encoding}},res=>{const chunks=[];res.on('data',b=>chunks.push(b));res.on('end',()=>resolve({headers:res.headers,body:Buffer.concat(chunks)}));res.on('error',reject);}).on('error',reject);});
  const gz=await request('gzip'),br=await request('br, gzip;q=1'),plain=await request('gzip;q=0, identity');assert.equal(gz.headers['content-encoding'],'gzip');assert.equal(br.headers['content-encoding'],'br');assert.equal(gz.headers.vary,'Accept-Encoding');assert.equal(Number(gz.headers['content-length']),gz.body.length);assert.equal(Number(br.headers['content-length']),br.body.length);assert.equal(plain.headers['content-encoding'],undefined);assert.equal(Number(plain.headers['content-length']),plain.body.length);assert.ok(brotliDecompressSync(br.body).equals(plain.body));const decoded=JSON.parse(gunzipSync(gz.body)),original=JSON.parse(plain.body);assert.deepEqual(decoded.worldColliders,original.worldColliders);assert.ok(decoded.rideDefs.ferris?.seats?.length||Object.keys(decoded.rideDefs).length===0);assert.ok(gz.body.length<plain.body.length*.5);t.diagnostic(`API transfer: Brotli ${br.body.length} bytes, gzip ${gz.body.length} bytes, identity ${plain.body.length} bytes`);
});
test('four actual Blender ride tables drive full walk, sit, native cycle, stand and exit authority',async t=>{
  const frozen=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/rides/layout.json',import.meta.url))).rides;let time=1.79e9;const app=await createWorldV1Server({port:0,host:'127.0.0.1',now:()=>time});t.after(()=>app.close());const defs=(await fetch(`http://127.0.0.1:${app.port}/api/world`).then(r=>r.json())).rideDefs;assert.equal(Object.keys(defs).length,4);const c=await connect(app.port,'rides','Rider'),room=app.rooms.get('rides');
  for(const[id,def]of Object.entries(defs)){
    assert.ok(def.boarding?.path?.length>2);let p=room.players.get(c.welcome.id);p.position={...frozen[id].boarding.entrance};p.action=null;p.ride=null;p.mode='walk';p.giantUntil=0;
    // A real visitor can wait for any number of ticks before the ticket reply.
    // Settle on the finished paving deliberately instead of racing the timer.
    time+=.05;app.tick();p=room.players.get(p.id);assert.deepEqual(p.position,def.boarding.entrance);
    c.send({type:'interact',npcId:'ride:'+id,choice:'ride-board'});await c.wait(m=>m.type==='action'&&m.action.kind==='ride-board'&&m.action.startAt>=time);p=room.players.get(p.id);const ride=structuredClone(p.ride),pose=getRideSeatPose(def,ride.seatIndex,0),end=ride.path.at(-1);assert.ok(def.boarding.boardableSeatIndices.includes(ride.seatIndex));assert.ok(Math.abs(ride.sitAt-ride.boardAt-worldPathLength(ride.path)/3)<.00001);assert.equal(p.action.effectAt,ride.sitAt);assert.equal(p.action.recoverAt,ride.readyAt);assert.ok(ride.startAt>=ride.readyAt+.999);
    time=ride.boardAt+.3;app.tick();p=room.players.get(p.id);assert.ok(worldDistance(p.position,def.boarding.entrance)<=.901);assert.ok(Math.hypot(p.velocity.x,p.velocity.y,p.velocity.z)<=3.001);
    time=ride.sitAt;app.tick();p=room.players.get(p.id);assert.equal(p.ride.phase,'boarding');assert.ok(worldDistance(p.position,end)<.00001);
    time=ride.sitAt+.4;app.tick();p=room.players.get(p.id);const midpoint={x:(end.x+pose.position.x)/2,y:(end.y+pose.position.y)/2,z:(end.z+pose.position.z)/2};assert.ok(worldDistance(p.position,midpoint)<.00001);
    time=ride.readyAt+.001;app.tick();p=room.players.get(p.id);assert.equal(p.ride.phase,'seated');assert.ok(worldDistance(p.position,pose.position)<.00001);
    time=ride.startAt+def.duration*.5;app.tick();p=room.players.get(p.id);assert.equal(room.rides[id].phase,'running');assert.ok(worldDistance(p.position,getRideSeatPose(def,ride.seatIndex,def.duration*.5).position)<.00001);
    time=ride.startAt+def.duration+.001;app.tick();p=room.players.get(p.id);assert.equal(p.ride.phase,'exiting');const exit=structuredClone(p.ride);time=exit.standStartAt+.35;app.tick();p=room.players.get(p.id);assert.ok(worldDistance(p.position,{x:(exit.exitOrigin.x+exit.exitPath[0].x)/2,y:(exit.exitOrigin.y+exit.exitPath[0].y)/2,z:(exit.exitOrigin.z+exit.exitPath[0].z)/2})<.00001);
    time=exit.exitAt+.2;app.tick();p=room.players.get(p.id);assert.ok(worldDistance(p.position,exit.exitPath[0])<=.601);time=exit.exitEndAt+.001;app.tick();p=room.players.get(p.id);assert.equal(p.ride,null);assert.equal(room.rides[id].phase,'idle');assert.equal(p.action,null);assert.ok(worldDistance(p.position,exit.exitPath.at(-1))<.00001);t.diagnostic(`${id}: ${def.duration}s native cycle; ${ride.sitAt-ride.boardAt}s actual boarding path; initial seat ${ride.seatIndex}`);time+=1;
  }c.ws.close();
});
test('authored ride solids and supports join shared physics while queue endpoints and frozen routes remain clear',async t=>{
  const frozen=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/rides/layout.json',import.meta.url))).rides,app=await createWorldV1Server({port:0,host:'127.0.0.1'});t.after(()=>app.close());const catalog=await fetch(`http://127.0.0.1:${app.port}/api/world`).then(r=>r.json()),environment={colliders:catalog.worldColliders,walkSurfaces:catalog.walkSurfaces,dayColliders:catalog.dayColliders,nightColliders:catalog.nightColliders,dayWalkSurfaces:catalog.dayWalkSurfaces,nightWalkSurfaces:catalog.nightWalkSurfaces};
  const solidIds=new Set(catalog.worldColliders.map(c=>c.id)),surfaceIds=new Set(catalog.walkSurfaces.map(s=>s.id));
  const rideSolids=Object.values(frozen).flatMap(r=>r.staticColliders??[]),rideFloors=Object.values(frozen).flatMap(r=>r.walkSurfaces??[]);
  assert.equal(rideSolids.length,188);assert.equal(rideFloors.length,58);
  for(const c of rideSolids)assert.ok(solidIds.has(c.id),'registered ride solid '+c.id);
  for(const s of rideFloors)assert.ok(surfaceIds.has(s.id),'registered ride floor '+s.id);
  const guardId='ride:pirate:Pirate_loading_platform_guard_picket',from={x:266.72198486328125,y:6.980000305175781,z:-221.4499969482422},to={x:267.77801513671875,y:from.y,z:from.z};
  for(const phase of ['day','night'])assert.equal(resolveWorldStep(from,to,{...getWorldEnvironment(environment,phase),mode:'fly'}).reason,guardId,phase+' physical pirate guard blocks crossing');
  const point=(actual,raw,label)=>{assert.equal(actual.x,raw.x,label+' x');assert.equal(actual.z,raw.z,label+' z');assert.ok(actual.y>=raw.y&&actual.y-raw.y<=.16,label+' only shallow paving projection');};
  const route=(actual,raw,label)=>{assert.equal(actual.length,raw.length,label+' waypoint count');actual.forEach((p,i)=>point(p,raw[i],label+' '+i));};
  for(const[id,raw]of Object.entries(frozen)){
    // Compare the JSON wire representation: JSON.stringify canonically sends
    // Blender's negative zero as zero, without changing any actual transform.
    const {boarding:b,...ride}=catalog.rideDefs[id],{boarding:rb,...frozenRide}=raw;assert.ok(JSON.stringify(ride)===JSON.stringify(frozenRide),id+' frozen seats, eyes, geometry and animation');
    const {entrance,exit,path,exitPath,paths,exitPaths,...details}=b,{entrance:re,exit:rx,path:rp,exitPath:rxp,paths:rps,exitPaths:rxps,...rawDetails}=rb;assert.deepEqual(details,rawDetails,id+' seating targets and boarding rules');point(entrance,re,id+' entrance');point(exit,rx,id+' exit');route(path,rp,id+' path');route(exitPath,rxp,id+' exit path');
    for(const [name,actual,original]of [['seat paths',paths,rps],['seat exit paths',exitPaths,rxps]]){assert.deepEqual(Object.keys(actual??{}),Object.keys(original??{}),id+' '+name);for(const key of Object.keys(original??{}))route(actual[key],original[key],id+' '+name+' '+key);}
    assert.deepEqual(entrance,path[0],id+' entrance and boarding path share finished floor');
    for(const phase of ['day','night']){const env=getWorldEnvironment(environment,phase);assert.equal(getWorldSurface(entrance,env).height,entrance.y,id+' '+phase+' support');for(const [name,p]of [['entrance',entrance],['exit',exit],['exit route end',exitPath.at(-1)]])assert.equal(resolveWorldStep(p,p,env).blocked,false,id+' '+phase+' clear '+name);}
  }
});
test('multiple carousel seats share departure only after full sitting and exit by their own authored route',async t=>{
  const def=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/rides/layout.json',import.meta.url))).rides.carousel;let time=1.79e9;const app=await createWorldV1Server({port:0,host:'127.0.0.1',now:()=>time});t.after(()=>app.close());const clients=[await connect(app.port,'multi-ride','A'),await connect(app.port,'multi-ride','B')],room=app.rooms.get('multi-ride');
  for(const c of clients){const p=room.players.get(c.welcome.id);p.position={...def.boarding.entrance};c.send({type:'interact',npcId:'ride:carousel',choice:'ride-board'});await c.wait(m=>m.type==='action'&&m.playerId===p.id&&m.action.kind==='ride-board');}
  const players=clients.map(c=>room.players.get(c.welcome.id));assert.deepEqual(players.map(p=>p.ride.seatIndex),[0,1]);assert.equal(players[0].ride.startAt,players[1].ride.startAt);for(const p of players)assert.ok(p.ride.startAt>=p.ride.readyAt+1-.00001);
  time=players[0].ride.startAt+def.duration+.01;app.tick();app.tick();for(const c of clients){const p=room.players.get(c.welcome.id),r=p.ride;assert.equal(r.phase,'exiting');assert.ok(worldDistance(r.exitOrigin,r.exitPath[0])<1.5);assert.deepEqual(r.exitPath[0],def.boarding.paths[r.seatIndex].at(-1));c.ws.close();}
});
test('trusted ride map destinations land safely beside frozen Blender entrances within ticket interaction range',async t=>{
  const defs=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/rides/layout.json',import.meta.url))).rides;let time=1.79e9;const app=await createWorldV1Server({port:0,host:'127.0.0.1',now:()=>time});t.after(()=>app.close());const catalog=await fetch(`http://127.0.0.1:${app.port}/api/world`).then(r=>r.json()),environment={colliders:catalog.worldColliders,walkSurfaces:catalog.walkSurfaces};const c=await connect(app.port,'ride-map','Visitor'),room=app.rooms.get('ride-map');
  for(const[id,def]of Object.entries(defs)){
    const before=room.players.get(c.welcome.id);before.position={x:100,y:110,z:-820};before.mode='fly';before.fishing={phase:'waiting'};before.action={id:'previous',kind:'element-fire',startAt:time,effectAt:time+1,recoverAt:time+2,endAt:time+3};
    c.send({type:'travel',destination:'ride:'+id,position:{x:500,y:999,z:-900}});const message=await c.wait(m=>m.type==='action'&&m.action.kind==='zone-transit'&&m.action.zoneId==='ride:'+id);const a=message.action;assert.equal(a.startAt,time);assert.equal(a.effectAt,time+3);assert.equal(a.recoverAt,time+5);const distance=worldDistance(a.target,def.boarding.entrance);assert.ok(distance>=1.2&&distance<=2.2);assert.equal(getWorldSurface(a.target,environment).height,a.target.y);assert.equal(resolveWorldStep(a.target,a.target,environment).blocked,false);assert.equal(room.players.get(before.id).fishing,null);t.diagnostic(`${id} safe landing ${JSON.stringify(a.target)}; ${distance.toFixed(3)}m from actual entrance`);
    time=a.effectAt;app.tick();assert.equal(room.players.get(before.id).position.y,110);time=a.recoverAt+.01;app.tick();const arrived=room.players.get(before.id);assert.deepEqual(arrived.position,a.target);assert.equal(arrived.mode,'walk');assert.equal(arrived.action.kind,'zone-transit');
    c.send({type:'interact',npcId:'ride:'+id});const dialogue=await c.wait(m=>m.type==='dialogue'&&m.npcId==='ride:'+id);assert.ok(dialogue.choices.some(c=>c.id==='ride-board'));assert.ok(dialogue.name.endsWith('售票员'));assert.ok(!/ferris|carousel|pirate|coaster/.test(dialogue.name));time+=1;
  }
  const position=structuredClone(room.players.get(c.welcome.id).position);c.send({type:'travel',destination:'ride:__proto__',position:{x:0,y:999,z:0}});await c.wait(m=>m.type==='notice'&&m.message==='目的地不存在。');assert.deepEqual(room.players.get(c.welcome.id).position,position);c.ws.close();
});

test('photo map travel uses the configured safe arrival and ignores forged client coordinates',async t=>{
  let time=1.79e9;const app=await createWorldV1Server({port:0,host:'127.0.0.1',now:()=>time});t.after(()=>app.close());
  const catalog=await fetch(`http://127.0.0.1:${app.port}/api/world`).then(r=>r.json()),photo=catalog.world.photoProps;
  assert.ok(photo?.models?.length===2);assert.deepEqual(photo.models.map(m=>m.id).sort(),['user-photo-figure','user-photo-sofa']);
  const c=await connect(app.port,'photo-map','Visitor'),room=app.rooms.get('photo-map');t.after(()=>c.ws.close());
  c.send({type:'travel',destination:'photo',position:{x:999,y:999,z:999}});
  const message=await c.wait(m=>m.type==='action'&&m.action.kind==='zone-transit'&&m.action.zoneId==='photo'),a=message.action;
  assert.ok(worldDistance(a.target,{x:photo.arrival[0],y:photo.arrival[1],z:photo.arrival[2]})<.2);
  const environment={colliders:catalog.worldColliders,walkSurfaces:catalog.walkSurfaces};
  assert.equal(resolveWorldStep(a.target,a.target,environment).blocked,false);assert.ok(a.recoverAt-a.startAt>=5);
  time=a.endAt+.1;app.tick();const p=room.players.get(c.welcome.id);assert.deepEqual(p.position,a.target);assert.equal(p.mode,'walk');assert.equal(p.action,null);
  c.send({type:'travel',destination:'photo:__proto__'});await c.wait(m=>m.type==='notice'&&m.message==='目的地不存在。');assert.deepEqual(room.players.get(p.id).position,a.target);
});
