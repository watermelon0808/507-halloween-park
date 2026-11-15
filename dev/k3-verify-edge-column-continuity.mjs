import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {manifestEnvironment} from '../tools/lib/world-v1-manifest-environment.mjs';
import {getWorldEnvironment} from '../src/world-v1/environment.js';

const root=path.resolve(import.meta.dirname,'..'),frozen='.runtime/world-v1-published/20261115K3',hash=b=>createHash('sha256').update(b).digest('hex');
const world=JSON.parse(await fs.readFile(path.join(root,'assets/world-v1/world.json'),'utf8')),environment=getWorldEnvironment(manifestEnvironment(world,root),'day'),epoch=1794740200,yaw=-2.90625,point={x:8.442535851055688,y:4.909812518871263,z:1.508378985005569};
const input=(seq,forward=0,strafe=0)=>({seq,forward,strafe,lift:0,yaw,pitch:0,sprint:true});
async function measure(folder){
 const base=path.join(root,folder),rules=await import(pathToFileURL(path.join(base,'src/world-v1/game-rules.js'))),motion=await import(pathToFileURL(path.join(base,'src/world-v1/motion.js')));
 const sourceSha256=Object.fromEntries(await Promise.all(['src/world-v1/game-rules.js','src/world-v1/motion.js'].map(async f=>[f,hash(await fs.readFile(path.join(base,f)))])));
 let body=rules.createWorldPlayer('edge','Edge',epoch,point);body.grounded=false;body.velocity.y=-30;
 for(let i=0;i<20;i++)body=rules.advanceWorldPlayer(body,input(i+1,-1,1),.05,body.updatedAt+.05,environment);
 const held={position:{...body.position},grounded:body.grounded,velocity:{...body.velocity},blocked:body.blocked};
 const departure=rules.createWorldPlayer('departure','Departure',epoch,point);departure.grounded=false;departure.velocity.y=-30;
 body=rules.advanceWorldPlayer(departure,input(100),.05,epoch+.05,environment);const resting={position:{...body.position},grounded:body.grounded,velocity:{...body.velocity}};
 body=rules.advanceWorldPlayer(body,input(101,0,1),.05,body.updatedAt+.05,environment);body=rules.advanceWorldPlayer(body,input(102,0,1),.0341,body.updatedAt+.0341,environment);
 const departed={position:{...body.position},grounded:body.grounded,velocity:{...body.velocity},dropMeters:resting.position.y-body.position.y};
 const position={x:9.781621057883976,y:4,z:9.488144654213665},p=rules.createWorldPlayer('column','Column',epoch,position),prediction=motion.createWorldPrediction(),heldInput=input(1,1);
 p.velocity={x:1.8654096589348714,y:0,z:7.779475998057432};prediction.receive(p,environment);prediction.noteInputEdge(1,epoch);prediction.setInput(heldInput);prediction.advance(heldInput,epoch,0,environment);
 prediction.receive({...structuredClone(p),position:{x:position.x+.001*p.velocity.x,y:4,z:9.2},updatedAt:epoch+.001,lastSeq:1,lastInputAt:epoch,lastMotionEdgeSeq:1,lastMotionEdgeAt:epoch},environment);
 let previous=prediction.presentation(),maxReverse=0,maxStep=0,overlappingFrames=0;
 for(let i=1;i<=20;i++){
  const state=prediction.advance({...heldInput,seq:i+1},epoch+.001+i*.0134,.0134,environment),shown=prediction.presentation(),dx=shown.x-previous.x,dz=shown.z-previous.z;
  maxReverse=Math.max(maxReverse,-(dx*-Math.sin(yaw)+dz*-Math.cos(yaw)));maxStep=Math.max(maxStep,Math.hypot(dx,dz));if(rules.resolveWorldStep(shown,shown,{...environment,mode:state.mode}).blocked)overlappingFrames++;previous=shown;
 }
 return{folder,sourceSha256,surface:rules.getWorldSurface(point,{...environment,solidSupports:true,solidStepUp:0}),held,resting,departed,column:{maxReverseMeters:maxReverse,maxStepMeters:maxStep,overlappingFrames,stats:prediction.stats()}};
}
const before=await measure(frozen),after=await measure('.');
assert.equal(before.held.grounded,false);assert.equal(before.held.velocity.y,-30);assert.ok(before.column.maxReverseMeters>.17);
assert.equal(after.held.grounded,true);assert.equal(after.held.velocity.y,0);assert.ok(after.departed.dropMeters<.1);assert.equal(after.column.maxReverseMeters,0);assert.equal(after.column.overlappingFrames,0);
const report={completed:true,createdAt:new Date().toISOString(),scope:'In-process movement/collision fixtures only; no service, browser or network. The candidate still needs fresh native verification.',frozenPublicationSha256:hash(await fs.readFile(path.join(root,frozen,'publication.json'))),before,after,unchangedLimits:{bodyRadius:.35,contactSkin:.012,normalStepUp:.65,sprintSpeed:8},limitations:['The column fixture uses real observed displayed coordinates, the actual stone collider and a legal288mm authority correction. It is a deterministic reproduction of the mechanism, not a complete captured wire-packet replay.','The separate native-clock fixture preserves actual observed times but reconstructs uncaptured authority positions independently; it must not be called an exact replay.'],finalGameAccepted:false};
const output='output/K3-edge-column-continuity-verification.json';await fs.writeFile(path.join(root,output),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({output,heldBefore:before.held,heldAfter:after.held,columnBefore:before.column.maxReverseMeters,columnAfter:after.column.maxReverseMeters,dropBefore:before.departed.dropMeters,dropAfter:after.departed.dropMeters,sourceSha256:after.sourceSha256}));
