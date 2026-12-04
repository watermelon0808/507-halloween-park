import assert from 'node:assert/strict';
import test from 'node:test';
import {PerspectiveCamera} from 'three';
import {createFireHitFeedback} from '../src/world-v1/fire-hit-feedback.js';
import {createElementCombat,advanceElementCombat} from '../src/world-v1/element-combat.js';
import {createWorldPlayer,startWorldAction} from '../src/world-v1/game-rules.js';

function fireInto(targets) {
 const player=createWorldPlayer('caster','游客',0,{x:0,y:100,z:0});
 const {player:caster}=startWorldAction(player,{kind:'cast',element:'fire'},0);
 const state=createElementCombat(0),players=new Map([[caster.id,caster]]),events=[];
 for(let time=0;time<2;time+=.025)events.push(...advanceElementCombat(state,{time,players,targets}).events);
 return {action:caster.action,events};
}
const target={id:'target',position:{x:0,y:101.3,z:-9},radius:.65};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);

test('only a fresh, confirmed local fire collision triggers once; empty-range casts have no kick',()=>{
 const view=createFireHitFeedback(),{events:[hit]}=fireInto([target]),worldTime=hit.startAt+.02;
 assert.deepEqual(fireInto([]).events,[]);
 for(const event of [{...hit,type:'state'},{...hit,element:'water'},{...hit,actorId:'other'},{...hit,startAt:worldTime-1}])
   assert.equal(view.confirm(event,'caster',1000,worldTime),false);
 assert.ok(view.confirm(hit,'caster',1000,worldTime));
 assert.equal(view.confirm({...hit,id:'duplicate-contact'},'caster',1010,worldTime),false);
 assert.equal(view.stats().triggers,1);
 view.reset();assert.equal(view.stats().triggers,0);
});

test('both cameras restore exact aim, projection and position immediately after drawing',()=>{
 const {events:[hit]}=fireInto([target]);
 for(const reduced of [false,true])for(const base of [62,40]){
   const view=createFireHitFeedback(),cam=new PerspectiveCamera(base,1.7,.05,2000);
   cam.rotation.set(.31,.48,-.01);cam.position.set(.1,4,-3);cam.updateMatrixWorld();
   const original=cam.quaternion.clone(),position=cam.position.clone(),projection=cam.projectionMatrix.clone();
   view.confirm(hit,'caster',1000,hit.startAt);
   view.sample(1020,reduced);view.applyCamera(cam);
   assert.equal(cam.fov,base-(reduced?1.5:3));
   assert.equal(cam.quaternion.equals(original),reduced);
   assert.ok(cam.position.equals(position));
   view.restoreCamera(cam);
   assert.equal(cam.fov,base);assert.ok(cam.quaternion.equals(original));assert.ok(cam.projectionMatrix.equals(projection));
   view.sample(1060,reduced);assert.equal(view.stats().zoomDegrees,0);
   view.sample(1120,reduced);view.applyCamera(cam);near(view.stats().trauma,0);assert.ok(cam.quaternion.equals(original));
 }
});

test('only the local fire pose holds for four nominal frames, or two with reduced motion',()=>{
 const {action,events:[hit]}=fireInto([target]);Object.freeze(action);
 for(const reduced of [false,true]){
   const view=createFireHitFeedback(),duration=4/60*(reduced?.5:1);
   view.confirm(hit,'caster',1000,hit.startAt);
   for(const fraction of [.1,.5,.9,1]){
     const elapsed=duration*fraction;view.sample(1000+elapsed*1000,reduced);
     const posed=view.pose(action);near((hit.startAt+elapsed)-posed.startAt,hit.startAt-action.startAt);
     const other={...action,id:'other'};assert.equal(view.pose(other),other);
   }
   view.sample(1200,reduced);assert.equal(view.pose(action),action);near(view.stats().peakPoseLagMs,duration*1000);
 }
});
