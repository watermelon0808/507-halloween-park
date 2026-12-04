import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {WebSocket} from 'ws';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {Matrix4,Quaternion,Vector3} from 'three';
import {createWorldV1Server} from '../world-v1-server.mjs';
import {createWorldPlayer,advanceWorldPlayer,getWorldSurface,resolveWorldStep,worldDistance,WORLD_LIMITS,WORLD_SPAWN} from '../src/world-v1/game-rules.js';
import {getWorldEnvironment} from '../src/world-v1/environment.js';
import {getWaterVolume} from '../src/world-v1/terrain-rules.js';
import {WORLD_REGION_TASKS} from '../src/world-v1/npcs.js';
import {isInsideWardrobe, WARDROBE_TAILOR} from '../src/world-v1/wardrobe.js';
import {verifyArchitectureKChain} from './verify-world-v1-k-provenance.mjs';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>JSON.parse(fs.readFileSync(path.join(ROOT,file),'utf8').replace(/^\uFEFF/,''));
const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,file))).digest('hex');
const point=a=>({x:a[0],y:a[1],z:a[2]});
const native=a=>({x:a[0],y:a[2],z:-a[1]});
const near=(a,b,epsilon=.08)=>assert.ok(worldDistance(a,b)<=epsilon,JSON.stringify({actual:a,expected:b,epsilon}));
const REGIONS=['sky','ocean','underground','forest','academy','ancient','anime'];
const COMPONENTS=['arrival-landmarks',...REGIONS.map(id=>'landmark-'+id)];
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const hashBytes=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const relative=file=>file.replace(/^\//,'');
const glb=bytes=>{assert.equal(bytes.readUInt32LE(0),0x46546c67);assert.equal(bytes.readUInt32LE(4),2);assert.equal(bytes.readUInt32LE(8),bytes.length);const n=bytes.readUInt32LE(12);assert.equal(bytes.readUInt32LE(16),0x4e4f534a);assert.equal(bytes.readUInt32LE(24+n),0x004e4942);return{g:JSON.parse(bytes.subarray(20,20+n)),bin:bytes.subarray(28+n)};};
const PHYSICS_LAYERS=['colliders','walkSurfaces','dayColliders','nightColliders','dayWalkSurfaces','nightWalkSurfaces'];

export function assertArchitectureRoomComponents(world,expected){
 const ids=world.park.components;assert.equal(new Set(ids).size,ids.length,'Architecture components must be unique');
 const extras=ids.filter(id=>!expected.includes(id));assert.deepEqual(ids,[...expected,...extras],'Original architecture order and membership must remain exact');
 for(const id of extras){
  const rooms=(world.indoorGamesG?.rooms??[]).filter(r=>r.available&&r.interiorAssetId===id);assert.ok(rooms.length,'Extra component must belong to an available interior room: '+id);
  assert.equal(world.assets.filter(a=>a.id===id).length,1,'Exactly one manifest asset '+id);assert.ok(world[id],'Extra component source layout '+id);
  assert.equal(world[id].runtimeIntegrated,true,'Extra component must have an integrated authored source: '+id);assert.equal(typeof world[id].source,'string');assert.equal(typeof world[id].runtime,'string');
  for(const room of rooms)assert.ok((world[id].rooms??[]).some(r=>r.id===room.id),'Extra component must actually author its referencing room: '+id);
 }
 return extras;
}

export function assertArchitectureMigrationPhysics(active,original,patch,sourceAsset){
 const removedIds=new Set(patch.removeColliderIds),removedSurfaces=patch.removeWalkSurfaceRecords.filter(r=>r.sourceAsset===sourceAsset).map(r=>r.surface),proof=[];
 for(const layer of PHYSICS_LAYERS){
  const before=original[layer]??[],expected=before.filter(c=>layer.endsWith('Colliders')||layer==='colliders'?!removedIds.has(c.id):!removedSurfaces.some(s=>isDeepStrictEqual(s,c)));
  assert.deepEqual(active[layer]??[],expected,'Exact migrated physics subset '+sourceAsset+' '+layer);
  if(before.length)proof.push({layer,before:before.length,after:expected.length,removed:before.length-expected.length});
 }
 return proof;
}

const canonicalRecord=value=>JSON.stringify(value,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
function translatedArchitectureRecord(record,delta){
 const r=structuredClone(record),dx=delta.x,dz=delta.z;
 if(r.gameBounds)for(const side of['min','max']){r.gameBounds[side+'X']+=dx;r.gameBounds[side+'Z']+=dz;}
 if(r.nativeBounds)for(const side of['min','max']){r.nativeBounds[side+'X']+=dx;r.nativeBounds[side+'N']-=dz;}
 for(const key of['game','position'])if(r[key]){if(Array.isArray(r[key])){r[key][0]+=dx;r[key][2]+=dz;}else{r[key].x+=dx;r[key].z+=dz;}}
 for(const key of['native','nativeFoot','positionNative'])if(r[key]){r[key][0]+=dx;r[key][1]-=dz;}
 for(const key of['gameVertices','nativeVertices'])for(const p of r[key]??[]){p[0]+=dx;p[key==='gameVertices'?2:1]+=key==='gameVertices'?dz:-dz;}
 return r;
}

// Select by the full source record and original array path. IDs can belong to
// several distinct stair polygons or several pre-existing identical records.
export function assertArchitectureRecordMigration(active,original,patch,sourcePath,groups){
 const proof=[],matches=r=>isDeepStrictEqual(r.path,sourcePath);
 for(const field of[...PHYSICS_LAYERS,'lightMarkers','markers']){
  const before=original[field]??[],remove=patch.removeRecords.filter(r=>matches(r)&&r.field===field),move=patch.relocateRecords.filter(r=>matches(r)&&r.field===field),available=new Map();
  before.forEach((r,i)=>{const key=canonicalRecord(r),indices=available.get(key)??[];indices.push(i);available.set(key,indices);});
  const deleted=new Set(),replaced=new Map(),planned=new Map();
  for(const r of remove){const key=canonicalRecord(r.record);planned.set(key,(planned.get(key)??0)+1);}
  for(const[key,count]of planned){const indices=available.get(key)??[];assert.equal(indices.length,count,'Exact J removal occurrence '+JSON.stringify([...sourcePath,field]));for(const i of indices)deleted.add(i);}
  for(const r of move){
   const delta=groups.get(r.group);assert.ok(delta,'Authored J relocation group '+r.group);assert.deepEqual(r.after,translatedArchitectureRecord(r.before,delta),'Complete J world/native translation '+r.group);
   const indices=available.get(canonicalRecord(r.before))??[];assert.equal(indices.length,1,'Exact J relocation source occurrence');const i=indices[0];assert.ok(!deleted.has(i)&&!replaced.has(i),'J migration operations cannot overlap');replaced.set(i,r.after);
  }
  const expected=before.flatMap((r,i)=>deleted.has(i)?[]:[replaced.get(i)??r]);assert.deepEqual(active[field]??[],expected,'Exact J migrated full-record array '+JSON.stringify([...sourcePath,field]));
  if(before.length||remove.length||move.length){const ids=new Set(remove.map(r=>r.record.id));proof.push({path:[...sourcePath,field],before:before.length,after:expected.length,removed:remove.length,translated:move.length,retainedRecordsSharingRemovedIds:expected.filter(r=>ids.has(r.id)).length});}
 }
 return proof;
}

export function assertArchitectureInteriorPhasePhysics(active,environment,label){
 const proof=[],wire=c=>{const{nativeBounds,nativeVertices,...r}=c;return r;};
 for(const phase of['day','night'])for(const layer of['colliders','walkSurfaces']){
  const phaseLayer=phase+(layer==='colliders'?'Colliders':'WalkSurfaces'),expected=[...active[layer]??[],...active[phaseLayer]??[]],ids=new Set(expected.map(r=>r.id)),actual=(getWorldEnvironment(environment,phase)[layer]??[]).filter(r=>ids.has(r.id));
  for(const r of expected)assert.equal(actual.filter(a=>isDeepStrictEqual(a,wire(r))).length,1,label+' '+phase+' exact interior record must occur once: '+r.id);
  for(const id of ids)assert.equal(actual.filter(r=>r.id===id).length,expected.filter(r=>r.id===id).length,label+' '+phase+' interior id geometry/multiplicity: '+id);
  proof.push({id:label,phase,layer,records:expected.length,exactOccurrenceCount:1});
 }
 return proof;
}

// Recompute the conservation from actual raw GLBs. Saved passed/unchanged
// flags do not establish that surrounding books, walls or stairs survived.
export function verifyArchitectureLegacySubset(record,{sourceBytes,currentBytes}={}){
 assert.equal(hashBytes(sourceBytes),record.oldRuntimeSha256,'Legacy original raw GLB SHA');assert.equal(hashBytes(currentBytes),record.finalRuntimeSha256,'Legacy subset raw GLB SHA');
 const old=glb(sourceBytes),current=glb(currentBytes);assert.equal(Buffer.compare(current.bin.subarray(0,old.bin.length),old.bin),0,'Legacy original buffer prefix bytes');
 for(const key of['materials','images','textures','samplers','animations','skins','asset'])assert.deepEqual(current.g[key],old.g[key],'Legacy semantic '+key);
 for(const key of['accessors','bufferViews'])assert.deepEqual(current.g[key].slice(0,old.g[key].length),old.g[key],'Legacy original '+key);
 const without=(v,keys)=>Object.fromEntries(Object.entries(v).filter(([k])=>!keys.includes(k)));
 const removed=new Set();
 if(record.assetId==='interiors-g-common'){
  for(const[i,n]of old.g.nodes.entries())if(n.name?.startsWith('G_ROOM_main-street-books_'))removed.add(i);
  const queue=[...removed];while(queue.length)for(const child of old.g.nodes[queue.pop()].children??[])if(!removed.has(child)){removed.add(child);queue.push(child);}
  assert.equal(removed.size,record.removedSourceSubtreeNodes,'Actual removed BOOKS subtree count');assert.ok(removed.size>0);
  for(const key of['meshes','accessors','bufferViews'])assert.deepEqual(current.g[key],old.g[key],'Legacy furnishings exact '+key);
  assert.equal(current.bin.length,old.bin.length,'Legacy furnishings original BIN length');
 }
 const remaining=old.g.nodes.map((node,index)=>({node,index})).filter(({index})=>!removed.has(index));assert.equal(current.g.nodes.length,remaining.length,'Legacy surviving node count');
 const remap=new Map(remaining.map(({index},i)=>[index,i]));
 for(let i=0;i<remaining.length;i++){
  const {node,index}=remaining[i],next=current.g.nodes[i];assert.deepEqual(without(next,['children','mesh']),without(node,['children','mesh']),'Legacy node transform/extras '+index);
  if(node.children)assert.deepEqual(next.children,node.children.filter(c=>remap.has(c)).map(c=>remap.get(c)),'Legacy child hierarchy '+index);else assert.equal(next.children,undefined);
  if(record.assetId==='interiors-g-common')assert.equal(next.mesh,node.mesh,'Legacy furnishings mesh reference '+index);
 }
 assert.equal(current.g.scene,old.g.scene);assert.equal(current.g.scenes.length,old.g.scenes.length);
 for(let i=0;i<old.g.scenes.length;i++){assert.deepEqual(without(current.g.scenes[i],['nodes']),without(old.g.scenes[i],['nodes']));assert.deepEqual(current.g.scenes[i].nodes,old.g.scenes[i].nodes.filter(n=>remap.has(n)).map(n=>remap.get(n)),'Legacy scene/phase roots');}
 if(record.assetId==='interiors-g-common')return{assetId:record.assetId,removedNodes:removed.size,originalBufferBytes:old.bin.length,actualBytesAndSemanticsVerified:true};
 assert.equal(record.assetId,'common-interiors-g','Only the audited common shell may prune primitive indices');
 const inventory=read('assets/production/world-v1/interiors-g/source-inventory.json'),books=inventory.records.filter(r=>r.source.includes('regions/common/')).flatMap(r=>r.semanticMeshes.filter(m=>m.name.includes('E2_shop_BOOKS')));assert.ok(books.length);
 const minimum=['X','H','N'].map(axis=>Math.min(...books.map(b=>b.nativeBounds['min'+axis]))),maximum=['X','H','N'].map(axis=>Math.max(...books.map(b=>b.nativeBounds['max'+axis]))),bounds=[[minimum[0],minimum[1],-maximum[2]],[maximum[0],maximum[1],-minimum[2]]];assert.deepEqual(record.sourceBOOKSBounds,bounds,'Actual inventoried BOOKS envelope');
 const parents=new Map(old.g.nodes.flatMap((n,i)=>(n.children??[]).map(c=>[c,i]))),matrices=new Map();
 const matrix=i=>{if(matrices.has(i))return matrices.get(i);const n=old.g.nodes[i],local=n.matrix?new Matrix4().fromArray(n.matrix):new Matrix4().compose(new Vector3(...(n.translation??[0,0,0])),new Quaternion(...(n.rotation??[0,0,0,1])),new Vector3(...(n.scale??[1,1,1]))),value=parents.has(i)?matrix(parents.get(i)).clone().multiply(local):local;matrices.set(i,value);return value;};
 const indexValue=(doc,id,i)=>{const a=doc.g.accessors[id],v=doc.g.bufferViews[a.bufferView],size={5121:1,5123:2,5125:4}[a.componentType];assert.ok(size&&a.type==='SCALAR'&&!a.sparse);assert.ok(i<a.count);const at=(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??size);return size===1?doc.bin.readUInt8(at):size===2?doc.bin.readUInt16LE(at):doc.bin.readUInt32LE(at);};
 const positionValue=(id,i,m)=>{const a=old.g.accessors[id],v=old.g.bufferViews[a.bufferView];assert.equal(a.componentType,5126);assert.equal(a.type,'VEC3');assert.ok(i<a.count);const at=(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??12);return new Vector3(old.bin.readFloatLE(at),old.bin.readFloatLE(at+4),old.bin.readFloatLE(at+8)).applyMatrix4(m);};
 let removedTriangles=0,changedIndexPrimitives=0;const removedMin=[Infinity,Infinity,Infinity],removedMax=[-Infinity,-Infinity,-Infinity],seen=new Set(),usedMeshes=new Set();
 for(const {node,index}of remaining){
  if(node.mesh===undefined)continue;const next=current.g.nodes[remap.get(index)],oldMesh=old.g.meshes[node.mesh],newMesh=next.mesh===undefined?null:current.g.meshes[next.mesh];if(newMesh){usedMeshes.add(next.mesh);assert.deepEqual(without(newMesh,['primitives']),without(oldMesh,['primitives']),'Legacy mesh metadata');}
  const unmatched=new Set((newMesh?.primitives??[]).map((_,i)=>i));
  for(const[pi,p]of oldMesh.primitives.entries()){
   const ni=[...unmatched].find(i=>isDeepStrictEqual(without(newMesh.primitives[i],['indices']),without(p,['indices']))),n=ni===undefined?null:newMesh.primitives[ni];if(ni!==undefined)unmatched.delete(ni);if(n?.indices===p.indices)continue;
   const key=node.mesh+':'+pi;assert.ok(!seen.has(key),'Changed shared primitive requires explicit instance accounting');seen.add(key);assert.equal(p.mode??4,4);if(n)changedIndexPrimitives++;
   const total=old.g.accessors[p.indices].count,currentTotal=n?current.g.accessors[n.indices].count:0;assert.equal(total%3,0);assert.equal(currentTotal%3,0);let cursor=0;
   for(let j=0;j<total;j+=3){const triangle=[0,1,2].map(k=>indexValue(old,p.indices,j+k));if(cursor<currentTotal&&triangle.every((v,k)=>v===indexValue(current,n.indices,cursor+k))){cursor+=3;continue;}removedTriangles++;
    for(const vi of triangle){const v=positionValue(p.attributes.POSITION,vi,matrix(index)).toArray();for(let axis=0;axis<3;axis++){assert.ok(v[axis]>=bounds[0][axis]-.03&&v[axis]<=bounds[1][axis]+.03,'Removed triangle lies outside original BOOKS geometry');removedMin[axis]=Math.min(removedMin[axis],v[axis]);removedMax[axis]=Math.max(removedMax[axis],v[axis]);}}
   }
   assert.equal(cursor,currentTotal,'Legacy subset may only delete original triangles in order');
  }
  assert.equal(unmatched.size,0,'Legacy subset cannot add or replace primitive attributes/materials');
 }
 assert.equal(usedMeshes.size,current.g.meshes.length,'No unaccounted subset meshes');assert.equal(removedTriangles,record.removedTriangles);assert.equal(changedIndexPrimitives,record.changedIndexPrimitives);
 for(const[b,actual]of [[0,removedMin],[1,removedMax]])for(let axis=0;axis<3;axis++)assert.ok(Math.abs(actual[axis]-record.removedGameBounds[b][axis])<.00001,'Actual removed triangle bounds');
 return{assetId:record.assetId,removedTriangles,changedIndexPrimitives,originalBufferBytes:old.bin.length,actualBytesAndSemanticsVerified:true};
}

// Independently replay actual raw-GLB partitions, object translations, phase
// graphs and procedural-animation subtrees. Saved proof flags are not evidence.
export function verifyArchitectureFiveShopLegacy(record,{sourceBytes,currentBytes,sourceOperations,roomIds,seasonalLayout,readReference=file=>fs.readFileSync(path.join(ROOT,file))}={}){
 const sha=hashBytes,omit=(o,keys)=>Object.fromEntries(Object.entries(o).filter(([k])=>!keys.includes(k)));
 function load(path){
 const bytes=Buffer.isBuffer(path)?path:readReference(path);assert.equal(bytes.readUInt32LE(0),0x46546c67);assert.equal(bytes.readUInt32LE(4),2);assert.equal(bytes.readUInt32LE(8),bytes.length);
 const jsonLength=bytes.readUInt32LE(12);assert.equal(bytes.readUInt32LE(16),0x4e4f534a);
 const g=JSON.parse(bytes.subarray(20,20+jsonLength).toString()),at=20+jsonLength;assert.equal(bytes.readUInt32LE(at+4),0x004e4942);
 const bin=bytes.subarray(at+8,at+8+bytes.readUInt32LE(at)),parents=new Map(),matrices=new Map();
 for(const [i,n]of g.nodes.entries())for(const c of n.children??[]){assert(!parents.has(c),'Multiple node parents');parents.set(c,i);}
 const matrix=i=>{if(matrices.has(i))return matrices.get(i);const n=g.nodes[i],local=n.matrix?new Matrix4().fromArray(n.matrix):new Matrix4().compose(new Vector3(...n.translation??[0,0,0]),new Quaternion(...n.rotation??[0,0,0,1]),new Vector3(...n.scale??[1,1,1])),m=parents.has(i)?matrix(parents.get(i)).clone().multiply(local):local;matrices.set(i,m);return m;};
 const phase=i=>{for(let at=i;at!==undefined;at=parents.get(at)){const n=g.nodes[at];if(n.extras?.seasonalMode)return n.extras.seasonalMode;for(const p of ['shared','day','night'])if(n.name?.endsWith('_'+p.toUpperCase())||n.name?.startsWith('SEASONAL_'+p.toUpperCase()+'_ROOT'))return p;if(n.name?.startsWith('H2_REFERENCE_'))return n.name.split('_')[2];}return 'shared';};
 const value=(id,index,component=0)=>{const a=g.accessors[id],v=g.bufferViews[a.bufferView],size={5121:1,5123:2,5125:4,5126:4}[a.componentType],width={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[a.type];assert(size&&width&&!a.sparse);assert(index<a.count);const offset=(v.byteOffset??0)+(a.byteOffset??0)+index*(v.byteStride??size*width)+component*size;return a.componentType===5126?bin.readFloatLE(offset):size===1?bin.readUInt8(offset):size===2?bin.readUInt16LE(offset):bin.readUInt32LE(offset);};
 const index=(p,i)=>p.indices===undefined?i:value(p.indices,i);
 const count=p=>p.indices===undefined?g.accessors[p.attributes.POSITION].count:g.accessors[p.indices].count;
 const reachable=new Set(),stack=[...g.scenes[g.scene??0].nodes];while(stack.length){const i=stack.pop();if(reachable.has(i))continue;reachable.add(i);stack.push(...g.nodes[i].children??[]);}
 return{path,bytes,g,bin,parents,matrix,phase,value,index,count,reachable};
}
function stats(d){
 const phases={shared:{nodes:0,meshNodes:0,triangles:0},day:{nodes:0,meshNodes:0,triangles:0},night:{nodes:0,meshNodes:0,triangles:0}};
 for(const i of d.reachable){const n=d.g.nodes[i],p=phases[d.phase(i)];assert(p);p.nodes++;if(n.mesh===undefined)continue;p.meshNodes++;const a=n.extensions?.EXT_mesh_gpu_instancing?.attributes,instances=a?d.g.accessors[Object.values(a)[0]].count:1;
  if(a)for(const accessor of Object.values(a))assert.equal(d.g.accessors[accessor].count,instances);
  for(const primitive of d.g.meshes[n.mesh].primitives){assert.equal(primitive.mode??4,4);assert.equal(d.count(primitive)%3,0);p.triangles+=d.count(primitive)/3*instances;}
 }
 return{reachableNodes:d.reachable.size,reachableMeshNodes:Object.values(phases).reduce((s,p)=>s+p.meshNodes,0),triangles:Object.values(phases).reduce((s,p)=>s+p.triangles,0),phases};
}
const add=(m,k,n=1)=>m.set(k,(m.get(k)??0)+n);
function equalCounters(a,b,label){assert.equal(a.size,b.size,label+' distinct triangles');for(const [k,v]of a)assert.equal(b.get(k),v,label+' occurrence '+k);}
function triangleKey(d,ni,p,indices){
 const m=d.matrix(ni),verts=indices.map(vi=>new Vector3(d.value(p.attributes.POSITION,vi,0),d.value(p.attributes.POSITION,vi,1),d.value(p.attributes.POSITION,vi,2)).applyMatrix4(m).toArray().map(v=>Math.round(v*10000)));
 verts.sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]);
 return d.phase(ni)+'|'+(d.g.materials[p.material]?.name??'')+'|'+verts.flat().join(',');
}
function referenceTriangles(path){
 const d=load(path),out=new Map();let triangles=0;
 for(const ni of d.reachable){const n=d.g.nodes[ni];if(n.mesh===undefined||n.extensions?.EXT_mesh_gpu_instancing)continue;
  for(const p of d.g.meshes[n.mesh].primitives)for(let i=0;i<d.count(p);i+=3){add(out,triangleKey(d,ni,p,[0,1,2].map(k=>d.index(p,i+k))));triangles++;}
 }
 return{counter:out,triangles,sha256:sha(d.bytes),path};
}
function assertMatrix(a,b,label){for(let i=0;i<16;i++)assert(Math.abs(a.elements[i]-b.elements[i])<1e-7,label+' '+i);}


 const r=record;
 const old=load(sourceBytes),current=load(currentBytes),source=sourceOperations,details={role:r.role,input:r.input,inputSha256:sha(old.bytes),runtime:r.runtime,runtimeSha256:sha(current.bytes),source:r.source,sourceSha256:sha(fs.readFileSync(path.join(ROOT,r.source)))};
 assert.equal(details.inputSha256,r.inputSha256);assert.equal(details.runtimeSha256,r.runtimeSha256);assert.equal(details.sourceSha256,r.sourceSha256);
 assert(current.bin.subarray(0,old.bin.length).equals(old.bin),'Original BIN prefix');
 for(const key of ['materials','images','textures','samplers','animations','skins','asset','extensionsUsed','extensionsRequired'])assert.deepEqual(current.g[key],old.g[key],r.role+' semantic '+key);
 for(const key of ['accessors','bufferViews'])assert.deepEqual(current.g[key].slice(0,old.g[key].length),old.g[key],r.role+' original '+key);
 details.originalBinaryBytes=old.bin.length;details.originalBinaryPrefixSha256=sha(current.bin.subarray(0,old.bin.length));details.preservedSemanticFields=['materials','images','textures','samplers','animations','skins','asset','extensionsUsed','extensionsRequired','original accessors','original bufferViews'];details.before=stats(old);details.after=stats(current);
 assert.equal(current.g.scene,old.g.scene);assert.equal(current.g.scenes.length,old.g.scenes.length);
 if(r.role==='furnishings'){
  assert.equal(roomIds.length,5,'Exactly five authored room removals');const remove=new Set(),roots=[];
  for(const [i,n]of old.g.nodes.entries())if(roomIds.some(id=>n.name?.startsWith('G_ROOM_'+id+'_'))){remove.add(i);roots.push({index:i,name:n.name});}
  const stack=[...remove];while(stack.length)for(const c of old.g.nodes[stack.pop()].children??[])if(!remove.has(c)){remove.add(c);stack.push(c);}
  const surviving=old.g.nodes.map((node,index)=>({node,index})).filter(({index})=>!remove.has(index)),remap=new Map(surviving.map(({index},i)=>[index,i]));assert.equal(remove.size,221);assert.equal(current.g.nodes.length,surviving.length);
  for(const key of ['meshes','accessors','bufferViews'])assert.deepEqual(current.g[key],old.g[key]);assert.equal(current.bin.length,old.bin.length);
  for(let i=0;i<surviving.length;i++){const {node,index}=surviving[i],next=current.g.nodes[i];assert.deepEqual(omit(next,['children']),omit(node,['children']));assert.deepEqual(next.children,node.children?.filter(c=>remap.has(c)).map(c=>remap.get(c)));assert.equal(current.phase(i),old.phase(index));}
  for(let i=0;i<old.g.scenes.length;i++){assert.deepEqual(omit(current.g.scenes[i],['nodes']),omit(old.g.scenes[i],['nodes']));assert.deepEqual(current.g.scenes[i].nodes,old.g.scenes[i].nodes.filter(i=>remap.has(i)).map(i=>remap.get(i)));}
  details.removedNodes=remove.size;details.removedRoomRoots=roots;details.exactAllSurvivingNodesMeshesAndSceneHierarchy=true;
 }else{
  assert.equal(current.g.nodes.length-old.g.nodes.length,r.role==='common'?18:28);
  const moved=new Map(),references=new Map(),actualMoved=new Map(),removed=new Map(),expectedRemoved=new Map();
  for(const ref of source.references??[])if(ref.reference){const proof=referenceTriangles(ref.reference);for(const [k,v]of proof.counter)add(expectedRemoved,k,v);references.set('remove',proof);}
  for(const move of source.moves??[])if(move.reference){references.set(move.id,referenceTriangles(move.reference));actualMoved.set(move.id,new Map());}
  for(let i=old.g.nodes.length;i<current.g.nodes.length;i++){
   const n=current.g.nodes[i];if(!n.name?.startsWith('H2_TRANSLATION_'))continue;
   const match=/^H2_TRANSLATION_(.*)_(\d+)_(\d+)$/.exec(n.name);assert(match);const [,group,niText,piText]=match,ni=Number(niText),pi=Number(piText),move=source.moves.find(m=>m.id===group);assert(move);assert.equal(n.children.length,1);
   const ci=n.children[0],clone=current.g.nodes[ci];assert(ci>=old.g.nodes.length);assert.equal(current.parents.get(i),old.parents.get(ni));assert.equal(current.phase(i),old.phase(ni));assert.equal(current.phase(ci),old.phase(ni));
   assert.deepEqual(omit(clone,['name','mesh']),omit(old.g.nodes[ni],['name','mesh']));assert.equal(clone.name,old.g.nodes[ni].name+'_H2_'+group);
   assertMatrix(current.matrix(ci),new Matrix4().makeTranslation(move.deltaGame.x,0,move.deltaGame.z).multiply(old.matrix(ni)),'Exact declared world translation');
   const primitive=current.g.meshes[clone.mesh].primitives;assert.equal(primitive.length,1);assert.deepEqual(omit(primitive[0],['indices']),omit(old.g.meshes[old.g.nodes[ni].mesh].primitives[pi],['indices']));
   const key=ni+':'+pi;if(!moved.has(key))moved.set(key,[]);moved.get(key).push({group,p:primitive[0]});
  }
  const instanceChanges=[],changedSourceObjects=new Map();
  for(const [ni,node]of old.g.nodes.entries()){
   const next=current.g.nodes[ni];assert(current.reachable.has(ni)===old.reachable.has(ni));assert.equal(current.phase(ni),old.phase(ni));
   assert.deepEqual(omit(next,['mesh','children','extensions']),omit(node,['mesh','children','extensions']));assert.deepEqual(next.children?.filter(i=>i<old.g.nodes.length),node.children);
   const ext=node.extensions?.EXT_mesh_gpu_instancing,afterExt=next.extensions?.EXT_mesh_gpu_instancing;
   if(ext){
    assert(afterExt);assert.deepEqual(omit(next.extensions,['EXT_mesh_gpu_instancing']),omit(node.extensions,['EXT_mesh_gpu_instancing']));assert.deepEqual(omit(afterExt,['attributes']),omit(ext,['attributes']));assert.deepEqual(omit(afterExt.attributes,['TRANSLATION']),omit(ext.attributes,['TRANSLATION']));
    const a=ext.attributes.TRANSLATION,b=afterExt.attributes.TRANSLATION;assert.equal(old.g.accessors[a].count,current.g.accessors[b].count);const changes=[];
    for(let i=0;i<old.g.accessors[a].count;i++){
     const before=new Vector3(...[0,1,2].map(k=>old.value(a,i,k))),after=new Vector3(...[0,1,2].map(k=>current.value(b,i,k)));if(before.equals(after))continue;
     const beforeWorld=before.clone().applyMatrix4(old.matrix(ni)),afterWorld=after.clone().applyMatrix4(current.matrix(ni)),matches=[];
     for(const move of source.moves)for(const object of move.objects??[]){if(!object.template&&!object.assembly)continue;if(object.phase&&object.phase!==old.phase(ni))continue;if(object.template&&object.template!==node.extras?.template)continue;if(object.assembly&&!node.name?.startsWith('G_PRESERVED_INSTANCES_'+object.assembly+'_'))continue;const m=object.matrixNative,p=new Vector3(m[3],m[11],-m[7]);if(beforeWorld.distanceTo(p)<.000035)matches.push({move,object});}
     assert.equal(matches.length,1,'Exactly one authored relocated instance');const {move,object}=matches[0],delta=afterWorld.sub(beforeWorld);assert(Math.abs(delta.x-move.deltaGame.x)<.00001&&Math.abs(delta.y)<.00001&&Math.abs(delta.z-move.deltaGame.z)<.00001,'Exact instance world delta');changedSourceObjects.set(object.name,(changedSourceObjects.get(object.name)??0)+1);changes.push({index:i,object:object.name,group:move.id,delta:delta.toArray()});
    }
    if(changes.length)instanceChanges.push({node:node.name,changes});
   }else assert.deepEqual(next.extensions,node.extensions);
   if(node.mesh===undefined){assert.equal(next.mesh,undefined);continue;}
   const originalMesh=old.g.meshes[node.mesh],newPrimitives=next.mesh===undefined?[]:current.g.meshes[next.mesh].primitives,unused=new Set(newPrimitives.map((_,i)=>i));
   for(const [pi,p]of originalMesh.primitives.entries()){
    const candidates=[...unused].filter(i=>isDeepStrictEqual(omit(newPrimitives[i],['indices']),omit(p,['indices'])));assert(candidates.length<=1,'Unambiguous original primitive');const selected=candidates.length?newPrimitives[candidates[0]]:null;if(candidates.length)unused.delete(candidates[0]);
    const clones=moved.get(ni+':'+pi)??[];
    if(selected?.indices===p.indices&&!clones.length)continue;
    const partition=new Map();
    for(const part of [...(selected?[{p:selected}]:[]),...clones])for(let j=0;j<current.count(part.p);j+=3){const ii=[0,1,2].map(k=>current.index(part.p,j+k));add(partition,ii.join(','));if(part.group)add(actualMoved.get(part.group),triangleKey(old,ni,p,ii));}
    for(let j=0;j<old.count(p);j+=3){const ii=[0,1,2].map(k=>old.index(p,j+k)),key=ii.join(','),count=partition.get(key)??0;if(count)count===1?partition.delete(key):partition.set(key,count-1);else add(removed,triangleKey(old,ni,p,ii));}
    assert.equal(partition.size,0,'Output partitions are original triangles without duplicates');
   }
   assert.equal(unused.size,0,'No new primitive attributes/materials');
  }
  for(const move of source.moves)for(const object of move.objects??[])if(object.template||object.assembly)assert.equal(changedSourceObjects.get(object.name),1,'Every planned source instance must actually move once: '+object.name);
  for(let i=0;i<old.g.scenes.length;i++){assert.deepEqual(omit(current.g.scenes[i],['nodes']),omit(old.g.scenes[i],['nodes']));assert.deepEqual(current.g.scenes[i].nodes.filter(i=>i<old.g.nodes.length),old.g.scenes[i].nodes);}
  equalCounters(removed,expectedRemoved,'Actual removed vs Blender reference');
  for(const [group,actual]of actualMoved)equalCounters(actual,references.get(group).counter,'Actual translated vs Blender reference '+group);
  details.removedTriangles=[...removed.values()].reduce((s,n)=>s+n,0);details.referenceTriangleCounts=Object.fromEntries([...references].map(([k,v])=>[k,{triangles:v.triangles,path:v.path,sha256:v.sha256}]));details.actualInstanceTranslations=instanceChanges;details.originalHierarchyAndTransformsExact=true;details.outputPrimitivePartitionsAndReferenceGeometryVerified=true;
  assert.equal(details.removedTriangles,r.role==='common'?451962:0);assert.equal(details.before.triangles-details.after.triangles,details.removedTriangles);
  if(r.role==='seasonal'){
   const layout=seasonalLayout,names=[...new Set([...(layout.animations??[]).flatMap(a=>[a.node,...(a.wingNodes??[]).map(w=>w.node)]),...(layout.bindings??[]).map(b=>b.rootNode)].filter(Boolean))],proofs=[];
   const signature=(d,i)=>{const n=d.g.nodes[i];return{...omit(n,['mesh','children']),...(n.mesh===undefined?{}:{mesh:d.g.meshes[n.mesh]}),children:(n.children??[]).map(c=>signature(d,c))};};
   for(const name of names){const before=old.g.nodes.map((n,i)=>[n,i]).filter(([n])=>n.name===name),after=current.g.nodes.map((n,i)=>[n,i]).filter(([n])=>n.name===name);assert.equal(before.length,1,'Original animated pivot '+name);assert.equal(after.length,1,'Preserved animated pivot '+name);const bi=before[0][1],ai=after[0][1];assert(old.reachable.has(bi)&&current.reachable.has(ai));assert.deepEqual(signature(current,ai),signature(old,bi),'Exact procedural animation subtree '+name);assertMatrix(old.matrix(bi),current.matrix(ai),'Animated pivot world transform');assert.equal(current.phase(ai),old.phase(bi));proofs.push({name,phase:old.phase(bi),subtreeSha256:sha(JSON.stringify(signature(old,bi)))});}
   for(const key of ['sharedNodes','dayNodes','nightNodes'])for(const name of layout[key]){const bi=old.g.nodes.findIndex(n=>n.name===name),ai=current.g.nodes.findIndex(n=>n.name===name);assert(bi>=0&&ai>=0);assert.deepEqual(omit(current.g.nodes[ai],['children']),omit(old.g.nodes[bi],['children']));assertMatrix(old.matrix(bi),current.matrix(ai),'Seasonal mode root');}
   assert.deepEqual(details.after.phases.shared.triangles,details.before.phases.shared.triangles);assert.deepEqual(details.after.phases.day.triangles,details.before.phases.day.triangles);assert.deepEqual(details.after.phases.night.triangles,details.before.phases.night.triangles);
   details.proceduralAnimationRecords=layout.animations.length;details.protectedAnimationPivots=proofs;details.embeddedAnimations=old.g.animations?.length??0;details.modeRootsPreserved=true;
  }
 }

 details.actualBytesAndSemanticsVerified=true;return details;
}

// This verifies the actual encoded and decoded buffers, not a saved "passed"
// flag. The exported boundary also allows corruption tests without touching
// any original or current runtime files.
export async function verifyArchitectureCompressedBytes(record,{sourceBytes,currentBytes,readImage=file=>fs.readFileSync(file)}={}){
 assert.equal(hashBytes(sourceBytes),record.sourceSha256,'Original raw GLB SHA');
 assert.equal(sourceBytes.length,record.sourceBytes,'Original raw GLB bytes');
 assert.equal(hashBytes(currentBytes),record.sha256,'Compressed runtime SHA');
 assert.equal(currentBytes.length,record.bytes,'Compressed runtime bytes');
 assert.equal(record.quantization,false,'No geometry quantization is permitted');assert.equal(record.filters,'NONE');
 const original=glb(sourceBytes),current=glb(currentBytes);await MeshoptDecoder.ready;
 assert.equal(current.g.bufferViews.length,original.g.bufferViews.length);assert.equal(current.g.images?.length,original.g.images?.length);
 const external=new Map((record.externalImages??[]).map(image=>[image.index,image]));
 const externalViews=new Set([...external.keys()].map(i=>original.g.images[i].bufferView));
 const checked=new Map(record.compressedViews.map(check=>[check.view,check]));let fullViews=0,decodedViews=0;
 for(let i=0;i<original.g.bufferViews.length;i++){
  const old=original.g.bufferViews[i],view=current.g.bufferViews[i],raw=original.bin.subarray(old.byteOffset??0,(old.byteOffset??0)+old.byteLength);
  if(externalViews.has(i)){assert.equal(view.byteLength,4,'External image placeholder');continue;}
  assert.equal(view.byteLength,old.byteLength,'Original decoded view length '+i);assert.equal(view.byteStride,old.byteStride);
  const e=view.extensions?.EXT_meshopt_compression;
  if(e){
   const check=checked.get(i);assert.ok(check,'Every compressed view requires its exact source record');assert.equal(e.filter,'NONE');
   const decoded=new Uint8Array(e.count*e.byteStride);
   MeshoptDecoder.decodeGltfBuffer(decoded,e.count,e.byteStride,current.bin.subarray(e.byteOffset,e.byteOffset+e.byteLength),e.mode,e.filter);
   assert.equal(decoded.length,check.bytes);assert.equal(hashBytes(decoded),check.sha256,'Decoded buffer SHA '+i);assert.equal(hashBytes(decoded),hashBytes(raw),'Decoded original source buffer SHA '+i);decodedViews++;
  }else{
   assert.equal(view.buffer??0,0,'Uncompressed buffer must be the actual GLB BIN');
   const bytes=current.bin.subarray(view.byteOffset??0,(view.byteOffset??0)+view.byteLength);assert.deepEqual(bytes,raw,'Uncompressed original source buffer '+i);
  }
  fullViews++;
 }
 assert.equal(decodedViews,record.compressedViews.length,'All recorded compressed views verified');
 for(const key of['nodes','meshes','accessors','materials','samplers','textures','scenes','scene','animations','skins','asset'])assert.deepEqual(current.g[key],original.g[key],'Compressed glTF semantic '+key);
 for(const image of record.externalImages??[]){
  const uri=current.g.images[image.index]?.uri;assert.equal(typeof uri,'string');
  const file=path.resolve(ROOT,path.posix.dirname(relative(record.url)),uri);
  assert.ok(file.startsWith(path.join(ROOT,'assets/world-v1/shared-h-01')+path.sep),'Image must resolve to shared image root');
  const bytes=await readImage(file);assert.equal(bytes.length,image.bytes);assert.equal(hashBytes(bytes),image.sourceEncodedSha256,'Original encoded image bytes '+image.index);
  const originalImage=original.g.images[image.index],v=original.g.bufferViews[originalImage.bufferView];assert.deepEqual(bytes,original.bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength),'Exact original encoded image '+image.index);
  const{bufferView,...oldMetadata}=originalImage,{uri:ignored,...newMetadata}=current.g.images[image.index];assert.deepEqual(newMetadata,oldMetadata,'Image semantic metadata '+image.index);
 }
 for(let i=0;i<(original.g.images??[]).length;i++)if(!external.has(i))assert.deepEqual(current.g.images[i],original.g.images[i],'Embedded image semantic metadata '+i);
 return{decodedViews,fullBufferViews:fullViews,encodedImages:(record.externalImages??[]).length,sourceSha256:record.sourceSha256,runtimeSha256:record.sha256,decodedAndSemanticBytesVerified:true};
}

