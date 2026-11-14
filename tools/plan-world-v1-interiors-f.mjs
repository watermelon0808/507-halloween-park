import fs from 'node:fs';
import {createWorldV1Server} from '../world-v1-server.mjs';
import {getWorldSurface,resolveWorldStep,worldDistance} from '../src/world-v1/game-rules.js';
import {getWorldEnvironment} from '../src/world-v1/environment.js';
import {getWaterVolume} from '../src/world-v1/terrain-rules.js';
const directory='assets/production/world-v1/interiors-f';fs.mkdirSync(directory,{recursive:true});
const server=await createWorldV1Server({port:0,host:'127.0.0.1'});let api;try{api=await fetch(`http://127.0.0.1:${server.port}/api/world`).then(r=>r.json());}finally{await server.close();}
const base={colliders:api.worldColliders,walkSurfaces:api.walkSurfaces,dayColliders:api.dayColliders,nightColliders:api.nightColliders,dayWalkSurfaces:api.dayWalkSurfaces,nightWalkSurfaces:api.nightWalkSurfaces},env=getWorldEnvironment(base,'night');
function point(v){return{x:v[0],y:v[1],z:v[2]};}
function project(p,environment=env){const f=getWorldSurface(p,environment);if(!f||getWaterVolume({...p,y:f.height}))return null;const q={...p,y:f.height};return resolveWorldStep(q,q,environment).blocked?null:q;}
function route(points,environment=env){const first=project(point(points[0]),environment);if(!first)return null;const samples=[first];let previous=first;for(let i=1;i<points.length;i++){const target=point(points[i]),count=Math.ceil(Math.hypot(target.x-previous.x,target.z-previous.z)/.2),start={...previous};for(let j=1;j<=count;j++){const q=project({x:start.x+(target.x-start.x)*j/count,y:previous.y,z:start.z+(target.z-start.z)*j/count},environment);if(!q||Math.abs(q.y-previous.y)>.45||resolveWorldStep(previous,q,environment).blocked)return null;samples.push(q);previous=q;}}return samples;}
const specs=[
 {id:'sky',name:'空港风向大厅',game:'wind',room:[115,100,-835],route:[[100,100,-816],[115,100,-824],[115,100,-835]],newBuilding:true},
 {id:'ocean',name:'沉冠贝壳乐堂',game:'shell',room:[350,-37.94,-117],route:[[350,-38,-99],[350,-38,-108],[350,-37.94,-117]],sourceBuilding:'regions/ocean: Marine palace interior floor'},
 {id:'underground',name:'地心阀门工坊',game:'pressure',room:[-250,-50,-547],route:[[-260,-50,-571],[-250,-50,-535],[-250,-50,-547]],newBuilding:true},
 {id:'forest',name:'树心照料屋',game:'care',room:[-335,9.4875,-395],route:[[-335,6.85,-379],[-335,9.4875,-390],[-335,9.4875,-395]],sourceBuilding:'regions/forest: Mother-tree heartwood chamber'},
 {id:'academy',name:'月下折光课堂',game:'prism',room:[-130,10.045,-727],route:[[-130,10.045,-710],[-130,10.045,-720],[-130,10.045,-727]],sourceBuilding:'regions/academy: Academy great library bearing finished floor'},
 {id:'ancient',name:'月茶灯谜馆',game:'riddle',room:[269,4.08,-351.7],route:[[277,4,-351.7],[272,4.08,-351.7],[269,4.08,-351.7]],sourceBuilding:'regions/ancient: MOON TEA floor'},
 {id:'anime',name:'结界演武候场厅',game:'parry',room:[191,4.08,-711],route:[[191,4,-699],[191,4.08,-704],[191,4.08,-711]],sourceBuilding:'regions/anime: Station actual waiting hall'}
];
const rooms=[];
for(const spec of specs){
 let samples=route(spec.route),chosen=spec;
 if(spec.newBuilding){let found=null;const host=api.npcs.find(n=>n.id===spec.id+'-host').position;
  for(let radius=18;radius<=48&&!found;radius+=4)for(let angle=0;angle<16&&!found;angle++){
   const a=angle*Math.PI/8,c={x:host.x+Math.cos(a)*radius,y:host.y+.6,z:host.z+Math.sin(a)*radius},heights=[];let clear=true;
   for(let dx=-4.5;dx<=4.5&&clear;dx+=1.5)for(let dz=-5;dz<=5;dz+=1.25){const p=project({...c,x:c.x+dx,z:c.z+dz});if(!p||Math.abs(p.y-host.y)>.7||resolveWorldStep({...p,y:p.y+.5},{...p,y:p.y+.5},env).blocked){clear=false;break;}heights.push(p.y);}
   if(!clear||Math.max(...heights)-Math.min(...heights)>.35)continue;c.y=Math.max(...heights)+.08;
   const door={x:c.x,y:c.y,z:c.z+6},candidate=route([[host.x,host.y,host.z+2],[door.x,door.y,door.z],[c.x,c.y,c.z]]);if(candidate)found={c,samples:candidate};
  }
  if(found){chosen={...spec,room:[found.c.x,found.c.y,found.c.z],route:undefined};samples=found.samples;}
 }
 const last=samples?.at(-1);rooms.push({...chosen,available:!!samples,room:last??point(chosen.room),samples:samples??[],entry:samples?.[0]??null,routeLength:samples?samples.slice(1).reduce((s,p,i)=>s+worldDistance(p,samples[i]),0):0,doorWidth:spec.newBuilding?2.8:null,npcSocket:last?{x:last.x-2.4,y:last.y,z:last.z-1}:null,console:last?{x:last.x,y:last.y,z:last.z-1.5}:null});
}
const report={schemaVersion:1,createdAt:new Date().toISOString(),scope:'Actual current-world day/night geometry planned before furnishing; no game integration or visual approval.',rooms};fs.writeFileSync(directory+'/placement-plan.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(rooms.map(r=>({id:r.id,available:r.available,room:r.room,length:r.routeLength,source:r.sourceBuilding??'new authored room'})),null,2));
