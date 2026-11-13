import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),qa=path.resolve(root,process.argv[2]||'output/qa17');
if(!qa.startsWith(root))throw Error('Preview must stay inside the workspace');
await fs.mkdir(qa,{recursive:true});await fs.mkdir(path.join(qa,'output'),{recursive:true});
for(const name of ['src','tests'])await fs.cp(path.join(root,name),path.join(qa,name),{recursive:true});
for(const name of ['server.mjs','index.html','package.json','package-lock.json'])await fs.copyFile(path.join(root,name),path.join(qa,name));
try{await fs.symlink(path.join(root,'node_modules'),path.join(qa,'node_modules'),'junction');}catch(e){if(e.code!=='EEXIST')throw e;}
async function link(source,dest){await fs.mkdir(dest,{recursive:true});for(const e of await fs.readdir(source,{withFileTypes:true})){const a=path.join(source,e.name),b=path.join(dest,e.name);if(e.isDirectory())await link(a,b);else try{await fs.link(a,b);}catch(error){if(error.code!=='EEXIST')throw error;}}}
await link(path.join(root,'assets/park'),path.join(qa,'assets/park'));
const index=path.join(qa,'index.html');await fs.writeFile(index,(await fs.readFile(index,'utf8')).replace('试玩 0.16','试玩 0.17'));
for(const name of ['package.json','package-lock.json']){const p=path.join(qa,name),j=JSON.parse(await fs.readFile(p,'utf8'));j.version='0.17.0';if(j.packages?.[''])j.packages[''].version='0.17.0';await fs.writeFile(p,JSON.stringify(j,null,2)+'\n');}
console.log(qa);
