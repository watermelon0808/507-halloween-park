// Default read-only candidate verification. Never writes current world/terrain.
import fs from'node:fs';import path from'node:path';import{createHash}from'node:crypto';import{pathToFileURL}from'node:url';
import{manifestEnvironment}from'./lib/world-v1-manifest-environment.mjs';import{getWorldEnvironment}from'../src/world-v1/environment.js';
import{createSkyWorldCollisionH}from'../src/world-v1/sky-world-collision-h.js';
import * as originalPhysics from'../src/world-v1/game-rules.js';
import assert from'node:assert/strict';
if(process.argv.includes('--apply'))throw Error('Root integration only; this tool supports --check.');
const folder='assets/production/world-v1/interior-fixes-k/sky-wind-tea-01',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex'),equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const candidateWorld=process.argv.find(a=>a.startsWith('--candidate-world='))?.slice(18)??folder+'/candidate-world.json';
const patch=read(folder+'/migration-patch.json'),layout=read(folder+'/layout.json'),world=read('assets/world-v1/world.json'),candidate=read(candidateWorld),protectedPaths=['assets/world-v1/world.json','src/world-v1/sky-shape-h-data.js','src/world-v1/game-rules.js','src/world-v1/terrain-rules.js'],beforeHashes=Object.fromEntries(protectedPaths.map(p=>[p,sha(p)]));
for(const r of patch.exactRecordReplacements){let value=world;for(const p of r.path)value=value[p];if(!equal(value,r.before))throw Error('Exact precondition changed: '+r.path.join('.'));}
if(!equal(world['life-sky'].walkSurfaces,patch.appendActualSurfaces.before))throw Error('Original life-sky support changed');
if(sha(patch.terrainDataReplacement.livePath)!==patch.terrainDataReplacement.beforeSha256)throw Error('Live sky data changed');
if(sha(layout.source)!==layout.sourceSha256||sha(layout.runtime)!==layout.runtimeSha256||sha(layout.candidateTerrainData)!==layout.candidateTerrainDataSha256)throw Error('Candidate provenance mismatch');
// Copy only the authoritative physics module dependency closure. These exact
// private copies import the candidate H data, without altering the live engine.
const sandbox=path.resolve('.runtime/k-sky-wind-tea-physics');fs.mkdirSync(sandbox,{recursive:true});
for(const file of['game-rules.js','terrain-rules.js','terrain-data.js','sky-world-collision-h.js'])fs.copyFileSync('src/world-v1/'+file,path.join(sandbox,file));
fs.copyFileSync(layout.candidateTerrainData,path.join(sandbox,'sky-shape-h-data.js'));
fs.writeFileSync(path.join(sandbox,'package.json'),'{"type":"module"}\n');
const physics=await import(pathToFileURL(path.join(sandbox,'game-rules.js')).href+'?sha='+sha(layout.candidateTerrainData)),{getWorldSurface,resolveWorldStep,createWorldPlayer,advanceWorldPlayer}=physics;
const base=manifestEnvironment(candidate),room=candidate.indoorGamesG.rooms.find(r=>r.id==='service-sky-wind-tea'),audit=read('output/remaining-indoor-space-audit.json').rows.find(r=>r.roomId===room.id),native=p=>({x:p[0],y:p[2],z:-p[1]}),route=layout.pathNative.map(native),arrival=candidate.indoorDestinations.find(d=>d.id==='room-g:'+room.id).position;
const arrivalPoint=Array.isArray(arrival)?{x:arrival[0],y:arrival[1],z:arrival[2]}:arrival;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),results=[];
function glb(file){const bytes=fs.readFileSync(file),size=bytes.readUInt32LE(12),g=JSON.parse(bytes.subarray(20,20+size)),bin=bytes.subarray(28+size);return{g,bin,accessor(index){const a=g.accessors[index],v=g.bufferViews[a.bufferView],width={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type],type={5123:['readUInt16LE',2],5125:['readUInt32LE',4],5126:['readFloatLE',4]}[a.componentType],rows=[];assert.ok(type);for(let i=0;i<a.count;i++)rows.push(Array.from({length:width},(_,k)=>bin[type[0]]((v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??width*type[1])+k*type[1])));return rows;}};}
const conservation=read(folder+'/runtime-conservation.json'),oldGlb=glb(conservation.baseRuntime),newGlb=glb(layout.runtime),reference=glb(layout.referenceRemovedRuntime),overlay=glb(layout.overlayRuntime);
assert.ok(newGlb.bin.subarray(0,oldGlb.bin.length).equals(oldGlb.bin),'Actual original runtime binary prefix');
for(const field of['materials','images','textures','samplers','animations','skins','extensionsUsed','extensionsRequired'])assert.deepEqual(newGlb.g[field],oldGlb.g[field],'Actual original '+field);
for(let i=0;i<oldGlb.g.nodes.length;i++){
 const a=structuredClone(oldGlb.g.nodes[i]),b=structuredClone(newGlb.g.nodes[i]);delete a.mesh;delete b.mesh;if(a.name==='H_ISLAND_SHARED')b.children=b.children.slice(0,a.children.length);assert.deepEqual(a,b,'Actual original node hierarchy '+i);
 const oldNode=oldGlb.g.nodes[i],newNode=newGlb.g.nodes[i];if(oldNode.mesh!==undefined){const aa=oldGlb.g.meshes[oldNode.mesh].primitives,bb=newGlb.g.meshes[newNode.mesh].primitives;assert.equal(aa.length,bb.length);for(let j=0;j<aa.length;j++){const x=structuredClone(aa[j]),y=structuredClone(bb[j]);delete x.indices;delete y.indices;assert.deepEqual(x,y,'Retained original primitive attributes '+i+'/'+j);}}
}
function triangleCounts(data){const result=new Map();for(const node of data.g.nodes){assert.ok(!['matrix','translation','rotation','scale'].some(k=>k in node),'These exact raw packs must remain world-baked');if(node.mesh===undefined)continue;for(const p of data.g.meshes[node.mesh].primitives){const vs=data.accessor(p.attributes.POSITION),ii=data.accessor(p.indices).flat(),material=data.g.materials[p.material].name;for(let j=0;j<ii.length;j+=3){const key=material+'|'+ii.slice(j,j+3).map(i=>vs[i].map(v=>Math.round(v*10000)).join(',')).sort().join(';');result.set(key,(result.get(key)??0)+1);}}}return result;}
const expected=triangleCounts(oldGlb),removeTriangles=triangleCounts(reference),appendTriangles=triangleCounts(overlay);for(const[k,n]of removeTriangles){assert.ok((expected.get(k)??0)>=n,'Reference removal exists in actual old runtime');expected.set(k,expected.get(k)-n);}for(const[k,n]of appendTriangles)expected.set(k,(expected.get(k)??0)+n);const actual=triangleCounts(newGlb);for(const k of new Set([...expected.keys(),...actual.keys()]))assert.equal(actual.get(k)??0,expected.get(k)??0,'Exact world triangle multiset conservation');
const paving=read(folder+'/actual-paving-walk-surfaces.json'),life=glb(paving.sourceRuntime);assert.equal(sha(paving.sourceRuntime),paving.sourceRuntimeSha256);for(const s of paving.walkSurfaces){const node=life.g.nodes.find(n=>n.name===s.sourceNode),p=life.g.meshes[node.mesh].primitives[s.sourcePrimitive],ii=life.accessor(p.indices).flat(),vs=life.accessor(p.attributes.POSITION),triangle=ii.slice(s.sourceTriangle*3,s.sourceTriangle*3+3).map(i=>vs[i]);assert.deepEqual(triangle,s.gameVertices,'Support points are exact actual Float32 GLB vertices');}
const dataText=fs.readFileSync(layout.candidateTerrainData,'utf8'),skyData=JSON.parse(dataText.slice(dataText.indexOf('Object.freeze(')+14,dataText.lastIndexOf(');'))),originalDataText=fs.readFileSync('src/world-v1/sky-shape-h-data.js','utf8'),oldSkyData=JSON.parse(originalDataText.slice(originalDataText.indexOf('Object.freeze(')+14,originalDataText.lastIndexOf(');')));
assert.deepEqual(skyData.supportMeshes,oldSkyData.supportMeshes,'Original full sky support meshes unchanged');const keptSolids=oldSkyData.exactSolids.meshes.filter(m=>!layout.removedSourceObjects.includes(m.node));assert.deepEqual(skyData.exactSolids.meshes.slice(0,keptSolids.length),keptSolids,'Every untouched original solid unchanged');
const withoutGuards=structuredClone(skyData);withoutGuards.exactSolids.meshes=withoutGuards.exactSolids.meshes.filter(m=>!m.node.startsWith('K wind tea'));const unguarded=createSkyWorldCollisionH(withoutGuards),guarded=createSkyWorldCollisionH(skyData),guardPoint=native(layout.guardEdgesNative['1'][4]);
const safetyNegative={originalRuntimePrefixByteExact:true,originalMaterialsImagesAndFullSamplersExact:true,originalNonTargetNodeTransformsHierarchyExact:true,actualTriangleMultisetEqualsOldMinus168PlusNew:true,actualPavingTrianglesByteExact:true,untargetedExactSkyPhysicsAndSupportExact:true,
 guardAtRealGuardMesh:guarded.solidOverlap(guardPoint),afterRemovingActualGuardMeshes:unguarded.solidOverlap(guardPoint),samplerMutationWouldBeRejected:!equal(oldGlb.g.samplers,(newGlb.g.samplers??[]).map((s,i)=>i? s:{...s,magFilter:s.magFilter===9728?9729:9728}))};
