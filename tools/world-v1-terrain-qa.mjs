import fs from 'node:fs';import path from 'node:path';
import {WORLD_V1_DATA as D,sampleBaseSurface,getRoadSamples,getRoadHeightAt,getBridgeSamples}from '../src/world-v1/terrain-rules.js';
const root=path.resolve(import.meta.dirname,'..'),points=[];
for(let z=-900;z<80;z+=97.3)for(let x=-510;x<510;x+=113.7){const q=sampleBaseSurface(x,z);if(q)points.push({id:'base',x,z,expected:q.height});}
for(const r of D.roads){const ps=getRoadSamples(r.id,1);for(let i=4;i<ps.length-2;i+=Math.max(1,Math.floor(ps.length/12))){const a=ps[i],b=ps[i+1],x=(a.x+b.x)/2,z=(a.z+b.z)/2;if(r.b==='lift-top'&&Math.hypot(x-D.cave.lift.top.x,z-D.cave.lift.top.z)<5)continue;points.push({id:r.id,x,z,expected:getRoadHeightAt(r.id,x,z)});}}
const bridges=D.bridges.map(b=>({...b,path:getBridgeSamples(b.id,2)}));
fs.writeFileSync(path.join(root,'assets/production/world-v1/terrain/qa-points.json'),JSON.stringify({points,bridges,sourceData:D}));console.log('TERRAIN_QA_POINTS',points.length);