export async function assertArchitectureRuntime(asset,active,expectedRawUrl){
 const rawPath=relative(active.runtime);assert.equal(sha(active.source),active.sourceSha256,'Blender source SHA '+asset.id);assert.equal(sha(rawPath),active.runtimeSha256,'Original raw GLB SHA '+asset.id);
 assert.equal(sha(relative(expectedRawUrl)),active.runtimeSha256,'Expected authoring runtime SHA '+asset.id);
 assert.equal(sha(relative(asset.url)),asset.sha256,'Public runtime SHA '+asset.id);assert.equal(fs.statSync(path.join(ROOT,relative(asset.url))).size,asset.bytes);
 if(asset.url===expectedRawUrl){assert.equal(asset.sha256,active.runtimeSha256);return{delivery:'original',sourceSha256:active.runtimeSha256};}
 const revision=path.posix.basename(path.posix.dirname(asset.url));assert.match(revision,/^[a-z0-9-]+$/);
 const report=read('output/world-v1-'+revision+'-compression.json');
 const records=report.assets.filter(row=>row.id===asset.id&&row.url===asset.url);assert.equal(records.length,1,'Exactly one active compression record '+asset.id);const record=records[0];
 assert.equal(record.source,relative(expectedRawUrl),'Compression must derive from exact selected raw GLB');assert.equal(record.sourceSha256,active.runtimeSha256);assert.equal(record.sha256,asset.sha256);assert.equal(record.bytes,asset.bytes);
 return{delivery:'lossless-meshopt',report:'output/world-v1-'+revision+'-compression.json',...await verifyArchitectureCompressedBytes(record,{sourceBytes:fs.readFileSync(path.join(ROOT,record.source)),currentBytes:fs.readFileSync(path.join(ROOT,relative(asset.url)))})};
}

