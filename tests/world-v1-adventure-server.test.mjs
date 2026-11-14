import test from 'node:test';
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
import {createWorldV1Server} from '../world-v1-server.mjs';
import {getWorldSurface,worldDistance} from '../src/world-v1/game-rules.js';
import {readWorldCatalog} from './world-v1-api-fixture.mjs';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function fixture(t,name){
 let time=1790000000,echo=0;const app=await createWorldV1Server({port:0,host:'127.0.0.1',now:()=>time});
 const clients=[];t.after(async()=>{for(const c of clients)c.ws.close();await app.close();});
 const api=await readWorldCatalog(app.port);
 const until=async fn=>{for(let i=0;i<800;i++){const v=fn();if(v)return v;await pause(5);}throw Error('Adventure socket fixture timeout');};
 async function client(label){const ws=new WebSocket(`ws://127.0.0.1:${app.port}/ws`),messages=[];ws.on('message',b=>messages.push(JSON.parse(b)));await new Promise((r,j)=>{ws.once('open',r);ws.once('error',j);});const send=m=>ws.send(JSON.stringify(m));send({type:'join',room:name,name:label});const welcome=await until(()=>messages.find(m=>m.type==='welcome')),read=()=>app.rooms.get(name).players.get(welcome.id),flush=async()=>{const e=++echo;send({type:'ping',echo:e});await until(()=>messages.find(m=>m.type==='pong'&&m.echo===e));};const c={ws,messages,send,read,flush,id:welcome.id};clients.push(c);return c;}
 function tick(dt){time+=dt;app.tick();return time;}
 return{app,api,client,tick,time:()=>time,room:()=>app.rooms.get(name),environment:{colliders:api.worldColliders,walkSurfaces:api.walkSurfaces}};
}
function aim(p,target){const x=target.x-p.position.x,y=target.y-(p.position.y+1.3),z=target.z-p.position.z;return{aimYaw:Math.atan2(-x,-z),aimPitch:Math.atan2(y,Math.hypot(x,z))};}
async function entryTravel(f,c,state){
 const sockets=[...f.app.wss.clients];assert.equal(sockets.length,1,'travel observation fixture owns one real socket');let received;
 const socket=sockets[0],observe=b=>{const m=JSON.parse(b);if(m.type==='travel'&&m.destination==='entry')received={failures:state.failures,travelEpoch:c.read().travelEpoch??0,action:c.read().action?.kind??null,time:f.time()};};
 socket.prependListener('message',observe);
 try{c.send({type:'travel',destination:'entry'});await c.flush();}finally{socket.off('message',observe);}
 assert.ok(received,'the real server received the map request');const transit={...c.read().action};assert.equal(transit.kind,'zone-transit');return{transit,received};
}

test('academy uses real travelling hits, latest moving aim, private per-student reactions and no daylight or six-player gate',async t=>{
 const f=await fixture(t,'academy-hits'),a=await f.client('A'),b=await f.client('B'),host=f.api.npcs.find(n=>n.id==='academy-host');
 a.send({type:'host',action:'day'});await a.flush();
 for(const c of[a,b]){c.read().position={...host.position,z:host.position.z+2.5};c.send({type:'interact',npcId:'academy-host',choice:'start'});await c.flush();}
 f.tick(.05);assert.equal(a.read().quest.active.total,4);assert.equal(b.read().quest.active.total,4);assert.equal(a.read().quest.active.challenge.available,true,a.read().quest.active.challenge.reason);assert.equal(a.read().quest.completed.length,0);
 a.read().position={x:-138,y:10.045,z:-700};a.read().position.y=getWorldSurface(a.read().position,f.environment).height;let seq=1;
 const input=(angles,extra={})=>a.send({type:'input',seq:seq++,forward:0,strafe:0,lift:0,yaw:0,pitch:0,sprint:false,...angles,...extra});
 input({aimYaw:0,aimPitch:0});await a.flush();f.tick(.05);
 a.send({type:'action',kind:'cast',element:'fire',direction:{x:0,y:0,z:-1}});await a.flush();assert.equal(a.read().action.element,'fire');const castAt=f.time(),target=a.read().quest.active.challenge.targets[0].position;
 f.tick(.15);input(aim(a.read(),target),{strafe:.15});await a.flush();
 for(let i=0;i<8;i++)f.tick(.05);assert.equal(f.room().adventures.get(a.id).heatUntil,0);assert.ok(worldDistance(a.read().position,{x:-138,y:a.read().position.y,z:-700})>.1,'the actor really moved during windup');
 f.tick(.05);assert.ok(f.room().combat.projectiles.some(p=>p.actorId===a.id));assert.equal(f.room().adventures.get(a.id).heatUntil,0,'fire cannot arrive before crossing the actual distance');
 input(aim(a.read(),target));await a.flush();for(let i=0;i<10;i++)f.tick(.05);
 assert.ok(f.room().adventures.get(a.id).heatUntil>f.time(),'latest aim during the moving windup reaches the oblique furnace');assert.equal(f.room().adventures.get(b.id).heatUntil,0,'the same-position other student has independent targets');assert.equal(a.read().arena??null,null);
 while(f.time()<castAt+2.65)f.tick(.05);input(aim(a.read(),target));await a.flush();a.send({type:'action',kind:'cast',element:'water',direction:{x:0,y:0,z:-1}});await a.flush();for(let i=0;i<23;i++)f.tick(.05);
 assert.equal(a.read().quest.active.stage,0);assert.equal(a.read().quest.active.challenge.animation?.kind,'academy-steam');for(let i=0;i<26;i++)f.tick(.05);assert.equal(a.read().quest.active.stage,1);assert.equal(b.read().quest.active.stage,0);
 const publicState=a.messages.filter(m=>m.type==='state').at(-1);assert.ok(publicState.combat);assert.equal(publicState.players.find(p=>p.id===a.id).quest.active.challenge.seenHits,undefined);assert.equal(a.read().souvenirs?.includes('academy-apprentice')??false,false);
 t.diagnostic('Two real WebSockets and production server/projectile physics; authoritative placement only at actual court coordinates. The eight module tests cover physical flying/landing and guardian completion separately.');
});

