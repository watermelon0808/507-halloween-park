import fs from 'node:fs/promises';
import * as THREE from 'three';
import {createWorld} from '../src/world.js';
import {ALL_TICKET_NPCS} from '../src/ride-state.js';
import {ARCADE_STALLS,DISTRICTS} from '../src/expansion-rules.js';
import {QUESTS} from '../src/quest-rules.js';
import {SITES} from '../src/adventure-rules.js';
import {getTrainRailSamples} from '../src/train-track.js';
globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},strokeRect(){},fillText(){}})})};
const scene=new THREE.Scene(),world=createWorld(scene),root=scene.getObjectByName('Halloween Park');root.updateMatrixWorld(true);
const region={minX:-64,maxX:64,minZ:-68,maxZ:100},inside=(x,z)=>x>region.minX&&x<region.maxX&&z>region.minZ&&z<region.maxZ;
const park=root.getObjectByName('park-landscape'),festival=root.getObjectByName('festival-landscape');
const placements=park.userData.placements.filter(p=>!inside(p.x,p.z)),counts={};for(const p of placements)counts[p.kind]=(counts[p.kind]||0)+1;
const m=new THREE.Matrix4(),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3(),box=new THREE.Box3();
const batches=[];
for(const group of [park,festival])for(const object of group.children){
  if(!object.isInstancedMesh)continue;const transforms=[];
  for(let i=0;i<object.count;i++){object.getMatrixAt(i,m);m.premultiply(object.matrixWorld);m.decompose(p,q,s);if(inside(p.x,p.z)||Math.max(s.x,s.y,s.z)<1e-7)continue;transforms.push({position:{x:p.x,y:p.y,z:p.z},scale:{x:s.x,y:s.y,z:s.z},quaternion:{x:q.x,y:q.y,z:q.z,w:q.w}});}
  if(transforms.length)batches.push({group:group.name,name:object.name,count:transforms.length,transforms});
}
const festivalRoads=festival.children.filter(o=>o.name.startsWith('festival-road-')).map(o=>{box.setFromObject(o);return{id:o.name,x:(box.min.x+box.max.x)/2,z:(box.min.z+box.max.z)/2,width:box.max.x-box.min.x,depth:box.max.z-box.min.z,y:box.max.y};});
const worldRoads=[],worldLamps=[],globalPools=[];
for(const object of root.children){
 if(!object.isMesh||!object.userData.legacyMainScenery||object.visible===false)continue;
 if(object.isInstancedMesh){const poses=[];for(let i=0;i<object.count;i++){object.getMatrixAt(i,m);m.premultiply(object.matrixWorld);m.decompose(p,q,s);if(!inside(p.x,p.z))poses.push({position:{x:p.x,y:p.y,z:p.z},scale:{x:s.x,y:s.y,z:s.z},quaternion:{x:q.x,y:q.y,z:q.z,w:q.w}});}if(poses.length)globalPools.push({name:object.name,geometry:object.geometry.name,type:object.geometry.type,parameters:object.geometry.parameters,transforms:poses});continue;}
 const params=object.geometry.parameters||{};
 if(object.material===world.surfaces.paving&&params.height<.2){box.setFromObject(object);const b={minX:box.min.x,maxX:box.max.x,minZ:box.min.z,maxZ:box.max.z,y:box.max.y};const push=(a,c,d,e)=>{if(c-a>.02&&e-d>.02)worldRoads.push({id:`outer-road-${worldRoads.length}`,x:(a+c)/2,z:(d+e)/2,width:c-a,depth:e-d,y:b.y});};push(b.minX,Math.min(b.maxX,region.minX),b.minZ,b.maxZ);push(Math.max(b.minX,region.maxX),b.maxX,b.minZ,b.maxZ);const x0=Math.max(b.minX,region.minX),x1=Math.min(b.maxX,region.maxX);if(x1>x0){push(x0,x1,b.minZ,Math.min(b.maxZ,region.minZ));push(x0,x1,Math.max(b.minZ,region.maxZ),b.maxZ);} }
 if(params.radiusTop===.1&&params.radiusBottom===.14&&params.height>=3&&!inside(object.position.x,object.position.z))worldLamps.push({x:object.position.x,y:0,z:object.position.z,height:params.height+.63});
}
const output={region,counts,placements,batches,festivalRoads,worldRoads,worldLamps,globalPools,trainSamples:getTrainRailSamples().map(s=>s.position),arcadeMarkers:ARCADE_STALLS.map(n=>({id:n.id,position:n.position})),districts:DISTRICTS,colliders:world.colliders,protectedPoints:[...Object.values(ALL_TICKET_NPCS).map(n=>n.position),...ARCADE_STALLS.map(n=>n.position),...QUESTS.map(n=>n.position),...Object.values(SITES)]};
await fs.mkdir(new URL('../assets/production/outer-park-environment-v1/',import.meta.url),{recursive:true});
await fs.writeFile(new URL('../assets/production/outer-park-environment-v1/layout.json',import.meta.url),JSON.stringify(output,null,2));
console.log(JSON.stringify({outsideParkPlacements:counts,festivalRoads:festivalRoads.length,staticBatchTypes:batches.map(b=>({name:b.name,count:b.count}))}));
