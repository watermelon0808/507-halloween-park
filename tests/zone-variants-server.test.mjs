import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createParkServer } from '../server.mjs';
import { getZoneMissionSpec } from '../src/world-zone-rules.js';

function connect(url){
  const ws=new WebSocket(url.replace('http:','ws:')+'/ws?room=SIGNATURE&name=Student'),queue=[],waiters=[];
  ws.on('message',raw=>{const m=JSON.parse(raw),i=waiters.findIndex(w=>w.test(m));if(i<0)queue.push(m);else{const[w]=waiters.splice(i,1);clearTimeout(w.timer);w.resolve(m);}});
  return{send:m=>ws.send(JSON.stringify(m)),next(test){const i=queue.findIndex(test);if(i>=0)return Promise.resolve(queue.splice(i,1)[0]);return new Promise((resolve,reject)=>{const w={test,resolve,timer:setTimeout(()=>{waiters.splice(waiters.indexOf(w),1);reject(Error('Signature response timeout'));},2000)};waiters.push(w);});}};
}
test('real WS signature acceptance rechecks the host at contact, locks server day profile and seed, and preserves the default core contract',async t=>{
  let now=Date.parse('2026-11-12T12:00:00+08:00');const app=await createParkServer({port:0,host:'127.0.0.1',now:()=>now});t.after(()=>app.close());
  const c=connect(app.url),welcome=await c.next(m=>m.type==='welcome'),room=app.rooms.get('SIGNATURE'),p=room.players.get(welcome.id);
  const advance=async seconds=>{now=seconds*1000;c.send({type:'ping'});await c.next(m=>m.type==='pong'&&m.time===seconds);};
  const finish=async requestId=>{const a=(await c.next(m=>m.type==='action'&&m.id===p.id&&m.action?.requestId===requestId)).action;await advance(a.endAt);return a;};
  c.send({type:'zone',action:'start',zoneId:'academy',variant:'signature',requestId:1});await finish(1);
  assert.equal((await c.next(m=>m.type==='error'&&m.requestId===1)).code,'ZONE_NPC_TOO_FAR');assert.equal(p.zoneProgress.mission,null);
  c.send({type:'teleport',destination:'zone:academy',requestId:1});await c.next(m=>m.type==='teleport');
  c.send({type:'setTime',mode:'night'});await c.next(m=>m.type==='state'&&m.dayMode==='night');
  c.send({type:'zone',action:'start',zoneId:'academy',variant:'signature',dayMode:'day',profile:'day',seed:7,requestId:2});
  const accept=(await c.next(m=>m.type==='action'&&m.id===p.id&&m.action?.requestId===2)).action;
  assert.equal(p.zoneProgress.mission,null);await advance(accept.effectAt-.001);assert.equal(p.zoneProgress.mission,null);
  await advance(accept.endAt);const mission=p.zoneProgress.mission;
  assert.equal(mission.variant,'signature');assert.equal(mission.profile,'night');assert.equal(Number.isSafeInteger(mission.seed),true);
  const lockedSeed=mission.seed;assert.ok(getZoneMissionSpec(mission).targets.at(-1).combo);
  c.send({type:'setTime',mode:'day'});await c.next(m=>m.type==='state'&&m.dayMode==='day');
  assert.equal(mission.profile,'night');assert.equal(mission.seed,lockedSeed,'room daylight changes cannot rewrite the accepted run');
  c.send({type:'zone',action:'leave',requestId:3});await c.next(m=>m.type==='world-result'&&m.requestId===3);
  c.send({type:'zone',action:'start',zoneId:'academy',requestId:4});await finish(4);
  assert.equal(p.zoneProgress.mission.variant,'core');assert.equal(getZoneMissionSpec(p.zoneProgress.mission).targets.at(-1).combo,undefined);
});
