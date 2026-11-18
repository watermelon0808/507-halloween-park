import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const root=path.resolve(import.meta.dirname,'..'),run=promisify(execFile),state=JSON.parse(await fs.readFile(path.join(root,'.runtime/tonight-tunnel.json'),'utf8')),active=JSON.parse(await fs.readFile(path.join(root,'.runtime/tonight-active.json'),'utf8'));
const publication=JSON.parse(await fs.readFile(path.join(root,'.runtime/world-v1-published',active.package,'publication.json'),'utf8'));
const checks=[],failures=[];
const jobs=publication.playerCompression.flatMap(row=>[['br','brotli'],['gzip','gzip']].map(([encoding,key])=>({row,encoding,key})));
async function check({row,encoding,key}){
 const begin=performance.now();
 try{
  const result=await run(path.join(process.env.SystemRoot,'System32/curl.exe'),['--disable','--silent','--show-error','--head','--max-time','30','--connect-timeout','10','--header','Accept-Encoding: '+encoding,new URL('/'+row.file,state.publicOrigin).href],{windowsHide:true,encoding:'utf8',maxBuffer:65536,timeout:35000});
  const block=result.stdout.trim().split(/\r?\n\r?\n/).filter(value=>value.startsWith('HTTP/')).at(-1);assert.ok(block,'No HTTP response header');
  const [statusLine,...lines]=block.split(/\r?\n/),status=Number(statusLine.split(' ')[1]),headers=Object.fromEntries(lines.map(line=>{const at=line.indexOf(':');return [line.slice(0,at).toLowerCase(),line.slice(at+1).trim()];}));
  assert.equal(status,200);assert.match(headers.vary,/Accept-Encoding/);
  const actualEncoding=headers['content-encoding']??'identity';
  if(encoding==='gzip'||actualEncoding==='br'){assert.equal(actualEncoding,encoding);assert.equal(Number(headers['content-length']),row[key].bytes);}
  else assert.equal(actualEncoding,'identity','Only an accepted identity fallback is permitted for Brotli-only HEAD');
  checks.push({path:'/'+row.file,status,requestedEncoding:encoding,contentEncoding:actualEncoding,wireBytes:headers['content-length']?Number(headers['content-length']):null,identityBytes:row.identityBytes,compressionPreserved:actualEncoding===encoding,ms:Math.round(performance.now()-begin),passed:true});
 }catch(error){failures.push({path:'/'+row.file,requestedEncoding:encoding,error:error.message});}
}
for(let index=0;index<jobs.length;index+=4){const results=await Promise.allSettled(jobs.slice(index,index+4).map(check));for(const result of results)if(result.status==='rejected')failures.push({error:String(result.reason)});}
checks.sort((a,b)=>(a.path+a.requestedEncoding).localeCompare(b.path+b.requestedEncoding));
const report={checkedAt:new Date().toISOString(),passed:failures.length===0&&checks.length===jobs.length,build:active.build,package:active.package,gameUrl:state.gameUrl,checks,failures,gzipPublicVerified:checks.filter(row=>row.requestedEncoding==='gzip'&&row.compressionPreserved).length===6,brotliPublicPreserved:checks.filter(row=>row.requestedEncoding==='br').every(row=>row.compressionPreserved),brotliIdentityFallbacks:checks.filter(row=>row.requestedEncoding==='br'&&row.contentEncoding==='identity').length,scope:'Public HEAD requests only. No public model bodies are downloaded. All six gzip responses must retain their exact compressed lengths; Brotli-only requests may legally fall back to identity and are reported separately. Local compression verification separately checks both raw sidecar SHA and decompressed payload SHA.'};
const output=path.join(root,'output/tonight-20261118',active.build+'-public-compression-headers.json');await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,checks:checks.length,failures,output}));if(!report.passed)process.exitCode=1;
