import fs from'node:fs/promises';import{createReadStream,constants}from'node:fs';import path from'node:path';import{createHash}from'node:crypto';
const root=path.resolve(import.meta.dirname,'..'),build='20261114H1',baseBuild='20261114H',base=path.join(root,'.runtime/world-v1-published',baseBuild),relativeRoot='.runtime/world-v1-published/'+build,target=path.join(root,relativeRoot);
async function digest(file){const h=createHash('sha256');for await(const b of createReadStream(file))h.update(b);return h.digest('hex');}
const baseline=JSON.parse(await fs.readFile(path.join(base,'publication.json'),'utf8')),world=JSON.parse(await fs.readFile(path.join(root,'assets/world-v1/world.json'),'utf8'));
if(!baseline.completed||baseline.build!==baseBuild||world.build!==build||world.paradeCast.characters.length!==100||world.deliveryH.selectedCharacterCandidates.length!==4)throw Error('Unexpected H candidate or frozen baseline');
const overlays=new Set(['world-v1-server.mjs','public/world-v1.html','public/world-v1-cast.html','assets/world-v1/world.json']);
const valid=file=>!file.includes('..')&&!path.isAbsolute(file)&&!file.includes('\\');
async function sourceFiles(folder){for(const entry of await fs.readdir(path.join(root,folder),{withFileTypes:true})){if(entry.isSymbolicLink())throw Error('Linked source');const file=folder+'/'+entry.name;if(entry.isDirectory())await sourceFiles(file);else if(/\.(js|css)(\.(gz|br))?$/.test(file))overlays.add(file);}}
await sourceFiles('src');
for(const a of[...world.assets,...world.externalTextures]){const file=a.url.replace(/^\//,'');if(!valid(file)||!file.startsWith('assets/'))throw Error('Invalid asset URL');if(await digest(path.join(root,file))!==a.sha256||(await fs.stat(path.join(root,file))).size!==a.bytes)throw Error('Actual asset differs '+a.url);overlays.add(file);for(const suffix of['.gz','.br'])try{await fs.access(path.join(root,file+suffix));overlays.add(file+suffix);}catch(e){if(e.code!=='ENOENT')throw e;}}
for(const parent of['.runtime','.runtime/world-v1-published'])if((await fs.lstat(path.join(root,parent))).isSymbolicLink())throw Error('Publication parent redirected');
await fs.mkdir(target);const files=[];
for(const file of[...new Set([...baseline.files.map(f=>f.file),...overlays])].sort()){
 if(!valid(file))throw Error('Invalid frozen path');const current=overlays.has(file),source=path.join(current?root:base,file),dest=path.join(target,file),metadata=await fs.stat(source),sha256=await digest(source);
 if(!current&&sha256!==baseline.files.find(f=>f.file===file).sha256)throw Error('Frozen G1 altered '+file);
 await fs.mkdir(path.dirname(dest),{recursive:true});await fs.copyFile(source,dest,constants.COPYFILE_EXCL);await fs.utimes(dest,metadata.atime,metadata.mtime);if(await digest(dest)!==sha256)throw Error('Copy differs '+file);
 files.push({file,bytes:metadata.size,sha256,source:current?'H-current-source':baseBuild});
}
for(const file of overlays)if(await digest(path.join(root,file))!==files.find(f=>f.file===file).sha256)throw Error('Source changed during freeze '+file);
await fs.symlink(path.join(root,'node_modules'),path.join(target,'node_modules'),process.platform==='win32'?'junction':'dir');
const report={schemaVersion:1,completed:true,build,baseBuild,relativeRoot,entry:'world-v1-server.mjs',publishedAt:new Date().toISOString(),files,bytes:files.reduce((n,f)=>n+f.bytes,0),allSourceAndTargetHashesMatch:true,dependencyReuse:baseline.dependencyReuse,serverRestarted:false,pointerSwitched:false,formalRelease:false,userVisualApproval:false,scope:{sourceReviewedCharacterCandidates:4,canonicalCharacters:100,all100FinalArtAccepted:false,losslessDelivery:true,skyGeometryReplaced:true,skyArtAccepted:false}};
await fs.writeFile(path.join(target,'publication.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});await fs.writeFile(path.join(root,'output/world-v1-H1-freeze.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({build,files:files.length,bytes:report.bytes,pointerSwitched:false}));
