import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createWorldPlayer,advanceWorldPlayer,advanceWorldPlayerToTime,getWorldSurface,resolveWorldStep} from '../src/world-v1/game-rules.js';
import {createWorldPrediction} from '../src/world-v1/motion.js';
import {getWorldEnvironment} from '../src/world-v1/environment.js';
import {manifestEnvironment} from '../tools/lib/world-v1-manifest-environment.mjs';

const world=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/world.json',import.meta.url))),environment=getWorldEnvironment(manifestEnvironment(world,fileURLToPath(new URL('..',import.meta.url))),'day');
const epoch=1794740200,yaw=-2.90625,point={x:8.442535851055688,y:4.909812518871263,z:1.508378985005569};
const control=(seq,forward=0,strafe=0)=>({seq,forward,strafe,lift:0,yaw,pitch:0,sprint:true});
const counter=environment.colliders.find(c=>c.id==='w1:common:authored structural piece E2_ticket_house_east counter slab:4167');

test('actual outside-centre ticket contact supports the overlapping circular foot without widening collision skin',()=>{
 const b=counter.gameBounds,dx=b.minX-point.x;assert.ok(dx>0&&dx<.35);assert.ok(b.maxY-point.y<.012);
 const support=getWorldSurface(point,{...environment,solidSupports:true,solidStepUp:0});assert.equal(support.id,counter.id);assert.ok(Math.abs(support.height-point.y)<=.012);
 const tiny={colliders:[{id:'slab',minX:0,maxX:2,minY:4,maxY:4.5,minZ:-82,maxZ:-80}]};
 assert.equal(getWorldSurface({x:-.349,y:4.5,z:-81},{...tiny,solidSupports:true}).id,'slab');
 assert.notEqual(getWorldSurface({x:-.351,y:4.5,z:-81},{...tiny,solidSupports:true}).id,'slab');
 assert.notEqual(getWorldSurface({x:-.25,y:4.5,z:-79.75},{...tiny,solidSupports:true}).id,'slab','The circular foot must not use an expanded square AABB');
});

test('held S+D on the actual ticket edge cannot bank gravity and dump it when D leaves the slab',t=>{
 for(const fps of[12,20,60]){
  let p=createWorldPlayer('edge-'+fps,'Edge',epoch,point);p.grounded=false;p.velocity.y=-30;
  for(let i=0;i<fps;i++)p=advanceWorldPlayer(p,control(i+1,-1,1),1/fps,p.updatedAt+1/fps,environment);
  assert.equal(p.grounded,true);assert.equal(p.velocity.y,0);assert.ok(p.blocked);
  // Restart the separate departure trace at the recorded corner: fine-rate
  // S+D may already have slid around it during the held-input check above.
  const departure=createWorldPlayer('departure','Departure',epoch,point);departure.grounded=false;departure.velocity.y=-30;
  const resting=advanceWorldPlayer(departure,control(100),1/fps,departure.updatedAt+1/fps,environment);assert.equal(resting.grounded,true);assert.equal(resting.velocity.y,0);
  const before={...resting.position};p=advanceWorldPlayer(resting,control(101,0,1),.05,resting.updatedAt+.05,environment);p=advanceWorldPlayer(p,control(102,0,1),.0341,p.updatedAt+.0341,environment);
  t.diagnostic(JSON.stringify({fps,rest:resting.position,afterD:p.position,velocity:p.velocity}));
  assert.ok(before.y-p.position.y<.1,'An84ms edge departure must not consume seconds of blocked gravity');assert.ok(p.velocity.y>-2);
 }
});

function columnReplay(fps){
 const start={x:7.788281857298728,y:4.059999942779541,z:1.6652599522655354},initial=createWorldPlayer('column','Column',epoch,start),prediction=createWorldPrediction(),edgeAt=epoch+.00895;
 prediction.receive(initial,environment);prediction.noteInputEdge(1,epoch);prediction.setInput(control(1,1));
 const history=[{at:edgeAt,input:control(1,1),leaseSeconds:2,edgeSeq:1,edgeAt}],packets=[];let authority=initial,lastDraw={...start},seq=1,maxReverse=0,maxPenetration=0,lastFrame=0,worst=null;
 const column=environment.colliders.find(c=>c.id==='w1:arrival-landmarks:Gate engaged entrance fluted column:3561').gameBounds;
 for(let ms=1;ms<=2200;ms++){
  const t=epoch+ms/1000;
  if(ms%50===0){history.push({...history[0],at:t});authority=advanceWorldPlayerToTime(authority,history,t,environment);packets.push({at:ms+30,p:structuredClone(authority)});}
  if(ms<Math.round((lastFrame+1)*1000/fps))continue;
  while(packets[0]?.at<=ms)prediction.receive(packets.shift().p,environment);
  const state=prediction.advance(control(++seq,1),t,(ms-lastFrame*1000/fps)/1000,environment),shown=prediction.presentation(),dx=shown.x-lastDraw.x,dz=shown.z-lastDraw.z,reverse=Math.max(0,-(dx*-Math.sin(yaw)+dz*-Math.cos(yaw)));
  if(reverse>maxReverse){maxReverse=reverse;worst={at:ms,from:lastDraw,to:shown,stats:prediction.stats()};}
  const cx=Math.max(column.minX-shown.x,0,shown.x-column.maxX),cz=Math.max(column.minZ-shown.z,0,shown.z-column.maxZ);maxPenetration=Math.max(maxPenetration,.35-Math.hypot(cx,cz));
  assert.equal(resolveWorldStep(shown,shown,{...environment,mode:state.mode}).blocked,false,'Displayed position must stay physically legal');
  lastDraw=shown;lastFrame++;
 }
 return{fps,maxReverse,maxPenetration,worst,end:lastDraw,stats:prediction.stats()};
}

