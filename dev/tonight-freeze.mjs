import fs from 'node:fs/promises';
import {constants,createReadStream} from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {gzipSync,brotliCompressSync,gunzipSync,brotliDecompressSync,constants as zlibConstants} from 'node:zlib';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cloudPayloadPath} from '../tools/package-world-v1-cloud.mjs';

const root=path.resolve(import.meta.dirname,'..'),baseName='20261116K3S',base=path.join(root,'.runtime/world-v1-published',baseName);
const pinnedBase='2860124e52b6f309f91e3722c507435918abdc8650e731e55feeed0d6c32530c';
const build=process.argv[2]??'20261119S1',apply=process.argv.includes('--apply');
const releaseMarker=/202611(?:18T|19S)[1-9][0-9]*/g;
if(!/^202611(?:18T|19S)[1-9][0-9]*$/.test(build)||process.argv.slice(3).some(a=>a!=='--apply'))throw Error('Usage: tonight-freeze.mjs 20261119S1 [--apply]');
const sourceFiles=['public/world-v1.html','src/world-v1/client.js','src/world-v1/session-identity.js','src/world-v1/player-wire.js','src/world-v1/motion.js','src/world-v1/camera-raycast.js','src/world-v1/effects.js','src/world-v1/element-combat-view.js','src/world-v1/player-art.js','src/world-v1/harry-avatar.js','src/world-v1/harry-first-person.js','src/world-v1/humanoid-pose.js','src/world-v1/humanoid-ik.js'];
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
async function digest(file){const h=createHash('sha256');for await(const bytes of createReadStream(file))h.update(bytes);return h.digest('hex');}
async function unlinked(relative){cloudPayloadPath(relative);let current=root;for(const part of relative.split('/')){current=path.join(current,part);assert.equal((await fs.lstat(current)).isSymbolicLink(),false,'Linked input '+relative);}return path.join(root,relative);}
const publicationBytes=await fs.readFile(path.join(base,'publication.json'));assert.equal(sha(publicationBytes),pinnedBase);
const baseline=JSON.parse(publicationBytes);assert.equal(baseline.completed,true);
const rows=new Map(baseline.files.map(row=>[cloudPayloadPath(row.file),row]));assert.equal(rows.size,baseline.files.length);
const assetManifestFile=path.join(root,'output/tonight-20261118/player-assets.json'),assetManifestBytes=await fs.readFile(assetManifestFile),assetManifest=JSON.parse(assetManifestBytes);
const exactAssets=['character.glb','first-person.glb','nimbus.glb','runtime-profile.json','pose-profile.json','first-person-profile.json'].map(name=>'assets/park/player-harry-nimbus-k/classroom-20261118/'+name);
assert.deepEqual(assetManifest.files.map(row=>row.file).sort(),exactAssets.slice().sort());
const patches=new Map(),sourcePins=[];
function patch(file,bytes,source){cloudPayloadPath(file);patches.set(file,bytes);return{file,bytes:bytes.length,sha256:sha(bytes),source};}
for(const file of sourceFiles){const original=await fs.readFile(await unlinked(file));let bytes=original;if(file==='public/world-v1.html'){assert.ok(/202611(?:18T|19S)[1-9][0-9]*/.test(bytes.toString()),'HTML must have a classroom build marker');bytes=Buffer.from(bytes.toString().replace(releaseMarker,build));}sourcePins.push({...patch(file,bytes,'explicit-tonight-source'),sourceSha256:sha(original)});}
assert.ok(patches.get('public/world-v1.html').toString().includes(build),'HTML must name the requested tonight build');
for(const row of assetManifest.files){assert.equal((await fs.stat(await unlinked(row.file))).size,row.bytes);const bytes=await fs.readFile(path.join(root,row.file));assert.equal(sha(bytes),row.sha256,'Player asset changed '+row.file);patch(row.file,bytes,'pinned-tonight-player-asset');
 if(row.file.endsWith('.glb')){assert.equal(bytes.subarray(0,4).toString(),'glTF');const jsonLength=bytes.readUInt32LE(12),gltf=JSON.parse(bytes.subarray(20,20+jsonLength).toString().trim());for(const resource of [...(gltf.buffers??[]),...(gltf.images??[])])assert.ok(!resource.uri||resource.uri.startsWith('data:'),'External GLB resource '+row.file);}
}
// Carry the reviewed current server's identity fixes rather than silently
// reconstructing the old K3S server. The renderer asset allowlist stays exact.
const serverFile='world-v1-server.mjs',baseServer=await fs.readFile(await unlinked(serverFile),'utf8'),serverSourceSha256=sha(Buffer.from(baseServer));
const parkDeclaration="const parkFiles=new Set(['skeleton-soldier.glb','broom-v1.glb','fishing-action-props.glb']);";
assert.equal(baseServer.split(parkDeclaration).length,2,'Frozen server park allowlist changed');
const parkFiles=['skeleton-soldier.glb','broom-v1.glb','fishing-action-props.glb',...exactAssets.map(file=>file.slice('assets/park/'.length))];
const parkSidecarLookup="p.slice('/assets/park/'.length).replace(/\\.gz$/,'')";
const staticFormats="formats=['.js','.mjs','.css'].includes(extension)?[['br','.br'],['gzip','.gz']]:extension==='.glb'?[['gzip','.gz']]:[]";
assert.equal(baseServer.split(parkSidecarLookup).length,2,'Frozen park sidecar lookup changed');
assert.equal(baseServer.split(staticFormats).length,2,'Frozen static compression negotiation changed');
const serverBytes=Buffer.from(baseServer
 .replace(parkDeclaration,'const parkFiles=new Set('+JSON.stringify(parkFiles)+');\nconst tonightAssetPaths=new Set('+JSON.stringify(exactAssets.map(file=>'/'+file))+');')
 .replace(parkSidecarLookup,"p.slice('/assets/park/'.length).replace(/\\.(?:gz|br)$/,'')")
 .replace(staticFormats,"formats=tonightAssetPaths.has(pathname)?[['br','.br'],['gzip','.gz']]:['.js','.mjs','.css'].includes(extension)?[['br','.br'],['gzip','.gz']]:extension==='.glb'?[['gzip','.gz']]:[]"));
