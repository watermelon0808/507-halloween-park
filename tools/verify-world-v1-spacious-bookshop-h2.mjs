// Source-derived H2 collision checks; no browser, server or published world writes.
import fs from 'node:fs';
import crypto from 'node:crypto';
import {getWorldSurface,resolveWorldStep} from '../src/world-v1/game-rules.js';
import {getWorldEnvironment} from '../src/world-v1/environment.js';
const out='assets/production/world-v1/shops-h2/books-04',frozen='.runtime/world-v1-published/20261114H1';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const layout=read(out+'/layout.json'),patch=read(out+'/migration-patch.json'),w=read(frozen+'/assets/world-v1/world.json');
if(sha(layout.source)!==layout.sourceSha256)throw Error('Source hash changed');
const remove=new Set(patch.removeColliderIds),floors=new Set(patch.removeWalkSurfaceIds);
const surfaceKey=s=>JSON.stringify([s.id,s.gameVertices??s.vertices??[],s.nativeFoot??null,s.width??null,s.depth??null,s.rise??null]);
const surfaceRecords=new Set(patch.removeWalkSurfaceRecords.map(r=>surfaceKey(r.surface)));
const keepSurface=s=>!surfaceRecords.has(surfaceKey(s));
const ids=[...(w.park?.components??[]),...(w.life?.components??[]),...(w.streets?.components??[]),...(w.adventures?.components??[]),w.academyAdventure?.assetId,w.forestAdventure?.assetId,w.quidditch?.assetId,...Object.values(w.indoorGamesG.assetIds)];
const arch=[...new Set(ids.filter(Boolean))].map(id=>w[id]).filter(Boolean),regions=Array.isArray(w.regions)?w.regions:Object.values(w.regions);
const oldColliders=[...regions.flatMap(r=>r.colliders??[]),...(read(frozen+'/assets/world-v1/terrain-extra-colliders.json').boxes??[]),...(w.practicals?.colliders??[]),...(w.corrections?.colliders??[]),...(w.seasonal?.colliders??[]),...(w.photoProps?.colliders??[]),...arch.flatMap(r=>r.colliders??[])];
const oldSurfaces=[...regions.flatMap(r=>r.walkSurfaces??[]),...(w.corrections?.walkSurfaces??[]),...(w.seasonal?.walkSurfaces??[]),...arch.flatMap(r=>r.walkSurfaces??[])];
const environment={colliders:oldColliders.filter(c=>!remove.has(c.id)).concat(layout.colliders),walkSurfaces:oldSurfaces.filter(keepSurface).concat(layout.walkSurfaces),dayColliders:arch.flatMap(r=>r.dayColliders??[]).concat(w.seasonal?.dayColliders??[]).filter(c=>!remove.has(c.id)),nightColliders:arch.flatMap(r=>r.nightColliders??[]).concat(w.seasonal?.nightColliders??[]).filter(c=>!remove.has(c.id)),dayWalkSurfaces:arch.flatMap(r=>r.dayWalkSurfaces??[]).concat(w.seasonal?.dayWalkSurfaces??[]).filter(keepSurface),nightWalkSurfaces:arch.flatMap(r=>r.nightWalkSurfaces??[]).concat(w.seasonal?.nightWalkSurfaces??[]).filter(keepSurface)};
const room=layout.room,p=n=>({x:n[0],y:n[2],z:-n[1]});
const local=(x,n,h=.08)=>({x:room.centerNative[0]+x*Math.cos(room.yawNative)-n*Math.sin(room.yawNative),y:room.centerNative[2]+h,z:-room.centerNative[1]-x*Math.sin(room.yawNative)-n*Math.cos(room.yawNative)});
function line(a,b,e,shape={radius:.35,bodyHeight:1.8}){
 const points=[],n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.08));let current={...a};
 const initial=getWorldSurface(current,e);if(!initial||Math.abs(initial.height-current.y)>.45)return{ok:false,reason:'unsupported-start',at:current};current.y=initial.height;
 for(let i=1;i<=n;i++){
  const raw={x:a.x+(b.x-a.x)*i/n,y:current.y,z:a.z+(b.z-a.z)*i/n},floor=getWorldSurface(raw,e);
  if(!floor||Math.abs(floor.height-current.y)>.40)return{ok:false,reason:'missing-floor-or-step',at:raw};
  const q={...raw,y:floor.height},step=resolveWorldStep(current,q,{...e,...shape});if(step.blocked)return{ok:false,reason:step.reason,at:q};
  current=step.position;points.push(current);
 }
 return{ok:true,points,end:current};
}
function route(points,e,shape){
 let samples=0,current=points[0];
 for(let i=1;i<points.length;i++){const r=line(current,points[i],e,shape);if(!r.ok)return{...r,segment:i,samples};samples+=r.points.length;current=r.end;}
 return{ok:true,samples,end:current};
}
const results=[],add=(id,result)=>results.push({id,...result});
add('runtime-byte-integrity',{ok:sha(layout.runtime)===layout.runtimeSha256});
const glb=fs.readFileSync(layout.runtime),gltf=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)).toString('utf8'));
add('exported-source-UVs',{ok:gltf.meshes.every(m=>m.primitives.every(p=>p.attributes.TEXCOORD_0!==undefined)),meshes:gltf.meshes.length});
for(const source of patch.originalSources)add('preserved-original:'+source.role,{ok:sha(source.source)===source.sha256});
for(const mode of ['day','night']){
 const e=getWorldEnvironment(environment,mode),entry=room.routeNative.map(p),approach=room.stairApproachNative.map(p),stairs=room.stairsRoutes[0].map(p),carry=room.bookCarryRouteNative.map(p);
 const upper=[stairs.at(-1),local(5.3,-5,4.58),local(1,-5,4.58),local(0,-2,4.58),local(-2.4,-3.6,4.58)];
 add(mode+':street-door-counter',route(entry,e));add(mode+':entry-turn-to-first-tread',route(entry.slice(0,-2).concat(approach,stairs[0]),e));
 add(mode+':full-upstairs-route',route(approach.concat(stairs,upper.slice(1)),e));add(mode+':upper-return-to-street',route(upper.toReversed().concat(stairs.toReversed().slice(1),approach.toReversed(),entry.slice(0,-2).toReversed()),e));
 add(mode+':real-book-pick-carry-deliver',route(carry,e));
 for(const shift of [-.85,0,.85])add(mode+':2.4m-main-aisle:'+shift,line(local(-1.5+shift,-4.8),local(-1.5+shift,1.9),e));
 for(const shift of [-.38,.38])add(mode+':1.8m-stair-lane:'+shift,route(stairs.map(q=>({...q,z:q.z+shift})),e));
 const resident=patch.residentReplacement,shape={radius:resident.shape.radius,bodyHeight:resident.shape.height};
 add(mode+':complete-NPC-work-route',route(resident.route,e,shape));
 for(const dx of [-1.02,0,1.02])add(mode+':2.8m-door-clear:'+dx,line(local(-2.03+dx,-8),local(-2.03+dx,-5.4),e));
}
for(const [name,stand]of [['source',local(-4.3,-2.8)],['output',local(-4.3,2.4)]]){
 const target=room.fixtures[name],distance=Math.hypot(target.x-stand.x,target.y-stand.y,target.z-stand.z);
 add('interaction-reach:'+name,{ok:distance<=(name==='source'?2.1:1.8),distance});
}
const report={schemaVersion:1,sourceSha256:layout.sourceSha256,blenderAuthored:true,worldWritten:false,browserOpened:false,build:w.build,
 passed:results.every(r=>r.ok),checks:results,removedColliderIds:remove.size,removedWalkSurfaceRecords:surfaceRecords.size,
 scope:'Source-derived H2 geometry plus frozen H1 surrounding world. Includes street/door/stair approach turns, complete upper loop and return, full-model NPC route, main aisle sweep, two stair lanes and real carry walk. Actual browser input, camera, animations and visual approval remain pending.'};
fs.writeFileSync(out+'/cpu-route-verification.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:report.passed,checks:results.length,failures:results.filter(r=>!r.ok)}));
process.exitCode=report.passed?0:1;
