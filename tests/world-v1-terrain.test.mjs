import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {WORLD_V1_DATA as D,getGroundSurface,getWaterVolume,getWaterFootprint,getFlightEnvelope,isInDryCityAir,resolveTerrainStep,getRoadSamples,getBridgeFrame,getBridgeSupports,isLiftShaft,sampleBaseSurface,getAnalyticGroundHeight,getSkyUnderside}from '../src/world-v1/terrain-rules.js';
const close=(a,b,eps=1e-5)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`);

test('world-v1 canonical authoring JSON and browser data are identical, without old runtime imports',()=>{
 assert.deepEqual(JSON.parse(fs.readFileSync(new URL('../assets/production/world-v1/terrain/shared-terrain.json',import.meta.url),'utf8')),D);
 assert.match(fs.readFileSync(new URL('../src/world-v1/terrain-rules.js',import.meta.url),'utf8'),/from '.\/terrain-data.js'/);
 assert.equal(D.bridges.filter(b=>b.navigableCrossing!==false).length,10);assert.equal(D.bridges.length,11);assert.equal(D.roads.length,21);
});
test('auto support distinguishes three dimensional floors and never lifts the ground into sky',()=>{
 close(getGroundSurface({x:100,y:4,z:-820}).height,4);
 close(getGroundSurface({x:100,y:100,z:-820}).height,100);
 close(getGroundSurface({x:-260,y:-50,z:-575}).height,-50);
 assert.ok(getGroundSurface({x:-260,y:50,z:-575}).height>0);
 assert.equal(getGroundSurface({x:100,y:90,z:-820},{layer:'sky'}),null);
});
test('ground sampling follows exactly the two exported grid triangles, not bilinear interpolation',()=>{
 const x=-328.7,z=-444.6,k=D.terrainGrid.step,x0=Math.floor((x-D.terrainGrid.minX)/k)*k+D.terrainGrid.minX,z0=Math.floor((z-D.terrainGrid.minZ)/k)*k+D.terrainGrid.minZ;
 const tx=(x-x0)/k,tz=(z-z0)/k,h=(a,b)=>getAnalyticGroundHeight(a,b),a=h(x0,z0),b=h(x0+k,z0),c=h(x0+k,z0+k),e=h(x0,z0+k);
 close(sampleBaseSurface(x,z).height,tx+tz<=1?a+(b-a)*tx+(e-a)*tz:c+(e-c)*(1-tx)+(b-c)*(1-tz));
});
test('all bridges provide dry8m support while the water below stays independently queryable',()=>{
 for(const b of D.bridges){const f=getBridgeFrame(b.id);close(getGroundSurface({...f,y:b.deck}).height,b.deck);assert.equal(getWaterVolume({...f,y:b.deck}),null);if(b.navigableCrossing!==false){assert.ok(getGroundSurface({...f,y:0}).height<.7);assert.ok(b.archMin>=6);}}
});
test('wet river and lake share real depth while upper pond and sky keep separate levels',()=>{
 const pond=getWaterVolume({x:-330,y:13,z:-440});assert.equal(pond.surface,14);assert.ok(pond.bottom<14);
 const sky=getWaterVolume({x:160,y:97.7,z:-840});assert.equal(sky.surface,98);assert.equal(sky.layer,'sky');
 const cave=getWaterVolume({x:-300,y:-56,z:-590});assert.equal(cave.surface,-55);assert.equal(cave.layer,'cave');
 const bay=getWaterVolume({x:220,y:-3,z:-100});assert.equal(bay.surface,0);assert.ok(bay.bottom<-3);
 assert.equal(getWaterVolume({x:0,y:8,z:-330}),null);
});
test('dry kingdom floor and airlock exclude water, body/head must remain in air',()=>{
 close(getGroundSurface({x:350,y:-38,z:-90}).height,-38);assert.equal(getWaterVolume({x:350,y:-37,z:-90}),null);
 assert.equal(isInDryCityAir({x:350,y:-38,z:-90},5.4),true);
 assert.equal(isInDryCityAir({x:421,y:-38,z:-90},5.4),false);
});
test('west gate is the only city mode transition; leaving retains deep position',()=>{
 const enter=resolveTerrainStep({x:277.8,y:-38,z:-90},{x:278.2,y:-38,z:-90},{mode:'dive'});assert.equal(enter.blocked,false);assert.equal(enter.mode,'walk');close(enter.position.y,-38);
 const leave=resolveTerrainStep({x:278.2,y:-38,z:-90},{x:277.8,y:-38,z:-90},{mode:'walk'});assert.equal(leave.blocked,false);assert.equal(leave.mode,'dive');close(leave.position.y,-38);
 assert.equal(resolveTerrainStep({x:421.5,y:-38,z:-90},{x:422.5,y:-38,z:-90},{mode:'walk'}).reason,'DOME');
 assert.equal(resolveTerrainStep({x:260,y:-37,z:-90},{x:440,y:-37,z:-90},{mode:'dive'}).reason,'DOME');
});
test('continuous legal outside ascent reaches115 and sky landing support100; rock sweep still blocks',()=>{
 let p={x:-90,y:20,z:-780};for(let y=20.5;y<=115;y+=.5){const r=resolveTerrainStep(p,{...p,y},{mode:'fly'});assert.equal(r.blocked,false,JSON.stringify(r));p=r.position;}
 const cross=resolveTerrainStep(p,{x:-40,y:115,z:-800},{mode:'fly'});assert.equal(cross.blocked,false);
 assert.equal(getFlightEnvelope({x:100,y:115,z:-820}).max,140);
 assert.equal(resolveTerrainStep({x:100,y:55,z:-820},{x:100,y:70,z:-820},{mode:'fly'}).reason,'sky-rock');
 close(getSkyUnderside(100,-820),42.87295530300152); // H08 source bottom triangle, replacing the legacy analytic bowl.
});
test('a walk off elevated support does not teleport straight to ground',()=>{
 const p={x:269.8,y:100,z:-820},r=resolveTerrainStep(p,{x:270.6,y:99.8,z:-820},{mode:'walk'});assert.equal(r.blocked,false);close(r.position.y,99.8);
});
test('bridge vault rejects a body intersecting stone and allows its real clear opening',()=>{
 const f=getBridgeFrame(D.bridges[0].id);
 assert.equal(resolveTerrainStep({...f,y:5.5},{...f,y:5.6},{mode:'fly'}).reason,'bridge-vault');
 assert.equal(resolveTerrainStep({...f,y:4},{...f,y:4.1},{mode:'fly'}).blocked,false);
});
test('all public ground roads can be followed continuously at their authored centerline heights',()=>{
 for(const road of D.roads.filter(r=>r.layer==='ground')){const ps=getRoadSamples(road.id,.5);let previous=ps[0];for(const p of ps.slice(1)){if(road.b==='lift-top'&&isLiftShaft(p.x,p.z))break;const r=resolveTerrainStep(previous,p,{mode:'walk'});assert.equal(r.blocked,false,`${road.id}: ${JSON.stringify({p,r})}`);assert.equal(r.mode,'walk',road.id);assert.ok(Math.abs(r.position.y-p.y)<.71,road.id);previous=r.position;}}
});
test('cave switchback is a walkable continuous route under actual ceiling contract',()=>{
 const ps=getRoadSamples(D.cave.rampRoadId,.5);let previous=ps[0];for(const p of ps.slice(1)){const r=resolveTerrainStep(previous,p,{mode:'walk'});assert.equal(r.blocked,false,JSON.stringify({p,r}));assert.equal(r.mode,'walk');previous=r.position;}close(previous.y,-50);
});
test('invalid points, modes, body volumes and world bounds are rejected',()=>{
 for(const next of [{x:NaN,y:0,z:0},{x:553,y:4,z:0}])assert.equal(resolveTerrainStep({x:0,y:4,z:0},next).blocked,true);
 assert.equal(resolveTerrainStep({x:0,y:4,z:0},{x:0,y:4,z:0},{bodyHeight:-1}).blocked,true);
 assert.equal(resolveTerrainStep({x:0,y:4,z:0},{x:0,y:4,z:0},{mode:'noclip'}).blocked,true);
});
test('derived cave route preserves a maximum grade below the approved14.8percent',()=>{const ps=getRoadSamples(D.cave.rampRoadId,.5);for(let i=1;i<ps.length;i++)assert.ok(Math.abs(ps[i].y-ps[i-1].y)/Math.hypot(ps[i].x-ps[i-1].x,ps[i].z-ps[i-1].z)<=.1481);});
test('real lift shaft has an open top, not a false walkable road cap',()=>{const p=D.cave.lift.top,s=getGroundSurface(p);assert.ok(s.height<0);assert.equal(isLiftShaft(p.x,p.z),true);});
test('active jump preserves airborne height and still lands on the physical floor',()=>{const p={x:0,y:4,z:-80};close(resolveTerrainStep(p,{...p,y:4.5},{mode:'walk',airborne:true}).position.y,4.5);close(resolveTerrainStep({...p,y:4.5},p,{mode:'walk',airborne:true}).position.y,4);});
test('free flight cannot bypass the ground into buried rock in one long move',()=>{assert.equal(resolveTerrainStep({x:-500,y:10,z:-300},{x:-500,y:-20,z:-300},{mode:'fly'}).reason,'GROUND');});
test('lake bridge piles are actual body obstacles outside the clear opening',()=>{const b=getBridgeSupports('moon-bridge--1')[0],p={x:b.x,y:3,z:b.z};assert.equal(resolveTerrainStep(p,p,{mode:'fly'}).reason,'bridge-pier');});
