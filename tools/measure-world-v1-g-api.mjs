import http from 'node:http';
import https from 'node:https';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {writeFile,mkdir} from 'node:fs/promises';
const origin=process.argv[2]??'http://127.0.0.1:8796',url=new URL('/api/world',origin);
async function request(encoding){
 const start=performance.now();return new Promise((resolve,reject)=>{
  const req=(url.protocol==='https:'?https:http).get(url,{headers:{'Accept-Encoding':encoding}},res=>{const chunks=[];res.on('data',b=>chunks.push(b));res.on('error',reject);res.on('end',()=>{const raw=Buffer.concat(chunks),body=res.headers['content-encoding']==='gzip'?gunzipSync(raw):raw;resolve({status:res.statusCode,bytes:raw.length,decodedBytes:body.length,milliseconds:performance.now()-start,contentEncoding:res.headers['content-encoding']??'identity',vary:res.headers.vary??null,bodySha256:createHash('sha256').update(body).digest('hex'),body});});});req.on('error',reject);req.setTimeout(15000,()=>req.destroy(Error('API response timeout')));
 });
}
const [plain,gzip]=await Promise.all([request('identity'),request('gzip')]);
if(plain.status!==200||gzip.status!==200)throw Error('API HTTP '+plain.status+'/'+gzip.status);
if(plain.bodySha256!==gzip.bodySha256)throw Error('Plain/gzip bodies differ');
const api=JSON.parse(plain.body);delete plain.body;delete gzip.body;
const report={checkedAt:new Date().toISOString(),origin,scope:'Read-only local HTTP response sizes and single-request elapsed times. These timings are not browser FPS, Internet latency, or server-load benchmarks.',plain,gzip,compressionRatio:gzip.bytes/plain.bytes,world:{assets:api.world.assets?.length??api.assets?.length,paradeCharacters:api.world.paradeCast?.characters?.length,indoorGRooms:api.world.indoorGamesG?.rooms?.length,indoorResidents:api.world.indoorResidents?.length,colliders:api.worldColliders?.length,walkSurfaces:api.walkSurfaces?.length}};
await mkdir('output',{recursive:true});await writeFile('output/G-local-api-size-verification.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