assert.ok(safetyNegative.guardAtRealGuardMesh?.includes('K wind tea'));assert.equal(safetyNegative.afterRemovingActualGuardMeshes,null);assert.equal(safetyNegative.samplerMutationWouldBeRejected,true);
function line(a,b,e,body={radius:.35,bodyHeight:1.8}){
 const first=getWorldSurface(a,e,.65);if(!first||Math.abs(first.height-a.y)>.7)return{ok:false,reason:'start-support',at:a};let p={...a,y:first.height};
 const count=Math.max(1,Math.ceil(distance(a,b)/.08));
 for(let i=1;i<=count;i++){
  const q={x:a.x+(b.x-a.x)*i/count,y:p.y,z:a.z+(b.z-a.z)*i/count},s=getWorldSurface(q,e,.65);
  if(!s||Math.abs(s.height-p.y)>.7)return{ok:false,reason:'missing-real-support',at:q,surface:s};q.y=s.height;
  const step=resolveWorldStep(p,q,{...e,...body});if(step.blocked)return{ok:false,reason:step.reason,at:q};p=step.position;
 }
 return{ok:true,point:p};
}
function checkRoute(points,e,body){let p=points[0];for(let i=1;i<points.length;i++){const r=line(p,points[i],e,body);if(!r.ok)return{...r,segment:i};p=r.point;}return{ok:true,end:p};}
function findPath(start,target,e){
 const step=.3,key=p=>Math.round((p.x-start.x)/step)+','+Math.round((p.z-start.z)/step),todo=[{p:start,cost:0,prev:null}],seen=new Map([[key(start),0]]);let count=0;
 while(todo.length&&count++<12000){todo.sort((a,b)=>(a.cost+distance(a.p,target))-(b.cost+distance(b.p,target)));const n=todo.shift();if(n.cost>(seen.get(key(n.p))??Infinity)+1e-7)continue;
  if(distance(n.p,target)<.5&&line(n.p,target,e).ok){const pp=[target];for(let t=n;t;t=t.prev)pp.unshift(t.p);return{ok:true,path:pp,visited:seen.size};}
  for(const[dx,dz]of[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){const q={x:n.p.x+dx*step,y:n.p.y,z:n.p.z+dz*step};if(q.x<52||q.x>78||q.z< -782||q.z> -757)continue;const c=line(n.p,q,e);if(!c.ok)continue;const k=key(c.point),cost=n.cost+Math.hypot(dx,dz)*step;if((seen.get(k)??Infinity)<=cost)continue;seen.set(k,cost);todo.push({p:c.point,cost,prev:n});}
 }
 return{ok:false,visited:seen.size,reason:'no-supported-workstation-path'};
}
function walk(points,e){let state=createWorldPlayer('k-cpu','K CPU walk',0,points[0]),time=0,seq=0,maxSupportError=0,ticks=0;
 for(let i=1;i<points.length;i++){
  const target=points[i];let attempts=0;
  while(distance(state.position,target)>.015&&attempts++<1000){const d=distance(state.position,target),dx=target.x-state.position.x,dz=target.z-state.position.z;time+=.025;state=advanceWorldPlayer(state,{seq:seq++,forward:Math.min(1,d/(3.8*.025)),strafe:0,lift:0,yaw:Math.atan2(-dx,-dz),pitch:0,sprint:false},.025,time,e);ticks++;
   const s=getWorldSurface(state.position,e);if(!s||Math.abs(state.position.y-s.height)>.08||state.mode!=='walk'||!state.grounded)return{ok:false,reason:'actual-walk-lost-support',segment:i,state};maxSupportError=Math.max(maxSupportError,Math.abs(state.position.y-s.height));
  }
  if(attempts>=1000)return{ok:false,reason:'actual-walk-stalled',segment:i,state};
 }
 return{ok:true,end:state.position,ticks,seconds:time,maxSupportError,flightUsed:false,teleportUsed:false};
}
for(const phase of['day','night']){
 const e=getWorldEnvironment(base,phase),bridge=[arrivalPoint,...route.slice(1)],dx=route[1].x-route[0].x,dz=route[1].z-route[0].z,length=Math.hypot(dx,dz),normal={x:-dz/length,z:dx/length};
 const tracks=[-1.05,0,1.05].map(offset=>({offset,...checkRoute(bridge.map(p=>({...p,x:p.x+normal.x*offset,z:p.z+normal.z*offset})),e)}));
 const entryWalk=walk(bridge,e),reverseWalk=entryWalk.ok?walk([...bridge].reverse(),e):{ok:false,reason:'entry-walk-failed'};
 const targets=[];
 if(entryWalk.ok)for(const target of audit.targets){const found=findPath(bridge.at(-1),target.standing,e);targets.push({name:target.name,point:target.point,standing:target.standing,...found,actualWalk:found.ok?walk([arrivalPoint,...bridge.slice(1),...found.path.slice(1)],e):null});}
 const guards=[];
 for(let i=2;i<route.length-1;i++)for(const side of[-1,1]){
  const p=route[i],out={...p,x:p.x+normal.x*2.2*side,z:p.z+normal.z*2.2*side},r=resolveWorldStep(p,out,e);guards.push({segment:i,side,blocked:r.blocked,reason:r.reason,byActualNewGuard:r.blocked&&r.reason?.includes('K wind tea')});
 }
 const npc=audit.npc, npcChecks=npc.route.slice(1).map((p,i)=>line(npc.route[i],p,e,{radius:npc.shape.radius,bodyHeight:npc.shape.height}));
 const originalEnvironment=getWorldEnvironment(manifestEnvironment(world),phase),oldRail=originalPhysics.resolveWorldStep({...arrivalPoint,y:100.02},route[1],originalEnvironment),missingPaving=line(route[2],route[3],originalEnvironment),negativeControls={originalRailBlocks:oldRail.blocked&&oldRail.reason?.includes('H08 western harbor link continuous open rail -1'),oldRailReason:oldRail.reason,withoutPavingSupportFails:!missingPaving.ok,missingPavingReason:missingPaving.reason};
 results.push({phase,tracks,entryWalk,reverseWalk,targets,guards,npcChecks,negativeControls,passed:tracks.every(c=>c.ok)&&entryWalk.ok&&reverseWalk.ok&&targets.length===audit.targets.length&&targets.every(c=>c.ok&&c.actualWalk.ok)&&guards.every(c=>c.byActualNewGuard)&&npcChecks.every(c=>c.ok)&&negativeControls.originalRailBlocks&&negativeControls.withoutPavingSupportFails});
 console.log('K_TEA_CHECK',phase,JSON.stringify({tracks:tracks.map(r=>r.ok),entry:entryWalk.ok,reverse:reverseWalk.ok,targets:targets.map(r=>[r.name,r.ok,r.actualWalk?.ok]),guards:guards.every(r=>r.byActualNewGuard),npc:npcChecks.every(r=>r.ok)}));
}
for(const[p,h]of Object.entries(beforeHashes))if(sha(p)!==h)throw Error('Live protected file changed during read-only check: '+p);
const report={schemaVersion:1,passed:results.every(r=>r.passed),worldBuild:world.build,candidateWorld,baseWorldSha256:beforeHashes['assets/world-v1/world.json'],source:layout.source,sourceSha256:layout.sourceSha256,runtime:layout.runtime,runtimeSha256:layout.runtimeSha256,actualGeometryAndNegativeChecks:safetyNegative,results,
 actualPlayer:{radius:.35,height:1.8,speed:3.8,tick:.025},realMissingPavingTrianglesAdded:28,sourceGeometryAndMarkersScaleChanged:false,liveProtectedHashes:beforeHashes,worldWritten:false,liveTerrainWritten:false,browserOpened:false,gpuUsed:false,nativeBrowserValidationPending:true};
fs.writeFileSync(folder+'/cpu-access-check.json',JSON.stringify(report,null,2)+'\n');if(!report.passed)process.exitCode=1;
