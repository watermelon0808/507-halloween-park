import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),stable=path.join(root,'output/qa151'),dest=path.join(root,'output/live152');
await fs.mkdir(dest,{recursive:true});await fs.mkdir(path.join(dest,'output'),{recursive:true});
await fs.cp(path.join(stable,'src'),path.join(dest,'src'),{recursive:true});
for(const name of ['index.html','package.json','package-lock.json'])await fs.copyFile(path.join(stable,name),path.join(dest,name));
for(const name of ['src/action-rules.js','src/main.js','src/adventure-client.js'])await fs.copyFile(path.join(root,name),path.join(dest,name));
let server=await fs.readFile(path.join(stable,'server.mjs'),'utf8');
const before='player.action = action; player.actionData = { effectDone: false, ...payload }; player.moving = false;';
if(!server.includes(before))throw Error('The 0.15.1 server snapshot changed');
server=server.replace(before,'player.action = action; player.actionData = { effectDone: false, ...payload }; if(isActionMovementLocked(action,clock()/1000))player.moving=false;');
await fs.writeFile(path.join(dest,'server.mjs'),server);
const index=path.join(dest,'index.html');await fs.writeFile(index,(await fs.readFile(index,'utf8')).replace('试玩 0.15.1','试玩 0.15.2'));
for(const name of ['package.json','package-lock.json']){const p=path.join(dest,name),j=JSON.parse(await fs.readFile(p,'utf8'));j.version='0.15.2';if(j.packages?.[''])j.packages[''].version='0.15.2';await fs.writeFile(p,JSON.stringify(j,null,2)+'\n');}
for(const name of ['node_modules','assets'])try{await fs.symlink(path.join(root,name),path.join(dest,name),'junction');}catch(e){if(e.code!=='EEXIST')throw e;}
console.log(dest);
