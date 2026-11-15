import fs from 'node:fs/promises';
import {createReadStream,constants} from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gzipSync,brotliCompressSync,gunzipSync,brotliDecompressSync} from 'node:zlib';

const root=path.resolve(import.meta.dirname,'..'),build='20261115K3',baseBuild='20261115K2';
const base=path.join(root,'.runtime/world-v1-published',baseBuild),relativeRoot='.runtime/world-v1-published/'+build,target=path.join(root,relativeRoot);
export const K3_SOURCE_PATCHES=['world-v1-server.mjs','src/world-v1/client.js','src/world-v1/motion.js','src/world-v1/game-rules.js','src/world-v1/input-edges.js','src/world-v1/terrain-rules.js','src/world-v1/camera-comfort.js','src/world-v1/chase-camera.js','src/world-v1/scene.js','src/world-v1/model-lifetime.js','src/world-v1/authored-transforms.js','src/world-v1/camera-raycast.js','src/world-v1/vendor/three-mesh-bvh-0.9.18/index.module.js','src/world-v1/vendor/three-mesh-bvh-0.9.18/license.json','src/world-v1/vendor/three-mesh-bvh-0.9.18/provenance.json','src/park-rendering.js','src/world-v1/quidditch-view-f.js','src/avatar.js'];
const sha=b=>createHash('sha256').update(b).digest('hex');
async function digest(file){const h=createHash('sha256');for await(const block of createReadStream(file))h.update(block);return h.digest('hex');}
function safe(file){assert.ok(typeof file==='string'&&!path.isAbsolute(file)&&!file.includes('\\')&&!file.includes(':')&&!file.split('/').some(p=>!p||p==='.'||p==='..'),'Invalid publication path');}
async function unlinked(file){const relative=path.relative(root,file);safe(relative.split(path.sep).join('/'));let current=root;for(const part of relative.split(path.sep)){current=path.join(current,part);assert.equal((await fs.lstat(current)).isSymbolicLink(),false,'Linked runtime input '+relative);}}

