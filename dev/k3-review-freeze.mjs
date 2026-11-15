import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gunzipSync,brotliDecompressSync} from 'node:zlib';
import {k3TargetNameFromArgs,resolveK3PublicationDirectory} from '../tools/freeze-world-v1-k3.mjs';

const root=path.resolve(import.meta.dirname,'..'),output='output/K3-final-freeze-review-verification.json',sha=b=>createHash('sha256').update(b).digest('hex');
const targetName=k3TargetNameFromArgs(process.argv.slice(2)),candidateDirectory=await resolveK3PublicationDirectory({targetName,state:'existing'});
const baselines={
 '20261115K':{files:767,publication:'0ce1a9cae8c267589b473358b4f2db8c5eed45359fbc32c8fecd19bc3cfbdfce'},
 '20261115K1':{files:774,publication:'018d7c51fc86d843aaa0a2b7a743cc8bad4041d950dfc78984f19d9f4727c5f5'},
 '20261115K2':{files:777,publication:'5a38258c4dce2ce15a43fb3a6169387e1f43fd3a61258acd0ae6e4016449cdac'},
};
const sources=['world-v1-server.mjs','src/world-v1/client.js','src/world-v1/motion.js','src/world-v1/game-rules.js','src/world-v1/input-edges.js','src/world-v1/terrain-rules.js','src/world-v1/camera-comfort.js','src/world-v1/chase-camera.js','src/world-v1/scene.js','src/world-v1/model-lifetime.js','src/world-v1/authored-transforms.js','src/world-v1/camera-raycast.js','src/world-v1/vendor/three-mesh-bvh-0.9.18/index.module.js','src/world-v1/vendor/three-mesh-bvh-0.9.18/license.json','src/world-v1/vendor/three-mesh-bvh-0.9.18/provenance.json','src/park-rendering.js','src/world-v1/quidditch-view-f.js','src/avatar.js'];
const checks=[],errors=[],publications={},publicationHashes={},payloadResults={};
async function digest(file){const h=createHash('sha256');for await(const block of createReadStream(file))h.update(block);return h.digest('hex');}
async function check(name,fn){try{const detail=await fn();checks.push({name,passed:true,detail});}catch(e){checks.push({name,passed:false,error:e.message});errors.push({name,message:e.message});}}
function safe(file){assert.equal(typeof file,'string');assert.ok(!path.isAbsolute(file)&&!file.includes(':')&&!file.includes('\\')&&!file.split('/').some(p=>!p||p==='.'||p==='..'),file);}
const frozen=build=>build==='20261115K3'?candidateDirectory:path.join(root,'.runtime/world-v1-published',build);
async function inventory(directory,prefix=''){const files=[];for(const entry of await fs.readdir(path.join(directory,prefix),{withFileTypes:true})){const name=prefix?prefix+'/'+entry.name:entry.name;if(name==='node_modules'||name==='publication.json')continue;assert.equal(entry.isSymbolicLink(),false,'Unexpected payload link '+name);if(entry.isDirectory())files.push(...await inventory(directory,name));else{assert.equal(entry.isFile(),true,name);files.push(name);}}return files.sort();}

for(const [build,expected]of Object.entries({...baselines,'20261115K3':{files:810}})){
 await check(build+'-publication-baseline',async()=>{const bytes=await fs.readFile(path.join(frozen(build),'publication.json')),p=JSON.parse(bytes);publicationHashes[build]=sha(bytes);if(expected.publication)assert.equal(sha(bytes),expected.publication);assert.equal(p.completed,true);assert.equal(p.build,build);if(build==='20261115K3')assert.equal(p.relativeRoot,'.runtime/world-v1-published/'+targetName);assert.equal(p.files.length,expected.files);assert.equal(new Set(p.files.map(r=>r.file)).size,p.files.length);publications[build]=p;return{files:p.files.length,sha256:sha(bytes)};});
 await check(build+'-every-payload-byte-hash-and-size',async()=>{const p=publications[build];assert.ok(p);let bytes=0;for(const row of p.files){safe(row.file);const file=path.join(frozen(build),row.file),metadata=await fs.lstat(file);assert.equal(metadata.isSymbolicLink(),false,row.file);assert.equal(metadata.size,row.bytes,row.file);assert.equal(await digest(file),row.sha256,build+'/'+row.file);bytes+=metadata.size;}assert.equal(bytes,p.bytes);payloadResults[build]={files:p.files.length,bytes,worldSha256:await digest(path.join(frozen(build),'assets/world-v1/world.json'))};return payloadResults[build];});
 await check(build+'-no-unmanifested-payload-or-links',async()=>{const files=await inventory(frozen(build));assert.deepEqual(files,publications[build].files.map(r=>r.file).sort());return{actualFiles:files.length};});
}

