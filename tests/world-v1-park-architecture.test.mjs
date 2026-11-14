import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {createParkArchitectureFixture,PARK_ARCHITECTURE_CHECKS,verifyArchitectureCompressedBytes,assertArchitectureRoomComponents,assertArchitectureMigrationPhysics,verifyArchitectureLegacySubset,assertArchitectureRecordMigration,verifyArchitectureFiveShopLegacy,assertArchitectureInteriorPhasePhysics,verifyArchitectureCollisionCorrection} from '../tools/verify-world-v1-park-architecture.mjs';

let fixture;
before(async()=>{fixture=await createParkArchitectureFixture();});
after(async()=>{if(fixture)await fixture.app.close();});
for(const[name,check]of PARK_ARCHITECTURE_CHECKS)test('D park architecture: '+name,{timeout:90_000},async t=>{
 const evidence=await check(fixture);
 t.diagnostic(JSON.stringify(evidence));
});

const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const compression=JSON.parse(fs.readFileSync(new URL('../output/world-v1-sky-stream-h-01-compression.json',import.meta.url)));
const record=compression.assets.find(a=>a.id==='sky-island-H-08');
const root=path.resolve(import.meta.dirname,'..');
const actual=()=>({sourceBytes:fs.readFileSync(path.join(root,record.source)),currentBytes:fs.readFileSync(path.join(root,record.url.slice(1)))});
test('H architecture lossless proof verifies every decoded/raw buffer and original encoded images',async()=>{
 const evidence=await verifyArchitectureCompressedBytes(record,actual());
 assert.equal(evidence.decodedViews,record.compressedViews.length);assert.ok(evidence.fullBufferViews>=evidence.decodedViews);assert.equal(evidence.encodedImages,record.externalImages.length);
});
test('H architecture rejects compressed payload corruption even if the outer runtime hash is replaced',async()=>{
 const bytes=actual(),n=bytes.currentBytes.readUInt32LE(12),g=JSON.parse(bytes.currentBytes.subarray(20,20+n));
 const e=g.bufferViews[record.compressedViews[0].view].extensions.EXT_meshopt_compression;
 bytes.currentBytes[28+n+e.byteOffset+Math.min(9,e.byteLength-1)]^=0x40;
 await assert.rejects(verifyArchitectureCompressedBytes({...record,sha256:hash(bytes.currentBytes)},bytes));
});
test('H architecture rejects changed node semantics with intact geometry and a matching outer hash',async()=>{
 const bytes=actual(),n=bytes.currentBytes.readUInt32LE(12),g=JSON.parse(bytes.currentBytes.subarray(20,20+n)),bin=bytes.currentBytes.subarray(28+n);
 g.nodes[0].name+='-corrupt';let json=Buffer.from(JSON.stringify(g));json=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,0x20)]);
 const header=Buffer.alloc(20);header.writeUInt32LE(0x46546c67);header.writeUInt32LE(2,4);header.writeUInt32LE(28+json.length+bin.length,8);header.writeUInt32LE(json.length,12);header.writeUInt32LE(0x4e4f534a,16);
 const bh=Buffer.alloc(8);bh.writeUInt32LE(bin.length);bh.writeUInt32LE(0x004e4942,4);bytes.currentBytes=Buffer.concat([header,json,bh,bin]);
 await assert.rejects(verifyArchitectureCompressedBytes({...record,sha256:hash(bytes.currentBytes),bytes:bytes.currentBytes.length},bytes),/semantic nodes/);
});
test('H architecture rejects shared image changes without modifying any actual file',async()=>{
 const bytes=actual();await assert.rejects(verifyArchitectureCompressedBytes(record,{...bytes,readImage:file=>{const b=fs.readFileSync(file);b[b.length-1]^=1;return b;}}),/encoded image bytes/);
});

test('I architecture accepts only unique extra components owned by an actually available authored room',()=>{
 const valid={park:{components:['base','books']},assets:[{id:'books'}],indoorGamesG:{rooms:[{id:'room-books',available:true,interiorAssetId:'books'}]},books:{source:'source.blend',runtime:'room.glb',runtimeIntegrated:true,rooms:[{id:'room-books'}]}};
 assert.deepEqual(assertArchitectureRoomComponents(valid,['base']),['books']);
 for(const condition of['unknown','unavailable','wrong-room','duplicate','missing-asset','missing-base','unintegrated','missing-source']){
  const world=structuredClone(valid);if(condition==='unknown')world.park.components.push('unknown');if(condition==='unavailable')world.indoorGamesG.rooms[0].available=false;if(condition==='wrong-room')world.books.rooms[0].id='another';if(condition==='duplicate')world.park.components.push('books');if(condition==='missing-asset')world.assets=[];if(condition==='missing-base')world.park.components.shift();if(condition==='unintegrated')world.books.runtimeIntegrated=false;if(condition==='missing-source')delete world.books.source;assert.throws(()=>assertArchitectureRoomComponents(world,['base']),undefined,condition);
 }
});

