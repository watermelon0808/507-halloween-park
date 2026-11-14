import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFile,mkdir} from 'node:fs/promises';
import {WebSocket} from 'ws';
import {createWorldV1Server} from '../world-v1-server.mjs';
import {getWorldSurface,resolveWorldStep,worldDistance} from '../src/world-v1/game-rules.js';
import {isInsideIndoorG} from '../src/world-v1/indoor-games-g.js';
import {getWorldEnvironment} from '../src/world-v1/environment.js';
import {readWorldCatalog} from './world-v1-api-fixture.mjs';

const pause=ms=>new Promise(r=>setTimeout(r,ms));
const evidence={scope:'Two real local WebSocket clients and an isolated actual G server. Explicit server-authority fixtures set safe player positions and clock; this is not a browser walk-through, public-network check, or user playtest.',cases:[]};
async function fixture(t){
 let time=1790000000,echo=0;const app=await createWorldV1Server({port:0,host:'127.0.0.1',now:()=>time});
 const clients=[];
 t.after(async()=>{for(const c of clients)c.ws.close();await app.close();await mkdir('output',{recursive:true});await writeFile('output/indoor-games-g-server-verification.json',JSON.stringify({...evidence,checkedAt:new Date().toISOString()},null,2));});
 const api=await readWorldCatalog(app.port);
 evidence.world={version:api.version,roomCount:api.world.indoorGamesG.rooms.length,sourceSha:api.world.indoorGamesG.art?.sourceSha256??null};
 const environment={colliders:api.worldColliders,walkSurfaces:api.walkSurfaces,rides:api.rideDefs,dayColliders:api.dayColliders,nightColliders:api.nightColliders,dayWalkSurfaces:api.dayWalkSurfaces,nightWalkSurfaces:api.nightWalkSurfaces};
 const until=async(fn,label='WS')=>{for(let i=0;i<800;i++){const v=fn();if(v)return v;await pause(5);}throw Error(label+' timeout');};
 async function client(name){
  const ws=new WebSocket(`ws://127.0.0.1:${app.port}/ws`),messages=[];ws.on('message',b=>messages.push(JSON.parse(b)));
  await new Promise((r,j)=>{ws.once('open',r);ws.once('error',j);});const send=m=>ws.send(JSON.stringify(m));send({type:'join',room:'g-indoor-ws',name});
  const welcome=await until(()=>messages.find(m=>m.type==='welcome'));
  const c={id:welcome.id,ws,messages,send,read:()=>room().players.get(welcome.id),flush:async()=>{const tag=++echo;send({type:'ping',echo:tag});await until(()=>messages.find(m=>m.type==='pong'&&m.echo===tag));}};clients.push(c);return c;
 }
 const room=()=>app.rooms.get('g-indoor-ws'),tick=dt=>{time+=dt;app.tick();return time;};
 const advance=seconds=>{for(let left=seconds;left>1e-7;left-=.05)tick(Math.min(left,.05));};
 const request=async(c,message)=>{const from=c.messages.length;c.send(message);await c.flush();return c.messages.slice(from);};
 function place(c,r,point){
  const env=getWorldEnvironment(environment,room().dayMode),options=[];
  for(const radius of [.95,1.25,.65,1.5,.35,0])for(let i=0;i<(radius?16:1);i++){
   const p={x:point.x+Math.sin(i*Math.PI/8)*radius,y:r.room.y,z:point.z+Math.cos(i*Math.PI/8)*radius},ground=getWorldSurface(p,env);
   if(!ground)continue;p.y=ground.height;const step=resolveWorldStep(p,p,{...env,mode:'walk',radius:.35,bodyHeight:1.8});
   if(!step.blocked&&step.mode==='walk'&&worldDistance(p,step.position)<.04&&isInsideIndoorG(r,{position:p,mode:'walk',updatedAt:time})&&worldDistance(p,point)<1.65)options.push(p);
  }
  assert.ok(options.length,'Actual safe fixture stand near '+r.id);const p=c.read();Object.assign(p,{position:options[0],velocity:{x:0,y:0,z:0},mode:'walk',grounded:true,updatedAt:time,action:null});return {...p.position};
 }
 const game=(c,r)=>room().indoorG.games.get(c.id+':'+r.id);
 const interact=(c,r,operation)=>request(c,{type:'interact',npcId:`indoor-g:${r.id}:${operation}`});
 const wire=async(c)=>{const from=c.messages.length;tick(.001);await c.flush();return c.messages.slice(from).filter(m=>m.type==='state').at(-1);};
 return{app,api,client,room,tick,advance,request,place,game,interact,wire,until,time:()=>time};
}

