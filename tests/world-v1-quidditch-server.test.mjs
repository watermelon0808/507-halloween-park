import test from 'node:test';import assert from 'node:assert/strict';import {WebSocket}from'ws';
import {createWorldV1Server}from'../world-v1-server.mjs';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function fixture(t,id){
 let time=1790000000,echo=0;const app=await createWorldV1Server({port:0,host:'127.0.0.1',now:()=>time}),api=await fetch(`http://127.0.0.1:${app.port}/api/world`).then(r=>r.json()),clients=[];
 t.after(async()=>{for(const c of clients)c.ws.close();await app.close();});
 const until=async fn=>{for(let i=0;i<800;i++){const v=fn();if(v)return v;await pause(5);}throw Error('Quidditch WS timeout');};
 async function client(name){const ws=new WebSocket(`ws://127.0.0.1:${app.port}/ws`),messages=[];ws.on('message',b=>messages.push(JSON.parse(b)));await new Promise((r,j)=>{ws.once('open',r);ws.once('error',j);});const send=m=>ws.send(JSON.stringify(m));send({type:'join',room:id,name});const welcome=await until(()=>messages.find(m=>m.type==='welcome'));const c={ws,messages,send,id:welcome.id,read:()=>app.rooms.get(id).players.get(welcome.id),flush:async()=>{const tag=++echo;send({type:'ping',echo:tag});await until(()=>messages.find(m=>m.type==='pong'&&m.echo===tag));}};clients.push(c);return c;}
 const room=()=>app.rooms.get(id),tick=dt=>{time+=dt;app.tick();return time;},near=c=>{const p=c.read();p.position={...room().quidditch.config.referee};p.updatedAt=time;p.mode='walk';p.grounded=true;p.action=null;};
 const request=async(c,message)=>{const start=c.messages.length;c.send(message);await c.flush();return c.messages.slice(start);};
 const qf=async(c,action,extra={})=>{const messages=await request(c,{type:'quidditch',action,...extra});return messages.find(m=>m.type==='quidditch-result')??messages.find(m=>m.type==='notice');};
 const advance=seconds=>{for(let left=seconds;left>1e-7;left-=.05)tick(Math.min(left,.05));};
 return{app,api,client,until,room,tick,near,request,qf,advance,time:()=>time};
}
test('real WS: referee/map, six genuine human slots and role/captain checks; disconnect/travel recruit substitutes without touching old arena',async t=>{
 const f=await fixture(t,'qf-members');const list=[];for(let i=0;i<7;i++)list.push(await f.client('同学'+i));
 assert.ok(f.api.npcs.some(n=>n.id==='academy-quidditch'));const destination=f.api.world.park.destinations.find(d=>d.id==='quidditch:mirror-lake');assert.ok(destination);
 const npc=f.api.npcs.find(n=>n.id==='academy-quidditch');assert.ok(Math.hypot(destination.position[0]-npc.position.x,destination.position[2]-npc.position.z)<4.5);
 assert.equal((await f.qf(list[0],'join',{team:'amber',role:'seeker'})).accepted,false,'remote join is rejected');
 const roles=[['amber','seeker'],['amber','chaser'],['amber','chaser'],['violet','seeker'],['violet','chaser'],['violet','chaser']];
 for(let i=0;i<6;i++){f.near(list[i]);assert.equal((await f.qf(list[i],'join',{team:roles[i][0],role:roles[i][1]})).accepted,true);}
 f.near(list[6]);assert.equal((await f.qf(list[6],'join',{team:'amber',role:'chaser'})).accepted,false);assert.equal(f.room().quidditch.slots.filter(q=>q.npc).length,0);
 assert.equal((await f.qf(list[1],'start')).accepted,false);assert.equal((await f.qf(list[0],'start')).accepted,true);f.tick(.05);
 const own=list[1].messages.filter(m=>m.type==='state').at(-1);assert.equal(own.quidditch.selfSlotId,'amber-1');assert.equal(own.players.find(p=>p.id===list[1].id).quidditch.role,'chaser');assert.equal(f.room().arena.phase,'waiting');assert.equal(list[0].read().arena??null,null);
 list[5].ws.close();await f.until(()=>!f.room().players.has(list[5].id));assert.equal(f.room().quidditch.slots.find(q=>q.id==='violet-2').npc,true);
 await f.request(list[0],{type:'travel',destination:'entry'});assert.equal(list[0].read().quidditch,null);assert.equal(list[0].read().action.kind,'zone-transit');assert.equal(f.room().quidditch.slots.find(q=>q.id==='amber-0').npc,true);assert.equal(f.room().arena.queue.length,0);
 t.diagnostic('Seven real sockets; authoritative test placement only on the actual safe referee landing. No browser or Internet claim.');
});
test('real WS: actual broom admission, moving latest-aim throw, travelling physical goal and daylight casting',async t=>{
 const f=await fixture(t,'qf-throw'),c=await f.client('投球手');f.near(c);await f.request(c,{type:'host',action:'day'});assert.equal((await f.qf(c,'join',{team:'amber',role:'chaser'})).accepted,true);await f.qf(c,'start');
 for(const q of f.room().quidditch.slots)if(q.npc)q.readyAt=Infinity;
 await f.request(c,{type:'action',kind:'broom'});f.advance(2.1);assert.equal(c.read().mode,'fly');assert.equal(c.read().quidditch.tookOff,true);assert.equal(c.read().quidditch.entered,false);
 // The independent whole-world match verifier covers the entire real ingress.
 // This WS case places the already mounted actor in actual clear field space
 // to isolate command, windup, movement, current aim and physical scoring.
 c.read().position={x:-80,y:34,z:-590};c.read().updatedAt=f.time();f.advance(6.1);const slot=f.room().quidditch.slots.find(q=>q.playerId===c.id);assert.equal(slot.entered,true);
 const state=f.room().quidditch;state.quaffle.ownerId=slot.id;state.quaffle.possessedAt=f.time()-1;let seq=1;
 await f.request(c,{type:'input',seq:seq++,forward:0,strafe:0,lift:0,yaw:0,pitch:0,aimYaw:0,aimPitch:0,sprint:false});
 assert.equal((await f.qf(c,'throw',{direction:{x:0,y:0,z:-1},score:999})).accepted,true);const origin={...c.read().position},releaseAt=slot.action.effectAt;
 f.advance(.15);await f.request(c,{type:'input',seq:seq++,forward:0,strafe:.35,lift:0,yaw:0,pitch:0,aimYaw:-Math.PI/2,aimPitch:0,sprint:false});
 f.advance(.12);assert.equal(state.quaffle.ownerId,slot.id);f.advance(.15);assert.equal(state.quaffle.ownerId,null);assert.ok(state.quaffle.velocity.x>31);assert.ok(Math.abs(state.quaffle.velocity.z)<.1);assert.ok(c.read().position.x>origin.x+.2);assert.equal(state.scores.amber,0);
 await f.request(c,{type:'input',seq:seq++,forward:0,strafe:0,lift:0,yaw:0,pitch:0,aimYaw:-Math.PI/2,aimPitch:0,sprint:false});f.advance(1.7);assert.equal(state.scores.amber,10);assert.ok(state.log.some(e=>e.kind==='goal'));
 await f.request(c,{type:'action',kind:'cast',element:'fire'});assert.equal(c.read().action.element,'fire');assert.equal(c.read().arena??null,null);
 assert.ok(releaseAt>state.startAt);assert.ok(c.messages.some(m=>m.type==='quidditch-event'&&m.event.kind==='throw'));
});
test('real WS: full five-minute deadline draws, forged rewards fail, actual return landing grants one persistent record and frees the slot',async t=>{
 const f=await fixture(t,'qf-reward'),c=await f.client('归队同学');f.near(c);await f.qf(c,'join',{team:'amber',role:'seeker'});await f.qf(c,'start');const state=f.room().quidditch,slot=state.slots.find(q=>q.playerId===c.id);
 assert.equal((await f.qf(c,'claim',{completed:true,score:999})).accepted,false);assert.equal(c.read().souvenirs,undefined);
 // Deliberate authority completion fixture: rule tests and the real-map
 // simulation separately exercise admission and competitive play.
 slot.entered=true;slot.tookOff=true;slot.takeoffId='verified-fixture';c.read().mode='fly';c.read().grounded=false;c.read().position={...state.config.center};c.read().updatedAt=f.time();
 for(const q of state.slots)if(q.npc)q.readyAt=Infinity;
 f.tick(state.endAt-f.time()+.01);assert.equal(state.status,'complete');assert.equal(state.winner,'draw');assert.equal(state.result,'time');
 f.near(c);assert.equal((await f.qf(c,'claim')).accepted,false);assert.equal(c.read().souvenirs,undefined);
 c.read().position={...state.config.landing,y:state.config.landing.y+2};c.read().mode='fly';c.read().grounded=false;c.read().updatedAt=f.time();await f.request(c,{type:'action',kind:'broom'});assert.equal(c.read().action.kind,'broom-land');f.advance(2.1);assert.equal(c.read().mode,'walk');
 assert.equal((await f.qf(c,'claim')).accepted,true);assert.equal(c.read().quidditch,null);assert.deepEqual(c.read().souvenirs,['academy-quidditch']);assert.equal(c.read().quidditchResults.length,1);assert.equal(state.slots.find(q=>q.id==='amber-0').npc,true);
 assert.equal((await f.qf(c,'claim')).accepted,false);assert.equal(c.read().quidditchResults.length,1);assert.equal(c.read().quest.completed.includes('academy'),false,'a match stamp does not forge a region challenge');
});