test('I exact physical migration keeps other stairs sharing the same id and rejects geometry changes',()=>{
 const oldBooks={id:'shared-stair',gameVertices:[[1,4,1],[2,4,1],[2,4,2]]},otherStairs={id:'shared-stair',gameVertices:[[20,4,1],[21,4,1],[21,4,2]]},collider={id:'keep-wall',gameBounds:{minX:0,maxX:1,minY:4,maxY:6,minZ:0,maxZ:1}},original={colliders:[collider],walkSurfaces:[oldBooks,otherStairs]},patch={removeColliderIds:[],removeWalkSurfaceRecords:[{sourceAsset:'common-interiors-g',surface:oldBooks}]},active={colliders:[collider],walkSurfaces:[otherStairs]};
 assertArchitectureMigrationPhysics(active,original,patch,'common-interiors-g');assert.throws(()=>assertArchitectureMigrationPhysics({...active,walkSurfaces:[]},original,patch,'common-interiors-g'),/Exact migrated physics subset/);
 const changed=structuredClone(active);changed.colliders[0].gameBounds.maxX+=.01;assert.throws(()=>assertArchitectureMigrationPhysics(changed,original,patch,'common-interiors-g'),/Exact migrated physics subset/);
});

const conservation=JSON.parse(fs.readFileSync(new URL('../assets/production/world-v1/shops-h2/books-02/legacy-conservation.json',import.meta.url)));
const legacyBytes=r=>({sourceBytes:fs.readFileSync(path.join(root,r.oldRuntime)),currentBytes:fs.readFileSync(path.join(root,r.finalRuntime))});
const alterGLB=(bytes,change)=>{const n=bytes.readUInt32LE(12),g=JSON.parse(bytes.subarray(20,20+n)),bin=Buffer.from(bytes.subarray(28+n));change(g,bin);let json=Buffer.from(JSON.stringify(g));json=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,0x20)]);const head=Buffer.alloc(20),bh=Buffer.alloc(8);head.writeUInt32LE(0x46546c67);head.writeUInt32LE(2,4);head.writeUInt32LE(28+json.length+bin.length,8);head.writeUInt32LE(json.length,12);head.writeUInt32LE(0x4e4f534a,16);bh.writeUInt32LE(bin.length);bh.writeUInt32LE(0x004e4942,4);return Buffer.concat([head,json,bh,bin]);};

test('I conservation recomputes actual original buffer, surviving semantics and BOOKS-only removals',()=>{
 for(const r of conservation.records){const proof=verifyArchitectureLegacySubset(r,legacyBytes(r));assert.equal(proof.actualBytesAndSemanticsVerified,true);if(r.assetId==='common-interiors-g')assert.equal(proof.removedTriangles,110328);else assert.equal(proof.removedNodes,51);}
});

test('I conservation rejects altered surviving geometry despite replaced outer hash and true saved flags',()=>{
 const r=conservation.records.find(r=>r.assetId==='common-interiors-g'),bytes=legacyBytes(r);bytes.currentBytes=alterGLB(bytes.currentBytes,(_g,bin)=>{bin[0]^=1});assert.throws(()=>verifyArchitectureLegacySubset({...r,finalRuntimeSha256:hash(bytes.currentBytes),allOriginalVertexAttributesByteIdentical:true},bytes),/Legacy original buffer prefix bytes/);
});

test('I conservation rejects changed surviving source transforms in both legacy subsets even with matching outer hashes',()=>{
 for(const r of conservation.records){const bytes=legacyBytes(r);bytes.currentBytes=alterGLB(bytes.currentBytes,g=>{g.nodes[0].translation=[.01,0,0]});assert.throws(()=>verifyArchitectureLegacySubset({...r,finalRuntimeSha256:hash(bytes.currentBytes),allRemainingTransformsAndExtrasExact:true},bytes),/Legacy node transform/);}
});

