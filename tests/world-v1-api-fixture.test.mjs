import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {randomBytes} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {readWorldCatalog} from './world-v1-api-fixture.mjs';

async function serve(t,handle){
 const server=http.createServer(handle);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 return server.address().port;
}

test('catalog fixture decodes the complete gzip after a stalled main thread and a closed peer',async t=>{
 const catalog={version:'fixture',payload:randomBytes(3_000_000).toString('base64')},body=gzipSync(JSON.stringify(catalog));
 let stalled=false;
 const port=await serve(t,(_req,res)=>{
  res.writeHead(200,{'Content-Encoding':'gzip','Content-Length':body.length,'Connection':'close'});res.end(body);
  setImmediate(()=>{Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,100);stalled=true;});
 });
 assert.deepEqual(await readWorldCatalog(port),catalog);assert.equal(stalled,true);
});

test('catalog fixture rejects HTTP errors, incomplete transfers and invalid encoded JSON',async t=>{
 const valid=gzipSync('{"world":{}}');
 for(const [name,status,body,length]of [
  ['HTTP error',503,valid,valid.length],
  ['truncated HTTP body',200,valid,valid.length+1],
  ['truncated gzip',200,valid.subarray(0,valid.length-1),valid.length-1],
  ['invalid JSON',200,gzipSync('{broken'),null]
 ])await t.test(name,async t=>{
  const port=await serve(t,(_req,res)=>{res.writeHead(status,{'Content-Encoding':'gzip','Content-Length':length??body.length,'Connection':'close'});res.end(body);});
  await assert.rejects(readWorldCatalog(port));
 });
});
