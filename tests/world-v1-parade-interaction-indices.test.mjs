import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createWorldPlayer} from '../src/world-v1/game-rules.js';
import {createHostParade,getParadePose,getParadeInteractionIndices} from '../src/world-v1/parade-rules.js';
import {createParkActivities,advanceParkActivities,interactParkActivity,publicParkActivities} from '../src/world-v1/park-activities.js';
import {createVisitorActivitiesView} from '../src/world-v1/visitor-activities-view.js';

function hundredCast(extra={}){
 return{...createHostParade(0,12),castIds:Array.from({length:100},(_,i)=>'cast-'+i),duration:373,routeSeconds:230,staggerSeconds:1.1,formationSeconds:12,mainSeconds:343,...extra};
}
function beside(parade,time,index){const pose=getParadePose(parade,index,time);assert(pose);return{x:pose.position.x,y:pose.groundHeight,z:pose.position.z};}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
function authority(parade,time,position){
 const state=createParkActivities(0),player=createWorldPlayer('visitor','同学',time,position),players=new Map([[player.id,player]]);
 advanceParkActivities(state,{time,players,parade,dayMode:'night'});
 return{state,player,players,join:()=>interactParkActivity(state,'parade-join',player,{time,players,parade,dayMode:'night'})};
}
function visitorView(){
 // Only the existing decorative trail asks for a canvas at construction.
 // The real scene/view and join-target code run on CPU, without a renderer.
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'document');
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement(){return{width:0,height:0,getContext(){return{createRadialGradient(){return{addColorStop(){}};},fillRect(){}};}};}}});
 try{return createVisitorActivitiesView({stage:{scene:new THREE.Scene(),packs:new Map()}});}
 finally{if(descriptor)Object.defineProperty(globalThis,'document',descriptor);else delete globalThis.document;}
}

test('interaction sampling includes the real final performer for legacy and variable-size casts',()=>{
 assert.deepEqual(getParadeInteractionIndices(createHostParade(0,12)),[0,4,8,12,16,20,24,28,32,36,40,44,47]);
 for(const[count,expected]of[[0,[]],[1,[0]],[4,[0,3]],[5,[0,4]]]){
  assert.deepEqual(getParadeInteractionIndices({castIds:Array.from({length:count},(_,i)=>'c'+i)}),expected);
 }
 const indices=getParadeInteractionIndices(hundredCast());
 assert.equal(indices.length,26);assert.equal(indices.at(-1),99);assert.equal(new Set(indices).size,26);
 assert.deepEqual(indices.slice(0,-1),Array.from({length:25},(_,i)=>i*4));
 assert.equal(getParadeInteractionIndices({castIds:Array.from({length:102},(_,i)=>'c'+i)}).at(-1),99,'pose and interaction support the same maximum cast');
});

test('main-street sampling uses actual cast indices, retains its own last member, and ignores unknown roster ids',()=>{
 const parade=hundredCast({mainstreetCastIds:['cast-1','cast-7','cast-19','cast-23','cast-60','cast-99','cast-99','not-in-cast']});
 assert.deepEqual(getParadeInteractionIndices(parade),[1,60,99]);
 assert.deepEqual(getParadeInteractionIndices(hundredCast({mainstreetCastIds:[]})),[]);
 assert.deepEqual(getParadeInteractionIndices({mainstreetCastIds:['not-in-cast']}),[],'a name without a matching pose cannot create a phantom join');
});

test('at 130 seconds the hundredth performer has a real client join target and authoritative follow progress',()=>{
 const parade=hundredCast(),time=parade.startAt+130,position=beside(parade,time,99),view=visitorView();
 try{
  const oldIndices=[0,4,8,12,16,20,24,28,32,36,40,44,47];
  const oldDistance=Math.min(...oldIndices.map(i=>distance(position,beside(parade,time,i))));
  assert(oldDistance>110,'this reproduces the old 48-performer cutoff, far beyond the 8m join range');
  const target=view.paradeInteraction(parade,time,position);assert.equal(target.id,'parade-join');assert(distance(target.position,position)<.001);
  const f=authority(parade,time,position);assert(!f.join().error);assert.equal(f.player.paradeVisit.active,true);
  for(let step=1;step<=205;step++){
   const at=time+step*.1;f.player.position=beside(parade,at,99);advanceParkActivities(f.state,{time:at,players:f.players,parade,dayMode:'night'});
  }
  assert(f.player.paradeVisit.followSeconds>=20);assert(f.player.paradeVisit.routeStages>=2);assert(f.player.souvenirs.includes('parade-visit'));
 }finally{view.dispose();}
});

test('a sparse real main-street tail remains joinable on both client and authority',()=>{
 const parade=hundredCast({mainstreetCastIds:['cast-99']}),time=parade.startAt+130,position=beside(parade,time,99),view=visitorView();
 try{assert(distance(view.paradeInteraction(parade,time,position).position,position)<.001);assert(!authority(parade,time,position).join().error);}
 finally{view.dispose();}
});

test('a regional performer creates no main-street prompt or authoritative join at its nominal empty route pose',()=>{
 const parade=hundredCast({mainstreetCastIds:['cast-0']}),time=parade.startAt+130,position=beside(parade,time,99),view=visitorView();
 try{
  const target=view.paradeInteraction(parade,time,position);assert(target);assert(distance(target.position,position)>target.interactionRadius);
  assert.match(authority(parade,time,position).join().error,/8 米/);
  parade.mainstreetCastIds=[];assert.equal(view.paradeInteraction(parade,time,position),null);assert.match(authority(parade,time,position).join().error,/8 米/);
 }finally{view.dispose();}
});

test('the final legacy performer remains joinable without either new roster field',()=>{
 const parade=createHostParade(0,99),time=parade.startAt+80,position=beside(parade,time,47),view=visitorView();
 try{assert(distance(view.paradeInteraction(parade,time,position).position,position)<.001);assert(!authority(parade,time,position).join().error);}
 finally{view.dispose();}
});

test('photo instructions describe automatic framing and the authoritative cancel remains immediate',()=>{
 const parade=hundredCast(),time=parade.startAt+353,position={x:0,y:4,z:38},f=authority(parade,time,position);
 const result=interactParkActivity(f.state,'parade-photo',f.player,{time,players:f.players,parade,dayMode:'night'});
 assert.equal(result.notice,'已站入合照，五秒后拍摄；镜头会自动取景，按 Esc 可取消。');
 assert.equal(f.player.action,null);assert.equal(publicParkActivities(f.state).parade.photo.phase,'countdown');
 const cancelled=interactParkActivity(f.state,'parade-photo-cancel',f.player,{time:time+.1,players:f.players,parade,dayMode:'night'});
 assert(!cancelled.error);assert.equal(f.player.paradePhoto.active,false);assert.equal(publicParkActivities(f.state).parade.photo.phase,'available');
 advanceParkActivities(f.state,{time:time+6,players:f.players,parade,dayMode:'night'});assert(!f.player.souvenirs?.includes('parade-photo'));
});