test('J exact record migration preserves other geometry and inherited multiplicity sharing deleted surface and light IDs',()=>{
 const removed={id:'shared-stair',gameVertices:[[1,4,1],[2,4,1],[2,4,2]]},kept={id:'shared-stair',gameVertices:[[21,4,1],[22,4,1],[22,4,2]]},oldLight={id:'shop-light',position:{x:1,y:6,z:3},native:[1,-3,6],power:140},otherLight={...oldLight,position:{x:20,y:6,z:3},native:[20,-3,6]},original={walkSurfaces:[removed,kept,kept],lightMarkers:[oldLight,otherLight]},active={walkSurfaces:[kept,kept],lightMarkers:[otherLight]},patch={removeRecords:[{path:['furnishings'],field:'walkSurfaces',record:removed},{path:['furnishings'],field:'lightMarkers',record:oldLight}],relocateRecords:[]};
 const proof=assertArchitectureRecordMigration(active,original,patch,['furnishings'],new Map());assert.equal(proof.find(r=>r.path.at(-1)==='walkSurfaces').retainedRecordsSharingRemovedIds,2);
 for(const bad of[{...active,walkSurfaces:[kept]},{...active,walkSurfaces:[]},{...active,lightMarkers:[oldLight,otherLight]}])assert.throws(()=>assertArchitectureRecordMigration(bad,original,patch,['furnishings'],new Map()),/Exact J migrated full-record array/);
});

test('J whole-object relocation checks native bounds, game bounds and marker coordinates without losing unchanged fields',()=>{
 const before={id:'cart',nativeBounds:{minX:1,maxX:2,minN:3,maxN:4,minH:4,maxH:5},gameBounds:{minX:1,maxX:2,minZ:-4,maxZ:-3,minY:4,maxY:5},position:{x:1.5,y:4,z:-3.5},native:[1.5,3.5,4],materialOwner:'retained'},after={...structuredClone(before),nativeBounds:{minX:3,maxX:4,minN:6,maxN:7,minH:4,maxH:5},gameBounds:{minX:3,maxX:4,minZ:-7,maxZ:-6,minY:4,maxY:5},position:{x:3.5,y:4,z:-6.5},native:[3.5,6.5,4]},patch={removeRecords:[],relocateRecords:[{path:['seasonal'],field:'colliders',group:'cart',before,after}]},groups=new Map([['cart',{x:2,z:-3}]]);
 assertArchitectureRecordMigration({colliders:[after]},{colliders:[before]},patch,['seasonal'],groups);
 for(const key of['nativeBounds','gameBounds','native','materialOwner']){const bad=structuredClone(patch);bad.relocateRecords[0].after[key]=key==='materialOwner'?'different':before[key];assert.throws(()=>assertArchitectureRecordMigration({colliders:[after]},{colliders:[before]},bad,['seasonal'],groups),/Complete J world\/native translation/);}
});

test('J interior physics must occur once in each actual phase, including same-id distinct support polygons',()=>{
 const a={id:'gallery',gameVertices:[[1,4,1],[2,4,1],[2,4,2]]},b={id:'gallery',gameVertices:[[4,4,1],[5,4,1],[5,4,2]]},active={walkSurfaces:[a,b]},environment={walkSurfaces:[a,b],colliders:[],dayWalkSurfaces:[],nightWalkSurfaces:[]};
 assertArchitectureInteriorPhasePhysics(active,environment,'new-room');
 for(const layer of['dayWalkSurfaces','nightWalkSurfaces'])assert.throws(()=>assertArchitectureInteriorPhasePhysics(active,{...environment,[layer]:[a]},'new-room'),/exact interior record must occur once/);
 assert.throws(()=>assertArchitectureInteriorPhasePhysics(active,{...environment,walkSurfaces:[a,b,{...a,gameVertices:[[9,4,1],[10,4,1],[10,4,2]]}]},'new-room'),/interior id geometry\/multiplicity/);
});

const jPatch=JSON.parse(fs.readFileSync(new URL('../assets/production/world-v1/shops-h2/five-05/migration-patch.json',import.meta.url)));
const jConservation=JSON.parse(fs.readFileSync(path.join(root,jPatch.legacyConservationReport)));
function jBytes(role){const record=jConservation.records.find(r=>r.role===role);return{record,options:{sourceBytes:fs.readFileSync(path.join(root,record.input)),currentBytes:fs.readFileSync(path.join(root,record.runtime)),sourceOperations:jPatch.sourceOperations.find(r=>r.role===role),roomIds:jPatch.roomReplacements.map(r=>r.id),seasonalLayout:JSON.parse(fs.readFileSync(new URL('../assets/production/world-v1/seasonal/layout.json',import.meta.url)))}};}