const base=publications['20261115K2'],candidate=publications['20261115K3'];
await check('K3-bounded-change-and-precise-inherited-time-policy',async()=>{
 assert.equal(candidate.baseBuild,'20261115K2');assert.equal(candidate.basePublicationSha256,baselines['20261115K2'].publication);
 const old=new Map(base.files.map(r=>[r.file,r])),patched=new Set([...sources.flatMap(file=>[file,file+'.gz',file+'.br']),'public/world-v1.html','assets/world-v1/world.json']),newFiles=[],changed=[],inherited=[];let maximumInheritedMtimeDeltaMs=0;
 for(const row of candidate.files){const previous=old.get(row.file);if(patched.has(row.file)){if(previous)changed.push(row.file);else newFiles.push(row.file);}else{assert.ok(previous,'Unexpected new file '+row.file);assert.equal(row.sha256,previous.sha256,row.file);assert.equal(row.bytes,previous.bytes,row.file);const [a,b]=await Promise.all([fs.stat(path.join(frozen('20261115K2'),row.file)),fs.stat(path.join(frozen('20261115K3'),row.file))]),delta=Math.abs(a.mtimeMs-b.mtimeMs);maximumInheritedMtimeDeltaMs=Math.max(maximumInheritedMtimeDeltaMs,delta);assert.ok(delta<=.0011,'Inherited mtime over 1.1 microseconds: '+row.file+' '+delta);inherited.push(row.file);}}
 assert.equal(patched.size,56);assert.equal(newFiles.length,33);assert.equal(changed.length,23);assert.equal(inherited.length,754);assert.equal(candidate.files.length-base.files.length,33);for(const row of base.files)assert.ok(candidate.files.some(r=>r.file===row.file),'Removed base payload '+row.file);
 return{patchedFiles:patched.size,changedExisting:changed.length,newFiles,inheritedFiles:inherited.length,maximumInheritedMtimeDeltaMs,maximumAllowedMtimeDeltaMs:.0011,contentHashAndSizeTolerance:0};
});
await check('K3-eighteen-runtime-and-attribution-sources-exactly-match-reviewed-working-source',async()=>{
 assert.deepEqual(candidate.sourcePatches.map(r=>r.file),sources);const results=[];
 for(const row of candidate.sourcePatches){assert.equal(await digest(path.join(root,row.file)),row.sha256,row.file);assert.equal(await digest(path.join(frozen('20261115K3'),row.file)),row.sha256,row.file);results.push({...row});}
 assert.equal(results.find(r=>r.file==='src/world-v1/game-rules.js').sha256,'d068e47e1e9225d7502ce475fc757b7c25fbfa6459b6530c597e64f14dbdeedd');assert.equal(results.find(r=>r.file==='src/avatar.js').sha256,'2d99773fdabb5c8497b9c161a49c1008183c642b3ee85d682c89215d4ace9835');assert.equal(results.find(r=>r.file.endsWith('three-mesh-bvh-0.9.18/index.module.js')).sha256,'bdfb3f6f69fd1a33a6c02e4ea3e24977c402335d9aba86d1b8f2853fafa7df1f');return{sources:results};
});
await check('K3-thirty-six-compression-sidecars-round-trip-without-byte-loss',async()=>{const rows=[];for(const file of sources){const original=await fs.readFile(path.join(frozen('20261115K3'),file));for(const [suffix,decode]of[['.gz',gunzipSync],['.br',brotliDecompressSync]]){const packed=await fs.readFile(path.join(frozen('20261115K3'),file+suffix));assert.deepEqual(decode(packed),original,file+suffix);rows.push({file:file+suffix,decodedSha256:sha(original),packedBytes:packed.length});}}assert.equal(rows.length,36);return{sidecars:rows};});
await check('K3-world-keeps-all-art-and-game-data-except-approved-build-metadata',async()=>{
 const old=JSON.parse(await fs.readFile(path.join(frozen('20261115K2'),'assets/world-v1/world.json'),'utf8')),actual=JSON.parse(await fs.readFile(path.join(frozen('20261115K3'),'assets/world-v1/world.json'),'utf8'));
 const expected={...old,build:'20261115K3',performanceFixesK3:{baseBuild:'20261115K2',scope:['movement input timing and collision reconciliation','continuous chase-camera obstruction handling','prepared parser lifetime and static authored transforms'],sourceSha256:Object.fromEntries(candidate.sourcePatches.map(r=>[r.file,r.sha256])),artChanged:false,formalRelease:false}};assert.deepEqual(actual,expected);return{onlyChangedFields:['build','performanceFixesK3'],artChanged:false};
});
await check('K3-HTML-only-replaces-the-K2-build-marker',async()=>{const previous=await fs.readFile(path.join(frozen('20261115K2'),'public/world-v1.html'),'utf8'),actual=await fs.readFile(path.join(frozen('20261115K3'),'public/world-v1.html'),'utf8');assert.equal(actual,previous.replaceAll('20261115K2','20261115K3'));return{onlyBuildMarkerChanged:true};});
await check('K3-existing-verified-dependencies-and-lock-are-reused',async()=>{
 const lock=candidate.dependencyReuse.packageLockSha256;assert.equal(lock,base.dependencyReuse.packageLockSha256);assert.equal(await digest(path.join(root,'package-lock.json')),lock);assert.equal(await digest(path.join(frozen('20261115K3'),'package-lock.json')),lock);const current=await fs.realpath(path.join(root,'node_modules'));for(const build of['20261115K','20261115K1','20261115K2','20261115K3'])assert.equal(await fs.realpath(path.join(frozen(build),'node_modules')),current);return{packageLockSha256:lock,npmInstallationChanged:false,nodeModulesLinkReused:true,newVendoredLibrary:{name:'three-mesh-bvh',version:'0.9.18',license:'MIT',moduleSha256:'bdfb3f6f69fd1a33a6c02e4ea3e24977c402335d9aba86d1b8f2853fafa7df1f'}};
});
await check('K3-unmodified-vendored-library-includes-exact-upstream-MIT-attribution',async()=>{
 const directory='src/world-v1/vendor/three-mesh-bvh-0.9.18',original=await fs.readFile(path.join(root,directory,'LICENSE'));
 assert.equal(sha(original),'b106ef6198a9862ed2b5b873e944ecf3583c631a84a7462d400ecc1910ce7fee');
 const license=JSON.parse(await fs.readFile(path.join(frozen('20261115K3'),directory,'license.json'),'utf8')),provenance=JSON.parse(await fs.readFile(path.join(frozen('20261115K3'),directory,'provenance.json'),'utf8'));
 assert.equal(license.license,'MIT');assert.equal(license.version,'0.9.18');assert.deepEqual(Buffer.from(license.text),original);assert.equal(provenance.sourceModified,false);assert.equal(provenance.upstreamScriptsExecuted,false);assert.equal(provenance.files['index.module.js'].sha256,'bdfb3f6f69fd1a33a6c02e4ea3e24977c402335d9aba86d1b8f2853fafa7df1f');
 return{license:'MIT',fullNoticeByteEquivalent:true,upstreamModuleUnmodified:true,sourceArchive:provenance.archive};
});
await check('K3-failed-first-attempt-and-regression-evidence-remain-preserved',async()=>{
 const archive=path.join(root,'.runtime/world-v1-k3-attempts/initial-before-ledge'),bytes=await fs.readFile(path.join(archive,'publication.json')),p=JSON.parse(bytes),oldRules=await digest(path.join(archive,'src/world-v1/game-rules.js')),log=await fs.readFile(path.join(root,'output/K3-full-tests-initial.log'));
 assert.equal(p.build,'20261115K3');assert.notEqual(oldRules,candidate.sourcePatches.find(r=>r.file==='src/world-v1/game-rules.js').sha256);assert.equal(oldRules,p.sourcePatches.find(r=>r.file==='src/world-v1/game-rules.js').sha256);assert.match(log.toString('utf8'),/^# pass 1030$/m);assert.match(log.toString('utf8'),/^# fail 3$/m);return{archive:'.runtime/world-v1-k3-attempts/initial-before-ledge',publicationSha256:sha(bytes),gameRulesSha256:oldRules,initialFullTests:{passed:1030,failed:3,sha256:sha(log),file:'output/K3-full-tests-initial.log'}};
});
await check('K3-output-freeze-record-is-byte-identical-to-immutable-publication',async()=>{assert.deepEqual(await fs.readFile(path.join(root,'output/K3-freeze.json')),await fs.readFile(path.join(frozen('20261115K3'),'publication.json')));return{matched:true};});

const report={schemaVersion:1,checkedAt:new Date().toISOString(),passed:checks.every(r=>r.passed),scope:'Independent read-only filesystem/source/compression review. Content hashes and sizes are exact; inherited numeric mtime is allowed at most 0.0011ms (1.1 microseconds).',candidateRelativeRoot:'.runtime/world-v1-published/'+targetName,checks,errors,publicationHashes,payloadResults,filesChecked:Object.values(payloadResults).reduce((n,r)=>n+r.files,0),formalRelease:false,userVisualApproval:false,fullGameAcceptance:false,nativeAcceptance:'Root owns actual native browser and network tests; this review does not assert their results.',runtimeSourcesChanged:false,servicesChanged:false,networkOrBrowserProbes:false,outputFile:output};
await fs.writeFile(path.join(root,output),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,checks:checks.length,filesChecked:report.filesChecked,errors,publicationSha256:publicationHashes['20261115K3']}));if(!report.passed)process.exitCode=1;
