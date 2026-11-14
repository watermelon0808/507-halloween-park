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

export async function checkArchitectureCatalog(f){
 const {world}=f.catalog,park=world.park,lake=world.lakeLife?world['lake-life-g']:null,lakeLayout=lake?read(path.posix.join(path.posix.dirname(lake.source),'layout.json')):null;
 const sky=world.skyWorld,skyLayout=sky?read('assets/production/world-v1/sky-world-H-08/layout.json'):null,activeComponent=id=>id==='landmark-sky'&&sky?'sky-landmark-H-08':id;
 const lakeIds=['lake-dock','lake-theatre','lake-fishing','lake-fireworks','lake-waterstage','lake-cafe-room'];
 if(lakeLayout)assert.deepEqual(lakeLayout.destinations.map(d=>d.id),lakeIds);
 const extraComponents=assertArchitectureRoomComponents(world,[...COMPONENTS.map(activeComponent),...(lake?['lake-life-g']:[])]);
 const migration=world.localAcceptanceI?read(world.localAcceptanceI.patch):null,legacyLayouts=new Map(),legacyProof=[];
 if(migration){
  assert.ok(extraComponents.includes(migration.newAsset.id),'Integrated migration asset must be an owned architecture component');assert.equal(migration.roomReplacement.id,world.localAcceptanceI.roomId);
  assert.deepEqual(migration.legacyAssetReplacements.map(r=>r.assetId).sort(),['common-interiors-g','interiors-g-common']);
  const conservation=read(world.localAcceptanceI.legacyConservation);assert.deepEqual(conservation.records.map(r=>r.assetId).sort(),['common-interiors-g','interiors-g-common']);
  for(const old of migration.originalSources)assert.equal(sha(old.source),old.sha256,'Original H1 editable source '+old.role);
  for(const replacement of migration.legacyAssetReplacements){
   const appearance=world[replacement.assetId];assert.ok(appearance,'Integrated legacy subset '+replacement.assetId);const active=read(path.posix.join(path.posix.dirname(appearance.source),'layout.json')),record=conservation.records.find(r=>r.assetId===replacement.assetId);
   assert.equal(active.runtime,replacement.runtime);assert.equal(active.runtimeSha256,replacement.runtimeSha256);assert.equal(active.source,replacement.layout.source);assert.equal(active.sourceSha256,replacement.layout.sourceSha256);assert.equal(record.finalRuntime,active.runtime);assert.equal(record.finalRuntimeSha256,active.runtimeSha256);
   legacyLayouts.set(replacement.assetId,active);legacyProof.push(verifyArchitectureLegacySubset(record,{sourceBytes:fs.readFileSync(path.join(ROOT,record.oldRuntime)),currentBytes:fs.readFileSync(path.join(ROOT,record.finalRuntime))}));
  }
 }
 const destinations=['arrival','wardrobe','landmark:lake',...REGIONS.map(r=>'landmark:'+r),...(world.namedNPCs?.characters??[]).map(d=>'npc:'+d.id),...(world.life?['activity:duet']:[]),...(lake?lakeIds.map(id=>'lake:'+id):[]),...(world.quidditch?['quidditch:mirror-lake']:[])];
 assert.deepEqual(park.destinations.map(d=>d.id).sort(),[...destinations].sort());assert.equal(new Set(park.destinations.map(d=>d.id)).size,destinations.length);
 assert.deepEqual(park.landmarks.map(d=>d.id).sort(),[...REGIONS.map(r=>'landmark:'+r),...(lake?['lake-life']:[])].sort());
 near(point(park.arrivalSpawn),{x:0,y:4.015,z:68},.003);assert.equal(park.wardrobe.customizationReady,false);near(point(park.entranceGuide.position),{x:7,y:4,z:40});near(WORLD_SPAWN,{x:0,y:4,z:-80});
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
  const delivery=await assertArchitectureRuntime(asset,active,expectedUrl);assert.equal(appearance.source,active.source);assert.equal(appearance.sourceSha256,active.sourceSha256);assert.ok([active.runtimeSha256,asset.sha256].includes(appearance.runtimeSha256),'Catalog runtime must match raw source or selected lossless derivative');assert.equal(sha(relative(appearance.runtime)),appearance.runtimeSha256,'Catalog runtime path and SHA must match');assert.equal(appearance.colliders,undefined,'Catalog must not duplicate per-component physics');return{...asset,delivery};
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
  assert.equal(sha(skyLayout.source),skyLayout.sourceSha256);assert.equal(sky.sourceSha256,skyLayout.sourceSha256);assert.equal(sky.replaceLegacySkyEllipse,true);
  assert.deepEqual(sky.bootstrapAssets,['sky-district-lod-H-08']);assert.deepEqual(sky.nearAssets,['sky-island-H-08','sky-landmark-H-08']);
  assert.ok((sky.disabledAssetIds??sky.disableOldAssetIds).includes('landmark-sky'));assert.ok(!world.distantLandmarks.some(x=>x.regionId==='sky'));
  const hidden=sky.hiddenLegacyNodes??sky.hideOldVisualNodes;assert.ok(hidden.some(x=>x.assetId==='terrain-structures'&&x.nodes.includes('sky-walkable-floor')&&x.nodes.includes('sky-island-closed-cliff-rim')));
  for(const runtime of skyLayout.assets){
   const active={source:skyLayout.source,sourceSha256:skyLayout.sourceSha256,runtime:runtime.runtime,runtimeSha256:runtime.runtimeSha256},asset=await assertAsset(runtime.id,active,'/'+relative(runtime.runtime));
   const originalGLB=glb(fs.readFileSync(path.join(ROOT,runtime.runtime))).g,phase=world[runtime.id].nightNodes??[];assert.deepEqual(phase,runtime.id==='sky-island-H-08'?[]:['WILD_SKY_NIGHT_ROOT']);for(const name of phase)assert.ok(originalGLB.nodes.some(n=>n.name===name),'Actual night root '+name);
   evidence.push({id:runtime.id,sourceSha256:skyLayout.sourceSha256,runtimeSha256:asset.sha256,originalSource:skyLayout.source,replacesVisualOnly:runtime.id==='sky-landmark-H-08'?'landmark-sky':null,oldAuthoredSkyPhysicsRetained:true,delivery:asset.delivery});
  }
 }
 for(const replacement of patches){
  assert.equal(replacement.replacePhysics,true);assert.equal(sha(replacement.oldSource),replacement.oldSourceSha256);assert.equal(sha(replacement.source),replacement.sourceSha256);assert.equal(sha(replacement.runtime),replacement.runtimeSha256);
  const derivative=read(`assets/production/world-v1/interiors-g/shell-derivatives/${replacement.oldAssetId}/layout.json`);assert.equal(derivative.sourceSha256,replacement.sourceSha256);assert.equal(derivative.runtimeSha256,replacement.runtimeSha256);assert.deepEqual(derivative.colliders,replacement.colliders);assert.deepEqual(derivative.walkSurfaces??[],replacement.walkSurfaces??[]);
  if(!COMPONENTS.includes(replacement.oldAssetId)){
   const reference=sourcePlan.find(s=>s.assetId===replacement.oldAssetId);assert.ok(reference,'Original source audit reference '+replacement.oldAssetId);const original=read(reference.layout);assert.equal(original.id,replacement.oldAssetId);assert.equal(replacement.oldSource,reference.source);
   const active=replacement.oldAssetId==='common'&&migration?legacyLayouts.get('common-interiors-g'):replacement;
   if(active!==replacement){
    assert.equal(active.oldSource,replacement.oldSource);assert.equal(active.oldSourceSha256,replacement.oldSourceSha256);physicsProof.push({id:'common-H1-exact-bookshop-subset',layers:assertArchitectureMigrationPhysics(active,replacement,migration,'common-interiors-g')});
   }
   const asset=await assertAsset(replacement.oldAssetId,active,active===replacement?`/assets/world-v1/${replacement.newAssetId}.glb`:'/'+relative(active.runtime));assertPhysics(active,original,replacement.oldAssetId);
   if(active!==replacement){const alias=world.assets.filter(a=>a.id===active.id);assert.equal(alias.length,1);for(const key of['url','sha256','bytes'])assert.equal(alias[0][key],asset[key],'Common asset alias must share exact verified bytes');legacyProof.find(p=>p.assetId===active.id).delivery=asset.delivery;}
  }
 }
 if(migration){
  const frozen=read('assets/production/world-v1/interiors-g/frozen.json');assert.equal(sha(frozen.layout),frozen.layoutSha256,'Original H1 interior physics layout SHA');const original=read(frozen.layout),active=legacyLayouts.get('interiors-g-common');
  physicsProof.push({id:'interiors-g-common-H1-exact-bookshop-subset',layers:assertArchitectureMigrationPhysics(active,original,migration,'interiors-g-common')});const asset=await assertAsset('interiors-g-common',active,'/'+relative(active.runtime)),proof=legacyProof.find(p=>p.assetId==='interiors-g-common');proof.delivery=asset.delivery;
  const key=c=>JSON.stringify(c,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v),unique={},obsolete={};proof.inheritedEnvironmentMultiplicity=[];
  for(const layer of physicsLayers){
   const records=active[layer]??[],groups=new Map();for(const c of records){const k=key(c),group=groups.get(k)??[];group.push(c);groups.set(k,group);}unique[layer]=records.filter(c=>groups.get(key(c)).length===1);obsolete[layer]=(original[layer]??[]).filter(c=>!groups.has(key(c)));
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
 for(const id of extraComponents){
  const active=read(path.posix.join(path.posix.dirname(world[id].source),'layout.json'));assert.equal(active.id,id);
  if(migration&&id===migration.newAsset.id)for(const layer of physicsLayers)assert.deepEqual(active[layer]??[],migration.newAsset[layer]??[],'Current bookshop revision must retain migrated physics '+layer);
  const asset=await assertAsset(id,active,'/'+relative(active.runtime));assertPhysics(active,null,id);
  // One gallery label can describe several distinct polygons. Each full
  // geometry above must occur once, and no extra record may reuse its id.
  for(const layer of physicsLayers){const counts=new Map();for(const c of active[layer]??[])counts.set(c.id,(counts.get(c.id)??0)+1);for(const[id,count]of counts)assert.equal(physicsIndices.get(layer).get(id)?.length,count,'Independent interior physics id has unexpected records: '+id);}
  evidence.push({id,bytes:asset.bytes,sourceSha256:active.sourceSha256,runtimeSha256:asset.sha256,colliders:active.colliders.length,walkSurfaces:active.walkSurfaces.length,delivery:asset.delivery,rooms:world.indoorGamesG.rooms.filter(r=>r.available&&r.interiorAssetId===id).map(r=>r.id)});
 }
 if(lake){assert.equal(lakeLayout.id,'lake-life-g');assert.equal(world.assets.find(a=>a.id==='lake-life-g').kind,'authored-lake-life');await assertAsset('lake-life-g',lakeLayout,'/assets/world-v1/lake-life-g.glb');assertPhysics(lakeLayout,null,'lake-life-g');}
 for(const landmark of park.landmarks){if(landmark.id==='lake-life'){assert.equal(landmark.assetId,'lake-life-g');assert.equal(landmark.regionId,'common');assert.ok(landmark.position?.length===3&&landmark.position.every(Number.isFinite));continue;}assert.ok(REGIONS.includes(landmark.regionId));assert.equal(landmark.id,'landmark:'+landmark.regionId);assert.equal(landmark.assetId,activeComponent('landmark-'+landmark.regionId));assert.ok(landmark.photo?.every(Number.isFinite));assert.ok(Number.isFinite(landmark.yaw));}
 return {components:evidence,replacementShells:patches.map(p=>{const active=legacyLayouts.get(p.newAssetId)??p;return{oldAssetId:p.oldAssetId,newAssetId:p.newAssetId,sourceSha256:active.sourceSha256,oldSourceSha256:p.oldSourceSha256,runtimeSha256:active.runtimeSha256};}),legacySubsetConservation:legacyProof,lake:lake?{sourceSha256:lakeLayout.sourceSha256,runtimeSha256:lakeLayout.runtimeSha256,colliders:lakeLayout.colliders.length,walkSurfaces:lakeLayout.walkSurfaces.length}:null,physicsProof,destinations:park.destinations.map(d=>d.id),newVisibleNPCs:9,customizationReady:false};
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
  const wardrobe=added.find(n=>n.role==='wardrobe-host');setFixturePosition(c,nearbyNPC(wardrobe,env),f.time);let after=c.messages.length;c.send({type:'interact',npcId:wardrobe.id,choice:'park-info'});const information=await c.wait(m=>m.type==='dialogue'&&m.npcId===wardrobe.id,after);assert.match(information.line,/尚未开放|暂不提供/);assert.equal(information.choices.some(x=>/equip|custom|character/.test(x.id)),false);
  const entrance=added.find(n=>n.role==='park-guide');setFixturePosition(c,nearbyNPC(entrance,env),f.time);after=c.messages.length;c.send({type:'interact',npcId:entrance.id,choice:'return'});const returning=await c.wait(m=>m.type==='action'&&m.action.kind==='zone-transit'&&m.action.zoneId==='entry',after);f.advance(returning.action.endAt-f.time+.02);near({x:c.player.position.x,y:0,z:c.player.position.z},{x:WORLD_SPAWN.x,y:0,z:WORLD_SPAWN.z},.01);assert.equal(c.player.mode,'walk');
  return {visibleNewNPCs:9,landmarkGuides:rows,wardrobeCustomButtonsInvented:false,originalInteriorRecallPreserved:true};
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