test('J conservation rejects original byte corruption despite matching outer hashes and saved passed flags',()=>{
 const {record,options}=jBytes('common');options.currentBytes=alterGLB(options.currentBytes,(_g,bin)=>{bin[0]^=1;});assert.throws(()=>verifyArchitectureFiveShopLegacy({...record,runtimeSha256:hash(options.currentBytes),passed:true,originalBinaryPrefixByteExact:true},options),/Original BIN prefix/);
});

test('J conservation rejects a moved wrapper with the wrong world-space translation even when its outer hash matches',()=>{
 const {record,options}=jBytes('common');options.currentBytes=alterGLB(options.currentBytes,g=>{g.nodes.find(n=>n.name?.startsWith('H2_TRANSLATION_')).matrix[14]+=.01;});assert.throws(()=>verifyArchitectureFiveShopLegacy({...record,runtimeSha256:hash(options.currentBytes)},options),/Exact declared world translation/);
});

test('J conservation rejects a planned botanical instance left at its original position despite otherwise valid translated geometry',()=>{
 const {record,options}=jBytes('common'),original=JSON.parse(options.sourceBytes.subarray(20,20+options.sourceBytes.readUInt32LE(12)));
 options.currentBytes=alterGLB(options.currentBytes,g=>{const i=original.nodes.findIndex((n,i)=>n.extensions?.EXT_mesh_gpu_instancing&&g.nodes[i].extensions.EXT_mesh_gpu_instancing.attributes.TRANSLATION!==n.extensions.EXT_mesh_gpu_instancing.attributes.TRANSLATION);assert.ok(i>=0);g.nodes[i].extensions.EXT_mesh_gpu_instancing.attributes.TRANSLATION=original.nodes[i].extensions.EXT_mesh_gpu_instancing.attributes.TRANSLATION;});
 assert.throws(()=>verifyArchitectureFiveShopLegacy({...record,runtimeSha256:hash(options.currentBytes)},options),/Every planned source instance must actually move once/);
});

test('J conservation rejects changed surviving triangle selection even when triangle counts and outer hashes match',()=>{
 const {record,options}=jBytes('common'),oldCount=JSON.parse(options.sourceBytes.subarray(20,20+options.sourceBytes.readUInt32LE(12))).accessors.length;
 options.currentBytes=alterGLB(options.currentBytes,(g,bin)=>{const primitive=g.meshes.find(m=>m.name?.includes('_H2_RETAINED_'))?.primitives.find(p=>p.indices>=oldCount);assert.ok(primitive);const accessor=g.accessors[primitive.indices],view=g.bufferViews[accessor.bufferView],at=(view.byteOffset??0)+(accessor.byteOffset??0);assert.equal(accessor.componentType,5125);bin.writeUInt32LE(bin.readUInt32LE(at)+1,at);});
 assert.throws(()=>verifyArchitectureFiveShopLegacy({...record,runtimeSha256:hash(options.currentBytes)},options),/Output partitions are original triangles without duplicates|Actual removed vs Blender reference/);
});

test('J conservation rejects a changed seasonal procedural-animation pivot with intact original geometry',()=>{
 const {record,options}=jBytes('seasonal');options.currentBytes=alterGLB(options.currentBytes,g=>{const n=g.nodes.find(n=>n.name==='FEST_GHOST_0');assert.ok(n);n.translation[1]+=.01;});assert.throws(()=>verifyArchitectureFiveShopLegacy({...record,runtimeSha256:hash(options.currentBytes),animationDataExact:true},options));
});