function request(port,url,{method='GET',headers={}}={}){
 return new Promise((resolve,reject)=>{const req=http.request({hostname:'127.0.0.1',port,path:url,method,headers},res=>{const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}));res.on('error',reject);});req.on('error',reject);req.end();});
}

export async function createParkArchitectureFixture(){
 let time=1_790_000_000,sequence=0;const app=await createWorldV1Server({port:0,host:'127.0.0.1',now:()=>time});
 try{
  const response=await request(app.port,'/api/world'),catalog=JSON.parse(response.body);
  assert.ok(catalog.world.park,'D park metadata is required. C2 is not a skipped/passing D test.');
  const environment={colliders:catalog.worldColliders,walkSurfaces:catalog.walkSurfaces,dayColliders:catalog.dayColliders,nightColliders:catalog.nightColliders,dayWalkSurfaces:catalog.dayWalkSurfaces,nightWalkSurfaces:catalog.nightWalkSurfaces};
  return {app,catalog,environment,get time(){return time;},advance(seconds){assert.ok(seconds>=0);time+=seconds;app.tick();},async connect(label,extra={}){
   const ws=new WebSocket(`ws://127.0.0.1:${app.port}/ws`),messages=[];ws.on('message',raw=>messages.push(JSON.parse(raw)));
   await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
   const wait=async(predicate,after=0)=>{const deadline=Date.now()+5000;while(Date.now()<deadline){const found=messages.slice(after).find(predicate);if(found)return found;await sleep(5);}throw new Error('WSS fixture timeout: '+JSON.stringify(messages.slice(-4)));};
   const send=message=>ws.send(JSON.stringify(message));send({type:'join',room:'D-architecture-'+(++sequence),name:label,...extra});
   const welcome=await wait(m=>m.type==='welcome'),room=app.rooms.get(welcome.room);
   const client={ws,messages,wait,send,welcome,room,get player(){return room.players.get(welcome.id);},async flush(message){const echo=++sequence,after=messages.length;if(message)send(message);send({type:'ping',echo});await wait(m=>m.type==='pong'&&m.echo===echo,after);},async close(){if(ws.readyState===WebSocket.CLOSED)return;const closed=new Promise(resolve=>ws.once('close',resolve));ws.close();await closed;}};
   return client;
  }};
 }catch(error){await app.close();throw error;}
}

