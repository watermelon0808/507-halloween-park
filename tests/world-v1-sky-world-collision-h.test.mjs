import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {performance} from 'node:perf_hooks';
import{createSkyWorldCollisionH}from'../src/world-v1/sky-world-collision-h.js';import{SKY_SHAPE_H_DATA}from'../src/world-v1/sky-shape-h-data.js';
import{getGroundSurface,getWaterVolume,resolveTerrainStep}from'../src/world-v1/terrain-rules.js';
const h=createSkyWorldCollisionH(SKY_SHAPE_H_DATA),world=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/world.json',import.meta.url))),region=world.regions.find(r=>r.id==='sky');
const p=a=>({x:a[0],y:a[1],z:a[2]});const close=(a,b,e=.008)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
test('actual H08 replaces the legacy ellipse, with preserved old functional supports',()=>{
 assert.equal(h.replaceLegacyIsland,true);for(const[x,z]of[[100,-820],[100,-816],[100,-832],[22,-770],[-14,-796.8],[-14,-800.5],[-25,-780]]){const s=h.topSurface({x,y:100,z});assert.ok(s,`${x},${z}`);close(s.height,100);}
 close(h.topSurface({x:120,y:106,z:-760}).height,106);assert.ok(h.getUndersideHeight(123,-842)<35);
});
test('a real gap inside the old ellipse has neither hidden floor nor old bowl solid',()=>{
 assert.equal(h.topSurface({x:60,y:105,z:-780}),null);assert.equal(h.getRockHeights(60,-780),null);assert.equal(h.blockedAt({x:60,y:96,z:-780}),null);
 assert.notEqual(getGroundSurface({x:60,y:100,z:-780})?.layer,'sky');assert.equal(resolveTerrainStep({x:60,y:96,z:-780},{x:60,y:97,z:-780},{mode:'fly'}).blocked,false,'Client and authoritative terrain use the real opening too');
});
test('the old watercourt is an actual depressed source mesh with shallow water, not a concealed flat floor',()=>{const p={x:160,y:100,z:-840},s=getGroundSurface(p),water=getWaterVolume({...p,y:97.6});assert.ok(s.height>96.95&&s.height<97.05);assert.equal(water.id,'sky-garden');assert.equal(water.surface,98);assert.equal(resolveTerrainStep({...p,y:99},{...p,y:97.6},{mode:'dive'}).reason,'SHALLOW');});
test('original six-ring route at three body heights and arrival-core corridor remain clear',()=>{
 const rings=region.markers.filter(r=>r.role==='wind-ring').sort((a,b)=>a.sequence-b.sequence);let checks=0;
 for(let i=0;i<rings.length;i++)for(const dy of[-.65,0,.65]){const a=p(rings[i].game),b=p(rings[(i+1)%rings.length].game);a.y+=dy;b.y+=dy;assert.equal(h.traceMovement(a,b),null,'ring '+i+' offset '+dy);checks++;}
 for(const dx of[-.65,0,.65]){assert.equal(h.traceMovement({x:100+dx,y:100,z:-820},{x:100+dx,y:100,z:-832}),null);checks++;}assert.equal(checks,21);
});
test('new 16m open hall is passable, its actual stone pillars block rather than its whole bounds',()=>{
 assert.equal(h.traceMovement({x:120,y:106,z:-747},{x:120,y:106,z:-779}),null);assert.ok(h.blockedAt({x:110,y:108,z:-751}));assert.equal(h.blockedAt({x:120,y:107,z:-760}),null);
});
test('new inverted peak boundary uses actual bottom triangles, permitting flight underneath',()=>{
 const x=123,z=-842,bottom=h.getUndersideHeight(x,z);assert.ok(Number.isFinite(bottom));assert.equal(h.blockedAt({x,y:bottom-2.1,z},{bodyHeight:1.8,radius:.35}),null);assert.ok(h.blockedAt({x,y:bottom-.2,z},{bodyHeight:1.8,radius:.35}));
});
test('actual ramp bridge supports walking and blocks upward travel through its slab',()=>{
 const x=114,z=-792;const s=h.topSurface({x,y:108,z});assert.ok(s);assert.ok(s.height>100&&s.height<106.1);assert.equal(h.blockedAt({x,y:s.height,z}),null);assert.ok(h.blockedAt({x,y:s.height-1,z}));
});
test('short wide performers do not extend a phantom capsule below their grounded feet',()=>{for(const x of[-9.45,-7,-4.55]){assert.equal(h.blockedAt({x,y:100.08,z:-801},{bodyHeight:.35,radius:.6}),null);assert.ok(h.blockedAt({x,y:99,z:-801},{bodyHeight:.35,radius:.6}),'A genuinely embedded short body still meets rock');}assert.equal(h.blockedAt({x:-7,y:100.08,z:-801},{bodyHeight:1.8,radius:.35}),null);});
test('new top support is ordinary authored polygon schema and immutable source data stays unchanged',()=>{const before=JSON.stringify(SKY_SHAPE_H_DATA);assert.ok(h.walkSurfaces.length>1000);assert.ok(h.walkSurfaces.every(s=>s.gameVertices.length===3));h.traceMovement({x:60,y:96,z:-780},{x:60,y:97,z:-780});assert.equal(JSON.stringify(SKY_SHAPE_H_DATA),before);});
test('out-of-region queries avoid full-mesh scans and malformed input fails explicitly',()=>{assert.equal(h.topSurface({x:0,y:0,z:0}),null);assert.equal(h.getRockHeights(NaN,0),null);assert.equal(h.blockedAt({x:NaN,y:0,z:0}),'sky-H:invalid-body');const start=performance.now();for(let i=0;i<1000;i++)h.blockedAt({x:0,y:4,z:-20});assert.ok(performance.now()-start<1000);});