test('academy rejects forged completion, grants the badge only at mentor turn-in, and replay resets private course state',async t=>{
 const f=await fixture(t,'academy-turnin'),c=await f.client('C'),host=f.api.npcs.find(n=>n.id==='academy-host');c.read().position={...host.position,z:host.position.z+2.5};c.send({type:'interact',npcId:host.id,choice:'start'});await c.flush();f.tick(.05);
 c.send({type:'interact',npcId:host.id,choice:'finish',stage:4,completed:true});await c.flush();assert.equal(c.read().quest.completed.includes('academy'),false);assert.equal(c.read().souvenirs?.includes('academy-apprentice')??false,false);
 const state=f.room().adventures.get(c.id);state.stage=4;state.completedAt=f.time();f.tick(.05);assert.equal(c.read().quest.active.stage,4);c.send({type:'interact',npcId:host.id,choice:'finish'});await c.flush();assert.equal(c.read().quest.active,null);assert.ok(c.read().quest.completed.includes('academy'));assert.deepEqual(c.read().souvenirs.filter(x=>x==='academy-apprentice'),['academy-apprentice']);assert.equal(f.room().adventures.has(c.id),false);
 c.send({type:'interact',npcId:host.id,choice:'start'});await c.flush();f.tick(.05);assert.equal(c.read().quest.active.stage,0);assert.equal(f.room().adventures.get(c.id).guardian.charges,0);assert.deepEqual(c.read().souvenirs.filter(x=>x==='academy-apprentice'),['academy-apprentice']);
 t.diagnostic('This completion-boundary case explicitly injects a finished private server fixture; it tests authorization and reward persistence, not an end-to-end playthrough.');
});

test('forest is an independent four-stage grounded adventure and arbitrary client feed requests cannot skip observation or award a stamp',async t=>{
 const f=await fixture(t,'forest-server'),c=await f.client('Keeper'),host=f.api.npcs.find(n=>n.id==='forest-host');c.read().position={...host.position,z:host.position.z+2.5};c.send({type:'interact',npcId:host.id,choice:'start'});await c.flush();f.tick(.05);assert.equal(c.read().quest.active.total,4);assert.equal(c.read().quest.active.challenge.available,true,c.read().quest.active.challenge.reason);
 c.send({type:'interact',npcId:'forest-feed',completed:true});await c.flush();assert.equal(c.read().quest.active.stage,0);assert.equal(c.read().quest.completed.includes('forest'),false);assert.equal(f.room().regionChallenges.has(c.id),false);assert.ok(f.room().adventures.has(c.id));
 c.send({type:'host',action:'day'});await c.flush();const target=c.read().quest.active.challenge.targets.find(t=>t.active);c.read().position={...target.position,z:target.position.z+3};c.read().position.y=getWorldSurface(c.read().position,f.environment).height;c.send({type:'input',seq:1,forward:0,strafe:0,lift:0,yaw:0,pitch:0,sprint:false,...aim(c.read(),target.position)});await c.flush();f.tick(.05);c.send({type:'action',kind:'cast',element:'shadow',direction:{x:0,y:0,z:-1}});await c.flush();assert.equal(c.read().action.element,'shadow');for(let i=0;i<25;i++)f.tick(.05);assert.equal(c.read().quest.active.challenge.shadowRevealed,true);
});