function assertLanding(p,environment,{giant=false}={}){
 const floor=getWorldSurface(p,environment);assert.ok(floor,'Real supported floor is required');assert.ok(Math.abs(floor.height-p.y)<.08,'No floating fallback');assert.equal(getWaterVolume(p),null,'Walking landing cannot be underwater');
 const result=resolveWorldStep(p,p,{...environment,radius:giant?1.05:.35,bodyHeight:giant?5.4:1.8});assert.equal(result.blocked,false,'Landing collision: '+result.reason);return floor.id;
}
function nearbyNPC(npc,environment){
 for(const distance of[1.8,2.2,2.8])for(let i=0;i<16;i++){
  const a=i*Math.PI/8,p={x:npc.position.x+Math.cos(a)*distance,y:npc.position.y,z:npc.position.z+Math.sin(a)*distance},floor=getWorldSurface(p,environment);
  if(!floor||Math.abs(floor.height-npc.position.y)>.65)continue;p.y=floor.height;
  if(worldDistance(p,npc.position)>npc.interactionRadius||getWaterVolume(p)||resolveWorldStep(p,p,environment).blocked)continue;return p;
 }
 throw new Error('No actual nearby walking interaction point: '+npc.id);
}
function setFixturePosition(client,p,time){Object.assign(client.player,{position:{...p},mode:'walk',velocity:{x:0,y:0,z:0},grounded:true,updatedAt:time,action:null,ride:null});}

// J06 changes collision metadata only. Rebuild each thin solid from the
// source vertices and parent chain, then verify those triangles in raw GLB.
export function assertArchitectureJLineage(world){
 if(world.build==='20261115J')return world.build;
 assert.match(world.build,/^20261115K(?:[-_][a-zA-Z0-9]+)?$/,'Architecture J provenance requires its original build or an explicit K descendant');
 assert.deepEqual(world.localAcceptanceK?.inheritedJ,{build:'20261115J',worldSha256:'823bd08a378ad67ea72639fff7e810602b3134e4594a8b3bd896c7bca88b05b5',codeCommit:'05ff816a432fe50d3c09f1e5107f95fa773934eb'},'Architecture exact inherited J checkpoint');return world.localAcceptanceK.inheritedJ.build;
}
export function verifyArchitectureCollisionCorrection(world,basePatch,{readFile=file=>fs.readFileSync(path.join(ROOT,file))}={}){
 const reference=world.localAcceptanceJ?.collisionCorrection,layouts=new Map(basePatch.newAssets.map(a=>[a.id,structuredClone(a)]));
 if(!reference)return{layouts,proof:null};
 const folder='assets/production/world-v1/shops-h2/collision-06/',load=file=>JSON.parse(readFile(file).toString('utf8').replace(/^\uFEFF/,''));
 const checkHash=(file,expected)=>{assert.match(expected,/^[a-f0-9]{64}$/);assert.equal(hashBytes(readFile(file)),expected,'J06 actual evidence/source SHA '+file);};
 assert.equal(reference.patch,folder+'migration-patch.json');checkHash(reference.patch,reference.patchSha256);
 const inheritedBuild=assertArchitectureJLineage(world),patch=load(reference.patch);assert.equal(patch.schemaVersion,1);assert.equal(patch.id,'J06-actual-custom-window-collision-correction');assert.equal(patch.baseBuild,inheritedBuild);
 assert.equal(patch.sourceEvidence,folder+'blend-proxy-evidence.json');assert.equal(patch.glbEvidence,folder+'glb-window-evidence.json');assert.equal(patch.authoringExporterSnapshot,folder+'authoring-exporter-corrected.py');assert.equal(patch.authoringExporter,'tools/world-v1-build-five-spacious-shops-h2.py');
 for(const[file,hash]of[[patch.sourceEvidence,patch.sourceEvidenceSha256],[patch.glbEvidence,patch.glbEvidenceSha256],[patch.authoringExporterSnapshot,patch.authoringExporterSha256],[patch.authoringExporter,patch.authoringExporterSha256]])checkHash(file,hash);
 assert.equal(reference.verification,folder+'verification-report-walk-body-v2.json');checkHash(reference.verification,reference.verificationSha256);
 const source=load(patch.sourceEvidence),exported=load(patch.glbEvidence),raws=new Map(),ids=['shop-apothecary-h2','shop-lanterns-h2','shop-curios-h2','shop-tailor-h2'];
 assert.equal(source.schemaVersion,1);assert.equal(source.worldBuild,inheritedBuild);assert.equal(source.worldSha256,patch.baseWorldShaForProvenanceOnly);assert.equal(source.authoringExporter,patch.authoringExporter);assert.equal(source.authoringExporterSha256,patch.authoringExporterSha256);
 assert.deepEqual(Object.keys(source.sources).sort(),[...new Set([...basePatch.newAssets,world['shop-books-h2']].map(a=>a.source))].sort(),'J06 exactly the retained Blender sources');
 for(const[file,record]of Object.entries(source.sources))checkHash(file,record.sha256);
 for(const asset of [...basePatch.newAssets,world['shop-books-h2']])assert.equal(source.sources[asset.source]?.sha256,asset.sourceSha256,'J06 unchanged Blender source '+asset.id);
 const expected=[];for(const id of ids)for(const[index,record]of layouts.get(id).colliders.entries())if(record.id.includes('front returned window wall actual glass collision')&&Math.abs((record.nativeBounds.minN+record.nativeBounds.maxN)/2+6.2)<.01&&Math.max(Math.abs(record.nativeBounds.minX),Math.abs(record.nativeBounds.maxX))<8)expected.push({path:[id,'colliders'],beforeIndex:index,before:record});
 assert.equal(expected.length,8);assert.equal(patch.operations.length,8);assert.equal(source.corrections.length,8);assert.equal(exported.records.length,12);
 assert.deepEqual(patch.operations.map(({path,beforeIndex,before})=>({path,beforeIndex,before})),expected,'J06 exact eight base05 complete records and original indices');
 assert.deepEqual(patch.operations.map(o=>o.after.length),[1,3,1,1,1,1,1,3],'J06 all twelve actual panes must remain');
 const finitePoint=p=>assert.ok(Array.isArray(p)&&p.length===3&&p.every(Number.isFinite),'J06 finite source vertex');
 const close=(a,b,label,epsilon=.00002)=>{assert.equal(a.length,b.length,label);for(let i=0;i<a.length;i++)assert.ok(Math.abs(a[i]-b[i])<=epsilon,label+' component '+i+': '+a[i]+' vs '+b[i]);};
 const rows=m=>{assert.ok(Array.isArray(m)&&m.length===4&&m.every(r=>Array.isArray(r)&&r.length===4&&r.every(Number.isFinite)),'J06 finite source matrix');return new Matrix4().set(...m.flat());};
 const bounds=points=>Object.fromEntries(['X','N','H'].flatMap((axis,i)=>[['min'+axis,Math.min(...points.map(p=>p[i]))],['max'+axis,Math.max(...points.map(p=>p[i]))]]));
 const gameBounds=b=>({minX:b.minX,maxX:b.maxX,minY:b.minH,maxY:b.maxH,minZ:-b.maxN,maxZ:-b.minN});
 const sameBounds=(a,b,label)=>{assert.deepEqual(Object.keys(a).sort(),Object.keys(b).sort(),label);close(Object.keys(b).sort().map(k=>a[k]),Object.keys(b).sort().map(k=>b[k]),label);};
 function raw(asset){
  if(raws.has(asset.id))return raws.get(asset.id);const bytes=readFile(asset.runtime);assert.equal(hashBytes(bytes),asset.runtimeSha256,'J06 unchanged actual raw GLB '+asset.id);const{g,bin}=glb(bytes),parents=new Map(),matrices=new Map(),reachable=new Set(),queue=[...g.scenes[g.scene??0].nodes];
  for(const[i,n]of g.nodes.entries())for(const child of n.children??[]){assert.ok(!parents.has(child),'J06 raw node has one parent');parents.set(child,i);}while(queue.length){const i=queue.pop();assert.ok(!reachable.has(i),'J06 raw scene tree');reachable.add(i);queue.push(...g.nodes[i].children??[]);}
  const matrix=i=>{if(matrices.has(i))return matrices.get(i);const n=g.nodes[i];assert.ok(n,'J06 actual raw node');const local=n.matrix?new Matrix4().fromArray(n.matrix):new Matrix4().compose(new Vector3(...n.translation??[0,0,0]),new Quaternion(...n.rotation??[0,0,0,1]),new Vector3(...n.scale??[1,1,1])),world=parents.has(i)?matrix(parents.get(i)).clone().multiply(local):local;matrices.set(i,world);return world;};
  const value=(id,index,component=0)=>{const a=g.accessors[id],view=g.bufferViews[a.bufferView],size={5121:1,5123:2,5125:4,5126:4}[a.componentType],width={SCALAR:1,VEC3:3}[a.type];assert.ok(size&&width&&!a.sparse&&(view.buffer??0)===0&&Number.isInteger(index)&&index>=0&&index<a.count,'J06 actual accessor index');const offset=(view.byteOffset??0)+(a.byteOffset??0)+index*(view.byteStride??size*width)+component*size;return a.componentType===5126?bin.readFloatLE(offset):size===1?bin.readUInt8(offset):size===2?bin.readUInt16LE(offset):bin.readUInt32LE(offset);};
  const position=(ni,p,vi)=>new Vector3(...[0,1,2].map(c=>value(p.attributes.POSITION,vi,c))).applyMatrix4(matrix(ni)).toArray();
  const d={g,reachable,value,position};raws.set(asset.id,d);return d;
 }
 const proof=[],usedEvidence=new Set(),allAfterIds=new Set(),paneContracts=new Map();let sourceVertices=0,sourceTriangles=0,maxSourceGlbError=0;
 for(const[oi,operation]of patch.operations.entries()){
  const id=operation.path[0],asset=layouts.get(id),evidence=source.corrections[oi];assert.deepEqual([evidence.assetId,evidence.colliderIndex,evidence.before],[id,operation.beforeIndex,operation.before],'J06 exact Blender correction owner');assert.equal(evidence.roomId,asset.room.id);assert.equal(evidence.panels.length,operation.after.length);
  assert.deepEqual(operation.sourceEvidence,{file:patch.sourceEvidence,sha256:patch.sourceEvidenceSha256,sourceObjectNames:evidence.panels.flatMap(p=>p.sourceMeshes.map(m=>m.name)),actualPaneCount:evidence.panels.length});
  const frame=new Matrix4().makeTranslation(...asset.room.centerNative).multiply(new Matrix4().makeRotationZ(asset.room.yawNative));close(rows(evidence.roomMatrixNativeRows).elements,frame.elements,'J06 original room authoring frame');
  const actual=raw(asset);
  for(const[pi,panel]of evidence.panels.entries()){
   assert.equal(panel.panel,pi);assert.equal(panel.halfThicknessMetres,.0275);assert.ok(panel.sourceMeshes.length);const meshes=[],points=[],triangles=[];
   for(const mesh of panel.sourceMeshes){
    const chain=mesh.parentsAndTransforms;assert.ok(chain.length);assert.equal(chain[0].name,mesh.name);let transform=new Matrix4();for(const parent of [...chain].reverse()){transform.multiply(rows(parent.matrixLocalRows));close(transform.elements,rows(parent.matrixWorldRows).elements,'J06 independently composed Blender parent matrix');}
    assert.ok(mesh.verticesLocal.length===3||mesh.verticesLocal.length===4,'J06 complete authored triangular or quad pane');assert.equal(mesh.verticesLocal.length,mesh.verticesNativeWorld.length);const vertices=mesh.verticesLocal.map((p,i)=>{finitePoint(p);const v=new Vector3(...p).applyMatrix4(transform).toArray();close(v,mesh.verticesNativeWorld[i],'J06 independently transformed source vertex');return v;});
    assert.equal(mesh.triangles.length,vertices.length-2,'J06 complete authored pane triangle count');for(const triangle of mesh.triangles){assert.ok(triangle.length===3&&new Set(triangle).size===3&&triangle.every(i=>Number.isInteger(i)&&i>=0&&i<vertices.length),'J06 source triangle distinct indices');const face=triangle.map(i=>vertices[i]),area=new Vector3(...face[1]).sub(new Vector3(...face[0])).cross(new Vector3(...face[2]).sub(new Vector3(...face[0]))).length();assert.ok(area>.00000001,'J06 nondegenerate source triangle');triangles.push(face);}
    meshes.push({mesh,vertices});points.push(...vertices);sourceVertices+=vertices.length;sourceTriangles+=mesh.triangles.length;
   }
   const normal=triangles.map(t=>new Vector3().subVectors(new Vector3(...t[1]),new Vector3(...t[0])).cross(new Vector3().subVectors(new Vector3(...t[2]),new Vector3(...t[0])))).find(n=>n.length()>.00001);assert.ok(normal,'J06 nondegenerate visible glass');normal.normalize();assert.ok(points.every(p=>Math.abs(new Vector3(...p).sub(new Vector3(...points[0])).dot(normal))<.0002),'J06 actual source glass must be coplanar');
   const proxy=points.flatMap(p=>[-1,1].map(side=>p.map((v,i)=>Math.fround(v+normal.getComponent(i)*side*.0275)))),nativeBounds=bounds(proxy),expectedId=operation.before.id+(pi?':actual-pane-'+pi:'');
   const after=operation.after[pi];assert.deepEqual(Object.keys(after).sort(),['gameBounds','id','nativeBounds']);assert.equal(after.id,expectedId,'J06 original ID and unique actual-pane suffix');assert.ok(!allAfterIds.has(after.id));allAfterIds.add(after.id);assert.deepEqual(after.nativeBounds,nativeBounds,'J06 source-normal actual thin proxy bounds');assert.deepEqual(after.gameBounds,gameBounds(after.nativeBounds),'J06 exact native to game projection');
   assert.equal(panel.proxyWorldNativePoints.length,proxy.length);proxy.forEach((p,i)=>close(panel.proxyWorldNativePoints[i],p,'J06 reconstructed source-normal proxy vertex'));sameBounds(panel.actualGlassNativeBounds,bounds(points),'J06 actual source pane bounds');sameBounds(panel.actualGlassGameBounds,gameBounds(bounds(points)),'J06 source pane game bounds');sameBounds(panel.proxyNativeBounds,nativeBounds,'J06 source proxy native bounds');sameBounds(panel.proxyGameBounds,gameBounds(nativeBounds),'J06 source proxy game bounds');
   const records=exported.records.map((r,i)=>({r,i})).filter(({r})=>r.assetId===id&&r.beforeId===operation.before.id&&r.panel===pi);assert.equal(records.length,1,'J06 unique actual GLB evidence pane');const{r:record,i:recordIndex}=records[0];assert.ok(!usedEvidence.has(recordIndex));usedEvidence.add(recordIndex);assert.deepEqual(record.record,after);assert.equal(record.rawRuntime,asset.runtime);assert.equal(record.rawRuntimeSha256,asset.runtimeSha256);assert.deepEqual(record.sourceMeshes,panel.sourceMeshes);sameBounds(record.actualGlassGameBounds,gameBounds(bounds(points)),'J06 recomputed GLB evidence pane bounds');assert.deepEqual(record.proxyWorldNativePoints,panel.proxyWorldNativePoints);
   const matched=record.allSourceVerticesMatchedToActualGLB;assert.equal(matched.length,points.length,'J06 complete actual GLB vertex matching');const actualTriangles=[],seenVertices=new Set(),seenPrimitives=new Set();
   for(const{mesh,vertices}of meshes)for(const[vi,p]of vertices.entries()){
    const matches=matched.filter(m=>m.sourceObject===mesh.name&&m.sourceVertex===vi);assert.equal(matches.length,1,'J06 unique source object/vertex match');const m=matches[0],key=mesh.name+'\0'+vi;assert.ok(!seenVertices.has(key));seenVertices.add(key);assert.ok(actual.reachable.has(m.nodeIndex),'J06 matched GLB node must be visible/reachable');const node=actual.g.nodes[m.nodeIndex];assert.equal(node.name,m.node);const primitive=actual.g.meshes[node.mesh]?.primitives[m.primitive];assert.ok(primitive);assert.equal(primitive.mode??4,4);assert.equal(primitive.attributes.POSITION,m.accessor);assert.ok(mesh.materials.includes(actual.g.materials[primitive.material]?.name),'J06 actual glass material ownership');const pos=actual.position(m.nodeIndex,primitive,m.vertexIndex),expectedGame=[p[0],p[2],-p[1]];close(pos,expectedGame,'J06 actual raw GLB parent matrix/vertex');close(m.glbGameWorld,pos,'J06 saved GLB point is recomputed');close(m.sourceNativeWorld,p,'J06 saved source point is recomputed');maxSourceGlbError=Math.max(maxSourceGlbError,Math.hypot(...pos.map((v,i)=>v-expectedGame[i])));
    const count=primitive.indices===undefined?actual.g.accessors[m.accessor].count:actual.g.accessors[primitive.indices].count,index=i=>primitive.indices===undefined?i:actual.value(primitive.indices,i);assert.equal(count%3,0);assert.ok(Array.from({length:count},(_,i)=>index(i)).includes(m.vertexIndex),'J06 matched source vertex must be used by actual triangles');
    const primitiveKey=m.nodeIndex+':'+m.primitive;if(!seenPrimitives.has(primitiveKey)){seenPrimitives.add(primitiveKey);for(let j=0;j<count;j+=3)actualTriangles.push([0,1,2].map(k=>actual.position(m.nodeIndex,primitive,index(j+k))));}
   }
   const pointNear=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]))<.00002,gamePoints=points.map(p=>[p[0],p[2],-p[1]]),authoredTriangles=actualTriangles.filter(t=>t.every(p=>gamePoints.some(v=>pointNear(p,v))));assert.equal(authoredTriangles.length,triangles.length,'J06 complete actual GLB pane triangle multiset');
   // Blender/export winding can differ. Require three distinct matched
   // vertices and the complete face multiset; the raw SHA protects winding.
   const permutations=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]],usedTriangles=new Set();for(const triangle of triangles){const game=triangle.map(p=>[p[0],p[2],-p[1]]),index=authoredTriangles.findIndex((t,i)=>!usedTriangles.has(i)&&permutations.some(order=>game.every((p,k)=>pointNear(p,t[order[k]]))));assert.ok(index>=0,'J06 actual raw GLB must contain every source glass triangle');usedTriangles.add(index);}
   paneContracts.set(after.id,{after,before:operation.before,frame,point:[points[0][0],points[0][2],-points[0][1]],normal:[normal.x,normal.z,-normal.y]});
   proof.push({assetId:id,beforeIndex:operation.beforeIndex,beforeId:operation.before.id,panel:pi,afterId:after.id,sourceMeshes:meshes.length,sourceVertices:points.length,sourceTriangles:triangles.length,halfThicknessMetres:.0275,actualRawGlb:asset.runtime});
  }
 }
 assert.equal(usedEvidence.size,12);assert.equal(proof.reduce((n,r)=>n+r.sourceMeshes,0),23);assert.equal(sourceVertices,80);assert.equal(sourceTriangles,34);
 const verification=load(reference.verification);assert.equal(verification.windowBodyProbeMode,'walk');assert.equal(verification.windowProbes.length,72);
 const probeCounts=new Map(),seenProbes=new Set(),bodyReplay={mode:'walk',radius:.35,bodyHeight:1.8,actualPaneHits:0,omittedTransformHits:0,doubleTransformHits:0,deletedProxyHits:0};
 for(const probe of verification.windowProbes){
  const pane=paneContracts.get(probe.id);assert.ok(pane,'J06 body probe owns an actual pane');assert.equal(probe.bodyRadius,.35);assert.equal(probe.bodyHeight,1.8);assert.ok(probe.side===-1||probe.side===1);finitePoint([probe.from.x,probe.from.y,probe.from.z]);finitePoint([probe.to.x,probe.to.y,probe.to.z]);const probeKey=canonicalRecord({id:probe.id,from:probe.from,to:probe.to});assert.ok(!seenProbes.has(probeKey),'J06 body approaches must be distinct');seenProbes.add(probeKey);const key=probe.id+':'+probe.side;probeCounts.set(key,(probeCounts.get(key)??0)+1);
  const signed=p=>['x','y','z'].reduce((sum,k,i)=>sum+(p[k]-pane.point[i])*pane.normal[i],0);assert.ok(Math.abs(signed(probe.from))>.35&&signed(probe.from)*signed(probe.to)<0,'J06 body approaches must cross the actual pane plane from outside');
  const b=pane.after.nativeBounds,corners=[b.minX,b.maxX].flatMap(x=>[b.minN,b.maxN].flatMap(n=>[b.minH,b.maxH].map(h=>new Vector3(x,n,h).applyMatrix4(pane.frame).toArray()))),twiceNative=bounds(corners),twice={id:pane.after.id,nativeBounds:twiceNative,gameBounds:gameBounds(twiceNative)},hit=colliders=>{const r=resolveWorldStep(probe.from,probe.to,{mode:'walk',radius:.35,bodyHeight:1.8,colliders});return r.blocked&&r.reason===probe.id;};
  assert.ok(hit([pane.after]),'J06 shared solver must hit the specified actual pane');bodyReplay.actualPaneHits++;
  for(const[name,colliders]of[['omittedTransformHits',[pane.before]],['doubleTransformHits',[twice]],['deletedProxyHits',[]]])if(hit(colliders))bodyReplay[name]++;
 }
 for(const id of allAfterIds)for(const side of[-1,1])assert.equal(probeCounts.get(id+':'+side),3,'J06 three distinct approaches from both sides of every pane');
 for(const name of['omittedTransformHits','doubleTransformHits','deletedProxyHits'])assert.equal(bodyReplay[name],0,'J06 actual body replay rejects incorrect '+name);
 for(const[id,layout]of layouts){const operations=patch.operations.filter(o=>o.path[0]===id),byIndex=new Map(operations.map(o=>[o.beforeIndex,o.after]));layout.colliders=layout.colliders.flatMap((c,i)=>structuredClone(byIndex.get(i)??[c]));for(const field of Object.keys(layout).filter(k=>!['room','rooms','runtimeIntegrated','status','lightingCalibration'].includes(k)))assert.deepEqual(world[id][field],layout[field],'J06 exact corrected layout and all non-target records '+id+' '+field);}
 return{layouts,proof:{patch:reference.patch,patchSha256:reference.patchSha256,operations:8,actualPanes:12,sourceMeshes:proof.reduce((n,r)=>n+r.sourceMeshes,0),sourceVertices,sourceTriangles,maxSourceGlbError,sourceAndRawGlbBytesVerified:true,sourceParentMatricesAndActualGlbTrianglesRecomputed:true,allNonTargetAuthoredRecordsExact:true,bodyReplay,panels:proof}};
}