test('G real WS: two owners, authoritative E windup/contact, actual held-prop whitelist, placement and timed reward',async t=>{
 const f=await fixture(t),a=await f.client('交接同学'),b=await f.client('旁观同学');
 const r=f.api.world.indoorGamesG.rooms.find(r=>r.kind==='book'&&r.id==='academy-west-reading')??f.api.world.indoorGamesG.rooms.find(r=>r.kind==='book');
 const positions=[];for(const c of [a,b]){positions.push({playerId:c.id,operation:'start',position:f.place(c,r,r.console)});await f.interact(c,r,'start');}
 assert.equal(f.game(a,r).phase,'idle');assert.equal(a.read().action.indoorOperation,'start');
 assert.ok(a.read().action.effectAt>f.time());f.advance(.2);assert.equal(f.game(a,r).phase,'idle');f.advance(.2);assert.equal(f.game(a,r).phase,'choose');f.advance(.65);
 assert.equal(f.game(b,r).phase,'choose');assert.notEqual(f.game(a,r),f.game(b,r));
 const pick=f.game(a,r).expected;positions.push({playerId:a.id,operation:'pick-'+pick,position:f.place(a,r,r.fixtures['item-'+pick])});await f.interact(a,r,'pick-'+pick);
 const pickupAction=a.read().action;assert.equal(f.game(a,r).heldProp,null);f.advance(.3);assert.equal(f.game(a,r).heldProp,null);
 f.advance(.2);assert.equal(f.game(a,r).phase,'carry');assert.equal(f.game(a,r).heldProp.kind,'book');assert.equal(f.game(b,r).heldProp,null);
 const remoteState=await f.wire(b),remote=remoteState.players.find(p=>p.id===a.id),own=remoteState.players.find(p=>p.id===b.id);
 assert.deepEqual(Object.keys(remote.indoorGHeld).sort(),['index','kind','pickedAt','roomId']);
 assert.equal(remote.indoorGamesG,undefined);assert.equal(remote.indoorGames,undefined);assert.ok(own.indoorGamesG.games.some(g=>g.roomId===r.id));
 assert.equal(Object.hasOwn(own.indoorGamesG.games[0],'pending'),false);assert.equal(own.indoorGamesG.rooms,undefined);assert.equal(remote.indoorGHeld.roomId,r.id);
 f.advance(.6);positions.push({playerId:a.id,operation:'place',position:f.place(a,r,r.fixtures.output)});await f.interact(a,r,'place');
 f.advance(.2);assert.ok(f.game(a,r).heldProp);assert.equal(f.game(a,r).placedProp,null);f.advance(.2);assert.equal(f.game(a,r).heldProp,null);assert.equal(f.game(a,r).placedProp.kind,'book');assert.equal(f.game(a,r).phase,'stamp');f.advance(.65);
 // Choose only the authoritative time, never set phase/progress/score. The
 // user's E windup still resolves .32s later against the actual beat window.
 while(true){const beat=.5+.5*Math.sin((f.time()+.32-f.game(a,r).startedAt)*Math.PI*2/2.5);if(beat>=.68&&beat<=.87)break;f.tick(.025);}
 await f.interact(a,r,'stamp');assert.equal(f.game(a,r).phase,'stamp');f.advance(.35);assert.equal(f.game(a,r).phase,'result');assert.equal(a.read().souvenirs?.includes('indoor-g-'+r.id)??false,false);f.advance(1.2);
 assert.equal(f.game(a,r).phase,'complete');assert.equal(a.read().souvenirs.filter(s=>s==='indoor-g-'+r.id).length,1);assert.equal(f.game(b,r).phase,'choose');assert.equal(b.read().souvenirs?.includes('indoor-g-'+r.id)??false,false);
 const done=await f.wire(b);assert.equal(done.players.find(p=>p.id===a.id).indoorGHeld,null);assert.equal(done.players.find(p=>p.id===a.id).indoorGamesG,undefined);
 f.place(a,r,r.console);await f.interact(a,r,'start');f.advance(1.1);assert.equal(f.game(a,r).phase,'choose');assert.equal(f.game(a,r).round,2);
 evidence.cases.push({name:'delivery-authority-and-public-held',passed:true,roomId:r.id,positions,pickupEffectAt:pickupAction.effectAt,checks:['No state commit before contact','Two independent owner games','Four-key remote held whitelist','No remote private G graph or pending','Actual placed prop survives after hand release','Timed contact then result delay reward','Single souvenir and replay']});
 t.diagnostic(evidence.scope);
});

