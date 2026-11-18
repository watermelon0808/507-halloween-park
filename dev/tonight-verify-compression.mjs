import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gunzipSync,brotliDecompressSync} from 'node:zlib';

const root=path.resolve(import.meta.dirname,'..'),candidate=JSON.parse(await fs.readFile(path.join(root,'.runtime/tonight-candidate.json'),'utf8'));
const origin='http://127.0.0.1:'+candidate.backendPort,frozen=path.join(root,'.runtime/world-v1-published',candidate.package),publication=JSON.parse(await fs.readFile(path.join(frozen,'publication.json'),'utf8'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex'),checks=[];
async function request(relative,{method='GET',headers={}}={}){
 return await new Promise((resolve,reject)=>{
  const req=http.request(new URL(relative,origin),{method,headers,timeout:10000},response=>{
   const chunks=[];let count=0;response.on('data',bytes=>{count+=bytes.length;if(count>32*1024*1024){response.destroy(Error('Local verification response exceeds cap'));return;}chunks.push(bytes);});response.on('error',reject);response.on('end',()=>resolve({status:response.statusCode,headers:response.headers,body:Buffer.concat(chunks)}));
  });req.on('error',reject);req.on('timeout',()=>req.destroy(Error('Local request timeout')));req.end();
 });
}
let failure=null;
try{
 assert.equal(publication.playerCompression.length,6);
 for(const row of publication.playerCompression){
  for(const [encoding,key,decode]of [['gzip','gzip',gunzipSync],['br','brotli',brotliDecompressSync]]){
   const response=await request('/'+row.file,{headers:{'Accept-Encoding':encoding}}),sidecar=row[key];
   assert.equal(response.status,200);assert.equal(response.headers['content-encoding'],encoding);assert.match(response.headers.vary,/Accept-Encoding/);assert.equal(Number(response.headers['content-length']),sidecar.bytes);assert.equal(response.body.length,sidecar.bytes);assert.equal(sha(response.body),sidecar.sha256);const decoded=decode(response.body);assert.equal(decoded.length,row.identityBytes);assert.equal(sha(decoded),row.identitySha256);
   checks.push({id:'negotiated-player-compression-byte-exact',path:'/'+row.file,encoding,wireBytes:response.body.length,identityBytes:decoded.length,passed:true});
  }
  for(const suffix of ['.gz','.br']){const response=await request('/'+row.file+suffix,{method:'HEAD'});assert.equal(response.status,404);checks.push({id:'direct-sidecar-private',path:'/'+row.file+suffix,status:response.status,passed:true});}
  if(row.file.endsWith('.glb')){
   const response=await request('/'+row.file,{headers:{'Accept-Encoding':'br,gzip','Range':'bytes=0-4095'}});assert.equal(response.status,206);assert.equal(response.headers['content-encoding'],undefined);assert.equal(response.headers['content-range'],'bytes 0-4095/'+row.identityBytes);assert.equal(response.body.length,4096);const source=await fs.open(path.join(frozen,row.file),'r'),expected=Buffer.alloc(4096);try{await source.read(expected,0,4096,0);}finally{await source.close();}assert.deepEqual(response.body,expected);checks.push({id:'compressed-capable-model-range-stays-identity',path:'/'+row.file,rangeBytes:4096,passed:true});
  }
 }
 const selected=publication.playerCompression.find(row=>row.file.endsWith('runtime-profile.json'));
 const head=await request('/'+selected.file,{method:'HEAD',headers:{'Accept-Encoding':'br'}});assert.equal(head.status,200);assert.equal(head.headers['content-encoding'],'br');assert.equal(head.body.length,0);assert.equal(Number(head.headers['content-length']),selected.brotli.bytes);checks.push({id:'compressed-head-no-body-correct-length',encoding:'br',bytes:selected.brotli.bytes,passed:true});
 const weighted=await request('/'+selected.file,{headers:{'Accept-Encoding':'br;q=0.1,gzip;q=1'}});assert.equal(weighted.status,200);assert.equal(weighted.headers['content-encoding'],'gzip');assert.equal(sha(weighted.body),selected.gzip.sha256);checks.push({id:'compression-explicit-quality-order',encoding:'gzip',passed:true});
 const compressedRange=await request('/'+selected.file,{headers:{'Accept-Encoding':'br,gzip,identity;q=0','Range':'bytes=0-99'}});assert.equal(compressedRange.status,200);assert.equal(compressedRange.headers['content-encoding'],'br');assert.equal(sha(compressedRange.body),selected.brotli.sha256);checks.push({id:'range-identity-forbidden-gets-complete-compressed-stream',encoding:'br',passed:true});
}catch(error){failure=error.stack??String(error);}
const report={checkedAt:new Date().toISOString(),candidate:origin,package:candidate.package,build:candidate.build,passed:!failure,checks,failure,publicSwitched:false};
const output=path.join(root,'output/tonight-20261118',candidate.build+'-compression-verification.json');await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,checks:checks.length,failure,output}));if(failure)process.exitCode=1;
