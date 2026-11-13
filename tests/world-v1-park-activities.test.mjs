import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldPlayer} from '../src/world-v1/game-rules.js';
import {createHostParade,getParadePose,WORLD_PARADE} from '../src/world-v1/parade-rules.js';
import {createParkActivities,advanceParkActivities,interactParkActivity,publicParkActivities,getVisitorProgress} from '../src/world-v1/park-activities.js';

const PAD_CONFIG={duetPads:[{id:'bell-a',position:[-6,4,-100]},{id:'bell-b',position:[6,4,-100]}]};
function fixture(){
 const state=createParkActivities(0,PAD_CONFIG),a=createWorldPlayer('private-a','A',0,{x:-6,y:4,z:-100}),b=createWorldPlayer('private-b','B',0,{x:6,y:4,z:-100}),players=new Map([[a.id,a],[b.id,b]]);
 return{state,a,b,players,act(id,p,time,extra={}){return interactParkActivity(state,id,p,{time,players,...extra});},tick(time,extra={}){return advanceParkActivities(state,{time,players,...extra});}};
}
function strikePair(f,time){assert(f.act('bell-a',f.a,time).handled);assert(f.act('bell-b',f.b,time).handled);return f.tick(time+.31);}
function beside(parade,time,index=0){const pose=getParadePose(parade,index,time);assert(pose);return{x:pose.position.x,y:pose.groundHeight,z:pose.position.z};}

test('three real pairs of contacts count at effectAt, retain visible pulses, and award both authoritative players once',()=>{
 const f=fixture();f.act('bell-a',f.a,.1);f.act('bell-b',f.b,.1);
 assert.equal(f.a.action.kind,'contact');assert.equal(f.a.action.effectAt,.4);assert.equal(f.a.action.endAt,.95);
 f.tick(.39);assert.equal(publicParkActivities(f.state).duet.round,0);assert(!f.a.souvenirs);
 f.tick(.41);let d=publicParkActivities(f.state).duet;assert.equal(d.round,1);assert(d.pads.every(p=>p.active&&p.hitAt===.4));
 strikePair(f,1.1);const result=strikePair(f,2.1);d=publicParkActivities(f.state).duet;
 assert.equal(d.phase,'completed');assert.equal(d.round,3);assert.equal(result.events[0].type,'park-duet-complete');
 for(const p of[f.a,f.b]){assert.deepEqual(p.souvenirs,['lake-duet']);assert.equal(getVisitorProgress(p).title,'湖畔合奏者');}
 strikePair(f,6);strikePair(f,7);strikePair(f,8);assert.deepEqual(f.a.souvenirs,['lake-duet']);
});

test('one visitor, one visitor switching bells, remote calls, stale actions and inactivity cannot finish the duet',()=>{
 const f=fixture();assert.match(f.act('bell-b',f.a,.1).error,/1.8/);f.act('bell-a',f.a,.1);f.tick(.41);
 f.a.position={...f.b.position};assert.match(f.act('bell-b',f.a,1).error,/另一位/);f.tick(1.05);assert.equal(publicParkActivities(f.state).duet.round,0);
 f.act('bell-b',f.a,1.1);f.tick(1.5);f.tick(30);assert.equal(publicParkActivities(f.state).duet.round,0);assert(!f.a.souvenirs);
 const forged=structuredClone(f.b);assert.match(f.act('bell-b',forged,31).error,/状态/);
 const late=fixture();late.act('bell-a',late.a,.1);late.act('bell-b',late.b,.1);late.tick(2);assert.equal(publicParkActivities(late.state).duet.round,0);
 assert(!late.a.souvenirs);assert.equal(late.act('unrelated-npc',late.a,3).handled,false);
});

test('a missed beat can be retried; a strike whose contact was in-window survives a slightly late server tick',()=>{
 const f=fixture();f.act('bell-a',f.a,.1);f.tick(.41);f.tick(1.7);assert.equal(publicParkActivities(f.state).duet.phase,'retry');
 strikePair(f,2);assert.equal(publicParkActivities(f.state).duet.round,1);
 const edge=fixture();edge.act('bell-a',edge.a,.1);edge.tick(.41);edge.act('bell-b',edge.b,1.29);edge.tick(1.65);
 assert.equal(publicParkActivities(edge.state).duet.round,1,'1.59 contact is before 1.60 deadline even when tick is 1.65');
});

