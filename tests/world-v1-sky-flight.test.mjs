import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createWorldNPCs,interactWorldNPC,advanceWorldQuest,applyWorldTransit} from '../src/world-v1/npcs.js';
import {WORLD_LIMITS,createWorldPlayer,advanceWorldPlayerToTime,startWorldAction,createWorldAction,getWorldSurface,worldDistance} from '../src/world-v1/game-rules.js';
import {getWorldEnvironment} from '../src/world-v1/environment.js';

const read=p=>JSON.parse(fs.readFileSync(new URL('../'+p,import.meta.url))),world=read('assets/world-v1/world.json');
const layouts=Object.fromEntries(['common','sky','forest','underground','ocean','academy','ancient','anime'].map(id=>{const m=world.regions.find(r=>r.id===id);return[id,m.colliders?m:read('assets/production/world-v1/regions/'+id+'/layout.json')]}));
const componentIds=[...(world.park?.components??[]),...(world.life?.components??[]),...(world.streets?.components??[]),...(world.adventures?.components??[]),world.academyAdventure?.assetId,world.forestAdventure?.assetId,world.quidditch?.assetId,...Object.values(world.indoorGamesG?.assetIds??{})];
const components=[...Object.values(layouts),world.practicals,world.corrections,world.seasonal,world.photoProps,...new Set(componentIds.filter(Boolean).map(id=>world[id]??(id===world.academyAdventure?.assetId?world.academyAdventure.art:id===world.forestAdventure?.assetId?world.forestAdventure.art:null)))].filter(Boolean);
const environment=getWorldEnvironment({colliders:[...components.flatMap(c=>c.colliders??[]),...read('assets/world-v1/terrain-extra-colliders.json').boxes],walkSurfaces:components.flatMap(c=>c.walkSurfaces??[]),dayColliders:components.flatMap(c=>c.dayColliders??[]),dayWalkSurfaces:components.flatMap(c=>c.dayWalkSurfaces??[])},'day');
const npcs=createWorldNPCs({layouts,park:world.park}),host=npcs.find(n=>n.id==='sky-host'),rings=npcs.filter(n=>n.role==='wind-ring').sort((a,b)=>a.sequence-b.sequence);
host.position.y=getWorldSurface(host.position,environment).height;
const offset=(ring,along,side=0,up=0)=>({x:ring.position.x+ring.normal.x*along-ring.normal.z*side,y:ring.position.y-WORLD_LIMITS.bodyHeight/2+up,z:ring.position.z+ring.normal.z*along+ring.normal.x*side});
function fixture(){let time=1000,p=createWorldPlayer('sky-student','Sky student',time,host.position),seq=0;p=interactWorldNPC(p,host,'start',time,{environment}).player;
 const tick=(dt=.05,values={})=>{time+=dt;p=advanceWorldPlayerToTime(p,{seq:++seq,forward:0,strafe:0,lift:0,yaw:p.yaw,pitch:0,sprint:false,...values},time,environment);p=advanceWorldQuest(p,time,npcs);return p;};
 const flyTo=goal=>{let attempts=0;while(worldDistance(p.position,goal)>.08&&attempts++<1600){const dx=goal.x-p.position.x,dy=goal.y-p.position.y,dz=goal.z-p.position.z,h=Math.hypot(dx,dz);tick(.05,{forward:Math.min(1,h/(WORLD_LIMITS.flySpeed*.05)),lift:Math.max(-1,Math.min(1,dy/(WORLD_LIMITS.flyLiftSpeed*.05))),yaw:Math.atan2(-dx,-dz)});}assert.ok(attempts<1600,JSON.stringify({goal,position:p.position,blocked:p.blocked}));};
 return{get time(){return time},get player(){return p},set player(v){p=v},tick,flyTo,beginFlight(){const r=startWorldAction(p,{kind:'broom'},time,environment);assert.ifError(r.error);p=r.player;while(p.mode!=='fly'||p.action)tick();}};
}

test('ring planes and clear aperture match the actual exported Blender torus vertices',t=>{
 const bytes=fs.readFileSync(new URL('../assets/world-v1/regions/sky.glb',import.meta.url)),length=bytes.readUInt32LE(12),gltf=JSON.parse(bytes.subarray(20,20+length)),bin=28+length,vertices=[];
 for(const node of gltf.nodes.filter(n=>n.name.includes('E2_bronze'))){assert.equal(node.matrix,undefined);assert.equal(node.translation,undefined);for(const primitive of gltf.meshes[node.mesh].primitives){const a=gltf.accessors[primitive.attributes.POSITION],v=gltf.bufferViews[a.bufferView];assert.equal(a.componentType,5126);for(let i=0;i<a.count;i++){const at=bin+(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??12);vertices.push({x:bytes.readFloatLE(at),y:bytes.readFloatLE(at+4),z:bytes.readFloatLE(at+8)});}}}
 const evidence=[];
 for(const ring of rings){const points=vertices.filter(p=>worldDistance(p,ring.position)<3.6),plane=p=>(p.x-ring.position.x)*ring.normal.x+(p.y-ring.position.y)*ring.normal.y+(p.z-ring.position.z)*ring.normal.z,radial=points.map(p=>Math.sqrt(Math.max(0,worldDistance(p,ring.position)**2-plane(p)**2))),inner=Math.min(...radial),outer=Math.max(...radial);assert.ok(points.length>=640);assert.ok(Math.abs(inner-3.06)<.0001,JSON.stringify({ring:ring.id,inner}));assert.ok(Math.abs(outer-3.34)<.0001);assert.ok(points.every(p=>Math.abs(plane(p))<.141));assert.ok(Math.abs(ring.innerRadius-inner)<.0001);evidence.push({id:ring.id,normal:ring.normal,inner,outer,vertices:points.length});}
 t.diagnostic('Actual GLB float vertices, no renderer: '+JSON.stringify(evidence));
});

