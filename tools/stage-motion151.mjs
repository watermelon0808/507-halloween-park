import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),qa=path.join(root,'output','qa151');
await fs.mkdir(qa,{recursive:true});await fs.mkdir(path.join(qa,'output'),{recursive:true});
for(const name of ['src','public'])try{await fs.cp(path.join(root,name),path.join(qa,name),{recursive:true});}catch(e){if(name!=='public'||e.code!=='ENOENT')throw e;}
for(const name of ['server.mjs','index.html','package.json','package-lock.json'])await fs.copyFile(path.join(root,name),path.join(qa,name));
for(const name of ['node_modules','assets'])try{await fs.symlink(path.join(root,name),path.join(qa,name),'junction');}catch(e){if(e.code!=='EEXIST')throw e;}
console.log(qa);
