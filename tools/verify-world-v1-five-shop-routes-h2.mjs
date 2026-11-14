import fs from 'node:fs';
import {getWorldSurface,resolveWorldStep} from '../src/world-v1/game-rules.js';
import {getWorldEnvironment} from '../src/world-v1/environment.js';
import {manifestEnvironment} from './lib/world-v1-manifest-environment.mjs';
const version=process.argv.find(a=>a.startsWith('--version='))?.slice(10)??'five-05',folder='assets/production/world-v1/shops-h2/'+version;
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),batch=read(folder+'/batch.json'),plan=read('output/world-v1-main-street-five-shop-footprints.json');
const worldFile=process.argv.find(a=>a.startsWith('--world='))?.slice(8),output=process.argv.find(a=>a.startsWith('--output='))?.slice(9)??folder+'/cpu-route-verification.json';
const w=read(worldFile??'.runtime/world-v1-published/20261114H1/assets/world-v1/world.json');
const definitions=batch.assets.map(a=>worldFile?w[a.id]:read(a.layout)),rows=plan.rooms;
if(definitions.some(d=>!d?.room))throw Error('Candidate world is missing one of the five actual room layouts');
const regions=Array.isArray(w.regions)?w.regions:Object.values(w.regions),componentIds=[...(w.park?.components??[]),...(w.life?.components??[]),...(w.streets?.components??[]),...(w.adventures?.components??[]),w.academyAdventure?.assetId,w.forestAdventure?.assetId,w.quidditch?.assetId,...Object.values(w.indoorGamesG.assetIds)];
const arch=[...new Set(componentIds.filter(Boolean))].map(id=>w[id]).filter(Boolean),oldRooms=w.indoorGamesG.rooms.filter(r=>rows.some(s=>s.id===r.id));
const centers=oldRooms.map(r=>({x:r.centerNative[0],z:-r.centerNative[1],width:r.depth+.7,depth:r.width+.7}));
const oldBox=(b)=>centers.some(c=>(b.minX+b.maxX)/2>c.x-c.width/2&&(b.minX+b.maxX)/2<c.x+c.width/2&&(b.minZ+b.maxZ)/2>c.z-c.depth/2&&(b.minZ+b.maxZ)/2<c.z+c.depth/2&&b.minY<17&&b.maxY>3.9);
const oldPrefixes=oldRooms.map(r=>r.sourcePrefix),removeCollider=c=>oldPrefixes.some(p=>c.id.includes(p))||oldRooms.some(r=>c.id.includes(r.id))||c.id.startsWith('w1:interiors-g:')&&oldBox(c.gameBounds??c);
const point=s=>s.gameVertices??s.vertices??(s.nativeVertices?.map(p=>[p[0],p[2],-p[1]]))??(s.nativeFoot?[[s.nativeFoot[0],s.nativeFoot[2],-s.nativeFoot[1]]]:[]);
const removeSurface=s=>{const p=point(s);if(!p.length)return false;const b={minX:Math.min(...p.map(q=>q[0])),maxX:Math.max(...p.map(q=>q[0])),minZ:Math.min(...p.map(q=>q[2])),maxZ:Math.max(...p.map(q=>q[2])),minY:Math.min(...p.map(q=>q[1])),maxY:Math.max(...p.map(q=>q[1]))+.001};return oldBox(b);};
const relocation=new Map(plan.requiredSceneRelocations.groups.flatMap(g=>g.currentColliderIds.map(id=>[id,g.translationGame])));
const move=c=>{const d=relocation.get(c.id);if(!d)return c;const b=c.gameBounds??c;return{...c,gameBounds:{...b,minX:b.minX+d.x,maxX:b.maxX+d.x,minZ:b.minZ+d.z,maxZ:b.maxZ+d.z}};};
const environment={colliders:[...regions.flatMap(r=>r.colliders??[]),...(w.practicals?.colliders??[]),...(w.corrections?.colliders??[]),...(w.seasonal?.colliders??[]),...(w.photoProps?.colliders??[]),...arch.flatMap(r=>r.colliders??[])].filter(c=>!removeCollider(c)).map(move).concat(definitions.flatMap(d=>d.colliders)),walkSurfaces:[...regions.flatMap(r=>r.walkSurfaces??[]),...(w.corrections?.walkSurfaces??[]),...(w.seasonal?.walkSurfaces??[]),...arch.flatMap(r=>r.walkSurfaces??[])].filter(s=>!removeSurface(s)).concat(definitions.flatMap(d=>d.walkSurfaces)),dayColliders:arch.flatMap(r=>r.dayColliders??[]).concat(w.seasonal?.dayColliders??[]).filter(c=>!removeCollider(c)).map(move),nightColliders:arch.flatMap(r=>r.nightColliders??[]).concat(w.seasonal?.nightColliders??[]).filter(c=>!removeCollider(c)).map(move),dayWalkSurfaces:arch.flatMap(r=>r.dayWalkSurfaces??[]).concat(w.seasonal?.dayWalkSurfaces??[]).filter(s=>!removeSurface(s)),nightWalkSurfaces:arch.flatMap(r=>r.nightWalkSurfaces??[]).concat(w.seasonal?.nightWalkSurfaces??[]).filter(s=>!removeSurface(s))};
const testedEnvironment=worldFile?manifestEnvironment(w):environment;
const native=p=>({x:p[0],y:p[2],z:-p[1]});
const local=(r,u,v,h=.08)=>({x:Math.sign(r.centerNative[0])*(18.3+v),y:r.centerNative[2]+h,z:-r.centerNative[1]+u});
function line(a,b,e,shape={radius:.35,bodyHeight:1.8}){
 let current={...a},s=getWorldSurface(current,e);if(!s||Math.abs(s.height-current.y)>.4)return{ok:false,reason:'missing-start-support',at:current,observed:s?.height};current.y=s.height;
 const n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.08));for(let i=1;i<=n;i++){const p={x:a.x+(b.x-a.x)*i/n,y:current.y,z:a.z+(b.z-a.z)*i/n},f=getWorldSurface(p,e);if(!f||Math.abs(f.height-current.y)>.4)return{ok:false,reason:'unsupported-step',at:p,observed:f?.height};const q={...p,y:f.height},step=resolveWorldStep(current,q,{...e,...shape});if(step.blocked)return{ok:false,reason:step.reason,at:q};current=step.position;}return{ok:true,end:current};
}
function route(points,e,shape){let last=points[0];for(let i=1;i<points.length;i++){const result=line(last,points[i],e,shape);if(!result.ok)return{...result,segment:i};last=result.end;}return{ok:true,end:last};}
const checks=[];
for(const layout of definitions){const r=layout.room,row=rows.find(x=>x.id===r.id),add=(id,result)=>checks.push({room:r.id,id,...result});for(const phase of ['day','night']){const e=getWorldEnvironment(testedEnvironment,phase),entry=r.routeNative.map(native),approach=r.stairApproachNative.map(native);
 add(phase+':door-entry-to-work',route(entry,e));add(phase+':work-to-stair-turn',route(approach,e));
 add(phase+':full-NPC-operating-route',route(r.npcWorkSockets.map(s=>s.position),e,{radius:row.npc.solverEnvelope.radius,bodyHeight:row.npc.solverEnvelope.height}));
 for(const u of [-1.15,0,1.15])add(phase+':3m-public-aisle:'+u,line(local(r,u,1.8),local(r,u,9.8),e));
 for(const [i,path]of r.stairsRoutes.entries()){
  const points=path.map(native),h=.08+(i+1)*3.6,upper=[points.at(-1),local(r,5.5,2.6,h),local(r,0,2.6,h),local(r,0,1.8,h)];
  add(phase+':floor-'+(i+1)+'-up-and-turn',route(points.concat(upper.slice(1)),e));add(phase+':floor-'+(i+1)+'-down',route(upper.toReversed().concat(points.toReversed().slice(1)),e));
  add(phase+':floor-'+(i+1)+'-NPC-full-envelope',route(points,e,{radius:row.npc.solverEnvelope.radius,bodyHeight:row.npc.solverEnvelope.height}));
  add(phase+':floor-'+(i+1)+'-2.8m-headroom',route(points,e,{radius:.35,bodyHeight:2.8}));
 }
 add(phase+':carry-route',route(r.bookCarryRouteNative.map(native),e));
 }}
const report={schemaVersion:1,passed:checks.every(r=>r.ok),sourceSha256:batch.sourceSha256,rooms:5,checks,worldFile:worldFile??null,environmentRecordCounts:Object.fromEntries(Object.entries(testedEnvironment).filter(([,v])=>Array.isArray(v)).map(([k,v])=>[k,v.length])),plannedRelocationsAppliedForAuditOnly:!worldFile,worldWritten:false,browserOpened:false,scope:worldFile?'Complete candidate manifest environment using the server region, terrain-extra, corrections, seasonal, architecture and phase layers. No synthetic removals or relocations. Native browser and visual acceptance remain separate.':'Actual new source geometry in frozen H1 surroundings with explicit old-shop removal and proposed street-object physics translations. Visual object relocations and native browser checks remain pending.'};
fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,checks:checks.length,failures:checks.filter(r=>!r.ok)}));process.exitCode=report.passed?0:1;