test('actual shared broom physics flies all six authored planes in order, lands, turns in once and can replay',t=>{
 const f=fixture();f.beginFlight();f.flyTo({...f.player.position,y:139});f.flyTo({...offset(rings[0],-6),y:139});f.flyTo(offset(rings[0],-6));
 for(const[stage,ring]of rings.entries()){if(stage)f.flyTo(offset(ring,-.8));assert.equal(f.player.quest.active.stage,stage);f.flyTo(offset(ring,.8));assert.equal(f.player.quest.active.stage,stage+1,ring.id);assert.match(f.player.quest.active.challenge.notice,stage===5?/按 F/:/下一环/);}
 f.flyTo({...f.player.position,y:139});f.flyTo({...host.position,y:139});f.flyTo({...host.position,y:host.position.y+3});
 assert.match(interactWorldNPC(f.player,host,'finish',f.time,{environment}).error,/降落/);assert.deepEqual(f.player.quest.completed,[]);
 const landing=startWorldAction(f.player,{kind:'broom'},f.time,environment);assert.ifError(landing.error);f.player=landing.player;for(let i=0;i<120&&f.player.action;i++)f.tick();assert.equal(f.player.mode,'walk');assert.equal(f.player.grounded,true);assert.equal(f.player.quest.active.challenge.landed,true);
 const result=interactWorldNPC(f.player,host,'finish',f.time,{environment});assert.equal(result.error,undefined);f.player=result.player;assert.deepEqual(f.player.quest.completed,['sky']);assert.equal(f.player.quest.active,null);
 f.player=interactWorldNPC(f.player,host,'start',f.time+.05,{environment}).player;assert.equal(f.player.quest.active.stage,0);assert.equal(f.player.quest.active._flight.landedAt,null);assert.deepEqual(f.player.quest.completed,['sky']);
 t.diagnostic('Shared solver flight, actual authored complete collision environment, real broom takeoff/landing phases. No position or stage injection during the successful course. Flight elapsed seconds: '+(f.time-1000));
});

test('hovering, reverse flight, clipped aperture, wrong order, giant form, clock gaps and teleports cannot collect rings; a missed ring can be retried',()=>{
 for(const condition of['hover','reverse','edge','wrong-order','giant','clock-gap','epoch-teleport','long-teleport','walk']){
  const f=fixture(),ring=condition==='wrong-order'?rings[1]:rings[0];f.player.mode=condition==='walk'?'walk':'fly';f.player.grounded=false;f.player.position=condition==='hover'?{...ring.position}:offset(ring,condition==='reverse'?.2:-.2,condition==='edge'?2.8:0);if(condition==='giant')f.player.giantUntil=f.time+10;
  f.player=advanceWorldQuest(f.player,f.time,npcs);f.player.position=condition==='hover'?{...ring.position}:offset(ring,condition==='reverse'?-.2:condition==='long-teleport'?30:.2,condition==='edge'?2.8:0);if(condition==='epoch-teleport')f.player.travelEpoch=1;
  f.player=advanceWorldQuest(f.player,f.time+(condition==='clock-gap'?1:.05),npcs);assert.equal(f.player.quest.active.stage,0,condition);assert.deepEqual(f.player.quest.completed,[]);
 }
 const f=fixture(),ring=rings[0];f.player.mode='fly';f.player.position=offset(ring,.2);f.player=advanceWorldQuest(f.player,f.time,npcs);f.player.position=offset(ring,-.2);f.player=advanceWorldQuest(f.player,f.time+.05,npcs);assert.match(f.player.quest.active.challenge.notice,/反向/);f.player.position=offset(ring,.2);f.player=advanceWorldQuest(f.player,f.time+.1,npcs);assert.equal(f.player.quest.active.stage,1);assert.match(f.player.quest.active.challenge.notice,/下一环 2/);
 for(let i=3;i<40;i++)f.player=advanceWorldQuest(f.player,f.time+i*.05,npcs);assert.ok(f.player.quest.active.challenge.notice.length<200,'next-ring hints must not accumulate each tick');
});

test('voluntary transit cancels the course, forced epoch travel resets it, and grounded mode alone cannot fake a landing',()=>{
 const f=fixture();f.player.quest.active.stage=3;f.player.action=createWorldAction('zone-transit',f.time,{windup:3,active:2,recovery:.7},{target:{x:0,y:4,z:-80}});f.player=advanceWorldQuest(f.player,f.time+.05,npcs);assert.equal(f.player.quest.active,null);f.player=applyWorldTransit(f.player,f.time+5);assert.equal(f.player.position.x,0);assert.deepEqual(f.player.quest.completed,[]);
 f.player.position={...host.position};f.player.action=null;f.player=interactWorldNPC(f.player,host,'start',f.time+6,{environment}).player;assert.equal(f.player.quest.active.stage,0);
 f.player.quest.active.stage=6;f.player.quest.active.objectivesCompletedAt=f.time;f.player.mode='walk';f.player.grounded=true;assert.match(interactWorldNPC(f.player,host,'finish',f.time+7,{environment}).error,/降落/);
 f.player.travelEpoch=(f.player.travelEpoch??0)+1;f.player=advanceWorldQuest(f.player,f.time+7,npcs);assert.equal(f.player.quest.active.stage,0);assert.equal(f.player.quest.active._flight.landedAt,null);assert.deepEqual(f.player.quest.completed,[]);
});
