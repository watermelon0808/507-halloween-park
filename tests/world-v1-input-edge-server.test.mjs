import test from 'node:test';import assert from 'node:assert/strict';import WebSocket from 'ws';
import{createWorldV1Server}from'../world-v1-server.mjs';import{WORLD_LIMITS}from'../src/world-v1/game-rules.js';
const epoch=1790000000,pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)),near=(a,b,e=.00002)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
const packet=(seq,forward,extra={})=>({type:'input',seq,forward,strafe:0,lift:0,yaw:0,pitch:0,sprint:false,...extra});
const edge=(seq,forward,edgeAt,extra={})=>packet(seq,forward,{edgeSeq:seq,edgeAt,...extra});
async function fixture(t,label){
 label=label.replaceAll('.','_');
 let time=epoch;const app=await createWorldV1Server({port:0,host:'127.0.0.1',now:()=>time}),ws=new WebSocket(`ws://127.0.0.1:${app.port}/ws`),messages=[];let ping=0;
 t.after(async()=>{ws.close();await app.close();});ws.on('message',raw=>messages.push(JSON.parse(raw)));ws.on('error',()=>{});
 const until=async predicate=>{const deadline=Date.now()+5000;while(Date.now()<deadline){const value=predicate();if(value)return value;await pause(5);}throw Error('Edge WSS fixture timed out: '+label);};
 await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});const send=m=>ws.send(JSON.stringify(m));send({type:'join',room:label,name:label});const welcome=await until(()=>messages.find(m=>m.type==='welcome')),room=app.rooms.get(label),read=()=>room.players.get(welcome.id),initial={...read().position};
 const flush=async()=>{const echo=++ping;send({type:'ping',echo});return until(()=>messages.find(m=>m.type==='pong'&&m.echo===echo));};
 return{app,ws,messages,send,flush,read,initial,tick:seconds=>{time=epoch+seconds;app.tick();return read();},time:()=>time};
}

test('real WSS same-batch 32ms tap and heartbeat preserve future release and only acknowledge consumed controls',async t=>{
 const f=await fixture(t,'edges-short');f.send(edge(10,1,20));f.send(edge(30,0,20.032));f.send(packet(60,0,{edgeSeq:30}));await f.flush();
 let p=f.tick(.016);assert.equal(p.lastSeq,10);near(f.initial.z-p.position.z,WORLD_LIMITS.walkSpeed*.016);p=f.tick(.025);assert.equal(p.lastSeq,10);
 p=f.tick(.05);assert.equal(p.lastSeq,60);near(f.initial.z-p.position.z,WORLD_LIMITS.walkSpeed*.032);const stopped={...p.position};p=f.tick(.2);near(p.position.z,stopped.z);assert.equal(p.blocked,null);
});

test('real WSS 600ms and one-second same-batch edges retain duration with frozen bounded new-protocol leases',async t=>{
 for(const duration of[.6,1]){const f=await fixture(t,'edges-held-'+duration);f.send(edge(1,1,100,{speed:99999,position:{x:999,y:999,z:999}}));f.send(edge(2,0,100+duration));await f.flush();let previous=f.read();
  for(let i=1;i<=30;i++){const p=f.tick(i*.05);assert.ok(Math.abs(p.position.z-previous.position.z)<=WORLD_LIMITS.walkSpeed*.05001);assert.ok(Math.abs(p.updatedAt-(epoch+i*.05))<.000001);if(i*.05<duration-.001)assert.equal(p.lastSeq,1);previous=p;}
  near(f.initial.z-f.read().position.z,WORLD_LIMITS.walkSpeed*duration);assert.equal(f.read().lastSeq,2);assert.equal(f.read().blocked,null);
 }
});

test('real WSS focus neutral cancels queued future motion immediately and stale queue never reappears',async t=>{
 const f=await fixture(t,'edges-focus');f.send(edge(1,1,20));f.send(edge(2,0,21));await f.flush();const before=f.tick(.1).position;
 f.send(edge(5,0,20.1,{forceNeutral:true}));await f.flush();let p=f.tick(.15);near(p.position.z,before.z);assert.equal(p.lastSeq,5);
 f.send(packet(8,0,{edgeSeq:5}));await f.flush();for(let i=4;i<=50;i++)p=f.tick(i*.05);near(p.position.z,before.z);assert.equal(p.lastSeq,8);
});

test('real WSS invalid edge times, wrong edge ids and duplicate sequences do not authorize extra motion',async t=>{
 const f=await fixture(t,'edges-invalid');f.send(edge(1,1,10));await f.flush();f.tick(.05);const notices=()=>f.messages.filter(m=>m.type==='notice').length;
 for(const m of[edge(2,-1,9),edge(2,-1,1e12),edge(2,-1,20),edge(2,-1,10.1,{edgeSeq:999}),edge(2,1,10.1,{forceNeutral:true})]){const before=notices();f.send(m);await f.flush();assert.ok(notices()>before);}
 f.send(edge(1,-1,10.1));f.send(edge(2,0,10.1));await f.flush();const p=f.tick(.15);near(f.initial.z-p.position.z,WORLD_LIMITS.walkSpeed*.1);assert.equal(p.lastSeq,2);assert.equal(p.blocked,null);
});

test('real WSS new edge input expires within two real seconds and legacy clients retain original receipt controls',async t=>{
 const f=await fixture(t,'edges-expiry');f.send(edge(1,1,1000));await f.flush();for(let i=1;i<=45;i++)f.tick(i*.05);near(f.initial.z-f.read().position.z,WORLD_LIMITS.walkSpeed*2);const stopped={...f.read().position};f.tick(3);near(f.read().position.z,stopped.z);
 const old=await fixture(t,'edges-legacy');old.send(packet(1,1));old.send(packet(2,0));await old.flush();old.tick(.1);near(old.read().position.z,old.initial.z);assert.equal(old.read().lastSeq,2);
});
