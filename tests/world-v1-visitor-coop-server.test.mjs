import test from 'node:test';
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
import {createWorldV1Server} from '../world-v1-server.mjs';
import {getParadePose,WORLD_PARADE} from '../src/world-v1/parade-rules.js';

const START=Date.UTC(2026,10,14,12,5)/1000;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const yieldIO=()=>new Promise(resolve=>setImmediate(resolve));

async function fixture(t,suffix){
 let time=START,echo=0;const app=await createWorldV1Server({port:0,host:'127.0.0.1',now:()=>time}),roomId='visitor-coop-'+suffix;
 t.after(()=>app.close());
 const f={app,get time(){return time;},at(next,placements=[]){
  assert(next>=time);time=next;
  for(const [visitor,position]of placements){const p=visitor.room.players.get(visitor.id);Object.assign(p,{position:{...position},mode:'walk',grounded:true,ride:null,fishing:null,giantUntil:0,velocity:{x:0,y:0,z:0},updatedAt:time});}
  app.tick();
 },place(visitor,position){const p=visitor.room.players.get(visitor.id);Object.assign(p,{position:{...position},mode:'walk',grounded:true,ride:null,fishing:null,giantUntil:0,velocity:{x:0,y:0,z:0},updatedAt:time});},async connect(name){
  const ws=new WebSocket(`ws://127.0.0.1:${app.port}/ws`),messages=[];ws.on('message',raw=>messages.push(JSON.parse(raw)));
  await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
  const wait=async(predicate,after=0)=>{const deadline=Date.now()+6000;while(Date.now()<deadline){const found=messages.slice(after).find(predicate);if(found)return found;await sleep(5);}throw new Error('Visitor WSS timeout: '+JSON.stringify(messages.slice(-2)));};
  const send=m=>ws.send(JSON.stringify(m));send({type:'join',room:roomId,name});const welcome=await wait(m=>m.type==='welcome');
  return{ws,messages,wait,send,welcome,id:welcome.id,room:app.rooms.get(roomId),async command(m){const after=messages.length,token=++echo;send(m);send({type:'ping',echo:token});await wait(r=>r.type==='pong'&&r.echo===token,after);return messages.slice(after);}};
 }};
 return f;
}
const interact=(visitor,npcId,extra={})=>visitor.command({type:'interact',npcId,...extra});
const beside=(parade,time,index=0)=>{const pose=getParadePose(parade,index,time);assert(pose);return{x:pose.position.x,y:pose.groundHeight,z:pose.position.z};};
const owned=(visitor)=>visitor.room.players.get(visitor.id);
const playerIn=(message,visitor)=>message.players.find(p=>p.id===visitor.id);
const has=(visitor,id)=>(owned(visitor).souvenirs??[]).includes(id);

test('two real sessions complete three bell contact rounds at the authored pads and only earn one duet souvenir each',async t=>{
 const f=await fixture(t,'bells'),a=await f.connect('Bell A'),b=await f.connect('Bell B'),pads=a.welcome.activities.duet.pads;
 assert.deepEqual(pads.map(p=>[p.position.x,p.position.z]),[[-55,-188.1],[-45,-188.1]]);
 assert.equal(pads[0].radius,1.8);assert.notEqual(a.id,b.id);f.place(a,pads[0].position);f.place(b,pads[1].position);
 for(let round=0;round<3;round++){
  const start=START+round*.95;f.at(start);
  const messages=await interact(a,pads[0].id,{playerId:b.id,role:'host'});await interact(b,pads[1].id);
  assert(messages.some(m=>m.type==='action'&&m.playerId===a.id&&m.action.activityId==='lake-duet'));
  assert.equal(owned(a).action.kind,'contact');assert.equal(owned(a).action.effectAt,start+.3);
  f.at(start+.29);assert.equal(a.room.activities.snapshot.duet.round,round,'preparation alone does not score');
  f.at(start+.31);assert.equal(a.room.activities.snapshot.duet.round,round+1);
 }
 const time=f.time,state=await a.wait(m=>m.type==='state'&&m.time===time&&m.activities.duet.round===3);
 assert.equal(state.activities.duet.phase,'completed');assert(state.activities.duet.pads.every(p=>p.active));
 for(const visitor of[a,b]){assert.deepEqual(playerIn(state,visitor).souvenirs,['lake-duet']);assert(visitor.messages.some(m=>m.type==='notice'&&m.message.includes('湖畔合奏印记')));}
 f.at(time+4);assert.equal((owned(a).souvenirs??[]).filter(id=>id==='lake-duet').length,1);
 const publicActivity=JSON.stringify(state.activities);for(const privateField of['owners','pending','visits','rewardedShows'])assert(!publicActivity.includes(privateField));
 t.diagnostic('Two real WebSockets; authoritative fixture placement at real Blender station coordinates. All interactions, phased contacts, tick rewards and broadcasts use the production server.');
});

test('one real session cannot claim the other identity or alternate stations to receive a two-person reward',async t=>{
 const f=await fixture(t,'solo'),a=await f.connect('Solo'),b=await f.connect('Spectator'),pads=a.welcome.activities.duet.pads;
 for(let attempt=0;attempt<3;attempt++){
  const index=attempt%2,other=1-index;f.at(START+attempt*2);f.place(a,pads[index].position);await interact(a,pads[index].id,{playerId:b.id});f.at(f.time+.31);
  f.at(f.time+.6);f.place(a,pads[other].position);const response=await interact(a,pads[other].id,{playerId:b.id});assert(response.some(m=>m.type==='notice'&&m.message.includes('另一位同学')));
  f.at(f.time+.05);assert.equal(a.room.activities.snapshot.duet.round,0,'moving away releases the previous solo station');
 }
 const response=await interact(b,pads[0].id,{playerId:a.id});assert(response.some(m=>m.type==='notice'&&m.message.includes('1.8')));
 f.at(f.time+2);const state=await b.wait(m=>m.type==='state'&&m.time===f.time);for(const visitor of[a,b])assert(!(playerIn(state,visitor).souvenirs??[]).includes('lake-duet'));
});

