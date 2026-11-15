import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {EventEmitter} from 'node:events';

const source=fs.readFileSync(new URL('../dev/k3-native-performance.cjs',import.meta.url),'utf8');
const start=source.indexOf(' function createWireCapture('),end=source.indexOf(' // K3-WIRE-CAPTURE-END',start);
const create=vm.runInNewContext('('+source.slice(start,end).trim()+')',{Buffer,Date});
const room='K3_WIRE_fixture',origin='http://127.0.0.1:8797';
const socket=(url='ws://127.0.0.1:8797/ws')=>Object.assign(new EventEmitter(),{url:()=>url});
const emit=(ws,event,message)=>ws.emit(event,{payload:JSON.stringify(message)});
const join=ws=>emit(ws,'framesent',{type:'join',room,name:'owned QA'});

test('actual helper observes only an exact joined room and its welcome self, then removes listeners',()=>{
 const capture=create(room,origin),ws=socket(),foreign=socket('ws://127.0.0.1:8799/ws');
 capture.onSocket(foreign);assert.equal(foreign.listenerCount('framesent'),0);
 capture.onSocket(ws);emit(ws,'framereceived',{type:'welcome',room,id:'foreign',players:[{id:'foreign'}]});assert.equal(capture.data.received.length,0);
 emit(ws,'framesent',{type:'join',room:'CLASS507'});emit(ws,'framereceived',{type:'welcome',room:'CLASS507',id:'other'});assert.equal(capture.data.selfId,null);
 join(ws);emit(ws,'framereceived',{type:'welcome',room,id:'self',time:5,players:[{id:'self',position:{x:1,y:4,z:2},grounded:true,action:null},{id:'other',private:'must not retain'}]});
 emit(ws,'framereceived',{type:'state',room:'CLASS507',time:6,players:[{id:'self'}]});
 emit(ws,'framereceived',{type:'state',room,time:7,players:{self:{id:'self',position:{x:1,y:3,z:2},grounded:false,velocity:{y:-2},blocked:null,action:null}}});
 emit(ws,'framesent',{type:'input',seq:42,edgeSeq:42,forward:1,yaw:0});
 emit(ws,'framereceived',{type:'action',playerId:'other',action:{kind:'jump'}});
 emit(ws,'framereceived',{type:'jump-result',accepted:true,requestId:'self:jump:1'});
 assert.equal(capture.data.selfId,'self');assert.equal(capture.data.received.length,3);assert.equal(capture.data.sent.length,1);
 assert.equal(capture.data.received[1].player.grounded,false);assert.equal(capture.data.received[1].player.velocity.y,-2);
 assert.equal(capture.data.sent[0].message.edgeSeq,42);assert.ok(!JSON.stringify(capture.data).includes('must not retain'));
 capture.stop();capture.stop();assert.equal(ws.listenerCount('framesent'),0);assert.equal(ws.listenerCount('framereceived'),0);
});

test('raw receipt and approximate browser alignment retain independent clocks and end calibration',()=>{
 const capture=create(room,origin),ws=socket();capture.onSocket(ws);join(ws);
 capture.setClock({performanceTimeOrigin:1000,browserEpochMs:1102,browserPerformanceNow:102},1098,1102);
 emit(ws,'framesent',{type:'input',seq:1});const row=capture.data.sent[0];
 assert.equal(capture.data.timeAlignment.browserMinusNodeEpochEstimateMs,2);assert.equal(capture.data.timeAlignment.roundTripBracketMs,4);
 assert.equal(row.estimatedBrowserAt,row.observedEpochMs+2-1000);assert.equal(row.sentEpochMs,row.observedEpochMs);
 capture.setClock({performanceTimeOrigin:1000,browserEpochMs:1202,browserPerformanceNow:202},1198,1202,true);
 assert.equal(capture.data.endTimeAlignment.browserEpochMs,1202);assert.equal(capture.data.timeAlignment.browserEpochMs,1102);capture.stop();
});

test('record, retained-byte and frame caps are explicit; malformed or gzip buffers are not silently accepted',()=>{
 const limited=create(room,origin,{maxRecords:1,maxBytes:2048,maxFrameBytes:1024}),ws=socket();limited.onSocket(ws);join(ws);
 emit(ws,'framesent',{type:'input',seq:1});emit(ws,'framesent',{type:'input',seq:2});assert.equal(limited.data.sent.length,1);assert.equal(limited.data.dropped.records,1);
 ws.emit('framereceived',{payload:'x'.repeat(1025)});assert.equal(limited.data.dropped.frames,1);
 ws.emit('framereceived',{payload:'malformed'});ws.emit('framereceived',{payload:Buffer.from([0x1f,0x8b,1,2])});assert.equal(limited.data.errors.length,2);limited.stop();
 const bytes=create(room,origin,{maxBytes:1}),other=socket();bytes.onSocket(other);join(other);emit(other,'framesent',{type:'input',seq:1});assert.equal(bytes.data.sent.length,0);assert.equal(bytes.data.dropped.bytes,1);bytes.stop();
});

test('wire is opt-in, preserves the original room by default, attaches before goto, and does not patch native sockets',()=>{
 assert.match(source,/captureWire=page\.url\(\)\.includes\('-wire'\)/);
 assert.match(source,/:\s*'K3_NATIVE_QA'/);
 assert.ok(source.indexOf("page.on('websocket',wire.onSocket)")<source.indexOf("await page.goto(origin+'/public/world-v1.html"));
 assert.ok(source.indexOf('if(!localOnly||origin!==local)throw')>0);
 assert.ok(source.indexOf('wire.stop();const before=Date.now()')<source.indexOf('const programCheck='));
 assert.doesNotMatch(source,/window\.WebSocket\s*=|new\s+WebSocket\s*\(/);
});
