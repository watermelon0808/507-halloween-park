import fs from 'node:fs';
import assert from 'node:assert/strict';
import {getWorldSurface,resolveWorldStep} from '../src/world-v1/game-rules.js';
import {getWorldEnvironment} from '../src/world-v1/environment.js';
const folder='assets/production/world-v1/interiors-g',layout=JSON.parse(fs.readFileSync(folder+'/layout.json')),plan=JSON.parse(fs.readFileSync(folder+'/plan.json'));
const api=await fetch('http://127.0.0.1:8790/api/world').then(r=>r.json());
const lakeFile='assets/production/world-v1/lake-life-g-02/layout.json',lake=fs.existsSync(lakeFile)?JSON.parse(fs.readFileSync(lakeFile)):null;
const patches=fs.existsSync(folder+'/patches.json')?JSON.parse(fs.readFileSync(folder+'/patches.json')):fs.readdirSync(folder+'/shell-derivatives').map(id=>JSON.parse(fs.readFileSync(folder+'/shell-derivatives/'+id+'/layout.json')));
const removed=new Set(patches.flatMap(p=>plan.sources.find(s=>s.assetId===p.oldAssetId).colliders.map(c=>c.id))),removedFloors=new Set(patches.flatMap(p=>plan.sources.find(s=>s.assetId===p.oldAssetId).walkSurfaces.map(c=>c.id)));
const env={colliders:[...api.worldColliders.filter(c=>!removed.has(c.id)),...patches.flatMap(p=>p.colliders),...layout.colliders,...(lake?.colliders??[])],walkSurfaces:[...api.walkSurfaces.filter(c=>!removedFloors.has(c.id)),...patches.flatMap(p=>p.walkSurfaces),...layout.walkSurfaces,...(lake?.walkSurfaces??[])],dayColliders:api.dayColliders.filter(c=>!removed.has(c.id)),nightColliders:api.nightColliders.filter(c=>!removed.has(c.id)),dayWalkSurfaces:api.dayWalkSurfaces.filter(c=>!removedFloors.has(c.id)),nightWalkSurfaces:api.nightWalkSurfaces.filter(c=>!removedFloors.has(c.id))};
const point=p=>({x:p[0],y:p[2],z:-p[1]}),len=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),key=p=>Math.round(p.x*100)+','+Math.round(p.z*100);
function ground(p,e){const f=getWorldSurface(p,e);return f?{x:p.x,y:f.height,z:p.z}:null;}
function line(a,b,e){
 let previous=ground(a,e);if(!previous)return{ok:false,reason:'missing-start-floor',point:a};const points=[previous],n=Math.max(1,Math.ceil(len(a,b)/.16));
 for(let i=1;i<=n;i++){const q=ground({x:a.x+(b.x-a.x)*i/n,y:previous.y,z:a.z+(b.z-a.z)*i/n},e);if(!q)return{ok:false,reason:'missing-floor',point:{x:a.x+(b.x-a.x)*i/n,y:previous.y,z:a.z+(b.z-a.z)*i/n}};if(Math.abs(q.y-previous.y)>.45)return{ok:false,reason:'step-height',point:q,from:previous};const step=resolveWorldStep(previous,q,e);if(step.blocked)return{ok:false,reason:step.reason??'solid-wall',point:q,from:previous};points.push(q);previous=q;}
 return{ok:true,points};
}
function aStar(a,b,e,r){
 const stride=.38,limit=3500,padding=5,span=Math.max(r.width,r.depth)/2+padding,bounds={minX:Math.min(r.room.x-span,a.x-2),maxX:Math.max(r.room.x+span,a.x+2),minZ:Math.min(r.room.z-span,a.z-2),maxZ:Math.max(r.room.z+span,a.z+2)};
 const start=ground(a,e);if(!start)return null;const index=p=>Math.round((p.x-start.x)/stride)+','+Math.round((p.z-start.z)/stride),open=[{p:start,cost:0,total:len(start,b)}],seen=new Map([[index(start),0]]),parents=new Map(),positions=new Map([[index(start),start]]);
 for(let count=0;open.length&&count<limit;count++){
  open.sort((a,b)=>b.total-a.total);const cur=open.pop(),ck=index(cur.p);
  if(len(cur.p,b)<.7){const tail=line(cur.p,b,e);if(tail.ok){const path=[cur.p];let k=ck;while(parents.has(k)){k=parents.get(k);path.push(positions.get(k));}return path.reverse().concat(tail.points.slice(1));}}
  for(const [dx,dz]of[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
   const raw={x:cur.p.x+dx*stride,y:cur.p.y,z:cur.p.z+dz*stride};if(raw.x<bounds.minX||raw.x>bounds.maxX||raw.z<bounds.minZ||raw.z>bounds.maxZ)continue;
   const q=ground(raw,e);if(!q||Math.abs(q.y-cur.p.y)>.42)continue;const k=index(q),cost=cur.cost+stride*Math.hypot(dx,dz);if((seen.get(k)??Infinity)<=cost||!line(cur.p,q,e).ok)continue;seen.set(k,cost);parents.set(k,ck);positions.set(k,q);open.push({p:q,cost,total:cost+len(q,b)});
  }
 }
 return null;
}
const checks=[];
for(const room of layout.rooms){
 if(room.externalStructure&&!lake){checks.push({id:room.id,externalStructure:true,status:'awaiting-root-lake-life-g-physics'});continue;}
 const records=[];
 for(const mode of['day','night']){
  const e=getWorldEnvironment(env,mode);let route=room.accessRouteNative?.map(point)??room.routeNative?.map(point)??[];
  if(room.id==='forest-upper-herbarium'){route=[];for(let i=0;i<=96;i++){const a=Math.PI+i/96*Math.PI*2;route.push({x:-455+15*Math.cos(a),y:4+i/96*12,z:-360-15*Math.sin(a)});}route.push({x:-462.2,y:16,z:-360},{x:-458,y:16,z:-360});}
  const c=Math.cos(room.yawNative),s=Math.sin(room.yawNative),goal={x:room.console.x+1.25*s,y:room.room.y,z:room.console.z+1.25*c};
  if(room.serviceShelter){let metres=0,start=route.length-1;while(start>0&&metres<15){metres+=len(route[start],route[start-1]);start--;}route=route.slice(start,-1);}
  else if(!room.accessRouteNative&&room.id!=='forest-upper-herbarium'&&!room.id.startsWith('underground-')&&room.id!=='academy-clock-reading')route=route.slice(0,1);
  if(!route.length){records.push({mode,ok:false,reason:'no-entry'});continue;}
  const points=[];let error=null;
  for(let i=1;i<route.length;i++){const start=points.at(-1)??route[i-1],r=line(start,route[i],e);if(!r.ok){const alt=!room.accessRouteNative&&room.id!=='forest-upper-herbarium'?aStar(start,route[i],e,room):null;if(alt){points.push(...alt.slice(points.length?1:0));continue;}error={...r,segment:i};break;}points.push(...r.points.slice(points.length?1:0));}
  if(!error){const start=points.at(-1)??route[0],r=line(start,goal,e);if(r.ok)points.push(...r.points.slice(points.length?1:0));else{const alt=aStar(start,goal,e,room);if(alt)points.push(...alt.slice(points.length?1:0));else error=r;}}
  if(!error)for(const waypoint of room.npcWorkSockets.map(s=>s.position)){const alt=line(goal,waypoint,e).ok||aStar(goal,waypoint,e,room);if(!alt){error={reason:'unreachable-npc-socket',point:waypoint};break;}}
  const requiredSlots=[];if(['cargo','book','costume','paper','riddle','recipe','shell','repair'].includes(room.kind))requiredSlots.push('item-0','item-1','item-2');if(['herb','care'].includes(room.kind))requiredSlots.push('source');if(['cargo','book','costume','paper','riddle','herb','care'].includes(room.kind))requiredSlots.push('output');
  if(!error)for(const prop of requiredSlots.map(s=>room.fixtures?.[s]).filter(Boolean)){let reachable=false;for(const [dx,dn]of[[0,-1.5],[1,-1],[-1,-1],[0,-1],[1.4,0],[-1.4,0],[0,1]]){const waypoint={x:prop.x+dx*c-dn*s,y:prop.y,z:prop.z-dx*s-dn*c};if(line(goal,waypoint,e).ok){reachable=true;break;}}if(!reachable){error={reason:'no-reachable-prop-approach',point:prop};break;}}
  if(!error){for(let i=points.length-1;i>0;i--){const back=line(points[i],points[i-1],e);if(!back.ok){error={...back,reason:'exit-'+back.reason,segment:i};break;}}}
  records.push(error?{mode,ok:false,...error,points:undefined}:{mode,ok:true,samples:points.length,entry:points[0],inside:points.at(-1)});
  if(!error&&mode==='day')room.verifiedRoute=points;
 }
 room.available=records.every(r=>r.ok);checks.push({id:room.id,kind:room.kind,serviceShelter:!!room.serviceShelter,available:room.available,routes:records});console.log(room.available?'PASS':'FAIL',room.id,records.filter(r=>!r.ok).map(r=>r.reason+'@'+JSON.stringify(r.point)).join(' | '));
}
const report={schemaVersion:1,checkedAt:new Date().toISOString(),sourceSha256:layout.sourceSha256,passed:checks.filter(r=>!r.externalStructure).every(c=>c.available),enclosedBuildings:checks.filter(r=>!r.serviceShelter&&!r.externalStructure).length,openServiceShelters:checks.filter(r=>r.serviceShelter).length,checks,colliders:env.colliders.length,walkSurfaces:env.walkSurfaces.length,scope:'Both actual F world phase colliders plus G source-derived wall replacements and authored furniture/steps. Building door approaches, continuous interior and return walking, all NPC/work sockets. Service shelters include the final15m of their existing access, not the full shared trunk road network. Not visual approval.'};fs.writeFileSync(folder+'/route-verification.json',JSON.stringify(report,null,2)+'\n');fs.writeFileSync(folder+'/verified-rooms.json',JSON.stringify(layout.rooms,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,available:checks.filter(c=>c.available).length,total:checks.length}));
