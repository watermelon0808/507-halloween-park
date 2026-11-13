import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=fileURLToPath(new URL('../',import.meta.url)),dest=path.join(root,'output/live16');
await fs.mkdir(dest,{recursive:true});await fs.mkdir(path.join(dest,'output'),{recursive:true});
await fs.cp(path.join(root,'src'),path.join(dest,'src'),{recursive:true});
for(const name of ['server.mjs','index.html','package.json','package-lock.json'])await fs.copyFile(path.join(root,name),path.join(dest,name));
try{await fs.symlink(path.join(root,'node_modules'),path.join(dest,'node_modules'),'junction');}catch(e){if(e.code!=='EEXIST')throw e;}
async function link(source,target){await fs.mkdir(target,{recursive:true});for(const e of await fs.readdir(source,{withFileTypes:true})){const a=path.join(source,e.name),b=path.join(target,e.name);if(e.isDirectory())await link(a,b);else try{await fs.link(a,b);}catch(error){if(error.code!=='EEXIST')throw error;}}}
await link(path.join(root,'assets/park'),path.join(dest,'assets/park'));
const publication=JSON.parse(await fs.readFile(path.join(root,'output/game16-publication.json'),'utf8'));
for(const entry of publication.files){const bytes=await fs.readFile(path.join(dest,entry.file));if(createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw Error('Frozen source differs from published 0.16: '+entry.file);}
await fs.writeFile(path.join(root,'output/release16-frozen.json'),JSON.stringify({version:'0.16.0',path:'output/live16',verifiedAt:new Date().toISOString(),runtimeAssetsHardLinked:true,sourceCopied:true,filesVerified:publication.files.length},null,2)+'\n');
console.log('Verified isolated 0.16 runtime');
