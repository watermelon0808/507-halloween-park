import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {WORLD_GZIP_PROTOCOL,worldNetworkProtocols,decodeWorldNetworkMessage,createWorldNetworkReceiver} from '../src/world-v1/network-transport.js';

test('gzip capability is opt-in and legacy browsers retain plain JSON',()=>{
 assert.deepEqual(worldNetworkProtocols(),[WORLD_GZIP_PROTOCOL]);const original=globalThis.DecompressionStream;
 try{globalThis.DecompressionStream=undefined;assert.deepEqual(worldNetworkProtocols(),[]);}finally{globalThis.DecompressionStream=original;}
});
test('plain JSON and native gzip preserve messages and UTF-8',async()=>{
 const message={type:'welcome',name:'暮光同学🎃',players:[{id:'one'}]};assert.deepEqual(await decodeWorldNetworkMessage(JSON.stringify(message)),message);
 const gzip=gzipSync(JSON.stringify(message));assert.deepEqual(await decodeWorldNetworkMessage(gzip),message);assert.deepEqual(await decodeWorldNetworkMessage(gzip.buffer.slice(gzip.byteOffset,gzip.byteOffset+gzip.byteLength)),message);
});
test('a plain state cannot overtake asynchronous compressed welcome',async()=>{
 const received=[],errors=[],receiver=createWorldNetworkReceiver({onMessage:async message=>{if(message.type==='welcome')await new Promise(resolve=>setTimeout(resolve,20));received.push(message.type);},onError:error=>errors.push(error)});
 await Promise.all([receiver.receive({data:gzipSync(JSON.stringify({type:'welcome',padding:'abc'.repeat(100000)}))}),receiver.receive({data:JSON.stringify({type:'state'})}),receiver.receive({data:gzipSync(JSON.stringify({type:'cast-state'}))})]);
 assert.deepEqual(received,['welcome','state','cast-state']);assert.deepEqual(errors,[]);
});
test('corrupt gzip explicitly reports one error and stops later states',async()=>{
 const received=[],errors=[],receiver=createWorldNetworkReceiver({onMessage:m=>received.push(m),onError:error=>errors.push(error)});
 await Promise.all([receiver.receive({data:Buffer.from([0x1f,0x8b,0,0,0,0])}),receiver.receive({data:'{"type":"state"}'})]);assert.equal(errors.length,1);assert.deepEqual(received,[]);
});
test('gzip checksum corruption remains rejected by the native decoder',async()=>{
 const gzip=gzipSync(JSON.stringify({type:'state',text:'校验与解码必须一起保留'}));gzip[gzip.length-8]^=1;await assert.rejects(decodeWorldNetworkMessage(gzip));
});
test('a burst of100 compressed states and plain notices drains in exact order',async t=>{
 const expected=Array.from({length:100},(_,seq)=>({type:seq%10===0?'notice':'state',seq,text:'连续状态'.repeat(1500)})),received=[],errors=[],receiver=createWorldNetworkReceiver({onMessage:m=>received.push(m),onError:error=>errors.push(error)}),started=performance.now();
 await Promise.all(expected.map((m,i)=>receiver.receive({data:i%10===0?JSON.stringify(m):gzipSync(JSON.stringify(m))})));assert.deepEqual(errors,[]);assert.deepEqual(received,expected);t.diagnostic('100 ordered packets drained in '+(performance.now()-started).toFixed(1)+'ms; main-thread frame-pressure behavior is measured separately in the real browser.');
});
test('decompressed size is bounded and malformed JSON is rejected',async()=>{
 await assert.rejects(decodeWorldNetworkMessage(gzipSync('x'.repeat(8*1024*1024+1))),/too large/);await assert.rejects(decodeWorldNetworkMessage('null'),/Invalid game message/);await assert.rejects(decodeWorldNetworkMessage('bad JSON'));
});
test('queued memory is bounded and closing discards pending delivery',async()=>{
 const errors=[],received=[],receiver=createWorldNetworkReceiver({onMessage:m=>received.push(m),onError:error=>errors.push(error)});await receiver.receive({data:'x'.repeat(1024*1024+1)});assert.equal(errors.length,1);assert.deepEqual(received,[]);
 const closed=createWorldNetworkReceiver({onMessage:m=>received.push(m),onError:error=>errors.push(error)}),pending=closed.receive({data:'{"type":"state"}'});closed.close();await pending;assert.deepEqual(received,[]);
});

test('closing or failing during asynchronous decode cannot deliver a stale state afterwards',async()=>{
 for(const boundary of['close','overflow']){
  const received=[],errors=[],receiver=createWorldNetworkReceiver({onMessage:message=>received.push(message.type),onError:error=>errors.push(error)});
  const pending=receiver.receive({data:gzipSync(JSON.stringify({type:'state',padding:'abc'.repeat(10000)}))});
  // The queue callback has entered decode; its asynchronous read is still
  // pending. This differs from closing before the callback starts at all.
  await Promise.resolve();
  if(boundary==='close')receiver.close();else receiver.receive({data:'x'.repeat(1024*1024+1)});
  await pending;assert.deepEqual(received,[],boundary);assert.equal(errors.length,boundary==='close'?0:1,boundary);
  await receiver.receive({data:'{"type":"state"}'});assert.deepEqual(received,[],boundary);
 }
});