function verifyArchitectureFiveShopChain(world,iLayouts,sourceWorld){
 const acceptance=world.localAcceptanceJ,patch=read(acceptance.patch),folder=path.posix.dirname(acceptance.patch),full=sourceWorld??read('assets/world-v1/world.json');
 assert.equal(acceptance.patch,'assets/production/world-v1/shops-h2/five-05/migration-patch.json');assert.equal(sha(acceptance.patch),'caddf4fed4ed9ef382a98a1c8296c2691679ae77380250538c9042823c700197','Audited final J migration patch');assert.equal(acceptance.patchSha256,sha(acceptance.patch));assert.equal(acceptance.sourceBuild,'20261114I');assert.equal(full.build,sourceWorld?assertArchitectureJLineage(world):world.build);
 const roomIds=['main-street-apothecary','main-street-clockwork','main-street-lanterns','main-street-curios','main-street-tailor'],assetIds=roomIds.map(id=>'shop-'+id.slice('main-street-'.length)+'-h2');
 assert.deepEqual(acceptance.roomIds,roomIds);assert.deepEqual(patch.newAssets.map(a=>a.id),assetIds);assert.deepEqual(patch.roomReplacements.map(r=>r.id),roomIds);assert.deepEqual(patch.legacyAssetReplacements.map(r=>r.assetId),['common-interiors-g','interiors-g-common','seasonal']);
 assert.equal(sha(patch.selectorSource),patch.selectorSha256,'J source selector SHA');
 const stable=[['assets/production/world-v1/shops-h2/books-02/legacy-shell/layout.json','fd2f501555902d3803fbbfef503fb2f1f576f930e4ae8277aac2b2c59e1d6dc7'],['assets/production/world-v1/shops-h2/books-02/legacy-furnishings/layout.json','dbc80fc9fc451120420a6e71a988e20a3ebf54df9aec1e7e466a73b30765e446'],['assets/production/world-v1/regions/common/layout.json','3446a5e2089221400a1a57acacda748193a9fa3832a2c80fcb1d438cc8efe17d'],['assets/production/world-v1/seasonal/layout.json','7b9f864dc807c254983664c7ae493493a06cb28bbcef9338530f9ab1953f1050']];
 for(const[file,expected]of stable)assert.equal(sha(file),expected,'Immutable authored migration baseline '+file);
 const seasonal=read(stable[3][0]),commonIndex=full.regions.findIndex(r=>r.id==='common'),baselines=new Map([['common-interiors-g',iLayouts.get('common-interiors-g')],['interiors-g-common',iLayouts.get('interiors-g-common')],['seasonal',seasonal]]),sourcePaths=new Map([...baselines.keys()].map(id=>[id,[id]]));
 assert.ok(commonIndex>=0);baselines.set('region-common',{...read(stable[2][0]),colliders:iLayouts.get('common-interiors-g').colliders,walkSurfaces:iLayouts.get('common-interiors-g').walkSurfaces});sourcePaths.set('region-common',['regions',commonIndex]);
 const conservation=read(patch.legacyConservationReport),roles=new Map([['common-interiors-g','common'],['interiors-g-common','furnishings'],['seasonal','seasonal']]),layouts=new Map(),proof=[],groups=new Map();
 assert.deepEqual(conservation.records.map(r=>r.role),['common','furnishings','seasonal']);
 for(const replacement of patch.legacyAssetReplacements){
  const role=roles.get(replacement.assetId),record=conservation.records.find(r=>r.role===role),operation=patch.sourceOperations.find(r=>r.role===role),baseline=baselines.get(replacement.assetId),layout=read(replacement.layoutPath);
  assert.deepEqual(read(replacement.sourceConservation),operation);assert.deepEqual(read(replacement.runtimeConservation),record);assert.deepEqual(layout,replacement.layout);
  assert.equal(operation.originalSource,baseline.source);assert.equal(operation.originalSourceSha256,baseline.sourceSha256);assert.equal(sha(operation.originalSource),operation.originalSourceSha256);
  assert.equal(record.input,baseline.runtime);assert.equal(record.inputSha256,baseline.runtimeSha256);
  for(const key of['source','sourceSha256','runtime','runtimeSha256']){assert.equal(layout[key],record[key]);assert.equal(full[replacement.assetId][key],layout[key]);}
  assert.equal(full[replacement.assetId].runtimeIntegrated,true);assert.equal(sha(layout.source),layout.sourceSha256);assert.equal(sha(layout.runtime),layout.runtimeSha256);
  for(const field of[...PHYSICS_LAYERS,'lightMarkers','markers','sharedNodes','dayNodes','nightNodes','animations','rooms'])assert.deepEqual(full[replacement.assetId][field],layout[field],'Selected J authored layout '+replacement.assetId+' '+field);
  for(const move of operation.moves){assert.ok(!groups.has(move.id),'One owner for each whole-object relocation');groups.set(move.id,move.deltaGame);}
  layouts.set(replacement.assetId,layout);proof.push(verifyArchitectureFiveShopLegacy(record,{sourceBytes:fs.readFileSync(path.join(ROOT,record.input)),currentBytes:fs.readFileSync(path.join(ROOT,record.runtime)),sourceOperations:operation,roomIds,seasonalLayout:seasonal}));
 }
 assert.equal(groups.size,5);const allowedPaths=[...sourcePaths.values()],recordProof=[];
 for(const op of[...patch.removeRecords,...patch.relocateRecords]){assert.ok(allowedPaths.some(p=>isDeepStrictEqual(p,op.path)),'Every J operation has an authored baseline path');assert.ok([...PHYSICS_LAYERS,'markers','lightMarkers'].includes(op.field),'Every J operation has a checked field');}
 for(const[id,baseline]of baselines){const sourcePath=sourcePaths.get(id),active=sourcePath.reduce((o,k)=>o[k],full);recordProof.push(...assertArchitectureRecordMigration(active,baseline,patch,sourcePath,groups));}
 const oldLights=patch.removeRecords.filter(r=>r.field==='lightMarkers');assert.equal(oldLights.length,6);assert.deepEqual(oldLights.map(r=>r.record.id),['APOTHECARY','CLOCKWORK','LANTERNS','CURIOS','BOOKS','TAILOR'].map(id=>'E2 E2_shop_'+id+' wall lantern light_socket'));
 for(const op of oldLights){assert.equal(op.sourceObjectName,op.record.id);const source=read(op.sourceRemovalProof),removed=source.removedObjects??source.legacyAssetReplacements?.flatMap(r=>r.removedSourceObjects??[])??[];assert.ok(removed.includes(op.sourceObjectName),'Actual source-object removal evidence for old light');}
 const batch=read(folder+'/batch.json'),correction=verifyArchitectureCollisionCorrection(full,patch);
 assert.deepEqual(acceptance.collisionCorrection,full.localAcceptanceJ.collisionCorrection,'J06 public correction provenance must match actual world');
 for(const asset of patch.newAssets){const entry=batch.assets.filter(r=>r.id===asset.id);assert.equal(entry.length,1);assert.deepEqual(read(entry[0].layout),asset,'Actual authored J room layout');assert.equal(full[asset.id].runtimeIntegrated,true);for(const field of['source','sourceSha256','runtime','runtimeSha256',...PHYSICS_LAYERS,'lightMarkers'])assert.deepEqual(full[asset.id][field],correction.layouts.get(asset.id)[field],'Current J room source and physics '+asset.id+' '+field);}
 for(const row of patch.residentReplacements)assert.deepEqual(full.indoorResidents.filter(r=>r.roomId===row.before.roomId),[row.after]);
 for(const row of patch.destinationReplacements)assert.deepEqual(full.indoorDestinations.filter(r=>r.id===row.before.id),[row.after]);
 for(const room of patch.roomReplacements)for(const rooms of[full.indoorGamesG.rooms,full.indoorGamesG.art.rooms]){const matches=rooms.filter(r=>r.id===room.id);assert.equal(matches.length,1);assert.deepEqual(matches[0],{...room,available:true,userApproved:false});assert.equal(full.indoorGamesG.art.additionalRoomAssets[room.id],room.interiorAssetId);}
 return{patch,layouts,newLayouts:correction.layouts,collisionCorrection:correction.proof,proof,recordProof,oldLights:oldLights.map(r=>({path:[...r.path,r.field],record:r.record,sourceRemovalProof:r.sourceRemovalProof})),baselines:stable.map(([file,sha256])=>({file,sha256}))};
}