test('map exit cancels forest escort/feed and academy flight/guardian without checkpoint rebound, stale attacks or rewards; both can restart',async t=>{
 const f=await fixture(t,'adventure-map-exit'),c=await f.client('Exit visitor');
 for(const[regionId,stage]of[['forest',2],['forest',3],['academy',2],['academy',3]]){
  const host=f.api.npcs.find(n=>n.id===regionId+'-host');c.read().position={...host.position};c.read().action=null;
  c.send({type:'interact',npcId:host.id,choice:'start'});await c.flush();f.tick(.05);
  const state=f.room().adventures.get(c.id);assert.equal(state.stage,0,'mentor start creates a fresh private course');state.stage=stage;
  if(regionId==='forest'){state.phase=stage===2?'escort':'feed';c.read().position={...state.layout.home};state.beast.position={...state.layout.home};state.checkpoint={...state.layout.home};state.pending={actionId:'interrupted-feed',playerId:c.id,kind:'forest-feed',effectAt:f.time()+.5,endAt:f.time()+2,travelEpoch:c.read().travelEpoch??0,applied:false};}
  else if(stage===3)state.guardian.attack={id:'exit-warning',position:{...c.read().position},radius:1.75,warningAt:f.time(),impactAt:f.time()+1.4,endAt:f.time()+1.7};
  c.send({type:'travel',destination:'entry'});await c.flush();const transit={...c.read().action};assert.equal(transit.kind,'zone-transit');f.tick(.05);
  assert.equal(c.read().quest.active,null,regionId+' exits to a neutral quest state during preparation');assert.equal(state.failures,0);assert.equal(regionId==='forest'?state.pending:state.guardian.attack,null);
  for(let i=0;i<120;i++)f.tick(.05);
  assert.ok(worldDistance(c.read().position,transit.target)<.1,regionId+' stays at the requested exit');assert.equal(c.read().quest.active,null);assert.equal(f.room().adventures.has(c.id),false);assert.equal(c.read().quest.completed.includes(regionId),false);assert.equal(c.read().souvenirs?.length??0,0);
 }
 t.diagnostic('Private stage/telegraph fixtures target exit boundaries only; actual production map travel, preparation, arrival, cleanup and restart run through a real loopback WebSocket. This is not a browser playthrough.');
});

test('real map transit exits lava eruptions, deep water and a live anime warning without damage, rebound or stale hits',async t=>{
 const f=await fixture(t,'region-map-exit'),c=await f.client('Regional exit visitor');
 for(const regionId of['underground','ocean','anime']){
  const host=f.api.npcs.find(n=>n.id===regionId+'-host');c.read().position={...host.position};c.read().action=null;
  c.send({type:'interact',npcId:host.id,choice:'start'});await c.flush();f.tick(.05);
  const state=f.room().regionChallenges.get(c.id);assert.equal(state.layout.available,true,state.layout.reason);assert.equal(state.stage,0);
  if(regionId==='ocean'){c.read().position={x:269,y:-38,z:-90};c.read().mode='dive';c.read().grounded=false;}
  else{c.read().position={...state.checkpoint};for(let i=0;i<50;i++){if(regionId==='anime'?state.attack:c.read().quest.active.challenge.targets[0].hazard.phase==='erupting')break;f.tick(.05);}if(regionId==='anime')assert.ok(state.attack,'production timing starts the warning');else assert.equal(c.read().quest.active.challenge.targets[0].hazard.phase,'erupting');}
  // Keep the player safe while the real request is queued. Hazard placement
  // tests an accepted transit, not a legitimate hit before its WS arrival.
  const{transit,received}=await entryTravel(f,c,state);assert.equal(received.failures,0,regionId+' has no damage before request acceptance');const beforeEpoch=received.travelEpoch;
  if(regionId==='underground')c.read().position={...state.layout.targets[0].position};
  f.tick(.05);
  assert.equal(c.read().quest.active,null);assert.equal(state.attack,null);assert.equal(state.previous,null);assert.deepEqual(state.consumedCasts,[]);assert.equal(state.failures,0);
  for(let i=0;i<120;i++)f.tick(.05);
  assert.ok(worldDistance(c.read().position,transit.target)<.1,regionId+' reaches entry');assert.equal(c.read().travelEpoch,beforeEpoch+1,'only the requested transit occurred');assert.equal(f.room().regionChallenges.has(c.id),false);assert.equal(c.read().quest.completed.length,0);assert.equal(c.read().souvenirs?.length??0,0);
  c.read().position={...host.position};c.send({type:'interact',npcId:host.id,choice:'start'});await c.flush();f.tick(.05);const replay=f.room().regionChallenges.get(c.id);assert.notEqual(replay,state);assert.equal(replay.stage,0);assert.equal(replay.failures,0);assert.equal(replay.attack,null);
 }
 t.diagnostic('Authority placement reaches actual hazard/water coordinates only; lava placement follows real WS transit acceptance. Stage, attacks and hazard clocks are not injected. Production warning timing, exit and restart retain zero-failure assertions.');
});