patch(serverFile,serverBytes,'K3S-server-with-six-exact-player-routes-and-compression');
for(const[file,bytes]of patches)if(/\.(?:js|mjs)$/.test(file)){const syntax=spawnSync(process.execPath,['--input-type=module','--check'],{input:bytes,encoding:'utf8',windowsHide:true});assert.equal(syntax.status,0,'Patched module syntax failed '+file+': '+syntax.stderr);}
const sourcePatches=[...sourcePins,{file:serverFile,bytes:serverBytes.length,sha256:sha(serverBytes),sourceSha256:serverSourceSha256,source:'reviewed-server-with-six-exact-player-routes-and-compression'}];
const worldFile='assets/world-v1/world.json',world=JSON.parse(await fs.readFile(path.join(base,worldFile),'utf8'));world.build=build;
for(const row of sourcePatches)if(Object.hasOwn(world.performanceFixesK3?.sourceSha256??{},row.file))world.performanceFixesK3.sourceSha256[row.file]=row.sha256;
world.tonightPresentation={build,basePackage:baseName,formalRelease:false,userVisualApproval:false,activePlayerArt:'skeleton classroom fallback',playerAssets:assetManifest.files.map(({file,bytes,sha256})=>({file,bytes,sha256})),sourcePatches:sourcePatches.map(({file,sha256})=>({file,sha256})),scope:'Classroom stability candidate: skeleton player, connection-bound identity, disconnected-input suspension and fresh reconnect. Existing K3S world assets and gameplay are inherited; archived Harry/Nimbus candidates are not selected.'};
patch(worldFile,Buffer.from(JSON.stringify(world)),'tonight-build-and-asset-pins');
// Build compression sidecars from exactly these patched modules. Never copy
// unrelated source folders, production masters, logs, credentials or backups.
for(const [file,bytes]of [...patches])if(/\.(?:js|mjs|css)$/.test(file))for(const[suffix,encode,decode]of [['.gz',gzipSync,gunzipSync],['.br',brotliCompressSync,brotliDecompressSync]]){const encoded=encode(bytes);assert.deepEqual(decode(encoded),bytes);patch(file+suffix,encoded,'tonight-byte-equivalent-compression');}
const playerCompression=[];
for(const file of exactAssets){
 const bytes=patches.get(file),row={file,identityBytes:bytes.length,identitySha256:sha(bytes)};
 for(const[suffix,key,encode,decode]of [['.gz','gzip',data=>gzipSync(data,{level:6}),gunzipSync],['.br','brotli',data=>brotliCompressSync(data,{params:{[zlibConstants.BROTLI_PARAM_QUALITY]:5}}),brotliDecompressSync]]){
  const encoded=encode(bytes);assert.deepEqual(decode(encoded),bytes,'Player compression differs '+file+suffix);patch(file+suffix,encoded,'tonight-byte-equivalent-player-compression');row[key]={bytes:encoded.length,sha256:sha(encoded),roundTripByteEquivalent:true};
 }
 const original=assetManifest.files.find(asset=>asset.file===file);assert.equal(row.identityBytes,original.bytes);assert.equal(row.identitySha256,original.sha256);playerCompression.push(row);
}
const moduleSeen=new Set(),vendorImports=new Set();
async function checkClosure(file){
 if(moduleSeen.has(file))return;moduleSeen.add(file);
 const bytes=patches.get(file)??(rows.has(file)?await fs.readFile(path.join(base,file)):null);assert.ok(bytes,'Missing frozen module '+file);
 const text=bytes.toString();
 for(const match of text.matchAll(/^(?:import|export)\s+(?:[^'";]*?\s+from\s*)?['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]/gm)){
  const value=match[1]??match[2];if(!value.startsWith('.')){vendorImports.add(value);continue;}
  const dependency=path.posix.normalize(path.posix.join(path.posix.dirname(file),value));assert.ok(dependency.startsWith('src/')&&dependency.endsWith('.js'),'Unexpected module dependency '+dependency);await checkClosure(dependency);
 }
}
await checkClosure('src/world-v1/client.js');
for(const specifier of vendorImports){if(specifier==='three')await fs.access(path.join(root,'node_modules/three/build/three.module.js'));else if(specifier.startsWith('three/addons/'))await fs.access(path.join(root,'node_modules/three/examples/jsm',specifier.slice('three/addons/'.length)));else throw Error('Unexpected browser vendor dependency '+specifier);}
const decoder=await fs.readFile(path.join(root,'node_modules/three/examples/jsm/libs/meshopt_decoder.module.js'),'utf8');assert.ok(decoder.includes('WebAssembly'),'Meshopt decoder missing');assert.ok(!/\bfetch\s*\(/.test(decoder),'Decoder unexpectedly fetches external resources');
const planned=new Map(rows);for(const [file,bytes]of patches)planned.set(file,{file,bytes:bytes.length,sha256:sha(bytes),source:sourcePins.some(r=>r.file===file)?'explicit-tonight-source':'tonight-overlay'});
const relativeRoot='.runtime/world-v1-published/'+build,target=path.join(root,relativeRoot);
const report={schemaVersion:1,completed:false,build,baseBuild:baseline.build,basePackage:baseName,basePublicationSha256:pinnedBase,relativeRoot,entry:'world-v1-server.mjs',files:[...planned.values()].sort((a,b)=>a.file.localeCompare(b.file)),bytes:[...planned.values()].reduce((sum,row)=>sum+row.bytes,0),sourcePatches,assetManifestSha256:sha(assetManifestBytes),playerAssets:assetManifest.files.map(({file,bytes,sha256})=>({file,bytes,sha256})),playerCompression,closure:{modules:moduleSeen.size,externalVendorImports:[...vendorImports].sort(),allImportsResolve:true,meshoptDecoderHasNoFetch:true},dependencyReuse:baseline.dependencyReuse,formalRelease:false,userVisualApproval:false,localOnly:true,createdAt:new Date().toISOString(),pointerSwitched:false,scope:'Explicit runtime overlay on the pinned K3S allowlist. The six player files are the only newly public asset routes; their gzip and Brotli sidecars are negotiated internally and direct sidecar URLs stay private. Existing source, publication directories and service pointers are preserved.'};
if(!apply){console.log(JSON.stringify({...report,files:{count:report.files.length},sourcePatches:report.sourcePatches.map(r=>r.file)},null,2));process.exit(0);}
for(const folder of [root,path.join(root,'.runtime'),path.join(root,'.runtime/world-v1-published')])assert.equal((await fs.lstat(folder)).isSymbolicLink(),false);
await fs.mkdir(target); // Exclusive: never overwrite a completed or partial package.
for(const row of report.files){const to=path.join(target,row.file);await fs.mkdir(path.dirname(to),{recursive:true});
 if(patches.has(row.file))await fs.writeFile(to,patches.get(row.file),{flag:'wx'});
 else{const from=path.join(base,row.file),metadata=await fs.stat(from);assert.equal(metadata.size,row.bytes);assert.equal(await digest(from),row.sha256,'Frozen K3S payload changed '+row.file);await fs.copyFile(from,to,constants.COPYFILE_EXCL);await fs.utimes(to,metadata.atimeMs/1000,metadata.mtimeMs/1000);}
 assert.equal(await digest(to),row.sha256,'Candidate payload differs '+row.file);
}
for(const row of sourcePins)assert.equal(await digest(path.join(root,row.file)),row.sourceSha256,'Working source changed during freeze '+row.file);
assert.equal(await digest(path.join(root,serverFile)),serverSourceSha256,'Working server changed during freeze');
for(const row of assetManifest.files)assert.equal(await digest(path.join(root,row.file)),row.sha256,'Working asset changed during freeze '+row.file);
assert.equal(sha(await fs.readFile(assetManifestFile)),report.assetManifestSha256,'Asset manifest changed during freeze');
assert.equal(sha(await fs.readFile(path.join(base,'publication.json'))),pinnedBase,'K3S publication changed');
await fs.symlink(path.join(root,'node_modules'),path.join(target,'node_modules'),process.platform==='win32'?'junction':'dir');
report.completed=true;report.allSourceAndTargetHashesMatch=true;await fs.writeFile(path.join(target,'publication.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
await fs.writeFile(path.join(root,'output/tonight-20261118',build+'-freeze.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({completed:true,build,files:report.files.length,bytes:report.bytes,sourcePatches:sourcePatches.map(r=>r.file),playerAssetBytes:assetManifest.totalBytes,pointerSwitched:false}));
