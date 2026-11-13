import { readdir, readFile, writeFile, stat, rename } from 'node:fs/promises';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=fileURLToPath(new URL('../assets/park/',import.meta.url)),compress=promisify(gzip),records=[];
async function visit(directory){
  for(const entry of await readdir(directory,{withFileTypes:true})){
    const file=path.join(directory,entry.name);
    if(entry.isDirectory()){await visit(file);continue;}
    if(!entry.name.endsWith('.glb'))continue;
    const source=await stat(file),target=file+'.gz',input=await readFile(file),after=await stat(file);
    if(source.size!==after.size||source.mtimeMs!==after.mtimeMs||input.readUInt32LE(8)!==input.length)throw Error(`Model changed during compression: ${entry.name}`);
    const bytes=await compress(input,{level:9}),temporary=target+'.tmp';
    await writeFile(temporary,bytes);await rename(temporary,target);const cached=await stat(target);
    records.push({file:path.relative(root,file).replaceAll('\\','/'),bytes:source.size,gzipBytes:cached.size,saving:Math.round((1-cached.size/source.size)*1000)/10});
  }
}
await visit(root);
const report={createdAt:new Date().toISOString(),encoding:'gzip',originalsPreserved:true,files:records,bytes:records.reduce((sum,r)=>sum+r.bytes,0),gzipBytes:records.reduce((sum,r)=>sum+r.gzipBytes,0)};
await writeFile(new URL('../output/runtime-compression.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({files:records.length,bytes:report.bytes,gzipBytes:report.gzipBytes,saving:Math.round((1-report.gzipBytes/report.bytes)*1000)/10}));
