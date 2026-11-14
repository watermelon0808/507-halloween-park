import fs from 'node:fs/promises';
import {createReadStream,constants} from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {gunzipSync,brotliDecompressSync} from 'node:zlib';

const root=path.resolve(import.meta.dirname,'..'),build='20261115K',baseBuild='20261115J',baseCodeCommit='05ff816a432fe50d3c09f1e5107f95fa773934eb',baseWorldSha256='823bd08a378ad67ea72639fff7e810602b3134e4594a8b3bd896c7bca88b05b5',basePublicationSha256='3f51c459b21017edac63578d45d80a599860efea442f0a91e61bc90f3826082b';
const nativeKinds=['lighting','ghost','sky-interior','anime-interior'];
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const valid=file=>typeof file==='string'&&file.length>0&&!path.isAbsolute(file)&&!file.includes('\\')&&!file.split('/').some(part=>!part||part==='.'||part==='..')&&!file.includes(':');
async function digest(file){const hash=createHash('sha256');for await(const block of createReadStream(file))hash.update(block);return hash.digest('hex');}
async function read(file){return JSON.parse(await fs.readFile(file,'utf8'));}

export function assertKAcceptanceManifest({world,verification,baseline,baselineWorld}){
 assert.equal(baseline.completed,true);assert.equal(baseline.build,baseBuild);assert.equal(baseline.allSourceAndTargetHashesMatch,true);assert.equal(baseline.localOnly,true);assert.equal(baseline.formalRelease,false);
 assert.equal(world.build,build);assert.equal(verification.build,build);assert.equal(verification.passed,true);assert.equal(verification.localOnly,true);assert.equal(verification.formalRelease,false);
 assert.deepEqual(world.localAcceptanceK?.inheritedJ,{build:baseBuild,worldSha256:baseWorldSha256,codeCommit:baseCodeCommit});
 assert.equal(world.localAcceptanceK.nativeBrowserAcceptancePending,false);assert.equal(world.localAcceptanceK.ghost?.nativeShaderAndTransparencyPending,false);
 assert.equal(world.paradeCast?.characters?.length,100);assert.deepEqual(world.paradeCast,baselineWorld.paradeCast,'K must preserve the complete J100 named cast contract');
 assert.equal(verification.fullRegression?.failed,0);assert.equal(verification.fullRegression?.cancelled,0);assert.equal(verification.fullRegression?.skipped,0);assert.ok(verification.fullRegression?.passed>=938,'K must retain the full J regression coverage');
 assert.ok(verification.runtimeSources?.length>0);const paths=verification.runtimeSources.map(row=>row.file);assert.deepEqual(paths,[...new Set(paths)].sort(),'Runtime source census must be unique and sorted');
 for(const row of verification.runtimeSources){assert.ok(valid(row.file));assert.match(row.sha256,/^[0-9a-f]{64}$/);}
 assert.equal(verification.nativeEvidence?.length,4);assert.deepEqual(verification.nativeEvidence.map(row=>row.kind).sort(),[...nativeKinds].sort(),'Both changed interiors need their own final native check');
 for(const evidence of verification.nativeEvidence){assert.ok(valid(evidence.file));assert.match(evidence.sha256,/^[0-9a-f]{64}$/);}
 if(verification.nativeTestedWorld!==undefined){assert.ok(valid(verification.nativeTestedWorld.file));assert.match(verification.nativeTestedWorld.sha256,/^[0-9a-f]{64}$/);}
}

export function assertKAcceptanceSeal(world,testedWorld){
 assert.equal(testedWorld.build,build);assert.equal(testedWorld.localAcceptanceK?.nativeBrowserAcceptancePending,true,'Tested world must still await native acceptance');assert.equal(testedWorld.localAcceptanceK?.ghost?.nativeShaderAndTransparencyPending,true,'Tested ghost must still await native acceptance');
 assert.equal(world.localAcceptanceK?.nativeBrowserAcceptancePending,false);assert.equal(world.localAcceptanceK?.ghost?.nativeShaderAndTransparencyPending,false);
 const sealed=structuredClone(testedWorld);sealed.localAcceptanceK.nativeBrowserAcceptancePending=false;sealed.localAcceptanceK.ghost.nativeShaderAndTransparencyPending=false;
 assert.deepEqual(world,sealed,'Only the two declared true-to-false acceptance flags may differ from the native-tested world');
}

export function assertKNativeEvidence(evidence,kind,verification){
 assert.equal(evidence.nativeBrowser,true,'CPU reports cannot stand in for a native browser test');assert.equal(evidence.passed,true);assert.equal(evidence.build,build);assert.equal(evidence.kind,kind);
 assert.equal(evidence.worldSha256,verification.nativeTestedWorld?.sha256??verification.worldSha256,'Native verification must refer to this final world or its exact two-flag pre-seal snapshot');assert.deepEqual(evidence.errors,[]);assert.deepEqual(evidence.consoleErrors,[],'GLSL compile errors must also be checked');
 if(evidence.runtimeSourcesSha256!==undefined)assert.equal(evidence.runtimeSourcesSha256,sha(JSON.stringify(verification.runtimeSources)));else assert.deepEqual(evidence.runtimeSources,verification.runtimeSources,'Native verification must refer to the same runtime sources');
}