function j06Fixture(){
 const folder='assets/production/world-v1/shops-h2/collision-06/',patchPath=folder+'migration-patch.json',patch=JSON.parse(fs.readFileSync(path.join(root,patchPath))),base=structuredClone(jPatch),bytes=new Map();
 const world={build:patch.baseBuild,localAcceptanceJ:{collisionCorrection:{patch:patchPath,patchSha256:hash(fs.readFileSync(path.join(root,patchPath))),verification:folder+'verification-report-walk-body-v2.json',verificationSha256:hash(fs.readFileSync(path.join(root,folder+'verification-report-walk-body-v2.json'))),sourceModelsUnchanged:true}},'shop-books-h2':JSON.parse(fs.readFileSync(path.join(root,'assets/production/world-v1/shops-h2/books-06/layout.json')))};
 for(const asset of base.newAssets){world[asset.id]=structuredClone(asset);world[asset.id].colliders=asset.colliders.flatMap((c,i)=>structuredClone(patch.operations.find(o=>o.path[0]===asset.id&&o.beforeIndex===i)?.after??[c]));}
 const readFile=file=>bytes.get(file)??fs.readFileSync(path.join(root,file)),savePatch=()=>{const b=Buffer.from(JSON.stringify(patch));bytes.set(patchPath,b);world.localAcceptanceJ.collisionCorrection.patchSha256=hash(b);};
 const saveEvidence=(kind,value)=>{const b=Buffer.from(JSON.stringify(value));bytes.set(patch[kind],b);patch[kind+'Sha256']=hash(b);if(kind==='sourceEvidence')for(const o of patch.operations)o.sourceEvidence.sha256=hash(b);savePatch();};
 return{world,base,patch,bytes,readFile,savePatch,saveEvidence,run(){return verifyArchitectureCollisionCorrection(world,base,{readFile});}};
}

test('J06 independently replays actual source hierarchy, raw GLB triangles and all 72 walk-body pane hits',()=>{
 const f=j06Fixture(),{proof,layouts}=f.run();assert.equal(proof.operations,8);assert.equal(proof.actualPanes,12);assert.equal(proof.sourceMeshes,23);assert.equal(proof.sourceVertices,80);assert.equal(proof.sourceTriangles,34);assert.equal(proof.maxSourceGlbError,0);assert.deepEqual(proof.bodyReplay,{mode:'walk',radius:.35,bodyHeight:1.8,actualPaneHits:72,omittedTransformHits:0,doubleTransformHits:0,deletedProxyHits:0});
 assert.deepEqual([...layouts.values()].map(a=>a.colliders.length),[134,244,172,168,132]);
 const legacy=structuredClone(f.world);delete legacy.localAcceptanceJ.collisionCorrection;for(const a of f.base.newAssets)legacy[a.id].colliders=structuredClone(a.colliders);const old=verifyArchitectureCollisionCorrection(legacy,f.base);assert.equal(old.proof,null);for(const a of f.base.newAssets)assert.deepEqual(old.layouts.get(a.id),a);
});

test('J06 rejects missing operations, missing panes, changed full before records and forged after bounds',()=>{
 for(const change of[f=>f.patch.operations.pop(),f=>f.patch.operations[1].after.pop(),f=>{f.patch.operations[0].beforeIndex++;},f=>{f.patch.operations[0].before.gameBounds.minX+=.01;},f=>{f.patch.operations[0].after[0].nativeBounds.minX+=.000001;},f=>{f.patch.operations[0].after[0].id+='-other';}]){const f=j06Fixture();change(f);f.savePatch();assert.throws(()=>f.run(),/J06|Assertion/);}
});

test('J06 rejects unrelated collider, support, light and authored geometry changes',()=>{
 for(const change of[a=>{a.colliders[0].gameBounds.minX+=.01;},a=>{a.colliders.push(structuredClone(a.colliders[0]));},a=>{a.walkSurfaces.pop();},a=>{a.lightMarkers[0].power+=1;},a=>{a.triangles+=1;},a=>{a.sharedNodes.push('forged-node');},a=>{a.textures.push({id:'forged-texture'});}]){const f=j06Fixture();change(f.world['shop-apothecary-h2']);assert.throws(()=>f.run(),/J06 exact corrected layout and all non-target records/);}
});

test('J06 rejects recomputed source-parent changes and incomplete or duplicate actual GLB vertex mappings',()=>{
 let f=j06Fixture(),source=JSON.parse(f.readFile(f.patch.sourceEvidence));source.corrections[0].panels[0].sourceMeshes[0].parentsAndTransforms[0].matrixLocalRows[0][3]+=.1;f.saveEvidence('sourceEvidence',source);assert.throws(()=>f.run(),/independently composed Blender parent matrix/);
 for(const edit of[r=>r.allSourceVerticesMatchedToActualGLB.pop(),r=>{r.allSourceVerticesMatchedToActualGLB[1]=structuredClone(r.allSourceVerticesMatchedToActualGLB[0]);},r=>{r.allSourceVerticesMatchedToActualGLB[0].vertexIndex+=1;},r=>{r.allSourceVerticesMatchedToActualGLB[0].accessor+=1;}]){f=j06Fixture();const g=JSON.parse(f.readFile(f.patch.glbEvidence));edit(g.records[0]);f.saveEvidence('glbEvidence',g);assert.throws(()=>f.run(),/J06|Assertion/);}
});

