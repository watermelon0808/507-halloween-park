import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const patchFile=process.argv[2]??'output/K-public-raw-delivery-patch.json';
const patchBytes=fs.readFileSync(patchFile),patch=JSON.parse(patchBytes);
const file='assets/world-v1/world.json',before=fs.readFileSync(file),world=JSON.parse(before);
assert.equal(world.build,'20261115K');assert.equal(patch.passed,true);
assert.equal(sha(before),patch.sourceWorldSha256,'Delivery patch must describe the current world');
if(patch.compressed){
 for(const [key,digest]of[['rawPatch','rawPatchSha256'],['compressionReport','compressionReportSha256'],['verification','verificationSha256']])assert.equal(sha(fs.readFileSync(patch[key])),patch[digest]);
 assert.equal(patch.quantization,false);assert.equal(patch.imageResampling,false);assert.equal(patch.allSourceBytesUnchanged,true);assert.deepEqual(patch.externalTextures.added,[]);
}
assert.equal(patch.replacements.length,5);
const ids=new Set(['sky-island-H-08','interiors-g-anime','interior-anime-house3-k','spirits','ambient-spirits-f']);
for(const change of patch.replacements){
 assert.ok(ids.delete(change.id));const index=world.assets.findIndex(a=>a.id===change.id);assert.ok(index>=0);
 assert.deepEqual(world.assets[index],change.before);
 assert.ok(change.after.url.startsWith('/assets/world-v1/'));
 const bytes=fs.readFileSync(change.after.url.slice(1));
 assert.equal(bytes.length,change.after.bytes);assert.equal(sha(bytes),change.after.sha256);
 world.assets[index]=change.after;
}
assert.equal(ids.size,0);
const previous=world.localAcceptanceK.delivery??{};
world.localAcceptanceK.delivery={...previous,[patch.compressed?'compressedPatch':'rawPatch']:patchFile,[patch.compressed?'compressedPatchSha256':'rawPatchSha256']:sha(patchBytes)};
const after=Buffer.from(JSON.stringify(world,null,2)+'\n');fs.writeFileSync(file,after);
const report={passed:true,patch:patchFile,patchSha256:sha(patchBytes),beforeWorldSha256:sha(before),afterWorldSha256:sha(after),assetIds:patch.replacements.map(r=>r.id),nativeAcceptancePending:true};
const out=patch.compressed?'output/K-compressed-delivery-application.json':'output/K-raw-delivery-application.json';
fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