test('G real WS: daytime real projectile hits only the owner-private target; nonowner state cannot be forged or damaged',async t=>{
 const f=await fixture(t),a=await f.client('元素甲'),b=await f.client('元素乙'),r=f.api.world.indoorGamesG.rooms.find(r=>r.kind==='prism');
 assert.ok(r);await f.request(a,{type:'host',action:'day'});const positions=[];
 for(const c of [a,b]){positions.push({playerId:c.id,operation:'start',position:f.place(c,r,r.console)});await f.interact(c,r,'start');}
 f.advance(1.1);for(const c of [a,b]){assert.equal(f.game(c,r).phase,'prism');assert.equal(c.read().indoorGamesG.targets[0].ownerId,c.id);assert.equal(c.read().indoorGamesG.targets.length,1);}
 const target=a.read().indoorGamesG.targets[0].position,p=a.read().position,dx=target.x-p.x,dz=target.z-p.z,dy=target.y-(p.y+1.3),yaw=Math.atan2(-dx,-dz),pitch=Math.atan2(dy,Math.hypot(dx,dz));
 await f.request(a,{type:'input',seq:1,forward:0,strafe:0,lift:0,yaw,pitch,aimYaw:yaw,aimPitch:pitch,sprint:false});f.tick(.02);
 const from=b.messages.length;await f.request(a,{type:'action',kind:'cast',element:'water',targetId:'indoor-g-target:'+r.id+':core',ownerId:b.id});
 assert.equal(a.read().action.element,'water');const effectAt=a.read().action.effectAt;f.advance(.2);assert.equal(f.game(a,r).wetUntil,0);f.advance(1.7);
 assert.ok(f.game(a,r).wetUntil>f.time(),'Actual travelling orb reached own target');assert.equal(f.game(b,r).wetUntil,0,'Co-located target for another player did not receive the hit');
 await b.flush();const impacts=b.messages.slice(from).filter(m=>m.type==='impact'&&m.actorId===a.id);assert.ok(impacts.some(m=>m.element==='water'&&m.targetId==='indoor-g-target:'+r.id+':core'));
 const aw=await f.wire(a),bw=await f.wire(b),ap=aw.players.find(p=>p.id===a.id),bp=bw.players.find(p=>p.id===b.id);
 assert.equal(ap.indoorGamesG.targets.every(t=>t.ownerId===a.id),true);assert.equal(bp.indoorGamesG.targets.every(t=>t.ownerId===b.id),true);assert.equal(bw.players.find(p=>p.id===a.id).indoorGamesG,undefined);
 // An arbitrary client message is not an authoritative element hit.
 await f.request(a,{type:'indoor-g-hit',playerId:b.id,roomId:r.id,element:'water',completed:true});f.tick(.05);assert.equal(f.game(b,r).wetUntil,0);assert.equal(f.game(b,r).phase,'prism');
 evidence.cases.push({name:'owner-private-real-projectile',passed:true,roomId:r.id,positions,waterEffectAt:effectAt,impacts:impacts.map(({type,element,actorId,targetId})=>({type,element,actorId,targetId})),checks:['White-day active challenge spell admission','Input/current-aim water projectile','Only caster-owned co-located target changes','No remote private graph','Forged ownerId/hit/completion ignored']});
 t.diagnostic(evidence.scope);
});
