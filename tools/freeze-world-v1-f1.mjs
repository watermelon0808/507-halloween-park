import fs from'node:fs/promises';import{createReadStream,constants}from'node:fs';import path from'node:path';import{createHash}from'node:crypto';
const root=path.resolve(import.meta.dirname,'..'),build='20261114F1',baseBuild='20261114F',base=path.join(root,'.runtime/world-v1-published',baseBuild),relativeRoot='.runtime/world-v1-published/'+build,target=path.join(root,relativeRoot);
const overlays=new Set(['world-v1-server.mjs','src/world-v1/client.js','src/world-v1/scene.js','src/world-v1/ride-display.js','src/world-v1/region-location.js','src/world-v1/visitor-map.js','src/world-v1/spirit-system.js','src/world-v1/spirit-motion.js','src/world-v1/world.css','src/sky.js','public/world-v1.html','assets/world-v1/world.json','assets/world-v1/sky-landmark-lod-g.glb','assets/world-v1/sky-landmark-lod-g.glb.gz']);
async function digest(file){const h=createHash('sha256');for await(const b of createReadStream(file))h.update(b);return h.digest('hex');}
const baseline=JSON.parse(await fs.readFile(path.join(base,'publication.json'),'utf8'));if(!baseline.completed||baseline.build!==baseBuild)throw Error('Frozen F baseline incomplete');
for(const d of['.runtime','.runtime/world-v1-published'])if((await fs.lstat(path.join(root,d))).isSymbolicLink())throw Error('Redirected publication parent');
await fs.mkdir(target);const records=[];
for(const file of[...new Set([...baseline.files.map(r=>r.file),...overlays])].sort()){
 if(file.includes('..')||path.isAbsolute(file))throw Error('Publication path outside workspace');const source=path.join(overlays.has(file)?root:base,file),dest=path.join(target,file),metadata=await fs.stat(source),sourceSha256=await digest(source);await fs.mkdir(path.dirname(dest),{recursive:true});
 if(!overlays.has(file)&&sourceSha256!==baseline.files.find(r=>r.file===file)?.sha256)throw Error('Frozen F file differs: '+file);
 if(file==='public/world-v1.html')await fs.writeFile(dest,(await fs.readFile(source,'utf8')).replaceAll(baseBuild,build),{flag:'wx'});
 else if(file==='assets/world-v1/world.json'){const w=JSON.parse(await fs.readFile(source));w.build=build;await fs.writeFile(dest,JSON.stringify(w,null,2)+'\n',{flag:'wx'});}
 else{await fs.copyFile(source,dest,constants.COPYFILE_EXCL);await fs.utimes(dest,metadata.atime,metadata.mtime);if(await digest(dest)!==sourceSha256)throw Error('Copy SHA differs: '+file);}
 records.push({file,bytes:(await fs.stat(dest)).size,sha256:await digest(dest),sourceSha256,source:overlays.has(file)?'F1-runtime-and-distant-skyline-overlay':baseBuild});
}
for(const file of overlays)if(await digest(path.join(root,file))!==records.find(r=>r.file===file).sourceSha256)throw Error('Source changed while freezing: '+file);
await fs.symlink(path.join(root,'node_modules'),path.join(target,'node_modules'),process.platform==='win32'?'junction':'dir');
const report={schemaVersion:1,completed:true,build,baseBuild,relativeRoot,entry:'world-v1-server.mjs',publishedAt:new Date().toISOString(),files:records,bytes:records.reduce((s,r)=>s+r.bytes,0),allSourceAndTargetHashesMatch:true,overlayFiles:[...overlays],dependencyReuse:baseline.dependencyReuse,serverRestarted:false,pointerSwitched:false,GCharacterAndInteriorWorkExcluded:true};
await fs.writeFile(path.join(target,'publication.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});await fs.mkdir(path.join(root,'output'),{recursive:true});await fs.writeFile(path.join(root,'output/world-v1-F1-freeze.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({build,files:records.length,bytes:report.bytes,pointerSwitched:false}));