test('disconnecting or leaving a reserved pad releases it and prevents a replacement from inheriting previous pair progress',()=>{
 const f=fixture();strikePair(f,.1);strikePair(f,1.1);f.players.delete(f.b.id);f.tick(2);
 let d=publicParkActivities(f.state).duet;assert.equal(d.round,0);assert.equal(d.pads[1].occupied,false);assert.equal(d.pads[0].occupied,true);
 const c=createWorldPlayer('c','C',2,{x:6,y:4,z:-100});f.players.set(c.id,c);assert(!f.act('bell-b',c,2.1).error);assert(!f.act('bell-a',f.a,2.1).error);f.tick(2.41);assert.equal(publicParkActivities(f.state).duet.round,1);assert(!c.souvenirs);
 f.a.position.x-=8;f.tick(3);d=publicParkActivities(f.state).duet;assert.equal(d.round,0);assert.equal(d.pads[0].occupied,false);
});

test('configuration checks do not pretend to validate terrain; public snapshots omit owners/pending records and are detached',()=>{
 assert.throws(()=>createParkActivities(0,{duetPads:[[0,0,0],[2,0,0]]}),/five/);
 assert.throws(()=>createParkActivities(0,{duetPads:[[NaN,0,0],[6,0,0]]}),/finite/);
 const f=fixture();f.act('bell-a',f.a,.1);const snapshot=publicParkActivities(f.state),encoded=JSON.stringify(snapshot);
 for(const word of['private-a','private-b','owners','pending','visits','rewardedShows'])assert(!encoded.includes(word));
 snapshot.duet.pads[0].position.x=999;assert.equal(publicParkActivities(f.state).duet.pads[0].position.x,-6);
});

test('real route following needs movement, two spatial stages and at least twenty seconds; the same show never rewards twice',()=>{
 const f=fixture(),parade=createHostParade(0,135),start=20;f.a.position=beside(parade,start);f.tick(start,{parade});assert(!f.act('parade-join',f.a,start,{parade,dayMode:'night'}).error);
 for(let t=start+.1;t<start+20.3;t+=.1){f.a.position=beside(parade,t);f.tick(t,{parade});}
 assert(f.a.paradeVisit.followSeconds>=20);assert(f.a.paradeVisit.routeStages>=2);assert(f.a.paradeVisit.completed);assert.deepEqual(f.a.souvenirs,['parade-visit']);
 f.act('parade-leave',f.a,41,{parade});f.a.position=beside(parade,42);assert(!f.act('parade-join',f.a,42,{parade}).error);f.tick(42.1,{parade});assert.deepEqual(f.a.souvenirs,['parade-visit']);
});

test('standing still, teleporting, flying, a long tick and walking away cannot farm parade follow time',()=>{
 const f=fixture(),parade=createHostParade(0,19),start=20;f.a.position=beside(parade,start);f.tick(start,{parade});f.act('parade-join',f.a,start,{parade});
 for(let t=20.1;t<=43;t+=.1)f.tick(t,{parade});assert.equal(f.a.paradeVisit.followSeconds,0);assert(!f.a.souvenirs);
 f.a.position=beside(parade,65);f.tick(65,{parade});assert.equal(f.a.paradeVisit.followSeconds,0);
 f.a.mode='fly';for(let t=65.1;t<66;t+=.1){f.a.position=beside(parade,t);f.tick(t,{parade});}assert.equal(f.a.paradeVisit.followSeconds,0);
 f.a.mode='walk';f.a.position={x:100,y:4,z:100};f.tick(66,{parade});assert(f.a.paradeVisit.paused);assert(!f.a.souvenirs);
 assert.match(f.act('parade-join',f.b,66,{parade,dayMode:'day'}).error,/夜游/);
});

test('leaving pauses valid follow progress, cancellation closes joining, and a new show starts a new independent route record',()=>{
 const f=fixture(),parade=createHostParade(0,76),start=20;f.a.position=beside(parade,start);f.tick(start,{parade});f.act('parade-join',f.a,start,{parade});
 for(let t=20.1;t<25;t+=.1){f.a.position=beside(parade,t);f.tick(t,{parade});}const before=f.a.paradeVisit.followSeconds;
 f.a.position={x:100,y:4,z:100};for(let t=25;t<27;t+=.1)f.tick(t,{parade});assert.equal(f.a.paradeVisit.followSeconds,before);
 f.tick(28,{parade:null});assert.equal(publicParkActivities(f.state).parade.canJoin,false);assert.equal(publicParkActivities(f.state).parade.phase,'cancelled');
 const next=createHostParade(30,77);f.a.position=beside(next,50);f.tick(50,{parade:next});f.act('parade-join',f.a,50,{parade:next});assert.equal(f.a.paradeVisit.followSeconds,0);assert.equal(f.a.paradeVisit.showId,next.id);
});