async function unlinked(file){
 const parts=file.split('/');for(let i=1;i<=parts.length;i++)assert.equal((await fs.lstat(path.join(root,...parts.slice(0,i)))).isSymbolicLink(),false,'Linked runtime input '+file);
}

export async function freezeK({apply=false}={}){
 const base=path.join(root,'.runtime/world-v1-published',baseBuild),relativeRoot='.runtime/world-v1-published/'+build,target=path.join(root,relativeRoot),verificationFile='output/K-local-checkpoint-verification.json';
 for(const file of ['.runtime','.runtime/world-v1-published'])await unlinked(file);
 const baselineBytes=await fs.readFile(path.join(base,'publication.json')),baseline=JSON.parse(baselineBytes),baselineWorldBytes=await fs.readFile(path.join(base,'assets/world-v1/world.json')),baselineWorld=JSON.parse(baselineWorldBytes);assert.equal(sha(baselineBytes),basePublicationSha256,'The verified J publication manifest changed');
 assert.equal(sha(baselineWorldBytes),baseWorldSha256,'Frozen J ancestry changed');
 const worldFile='assets/world-v1/world.json',worldBytes=await fs.readFile(path.join(root,worldFile)),world=JSON.parse(worldBytes),verificationBytes=await fs.readFile(path.join(root,verificationFile)),verification=JSON.parse(verificationBytes);
 assertKAcceptanceManifest({world,verification,baseline,baselineWorld});assert.equal(verification.worldSha256,sha(worldBytes));
 if(verification.nativeTestedWorld){await unlinked(verification.nativeTestedWorld.file);const testedBytes=await fs.readFile(path.join(root,verification.nativeTestedWorld.file));assert.equal(sha(testedBytes),verification.nativeTestedWorld.sha256,'Native-tested world snapshot SHA');assertKAcceptanceSeal(world,JSON.parse(testedBytes));}
 const baselineFiles=new Map(baseline.files.map(row=>[row.file,row]));assert.equal(baselineFiles.size,baseline.files.length);assert.ok(baselineFiles.size>=752);assert.equal(baselineFiles.get(worldFile)?.sha256,baseWorldSha256);
 assert.equal(await digest(path.join(root,'package-lock.json')),baseline.dependencyReuse.packageLockSha256,'Dependencies differ from the frozen J lock');
 const regression=verification.fullRegression;assert.ok(valid(regression.file));assert.equal(await digest(path.join(root,regression.file)),regression.sha256);const tap=await fs.readFile(path.join(root,regression.file),'utf8');
 const totals={};for(const field of ['tests','pass','fail','cancelled','skipped']){const matches=[...tap.matchAll(new RegExp('^# '+field+' (\\d+)$','gm'))];assert.ok(matches.length,'Incomplete TAP '+field);totals[field]=Number(matches.at(-1)[1]);}
 assert.equal(totals.tests,totals.pass);assert.equal(totals.pass,regression.passed);for(const field of ['fail','cancelled','skipped'])assert.equal(totals[field],0);
 for(const reference of verification.nativeEvidence){const evidenceBytes=await fs.readFile(path.join(root,reference.file));assert.equal(sha(evidenceBytes),reference.sha256);assertKNativeEvidence(JSON.parse(evidenceBytes),reference.kind,verification);}
 const overlays=new Set(['world-v1-server.mjs','public/world-v1.html','public/world-v1-cast.html',worldFile]),runtimeFiles=['world-v1-server.mjs','public/world-v1.html','public/world-v1-cast.html'];
 async function sources(folder){await unlinked(folder);for(const entry of await fs.readdir(path.join(root,folder),{withFileTypes:true})){assert.equal(entry.isSymbolicLink(),false,'Linked source '+folder+'/'+entry.name);const file=folder+'/'+entry.name;if(entry.isDirectory())await sources(file);else if(/\.(js|mjs|css)(\.(gz|br))?$/.test(file)){overlays.add(file);if(!/\.(gz|br)$/.test(file))runtimeFiles.push(file);}}}
 await sources('src');assert.deepEqual(verification.runtimeSources.map(row=>row.file),runtimeFiles.sort(),'Current runtime files are missing from the tested source census');
 for(const source of verification.runtimeSources)assert.equal(await digest(path.join(root,source.file)),source.sha256,'Runtime changed after K verification '+source.file);
 for(const asset of [...world.assets,...world.externalTextures]){const file=asset.url.replace(/^\//,'');assert.ok(valid(file)&&/^assets\/(world-v1|park)\//.test(file),'Asset outside public runtime roots '+asset.url);await unlinked(file);assert.equal(await digest(path.join(root,file)),asset.sha256,'Asset SHA '+asset.url);assert.equal((await fs.stat(path.join(root,file))).size,asset.bytes,'Asset bytes '+asset.url);overlays.add(file);for(const suffix of ['.gz','.br'])try{await fs.access(path.join(root,file+suffix));await unlinked(file+suffix);overlays.add(file+suffix);}catch(error){if(error.code!=='ENOENT')throw error;}}
 const planned=[];for(const file of [...new Set([...baselineFiles.keys(),...overlays])].sort()){assert.ok(valid(file));const current=overlays.has(file),source=path.join(current?root:base,file);if(current)await unlinked(file);else await unlinked('.runtime/world-v1-published/'+baseBuild+'/'+file);const metadata=await fs.stat(source),sha256=await digest(source);if(!current){assert.equal(sha256,baselineFiles.get(file).sha256,'Frozen J altered '+file);assert.equal(metadata.size,baselineFiles.get(file).bytes);}planned.push({file,bytes:metadata.size,sha256,source:current?'K-local-current-source':baseBuild});}
 const byPath=new Map(planned.map(row=>[row.file,row]));
 for(const row of planned)if(/\.(gz|br)$/.test(row.file)){const identity=row.file.replace(/\.(gz|br)$/,''),original=byPath.get(identity);assert.ok(original,'Orphaned compression sidecar '+row.file);const payload=await fs.readFile(path.join(row.source==='K-local-current-source'?root:base,row.file)),decoded=row.file.endsWith('.gz')?gunzipSync(payload):brotliDecompressSync(payload);assert.equal(decoded.length,original.bytes,'Stale sidecar length '+row.file);assert.equal(sha(decoded),original.sha256,'Stale sidecar bytes '+row.file);}
 const report={schemaVersion:1,completed:apply,build,baseBuild,baseCodeCommit,baseWorldSha256,basePublicationSha256:sha(baselineBytes),relativeRoot,entry:'world-v1-server.mjs',createdAt:new Date().toISOString(),files:planned,bytes:planned.reduce((n,row)=>n+row.bytes,0),allSourceAndTargetHashesMatch:apply,allCompressionSidecarsRoundTripByteEquivalent:true,dependencyReuse:baseline.dependencyReuse,serverRestarted:false,pointerSwitched:false,formalRelease:false,userVisualApproval:false,localOnly:true,verification:{file:verificationFile,sha256:sha(verificationBytes)},nativeTestedWorld:verification.nativeTestedWorld,nativeEvidence:verification.nativeEvidence,scope:{canonicalCharacters:100,all100FinalArtAccepted:false,lightingAndGhostNativeChecks:true,twoChangedInteriorsNativeChecks:true,fullWorldAcceptance:false,networkAcceptanceDeferred:true}};
 if(!apply){console.log(JSON.stringify({checked:true,frozen:false,build,files:planned.length,bytes:report.bytes,pointerSwitched:false}));return report;}
 await fs.mkdir(target);for(const row of planned){const source=path.join(row.source==='K-local-current-source'?root:base,row.file),destination=path.join(target,row.file),metadata=await fs.stat(source);assert.equal(await digest(source),row.sha256,'Source changed before copy '+row.file);await fs.mkdir(path.dirname(destination),{recursive:true});await fs.copyFile(source,destination,constants.COPYFILE_EXCL);await fs.utimes(destination,metadata.atime,metadata.mtime);assert.equal(await digest(destination),row.sha256,'Copy differs '+row.file);assert.equal((await fs.stat(destination)).size,row.bytes);}
 for(const row of planned)assert.equal(await digest(path.join(row.source==='K-local-current-source'?root:base,row.file)),row.sha256,'Source changed during freeze '+row.file);
 assert.equal(await digest(path.join(root,verificationFile)),sha(verificationBytes),'Verification changed during freeze');for(const reference of verification.nativeEvidence)assert.equal(await digest(path.join(root,reference.file)),reference.sha256,'Native evidence changed during freeze');
 if(verification.nativeTestedWorld)assert.equal(await digest(path.join(root,verification.nativeTestedWorld.file)),verification.nativeTestedWorld.sha256,'Native-tested world snapshot changed during freeze');
 assert.equal(await digest(path.join(root,'package-lock.json')),baseline.dependencyReuse.packageLockSha256);await fs.symlink(path.join(root,'node_modules'),path.join(target,'node_modules'),process.platform==='win32'?'junction':'dir');
 await fs.writeFile(path.join(target,'publication.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});await fs.writeFile(path.join(root,'output/world-v1-K-freeze.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({build,files:planned.length,bytes:report.bytes,localOnly:true,pointerSwitched:false}));return report;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await freezeK({apply:process.argv.includes('--apply')});
