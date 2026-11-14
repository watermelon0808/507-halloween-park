import fs from 'node:fs';
import {createWorldV1Server} from '../world-v1-server.mjs';
import {getWorldSurface,resolveWorldStep,worldDistance} from '../src/world-v1/game-rules.js';
import {getWorldEnvironment} from '../src/world-v1/environment.js';
const folder='assets/production/world-v1/quidditch-f';fs.mkdirSync(folder,{recursive:true});
const server=await createWorldV1Server({port:0,host:'127.0.0.1'});let api;
try{api=await fetch(`http://127.0.0.1:${server.port}/api/world`).then(r=>r.json());}finally{await server.close();}
const base={colliders:api.worldColliders,walkSurfaces:api.walkSurfaces,dayColliders:api.dayColliders,nightColliders:api.nightColliders,dayWalkSurfaces:api.dayWalkSurfaces,nightWalkSurfaces:api.nightWalkSurfaces};
const environments=['day','night'].map(phase=>[phase,getWorldEnvironment(base,phase)]);
const center={x:-80,y:34,z:-590};
const samples=[];
for(let x=-130;x<=-30;x+=10)for(let z=-615;z<=-565;z+=10)for(const y of[24,34,48])samples.push({x,y,z});
const flight=[];for(const[phase,environment]of environments){const failures=[];for(const p of samples){const r=resolveWorldStep(p,p,{...environment,mode:'fly'});if(r.blocked)failures.push({p,reason:r.reason});}flight.push({phase,samples:samples.length,failures});}
const approaches=[];
for(const x of[-150,-140,-130,-120,-110])for(const z of[-666,-660,-654,-648]){
 const p={x,y:11,z},night=environments[1][1],f=getWorldSurface(p,night);if(!f)continue;p.y=f.height;
 const route=[];let before={x:-130,y:10.045,z:-674},good=true;
 for(let i=1,n=Math.ceil(worldDistance(before,p)/.2),start={...before};i<=n;i++){
  const q={x:start.x+(p.x-start.x)*i/n,y:before.y,z:start.z+(p.z-start.z)*i/n},surface=getWorldSurface({...q,y:q.y+.6},night);if(!surface){good=false;break;}q.y=surface.height;
  const result=resolveWorldStep(before,q,night);if(result.blocked||Math.abs(q.y-before.y)>.4){good=false;break;}route.push(q);before=q;
 }
 if(!good)continue;
 let previous={...p,y:p.y+1.6},clear=true;const target={x:-128,y:28,z:-615};
 for(let i=1,n=Math.ceil(worldDistance(previous,target)/.4),start={...previous};i<=n;i++){
  const q={x:start.x+(target.x-start.x)*i/n,y:start.y+(target.y-start.y)*i/n,z:start.z+(target.z-start.z)*i/n};if(environments.some(([,e])=>resolveWorldStep(previous,q,{...e,mode:'fly'}).blocked)){clear=false;break;}previous=q;
 }
 if(clear)approaches.push({position:p,walkLength:route.length*.2,route});
}
const report={createdAt:new Date().toISOString(),center,flight,approaches};fs.writeFileSync(folder+'/placement-plan.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({flight:flight.map(r=>({phase:r.phase,samples:r.samples,failures:r.failures.length,examples:r.failures.slice(0,2)})),approaches:approaches.map(({position,walkLength})=>({position,walkLength}))},null,2));