// The K2 payload is immutable. Only eighteen reviewed runtime files, their
// compression sidecars and the HTML/world build metadata may differ.
export async function freezeK3({apply=false}={}){
 for(const file of['.runtime','.runtime/world-v1-published','.runtime/world-v1-published/'+baseBuild])await unlinked(path.join(root,file));
 const baseBytes=await fs.readFile(path.join(base,'publication.json')),baseline=JSON.parse(baseBytes);
 assert.equal(sha(baseBytes),'5a38258c4dce2ce15a43fb3a6169387e1f43fd3a61258acd0ae6e4016449cdac');
 assert.equal(baseline.completed,true);assert.equal(baseline.build,baseBuild);assert.equal(baseline.files.length,777);
 assert.equal(await digest(path.join(root,'package-lock.json')),baseline.dependencyReuse.packageLockSha256,'Working dependency lock differs from K2');
 assert.equal(await digest(path.join(base,'package-lock.json')),baseline.dependencyReuse.packageLockSha256,'Frozen dependency lock differs from K2');
 assert.equal(await fs.realpath(path.join(base,'node_modules')),await fs.realpath(path.join(root,'node_modules')),'Dependencies must reuse the existing verified installation');
 const patches=new Map();
 for(const file of K3_SOURCE_PATCHES){safe(file);await unlinked(path.join(root,file));const bytes=await fs.readFile(path.join(root,file));patches.set(file,bytes);
  for(const[suffix,encode,decode]of[['.gz',gzipSync,gunzipSync],['.br',brotliCompressSync,brotliDecompressSync]]){const compressed=encode(bytes);assert.deepEqual(decode(compressed),bytes);patches.set(file+suffix,compressed);}
 }
 const htmlFile='public/world-v1.html',html=await fs.readFile(path.join(base,htmlFile),'utf8');assert.ok(html.includes(baseBuild));patches.set(htmlFile,Buffer.from(html.replaceAll(baseBuild,build)));
 const worldFile='assets/world-v1/world.json',baseWorldBytes=await fs.readFile(path.join(base,worldFile)),world=JSON.parse(baseWorldBytes);
 assert.equal(sha(baseWorldBytes),'81e3d5131deebf3b9c542cb2f9cc403e080836c7e379add19c0de2e33752dcea');assert.equal(world.build,baseBuild);
 const sourcePatches=K3_SOURCE_PATCHES.map(file=>({file,sha256:sha(patches.get(file))}));
 world.build=build;world.performanceFixesK3={baseBuild,scope:['movement input timing and collision reconciliation','continuous chase-camera obstruction handling','prepared parser lifetime and static authored transforms'],sourceSha256:Object.fromEntries(sourcePatches.map(row=>[row.file,row.sha256])),artChanged:false,formalRelease:false};patches.set(worldFile,Buffer.from(JSON.stringify(world)));
 const records=new Map(baseline.files.map(row=>[row.file,row]));assert.equal(records.size,baseline.files.length);const planned=[];
 for(const file of [...new Set([...records.keys(),...patches.keys()])].sort()){
  safe(file);const original=records.get(file);if(original){await unlinked(path.join(base,file));assert.equal(await digest(path.join(base,file)),original.sha256,'Frozen K2 changed '+file);assert.equal((await fs.stat(path.join(base,file))).size,original.bytes);}
  const bytes=patches.get(file);planned.push(bytes?{file,bytes:bytes.length,sha256:sha(bytes),source:'K3-motion-camera-memory-fix'}:{...original,source:baseBuild});
 }
 // Seven new runtime/library/attribution files add twenty-one payloads.
 // Six inherited modules, including avatar.js, receive missing gzip/br files.
 assert.equal(planned.length,810,'Only seven explicit runtime/library/attribution files and twelve missing compression sidecars may add files');
 const sourceSnapshotStable=(await Promise.all(sourcePatches.map(async row=>await digest(path.join(root,row.file))===row.sha256))).every(Boolean);
 const report={schemaVersion:1,completed:apply,build,baseBuild,basePublicationSha256:sha(baseBytes),relativeRoot,entry:'world-v1-server.mjs',createdAt:new Date().toISOString(),files:planned,bytes:planned.reduce((n,r)=>n+r.bytes,0),allSourceAndTargetHashesMatch:apply,sourceSnapshotStable,allCompressionSidecarsRoundTripByteEquivalent:true,dependencyReuse:baseline.dependencyReuse,formalRelease:false,userVisualApproval:false,localOnly:true,sourcePatches,acceptance:{codePending:true,nativePending:true,fullMovementStabilityAccepted:false,fullFrameRateAccepted:false},scope:{artChanged:false,allWorldCollisionsComplete:false,fullWorldAcceptance:false,independentNetworksPending:true,twentyDeviceCapacityAccepted:false}};
 if(!apply){console.log(JSON.stringify({checked:true,build,files:planned.length,changed:planned.filter(r=>r.source!==baseBuild).length,sourceSnapshotStable,pointerSwitched:false}));return report;}
 assert.equal(sourceSnapshotStable,true,'Working source changed during plan');await fs.mkdir(target); // Never overwrite a candidate or frozen K2.
 let maximumInheritedMtimeDeltaMs=0;
 for(const row of planned){const destination=path.join(target,row.file);await fs.mkdir(path.dirname(destination),{recursive:true});if(patches.has(row.file))await fs.writeFile(destination,patches.get(row.file),{flag:'wx'});else{const source=path.join(base,row.file),metadata=await fs.stat(source);await fs.copyFile(source,destination,constants.COPYFILE_EXCL);await fs.utimes(destination,metadata.atimeMs/1000,metadata.mtimeMs/1000);maximumInheritedMtimeDeltaMs=Math.max(maximumInheritedMtimeDeltaMs,Math.abs((await fs.stat(destination)).mtimeMs-metadata.mtimeMs));}assert.equal(await digest(destination),row.sha256,'Candidate copy changed '+row.file);}
 assert.ok(maximumInheritedMtimeDeltaMs<=.0011,'Inherited timestamp precision exceeded 1.1 microseconds');report.maximumInheritedMtimeDeltaMs=maximumInheritedMtimeDeltaMs;
 for(const row of sourcePatches)assert.equal(await digest(path.join(root,row.file)),row.sha256,'Source changed during freeze '+row.file);
 for(const row of baseline.files)assert.equal(await digest(path.join(base,row.file)),row.sha256,'Frozen K2 changed during copy '+row.file);
 await fs.symlink(path.join(root,'node_modules'),path.join(target,'node_modules'),process.platform==='win32'?'junction':'dir');
 await fs.writeFile(path.join(target,'publication.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});await fs.writeFile(path.join(root,'output/K3-freeze.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({build,files:planned.length,bytes:report.bytes,pointerSwitched:false,acceptancePending:true}));return report;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.resolve(import.meta.filename))await freezeK3({apply:process.argv.includes('--apply')});
