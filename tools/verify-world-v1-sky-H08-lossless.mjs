import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';

const root=path.resolve(import.meta.dirname,'..');
const report=JSON.parse(await fs.readFile(path.join(root,'output/world-v1-sky-stream-h-01-compression.json'),'utf8'));
await MeshoptDecoder.ready;
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const parse=b=>{const n=b.readUInt32LE(12);return {g:JSON.parse(b.subarray(20,20+n)),bin:b.subarray(28+n)};};
const results=[];
for(const asset of report.assets){
 const source=await fs.readFile(path.join(root,asset.source));
 const currentBytes=await fs.readFile(path.join(root,asset.url.slice(1)));
 assert.equal(hash(source),asset.sourceSha256);assert.equal(hash(currentBytes),asset.sha256);
 assert.deepEqual(gunzipSync(await fs.readFile(path.join(root,asset.url.slice(1))+'.gz')),currentBytes);
 const old=parse(source),current=parse(currentBytes),{g,bin}=current;let decoded=0;
 for(const check of asset.compressedViews){
  const e=g.bufferViews[check.view].extensions.EXT_meshopt_compression;
  const target=new Uint8Array(e.count*e.byteStride),encoded=bin.subarray(e.byteOffset,e.byteOffset+e.byteLength);
  MeshoptDecoder.decodeGltfBuffer(target,e.count,e.byteStride,encoded,e.mode,e.filter);
  assert.equal(target.length,check.bytes);assert.equal(hash(target),check.sha256,asset.id+' decoded buffer view '+check.view);decoded++;
 }
 for(const info of asset.externalImages){
  const file=path.resolve(path.dirname(path.join(root,asset.url.slice(1))),g.images[info.index].uri);
  assert.ok(file.startsWith(path.join(root,'assets/world-v1/shared-h-01')+path.sep));
  const bytes=await fs.readFile(file);assert.equal(bytes.length,info.bytes);assert.equal(hash(bytes),info.sourceEncodedSha256);
 }
 for(const key of ['nodes','meshes','accessors','materials','samplers','textures','scenes','scene','animations','skins','asset'])assert.deepEqual(g[key],old.g[key],asset.id+' semantic '+key);
 results.push({id:asset.id,decodedViews:decoded,images:asset.externalImages.length,geometryTransformsAnimationsMaterialsImagesUnchanged:true,sourceBytes:source.length,compressedGLBBytes:currentBytes.length,gzipBytes:asset.gzipBytes});
}
const result={passed:true,scope:'Actual pinned MeshoptDecoder verifies decoded buffer bytes; original encoded image SHA and glTF semantics preserved. No quantization, resampling, rendered visual or browser-load claim.',results,uniqueImages:report.externalTextures.length};
await fs.writeFile(path.join(root,'output/sky-H-01/H08-lossless-runtime-verification.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result));