test('host parade, two real session joins, measured route following and a five-second group photo round-trip over WSS',async t=>{
 const f=await fixture(t,'parade'),a=await f.connect('Host'),b=await f.connect('Classmate');await a.command({type:'host',action:'parade'});const parade=structuredClone(a.room.parade);assert.equal(parade.source,'host');
 const joinAt=parade.startAt+12;f.at(joinAt,[[a,beside(parade,joinAt)],[b,beside(parade,joinAt,2)]]);await interact(a,'parade-join');await interact(b,'parade-join');
 for(let step=1;step<=210;step++){
  const time=joinAt+step*.1;f.at(time,[[a,beside(parade,time)],[b,beside(parade,time,2)]]);
  if(step===190)for(const visitor of[a,b])assert(!has(visitor,'parade-visit'),'less than twenty seconds never completes');
  if(step%20===0)await yieldIO();
 }
 const routeState=await b.wait(m=>m.type==='state'&&m.time===f.time&&m.players.every(p=>p.paradeVisit?.completed));
 for(const visitor of[a,b]){const p=playerIn(routeState,visitor),privateVisit=a.room.activities.parade.visits.get(visitor.id);assert(p.paradeVisit.followSeconds>=20);assert(p.paradeVisit.routeStages>=2);assert(privateVisit.maxDistance>=24);assert.equal((p.souvenirs??[]).filter(id=>id==='parade-visit').length,1);}
 await interact(a,'parade-leave');await interact(a,'parade-join');assert.equal((owned(a).souvenirs??[]).filter(id=>id==='parade-visit').length,1);
 const photoAt=parade.startAt+parade.openingSeconds+parade.mainSeconds+1,spot=a.room.activities.config.paradePhotoSpot;f.at(photoAt,[[a,spot],[b,{...spot,x:spot.x+1}]]);await interact(a,'parade-photo');await interact(b,'parade-photo');
 f.at(photoAt+.01);const countdown=await a.wait(m=>m.type==='state'&&m.time===photoAt+.01);assert.equal(countdown.activities.parade.photo.participantCount,2);assert.equal(countdown.activities.parade.photo.countdownEndAt,photoAt+5);assert.equal(owned(a).action,null,'opt-in photo cannot lock the player');
 f.at(photoAt+4.99);assert(!has(a,'parade-photo-group'));f.at(photoAt+5);const photographed=await b.wait(m=>m.type==='state'&&m.time===photoAt+5&&m.activities.parade.photo.lastShot?.group);
 for(const visitor of[a,b]){const p=playerIn(photographed,visitor);assert(p.souvenirs.includes('parade-visit'));assert(p.souvenirs.includes('parade-photo'));assert(p.souvenirs.includes('parade-photo-group'));assert.equal(p.paradePhoto.participantCount,2);assert(p.paradePhoto.photoId.startsWith(parade.id));}
 assert.equal(photographed.activities.parade.photo.lastShot.participantCount,2);
 t.diagnostic('Route positions are explicit authoritative test fixtures sampled from the actual parade choreography at 100 ms ticks; this verifies WSS/session/tick/reward integration, not external-device WASD or rendering.');
});

test('voluntary photo cancellation, day override and an explicit show stop cannot reopen old photos or award absent group members',async t=>{
 const f=await fixture(t,'cancel'),a=await f.connect('Host'),b=await f.connect('Guest');await a.command({type:'host',action:'parade'});const parade=structuredClone(a.room.parade),photoAt=parade.startAt+parade.openingSeconds+parade.mainSeconds+1,spot=a.room.activities.config.paradePhotoSpot;
 f.at(photoAt,[[a,spot],[b,{...spot,x:spot.x+1}]]);await interact(a,'parade-photo');await interact(b,'parade-photo');await interact(a,'parade-photo-cancel');await interact(b,'parade-photo-cancel');f.at(photoAt+5);
 assert.equal(a.room.activities.snapshot.parade.photo.phase,'available');assert(!has(a,'parade-photo'));assert(!has(b,'parade-photo'));
 await interact(a,'parade-photo');await interact(b,'parade-photo');await a.command({type:'host',action:'day'});f.at(photoAt+5.1);assert.equal(a.room.parade,null);assert.equal(a.room.activities.snapshot.parade.photo.phase,'closed');assert.equal(owned(a).paradePhoto.active,false);
 f.at(parade.startAt+parade.duration+1);await a.command({type:'host',action:'night'});f.at(f.time+.1);assert.equal(a.room.parade,null);assert.equal(a.room.activities.snapshot.parade.photo.phase,'closed');for(const visitor of[a,b])assert(!has(visitor,'parade-photo-group'));
 await a.command({type:'host',action:'parade'});const next=structuredClone(a.room.parade);f.at(next.startAt+next.openingSeconds+next.mainSeconds+1,[[a,spot],[b,{...spot,x:spot.x+1}]]);await interact(a,'parade-photo');await interact(b,'parade-photo');await a.command({type:'host',action:'parade-stop'});f.at(f.time+.1);assert.equal(a.room.activities.snapshot.parade.photo.phase,'closed');
 f.at(next.startAt+next.duration+1);const state=await b.wait(m=>m.type==='state'&&m.time===f.time);assert.equal(state.parade,null);assert.equal(state.activities.parade.photo.phase,'closed');assert(!has(a,'parade-photo'));assert(!has(b,'parade-photo'));
});
