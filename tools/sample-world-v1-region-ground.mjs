import fs from 'node:fs';
import crypto from 'node:crypto';
import {getGroundSurface,isTerrainHole,getRoadSamples} from '../src/world-v1/terrain-rules.js';
const path='assets/production/world-v1/terrain/shared-terrain.json';
const shared=JSON.parse(fs.readFileSync(path,'utf8')),g=shared.terrainGrid;
const columns=Math.round((g.maxX-g.minX)/g.step)+1,rows=Math.round((g.maxZ-g.minZ)/g.step)+1,heights=[];
for(let iz=0;iz<rows;iz++)for(let ix=0;ix<columns;ix++){
 const x=g.minX+ix*g.step,z=g.minZ+iz*g.step;
 const surface=getGroundSurface({x,y:200,z},{layer:'ground'});
 heights.push(isTerrainHole(x,z)||!surface?null:Math.round(surface.height*100000)/100000);
}
fs.mkdirSync('assets/production/world-v1/regions',{recursive:true});
const rules='src/world-v1/terrain-rules.js';
const sampledRoads=shared.roads.map(road=>({id:road.id,width:road.width,points:getRoadSamples(road.id,2).map(({x,y,z})=>({x,y,z}))}));
fs.writeFileSync('assets/production/world-v1/regions/ground-reference.json',JSON.stringify({source:path,sourceSha256:crypto.createHash('sha256').update(fs.readFileSync(path)).digest('hex'),rules,rulesSha256:crypto.createHash('sha256').update(fs.readFileSync(rules)).digest('hex'),coordinates:'game X,H,Z; sampled from getGroundSurface layer ground at grid vertices; not independent physics',grid:g,columns,rows,heights,sampledRoads}));
process.stdout.write(JSON.stringify({columns,rows,samples:heights.length}));
