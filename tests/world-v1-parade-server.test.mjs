import test from 'node:test';
import assert from 'node:assert/strict';
import fs from'node:fs';
import {WebSocket} from 'ws';
import {createWorldV1Server,resolveWorldParadeLeader} from '../world-v1-server.mjs';
import {getParadeState,getParadePose,WORLD_PARADE} from '../src/world-v1/parade-rules.js';

const slot=Date.UTC(2026,10,14,12,15)/1000;
const expectedCast=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/world.json',import.meta.url))).paradeCast?.characters?.map(d=>d.id)||[];
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function fixture(t,start){
 let time=start,echo=0;const app=await createWorldV1Server({port:0,host:'127.0.0.1',now:()=>time});t.after(()=>app.close());
 return {app,get time(){return time;},at(next){assert.ok(next>=time);time=next;app.tick();},async connect(name,room='parade-test'){
  const ws=new WebSocket(`ws://127.0.0.1:${app.port}/ws`),messages=[];ws.on('message',raw=>messages.push(JSON.parse(raw)));await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
  const wait=async(predicate,after=0)=>{const deadline=Date.now()+4000;while(Date.now()<deadline){const found=messages.slice(after).find(predicate);if(found)return found;await sleep(5);}throw new Error('Parade WSS timeout: '+JSON.stringify(messages.slice(-3)));};
  const send=message=>ws.send(JSON.stringify(message));send({type:'join',room,name});const welcome=await wait(m=>m.type==='welcome');
  return {ws,messages,wait,send,welcome,room:app.rooms.get(room),async command(message){const after=messages.length,token=++echo;send(message);send({type:'ping',echo:token});await wait(m=>m.type==='pong'&&m.echo===token,after);return messages.slice(after);}};
 }};
}
test('actual WSS schedule announces at :14, late joiners share absolute event and :15 phase, then ends without replay',async t=>{
 const f=await fixture(t,slot-61),host=await f.connect('Host');assert.equal(host.welcome.parade,null);f.at(slot-60);const scheduled=structuredClone(host.room.parade);assert.equal(scheduled.startAt,slot);assert.equal(scheduled.source,'scheduled');assert.equal(getParadeState(scheduled,f.time).phase,'announcement');
 const late1=await f.connect('Late announcement');assert.deepEqual(late1.welcome.parade,scheduled);f.at(slot+95);const late2=await f.connect('Late procession');assert.deepEqual(late2.welcome.parade,scheduled);assert.equal(getParadeState(late2.welcome.parade,late2.welcome.time).phase,'main');
 assert.deepEqual(getParadePose(host.room.parade,9,f.time),getParadePose(late2.welcome.parade,9,late2.welcome.time));assert.equal(host.messages.filter(m=>m.type==='notice'&&m.message.includes('百鬼巡游')).length,1);
 const state=await late1.wait(m=>m.type==='state'&&m.time===slot+95);assert.deepEqual(state.parade,scheduled);assert.equal(state.parade.positions,undefined);assert.equal(state.parade.ghosts,undefined);assert.equal(state.parade.participantCount,expectedCast.length||48);assert.deepEqual(state.parade.castIds,expectedCast);
 f.at(slot+scheduled.duration);assert.equal(host.room.parade,null);f.at(slot+scheduled.duration+1);assert.equal(host.room.parade,null);assert.equal(host.room.paradeSuppressedId,scheduled.id);
 f.at(slot+3600-60);assert.ok(host.room.parade);assert.notEqual(host.room.parade.id,scheduled.id);assert.equal(host.room.parade.startAt,slot+3600);
 t.diagnostic('Three real sockets; injected monotonic epoch clock, no simulated external devices or real-time waiting.');
});
test('new server at an active slot reconstructs the same event and never restarts the late visitor at zero',async t=>{
 const a=await fixture(t,slot+112),b=await fixture(t,slot+112),one=await a.connect('Server A','restart-a'),two=await b.connect('Server B','restart-b');assert.deepEqual(one.welcome.parade,two.welcome.parade);assert.equal(getParadeState(one.welcome.parade,one.welcome.time).elapsed,112);assert.ok(getParadePose(one.welcome.parade,0,one.welcome.time).progress>.3);
});
test('host manual event uses trusted constants, wins over overlapping scheduled slot, and duplicate presses do not reset it',async t=>{
 const f=await fixture(t,slot-120),host=await f.connect('Host'),guest=await f.connect('Guest');
 let responses=await guest.command({type:'host',action:'parade',role:'host'});assert.ok(responses.some(m=>m.type==='notice'&&m.message.includes('只有主持人')));assert.equal(host.room.parade,null);
 await host.command({type:'host',action:'parade',startAt:0,time:0,seed:'client-seed',duration:9999,participantCount:999,leaderNpcId:'https://invalid.example/run.js',position:{x:999,y:999,z:999}});const manual=structuredClone(host.room.parade);
 assert.equal(manual.source,'host');assert.equal(manual.startAt,f.time+8);assert.equal(manual.duration,expectedCast.length?Math.ceil((expectedCast.length>48?230:184)+Math.max(0,expectedCast.length-1)*(expectedCast.length>48?1.1:.5)+12)+22:210);assert.equal(manual.participantCount,expectedCast.length||48);assert.deepEqual(manual.castIds,expectedCast);assert.equal(manual.leaderNpcId,null);assert.ok(Number.isSafeInteger(manual.seed)&&manual.seed>=0&&manual.seed<=0xffffffff);assert.equal(manual.position,undefined);
 f.at(f.time+1);responses=await host.command({type:'host',action:'parade'});assert.ok(responses.some(m=>m.type==='notice'&&m.message.includes('已经安排')));assert.deepEqual(host.room.parade,manual);
 f.at(slot-60);assert.deepEqual(host.room.parade,manual);f.at(slot+70);assert.deepEqual(host.room.parade,manual);const late=await f.connect('Late manual');assert.deepEqual(late.welcome.parade,manual);
 f.at(manual.startAt+manual.duration);assert.equal(host.room.parade,null);f.at(f.time+1);assert.equal(host.room.parade,null,'The overlapping scheduled slot cannot begin after manual finale');
});
test('manual stop, day cancellation and prelude duplicate controls preserve same-slot suppression',async t=>{
 const f=await fixture(t,slot-30),host=await f.connect('Host'),guest=await f.connect('Guest');const scheduled=structuredClone(host.room.parade);assert.ok(scheduled);
 let responses=await host.command({type:'host',action:'parade'});assert.ok(responses.some(m=>m.type==='notice'&&m.message.includes('已经安排')));assert.deepEqual(host.room.parade,scheduled);
 responses=await guest.command({type:'host',action:'parade-stop'});assert.ok(responses.some(m=>m.type==='notice'&&m.message.includes('只有主持人')));assert.ok(host.room.parade);
 responses=await host.command({type:'host',action:'parade-stop'});assert.ok(responses.some(m=>m.type==='notice'&&m.message.includes('已停止')));assert.equal(host.room.parade,null);f.at(slot+1);assert.equal(host.room.parade,null);
 await host.command({type:'host',action:'parade'});const manual=structuredClone(host.room.parade);assert.equal(manual.source,'host');await host.command({type:'host',action:'day'});assert.equal(host.room.parade,null);
 responses=await host.command({type:'host',action:'parade'});assert.ok(responses.some(m=>m.type==='notice'&&m.message.includes('仅在夜晚')));assert.equal(host.room.parade,null);await host.command({type:'host',action:'night'});assert.equal(host.room.parade,null,'Night override must not resurrect the just-cancelled slot');
 f.at(slot+3600-60);assert.equal(host.room.parade.source,'scheduled');assert.equal(host.room.parade.startAt,slot+3600);
});
test('long clock jumps do not suppress a fresh later scheduled slot and effective night override applies',async t=>{
 const f=await fixture(t,slot-120),host=await f.connect('Host');await host.command({type:'host',action:'parade'});f.at(slot+3600+70);assert.equal(host.room.parade.source,'scheduled');assert.equal(host.room.parade.startAt,slot+3600);
 await host.command({type:'host',action:'day'});assert.equal(host.room.parade,null);
 const daylight=await fixture(t,Date.UTC(2026,10,14,2,14)/1000),visitor=await daylight.connect('Override host','override');assert.equal(visitor.welcome.parade,null);await visitor.command({type:'host',action:'night'});assert.ok(visitor.room.parade);assert.equal(getParadeState(visitor.room.parade,daylight.time).phase,'announcement');
});
test('configured future leader must name a current visible NPC; unknown ids and executable URLs fall back to null',()=>{
 const npcs=[{id:'entry-guide',visibleNPC:true},{id:'hidden-core',visibleNPC:false}];
 assert.equal(resolveWorldParadeLeader({},npcs),null);assert.equal(resolveWorldParadeLeader({spirits:{leaderNpcId:null}},npcs),null);assert.equal(resolveWorldParadeLeader({spirits:{leaderNpcId:'entry-guide'}},npcs),'entry-guide');
 for(const leaderNpcId of['missing','hidden-core','__proto__','https://invalid.example/leader.glb','javascript:run()',{},42])assert.equal(resolveWorldParadeLeader({spirits:{leaderNpcId}},npcs),null);
 assert.deepEqual(WORLD_PARADE.types,['veil','lantern-warden','paper-mask','antler','tide','ash','bell','wisp']);
});
