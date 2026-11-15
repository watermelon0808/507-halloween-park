import test from 'node:test';
import assert from 'node:assert/strict';
import {WORLD_V1_DATA as D,getAnalyticGroundHeight,sampleBaseSurface,isTerrainHole,getBaseTerrainCacheStats,getGroundSurface,getWaterVolume} from '../src/world-v1/terrain-rules.js';

function uncached(x,z){
 const k=D.terrainGrid.step,x0=Math.floor((x-D.terrainGrid.minX)/k)*k+D.terrainGrid.minX,z0=Math.floor((z-D.terrainGrid.minZ)/k)*k+D.terrainGrid.minZ,tx=(x-x0)/k,tz=(z-z0)/k;
 const p=(x,z)=>({x,y:getAnalyticGroundHeight(x,z),z}),a=p(x0,z0),b=p(x0+k,z0),c=p(x0+k,z0+k),e=p(x0,z0+k),tri=tx+tz<=1?[a,b,e]:[b,c,e];
 if(isTerrainHole(tri.reduce((s,p)=>s+p.x,0)/3,tri.reduce((s,p)=>s+p.z,0)/3))return null;
 const [v0,v1,v2]=tri,u={x:v1.x-v0.x,y:v1.y-v0.y,z:v1.z-v0.z},v={x:v2.x-v0.x,y:v2.y-v0.y,z:v2.z-v0.z};let n={x:u.y*v.z-u.z*v.y,y:u.z*v.x-u.x*v.z,z:u.x*v.y-u.y*v.x};if(n.y<0)n={x:-n.x,y:-n.y,z:-n.z};const length=Math.hypot(n.x,n.y,n.z)||1;
 return{id:'ground',layer:'ground',height:tx+tz<=1?a.y+(b.y-a.y)*tx+(e.y-a.y)*tz:c.y+(e.y-c.y)*(1-tx)+(b.y-c.y)*(1-tz),normal:{x:n.x/length,y:n.y/length,z:n.z/length},walkable:true};
}

test('base-grid cache is byte-exact to uncached triangles at negative coordinates, edges, water and roads',()=>{
 const points=[[D.bounds.minX,D.bounds.minZ],[D.bounds.maxX,D.bounds.maxZ],[-552.01,-952.01],[552.01,120.01],[0,0],[-328.7,-444.6],[-200,-590],[220,-100],[50,-345],[160,-840],[-300,-590]];
 for(let i=0;i<280;i++)points.push([D.bounds.minX+(i*41.73)%(D.bounds.maxX-D.bounds.minX),D.bounds.minZ+(i*33.17)%(D.bounds.maxZ-D.bounds.minZ)]);
 for(const [x,z] of points)assert.deepEqual(sampleBaseSurface(x,z),uncached(x,z),`${x},${z}`);
});

test('repeated queries reuse bounded base-grid values without retaining player or support results',()=>{
 const points=[[13.25,63.1],[-328.7,-444.6],[220,-100],[50,-345]];for(const [x,z]of points)sampleBaseSurface(x,z);
 const before=getBaseTerrainCacheStats();for(let i=0;i<100;i++)for(const[x,z]of points)sampleBaseSurface(x,z);const after=getBaseTerrainCacheStats();
 assert.equal(after.misses,before.misses);assert.equal(after.hits-before.hits,100*points.length*4);assert.equal(after.capacity,before.capacity);assert.equal(after.bytes,before.bytes);assert.ok(after.bytes<1024*1024);
 assert.equal(getGroundSurface({x:100,y:4,z:-820}).height,4);assert.equal(getGroundSurface({x:100,y:100,z:-820}).height,100);assert.equal(getGroundSurface({x:100,y:90,z:-820},{layer:'sky'}),null);
 assert.equal(getWaterVolume({x:160,y:97.7,z:-840}).layer,'sky');assert.equal(getWaterVolume({x:-300,y:-56,z:-590}).layer,'cave');
});
