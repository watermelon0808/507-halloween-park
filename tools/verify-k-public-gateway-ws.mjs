import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {deflateRawSync,gunzipSync} from 'node:zlib';
import WebSocket,{WebSocketServer} from 'ws';
import {createKPublicGateway} from './k-public-gateway.mjs';
import {WORLD_GZIP_PROTOCOL,createWorldNetworkReceiver} from '../src/world-v1/network-transport.js';

const root=path.resolve(import.meta.dirname,'..'),temporary=await fs.mkdtemp(path.join(root,'.runtime/k-gateway-ws-')),stateFile=path.join(temporary,'state.json');
const checks=[],sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),peers=new Set(),clients=[];
let gateway,deadGateway,failure=null,backendRtt=null,backendExtensions=null,backendPingSeen=false,browserPongSeen=false;
const backendToken=Buffer.from('real-browser-round-trip'),browserToken=Buffer.from('reverse-control-probe');
const backend=http.createServer((req,res)=>{res.end('unchanged HTTP');}),mock=new WebSocketServer({server:backend,autoPong:false,perMessageDeflate:false});
const check=name=>checks.push(name);
async function until(predicate,timeout=5000){const deadline=Date.now()+timeout;while(!predicate()){if(Date.now()>deadline)throw Error('Verification deadline');await sleep(10);}}
function client(port,options={},protocols=[]){const ws=new WebSocket('ws://127.0.0.1:'+port+'/ws',protocols,{autoPong:false,...options});clients.push(ws);ws.on('error',()=>{});return ws;}
mock.on('connection',socket=>{
 peers.add(socket);backendExtensions=socket.extensions;socket.once('close',()=>peers.delete(socket));socket.on('error',()=>{});
 socket.on('message',(data,binary)=>{if(data.toString()==='close-after-burst'){for(let i=0;i<80;i++)socket.send(JSON.stringify({index:i,text:'preserve-before-close'.repeat(180)}));socket.close(1000,'ordered close');}else if(data.toString()==='corrupt-gzip')socket.send(Buffer.from([0x1f,0x8b,0,0,0,0]),{binary:true});else socket.send(data,{binary});});
 socket.on('ping',data=>{if(data.equals(browserToken))backendPingSeen=true;socket.pong(data);});
 const pingAt=performance.now();socket.on('pong',data=>{if(data.equals(backendToken))backendRtt=performance.now()-pingAt;});socket.ping(backendToken);
});
try{
 await new Promise(resolve=>backend.listen(0,'127.0.0.1',resolve));const backendPort=backend.address().port;
 gateway=await createKPublicGateway({port:0,backendPort,stateFile});
 assert.equal((await fetch('http://127.0.0.1:'+gateway.port+'/assets/world-v1/preview/access.json')).status,503);check('unready-invite-remains-503');
 for(const build of['20261115K','20261115K1','20261115K2','20261115K3']){
  await fs.writeFile(stateFile,JSON.stringify({build,ready:true,publicOrigin:'https://example.com',gameUrl:'https://example.com/public/world-v1.html?room=CLASS507&v='+build}));
  const config=await(await fetch('http://127.0.0.1:'+gateway.port+'/assets/world-v1/preview/access.json')).json();assert.equal(config.publicOrigin,'https://example.com');assert.equal(config.qrRoom,'CLASS507');
 }
 check('K-K1-K2-K3-invite-state-accepted');
 assert.equal(await(await fetch('http://127.0.0.1:'+gateway.port+'/ordinary')).text(),'unchanged HTTP');check('ordinary-HTTP-body-unchanged');
 const ws=client(gateway.port),received=[];
 ws.on('message',(data,binary)=>received.push({data:Buffer.from(data),binary}));
 ws.on('ping',data=>setTimeout(()=>{if(ws.readyState===WebSocket.OPEN)ws.pong(data);},220));
 ws.on('pong',data=>{if(data.equals(browserToken))browserPongSeen=true;});
 await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
 assert.equal(ws.extensions,'permessage-deflate');
 const messages=[{data:Buffer.from('first frame before backend is ready'),binary:false},{data:Buffer.from([0,255,1,129,0]),binary:true},...Array.from({length:50},(_,i)=>({data:Buffer.from(JSON.stringify({index:i,text:'顺序与字节保持一致'.repeat(110)})),binary:false}))];
 // These are sent immediately on the browser-side open, before the upstream
 // connection normally completes; the gateway must retain every early frame.
 for(const message of messages)ws.send(message.data,{binary:message.binary});ws.ping(browserToken);
 await until(()=>received.length===messages.length&&backendRtt!==null&&backendPingSeen&&browserPongSeen);
 assert.equal(backendExtensions,'');check('downstream-deflate-and-uncompressed-upstream-negotiated');
 for(let i=0;i<messages.length;i++){assert.deepEqual(received[i].data,messages[i].data);assert.equal(received[i].binary,messages[i].binary);}
 check('all-52-early-and-burst-messages-byte-exact-binary-and-ordered');
 assert.ok(backendRtt>=200&&backendRtt<3000,'backend must measure deliberately delayed browser pong');const verifiedDelayedRtt=backendRtt;check('both-control-payloads-relayed-real-browser-RTT-not-local-auto-pong');
 const rawBytes=messages.reduce((sum,message)=>sum+message.data.length,0),wireBytes=ws._socket.bytesRead;
 assert.ok(wireBytes<rawBytes*.35);check('actual-compressed-socket-read-below-35-percent-of-payload');
 const sample=JSON.stringify({type:'cast-state',time:Date.now()/1000,characters:Array.from({length:100},(_,i)=>({id:'character-'+i,position:{x:i*.7,y:4,z:i*.17},yaw:i*.01,phase:'wandering',action:null,target:{x:i*.9,y:4,z:i*.3}}))});
 const compression={sample:'deterministic 100-character shape, not live gameplay',decodedBytes:Buffer.byteLength(sample),level1DeflateBytes:deflateRawSync(sample,{level:1}).length,burstDecodedBytes:rawBytes,actualSocketReadBytes:wireBytes};
 ws.close(1000,'test complete');await until(()=>ws.readyState===WebSocket.CLOSED&&peers.size===0);check('ordinary-disconnect-closes-backend-peer');
 const app=client(gateway.port,{perMessageDeflate:false},[WORLD_GZIP_PROTOCOL]),appMessages=[],appFrames=[],appErrors=[],appReceiver=createWorldNetworkReceiver({onMessage:m=>appMessages.push(m),onError:error=>{appErrors.push(error);app.close(1007,'Invalid game packet');}});
 app.on('ping',data=>app.pong(data));app.on('message',(data,binary)=>{appFrames.push({data:Buffer.from(data),binary});appReceiver.receive({data:binary?data:data.toString()});});await new Promise((resolve,reject)=>{app.once('open',resolve);app.once('error',reject);});assert.equal(app.protocol,WORLD_GZIP_PROTOCOL);assert.equal(app.extensions,'');
 const appExpected=[{index:0,padding:'first'.repeat(500)},{index:1},{index:2,padding:'last'.repeat(700)}];for(const message of appExpected)app.send(JSON.stringify(message));await until(()=>appMessages.length===3);assert.deepEqual(appMessages,appExpected);assert.deepEqual(appFrames.map(f=>f.binary),[true,false,true]);assert.equal(gunzipSync(appFrames[0].data).toString(),JSON.stringify(appExpected[0]));assert.deepEqual(appErrors,[]);check('opt-in-application-gzip-works-without-WebSocket-extension-and-preserves-plain-frame-order');
 app.send('corrupt-gzip');await until(()=>app.readyState===WebSocket.CLOSED);assert.equal(appErrors.length,1);await until(()=>peers.size===0);check('corrupt-application-gzip-explicitly-closes-and-cleans-backend');
 const lastBurst=client(gateway.port,{perMessageDeflate:false},[WORLD_GZIP_PROTOCOL]),lastMessages=[],lastErrors=[],lastReceiver=createWorldNetworkReceiver({onMessage:m=>lastMessages.push(m),onError:error=>lastErrors.push(error)});lastBurst.on('ping',data=>lastBurst.pong(data));lastBurst.on('message',(data,binary)=>lastReceiver.receive({data:binary?data:data.toString()}));await new Promise((resolve,reject)=>{lastBurst.once('open',resolve);lastBurst.once('error',reject);});lastBurst.send('close-after-burst');await until(()=>lastBurst.readyState===WebSocket.CLOSED&&lastMessages.length===80);assert.deepEqual(lastMessages.map(m=>m.index),Array.from({length:80},(_,i)=>i));assert.deepEqual(lastErrors,[]);check('close-stays-after-all-80-application-gzip-pending-messages');
 const plain=client(gateway.port,{perMessageDeflate:false});plain.on('ping',data=>plain.pong(data));await new Promise((resolve,reject)=>{plain.once('open',resolve);plain.once('error',reject);});assert.equal(plain.extensions,'');plain.close();await until(()=>plain.readyState===WebSocket.CLOSED&&peers.size===0);check('clients-without-compression-remain-compatible');
 const invalid=new WebSocket('ws://127.0.0.1:'+gateway.port+'/private-ws');clients.push(invalid);let rejected=null;invalid.on('error',()=>{});invalid.on('unexpected-response',(_req,res)=>{rejected=res.statusCode;res.resume();invalid.terminate();});await until(()=>rejected!==null);assert.equal(rejected,404);check('non-ws-upgrade-path-stays-404');
 await new Promise(resolve=>backend.close(resolve));
 deadGateway=await createKPublicGateway({port:0,backendPort,stateFile});const broken=client(deadGateway.port);let closeCode=null;broken.on('close',code=>{closeCode=code;});await until(()=>closeCode!==null);assert.equal(closeCode,1011);check('unavailable-backend-closes-half-open-browser');
 const report={passed:true,checkedAt:new Date().toISOString(),checks,backendControlRttMs:Math.round(verifiedDelayedRtt),compression,productionProcessesRestarted:false};await fs.writeFile(path.join(root,'output/K3-gateway-state-allowlist-verification.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}catch(error){failure=error.stack??error.message;console.error(failure);process.exitCode=1;}
finally{
 for(const ws of clients)if(ws.readyState!==WebSocket.CLOSED)ws.terminate();
 for(const socket of peers)socket.terminate();await gateway?.close();await deadGateway?.close();await new Promise(resolve=>mock.close(resolve));if(backend.listening)await new Promise(resolve=>backend.close(resolve));
 await fs.rm(stateFile,{force:true});await fs.rmdir(temporary);
 if(failure)console.log(JSON.stringify({passed:false,checks,failure}));
}