test('authority replay around the actual entry column does not throw a displayed W-run backward or through stone',t=>{
 for(const fps of[30,60,80]){const r=columnReplay(fps);t.diagnostic(JSON.stringify(r));assert.ok(r.maxReverse<.001,JSON.stringify(r.worst));assert.ok(r.maxPenetration<1e-7);assert.equal(r.stats.hardSnaps,0);}
});

test('recorded native RAF and authority tick scheduling stays legal with independently reconstructed authority motion',t=>{
 const trace=JSON.parse(fs.readFileSync(new URL('fixtures/k3-native-column-physics-trace.json',import.meta.url))),first=trace.frames[0],initial=createWorldPlayer('native-column','Native column',first.authorityAt,trace.initial),prediction=createWorldPrediction();
 let authority=initial,activated=false,lastAuthorityAt=first.authorityAt,lastDraw={...trace.initial},lastRaf=first.at,maxReverse=0,worst=null,maxRawResidual=0;
 prediction.receive(initial,environment);
 const held={...control(trace.edgeSeq,1),yaw:trace.yaw},neutral={...control(trace.edgeSeq-1),yaw:trace.yaw},history=[{at:trace.serverEdgeAt,input:held,leaseSeconds:2,edgeSeq:trace.edgeSeq,edgeAt:trace.serverEdgeAt}];
 for(const [i,f]of trace.frames.entries()){
  if(!activated&&f.time>=trace.clientEdgeAt){prediction.advance(neutral,trace.clientEdgeAt,0,environment);prediction.noteInputEdge(trace.edgeSeq,trace.clientEdgeAt);prediction.setInput(held);activated=true;}
  if(f.authorityAt>lastAuthorityAt){authority=advanceWorldPlayerToTime(authority,history,f.authorityAt,environment);authority.lastSeq=f.lastSeq;authority.lastInputAt=f.lastInputAt;authority.lastMotionEdgeSeq=f.motionEdgeSeq;authority.lastMotionEdgeAt=f.motionEdgeAt;prediction.receive(authority,environment);lastAuthorityAt=f.authorityAt;}
  const state=prediction.advance({...activated?held:neutral,seq:1000+i},f.time,(f.at-lastRaf)/1000,environment),shown=prediction.presentation(),reverse=Math.max(0,-((shown.x-lastDraw.x)*-Math.sin(trace.yaw)+(shown.z-lastDraw.z)*-Math.cos(trace.yaw)));
  if(reverse>maxReverse){maxReverse=reverse;worst={at:f.at,from:lastDraw,to:shown,stats:prediction.stats()};}
  maxRawResidual=Math.max(maxRawResidual,Math.hypot(shown.x-f.p[0],shown.z-f.p[2]));
  assert.equal(resolveWorldStep(shown,shown,{...environment,mode:state.mode}).blocked,false,'No displayed frame may overlap actual stone');lastDraw=shown;lastRaf=f.at;
 }
 t.diagnostic(JSON.stringify({maxReverse,maxRawResidual,worst,final:prediction.stats()}));assert.ok(maxReverse<.001,JSON.stringify(worst));assert.equal(prediction.stats().hardSnaps,0);
});

test('a legal authority path beside the real column cannot discard smoothing and reverse the displayed runner',t=>{
 const position={x:9.781621057883976,y:4,z:9.488144654213665},p=createWorldPlayer('column-correction','Column correction',epoch,position),prediction=createWorldPrediction(),held=control(1,1);
 p.velocity={x:1.8654096589348714,y:0,z:7.779475998057432};prediction.receive(p,environment);prediction.noteInputEdge(1,epoch);prediction.setInput(held);prediction.advance(held,epoch,0,environment);
 const authority={...structuredClone(p),position:{x:position.x+.001*p.velocity.x,y:4,z:9.2},updatedAt:epoch+.001,lastSeq:1,lastInputAt:epoch,lastMotionEdgeSeq:1,lastMotionEdgeAt:epoch};
 assert.equal(resolveWorldStep(authority.position,authority.position,environment).blocked,false);prediction.receive(authority,environment);
 let previous=prediction.presentation(),maxReverse=0,maxStep=0;
 for(let i=1;i<=20;i++){
  const state=prediction.advance({...held,seq:1+i},epoch+.001+i*.0134,.0134,environment),shown=prediction.presentation(),dx=shown.x-previous.x,dz=shown.z-previous.z;
  maxReverse=Math.max(maxReverse,-(dx*-Math.sin(yaw)+dz*-Math.cos(yaw)));maxStep=Math.max(maxStep,Math.hypot(dx,dz));
  assert.equal(resolveWorldStep(shown,shown,{...environment,mode:state.mode}).blocked,false);previous=shown;
 }
 t.diagnostic(JSON.stringify({maxReverse,maxStep,final:prediction.stats()}));assert.ok(maxReverse<.001);assert.ok(maxStep<=8*.0134+.00001);assert.equal(prediction.stats().hardSnaps,0);
});
