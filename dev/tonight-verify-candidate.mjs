import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const root=path.resolve(import.meta.dirname,'..'),candidate=JSON.parse(await fs.readFile(path.join(root,'.runtime/tonight-candidate.json'),'utf8'));
const origin='http://127.0.0.1:'+candidate.backendPort,frozen=path.join(root,'.runtime/world-v1-published',candidate.package),publication=JSON.parse(await fs.readFile(path.join(frozen,'publication.json'),'utf8'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex'),checks=[];let failure=null;
try{
 for(const row of publication.playerAssets){const response=await fetch(origin+'/'+row.file),bytes=Buffer.from(await response.arrayBuffer());assert.equal(response.status,200);assert.equal(bytes.length,row.bytes);assert.equal(sha(bytes),row.sha256);checks.push({path:'/'+row.file,status:response.status,bytes:bytes.length,sha256:sha(bytes),passed:true});}
 assert.equal(checks.length,6,'Exactly all six player payloads must be checked');
 for(const relative of ['/public/world-v1.html','/src/world-v1/client.js','/src/world-v1/player-art.js','/src/world-v1/harry-avatar.js','/src/world-v1/harry-first-person.js']){const response=await fetch(origin+relative),bytes=Buffer.from(await response.arrayBuffer());assert.equal(response.status,200);assert.equal(sha(bytes),sha(await fs.readFile(path.join(frozen,relative.slice(1)))));checks.push({path:relative,status:response.status,bytes:bytes.length,passed:true});}
 const decoderResponse=await fetch(origin+'/vendor/three/examples/jsm/libs/meshopt_decoder.module.js'),decoder=await decoderResponse.text();assert.equal(decoderResponse.status,200);assert.ok(decoder.includes('WebAssembly'));assert.ok(!/\bfetch\s*\(/.test(decoder));checks.push({path:'/vendor/three/examples/jsm/libs/meshopt_decoder.module.js',status:200,bytes:Buffer.byteLength(decoder),webAssemblyEmbedded:true,hasFetch:false,passed:true});
 for(const privatePath of ['/.runtime/tonight-tunnel.json','/world-v1-server.mjs','/assets/production/manifest.json','/assets/park/player-harry-nimbus-k/classroom-20261118/unknown.glb','/dev/tonight-backend.mjs','/output/tonight-test.log']){const response=await fetch(origin+privatePath,{method:'HEAD'});assert.equal(response.status,404);checks.push({path:privatePath,status:response.status,passed:true});}
 const api=await fetch(origin+'/api/world',{method:'HEAD',headers:{'Accept-Encoding':'gzip'}});assert.equal(api.status,200);assert.equal(api.headers.get('content-encoding'),'gzip');checks.push({path:'/api/world',status:api.status,contentEncoding:api.headers.get('content-encoding'),wireBytes:Number(api.headers.get('content-length')),passed:true});
}catch(error){failure=error.stack??String(error);}
const report={checkedAt:new Date().toISOString(),candidate:origin,package:candidate.package,build:candidate.build,passed:!failure,checks,failure,publicSwitched:false};
const output=path.join(root,'output/tonight-20261118',candidate.build+'-local-route-verification.json');await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,checks:checks.length,failure,output}));if(failure)process.exitCode=1;
