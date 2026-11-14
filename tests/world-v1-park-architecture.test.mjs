import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {createParkArchitectureFixture,PARK_ARCHITECTURE_CHECKS,verifyArchitectureCompressedBytes,assertArchitectureRoomComponents,assertArchitectureMigrationPhysics,verifyArchitectureLegacySubset} from '../tools/verify-world-v1-park-architecture.mjs';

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
 const valid={park:{components:['base','books']},assets:[{id:'books'}],indoorGamesG:{rooms:[{id:'room-books',available:true,interiorAssetId:'books'}]},books:{rooms:[{id:'room-books'}]}};
 assert.deepEqual(assertArchitectureRoomComponents(valid,['base']),['books']);
 for(const condition of['unknown','unavailable','wrong-room','duplicate','missing-asset','missing-base']){
  const world=structuredClone(valid);if(condition==='unknown')world.park.components.push('unknown');if(condition==='unavailable')world.indoorGamesG.rooms[0].available=false;if(condition==='wrong-room')world.books.rooms[0].id='another';if(condition==='duplicate')world.park.components.push('books');if(condition==='missing-asset')world.assets=[];if(condition==='missing-base')world.park.components.shift();assert.throws(()=>assertArchitectureRoomComponents(world,['base']),undefined,condition);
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