test('J06 rejects omitted or degenerate source faces even with complete vertex matches and replaced evidence hashes',()=>{
 for(const edit of[mesh=>{mesh.triangles.pop();},mesh=>{mesh.triangles[1]=[0,0,0];},mesh=>{mesh.triangles[1]=[0,1,2];}]){const f=j06Fixture(),source=JSON.parse(f.readFile(f.patch.sourceEvidence)),exported=JSON.parse(f.readFile(f.patch.glbEvidence));edit(source.corrections[0].panels[0].sourceMeshes[0]);exported.records[0].sourceMeshes=structuredClone(source.corrections[0].panels[0].sourceMeshes);f.saveEvidence('sourceEvidence',source);f.saveEvidence('glbEvidence',exported);assert.throws(()=>f.run(),/complete authored pane triangle count|source triangle distinct indices|actual raw GLB must contain every source glass triangle/);}
});

test('J06 rejects deleted actual GLB glass faces even if the outer raw and evidence hashes are replaced',()=>{
 const f=j06Fixture(),evidence=JSON.parse(f.readFile(f.patch.glbEvidence)),r=evidence.records[0],match=r.allSourceVerticesMatchedToActualGLB[0],raw=f.readFile(r.rawRuntime);
 const changed=alterGLB(raw,(g,bin)=>{const primitive=g.meshes[g.nodes[match.nodeIndex].mesh].primitives[match.primitive],a=g.accessors[primitive.indices],view=g.bufferViews[a.bufferView],at=(view.byteOffset??0)+(a.byteOffset??0);assert.ok([5123,5125].includes(a.componentType));if(a.componentType===5123)bin.writeUInt16LE(3,at);else bin.writeUInt32LE(3,at);});
 f.bytes.set(r.rawRuntime,changed);for(const a of f.base.newAssets)if(a.runtime===r.rawRuntime){a.runtimeSha256=hash(changed);f.world[a.id].runtimeSha256=hash(changed);}for(const record of evidence.records)if(record.rawRuntime===r.rawRuntime)record.rawRuntimeSha256=hash(changed);f.saveEvidence('glbEvidence',evidence);assert.throws(()=>f.run(),/actual raw GLB must contain every source glass triangle/);
});

test('J06 rejects repeated body probes and a saved fly-mode ground false positive',()=>{
 for(const change of[v=>{v.windowBodyProbeMode='fly';},v=>{v.windowProbes[1]=structuredClone(v.windowProbes[0]);},v=>{v.windowProbes[0].from=structuredClone(v.windowProbes[0].to);}]){const f=j06Fixture(),ref=f.world.localAcceptanceJ.collisionCorrection,v=JSON.parse(f.readFile(ref.verification));change(v);const bytes=Buffer.from(JSON.stringify(v));f.bytes.set(ref.verification,bytes);ref.verificationSha256=hash(bytes);assert.throws(()=>f.run(),/J06|Assertion|walk/);}
});

test('J06 accepts only explicit K inheritance while replaying unchanged historical J source evidence',()=>{
 const f=j06Fixture();f.world.build='20261115K';f.world.localAcceptanceK={inheritedJ:{build:'20261115J',worldSha256:'823bd08a378ad67ea72639fff7e810602b3134e4594a8b3bd896c7bca88b05b5',codeCommit:'05ff816a432fe50d3c09f1e5107f95fa773934eb'}};assert.equal(f.run().proof.actualPanes,12);
 for(const key of['build','worldSha256','codeCommit']){const bad=j06Fixture();bad.world.build=f.world.build;bad.world.localAcceptanceK=structuredClone(f.world.localAcceptanceK);bad.world.localAcceptanceK.inheritedJ[key]='wrong';assert.throws(()=>bad.run(),/exact inherited J checkpoint/);}
 const source=JSON.parse(f.readFile(f.patch.sourceEvidence));source.worldBuild='20261115K';f.saveEvidence('sourceEvidence',source);assert.throws(()=>f.run(),/20261115J/,'Historical J source evidence cannot be relabelled K');
});
