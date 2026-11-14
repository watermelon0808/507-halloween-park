import test from 'node:test';
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
import {createWorldV1Server} from '../world-v1-server.mjs';
import {getWorldSurface,worldDistance} from '../src/world-v1/game-rules.js';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function fixture(t,name){
 let time=1790000000,echo=0;const app=await createWorldV1Server({port:0,host:'127.0.0.1',now:()=>time}),api=await fetch(`http://127.0.0.1:${app.port}/api/world`).then(r=>r.json());
 const clients=[];t.after(async()=>{for(const c of clients)c.ws.close();await app.close();});
 const until=async fn=>{for(let i=0;i<800;i++){const v=fn();if(v)return v;await pause(5);}throw Error('Adventure socket fixture timeout');};
 async function client(label){const ws=new WebSocket(`ws://127.0.0.1:${app.port}/ws`),messages=[];ws.on('message',b=>messages.push(JSON.parse(b)));await new Promise((r,j)=>{ws.once('open',r);ws.once('error',j);});const send=m=>ws.send(JSON.stringify(m));send({type:'join',room:name,name:label});const welcome=await until(()=>messages.find(m=>m.type==='welcome')),read=()=>app.rooms.get(name).players.get(welcome.id),flush=async()=>{const e=++echo;send({type:'ping',echo:e});await until(()=>messages.find(m=>m.type==='pong'&&m.echo===e));};const c={ws,messages,send,read,flush,id:welcome.id};clients.push(c);return c;}
 function tick(dt){time+=dt;app.tick();return time;}
 return{app,api,client,tick,time:()=>time,room:()=>app.rooms.get(name),environment:{colliders:api.worldColliders,walkSurfaces:api.walkSurfaces}};
}
function aim(p,target){const x=target.x-p.position.x,y=target.y-(p.position.y+1.3),z=target.z-p.position.z;return{aimYaw:Math.atan2(-x,-z),aimPitch:Math.atan2(y,Math.hypot(x,z))};}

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
