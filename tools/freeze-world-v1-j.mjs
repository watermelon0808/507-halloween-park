import fs from 'node:fs/promises';import {createReadStream,constants} from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';
const root=path.resolve(import.meta.dirname,'..'),build='20261115J',baseBuild='20261114I',base=path.join(root,'.runtime/world-v1-published',baseBuild),relativeRoot='.runtime/world-v1-published/'+build,target=path.join(root,relativeRoot);
async function digest(file){const hash=createHash('sha256');for await(const block of createReadStream(file))hash.update(block);return hash.digest('hex');}
const baseline=JSON.parse(await fs.readFile(path.join(base,'publication.json'),'utf8')),world=JSON.parse(await fs.readFile(path.join(root,'assets/world-v1/world.json'),'utf8'));
if(!baseline.completed||baseline.build!==baseBuild||world.build!==build||world.paradeCast.characters.length!==100||!world['shop-books-h2']?.runtimeIntegrated||world.localAcceptanceJ?.nativeWalkPending!==false||world.deliveryJ?.browserVerified!==true)throw Error('Unexpected or unverified local J candidate or I baseline');
const verification=JSON.parse(await fs.readFile(path.join(root,'output/J-local-checkpoint-verification.json'),'utf8'));
if(!verification.passed||verification.fullRegression.failed!==0||verification.fullRegression.passed<924||verification.worldSha256!==await digest(path.join(root,'assets/world-v1/world.json')))throw Error('Current J verification does not match the world');
if(!verification.runtimeSources?.length)throw Error('Missing verified runtime source fingerprints');
for(const source of verification.runtimeSources)if(path.isAbsolute(source.file)||source.file.includes('..')||await digest(path.join(root,source.file))!==source.sha256)throw Error('Runtime changed after J verification: '+source.file);
for(const id of ['shop-apothecary-h2','shop-clockwork-h2','shop-lanterns-h2','shop-curios-h2','shop-tailor-h2'])if(!world[id]?.runtimeIntegrated)throw Error('Unintegrated J shop '+id);
const overlays=new Set(['world-v1-server.mjs','public/world-v1.html','public/world-v1-cast.html','assets/world-v1/world.json']);
const valid=file=>!file.includes('..')&&!path.isAbsolute(file)&&!file.includes('\\');
async function sources(folder){for(const entry of await fs.readdir(path.join(root,folder),{withFileTypes:true})){if(entry.isSymbolicLink())throw Error('Linked source');const file=folder+'/'+entry.name;if(entry.isDirectory())await sources(file);else if(/\.(js|css)(\.(gz|br))?$/.test(file))overlays.add(file);}}
await sources('src');
for(const asset of [...world.assets,...world.externalTextures]){
 const file=asset.url.replace(/^\//,'');if(!valid(file)||!file.startsWith('assets/'))throw Error('Invalid asset URL');
 if(await digest(path.join(root,file))!==asset.sha256||(await fs.stat(path.join(root,file))).size!==asset.bytes)throw Error('Actual asset differs '+asset.url);
 overlays.add(file);for(const suffix of ['.gz','.br'])try{await fs.access(path.join(root,file+suffix));overlays.add(file+suffix);}catch(error){if(error.code!=='ENOENT')throw error;}
}
for(const parent of ['.runtime','.runtime/world-v1-published'])if((await fs.lstat(path.join(root,parent))).isSymbolicLink())throw Error('Redirected publication parent');
await fs.mkdir(target);const files=[],previous=new Map(baseline.files.map(file=>[file.file,file]));
for(const file of [...new Set([...previous.keys(),...overlays])].sort()){
 if(!valid(file))throw Error('Invalid frozen path');const current=overlays.has(file),source=path.join(current?root:base,file),destination=path.join(target,file),metadata=await fs.stat(source),sha256=await digest(source);
 if(!current&&sha256!==previous.get(file).sha256)throw Error('Frozen I altered '+file);
 await fs.mkdir(path.dirname(destination),{recursive:true});await fs.copyFile(source,destination,constants.COPYFILE_EXCL);await fs.utimes(destination,metadata.atime,metadata.mtime);if(await digest(destination)!==sha256)throw Error('Copy differs '+file);
 files.push({file,bytes:metadata.size,sha256,source:current?'J-local-current-source':baseBuild});
}
for(const file of overlays)if(await digest(path.join(root,file))!==files.find(item=>item.file===file).sha256)throw Error('Source changed during freeze '+file);
await fs.symlink(path.join(root,'node_modules'),path.join(target,'node_modules'),process.platform==='win32'?'junction':'dir');
const report={schemaVersion:1,completed:true,build,baseBuild,relativeRoot,entry:'world-v1-server.mjs',createdAt:new Date().toISOString(),files,bytes:files.reduce((sum,file)=>sum+file.bytes,0),allSourceAndTargetHashesMatch:true,dependencyReuse:baseline.dependencyReuse,serverRestarted:false,pointerSwitched:false,formalRelease:false,userVisualApproval:false,localOnly:true,verification:{file:'output/J-local-checkpoint-verification.json',sha256:await digest(path.join(root,'output/J-local-checkpoint-verification.json'))},scope:{canonicalCharacters:100,all100FinalArtAccepted:false,bookshopSource:world['shop-books-h2'].source,otherFiveWiderShopsIntegrated:true,fullWorldAcceptance:false,networkAcceptanceDeferred:true}};
await fs.writeFile(path.join(target,'publication.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});await fs.writeFile(path.join(root,'output/world-v1-J-freeze.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({build,files:files.length,bytes:report.bytes,localOnly:true,pointerSwitched:false}));
