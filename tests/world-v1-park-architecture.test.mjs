import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {createParkArchitectureFixture,PARK_ARCHITECTURE_CHECKS,verifyArchitectureCompressedBytes} from '../tools/verify-world-v1-park-architecture.mjs';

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
