import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createWorldPlayer,resolveWorldStep} from '../src/world-v1/game-rules.js';
import {createWorldPrediction} from '../src/world-v1/motion.js';
import {getWorldEnvironment} from '../src/world-v1/environment.js';
import {manifestEnvironment} from '../tools/lib/world-v1-manifest-environment.mjs';

const fixture=JSON.parse(fs.readFileSync(new URL('fixtures/k3-native-ticket-presentation-adhesion.json',import.meta.url))),world=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/world.json',import.meta.url))),environment=getWorldEnvironment(manifestEnvironment(world,fileURLToPath(new URL('..',import.meta.url))),'day');
const point=a=>({x:a[0],y:a[1],z:a[2]}),neutral=(seq=1)=>({seq,forward:0,strafe:0,lift:0,yaw:0,pitch:0,sprint:false});
function correction(from,to,{grounded=false,env=environment,gap=.001}={}){
 const epoch=1790000000,initial=createWorldPlayer('display','Display',epoch,from),prediction=createWorldPrediction();initial.grounded=grounded;
 prediction.receive(initial,env);prediction.advance(neutral(),epoch,0,env);
 const authority={...structuredClone(initial),position:{...to},grounded:true,velocity:{x:0,y:0,z:0},updatedAt:epoch+gap,lastSeq:2};
 prediction.receive(authority,env);return{prediction,authority,epoch,env};
}

test('actual slab landing cannot make the displayed foot perform a second lower-floor snap while its vertical error converges',()=>{
 const from=point(fixture.previousFrame.p),target=fixture.failedFrame.motion.position,{prediction,epoch}=correction(from,target);
 const first=prediction.presentation();assert.ok(first.y>4.3,'A valid still-airborne displayed foot must remain above the real slab');
 assert.equal(resolveWorldStep(first,first,{...environment,airborne:true}).blocked,false);
 let previous=first;
 for(let i=0;i<8;i++){
  prediction.advance(neutral(3+i),epoch+.001,1/80,environment);const shown=prediction.presentation();
  assert.ok(shown.y>=target.y-.00001);assert.ok(previous.y-shown.y<.03,'The correction must converge instead of jumping263mm');
  assert.equal(resolveWorldStep(shown,shown,{...environment,airborne:true}).blocked,false);previous=shown;
 }
 assert.equal(prediction.stats().hardSnaps,0);
});

test('pure X/Z correction with zero vertical offset does not choose a new lower walking support',()=>{
 // Equal simulation times isolate a pure spatial correction, without a new
 // physics integration of the initially corrected point changing its Y.
 const target=fixture.failedFrame.motion.position,from={...point(fixture.previousFrame.p),y:target.y},{prediction}=correction(from,target,{gap:0});
 assert.ok(Math.abs(prediction.presentation().y-target.y)<1e-8,'The actual4.24m physical state must not display on the4.06m road');
 assert.equal(resolveWorldStep(prediction.presentation(),prediction.presentation(),{...environment,airborne:true}).blocked,false);
});

test('an ordinary low solid step-up still uses the grounded walking sweep',()=>{
 const env={walkSurfaces:[{id:'floor',gameVertices:[[-3,4,-84],[3,4,-84],[3,4,-78],[-3,4,-78]]}],colliders:[{id:'step',minX:0,maxX:2,minY:4,maxY:4.5,minZ:-83,maxZ:-79}]};
 const from={x:-.8,y:4,z:-81},to={x:.5,y:4.5,z:-81},{prediction,epoch}=correction(from,to,{grounded:true,env});
 for(let i=0;i<30;i++){
  prediction.advance(neutral(3+i),epoch+.001,1/60,env);const shown=prediction.presentation();
  assert.equal(resolveWorldStep(shown,shown,{...env,mode:'walk'}).blocked,false);
 }
 assert.ok(Math.abs(prediction.presentation().y-to.y)<.002);assert.equal(prediction.stats().hardSnaps,0);
});

test('a preserved display height still obeys real head clearance instead of passing through a low roof',()=>{
 const env={walkSurfaces:[{id:'floor',gameVertices:[[-3,4,-84],[3,4,-84],[3,4,-78],[-3,4,-78]]}],colliders:[{id:'roof',minX:0,maxX:2,minY:5.9,maxY:6.1,minZ:-83,maxZ:-79}]};
 const {prediction,epoch}=correction({x:-1,y:4.2,z:-81},{x:.6,y:4,z:-81},{env});
 for(let i=0;i<35;i++){
  prediction.advance(neutral(3+i),epoch+.001,1/60,env);const shown=prediction.presentation();
  assert.equal(resolveWorldStep(shown,shown,{...env,airborne:true}).blocked,false,'A collision-unsafe height-preserving sweep cannot override the safe result');
 }
});
