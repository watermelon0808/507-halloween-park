import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {manifestEnvironment} from './lib/world-v1-manifest-environment.mjs';
import {getWorldEnvironment} from '../src/world-v1/environment.js';
import {getWorldSurface,resolveWorldStep} from '../src/world-v1/game-rules.js';
import {createIndoorCastRouteProbe} from '../src/world-v1/park-cast.js';

// Default mode checks only. This tool has no write-to-world or apply option.
const ROOT=path.resolve(import.meta.dirname,'..'),BASE='assets/production/world-v1/interior-fixes-k/anime-house3-01';
const read=p=>JSON.parse(fs.readFileSync(path.join(ROOT,p),'utf8')),sha=b=>createHash('sha256').update(b).digest('hex');
const canonical=o=>JSON.stringify(o,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
const patch=read(BASE+'/migration-patch.json'),layout=patch.newAsset,room=layout.room,before=patch.roomBeforeRecord,worldBytes=fs.readFileSync(path.join(ROOT,'assets/world-v1/world.json')),world=JSON.parse(worldBytes);
function validatePreconditions(candidate){
 assert.deepEqual(world.indoorGamesG.rooms.find(r=>r.id===room.id),candidate.roomBeforeRecord,'Exact current room precondition');
 assert.deepEqual(world.indoorGamesG.art.rooms.find(r=>r.id===room.id),candidate.artRoomBeforeRecord,'Exact current art-room precondition');
 assert.deepEqual(candidate.roomReplacement,candidate.newAsset.room,'Room replacement and actual asset room must agree');
 assert.equal(candidate.legacyAssetReplacement.assetId,'interiors-g-anime');assert.deepEqual(candidate.legacyAssetReplacement.before,world['interiors-g-anime'],'Exact legacy layout before record');
 for(const entry of candidate.sourcePreconditions)assert.equal(sha(fs.readFileSync(path.join(ROOT,entry.path))),entry.sha256,entry.path);
 for(const data of [candidate.newAsset,candidate.legacyAssetReplacement.layout])for(const key of ['source','runtime'])assert.equal(sha(fs.readFileSync(path.join(ROOT,data[key]))),data[key+'Sha256'],data[key]);
 const common=world[candidate.physicsRegistrationAsset],colliders=new Set(common.colliders.map(canonical)),surfaces=new Set(common.walkSurfaces.map(canonical));
 for(const entry of candidate.removeColliderRecords){assert.equal(entry.sourceAsset,candidate.physicsRegistrationAsset);assert.ok(colliders.has(canonical(entry.record)),'Exact collider before record');}
 for(const entry of candidate.removeWalkSurfaceRecords){assert.equal(entry.sourceAsset,candidate.physicsRegistrationAsset);assert.ok(surfaces.has(canonical(entry.record)),'Exact walkSurface before record');}
 assert.equal(candidate.newAsset.colliders.length,38);assert.equal(candidate.newAsset.colliders.filter(c=>c.id.startsWith('k:anime-house3:guard:')).length,4,'Four physical atrium guards are required');
}
validatePreconditions(patch);
const conservation=read(patch.legacyConservationReport);assert.equal(conservation.passed,true);
const originalShell=world.assets.find(a=>a.id==='anime'),shellFile=originalShell.url.replace(/^\//,''),shellSHA=sha(fs.readFileSync(path.join(ROOT,shellFile)));
const removeC=new Set(patch.removeColliderRecords.map(r=>canonical(r.record))),removeS=new Set(patch.removeWalkSurfaceRecords.map(r=>canonical(r.record))),baseEnv=manifestEnvironment(world,ROOT);
const removedColliders=baseEnv.colliders.filter(c=>removeC.has(canonical(c))),removedSurfaces=baseEnv.walkSurfaces.filter(s=>removeS.has(canonical(s)));
assert.equal(removedColliders.length,34);assert.equal(removedSurfaces.length,385);
const environmentFile=process.argv.find(a=>a.startsWith('--environment-world='))?.slice('--environment-world='.length),environmentWorld=environmentFile?read(environmentFile):null;
const environment=environmentWorld?manifestEnvironment(environmentWorld,ROOT):{...baseEnv,colliders:baseEnv.colliders.filter(c=>!removeC.has(canonical(c))).concat(layout.colliders),walkSurfaces:baseEnv.walkSurfaces.filter(s=>!removeS.has(canonical(s))).concat(layout.walkSurfaces)};
const checks=[],add=(id,ok,evidence={})=>{checks.push({id,ok,...evidence});};
for(const data of [layout,patch.legacyAssetReplacement.layout])add('compressed-editable-source:'+data.source,fs.readFileSync(path.join(ROOT,data.source)).subarray(0,4).toString('hex')==='28b52ffd');
const negativeControls=[];
function rejects(id,operation){let rejected=false,message=null;try{operation();}catch(error){rejected=true;message=String(error.message);}negativeControls.push({id,rejected,message});add('negative-control:'+id,rejected);}
for(const key of ['sourceSha256','runtimeSha256']){const bad=structuredClone(patch);bad.newAsset[key]='0'.repeat(64);rejects('changed-new-'+key,()=>validatePreconditions(bad));}
{const bad=structuredClone(patch);bad.roomBeforeRecord.fixtures.output.x+=.2;rejects('changed-room-before-record',()=>validatePreconditions(bad));}
{const bad=structuredClone(patch);bad.removeColliderRecords[0].record.gameBounds.minX+=.2;rejects('changed-physical-before-record',()=>validatePreconditions(bad));}
{const bad=structuredClone(patch);bad.legacyAssetReplacement.before.sourceSha256='0'.repeat(64);rejects('changed-legacy-before-source-sha',()=>validatePreconditions(bad));}
{const bad=structuredClone(patch);bad.sourcePreconditions[0].sha256='0'.repeat(64);rejects('changed-original-source-precondition-sha',()=>validatePreconditions(bad));}
{const bad=structuredClone(patch);bad.newAsset.colliders=bad.newAsset.colliders.filter(c=>!c.id.startsWith('k:anime-house3:guard:'));rejects('missing-physical-hole-guards',()=>validatePreconditions(bad));}
for(const key of ['fixtures','console','room','stairsRoutes','npcWorkSockets','npcSocket','width','depth','height','levels','yawNative','heldPropScale','furnitureScale','worktopWidthScale','artNodes'])add('original-contract:'+key,canonical(room[key])===canonical(before[key]));

function route(points,e,{radius=.35,bodyHeight=1.8}={}){
 let current={...points[0]},surface=getWorldSurface(current,e);if(!surface||Math.abs(surface.height-current.y)>.45)return{ok:false,reason:'missing-start-floor',at:current,surface};current.y=surface.height;
 for(let segment=1;segment<points.length;segment++){
  const a=current,b=points[segment],n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.08));
  for(let j=1;j<=n;j++){
   const target={x:a.x+(b.x-a.x)*j/n,y:Math.max(current.y,a.y+(b.y-a.y)*j/n),z:a.z+(b.z-a.z)*j/n},floor=getWorldSurface(target,e);
   if(!floor||Math.abs(floor.height-current.y)>.45)return{ok:false,reason:'unsupported-step',at:target,surface:floor,segment};
   const next={...target,y:floor.height},step=resolveWorldStep(current,next,{...e,radius,bodyHeight});
   if(step.blocked||step.mode!=='walk')return{ok:false,reason:step.reason,at:next,segment};current=step.position;
  }
 }
 return{ok:true,end:current};
}
const native=p=>({x:p[0],y:p[2],z:-p[1]}),local=(x,n,h)=>({x:room.centerNative[0]+x,y:room.centerNative[2]+h,z:-room.centerNative[1]-n});
for(const phase of ['day','night']){
 const e=getWorldEnvironment(environment,phase);
 const entry=before.verifiedRoute?.length?before.verifiedRoute:before.routeNative.map(native);const door=route(entry,e);add(phase+':original-door-to-work',door.ok,door);
 const firstFlight=room.stairsRoutes[0].map(native),workToFirst=[local(0,.15,.08),local(0,0,.08),local(5.5,-2.6,.08),local(9.3,-2.6,.08),firstFlight[0]],firstUpper=[firstFlight.at(-1),local(10.8,-2.6,4.08),local(0,-2.6,4.08),local(0,0,4.08)];
 const approach=route(workToFirst,e),wholeRoundTrip=route(workToFirst.concat(firstFlight.slice(1),firstUpper.slice(1),firstUpper.toReversed().slice(1),firstFlight.toReversed().slice(1),workToFirst.toReversed().slice(1)),e);
 add(phase+':continuous-work-center-to-first-tread',approach.ok,{capsule:{radius:.35,bodyHeight:1.8},route:workToFirst,...approach});
 add(phase+':continuous-work-stairs-upper-and-back-roundtrip',wholeRoundTrip.ok,{capsule:{radius:.35,bodyHeight:1.8},...wholeRoundTrip});
 for(const [index,stairs]of room.stairsRoutes.entries()){
  const points=stairs.map(native),z=4.08+index*4,exit=[points.at(-1),local(10.8,-2.6,z),local(0,-2.6,z),local(0,0,z)];
  const up=route(points.concat(exit.slice(1)),e),down=route(exit.toReversed().concat(points.toReversed().slice(1)),e);
  add(phase+':storey-'+(index+1)+'-up-turn-public-floor',up.ok,up);add(phase+':storey-'+(index+1)+'-down',down.ok,down);
 }
 const p=room.fixtures.output,hole=getWorldSurface({...p,y:p.y+4},e);add(phase+':actual-upper-walk-surface-hole',!!hole&&p.y+4-hole.height>3.5,{queriedY:p.y+4,observedSurface:hole});
 const carry=route([local(0,.2,.08),local(2.1,.2,.08),local(2.1,1.15,.08)],e);add(phase+':ground-launch-approach',carry.ok,carry);
 for(const guard of layout.colliders.filter(c=>c.id.startsWith('k:anime-house3:guard:'))){const b=guard.gameBounds,p={x:(b.minX+b.maxX)/2,y:b.minY,z:(b.minZ+b.maxZ)/2},withGuard=resolveWorldStep(p,p,{...e,radius:.35,bodyHeight:1.8}),withoutGuards={...e,colliders:e.colliders.filter(c=>!c.id.startsWith('k:anime-house3:guard:'))},withoutGuard=resolveWorldStep(p,p,{...withoutGuards,radius:.35,bodyHeight:1.8});add(phase+':real-guard-collision:'+guard.id,withGuard.blocked===true&&withoutGuard.blocked!==true,{withGuard:{blocked:withGuard.blocked,reason:withGuard.reason},withoutGuard:{blocked:withoutGuard.blocked,reason:withoutGuard.reason}});}
}
const resident=world.indoorResidents.find(r=>r.roomId===room.id),def=world.paradeCast.characters.find(d=>d.id===resident.castId),probe=createIndoorCastRouteProbe(def,environment);
const at=resident.route.map(p=>probe.at(p)),lines=resident.route.slice(1).map((p,i)=>probe.line(resident.route[i],p));add('unchanged-full-NPC-route',at.every(Boolean)&&lines.every(Boolean),{castId:resident.castId,shape:probe.shape,at,lines});

