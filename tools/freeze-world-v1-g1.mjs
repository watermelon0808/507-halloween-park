import fs from'node:fs/promises';import{createReadStream,constants}from'node:fs';import path from'node:path';import{createHash}from'node:crypto';
const root=path.resolve(import.meta.dirname,'..'),build='20261114G1',baseBuild='20261114G',base=path.join(root,'.runtime/world-v1-published',baseBuild),relativeRoot='.runtime/world-v1-published/'+build,target=path.join(root,relativeRoot);
async function digest(file){const h=createHash('sha256');for await(const bytes of createReadStream(file))h.update(bytes);return h.digest('hex');}
const baseline=JSON.parse(await fs.readFile(path.join(base,'publication.json'),'utf8')),world=JSON.parse(await fs.readFile(path.join(root,'assets/world-v1/world.json'),'utf8'));
if(!baseline.completed||baseline.build!==baseBuild)throw Error('Verified frozen baseline required');
if(world.indoorGamesG?.rooms.length!==54||world.indoorResidents.length!==54||world.lakeLife.art.source!=='assets/production/world-v1/lake-life-g-06/editable.blend')throw Error('Unexpected G functional manifest');
if(world.paradeCast.characters.some(d=>d.visualReview==='G-candidate-not-final'))throw Error('Unaccepted G characters must stay separate from the gameplay milestone');
const overlays=new Set(['world-v1-server.mjs','public/world-v1.html','public/world-v1-cast.html','assets/world-v1/world.json']);
async function sourceFiles(folder){for(const entry of await fs.readdir(path.join(root,folder),{withFileTypes:true})){if(entry.isSymbolicLink())throw Error('Unexpected linked source');const file=folder+'/'+entry.name;if(entry.isDirectory())await sourceFiles(file);else if(/\.(js|css)$/.test(file))overlays.add(file);}}
await sourceFiles('src');
for(const a of world.assets){const file=a.url.replace(/^\//,'');if(!file.startsWith('assets/')||file.includes('..')||path.isAbsolute(file))throw Error('Invalid runtime path');if(await digest(path.join(root,file))!==a.sha256)throw Error('Actual asset SHA mismatch '+a.id);overlays.add(file);try{await fs.access(path.join(root,file+'.gz'));overlays.add(file+'.gz');}catch(e){if(e.code!=='ENOENT')throw e;}}
for(const parent of['.runtime','.runtime/world-v1-published'])if((await fs.lstat(path.join(root,parent))).isSymbolicLink())throw Error('Publication parent redirected');
await fs.mkdir(target);const files=[];
for(const file of [...new Set([...baseline.files.map(f=>f.file),...overlays])].sort()){
 if(file.includes('..')||path.isAbsolute(file))throw Error('Invalid frozen path');const source=path.join(overlays.has(file)?root:base,file),dest=path.join(target,file),metadata=await fs.stat(source),sourceSha256=await digest(source);
 if(!overlays.has(file)&&sourceSha256!==baseline.files.find(r=>r.file===file).sha256)throw Error('Frozen baseline altered '+file);
 await fs.mkdir(path.dirname(dest),{recursive:true});await fs.copyFile(source,dest,constants.COPYFILE_EXCL);await fs.utimes(dest,metadata.atime,metadata.mtime);if(await digest(dest)!==sourceSha256)throw Error('Frozen copy mismatch '+file);
 files.push({file,bytes:metadata.size,sha256:sourceSha256,source:overlays.has(file)?'G-functional-current-source':baseBuild});
}
for(const file of overlays)if(await digest(path.join(root,file))!==files.find(f=>f.file===file).sha256)throw Error('Source changed while freezing '+file);
await fs.symlink(path.join(root,'node_modules'),path.join(target,'node_modules'),process.platform==='win32'?'junction':'dir');
const report={schemaVersion:1,completed:true,build,baseBuild,relativeRoot,entry:'world-v1-server.mjs',publishedAt:new Date().toISOString(),files,bytes:files.reduce((s,f)=>s+f.bytes,0),allSourceAndTargetHashesMatch:true,dependencyReuse:baseline.dependencyReuse,serverRestarted:false,pointerSwitched:false,formalRelease:false,userVisualApproval:false,GCharacterCandidatesIntegrated:false,scope:{additionalOperatingSpaces:54,indoorRooms:38,buildingUnits:31,openServiceShelters:16,preservedFRooms:7,lakeStops:6}};
await fs.writeFile(path.join(target,'publication.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});await fs.writeFile(path.join(root,'output/world-v1-G1-freeze.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({build,files:files.length,bytes:report.bytes,pointerSwitched:false}));
