// Read-only authoritative arrival/alternate-route checks on frozen I06.
import fs from'node:fs';import{createHash}from'node:crypto';
import{manifestEnvironment}from'./lib/world-v1-manifest-environment.mjs';
import{getWorldSurface,resolveWorldStep,advanceWorldPlayer,createWorldPlayer,worldDistance}from'../src/world-v1/game-rules.js';
import{getWorldEnvironment}from'../src/world-v1/environment.js';
import{isInsideIndoorG}from'../src/world-v1/indoor-games-g.js';
const worldFile='.runtime/world-v1-published/20261114I/assets/world-v1/world.json',raw=fs.readFileSync(worldFile),w=JSON.parse(raw),sha=createHash('sha256').update(raw).digest('hex'),audit=JSON.parse(fs.readFileSync('output/remaining-indoor-space-audit.json'));
if(audit.worldSha256!==sha)throw Error('World snapshot mismatch');
const base=manifestEnvironment(w),modes=['day','night'].map(phase=>({phase,e:getWorldEnvironment(base,phase)})),native=p=>({x:p[0],y:p[2],z:-p[1]}),point=p=>Array.isArray(p)?{x:p[0],y:p[1],z:p[2]}:p;
const only=process.argv.find(a=>a.startsWith('--ids='))?.slice(6)?.split(','),resume=process.argv.includes('--resume'),padding=Number(process.argv.find(a=>a.startsWith('--padding='))?.slice(10)??3),reverse=process.argv.includes('--reverse');
function stand(p,e){const s=getWorldSurface(p,e,.65);if(!s||Math.abs(s.height-p.y)>.7)return{ok:false,reason:'no-nearby-registered-support',point:p,surface:s};const q={...p,y:s.height},step=resolveWorldStep(q,q,e);return step.blocked?{ok:false,reason:step.reason,point:q}:{ok:true,point:step.position,surface:s};}
function line(a,b,e){let start=stand(a,e);if(!start.ok)return start;let current=start.point;const n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.1));for(let i=1;i<=n;i++){const p={x:a.x+(b.x-a.x)*i/n,y:current.y,z:a.z+(b.z-a.z)*i/n},s=getWorldSurface(p,e,.65);if(!s||Math.abs(s.height-current.y)>.7)return{ok:false,reason:'unregistered-or-large-step',point:p,surface:s,from:current};const q={...p,y:s.height},step=resolveWorldStep(current,q,e);if(step.blocked)return{ok:false,reason:step.reason,point:q,from:current};current=step.position;}return{ok:true,point:current};}
function route(pp,e){let current=pp[0];for(let i=1;i<pp.length;i++){const r=line(current,pp[i],e);if(!r.ok)return{...r,segment:i};current=r.point;}return{ok:true,point:current};}
function alternate(start,target,bounds){
 const step=.35,seed=stand(start,modes[0].e);if(!seed.ok)return{ok:false,reason:'Map arrival lacks supported start',start:seed};if(!stand(target,modes[0].e).ok)return{ok:false,reason:'Room endpoint lacks registered support'};
 const key=p=>[Math.round((p.x-start.x)/step),Math.round((p.z-start.z)/step),Math.round(p.y/.05)].join(','),queue=[],visited=new Map([[key(seed.point),0]]);let current;
 const score=n=>n.cost+worldDistance(n.p,target),push=n=>{let i=queue.length;queue.push(n);while(i){const p=(i-1)>>1;if(score(queue[p])<=score(n))break;queue[i]=queue[p];i=p;}queue[i]=n;},pop=()=>{const first=queue[0],last=queue.pop();if(queue.length){let i=0;while(i*2+1<queue.length){let c=i*2+1;if(c+1<queue.length&&score(queue[c+1])<score(queue[c]))c++;if(score(last)<=score(queue[c]))break;queue[i]=queue[c];i=c;}queue[i]=last;}return first;};push({p:seed.point,cost:0,prev:null});
 let iterations=0;const reachedBounds={minX:start.x,maxX:start.x,minZ:start.z,maxZ:start.z};
 for(;iterations<70000&&queue.length;iterations++){
  // Bounded A*; local route detours only, not a park-wide navigation claim.
  current=pop();if(current.cost>(visited.get(key(current.p))??Infinity)+1e-8)continue;
  reachedBounds.minX=Math.min(reachedBounds.minX,current.p.x);reachedBounds.maxX=Math.max(reachedBounds.maxX,current.p.x);reachedBounds.minZ=Math.min(reachedBounds.minZ,current.p.z);reachedBounds.maxZ=Math.max(reachedBounds.maxZ,current.p.z);
  if(worldDistance(current.p,target)<.7&&modes.every(({e})=>line(current.p,target,e).ok)){const pp=[target];for(let n=current;n;n=n.prev)pp.unshift(n.p);return{ok:true,visited:visited.size,path:pp};}
  for(const[dx,dz]of[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
   const raw={x:current.p.x+dx*step,y:current.p.y,z:current.p.z+dz*step};if(raw.x<bounds.minX||raw.x>bounds.maxX||raw.z<bounds.minZ||raw.z>bounds.maxZ)continue;
   const checks=modes.map(({e})=>line(current.p,raw,e));if(checks.some(c=>!c.ok))continue;const p=checks[0].point,k=key(p),cost=current.cost+Math.hypot(dx,dz)*step;if(visited.has(k)&&visited.get(k)<=cost+1e-8)continue;visited.set(k,cost);push({p,cost,prev:current});
  }
 }
 return{ok:false,reason:'No detour within tested source-room/arrival bounds and 70000 states',visited:visited.size,exhausted:queue.length===0,iterations,reachedBounds,testedBounds:bounds,notProofOfNoGlobalRoute:true};
}
const rows=resume?JSON.parse(fs.readFileSync('output/remaining-indoor-arrivals.json')).rows:[];
for(const r of w.indoorGamesG.rooms.filter(r=>audit.rows.some(a=>a.roomId===r.id)&&(!only||only.includes(r.id)))){
 const d=w.indoorDestinations.find(d=>d.id==='room-g:'+r.id),arrival=point(d.position),entryChecks=modes.map(({phase,e})=>({phase,...stand(arrival,e)}));
 const idle=modes.map(({phase,e})=>{let p=createWorldPlayer('audit','audit',0,arrival);for(let i=1;i<=60;i++)p=advanceWorldPlayer(p,{seq:i,forward:0,strafe:0,lift:0,yaw:0,pitch:0,sprint:false},.05,i*.05,e);return{phase,settled:p.position,drop:arrival.y-p.position.y,grounded:p.grounded,blocked:p.blocked,insideRoom:isInsideIndoorG(r,p)};});
 const prior=audit.rows.find(a=>a.roomId===r.id),oldPath=prior.paths.filter(p=>p.name==='entry'&&!p.ok);let alternateRoute=null,knownAccess=null;
 if(r.accessRouteNative?.length)knownAccess=modes.map(({phase,e})=>({phase,...route(r.accessRouteNative.map(native),e)}));
 if(r.id==='forest-upper-herbarium'){
  const surfaces=w['landmark-forest'].walkSurfaces.filter(s=>s.id.startsWith('Actual spiral stair tread ')).sort((a,b)=>Number(a.id.split(' ').at(-1))-Number(b.id.split(' ').at(-1)));
  const centers=surfaces.map(s=>{const vs=s.gameVertices;return{x:vs.reduce((a,p)=>a+p[0],0)/vs.length,y:vs.reduce((a,p)=>a+p[1],0)/vs.length,z:vs.reduce((a,p)=>a+p[2],0)/vs.length};});
  const pp=[arrival,...centers,{x:-465,y:16,z:-360},{...r.room,y:16}];knownAccess=modes.map(({phase,e})=>({phase,...route(pp,e)}));if(knownAccess.every(c=>c.ok))alternateRoute={ok:true,source:'Actual96 source spiral treads plus real stair-to-gallery landing',path:pp};
 }
 if(oldPath.length&&(!knownAccess||knownAccess.some(c=>!c.ok))&&r.id!=='forest-upper-herbarium'){
  const target=native(r.routeNative.at(-1)),p=[arrival,target,...r.routeNative.map(native)],xs=p.map(p=>p.x),zs=p.map(p=>p.z);const bounds={minX:Math.min(...xs)-padding,maxX:Math.max(...xs)+padding,minZ:Math.min(...zs)-padding,maxZ:Math.max(...zs)+padding};
  alternateRoute=reverse?alternate(target,arrival,bounds):alternate(arrival,target,bounds);if(reverse)alternateRoute.searchDirection='room-to-map-arrival';
 }
 const record={roomId:r.id,mapArrival:arrival,arrivalChecks:entryChecks,idleSimulation3Seconds:idle,oldEntryPathFailures:oldPath,knownActualAccess:knownAccess,alternateRoute};const priorIndex=rows.findIndex(x=>x.roomId===r.id);if(priorIndex>=0)rows[priorIndex]=record;else rows.push(record);console.log(JSON.stringify({room:r.id,arrival:entryChecks.every(c=>c.ok),knownAccess:knownAccess?.every(c=>c.ok),detour:alternateRoute?.ok}));
}
const report={schemaVersion:1,worldFile,worldBuild:w.build,worldSha256:sha,rows,worldWritten:false,blenderOpened:false,browserOpened:false,scope:'Current map destination, full authoritative 3-second idle integration, and source-supported alternative route checks. Source support snap/drop tolerance .7m matches advanceWorldPlayer. An old-route failure does not imply a room has no alternative entrance.'};fs.writeFileSync('output/remaining-indoor-arrivals.json',JSON.stringify(report,null,2)+'\n');