export async function checkArchitectureCatalog(f){
 const {world}=f.catalog,park=world.park,lake=world.lakeLife?world['lake-life-g']:null,lakeLayout=lake?read(path.posix.join(path.posix.dirname(lake.source),'layout.json')):null;
 const k=world.localAcceptanceK?await verifyArchitectureKChain(read('assets/world-v1/world.json'),{verifyCompressed:verifyArchitectureCompressedBytes}):null;
 if(k){
  // The K art replay preserves its historical catalog. Current servers also
  // register the unchanged authored ride solids and decks for free movement.
  const rides=Object.values(read('assets/world-v1/rides/layout.json').rides??{}),expected={...k.expectedEnvironment,
   colliders:[...k.expectedEnvironment.colliders,...JSON.parse(JSON.stringify(rides.flatMap(r=>r.staticColliders??[]).map(({nativeBounds,...wire})=>wire)))],
   walkSurfaces:[...k.expectedEnvironment.walkSurfaces,...JSON.parse(JSON.stringify(rides.flatMap(r=>r.walkSurfaces??[]).map(({nativeVertices,...wire})=>wire)))]};
  for(const layer of PHYSICS_LAYERS)assert.ok(isDeepStrictEqual(f.environment[layer]??[],expected[layer]),'K art plus authored rides exact actual API physics layer '+layer);
 }
 const sky=world.skyWorld,skyLayout=sky?read('assets/production/world-v1/sky-world-H-08/layout.json'):null,activeComponent=id=>id==='landmark-sky'&&sky?'sky-landmark-H-08':id;
 const lakeIds=['lake-dock','lake-theatre','lake-fishing','lake-fireworks','lake-waterstage','lake-cafe-room'];
 if(lakeLayout)assert.deepEqual(lakeLayout.destinations.map(d=>d.id),lakeIds);
 const extraComponents=assertArchitectureRoomComponents(world,[...COMPONENTS.map(activeComponent),...(lake?['lake-life-g']:[])]);
 const migration=world.localAcceptanceI?read(world.localAcceptanceI.patch):null,legacyLayouts=new Map(),iLegacyLayouts=new Map(),legacyProof=[];
 if(migration){
  assert.ok(extraComponents.includes(migration.newAsset.id),'Integrated migration asset must be an owned architecture component');assert.equal(migration.roomReplacement.id,world.localAcceptanceI.roomId);
  assert.deepEqual(migration.legacyAssetReplacements.map(r=>r.assetId).sort(),['common-interiors-g','interiors-g-common']);
  const conservation=read(world.localAcceptanceI.legacyConservation);assert.deepEqual(conservation.records.map(r=>r.assetId).sort(),['common-interiors-g','interiors-g-common']);
  for(const old of migration.originalSources)assert.equal(sha(old.source),old.sha256,'Original H1 editable source '+old.role);
  for(const replacement of migration.legacyAssetReplacements){
   assert.ok(world[replacement.assetId],'Integrated legacy subset '+replacement.assetId);const active=read(path.posix.join(path.posix.dirname(replacement.layout.source),'layout.json')),record=conservation.records.find(r=>r.assetId===replacement.assetId);
   assert.equal(active.runtime,replacement.runtime);assert.equal(active.runtimeSha256,replacement.runtimeSha256);assert.equal(active.source,replacement.layout.source);assert.equal(active.sourceSha256,replacement.layout.sourceSha256);assert.equal(record.finalRuntime,active.runtime);assert.equal(record.finalRuntimeSha256,active.runtimeSha256);
   iLegacyLayouts.set(replacement.assetId,active);legacyLayouts.set(replacement.assetId,active);legacyProof.push(verifyArchitectureLegacySubset(record,{sourceBytes:fs.readFileSync(path.join(ROOT,record.oldRuntime)),currentBytes:fs.readFileSync(path.join(ROOT,record.finalRuntime))}));
  }
 }
 const five=world.localAcceptanceJ?verifyArchitectureFiveShopChain(world,iLegacyLayouts,k?.baseWorld):null;
 if(five){assert.deepEqual(extraComponents,['shop-books-h2',...five.patch.newAssets.map(a=>a.id),...(k?[...k.newLayouts.keys()]:[])],'Exactly the inherited six and declared K walk-in components');for(const[id,layout]of five.layouts)legacyLayouts.set(id,k&&id==='interiors-g-common'?{...layout,...Object.fromEntries(PHYSICS_LAYERS.filter(l=>k.full[id][l]!==undefined).map(l=>[l,k.full[id][l]]))}:layout);}
 const destinations=['arrival','wardrobe','landmark:lake',...REGIONS.map(r=>'landmark:'+r),...(world.namedNPCs?.characters??[]).map(d=>'npc:'+d.id),...(world.life?['activity:duet']:[]),...(lake?lakeIds.map(id=>'lake:'+id):[]),...(world.quidditch?['quidditch:mirror-lake']:[])];
 assert.deepEqual(park.destinations.map(d=>d.id).sort(),[...destinations].sort());assert.equal(new Set(park.destinations.map(d=>d.id)).size,destinations.length);
 assert.deepEqual(park.landmarks.map(d=>d.id).sort(),[...REGIONS.map(r=>'landmark:'+r),...(lake?['lake-life']:[])].sort());
 near(point(park.arrivalSpawn),{x:0,y:4.015,z:68},.003);assert.equal(park.wardrobe.customizationReady,true);near(point(park.wardrobe.position),point(WARDROBE_TAILOR));near(point(park.entranceGuide.position),{x:7,y:4,z:40});near(WORLD_SPAWN,{x:0,y:4,z:-80});
 const patches=world.indoorGamesG?read('assets/production/world-v1/interiors-g/patches.json'):[],patchIds=['common','ancient','anime','landmark-academy','landmark-ancient','landmark-anime'],sourcePlan=world.indoorGamesG?read('assets/production/world-v1/interiors-g/plan.json').sources:[];
 if(world.indoorGamesG){assert.equal(sha('assets/production/world-v1/interiors-g/patches.json'),read('assets/production/world-v1/interiors-g/frozen.json').patchesSha256);assert.deepEqual(patches.map(p=>p.oldAssetId).sort(),[...patchIds].sort());assert.deepEqual(world.indoorGamesG.patches.map(p=>p.oldAssetId).sort(),[...patchIds].sort());}
 const patchById=new Map(patches.map(p=>[p.oldAssetId,p])),architectureAssets=world.assets.filter(a=>a.kind==='park-architecture');assert.deepEqual(architectureAssets.map(a=>a.id).sort(),[...COMPONENTS].sort());const evidence=[];
 const physicsLayers=PHYSICS_LAYERS,physicsProof=[],physicsIndices=new Map(physicsLayers.map(layer=>{const index=new Map();for(const c of f.environment[layer]??[]){const entries=index.get(c.id)??[];entries.push(c);index.set(c.id,entries);}return[layer,index];}));
 function assertPhysics(active,original,label){
  for(const layer of physicsLayers){
   const current=physicsIndices.get(layer),expected=active[layer]??[],expectedById=new Map(),wire=c=>{const {nativeBounds,nativeVertices,...projected}=c;return projected;};
   for(const c of expected){const entries=expectedById.get(c.id)??[];entries.push(wire(c));expectedById.set(c.id,entries);}
   for(const c of expected){const matches=(current.get(c.id)??[]).filter(x=>isDeepStrictEqual(x,wire(c)));assert.equal(matches.length,1,label+' '+layer+' current authored geometry must occur exactly once: '+c.id);}
   const removed=(original?.[layer]??[]).filter(c=>!(expectedById.get(c.id)??[]).some(x=>isDeepStrictEqual(x,wire(c))));for(const c of removed)assert.equal((current.get(c.id)??[]).some(x=>isDeepStrictEqual(x,wire(c))),false,label+' obsolete sealed wall/surface remains: '+c.id);
   if(expected.length||removed.length)physicsProof.push({id:label,layer,current:expected.length,removedOld:removed.length});
  }
 }
 async function assertAsset(id,active,expectedUrl){
  const asset=world.assets.find(a=>a.id===id),appearance=world[id]??world.regions.find(r=>r.id===id);assert.ok(asset,id+' manifest asset');assert.ok(appearance,id+' catalog appearance');
  const special=k?.proof.delivery.find(a=>a.id===id),delivery=special?{delivery:special.compressed?'lossless-meshopt':'exact-raw-public-copy',...special}:await assertArchitectureRuntime(asset,active,expectedUrl);assert.equal(appearance.source,active.source);assert.equal(appearance.sourceSha256,active.sourceSha256);assert.ok([active.runtimeSha256,asset.sha256].includes(appearance.runtimeSha256),'Catalog runtime must match raw source or selected lossless derivative');assert.equal(sha(relative(appearance.runtime)),appearance.runtimeSha256,'Catalog runtime path and SHA must match');assert.equal(appearance.colliders,undefined,'Catalog must not duplicate per-component physics');return{...asset,delivery};
 }
 for(const id of COMPONENTS){
  const original=read(`assets/world-v1/${id}/layout.json`),replacement=patchById.get(id),active=replacement??original;assert.equal(original.id,id);assert.equal(sha(original.source),original.sourceSha256);assert.equal(sha(original.runtime.replace(/^\//,'')),original.runtimeSha256);assert.ok(original.sharedNodes.length);for(const root of [...original.sharedNodes,...original.nightNodes,...original.dayNodes])assert.equal(typeof root,'string');
  // H08 replaces only the old sky visual. Its terminal rooms/stairs/railings
  // still use every exact old authored collider and support, exactly once.
  if(id==='landmark-sky'&&sky){assertPhysics(original,null,'landmark-sky-retained-H08');continue;}
  const asset=await assertAsset(id,active,`/assets/world-v1/${replacement?.newAssetId??id}.glb`);assertPhysics(active,replacement?original:null,id);
  evidence.push({id,bytes:asset.bytes,runtimeSha256:asset.sha256,sourceSha256:active.sourceSha256,originalSource:original.source,originalSourceSha256:original.sourceSha256,replacement:replacement?.newAssetId??null,colliders:active.colliders.length,delivery:asset.delivery});
 }
 if(sky){
  assert.equal(sha(skyLayout.source),skyLayout.sourceSha256);assert.equal(sky.sourceSha256,k?k.full.skyWorld.sourceSha256:skyLayout.sourceSha256);assert.equal(sky.replaceLegacySkyEllipse,true);
  assert.deepEqual(sky.bootstrapAssets,['sky-district-lod-H-08']);assert.deepEqual(sky.nearAssets,['sky-island-H-08','sky-landmark-H-08']);
  assert.ok((sky.disabledAssetIds??sky.disableOldAssetIds).includes('landmark-sky'));assert.ok(!world.distantLandmarks.some(x=>x.regionId==='sky'));
  const hidden=sky.hiddenLegacyNodes??sky.hideOldVisualNodes;assert.ok(hidden.some(x=>x.assetId==='terrain-structures'&&x.nodes.includes('sky-walkable-floor')&&x.nodes.includes('sky-island-closed-cliff-rim')));
  for(const runtime of skyLayout.assets){
   const active=k&&runtime.id==='sky-island-H-08'?k.skySelected:{source:skyLayout.source,sourceSha256:skyLayout.sourceSha256,runtime:runtime.runtime,runtimeSha256:runtime.runtimeSha256},asset=await assertAsset(runtime.id,active,'/'+relative(active.runtime));
   const originalGLB=glb(fs.readFileSync(path.join(ROOT,relative(active.runtime)))).g,phase=world[runtime.id].nightNodes??[];assert.deepEqual(phase,runtime.id==='sky-island-H-08'?[]:['WILD_SKY_NIGHT_ROOT']);for(const name of phase)assert.ok(originalGLB.nodes.some(n=>n.name===name),'Actual night root '+name);
   evidence.push({id:runtime.id,sourceSha256:active.sourceSha256,runtimeSha256:asset.sha256,originalSource:skyLayout.source,originalSourceSha256:skyLayout.sourceSha256,replacesVisualOnly:runtime.id==='sky-landmark-H-08'?'landmark-sky':null,retainedLegacyLandmarkPhysics:true,delivery:asset.delivery});
  }
 }
 for(const replacement of patches){
  assert.equal(replacement.replacePhysics,true);assert.equal(sha(replacement.oldSource),replacement.oldSourceSha256);assert.equal(sha(replacement.source),replacement.sourceSha256);assert.equal(sha(replacement.runtime),replacement.runtimeSha256);
  const derivative=read(`assets/production/world-v1/interiors-g/shell-derivatives/${replacement.oldAssetId}/layout.json`);assert.equal(derivative.sourceSha256,replacement.sourceSha256);assert.equal(derivative.runtimeSha256,replacement.runtimeSha256);assert.deepEqual(derivative.colliders,replacement.colliders);assert.deepEqual(derivative.walkSurfaces??[],replacement.walkSurfaces??[]);
  if(!COMPONENTS.includes(replacement.oldAssetId)){
   const reference=sourcePlan.find(s=>s.assetId===replacement.oldAssetId);assert.ok(reference,'Original source audit reference '+replacement.oldAssetId);const original=read(reference.layout);assert.equal(original.id,replacement.oldAssetId);assert.equal(replacement.oldSource,reference.source);
   const active=replacement.oldAssetId==='common'&&migration?legacyLayouts.get('common-interiors-g'):replacement;
   if(active!==replacement){
    assert.equal(active.oldSource,replacement.oldSource);assert.equal(active.oldSourceSha256,replacement.oldSourceSha256);physicsProof.push({id:'common-H1-exact-bookshop-subset',layers:assertArchitectureMigrationPhysics(iLegacyLayouts.get('common-interiors-g'),replacement,migration,'common-interiors-g')});
   }
   const asset=await assertAsset(replacement.oldAssetId,active,active===replacement?`/assets/world-v1/${replacement.newAssetId}.glb`:'/'+relative(active.runtime));assertPhysics(active,original,replacement.oldAssetId);
   if(active!==replacement){const alias=world.assets.filter(a=>a.id===active.id);assert.equal(alias.length,1);for(const key of['url','sha256','bytes'])assert.equal(alias[0][key],asset[key],'Common asset alias must share exact verified bytes');(five?.proof.find(p=>p.role==='common')??legacyProof.find(p=>p.assetId===active.id)).delivery=asset.delivery;}
  }
 }
 if(migration){
  const frozen=read('assets/production/world-v1/interiors-g/frozen.json');assert.equal(sha(frozen.layout),frozen.layoutSha256,'Original H1 interior physics layout SHA');const original=read(frozen.layout),active=legacyLayouts.get('interiors-g-common');
  physicsProof.push({id:'interiors-g-common-H1-exact-bookshop-subset',layers:assertArchitectureMigrationPhysics(iLegacyLayouts.get('interiors-g-common'),original,migration,'interiors-g-common')});const asset=await assertAsset('interiors-g-common',active,'/'+relative(active.runtime)),proof=five?.proof.find(p=>p.role==='furnishings')??legacyProof.find(p=>p.assetId==='interiors-g-common');proof.delivery=asset.delivery;
  const key=c=>JSON.stringify(c,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v),unique={},obsolete={};proof.inheritedEnvironmentMultiplicity=[];
  for(const layer of physicsLayers){
   const records=active[layer]??[],groups=new Map();for(const c of records){const k=key(c),group=groups.get(k)??[];group.push(c);groups.set(k,group);}unique[layer]=records.filter(c=>groups.get(key(c)).length===1);obsolete[layer]=(original[layer]??[]).filter(c=>!groups.has(key(c))&&!(k?.transferred.get(layer)??[]).some(r=>isDeepStrictEqual(r,c)));
   for(const group of groups.values())if(group.length>1){
    const c=group[0],{nativeBounds,nativeVertices,...wire}=c,oldCount=(original[layer]??[]).filter(o=>isDeepStrictEqual(o,c)).length;assert.equal(group.length,oldCount,'Inherited duplicate must retain exact H1 multiplicity');const phaseCounts={};
    for(const phase of['day','night']){const count=(getWorldEnvironment(f.environment,phase)[layer]??[]).filter(o=>isDeepStrictEqual(o,wire)).length;assert.equal(count,oldCount,'Inherited duplicate actual '+phase+' environment multiplicity');phaseCounts[phase]=count;}
    proof.inheritedEnvironmentMultiplicity.push({id:c.id,layer,baselineSource:frozen.source,baselineLayout:frozen.layout,subsetSource:active.source,fullRecord:c,identicalSourceRecords:oldCount,actualPhaseOccurrences:phaseCounts,scope:'Pre-existing exact H1 record duplication retained; not introduced or repaired by the bookshop migration.'});
   }
  }
  assertPhysics(unique,null,'interiors-g-common-retained-unique');assertPhysics({},obsolete,'obsolete-books-furnishings-physics');
  assert.equal(migration.removeColliderIds.length,6882,'Exact obsolete BOOKS collider count');assert.equal(new Set(migration.removeColliderIds).size,6882,'Exact obsolete BOOKS collider set');assert.equal(migration.removeWalkSurfaceRecords.length,54,'Exact obsolete BOOKS full surface records');const oldColliders=[...patchById.get('common').colliders,...original.colliders],removed=new Set(migration.removeColliderIds);assert.equal(oldColliders.filter(c=>removed.has(c.id)).length,removed.size,'Every obsolete BOOKS collider is accounted for in H1 physics');
  const surfaces=migration.removeWalkSurfaceRecords.map(r=>r.surface);assertPhysics({},Object.fromEntries(['walkSurfaces','dayWalkSurfaces','nightWalkSurfaces'].map(layer=>[layer,surfaces])),'obsolete-books-full-surface-records');
 }
 if(five){
  const active=five.layouts.get('seasonal'),original=read('assets/production/world-v1/seasonal/layout.json'),asset=world.assets.filter(a=>a.id==='seasonal');assert.equal(asset.length,1);const delivery=await assertArchitectureRuntime(asset[0],active,'/'+active.runtime);assert.equal(world.seasonal.source,active.source);assert.equal(world.seasonal.runtimeSha256,active.runtimeSha256);assertPhysics(active,original,'seasonal-J-exact-whole-object-migration');five.proof.find(p=>p.role==='seasonal').delivery=delivery;
  physicsProof.push(...five.recordProof);
 }
 for(const id of extraComponents){
  const active=k?.newLayouts.get(id)??five?.newLayouts.get(id)??read(path.posix.join(path.posix.dirname(world[id].source),'layout.json'));assert.equal(active.id,id);
  if(migration&&id===migration.newAsset.id)for(const layer of physicsLayers)assert.deepEqual(active[layer]??[],migration.newAsset[layer]??[],'Current bookshop revision must retain migrated physics '+layer);
  if(migration&&id===migration.newAsset.id)for(const version of['books-04','books-05','books-06']){const prior=read('assets/production/world-v1/shops-h2/'+version+'/layout.json');assert.equal(sha(prior.source),prior.sourceSha256,'Retained I bookshop Blender revision '+version);assert.equal(sha(prior.runtime),prior.runtimeSha256,'Retained I bookshop raw revision '+version);for(const layer of physicsLayers)assert.deepEqual(prior[layer]??[],migration.newAsset[layer]??[],'I bookshop revision exact migrated physics '+version+' '+layer);}
  assert.equal(world[id].runtimeIntegrated,true,'Walk-in source must actually be integrated '+id);
  const ownedRooms=world.indoorGamesG.rooms.filter(r=>r.available&&r.interiorAssetId===id);assert.equal(ownedRooms.length,1,'Exactly one available room owns '+id);assert.equal(ownedRooms[0].id,active.room.id);assert.equal(active.room.interiorAssetId,id);
  const asset=await assertAsset(id,active,'/'+relative(active.runtime));assertPhysics(active,null,id);
  for(const field of['lightMarkers','sharedNodes','dayNodes','nightNodes','animations'])assert.deepEqual(world[id][field],active[field],'Selected walk-in runtime semantics '+id+' '+field);
  if(k?.newLayouts.has(id)){for(const layer of PHYSICS_LAYERS)for(const c of active[layer]??[]){const{nativeBounds,nativeVertices,...wire}=c;assert.equal((physicsIndices.get(layer).get(c.id)??[]).filter(r=>isDeepStrictEqual(r,wire)).length,1,'K transferred/new room record must occur exactly once: '+c.id);}}else physicsProof.push(...assertArchitectureInteriorPhasePhysics(active,f.environment,id));
  // One gallery label can describe several distinct polygons. Each full
  // geometry above must occur once, and no extra record may reuse its id.
  for(const layer of physicsLayers){const counts=new Map();for(const c of active[layer]??[])counts.set(c.id,(counts.get(c.id)??0)+1);for(const[recordId,count]of counts)assert.equal(physicsIndices.get(layer).get(recordId)?.length,k?.newLayouts.has(id)?k.expectedEnvironment[layer].filter(r=>r.id===recordId).length:count,'Interior physics id has unexpected records: '+recordId);}
  evidence.push({id,bytes:asset.bytes,sourceSha256:active.sourceSha256,runtimeSha256:asset.sha256,colliders:active.colliders.length,walkSurfaces:active.walkSurfaces.length,delivery:asset.delivery,rooms:world.indoorGamesG.rooms.filter(r=>r.available&&r.interiorAssetId===id).map(r=>r.id)});
 }
 if(lake){assert.equal(lakeLayout.id,'lake-life-g');assert.equal(world.assets.find(a=>a.id==='lake-life-g').kind,'authored-lake-life');await assertAsset('lake-life-g',lakeLayout,'/assets/world-v1/lake-life-g.glb');assertPhysics(lakeLayout,null,'lake-life-g');}
 for(const landmark of park.landmarks){if(landmark.id==='lake-life'){assert.equal(landmark.assetId,'lake-life-g');assert.equal(landmark.regionId,'common');assert.ok(landmark.position?.length===3&&landmark.position.every(Number.isFinite));continue;}assert.ok(REGIONS.includes(landmark.regionId));assert.equal(landmark.id,'landmark:'+landmark.regionId);assert.equal(landmark.assetId,activeComponent('landmark-'+landmark.regionId));assert.ok(landmark.photo?.every(Number.isFinite));assert.ok(Number.isFinite(landmark.yaw));}
 return {components:evidence,replacementShells:patches.map(p=>{const active=legacyLayouts.get(p.newAssetId)??p;return{oldAssetId:p.oldAssetId,newAssetId:p.newAssetId,sourceSha256:active.sourceSha256,oldSourceSha256:p.oldSourceSha256,runtimeSha256:active.runtimeSha256};}),legacySubsetConservation:legacyProof,fiveShopMigration:five?{legacyConservation:five.proof,recordProof:five.recordProof,oldLightsRemoved:five.oldLights,authoredBaselines:five.baselines,collisionCorrection:five.collisionCorrection}:null,kMigration:k?.proof??null,lake:lake?{sourceSha256:lakeLayout.sourceSha256,runtimeSha256:lakeLayout.runtimeSha256,colliders:lakeLayout.colliders.length,walkSurfaces:lakeLayout.walkSurfaces.length}:null,physicsProof,destinations:park.destinations.map(d=>d.id),newVisibleNPCs:9,customizationReady:false};
}

export async function checkOutsideArrivalAndGateWalk(f){
 const c=await f.connect('Outside arrival',{position:{x:999,y:999,z:999},yaw:2.9,role:'host'}),rows=[];
 try{
  const authored=point(f.catalog.world.park.arrivalSpawn);near(c.player.position,authored,.035);assert.equal(c.player.yaw,0);assert.equal(c.player.quest.active,null);
  const entrance=read('assets/world-v1/arrival-landmarks/layout.json'),gate=entrance.landmarks.find(l=>l.id==='gate');assert.ok(c.player.position.z>-gate.nativeBounds.NMin+10,'Start must be outside the actual gate, not merely outside the old spawn');
  for(const phase of['day','night']){
   await c.flush({type:'host',action:phase});setFixturePosition(c,authored,f.time);let steps=0,minY=Infinity,maxY=-Infinity;
   while(c.player.position.z>-79.95&&steps<200){
    const distance=c.player.position.z+80,forward=Math.min(1,distance/(WORLD_LIMITS.walkSpeed*.25));await c.flush({type:'input',seq:steps+1+rows.length*1000,forward,strafe:0,lift:0,yaw:0,pitch:0,sprint:false});f.advance(.25);steps++;
    assert.equal(c.player.blocked,null,'Real WSS gate route blocked: '+c.player.blocked);assert.equal(c.player.mode,'walk');assert.ok(c.player.position.z<=authored.z);assertLanding(c.player.position,getWorldEnvironment(f.environment,phase));minY=Math.min(minY,c.player.position.y);maxY=Math.max(maxY,c.player.position.y);
   }
   assert.ok(c.player.position.z<=-79.95,'Walk must cross new gate, old portal and reach interior recall');await c.flush({type:'input',seq:999+rows.length*1000,forward:0,strafe:0,lift:0,yaw:0,pitch:0,sprint:false});rows.push({phase,authorityTicks:steps,secondsPerTick:.25,position:c.player.position,minY,maxY});
  }
  return {newJoin:authored,forgedJoinCoordinatesIgnored:true,walks:rows,clock:'Injected monotonic epoch clock; actual WebSocket inputs, <=50ms authority substeps. Not a real-time browser/FPS measurement.'};
 }finally{await c.close();}
}

export async function checkAuthoredDoorPaths(f){
 const layout=read('assets/world-v1/arrival-landmarks/layout.json'),paths=layout.authoredPaths.filter(p=>['grand-gate-main-passage','wardrobe-public-door'].includes(p.id)),rows=[];assert.equal(paths.length,2);
 for(const phase of['day','night'])for(const route of paths){
  const environment=getWorldEnvironment(f.environment,phase);let p=createWorldPlayer('door-fixture','Door clearance',0,native(route.nativePoints[0])),time=0,seq=0;
  for(const raw of route.nativePoints.slice(1)){
   const target=native(raw);let reached=false;
   for(let step=0;step<1000;step++){
    const dx=target.x-p.position.x,dz=target.z-p.position.z,d=Math.hypot(dx,dz);if(d<.09){reached=true;break;}time+=.05;p=advanceWorldPlayer(p,{seq:seq++,forward:Math.min(1,d/(WORLD_LIMITS.walkSpeed*.05)),strafe:0,lift:0,yaw:Math.atan2(-dx,-dz),pitch:0,sprint:false},.05,time,environment);assert.equal(p.blocked,null,route.id+' '+p.blocked);assert.equal(p.mode,'walk');
   }
   assert.ok(reached,route.id+' actual doorway was not traversed');assert.ok(Math.abs(p.position.y-target.y)<.08);
  }
  rows.push({id:route.id,phase,steps:seq,end:p.position});
 }
 return rows;
}

export async function checkTenDestinations(f){
 const c=await f.connect('Ten destination visitor'),rows=[];
 try{
  for(const phase of['day','night'])for(const giant of[false,true])for(const destination of f.catalog.world.park.destinations){
   try{
   await c.flush({type:'host',action:phase});c.player.giantUntil=giant?f.time+60:0;c.player.action=null;const before={...c.player.position},after=c.messages.length;
   c.send({type:'travel',destination:destination.id,position:{x:999,y:999,z:999},target:{x:999,y:999,z:999},yaw:999,targetYaw:999,role:'host'});
   const message=await c.wait(m=>m.type==='action'&&m.action.kind==='zone-transit'&&m.action.zoneId===destination.id,after),a=message.action,env=getWorldEnvironment(f.environment,phase);assert.ok(a.recoverAt-a.startAt>=5);assert.ok(worldDistance(a.target,point(destination.position))<=2.1);assert.equal(a.targetYaw,destination.yaw);assertLanding(a.target,env,{giant});
   f.advance(2);near(c.player.position,before,.02);f.advance(a.endAt-f.time+.02);if(destination.id.startsWith('npc:')){const npc=[...f.app.rooms.values()].find(room=>room.players.has(c.player.id)).namedNPCs[destination.id.slice(4)];assert.ok(npc);if(!giant&&!['parade','depart','return'].includes(npc.phase))assert.ok(worldDistance(c.player.position,npc.position)<1.9,JSON.stringify({destination:destination.id,phase,giant,actual:c.player.position,npc:npc.position,npcPhase:npc.phase,distance:worldDistance(c.player.position,npc.position)}));}else{near(c.player.position,a.target,.02);assert.equal(c.player.yaw,destination.yaw);}assert.equal(c.player.mode,'walk');assert.equal(c.player.action,null);assertLanding(c.player.position,env,{giant});
   rows.push({destination:destination.id,phase,giant,position:c.player.position,yaw:c.player.yaw});
   }catch(error){error.message+='\nDestination context: '+JSON.stringify({id:destination.id,phase,giant,position:destination.position,authoredYaw:destination.yaw??null,actual:c.player.position,actualYaw:c.player.yaw,action:c.player.action});throw error;}
  }
  return {cases:rows,fixtures:'The private authority fixture selects normal or active giant state to test both landing dimensions, including a giant carried into daytime. Client messages never grant giant state or coordinates.'};
 }finally{await c.close();}
}

export async function checkForgedDestinations(f){
 const c=await f.connect('Invalid destination visitor');try{
  const before=structuredClone(c.player),rejected=[];
  for(const destination of['__proto__','landmark:__proto__','arrival:arbitrary','ride:__proto__',{id:'arrival',position:[999,999,999]}]){
   const after=c.messages.length;c.send({type:'travel',destination,position:{x:999,y:999,z:999},yaw:999,role:'host'});await c.wait(m=>m.type==='notice'&&m.message==='目的地不存在。',after);near(c.player.position,before.position,.001);assert.equal(c.player.yaw,before.yaw);assert.equal(c.player.action,null);rejected.push(destination);
  }
  return {rejected,positionUnchanged:true};
 }finally{await c.close();}
}

export async function checkNineNPCsAndOriginalTasks(f){
 const added=f.catalog.npcs.filter(n=>['park-guide','wardrobe-host','landmark-host'].includes(n.role));assert.equal(added.length,9);assert.equal(added.filter(n=>n.role==='landmark-host').length,7);assert.ok(added.every(n=>n.visibleNPC));const c=await f.connect('Guide task visitor'),rows=[];
 try{
  const env=getWorldEnvironment(f.environment,'day');
  for(const region of REGIONS){
   const npc=added.find(n=>n.id==='landmark-host:'+region),oldHost=f.catalog.npcs.find(n=>n.id===region+'-host'),oldCore=f.catalog.npcs.find(n=>n.id===region+'-core'),layout=f.catalog.world.regions.find(r=>r.id===region),marker=layout.markers.find(m=>m.id==='core-play-entrance');assert.ok(npc&&oldHost&&oldCore&&marker);near({x:oldCore.position.x,y:0,z:oldCore.position.z},{x:marker.game[0],y:0,z:marker.game[2]},.001);
   setFixturePosition(c,point(f.catalog.world.park.arrivalSpawn),f.time);c.player.quest={active:null,completed:[],fish:0};let after=c.messages.length;c.send({type:'interact',npcId:npc.id,choice:'start',position:npc.position,role:'landmark-host'});await c.wait(m=>m.type==='notice'&&m.message==='请走到交互点附近。',after);assert.equal(c.player.quest.active,null);
   setFixturePosition(c,nearbyNPC(npc,env),f.time);after=c.messages.length;c.send({type:'interact',npcId:npc.id});const dialogue=await c.wait(m=>m.type==='dialogue'&&m.npcId===npc.id,after);for(const choice of['start','status','finish'])assert.ok(dialogue.choices.some(x=>x.id===choice));
   after=c.messages.length;c.send({type:'interact',npcId:npc.id,choice:'start'});await c.wait(m=>m.type==='notice'&&m.message===WORLD_REGION_TASKS[region].brief,after);assert.equal(c.player.quest.active.regionId,region);assert.equal(c.player.quest.active.stage,0);assert.equal(c.player.quest.active.total,region==='sky'?6:WORLD_REGION_TASKS[region].sequence.length);
   after=c.messages.length;c.send({type:'interact',npcId:npc.id,choice:'finish',quest:{stage:99,total:1}});await c.wait(m=>m.type==='notice'&&m.message.includes('请先完成本区目标'),after);assert.deepEqual(c.player.quest.completed,[]);assert.equal(c.player.quest.active.stage,0);rows.push({region,newGuide:npc.id,originalHost:oldHost.id,originalCore:oldCore.id,originalCorePosition:oldCore.position,stage:0,forgedCompletionRejected:true});
  }
  const wardrobe=added.find(n=>n.role==='wardrobe-host');
  assert.equal(isInsideWardrobe(wardrobe.position),true);
  setFixturePosition(c,wardrobe.position,f.time);
  let after=c.messages.length;c.send({type:'interact',npcId:wardrobe.id});
  const clothing=await c.wait(m=>m.type==='wardrobe-open',after);
  assert.equal(clothing.appearance.character,'visitor');
  const entrance=added.find(n=>n.role==='park-guide');setFixturePosition(c,nearbyNPC(entrance,env),f.time);after=c.messages.length;c.send({type:'interact',npcId:entrance.id,choice:'return'});const returning=await c.wait(m=>m.type==='action'&&m.action.kind==='zone-transit'&&m.action.zoneId==='entry',after);f.advance(returning.action.endAt-f.time+.02);near({x:c.player.position.x,y:0,z:c.player.position.z},{x:WORLD_SPAWN.x,y:0,z:WORLD_SPAWN.z},.01);assert.equal(c.player.mode,'walk');
  return {visibleNewNPCs:9,landmarkGuides:rows,wardrobeOpensInside:true,originalInteriorRecallPreserved:true};
 }finally{await c.close();}
}

export async function checkActualCoreAndLandmarkTurnIn(f){
 const c=await f.connect('Real delivery turn-in'),env=getWorldEnvironment(f.environment,'day'),host=f.catalog.npcs.find(n=>n.id==='landmark-host:ancient');
 try{
  setFixturePosition(c,nearbyNPC(host,env),f.time);await c.flush({type:'interact',npcId:host.id,choice:'start'});assert.equal(c.player.quest.active.stage,0);const contacts=[];
  for(const symbol of WORLD_REGION_TASKS.ancient.sequence){
   const core=f.catalog.npcs.find(n=>n.regionId==='ancient'&&n.markerId===symbol);setFixturePosition(c,nearbyNPC(core,env),f.time);f.advance(.7);const after=c.messages.length;c.send({type:'interact',npcId:core.id,choice:'deliver'});const event=await c.wait(m=>m.type==='action'&&m.action.kind==='contact',after);f.advance(event.action.effectAt-f.time+.01);contacts.push({symbol,stage:c.player.quest.active.stage,effectAt:event.action.effectAt});assert.equal(c.player.quest.active.stage,contacts.length);f.advance(event.action.endAt-f.time+.2);
  }
  setFixturePosition(c,nearbyNPC(host,env),f.time);const after=c.messages.length;c.send({type:'interact',npcId:host.id,choice:'finish'});await c.wait(m=>m.type==='notice'&&/区域印记已记录|区印记已收入游园护照/.test(m.message),after);assert.equal(c.player.quest.active,null);assert.deepEqual(c.player.quest.completed,['ancient']);
  return {region:'ancient',contacts,returnedAtNewLandmarkGuide:true,method:'Retained delivery contact actions and effect phases. Forest now has a separate real creature escort adventure and dedicated WSS coverage. No direct stage/total/completed mutation; authority positions and monotonic time are explicit test fixtures, not browser play.'};
 }finally{await c.close();}
}

export async function checkConditionalArchitectureHTTP(f){
 const rows=[];
 const arrival=f.catalog.world.assets.find(a=>a.id==='arrival-landmarks');assert.ok(arrival);
 for(const url of['/src/world-v1/client.js',arrival.url]){
  for(const encoding of['identity','gzip']){
   const head=await request(f.app.port,url,{method:'HEAD',headers:{'Accept-Encoding':encoding}});assert.equal(head.status,200);assert.match(head.headers.etag,/^W\//);assert.equal(head.headers['cache-control'],'no-cache');assert.equal(head.headers.vary,'Accept-Encoding');assert.ok(Number(head.headers['content-length'])>0);
   const conditional=await request(f.app.port,url,{headers:{'Accept-Encoding':encoding,'If-None-Match':head.headers.etag}});assert.equal(conditional.status,304);assert.equal(conditional.body.length,0);assert.equal(conditional.headers['content-encoding'],undefined);assert.equal(conditional.headers['content-length'],undefined);assert.equal(conditional.headers.etag,head.headers.etag);assert.equal(conditional.headers.vary,'Accept-Encoding');
   rows.push({url,requestedEncoding:encoding,actualEncoding:head.headers['content-encoding']??'identity',etag:head.headers.etag,headLength:Number(head.headers['content-length']),conditionalStatus:304,downloadedModelBytes:0});
  }
 }
 const componentIds=f.catalog.world.park.components,sources=[...new Set(componentIds.map(id=>f.catalog.world[id].source))];
 for(const source of sources)assert.equal((await request(f.app.port,'/'+source,{method:'HEAD'})).status,404,'Production Blender source must remain private');
 return {requests:rows,productionSources404:sources.length};
}

export const PARK_ARCHITECTURE_CHECKS=[
 ['Exact authored components, owned interiors and public metadata',checkArchitectureCatalog],
 ['New real join outside gate and actual WSS inward walks',checkOutsideArrivalAndGateWalk],
 ['Authored gate and wardrobe real doorway paths',checkAuthoredDoorPaths],
 ['Ten destinations, both phases and normal/giant landing bodies',checkTenDestinations],
 ['Invalid destinations and forged coordinates/yaw rejected',checkForgedDestinations],
 ['Nine new NPCs, real distance gates and original task targets',checkNineNPCsAndOriginalTasks],
 ['Actual original mechanism completion returned to new landmark guide',checkActualCoreAndLandmarkTurnIn],
 ['Conditional ETag 304 avoids architecture downloads and keeps sources private',checkConditionalArchitectureHTTP],
];

export async function verifyParkArchitecture(){
 const report={createdAt:new Date().toISOString(),scope:'Working-tree D on a new ephemeral local server and real WebSockets; no live process/browser touched.',clockFixture:'Injected monotonic epoch seconds; timer advances explicit. No FPS, external-device or 20-client performance claim.',checks:[]};let f;
 try{f=await createParkArchitectureFixture();for(const[name,check]of PARK_ARCHITECTURE_CHECKS){try{report.checks.push({name,pass:true,evidence:await check(f)});}catch(error){report.checks.push({name,pass:false,error:String(error.stack??error)});}}}
 catch(error){report.checks.push({name:'Complete D runtime prerequisites',pass:false,error:String(error.stack??error)});}
 finally{if(f)await f.app.close();}
 report.passed=report.checks.filter(c=>c.pass).length;report.failed=report.checks.filter(c=>!c.pass).length;report.status=report.failed?'failed':'passed';return report;
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const report=await verifyParkArchitecture(),index=process.argv.indexOf('--output');if(index>=0){assert.ok(process.argv[index+1]);fs.writeFileSync(path.resolve(process.argv[index+1]),JSON.stringify(report,null,2)+'\n');}
 console.log(JSON.stringify(report,null,2));if(report.failed)process.exitCode=1;
}
