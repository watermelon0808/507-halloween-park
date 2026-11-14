import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';

const root=path.resolve(import.meta.dirname,'..');process.chdir(root);
const sha=b=>createHash('sha256').update(b).digest('hex');
const worldBytes=fs.readFileSync('assets/world-v1/world.json'),world=JSON.parse(worldBytes);
assert.equal(world.build,'20261115K');
const ids=['sky-island-H-08','interiors-g-anime','interior-anime-house3-k','spirits','ambient-spirits-f'];
const folder='assets/world-v1/k-raw-01';fs.mkdirSync(folder,{recursive:true});
const replacements=[];
for(const id of ids){
 const before=world.assets.find(a=>a.id===id);assert.ok(before);
 assert.ok(before.url.startsWith('/assets/production/world-v1/'),'Expected unpublished raw input '+id);
 const source=before.url.slice(1),bytes=fs.readFileSync(source);assert.equal(bytes.length,before.bytes);assert.equal(sha(bytes),before.sha256);
 const publicCopy=folder+'/'+id+'.glb';if(fs.existsSync(publicCopy))assert.deepEqual(fs.readFileSync(publicCopy),bytes);else fs.writeFileSync(publicCopy,bytes,{flag:'wx'});
 const compressed=gzipSync(bytes,{level:8,mtime:0});assert.deepEqual(gunzipSync(compressed),bytes);fs.writeFileSync(publicCopy+'.gz',compressed);
 const after={...before,url:'/'+publicCopy,deliverySource:source,deliverySourceSha256:sha(bytes),deliveryState:'raw-byte-copy-pending-native-browser',deliveryTransform:'exact-original-GLB-byte-copy'};
 replacements.push({id,before,after,rawSource:{path:source,bytes:bytes.length,sha256:sha(bytes)},publicRawCopy:{path:publicCopy,bytes:bytes.length,sha256:sha(fs.readFileSync(publicCopy))},gzip:{path:publicCopy+'.gz',bytes:compressed.length,sha256:sha(compressed),roundTripByteEquivalent:true}});
}
assert.equal(sha(fs.readFileSync('assets/world-v1/world.json')),sha(worldBytes),'Concurrent world changes');
const report={createdAt:new Date().toISOString(),passed:true,applied:false,worldBuild:world.build,sourceWorldSha256:sha(worldBytes),purpose:'Serve exact GLB copies under the existing public static allowlist. Blender sources remain private. No world mutation or browser assertion.',replacements,allSourceBytesUnchanged:true};
const file='output/K-public-raw-delivery-patch.json';fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n');
const candidate=structuredClone(world);for(const r of replacements)candidate.assets[candidate.assets.findIndex(a=>a.id===r.id)]=r.after;
fs.writeFileSync('output/K-public-raw-delivery-world-candidate.json',JSON.stringify(candidate,null,2)+'\n');
console.log(JSON.stringify({passed:true,applied:false,patch:file,sha256:sha(fs.readFileSync(file)),assets:replacements.map(r=>({id:r.id,url:r.after.url,bytes:r.after.bytes,gzipBytes:r.gzip.bytes}))}));
