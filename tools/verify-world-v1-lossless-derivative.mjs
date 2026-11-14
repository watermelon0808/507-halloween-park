import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';

const root=path.resolve(import.meta.dirname,'..'),reportPath=process.argv[2],output=process.argv[3];
if(!reportPath||!output)throw Error('Use: node tools/verify-world-v1-lossless-derivative.mjs COMPRESSION_REPORT OUTPUT_REPORT');
const hash=b=>createHash('sha256').update(b).digest('hex'),read=p=>fs.readFileSync(path.resolve(root,p)),reportBytes=read(reportPath),report=JSON.parse(reportBytes);
function parse(bytes){assert.equal(bytes.readUInt32LE(0),0x46546c67);assert.equal(bytes.readUInt32LE(4),2);assert.equal(bytes.readUInt32LE(8),bytes.length);let json,bin;for(let offset=12;offset<bytes.length;){const length=bytes.readUInt32LE(offset),kind=bytes.readUInt32LE(offset+4),part=bytes.subarray(offset+8,offset+8+length);assert.equal(part.length,length);if(kind===0x4e4f534a)json=JSON.parse(part);else if(kind===0x004e4942)bin=part;else assert.fail('Unexpected GLB chunk');offset+=8+length;}assert.ok(json&&bin);return {json,bin};}
const viewBytes=(g,index)=>{const v=g.json.bufferViews[index];assert.equal(v.buffer??0,0);return g.bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength);};
function viewSemantics(view){const copy=structuredClone(view);delete copy.buffer;delete copy.byteOffset;delete copy.byteLength;if(copy.extensions){delete copy.extensions.EXT_meshopt_compression;if(!Object.keys(copy.extensions).length)delete copy.extensions;}return copy;}
await MeshoptDecoder.ready;
const assets=[];
for(const asset of report.assets){
 const sourceBytes=read(asset.source),targetFile=asset.url.replace(/^\//,''),targetBytes=read(targetFile),gz=read(targetFile+'.gz');
 assert.equal(hash(sourceBytes),asset.sourceSha256,asset.id+' source SHA');assert.equal(sourceBytes.length,asset.sourceBytes);assert.equal(hash(targetBytes),asset.sha256,asset.id+' target SHA');assert.equal(targetBytes.length,asset.bytes);assert.equal(gz.length,asset.gzipBytes);assert.deepEqual(gunzipSync(gz),targetBytes,asset.id+' gzip body');
 const source=parse(sourceBytes),target=parse(targetBytes),a=source.json,b=target.json;assert.equal(b.bufferViews.length,a.bufferViews.length);assert.equal(a.buffers.length,1);assert.equal(b.buffers.length,2);
 const oldBuffer=structuredClone(a.buffers[0]),newBuffer=structuredClone(b.buffers[0]);delete oldBuffer.byteLength;delete newBuffer.byteLength;assert.deepEqual(newBuffer,oldBuffer,asset.id+' primary buffer metadata');assert.equal(b.buffers[0].byteLength,target.bin.length);assert.deepEqual(b.buffers[1],{byteLength:Math.max(0,...b.bufferViews.filter(v=>v.extensions?.EXT_meshopt_compression).map(v=>(v.byteOffset??0)+v.byteLength)),extensions:{EXT_meshopt_compression:{fallback:true}}});
 const sourceImages=a.images??[],targetImages=b.images??[],imageViews=new Set(sourceImages.filter(i=>i.bufferView!==undefined).map(i=>i.bufferView)),checks=new Map(asset.compressedViews.map(c=>[c.view,c])),rows=[];let compressed=0,raw=0;
 for(let i=0;i<a.bufferViews.length;i++){
  assert.deepEqual(viewSemantics(b.bufferViews[i]),viewSemantics(a.bufferViews[i]),asset.id+' view metadata '+i);
  if(imageViews.has(i)){rows.push({index:i,kind:'external-image-view',sourceBytes:a.bufferViews[i].byteLength});continue;}
  const expected=viewBytes(source,i),extension=b.bufferViews[i].extensions?.EXT_meshopt_compression;let actual;
  if(extension){assert.equal(b.bufferViews[i].buffer,1);assert.equal(extension.buffer,0);assert.equal(extension.filter,'NONE');actual=new Uint8Array(extension.count*extension.byteStride);const encoded=target.bin.subarray(extension.byteOffset,extension.byteOffset+extension.byteLength);assert.equal(encoded.length,extension.byteLength);MeshoptDecoder.decodeGltfBuffer(actual,extension.count,extension.byteStride,encoded,extension.mode,extension.filter);const check=checks.get(i);assert.ok(check);assert.equal(extension.mode,check.mode);assert.equal(check.bytes,actual.length);assert.equal(check.sha256,hash(actual));assert.equal(check.encodedBytes,encoded.length);compressed++;}
  else{actual=viewBytes(target,i);assert.ok(!checks.has(i));raw++;}
  assert.deepEqual(Buffer.from(actual),expected,asset.id+' source bufferView bytes '+i);assert.equal(b.bufferViews[i].byteLength,a.bufferViews[i].byteLength);rows.push({index:i,kind:extension?'meshopt-decoded':'raw-copy',bytes:actual.length,sha256:hash(actual)});
 }
 assert.equal(compressed,asset.compressedViews.length);assert.equal(sourceImages.length,targetImages.length);const imageChecks=new Map(asset.externalImages.map(c=>[c.index,c])),images=[];
 for(let i=0;i<sourceImages.length;i++){
  const old=sourceImages[i],current=targetImages[i];if(old.bufferView===undefined){assert.deepEqual(current,old);continue;}
  const check=imageChecks.get(i);assert.ok(check);assert.equal(current.bufferView,undefined);assert.ok(typeof current.uri==='string');
  const imageFile=path.resolve(root,path.dirname(targetFile),current.uri),sharedRoot=path.join(root,'assets','world-v1','shared-h-01')+path.sep;assert.ok(imageFile.startsWith(sharedRoot));const actual=fs.readFileSync(imageFile),expected=viewBytes(source,old.bufferView),semantic=structuredClone(current);delete semantic.uri;semantic.bufferView=old.bufferView;
  assert.deepEqual(semantic,old,asset.id+' image metadata '+i);assert.deepEqual(actual,expected,asset.id+' original image encoded bytes '+i);assert.equal(hash(actual),check.sourceEncodedSha256);assert.equal(actual.length,check.bytes);images.push({index:i,sourceBufferView:old.bufferView,url:'/'+path.relative(root,imageFile).replaceAll('\\','/'),bytes:actual.length,sha256:hash(actual)});
 }
 assert.equal(images.length,asset.externalImages.length);
 // Once the changed storage locations have been checked above, restore only
 // those fields and compare the entire remaining glTF JSON, not a key subset.
 const canonical=structuredClone(b);canonical.buffers=structuredClone(a.buffers);canonical.bufferViews=structuredClone(a.bufferViews);if(a.images===undefined){assert.equal(b.images,undefined,asset.id+' missing images field preserved');delete canonical.images;}else canonical.images=structuredClone(a.images);
 for(const key of ['extensionsUsed','extensionsRequired']){const retained=(b[key]||[]).filter(value=>value!=='EXT_meshopt_compression');assert.deepEqual(retained,a[key]||[]);if(a[key]===undefined)delete canonical[key];else canonical[key]=structuredClone(a[key]);}
 assert.deepEqual(canonical,a,asset.id+' all non-storage glTF semantics');assert.equal(hash(read(asset.source)),asset.sourceSha256,asset.id+' unchanged source after verification');
 assets.push({id:asset.id,source:asset.source,sourceSha256:asset.sourceSha256,url:asset.url,sha256:asset.sha256,sourceBytes:sourceBytes.length,bytes:targetBytes.length,gzipBytes:gz.length,compressedViews:compressed,rawViews:raw,imageViews:imageViews.size,totalViews:a.bufferViews.length,bufferViews:rows,images,wholeRemainingJSONUnchanged:true,gzipBodyUnchanged:true,originalSourceUnchanged:true});
}
for(const image of report.externalTextures){const bytes=read(image.url.replace(/^\//,''));assert.equal(bytes.length,image.bytes);assert.equal(hash(bytes),image.sha256);}
const result={createdAt:new Date().toISOString(),passed:true,scope:'CPU-only direct original-file comparison: every non-image bufferView decoded or copied byte-for-byte; every external image compared with its original encoded bufferView; all remaining glTF JSON semantics and gzip bodies preserved. No browser, GPU or visible-render claim.',compressionReport:reportPath,compressionReportSha256:hash(reportBytes),decoder:'Pinned project Three.js MeshoptDecoder',assets,externalUniqueImages:report.externalTextures.length};
fs.writeFileSync(path.resolve(root,output),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({output,passed:true,assets:assets.length,compressedViews:assets.reduce((n,a)=>n+a.compressedViews,0),rawViews:assets.reduce((n,a)=>n+a.rawViews,0),imageViews:assets.reduce((n,a)=>n+a.imageViews,0),imageReferences:assets.reduce((n,a)=>n+a.images.length,0),uniqueImages:result.externalUniqueImages}));
