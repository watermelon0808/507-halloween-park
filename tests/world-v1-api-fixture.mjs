import assert from 'node:assert/strict';
import {get} from 'node:http';
import {gunzipSync} from 'node:zlib';

// Collect the compressed response before decoding. Node's fetch can abort its
// paused async decoder when a same-process CPU stall outlasts HTTP keep-alive.
export function readWorldCatalog(port){
 return new Promise((resolve,reject)=>{
  get({hostname:'127.0.0.1',port,path:'/api/world',agent:false,headers:{'Accept-Encoding':'gzip'}},res=>{
   const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.once('error',reject);
   res.once('end',()=>{
    try{
     const bytes=Buffer.concat(chunks);
     assert.equal(res.statusCode,200,'World catalog HTTP status');
     assert.equal(res.headers['content-encoding'],'gzip','World catalog encoding');
     assert.equal(Number(res.headers['content-length']),bytes.length,'World catalog complete transfer');
     resolve(JSON.parse(gunzipSync(bytes)));
    }catch(error){reject(error);}
   });
  }).once('error',reject);
 });
}
