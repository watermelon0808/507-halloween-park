import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {advanceWorldPlayer,advanceWorldPlayerToTime,createWorldPlayer,resolveWorldStep,startWorldAction} from '../src/world-v1/game-rules.js';
import {getWorldEnvironment} from '../src/world-v1/environment.js';
import {manifestEnvironment} from '../tools/lib/world-v1-manifest-environment.mjs';

const world=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/world.json',import.meta.url))),environment=getWorldEnvironment(manifestEnvironment(world,fileURLToPath(new URL('..',import.meta.url))),'day');
const fixture=JSON.parse(fs.readFileSync(new URL('fixtures/k3-native-ticket-slide-height.json',import.meta.url)));
const before=()=>structuredClone(fixture.beforePlayer);

test('real seq895/898 and21+41ms authority split cannot carry an interior floor height onto the outside slide',()=>{
 const p=advanceWorldPlayerToTime(before(),fixture.inputHistory,fixture.afterPlayer.updatedAt,environment),start=fixture.beforePlayer.position;
 assert.ok(Math.abs(p.position.x-fixture.afterPlayer.position.x)<1e-9);
 assert.ok(Math.abs(p.position.z-fixture.afterPlayer.position.z)<1e-9);
 assert.ok(start.y-p.position.y>0&&start.y-p.position.y<.08,'A41ms ledge departure must fall under gravity, not snap860mm');
 assert.equal(p.grounded,false,'Only the chosen outside slide may set the grounded state');
 assert.ok(p.velocity.y<0&&p.velocity.y>-1);
 assert.equal(resolveWorldStep(p.position,p.position,{...environment,airborne:true}).blocked,false);
});

test('the real outside slide continues falling to the promenade without banking gravity or snapping at the failed interior floor',()=>{
 let p=before(),largestDrop=0,sawAir=false;
 const controls=fixture.inputHistory[1].input;
 for(let i=0;i<24;i++){
  const previous=p;p=advanceWorldPlayer(p,controls,.025,p.updatedAt+.025,environment);
  largestDrop=Math.max(largestDrop,previous.position.y-p.position.y);sawAir||=!p.grounded;
  assert.equal(resolveWorldStep(p.position,p.position,{...environment,airborne:true}).blocked,false);
  assert.ok(p.velocity.y>-5,'A subsecond departure must not accumulate hidden blocked gravity');
 }
 assert.ok(sawAir);assert.ok(largestDrop<.16,'Each25ms frame must retain a continuous fall');
 assert.equal(p.grounded,true);assert.equal(p.velocity.y,0);
 assert.ok(Math.abs(p.position.y-4.059999942779541)<1e-8);
});

test('a genuinely reachable lower floor still supports the original full movement path',()=>{
 const floor=(id,x0,x1,y)=>({id,gameVertices:[[x0,y,-83],[x1,y,-83],[x1,y,-79],[x0,y,-79]]});
 const env={walkSurfaces:[floor('upper',-2,0,4.6),floor('lower',0,2,4.1)]},p=createWorldPlayer('steps','Steps',100,{x:-.1,y:4.6,z:-81}),input={seq:1,forward:0,strafe:1,lift:0,yaw:0,pitch:0,sprint:false};
 const next=advanceWorldPlayer(p,input,.05,100.05,env);
 assert.ok(next.position.x>0);assert.ok(Math.abs(next.position.y-4.1)<1e-9);assert.equal(next.grounded,true);assert.equal(next.velocity.y,0);
});

test('replanning a slide does not pass through a thin wall or clear a genuine head collision',()=>{
 const floor={id:'floor',gameVertices:[[-4,4,-84],[4,4,-84],[4,4,-76],[-4,4,-76]]},wall={id:'thin-wall',minX:-4,maxX:4,minY:4,maxY:8,minZ:-81.05,maxZ:-81};
 let p=createWorldPlayer('wall','Wall',100,{x:0,y:4,z:-80.5});
 p=advanceWorldPlayer(p,{seq:1,forward:1,strafe:1,lift:0,yaw:0,pitch:0,sprint:true},.05,100.05,{colliders:[wall],walkSurfaces:[floor]});
 assert.ok(p.position.x>0);assert.ok(p.position.z>=-80.65-1e-8);assert.equal(p.grounded,true);
 const ceiling={id:'thin-ceiling',minX:-2,maxX:2,minY:5.82,maxY:5.86,minZ:-83,maxZ:-79};
 p=startWorldAction(createWorldPlayer('head','Head',200,{x:0,y:4,z:-81}),{kind:'jump'},200).player;
 p=advanceWorldPlayer(p,{seq:1,forward:0,strafe:0,lift:0,yaw:0,pitch:0,sprint:false},.05,200.3,{colliders:[ceiling],walkSurfaces:[floor]});
 assert.equal(p.blocked,'thin-ceiling');assert.equal(p.position.y,4);
});
