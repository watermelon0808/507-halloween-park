const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
(async()=>{
 const {getWorldSurface,resolveWorldStep}=await import(pathToFileURL(path.resolve('src/world-v1/game-rules.js')));
 const {getWorldEnvironment}=await import(pathToFileURL(path.resolve('src/world-v1/environment.js')));
 const api=await fetch('http://127.0.0.1:8796/api/world').then(r=>r.json());
 const base={colliders:api.worldColliders,walkSurfaces:api.walkSurfaces,dayColliders:api.dayColliders,nightColliders:api.nightColliders,dayWalkSurfaces:api.dayWalkSurfaces,nightWalkSurfaces:api.nightWalkSurfaces};
 const candidates=[
  {id:'ocean-existing-path-start',position:{x:350,y:-38,z:-90},target:{x:360,y:-38,z:-50},route:[{x:354,y:-38,z:-79},{x:360,y:-38,z:-66}]},
  {id:'sky-existing-path-bend',position:{x:30,y:100,z:-790},target:{x:-25,y:100,z:-800},route:[{x:0,y:100,z:-786},{x:-20,y:100,z:-781},{x:-25,y:100,z:-777}]},
  {id:'sky-headon-terrain-candidate',position:{x:-25,y:100,z:-755},target:{x:-25,y:100,z:-800},route:[{x:-25,y:100,z:-777}]}
 ];
 const results=[];
 for(const candidate of candidates){
  const samples=[];
  for(const phase of ['day','night'])for(const giant of [false,true]){
   const environment=getWorldEnvironment(base,phase),body={radius:giant?1.05:.35,bodyHeight:giant?5.4:1.8,mode:'walk'};
   const floor=getWorldSurface(candidate.position,environment,.7),start={...candidate.position,y:floor?.height??candidate.position.y};
   const stationary=resolveWorldStep(start,start,{...environment,...body});
   const ring=[];for(let i=0;i<16;i++){const angle=i*Math.PI/8,p={...start,x:start.x+Math.cos(angle)*1.1,z:start.z+Math.sin(angle)*1.1};const step=resolveWorldStep(start,p,{...environment,...body});ring.push({angle,blocked:step.blocked||false,reason:step.reason??null,position:step.position,surface:getWorldSurface(p,environment,.7)});}
   let current=start;const route=[];for(const end of candidate.route){const begin={...current},length=Math.hypot(end.x-begin.x,end.z-begin.z),steps=Math.ceil(length/.2);for(let i=1;i<=steps;i++){const t=i/steps,intended={x:begin.x+(end.x-begin.x)*t,y:current.y,z:begin.z+(end.z-begin.z)*t},step=resolveWorldStep(current,intended,{...environment,...body});route.push({position:step.position,blocked:step.blocked||false,reason:step.reason??null,surface:step.surface?.id??null});if(step.blocked)break;current=step.position;}if(route.at(-1)?.blocked)break;}
   samples.push({phase,giant,floor,stationary,ring,route,ringClear:ring.every(r=>!r.blocked),routeClear:route.every(r=>!r.blocked)});
  }
  const dx=candidate.target.x-candidate.position.x,dz=candidate.target.z-candidate.position.z;
  results.push({...candidate,yaw:Math.atan2(-dx,-dz),samples});
 }
 const report={fixture:'Actual private D /api/world collision arrays and shared source solver; CPU only, no runtime changes or browser positioning.',createdAt:new Date().toISOString(),results};
 await fs.writeFile('output/world-v1-park-arrival-candidates-verification.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(results.map(c=>({id:c.id,yaw:c.yaw,samples:c.samples.map(s=>({phase:s.phase,giant:s.giant,floor:s.floor,stationary:s.stationary.blocked||false,ringClear:s.ringClear,routeClear:s.routeClear,firstBlocked:s.route.find(r=>r.blocked)||s.ring.find(r=>r.blocked)}))})),null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