function glb(file){const raw=fs.readFileSync(path.join(ROOT,file)),n=raw.readUInt32LE(12),g=JSON.parse(raw.subarray(20,20+n)),binary=raw.subarray(28+n),parents=new Map(g.nodes.flatMap((n,i)=>(n.children??[]).map(c=>[c,i]))),matrices=new Map();
 const accessor=i=>{const a=g.accessors[i],v=g.bufferViews[a.bufferView],k={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type],size={5121:1,5123:2,5125:4,5126:4}[a.componentType],getter={5121:'readUInt8',5123:'readUInt16LE',5125:'readUInt32LE',5126:'readFloatLE'}[a.componentType],out=[];for(let j=0;j<a.count;j++){const row=[];for(let t=0;t<k;t++)row.push(binary[getter]((v.byteOffset??0)+(a.byteOffset??0)+j*(v.byteStride??k*size)+t*size));out.push(row);}return out;};
 const matrix=i=>{if(!matrices.has(i)){const n=g.nodes[i],m=n.matrix?new THREE.Matrix4().fromArray(n.matrix):new THREE.Matrix4().compose(new THREE.Vector3(...(n.translation??[0,0,0])),new THREE.Quaternion(...(n.rotation??[0,0,0,1])),new THREE.Vector3(...(n.scale??[1,1,1])));if(parents.has(i))m.premultiply(matrix(parents.get(i)));matrices.set(i,m);}return matrices.get(i);};
 return{raw,g,binary,parents,accessor,matrix};
}
const newGlb=glb(layout.runtime),oldGlb=glb('assets/world-v1/interiors-g-anime.glb'),shell=glb(shellFile),prefix='G_ROOM_'+room.id+'_';
function materialSignature(data,material){
 const image=i=>{const im=data.g.images[i],v=data.g.bufferViews[im.bufferView],offset=v.byteOffset??0;return{mimeType:im.mimeType,sha256:sha(data.binary.subarray(offset,offset+v.byteLength))};};
 const visit=(value,key='')=>{
  if(Array.isArray(value))return value.map(v=>visit(v,key));if(!value||typeof value!=='object')return value;
  const result=Object.fromEntries(Object.entries(value).map(([k,v])=>[k,visit(v,k)]));
  if(key.toLowerCase().endsWith('texture')&&Number.isInteger(result.index)){
   const texture=data.g.textures[result.index];delete result.index;
   result.resolvedTexture={image:image(texture.source),sampler:texture.sampler===undefined?{}:data.g.samplers[texture.sampler],extensions:texture.extensions??null};
  }return result;
 };return visit(material);
}
const originalMaterials=new Map(oldGlb.g.materials.map(m=>[m.name,materialSignature(oldGlb,m)])),materialChecks=[];
for(const material of newGlb.g.materials){const before=originalMaterials.get(material.name),after=materialSignature(newGlb,material),ok=canonical(before)===canonical(after);add('exact-original-material-image-sampler:'+material.name,ok);materialChecks.push({material:material.name,exactResolvedMaterialImageSamplerSemantics:ok,...(ok?{}:{before,after})});}
const materialReport={schemaVersion:1,passed:materialChecks.every(r=>r.exactResolvedMaterialImageSamplerSemantics),runtime:layout.runtime,scope:'All new room material definitions resolve to the exact original image bytes, full sampler and texture-info semantics. This checks the actual warnings rather than ignoring them.',records:materialChecks};
const materialFile=path.join(ROOT,BASE,'material-conservation.json');if(fs.existsSync(materialFile)&&!JSON.parse(fs.readFileSync(materialFile,'utf8')).passed&&!fs.existsSync(path.join(ROOT,BASE,'material-conservation-first-export.json')))fs.copyFileSync(materialFile,path.join(ROOT,BASE,'material-conservation-first-export.json'));
fs.writeFileSync(materialFile,JSON.stringify(materialReport,null,2)+'\n');
const legacy=glb(patch.legacyAssetReplacement.layout.runtime);add('legacy-original-binary-byte-identical',oldGlb.binary.equals(legacy.binary));
for(const key of ['meshes','accessors','bufferViews','materials','images','textures','samplers','animations','skins','asset','extensionsUsed','extensionsRequired'])add('legacy-original-semantic-array:'+key,canonical(oldGlb.g[key])===canonical(legacy.g[key]));
{const bad={...newGlb,g:structuredClone(newGlb.g)};bad.g.samplers[0].wrapS=bad.g.samplers[0].wrapS===33071?10497:33071;rejects('changed-sampler-rejected',()=>{for(const m of bad.g.materials)assert.equal(canonical(materialSignature(bad,m)),canonical(originalMaterials.get(m.name)),'Sampler semantic mismatch');});}
const removedNodes=new Set(oldGlb.g.nodes.flatMap((n,i)=>n.name?.startsWith(prefix)?[i]:[])),queue=[...removedNodes];
while(queue.length)for(const child of oldGlb.g.nodes[queue.pop()].children??[])if(!removedNodes.has(child)){removedNodes.add(child);queue.push(child);}
const remap=new Map(oldGlb.g.nodes.flatMap((_,i)=>removedNodes.has(i)?[]:[i]).map((index,newIndex)=>[index,newIndex]));
function expectedLegacyNode(old){const n=structuredClone(old);if(n.children)n.children=n.children.filter(c=>remap.has(c)).map(c=>remap.get(c));return n;}
const expectedNodes=oldGlb.g.nodes.filter((_,i)=>remap.has(i)).map(expectedLegacyNode),expectedScenes=oldGlb.g.scenes.map(scene=>({...scene,nodes:scene.nodes.filter(n=>remap.has(n)).map(n=>remap.get(n))}));
add('legacy-exact-47-room-nodes-removed',removedNodes.size===47&&!legacy.g.nodes.some(n=>n.name?.startsWith(prefix)),{removedNodes:removedNodes.size});
add('legacy-every-other-node-transform-extras-hierarchy-exact',canonical(legacy.g.nodes)===canonical(expectedNodes));add('legacy-scene-roots-remapped-exact',canonical(legacy.g.scenes)===canonical(expectedScenes));
const reachable=new Set(),legacyQueue=[...legacy.g.scenes[legacy.g.scene??0].nodes];while(legacyQueue.length){const i=legacyQueue.pop();if(reachable.has(i))continue;reachable.add(i);legacyQueue.push(...(legacy.g.nodes[i].children??[]));}
const activeMeshes=[...reachable].map(i=>legacy.g.nodes[i]).filter(n=>n.mesh!==undefined),activeTriangles=activeMeshes.reduce((total,n)=>total+legacy.g.meshes[n.mesh].primitives.reduce((s,p)=>s+legacy.g.accessors[p.indices].count/3,0),0),budget=patch.legacyAssetReplacement.layout;
add('legacy-reachable-budget-counts-exact',reachable.size===349&&activeMeshes.length===281&&activeTriangles===634720&&budget.reachableNodes===reachable.size&&budget.meshes===activeMeshes.length&&budget.triangles===activeTriangles,{nodes:reachable.size,meshNodes:activeMeshes.length,triangles:activeTriangles});
rejects('deleted-room-restored-into-legacy-rejected',()=>{const bad=structuredClone(legacy.g.nodes);bad.push(structuredClone(oldGlb.g.nodes[[...removedNodes][0]]));assert.equal(canonical(bad),canonical(expectedNodes),'Unexpected old room node restored');});
rejects('untargeted-node-transform-changed-rejected',()=>{const bad=structuredClone(legacy.g.nodes);bad[0].translation=[.01,0,0];assert.equal(canonical(bad),canonical(expectedNodes),'Untargeted node transform changed');});
function under(data,index,root){let i=index;while(true){if(i===root)return true;if(!data.parents.has(i))return false;i=data.parents.get(i);}}
function template(data){const index=data.g.nodes.findIndex(n=>n.name===prefix+'CARRY_TEMPLATE');assert.ok(index>=0);const inverse=data.matrix(index).clone().invert(),v=[];for(let i=0;i<data.g.nodes.length;i++){const n=data.g.nodes[i];if(n.mesh===undefined||!under(data,i,index))continue;const transform=inverse.clone().multiply(data.matrix(i));for(const p of data.g.meshes[n.mesh].primitives)for(const point of data.accessor(p.attributes.POSITION))v.push(new THREE.Vector3(...point).applyMatrix4(transform));}return v;}
const carry=template(newGlb),oldCarry=template(oldGlb),bounds=v=>new THREE.Box3().setFromPoints(v),newBounds=bounds(carry),oldBounds=bounds(oldCarry);add('full-size-lantern-template-preserved',newBounds.min.distanceTo(oldBounds.min)<.0001&&newBounds.max.distanceTo(oldBounds.max)<.0001,{before:oldBounds,after:newBounds,verticesBefore:oldCarry.length,verticesAfter:carry.length});
const output=room.fixtures.output,releaseBounds=new THREE.Box3(new THREE.Vector3(output.x-.8,output.y+.2,output.z-.8),new THREE.Vector3(output.x+.8,output.y+10,output.z+.8));
function obstacles(data,onlyRoom){const meshes=[];for(let i=0;i<data.g.nodes.length;i++){const n=data.g.nodes[i];if(n.mesh===undefined)continue;let chain=[],j=i;while(true){chain.push(data.g.nodes[j].name??'');if(!data.parents.has(j))break;j=data.parents.get(j);}if(onlyRoom&&!chain.some(s=>s===prefix+'STATIC'||s===prefix+'STAIRS'))continue;const ext=n.extensions?.EXT_mesh_gpu_instancing?.attributes,instances=ext?data.g.accessors[Object.values(ext)[0]].count:1,ts=ext?.TRANSLATION?data.accessor(ext.TRANSLATION):[],rs=ext?.ROTATION?data.accessor(ext.ROTATION):[],ss=ext?.SCALE?data.accessor(ext.SCALE):[];
 for(let instance=0;instance<instances;instance++){const transform=data.matrix(i).clone();if(ext)transform.multiply(new THREE.Matrix4().compose(new THREE.Vector3(...(ts[instance]??[0,0,0])),new THREE.Quaternion(...(rs[instance]??[0,0,0,1])),new THREE.Vector3(...(ss[instance]??[1,1,1]))));
 for(const p of data.g.meshes[n.mesh].primitives){const positions=data.accessor(p.attributes.POSITION).map(v=>new THREE.Vector3(...v).applyMatrix4(transform)),indices=data.accessor(p.indices).flat(),selected=[];
 for(let k=0;k<indices.length;k+=3){const tri=[positions[indices[k]],positions[indices[k+1]],positions[indices[k+2]]];if(!new THREE.Box3().setFromPoints(tri).intersectsBox(releaseBounds))continue;for(const q of tri)selected.push(q.x,q.y,q.z);}
 if(selected.length){const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(selected,3));const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));mesh.name=n.name;mesh.updateMatrixWorld();meshes.push(mesh);}
 }} }return meshes;}
