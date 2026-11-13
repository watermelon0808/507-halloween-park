import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
const root=fileURLToPath(new URL('../',import.meta.url)),qa=path.resolve(root,process.argv[2]||'output/qa16');
if(!qa.startsWith(root))throw Error('QA destination must stay inside this workspace');
await fs.mkdir(qa,{recursive:true});await fs.mkdir(path.join(qa,'output'),{recursive:true});
for(const name of ['src','tests'])await fs.cp(path.join(root,name),path.join(qa,name),{recursive:true});
for(const name of ['server.mjs','index.html','package.json','package-lock.json'])await fs.copyFile(path.join(root,name),path.join(qa,name));
try{await fs.symlink(path.join(root,'node_modules'),path.join(qa,'node_modules'),'junction');}catch(e){if(e.code!=='EEXIST')throw e;}
async function link(dir,dest){await fs.mkdir(dest,{recursive:true});for(const item of await fs.readdir(dir,{withFileTypes:true})){const source=path.join(dir,item.name),out=path.join(dest,item.name);if(item.isDirectory())await link(source,out);else{if(/(?:trial|expedition)\.glb(?:\.gz)?$/.test(item.name))continue;try{await fs.link(source,out);}catch(e){if(e.code!=='EEXIST')throw e;}}}}
await link(path.join(root,'assets/park'),path.join(qa,'assets/park'));
for(const id of ['trial','expedition']){const bytes=await fs.readFile(path.join(root,'assets/production/pool-content-v4/runtime',id+'.glb'));await fs.writeFile(path.join(qa,'assets/park/zones',id+'.glb'),bytes);await fs.writeFile(path.join(qa,'assets/park/zones',id+'.glb.gz'),gzipSync(bytes,{level:9}));}
const index=path.join(qa,'index.html');await fs.writeFile(index,(await fs.readFile(index,'utf8')).replace('试玩 0.15.1','试玩 0.16'));
console.log(qa);
