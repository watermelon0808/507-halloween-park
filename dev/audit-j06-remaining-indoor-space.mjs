// File-only audit. Does not start a server, Blender or browser or write assets.
import fs from 'node:fs';
import crypto from 'node:crypto';
import {manifestEnvironment}from'../tools/lib/world-v1-manifest-environment.mjs';
import {getWorldSurface,resolveWorldStep,worldDistance}from'../src/world-v1/game-rules.js';
import {getWorldEnvironment}from'../src/world-v1/environment.js';
import {createIndoorCastRouteProbe}from'../src/world-v1/park-cast.js';
import {indoorGPoint,isInsideIndoorG}from'../src/world-v1/indoor-games-g.js';
const input=process.argv.find(x=>x.startsWith('--world='))?.slice(8)??'assets/world-v1/world.json';
const filter=process.argv.find(x=>x.startsWith('--ids='))?.slice(6),resume=process.argv.find(x=>x.startsWith('--resume='))?.slice(9),pathsOnly=process.argv.includes('--paths-only');
const raw=fs.readFileSync(input),world=JSON.parse(raw),sha=crypto.createHash('sha256').update(raw).digest('hex');
const excluded=new Set(['books','apothecary','clockwork','lanterns','curios','tailor'].map(s=>'main-street-'+s));
const base=manifestEnvironment(world),phases=['day','night'].map(phase=>({phase,e:getWorldEnvironment(base,phase)}));
const native=p=>({x:p[0],y:p[2],z:-p[1]}),shape={radius:.35,bodyHeight:1.8};
function stand(p,e,body=shape){const support=getWorldSurface(p,e,.65);if(!support||Math.abs(support.height-p.y)>.7)return{ok:false,reason:'missing-floor',at:p,support};const q={...p,y:support.height},result=resolveWorldStep(q,q,{...e,...body});return result.blocked?{ok:false,reason:result.reason,at:q}:{ok:true,position:result.position};}
function line(a,b,e,body=shape){let s=stand(a,e,body);if(!s.ok)return s;let current=s.position;const count=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.08));for(let i=1;i<=count;i++){const p={x:a.x+(b.x-a.x)*i/count,y:current.y,z:a.z+(b.z-a.z)*i/count},floor=getWorldSurface(p,e,.65);if(!floor||Math.abs(floor.height-current.y)>.7)return{ok:false,reason:'unsupported-step',at:p,support:floor?.height};const q={...p,y:floor.height},result=resolveWorldStep(current,q,{...e,...body});if(result.blocked)return{ok:false,reason:result.reason,at:q};current=result.position;}return{ok:true,position:current};}
function route(points,e,body=shape){if(!points?.length)return{ok:false,reason:'no-authored-route'};let current=points[0];for(let i=1;i<points.length;i++){const result=line(current,points[i],e,body);if(!result.ok)return{...result,segment:i};current=result.position;}return{ok:true,position:current};}
function groundGraph(r,start){
 const step=.3,margin=.35,nodes=new Map(),key=(i,j)=>i+','+j;
 function project(p){const a=stand(p,phases[0].e),b=stand(p,phases[1].e);return a.ok&&b.ok&&Math.abs(a.position.y-b.position.y)<.04?a.position:null;}
 for(let ix=Math.ceil((-r.width/2+margin)/step);ix<=Math.floor((r.width/2-margin)/step);ix++)for(let iz=Math.ceil((-r.depth/2+margin)/step);iz<=Math.floor((r.depth/2-margin)/step);iz++){
  const p=project(indoorGPoint(r,ix*step,iz*step));if(p)nodes.set(key(ix,iz),{ix,iz,p});
 }
 const list=[...nodes.values()],seed=list.filter(n=>worldDistance(n.p,start)<3&&phases.every(({e})=>line(start,n.p,e).ok)).sort((a,b)=>worldDistance(a.p,start)-worldDistance(b.p,start))[0];
 if(!seed)return{nodes:list,reachable:[],reason:'No full-player floor node joins the authored entrance endpoint within a swept 3m approach',gridStep:step};
 const queue=[seed],seen=new Set([key(seed.ix,seed.iz)]),parents=new Map([[key(seed.ix,seed.iz),null]]);
 for(let i=0;i<queue.length;i++)for(const[dx,dz]of[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
  const n=queue[i],k=key(n.ix+dx,n.iz+dz),next=nodes.get(k);if(!next||seen.has(k)||!phases.every(({e})=>line(n.p,next.p,e).ok))continue;seen.add(k);parents.set(k,n);queue.push(next);
 }
 return{nodes:list,reachable:queue,gridStep:step,path(end){const pp=[];for(let n=end;n;n=parents.get(key(n.ix,n.iz)))pp.unshift(n.p);return[start,...pp];}};
}
const rows=resume?JSON.parse(fs.readFileSync(resume,'utf8')).rows:[];let completed=0;
for(const r of world.indoorGamesG.rooms.filter(r=>!excluded.has(r.id)&&(!filter||filter.endsWith('*')? !filter||r.id.startsWith(filter.slice(0,-1)):filter.split(',').includes(r.id)))){
 const resident=world.indoorResidents.find(n=>n.roomId===r.id),actor=world.paradeCast.characters.find(a=>a.id===resident?.castId),npcProbe=actor?createIndoorCastRouteProbe(actor,base):null;
 const paths=[];for(const{phase,e}of phases){
  for(const[name,points]of[['entry',r.routeNative],['external-access',r.accessRouteNative]])if(points?.length)paths.push({phase,name,...route(points.map(native),e)});
  for(const[floor,points]of(r.stairsRoutes??[]).entries())for(const[direction,p]of[['up',points],['down',points.toReversed()]])paths.push({phase,name:'stairs-'+(floor+1)+'-'+direction,...route(p.map(native),e)});
 }
 if(pathsOnly){const old=rows.find(x=>x.roomId===r.id);if(!old)throw Error('Paths-only needs an existing room graph');old.paths=paths;old.pathSupportSnapTolerance=.7;continue;}
 const authoredEnd=native(r.routeNative.at(-1)),graph=groundGraph(r,authoredEnd),targets=[];
 const standingTargets=[['console',r.console,1.8],...Object.entries(r.fixtures??{}).filter(([k])=>k!=='console'&&k!=='target').map(([k,p])=>[k,p,k.startsWith('item-')?2.1:1.8])];
 for(const[name,point,radius]of standingTargets){const near=graph.reachable.filter(n=>worldDistance(n.p,point)<=radius&&isInsideIndoorG(r,{position:n.p,mode:'walk',updatedAt:0})).sort((a,b)=>worldDistance(a.p,point)-worldDistance(b.p,point))[0];targets.push({name,point,radius,reachable:!!near,standing:near?.p,nearestReachableDistance:graph.reachable.length?Math.min(...graph.reachable.map(n=>worldDistance(n.p,point))):null});}
 let firstStep=null;if(r.stairsRoutes?.length){const p=native(r.stairsRoutes[0][0]);const n=graph.reachable.filter(n=>worldDistance(n.p,p)<.75&&phases.every(({e})=>line(n.p,p,e).ok)).sort((a,b)=>worldDistance(a.p,p)-worldDistance(b.p,p))[0];firstStep={point:p,reachableFromRoom:!!n,standing:n?.p,authoredDirect:phases.map(({phase,e})=>({phase,...line(authoredEnd,p,e)})),gridPath:n?graph.path(n):null};}
 const npc=resident&&npcProbe?{castId:resident.castId,shape:npcProbe.shape,route:resident.route,points:resident.route.map(p=>({point:p,ok:npcProbe.at(p)})),edges:resident.route.slice(1).map((p,i)=>({from:resident.route[i],to:p,ok:npcProbe.line(resident.route[i],p)})),authoredWorkSockets:r.npcWorkSockets.map(s=>({point:s.position,ok:npcProbe.at(s.position)}))}:null;
 const row={roomId:r.id,name:r.name,regionId:r.regionId,sourcePrefix:r.sourcePrefix,assetId:r.interiorAssetId??world.indoorGamesG.assetIds[r.regionId],outerDimensions:[r.width,r.depth,r.height],interiorBounds:r.interiorBounds,scaleMetadata:Object.fromEntries(['heldPropScale','furnitureScale','worktopWidthScale'].map(k=>[k,r[k]??null])),levels:r.levels??null,stairwell:r.stairwellLocal??null,stairsWidthFromSource:r.stairsRoutes?.length?(Math.min(r.width,r.depth)<9?1.12:1.5):null,paths,firstStep,groundGraph:{step:graph.gridStep,validNodes:graph.nodes.length,reachableNodes:graph.reachable.length,reason:graph.reason},targets,npc};const previous=rows.findIndex(x=>x.roomId===r.id);if(previous>=0)rows[previous]=row;else rows.push(row);completed++;fs.writeFileSync('output/J06-remaining-indoor-space-progress.json',JSON.stringify({worldSha256:sha,rows},null,2)+'\n');console.log(JSON.stringify({completed,room:r.id,pathFailures:paths.filter(p=>!p.ok).length,unreachableTargets:targets.filter(t=>!t.reachable).map(t=>t.name),firstStep:firstStep?.reachableFromRoom,npcFailure:!!npc&&(npc.points.some(p=>!p.ok)||npc.edges.some(p=>!p.ok))}));
}
const report={schemaVersion:1,worldInput:input,worldBuild:world.build,worldSha256:sha,rooms:rows.length,excludedRooms:[...excluded],playerShape:shape,rows,worldWritten:false,blenderOpened:false,browserOpened:false,scope:'Frozen in-memory I06 (or explicit --world input) file manifest. Full player cylinder swept every .08m along authored paths; .3m floor graph uses swept edges in both phases for independent entry-to-stair and work-fixture reachability. A failed authored line alone is not proof that every alternative is blocked. NPC uses the complete measured cast envelope.'};
fs.writeFileSync('output/J06-remaining-indoor-space-audit.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({report:'output/J06-remaining-indoor-space-audit.json',worldBuild:world.build,sha,rooms:rows.length,authoredPathFailures:rows.flatMap(r=>r.paths.filter(p=>!p.ok).map(p=>({room:r.roomId,...p}))).length,unreachableFirstSteps:rows.filter(r=>r.firstStep&&!r.firstStep.reachableFromRoom).map(r=>r.roomId),unreachableWorkTargets:rows.filter(r=>r.targets.some(t=>!t.reachable)).map(r=>({room:r.roomId,targets:r.targets.filter(t=>!t.reachable).map(t=>t.name)}))}));
