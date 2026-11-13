import fs from 'node:fs/promises';
import {createReadStream,constants} from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';

const workspace=path.resolve(fileURLToPath(new URL('../',import.meta.url)));
const regions=['common','sky','forest','underground','ocean','academy','ancient','anime'];
const parkModels=['skeleton-soldier.glb','broom-v1.glb','fishing-action-props.glb'];
const inside=(root,file)=>{const relative=path.relative(root,file);if(relative.startsWith('..')||path.isAbsolute(relative))throw Error('Path leaves workspace: '+file);return file;};
async function digest(file){const hash=createHash('sha256');for await(const bytes of createReadStream(file))hash.update(bytes);return hash.digest('hex');}
async function filesUnder(root,relative){
 inside(root,await fs.realpath(path.join(root,relative)));
 const entry=await fs.lstat(path.join(root,relative));
 if(entry.isSymbolicLink())throw Error('Source links are not copied: '+relative);
 if(entry.isFile())return[relative];
 if(!entry.isDirectory())throw Error('Not a regular source: '+relative);
 const files=[];for(const name of(await fs.readdir(path.join(root,relative))).sort())files.push(...await filesUnder(root,path.posix.join(relative,name)));return files;
}

// Manual publication only. Importing this tool or starting the server never publishes.
export async function publishWorldV1Preview({root=workspace,build}={}){
 root=inside(workspace,await fs.realpath(path.resolve(root)));
 if(typeof build!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(build))throw Error('Supply an unused build name: --build 20261114B');
 const runtime=path.join(root,'.runtime'),published=path.join(runtime,'world-v1-published'),relativeRoot='.runtime/world-v1-published/'+build,target=inside(root,path.join(root,relativeRoot));
 // Reject redirected output parents before creating or copying anything.
 for(const folder of[root,runtime,published]){try{if((await fs.lstat(folder)).isSymbolicLink())throw Error('Publication directory must not be a link: '+folder);}catch(error){if(error.code!=='ENOENT')throw error;}}
 const selected=['world-v1-server.mjs','server.mjs','package.json','package-lock.json','src','assets/world-v1',...regions.map(id=>`assets/production/world-v1/regions/${id}/layout.json`)];
 const publicPages=(await fs.readdir(path.join(root,'public'))).filter(name=>/^world-v1.*\.html$/.test(name)).sort();
 if(!publicPages.includes('world-v1.html'))throw Error('Missing public/world-v1.html');
 selected.push(...publicPages.map(name=>'public/'+name));
 for(const name of parkModels){const file='assets/park/'+name;selected.push(file);try{await fs.access(path.join(root,file+'.gz'));selected.push(file+'.gz');}catch(error){if(error.code!=='ENOENT')throw error;}}
 const files=(await Promise.all(selected.map(file=>filesUnder(root,file)))).flat().sort();
 for(const name of['three','ws','qrcode'])await fs.access(path.join(root,'node_modules',name,'package.json'));
 await fs.mkdir(published,{recursive:true});
 await fs.mkdir(target); // Existing builds, including failed partial copies, are never overwritten.
 const records=[];
 for(const file of files){
  const source=path.join(root,file),destination=inside(target,path.join(target,file)),metadata=await fs.stat(source),sha256=await digest(source);
  await fs.mkdir(path.dirname(destination),{recursive:true});await fs.copyFile(source,destination,constants.COPYFILE_EXCL);
  await fs.utimes(destination,metadata.atime,metadata.mtime); // Retain gzip freshness semantics.
  if((await fs.stat(destination)).size!==metadata.size||await digest(destination)!==sha256)throw Error('Copy differs: '+file);
  records.push({file,bytes:metadata.size,sha256});
 }
 // Reject changes observed during copying; freeze edits before manual publication.
 const after=(await Promise.all(selected.map(file=>filesUnder(root,file)))).flat().sort();
 if(JSON.stringify(publicPages)!==JSON.stringify((await fs.readdir(path.join(root,'public'))).filter(name=>/^world-v1.*\.html$/.test(name)).sort()))throw Error('Public page list changed during publication');
 if(JSON.stringify(files)!==JSON.stringify(after))throw Error('Source file list changed during publication; use a new build after freezing edits');
 for(const row of records)if(await digest(path.join(root,row.file))!==row.sha256)throw Error('Source changed during publication: '+row.file);
 await fs.symlink(path.join(root,'node_modules'),path.join(target,'node_modules'),process.platform==='win32'?'junction':'dir');
 const report={schemaVersion:1,completed:true,build,publishedAt:new Date().toISOString(),relativeRoot,entry:'world-v1-server.mjs',files:records,bytes:records.reduce((sum,row)=>sum+row.bytes,0),allSourceAndTargetHashesMatch:true,dependencyReuse:{path:'node_modules',mode:'shared-link; publisher does not write dependencies',packageLockSha256:records.find(row=>row.file==='package-lock.json').sha256},serverRestarted:false};
 const reportFile=path.join(target,'publication.json');await fs.writeFile(reportFile,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 const pointer={schemaVersion:1,build,relativeRoot,entry:report.entry,reportSha256:await digest(reportFile)},temporary=path.join(runtime,'world-v1-current.'+randomUUID()+'.tmp');
 const handle=await fs.open(temporary,'wx');try{await handle.writeFile(JSON.stringify(pointer,null,2)+'\n');await handle.sync();}finally{await handle.close();}
 await fs.rename(temporary,path.join(runtime,'world-v1-current.json')); // Last step: atomic pointer switch only.
 return report;
}

if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 try{if(process.argv.length!==4||process.argv[2]!=='--build')throw Error('Usage: node tools/publish-world-v1-preview.mjs --build <unused-build>');const report=await publishWorldV1Preview({build:process.argv[3]});console.log(JSON.stringify({published:true,build:report.build,relativeRoot:report.relativeRoot,files:report.files.length,bytes:report.bytes,allSourceAndTargetHashesMatch:true,serverRestarted:false},null,2));}
 catch(error){console.error('Preview publication failed; the current pointer was not switched:',error.message);process.exitCode=1;}
}
