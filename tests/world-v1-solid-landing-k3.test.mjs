import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createWorldPlayer,advanceWorldPlayer,startWorldAction,getWorldSurface,resolveWorldStep} from '../src/world-v1/game-rules.js';

const epoch=1790000000,world=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/world.json',import.meta.url))),common=world.regions.find(r=>r.id==='common'),environment={colliders:common.colliders,walkSurfaces:common.walkSurfaces??[]};
const trapped={x:10.42241973876953,y:4.321087235748109,z:1.3308580398559515},counter=environment.colliders.find(c=>c.id==='w1:common:authored structural piece E2_ticket_house_east counter slab:4167'),counterTop=counter.gameBounds.maxY;
const input=(seq,forward=0,more={})=>({seq,forward,strafe:0,lift:0,yaw:0,pitch:0,sprint:false,...more});
function run(p,controls,seconds,fps,env=environment){const samples=[];for(let i=0;i<Math.round(seconds*fps);i++){p=advanceWorldPlayer(p,{...controls,seq:i+1},1/fps,p.updatedAt+1/fps,env);samples.push({position:{...p.position},grounded:p.grounded,blocked:p.blocked,velocity:{...p.velocity},action:p.action?.kind});}return{player:p,samples};}

test('actual ticket-counter landing supports the real top, stays grounded, and accepts the next jump',t=>{
 for(const fps of[8,20,60]){
  let p=createWorldPlayer('ticket-'+fps,'Ticket',epoch,{x:trapped.x,y:4,z:2.7});p=startWorldAction(p,{kind:'jump'},epoch,environment).player;
  const jumped=run(p,input(1,1,{sprint:true}),1.5,fps);let previous=p.position.y,maxRiseStep=0;for(const sample of jumped.samples){maxRiseStep=Math.max(maxRiseStep,sample.position.y-previous);previous=sample.position.y;}p=run(jumped.player,input(1),.5,fps).player;
  t.diagnostic(JSON.stringify({fps,land:p.position,maxRiseStep,grounded:p.grounded,blocked:p.blocked,action:p.action?.kind}));assert.ok(Math.abs(p.position.y-counterTop)<.00001);assert.equal(p.grounded,true);assert.equal(p.action,null);assert.ok(maxRiseStep<=6/fps+.012,'Fresh jumps must not snap upward onto the slab');
  assert.equal(resolveWorldStep(p.position,p.position,environment).blocked,false);const again=startWorldAction(p,{kind:'jump'},p.updatedAt,environment);assert.equal(again.error,undefined);assert.equal(again.player.action.kind,'jump');
 }
});

test('walking forward or backward away from the actual counter falls smoothly and returns to the street',t=>{
 for(const fps of[8,20,60])for(const forward of[-1,1]){
  const p=createWorldPlayer('leave','Leave',epoch,{...trapped,y:counterTop}),away=run(p,input(1,forward,{yaw:forward===1?Math.PI:0}),2,fps);
  let maxDrop=0,previous=p.position.y,vy=0;for(const sample of away.samples){const drop=previous-sample.position.y;maxDrop=Math.max(maxDrop,drop);assert.ok(drop<=Math.max(0,-(vy-18/fps)/fps)+.08,'Each descent must obey actual gravity plus the existing 8cm contact tolerance');previous=sample.position.y;vy=sample.velocity.y;}
  t.diagnostic(JSON.stringify({fps,forward,end:away.player.position,maxDrop,grounded:away.player.grounded}));assert.ok(away.player.position.z>6);assert.equal(away.player.grounded,true);assert.ok(away.player.position.y<4.2);assert.ok(away.samples.some(s=>!s.grounded));assert.ok(maxDrop<(fps===8?.65:.28));
 }
});

test('the old exact ticket position can take a valid bounded step onto its real slab and walk back out',()=>{
 let p=createWorldPlayer('recover','Recover',epoch,trapped);const step=resolveWorldStep(trapped,trapped,environment);assert.equal(step.blocked,false);assert.equal(step.surface.id,counter.id);assert.equal(step.position.y,counterTop);assert.ok(counterTop-trapped.y<.65);
 p=run(p,input(1,-1),2,60).player;assert.ok(p.position.z>6);assert.equal(p.grounded,true);assert.equal(p.blocked,null);
});

