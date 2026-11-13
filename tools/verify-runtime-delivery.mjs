import { readdir,readFile,writeFile } from 'node:fs/promises';
import http from 'node:http';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const base=fileURLToPath(new URL('../',import.meta.url)),files=[];
async function list(dir){for(const item of await readdir(dir,{withFileTypes:true})){const file=path.join(dir,item.name);if(item.isDirectory())await list(file);else if(file.endsWith('.glb'))files.push(file);}}
function request(url,headers){return new Promise((resolve,reject)=>{http.get(url,{headers},response=>{const chunks=[];response.on('data',chunk=>chunks.push(chunk));response.on('end',()=>resolve({status:response.statusCode,headers:response.headers,body:Buffer.concat(chunks)}));response.on('error',reject);}).on('error',reject);});}
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
await list(path.join(base,'assets/park'));const results=[];
for(const file of files){
  const relative=path.relative(base,file).replaceAll('\\','/'),url='http://localhost:8787/'+relative,original=await readFile(file),result=await request(url,{'Accept-Encoding':'gzip'});
  if(result.status!==200)throw Error(`${relative}: HTTP ${result.status}`);
  const decoded=result.headers['content-encoding']==='gzip'?gunzipSync(result.body):result.body;
  if(sha(original)!==sha(decoded))throw Error(`${relative}: body differs from source`);
  if(result.headers['content-type']!=='model/gltf-binary')throw Error(`${relative}: unexpected content type`);
  const cached=await request(url,{'Accept-Encoding':'gzip','If-None-Match':result.headers.etag});
  if(cached.status!==304||cached.body.length)throw Error(`${relative}: cache validation failed`);
  results.push({file:relative,status:result.status,encoding:result.headers['content-encoding']||'identity',originalBytes:original.length,transferredBytes:result.body.length,sha256:sha(decoded),cacheStatus:cached.status});
}
const sidecar=await request('http://localhost:8787/assets/park/zones/sky.glb.gz',{});
if(sidecar.status!==404)throw Error('Compression sidecar must not be a separate public endpoint');
const report={createdAt:new Date().toISOString(),allPassed:true,files:results,sidecarStatus:sidecar.status};
await writeFile(new URL('../output/runtime-delivery-verification.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({allPassed:true,files:results.length,sourceBytes:results.reduce((n,r)=>n+r.originalBytes,0),wireBytes:results.reduce((n,r)=>n+r.transferredBytes,0),sidecarStatus:sidecar.status}));
