import fs from'node:fs/promises';import path from'node:path';import crypto from'node:crypto';import{MeshoptDecoder}from'three/addons/libs/meshopt_decoder.module.js';
const root=path.resolve(import.meta.dirname,'..'),report=JSON.parse(await fs.readFile(path.join(root,process.argv[2]??'output/world-v1-stream-h-02-compression.json'),'utf8'));await MeshoptDecoder.ready;
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function parse(b){const n=b.readUInt32LE(12);return{g:JSON.parse(b.subarray(20,20+n)),bin:b.subarray(28+n)}}
const results=[];
for(const a of report.assets){const old=parse(await fs.readFile(path.join(root,a.source))),current=parse(await fs.readFile(path.join(root,a.url.slice(1))));
 const {g,bin}=current;let decoded=0;
 for(const check of a.compressedViews){const view=g.bufferViews[check.view],e=view.extensions.EXT_meshopt_compression,target=new Uint8Array(e.count*e.byteStride),encoded=bin.subarray(e.byteOffset,e.byteOffset+e.byteLength);MeshoptDecoder.decodeGltfBuffer(target,e.count,e.byteStride,encoded,e.mode,e.filter);if(target.length!==check.bytes||hash(target)!==check.sha256)throw Error(a.id+' view '+check.view+' decoded bytes changed');decoded++;}
 for(const info of a.externalImages){const image=g.images[info.index],file=path.resolve(path.dirname(path.join(root,a.url.slice(1))),image.uri);if(!file.startsWith(path.join(root,'assets','world-v1','shared-h-01')+path.sep))throw Error('Texture outside shared asset root');const bytes=await fs.readFile(file);if(bytes.length!==info.bytes||hash(bytes)!==info.sourceEncodedSha256)throw Error('Image bytes changed');}
 for(const key of['nodes','meshes','accessors','materials','samplers','textures','scenes','scene','animations','skins','asset'])if(JSON.stringify(old.g[key])!==JSON.stringify(g[key]))throw Error(a.id+' changed semantic '+key);
 results.push({id:a.id,decodedViews:decoded,images:a.externalImages.length,geometryTransformsAnimationsMaterialsImagesUnchanged:true});
}
const r={passed:true,scope:'Actual pinned Three.js MeshoptDecoder exact byte hashes plus unchanged node/mesh/accessor/material/sampler/animation/skin and external image-byte comparison. Browser decoding and visible render pending.',results,externalUniqueImages:report.externalTextures.length};await fs.writeFile(path.join(root,process.argv[3]??'output/H-lossless-runtime-verification.json'),JSON.stringify(r,null,2)+'\n');console.log(JSON.stringify({passed:true,assets:results.length,decodedViews:results.reduce((s,r)=>s+r.decodedViews,0),externalUniqueImages:r.externalUniqueImages}));
