import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
const root=path.resolve(import.meta.dirname,'..'),base=path.join(root,'.runtime/world-v1-published/20261116K3S');
const manifest=JSON.parse(await fs.readFile(path.join(base,'publication.json'),'utf8')),records=new Map(manifest.files.map(row=>[row.file,row])),seen=new Set(),different=[];
async function visit(file){
 if(seen.has(file))return;seen.add(file);
 const text=await fs.readFile(path.join(root,file),'utf8'),hash=createHash('sha256').update(text).digest('hex'),row=records.get(file);
 if(!row||row.sha256!==hash)different.push({file,inBase:!!row,bytes:Buffer.byteLength(text),sha256:hash});
 for(const match of text.matchAll(/^(?:import|export)\s+(?:[^'";]*?\s+from\s*)?['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]/gm)){
  const value=match[1]??match[2];if(!value.startsWith('.'))continue;
  const relative=path.posix.normalize(path.posix.join(path.posix.dirname(file),value));if(!relative.startsWith('src/')||!relative.endsWith('.js'))throw Error('Unexpected source import '+relative);await visit(relative);
 }
}
await visit('src/world-v1/client.js');console.log(JSON.stringify({modules:seen.size,different},null,2));