const shellObstacles=obstacles(shell,false),ray=new THREE.Raycaster(),axis=new THREE.Vector3(0,1,0);
function flight(data){const scene=obstacles(data,true).concat(shellObstacles),records=[];for(let age=0;age<3;age+=.05){const rotation=new THREE.Matrix4().makeRotationY(age*.35-(room.yawNative??0)),translation=new THREE.Vector3(output.x,output.y+2-.92*(room.heldPropScale??1)+age*.7,output.z);let worst=null,minClearance=Infinity;for(const local of carry){const point=local.clone().applyMatrix4(rotation).add(translation);ray.set(new THREE.Vector3(point.x,output.y+.2,point.z),axis);ray.far=10;const hit=ray.intersectObjects(scene,false)[0];if(!hit)continue;const delta=hit.point.y-point.y;minClearance=Math.min(minClearance,delta);if(delta<-.005&&(!worst||delta<worst.clearance))worst={point:point.toArray(),obstacle:hit.object.name,obstaclePoint:hit.point.toArray(),clearance:delta};}records.push({ageSeconds:age,minClearanceMetres:Number.isFinite(minClearance)?minClearance:null,penetration:worst});}return{samples:records,penetratingTimeSamples:records.filter(r=>r.penetration).length};}
const beforeFlight=flight(oldGlb),afterFlight=flight(newGlb);add('negative-control:original-floor-reproduces-exactly-nine-penetrations',beforeFlight.penetratingTimeSamples===9,{penetratingTimeSamples:beforeFlight.penetratingTimeSamples});add('new-full-vertex-rotating-lantern-flight-clear',afterFlight.penetratingTimeSamples===0,{penetratingTimeSamples:afterFlight.penetratingTimeSamples});
for(const suffix of ['STATIC','STAIRS']){const node=newGlb.g.nodes.find(n=>n.name===prefix+suffix);add(suffix+':explicit-no-batch',node?.extras?.runtime_no_batch===true);}
add('original-region-shell-sha-unchanged',sha(fs.readFileSync(path.join(ROOT,shellFile)))===shellSHA,{shellFile,shellSHA});
const report={schemaVersion:1,passed:checks.every(c=>c.ok),baseWorldBuild:world.build,baseWorldSha256:sha(worldBytes),environmentWorldFile:environmentFile??null,environmentWorldSha256:environmentFile?sha(fs.readFileSync(path.join(ROOT,environmentFile))):null,environmentOverlayAppliedByThisTool:!environmentFile,candidateSource:layout.source,candidateSourceSha256:layout.sourceSha256,checks,negativeControls,beforeFlight,afterFlight,defaultCheckOnly:true,worldWritten:false,assetsWritten:false,blenderOpened:false,gpuUsed:false,sourceViewsPending:true,nativeGameplayPending:true};
fs.writeFileSync(path.join(ROOT,BASE,environmentFile?'cpu-verification-combined.json':'cpu-verification.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:report.passed,checks:checks.length,failures:checks.filter(c=>!c.ok),beforePenetratingSamples:beforeFlight.penetratingTimeSamples,afterPenetratingSamples:afterFlight.penetratingTimeSamples}));process.exitCode=report.passed?0:1;