test('a five-second photo is voluntary and remains cancellable; a solo photo has no group badge',()=>{
 const f=fixture(),parade=createHostParade(0,55),time=parade.startAt+WORLD_PARADE.openingSeconds+WORLD_PARADE.mainSeconds+1;
 f.a.position={x:0,y:4,z:38};f.tick(time,{parade});f.act('parade-photo',f.a,time,{parade});f.act('parade-photo',f.a,time+.1,{parade});
 assert.equal(publicParkActivities(f.state).parade.photo.participantCount,1);assert.equal(f.a.action,null,'photo does not lock movement or the camera');f.tick(time+4.99,{parade});assert(!f.a.souvenirs);f.tick(time+5,{parade});
 assert.deepEqual(f.a.souvenirs,['parade-photo']);assert.equal(f.a.paradePhoto.group,false);
 f.act('parade-photo',f.a,time+6,{parade});f.act('parade-photo-cancel',f.a,time+7,{parade});f.tick(time+12,{parade});assert.deepEqual(f.a.souvenirs,['parade-photo']);
});

test('group photos count two distinct present opt-ins, lose anyone who leaves, and retain a short natural-end collection window',()=>{
 const f=fixture(),parade=createHostParade(0,54),time=parade.startAt+190;
 for(const p of[f.a,f.b])p.position={x:0,y:4,z:38};f.tick(time,{parade});f.act('parade-photo',f.a,time,{parade});f.act('parade-photo',f.b,time+1,{parade});
 f.tick(time+5,{parade});for(const p of[f.a,f.b]){assert(p.souvenirs.includes('parade-photo-group'));assert.equal(p.paradePhoto.participantCount,2);}
 const solo=fixture();for(const p of[solo.a,solo.b])p.position={x:0,y:4,z:38};solo.tick(time,{parade});solo.act('parade-photo',solo.a,time,{parade});solo.act('parade-photo',solo.b,time,{parade});solo.b.position.x=20;solo.tick(time+5,{parade});assert.deepEqual(solo.a.souvenirs,['parade-photo']);assert(!solo.b.souvenirs);
 const end=parade.startAt+WORLD_PARADE.duration;f.tick(end+1,{parade:null});assert(!f.act('parade-photo',f.a,end+1,{parade:null}).error);f.tick(end+6,{parade:null});assert(f.a.paradePhoto.collectedAt===end+6);f.tick(end+46,{parade:null});assert.match(f.act('parade-photo',f.a,end+46,{parade:null}).error,/尾声/);
});

test('passport is a read-only whitelist of seven region stamps with three-region cosmetic and seven-region title unlocks',()=>{
 const p={quest:{completed:['sky','ocean','forest','forest','fake']},souvenirs:['lake-duet']},before=JSON.stringify(p),progress=getVisitorProgress(p);
 assert.equal(progress.stampCount,3);assert.deepEqual(progress.unlocks,['firefly-trail']);assert.equal(progress.title,'湖畔合奏者');assert.equal(JSON.stringify(p),before);
 p.quest.completed.push('underground','academy','ancient','anime');assert.equal(getVisitorProgress(p).title,'七域夜游大师');assert.equal(getVisitorProgress(p).stampCount,7);
});

test('an early-cancelled parade never reopens a photo later and a day override clears opted-in photo state',()=>{
 const f=fixture(),parade=createHostParade(0,321),time=parade.startAt+190;f.a.position={x:0,y:4,z:38};f.tick(time,{parade});f.act('parade-photo',f.a,time,{parade});assert(f.a.paradePhoto.active);
 f.tick(time+1,{parade,dayMode:'day'});assert.equal(f.a.paradePhoto.active,false);assert.equal(publicParkActivities(f.state).parade.photo.phase,'closed');
 f.tick(parade.startAt+WORLD_PARADE.duration+1,{parade:null});assert.equal(publicParkActivities(f.state).parade.photo.phase,'closed');assert.match(f.act('parade-photo',f.a,parade.startAt+WORLD_PARADE.duration+1,{parade:null}).error,/尾声/);assert(!f.a.souvenirs);
});

test('twenty independent authoritative visitors share the same show and receive only their own earned route records',()=>{
 const parade=createHostParade(0,543),state=createParkActivities(0),players=new Map(Array.from({length:20},(_,i)=>{const p=createWorldPlayer('visitor-'+i,'Visitor',0,beside(parade,20,i%10));return[p.id,p];}));
 advanceParkActivities(state,{time:20,players,parade});
 for(const p of players.values())assert(!interactParkActivity(state,'parade-join',p,{time:20,players,parade}).error);
 for(let step=1;step<=440;step++){const time=20+step*.05;let i=0;for(const p of players.values())p.position=beside(parade,time,i++%10);advanceParkActivities(state,{time,players,parade});}
 for(const p of players.values()){assert.deepEqual(p.souvenirs,['parade-visit']);assert(p.paradeVisit.completed);assert.equal(getVisitorProgress(p).stampCount,0);}
 assert.equal(publicParkActivities(state).parade.participants,20);assert(JSON.stringify(publicParkActivities(state)).length<4000);
});