test('a real automatic lava hit before map request remains one failure after accepted transit and replay resets to zero',async t=>{
 const f=await fixture(t,'lava-before-map-request'),c=await f.client('Late exit visitor'),host=f.api.npcs.find(n=>n.id==='underground-host');
 c.read().position={...host.position};c.send({type:'interact',npcId:host.id,choice:'start'});await c.flush();f.tick(.05);
 const state=f.room().regionChallenges.get(c.id);assert.equal(state.layout.available,true,state.layout.reason);assert.equal(state.failures,0);c.read().position={...state.checkpoint};
 for(let i=0;i<50&&c.read().quest.active.challenge.targets[0].hazard.phase!=='erupting';i++)f.tick(.05);
 assert.equal(c.read().quest.active.challenge.targets[0].hazard.phase,'erupting');const beforeHitEpoch=c.read().travelEpoch??0;c.read().position={...state.layout.targets[0].position};
 // Do not advance the fake clock or call tick: the production 50ms interval
 // must detect a real hit while no travel request or action exists.
 await pause(75);assert.equal(state.failures,1,'unprotected real lava damage must still occur');assert.equal(c.read().travelEpoch,beforeHitEpoch+1,'the real hit returned the player to its checkpoint');assert.equal(c.read().action,null);assert.ok(worldDistance(c.read().position,state.checkpoint)<.1);
 const{transit,received}=await entryTravel(f,c,state);assert.equal(received.failures,1,'damage already exists when the server receives travel');assert.equal(received.action,null);f.tick(.05);assert.equal(state.failures,1);assert.equal(c.read().quest.active,null);assert.equal(state.attack,null);assert.equal(state.previous,null);assert.deepEqual(state.consumedCasts,[]);
 for(let i=0;i<120;i++)f.tick(.05);
 assert.equal(state.failures,1,'accepted transit adds no stale lava hit');assert.equal(c.read().travelEpoch,received.travelEpoch+1,'only the requested transit follows the real checkpoint return');assert.ok(worldDistance(c.read().position,transit.target)<.1);assert.equal(f.room().regionChallenges.has(c.id),false);assert.equal(c.read().quest.completed.length,0);assert.equal(c.read().souvenirs?.length??0,0);
 c.read().position={...host.position};c.send({type:'interact',npcId:host.id,choice:'start'});await c.flush();f.tick(.05);const replay=f.room().regionChallenges.get(c.id);assert.notEqual(replay,state);assert.equal(replay.stage,0);assert.equal(replay.failures,0);assert.equal(replay.attack,null);
 t.diagnostic(JSON.stringify({regionId:'underground',automaticHitBeforeRequest:{failures:1,checkpointEpoch:received.travelEpoch},travelReceived:received,afterArrival:{failures:state.failures,travelEpoch:c.read().travelEpoch},replay:{stage:replay.stage,failures:replay.failures}}));
});

test('academy retry protocol rejects remote, busy and repeated requests without interrupting actions or changing course progress',async t=>{
 const f=await fixture(t,'academy-retry-gates'),c=await f.client('Retry visitor'),host=f.api.npcs.find(n=>n.id==='academy-host');c.read().position={...host.position};c.send({type:'interact',npcId:host.id,choice:'start'});await c.flush();f.tick(.05);
 const state=f.room().adventures.get(c.id);state.stage=3;state.guardian.charges=1;state.checkpoint={...state.layout.positions.landing};
 for(const condition of['remote','busy']){
  c.read().position=condition==='remote'?{x:0,y:4.06,z:-80}:{...state.checkpoint};c.read().action=condition==='busy'?{id:'unfinished-cast',kind:'cast',endAt:f.time()+2}:null;
  const before=structuredClone(state),action=structuredClone(c.read().action);c.send({type:'interact',npcId:'academy-retry'});await c.flush();assert.deepEqual(state,before);assert.deepEqual(c.read().action,action);
 }
 c.read().position={...state.checkpoint};c.read().action=null;c.send({type:'interact',npcId:'academy-retry'});await c.flush();assert.equal(state.failures,1);assert.equal(state.stage,3);assert.equal(state.guardian.charges,1);
 const before=structuredClone(state),epoch=c.read().travelEpoch;c.send({type:'interact',npcId:'academy-retry'});await c.flush();assert.deepEqual(state,before);assert.equal(c.read().travelEpoch,epoch);
 t.diagnostic('Private stage/charge and unfinished-action fixtures isolate recovery authorization; no browser UI entry for academy-retry currently exists.');
});
