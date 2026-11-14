import fs from'node:fs/promises';import path from'node:path';import{createHash}from'node:crypto';import{gzipSync}from'node:zlib';
export const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function registerAuthoredAsset(world,layoutPath,{root=path.resolve(import.meta.dirname,'..'),kind='authored-g'}={}){
 const layout=typeof layoutPath==='string'?JSON.parse(await fs.readFile(path.join(root,layoutPath),'utf8')):structuredClone(layoutPath);
 if(!/^[a-z0-9][a-z0-9-]*$/.test(layout.id||''))throw Error('Invalid authored asset id');
 for(const key of['source','runtime']){const p=path.resolve(root,layout[key]??''),relative=path.relative(root,p);if(relative.startsWith('..')||path.isAbsolute(relative))throw Error('Source outside project');const bytes=await fs.readFile(p);if(sha(bytes)!==layout[key+'Sha256'])throw Error('Authored '+key+' hash differs: '+layout.id);}
 const bytes=await fs.readFile(path.join(root,layout.runtime)),url='/assets/world-v1/'+layout.id+'.glb';await fs.writeFile(path.join(root,url),bytes);await fs.writeFile(path.join(root,url+'.gz'),gzipSync(bytes,{level:6}));
 world.assets=world.assets.filter(a=>a.id!==layout.id);world.assets.push({id:layout.id,url,kind,bytes:bytes.length,sha256:sha(bytes)});world[layout.id]={...layout,runtime:url,runtimeIntegrated:true,userApproved:false};return layout;
}