test('solid supports never turn a high ticket wall into a normal step or allow walking through its window',()=>{
 const p=createWorldPlayer('no-jump','No jump',epoch,{x:trapped.x,y:4,z:2.7}),stopped=run(p,input(1,1,{sprint:true}),2,60);assert.ok(stopped.player.position.z>=counter.gameBounds.maxZ+.35-.00001);assert.ok(stopped.player.position.y<4.2);assert.ok(stopped.player.blocked);
 const high={colliders:[{id:'high-wall',minX:-2,maxX:2,minY:3,maxY:8,minZ:-82,maxZ:-81}]};const a={x:0,y:4,z:-80};assert.equal(resolveWorldStep(a,{...a,z:-83},high).blocked,true);
});

test('a low platform with insufficient headroom is blocked instead of accepting a false support or stepping inside it',()=>{
 const env={colliders:[{id:'low-platform',minX:-2,maxX:2,minY:4,maxY:4.5,minZ:-82,maxZ:-81},{id:'low-roof',minX:-3,maxX:3,minY:6.2,maxY:6.4,minZ:-83,maxZ:-80}]},p={x:0,y:4,z:-80.5};
 const support=getWorldSurface({x:0,y:4,z:-81.4},{...env,solidSupports:true});assert.equal(support.blockedSolid,'low-platform');assert.equal(resolveWorldStep(p,{...p,z:-81.4},env).blocked,true);
});

test('a descending airborne body follows gravity until actual floor crossing rather than snapping down within 0.7 metres',()=>{
 let p=createWorldPlayer('gravity','Gravity',epoch,{x:0,y:4.6,z:-80});p.grounded=false;p.velocity.y=-1;
 const first=advanceWorldPlayer(p,input(1),1/60,epoch+1/60,{});assert.ok(first.position.y>4.57);assert.equal(first.grounded,false);
 const result=run(first,input(1),1,60,{});assert.equal(result.player.grounded,true);assert.ok(Math.abs(result.player.position.y-getWorldSurface(result.player.position).height)<1e-6);
});

test('invalid headroom on a platform far below cannot block clear flight, and null collider IDs remain solid',()=>{
 const env={colliders:[{id:'platform',minX:-2,maxX:2,minY:4,maxY:4.5,minZ:-82,maxZ:-81},{id:'thin-crossbeam',minX:-3,maxX:3,minY:6.2,maxY:6.4,minZ:-81.6,maxZ:-81.5}]},from={x:0,y:45,z:-81.2};assert.equal(resolveWorldStep(from,{...from,x:.2},{...env,mode:'fly'}).blocked,false);
 const wall={colliders:[{id:null,minX:-2,maxX:2,minY:3,maxY:12,minZ:-82,maxZ:-81}]};assert.equal(resolveWorldStep({x:0,y:4,z:-80},{x:0,y:4,z:-83},wall).blocked,true);
});

test('actual near-arch 6.5mm skin contact stays grounded without forcing the head into the arch, and W exits',t=>{
 const point={x:9.057437445494593,y:4.913502202842096,z:1.4607951063898088},yaw=-2.9125500000000017,skinEnvironment={...environment,solidSupports:true,solidStepUp:0};
 const support=getWorldSurface(point,skinEnvironment);assert.equal(support.id,counter.id);assert.equal(support.height,point.y);assert.equal(support.solidHeight,counterTop);assert.ok(counterTop-point.y<.012);
 const p=createWorldPlayer('skin','Skin',epoch,point);p.grounded=false;p.velocity.y=-30;const resting=run(p,input(1),.5,60).player;assert.equal(resting.grounded,true);assert.equal(resting.velocity.y,0);assert.ok(Math.abs(resting.position.y-point.y)<1e-8);assert.ok(Math.hypot(resting.position.x-point.x,resting.position.z-point.z)<1e-8);
 const intoWall=run(resting,input(1,-1,{yaw,strafe:1}),1,60);assert.ok(intoWall.player.blocked);assert.ok(intoWall.player.position.z>1.25);assert.equal(intoWall.player.grounded,true);assert.equal(intoWall.player.velocity.y,0);
 const outward=run(p,input(1,1,{yaw}),1.5,60);assert.ok(outward.player.position.z>5);assert.equal(outward.player.grounded,true);assert.equal(outward.player.velocity.y,0);assert.ok(outward.samples.every(s=>s.velocity.y>-8));
 const tooDeep=getWorldSurface({...point,y:counterTop-.02},skinEnvironment);assert.notEqual(tooDeep?.id,counter.id,'The skin fix must not expand beyond the existing 12mm tolerance');
 t.diagnostic(JSON.stringify({rest:resting.position,restGrounded:resting.grounded,intoWall:intoWall.player.position,wallReason:intoWall.player.blocked,outward:outward.player.position,skinMillimetres:(counterTop-point.y)*1000}));
});
