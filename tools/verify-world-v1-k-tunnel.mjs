import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import WebSocket from 'ws';
import QRCode from 'qrcode';
import {parseGBackupCurlHeaders} from './g-backup-curl-http.mjs';

const root=path.resolve(import.meta.dirname,'..'),frozen=path.join(root,'.runtime/world-v1-published/20261115K');
const input=new URL(process.argv[2]),origin=input.origin;
assert.equal(input.protocol,'https:');assert.equal(input.username,'');assert.equal(input.password,'');
const output=path.join(root,'output/K-public-protocol-verification.json'),sha=b=>createHash('sha256').update(b).digest('hex'),sleep=ms=>new Promise(r=>setTimeout(r,ms)),run=promisify(execFile);
const checks=[],http=[],sockets=[],commands=[],socketErrors=[],room='K_TUNNEL_'+Date.now().toString(36),startedAt=new Date().toISOString();
const check=(id,details={})=>checks.push({id,passed:true,...details});
async function request(relative,{method='GET',headers={},cap=64*1024*1024}={}){
 const url=new URL(relative,origin);assert.equal(url.origin,origin);
 const temporary=await fs.mkdtemp(path.join(root,'.git/K-tunnel-headers-')),headerFile=path.join(temporary,'response.headers'),range=Object.keys(headers).some(k=>k.toLowerCase()==='range');
 const args=['--disable','--silent','--show-error','--proto','=https','--max-time','90','--connect-timeout','20','--max-filesize',String(cap),'--dump-header',headerFile,'--header','Cache-Control: no-cache',...(method==='HEAD'?['--head']:[]),...(range?['--header','Accept-Encoding: identity']:['--compressed','--header','Accept-Encoding: gzip']),...Object.entries(headers).flatMap(([k,v])=>['--header',k+': '+v]),'--url',url.href];
 try{
  const begin=performance.now(),result=await run(path.join(process.env.SystemRoot??'C:/Windows','System32/curl.exe'),args,{encoding:'buffer',windowsHide:true,maxBuffer:cap+65536,timeout:95000}),response=parseGBackupCurlHeaders(await fs.readFile(headerFile,'utf8')),body=method==='HEAD'?Buffer.alloc(0):result.stdout;
  assert.ok(body.length<=cap);const row={path:url.pathname,method,status:response.status,bytes:body.length,decodedByNativeCurl:!range,contentType:response.headers.get('content-type'),contentRange:response.headers.get('content-range'),elapsedMs:Math.round(performance.now()-begin)};http.push(row);return{...response,body,row};
 }finally{await fs.unlink(headerFile).catch(e=>{if(e.code!=='ENOENT')throw e;});await fs.rmdir(temporary);}
}
async function client(name){
 const endpoint=new URL('/ws',origin);endpoint.protocol='wss:';const ws=new WebSocket(endpoint,{origin,handshakeTimeout:30000}),messages=[];sockets.push(ws);
 ws.on('message',b=>{try{messages.push(JSON.parse(b));if(messages.length>1500)messages.shift();}catch{socketErrors.push('Invalid JSON frame');}});ws.on('error',e=>socketErrors.push(e.message));
 await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{ws.terminate();reject(Error('WSS open timeout'));},35000);ws.once('open',()=>{clearTimeout(timer);resolve();});ws.once('error',e=>{clearTimeout(timer);reject(e);});});
 const send=value=>{commands.push({client:name,...value});ws.send(JSON.stringify(value));},wait=async(predicate,{after=-Infinity,timeout=30000}={})=>{const end=Date.now()+timeout;while(Date.now()<end){const found=messages.find(m=>(m.time??Infinity)>=after&&predicate(m));if(found)return found;if(ws.readyState!==WebSocket.OPEN)throw Error('WSS closed before expected state');await sleep(20);}throw Error('WSS state timeout for '+name);};
 send({type:'join',room,name});const welcome=await wait(m=>m.type==='welcome');assert.equal(welcome.room,room);return{ws,messages,send,wait,welcome,id:welcome.id};
}
let failure=null;
try{
 const manifest=JSON.parse(await fs.readFile(path.join(frozen,'assets/world-v1/world.json'),'utf8'));assert.equal(manifest.build,'20261115K');
 for(const relative of['/public/world-v1.html','/src/world-v1/world.css','/src/world-v1/client.js','/src/world-v1/spirit-system.js','/src/world-v1/ghost-tail-morph-k.js']){
  const response=await request(relative,{cap:2*1024*1024}),expected=await fs.readFile(path.join(frozen,relative.slice(1)));assert.equal(response.status,200);assert.equal(sha(response.body),sha(expected));if(relative.endsWith('.html'))assert.ok(response.body.includes(Buffer.from('20261115K')));check('frozen-K-resource-exact',{path:relative,bytes:response.body.length,sha256:sha(response.body)});
 }
 const response=await request('/api/world'),api=JSON.parse(response.body);assert.equal(response.status,200);assert.equal(api.world.build,manifest.build);assert.deepEqual(api.assets,manifest.assets);assert.equal(api.limits.roomCapacity,20);check('K-api-and-complete-asset-declarations',{decodedBytes:response.body.length,assetCount:api.assets.length,roomCapacity:20});
 const access=await request('/assets/world-v1/preview/access.json',{cap:65536}),invite=JSON.parse(access.body);assert.equal(access.status,200);assert.deepEqual(invite,{publicOrigin:origin,qrRoom:'CLASS507',qrUrl:'/assets/world-v1/preview/k-public-join.png'});assert.match(access.headers.get('cache-control'),/no-store/);check('current-public-invitation-origin-no-old-H1',{publicOrigin:invite.publicOrigin,room:invite.qrRoom,qrPath:invite.qrUrl});
 const qr=await request(invite.qrUrl,{cap:1024*1024}),gameUrl=origin+'/public/world-v1.html?room=CLASS507&v=20261115K',expectedQR=await QRCode.toBuffer(gameUrl,{type:'png',width:512,margin:3,errorCorrectionLevel:'M'});assert.equal(qr.status,200);assert.match(qr.row.contentType,/image\/png/);assert.equal(qr.body.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(qr.body.readUInt32BE(16),512);assert.equal(sha(qr.body),sha(expectedQR));check('public-invitation-PNG-exact-current-room-target',{target:gameUrl,bytes:qr.body.length,width:512,sha256:sha(qr.body),verification:'PNG byte-equivalent to deterministic QR encoding of the current CLASS507 K URL; no claim of an independent camera scan.'});
 const qrHead=await request(invite.qrUrl,{method:'HEAD',cap:65536});assert.equal(qrHead.status,200);assert.equal(Number(qrHead.headers.get('content-length')),qr.body.length);assert.equal(qrHead.body.length,0);check('public-QR-HEAD-has-no-body-and-correct-length',{bytes:qr.body.length});
 const model=manifest.assets.find(a=>a.id==='ambient-spirits-f'),modelResponse=await request(model.url,{cap:2*1024*1024});assert.equal(modelResponse.status,200);assert.equal(modelResponse.body.length,model.bytes);assert.equal(sha(modelResponse.body),model.sha256);check('actual-K-ghost-model-full-body',{id:model.id,url:model.url,bytes:model.bytes,sha256:model.sha256});
 const large=manifest.assets.find(a=>a.id==='sky-island-H-08'),range=await request(large.url,{headers:{Range:'bytes=0-4095'},cap:8192}),source=await fs.open(path.join(frozen,large.url.slice(1)),'r'),expected=Buffer.alloc(4096);try{await source.read(expected,0,4096,0);}finally{await source.close();}assert.equal(range.status,206);assert.equal(range.headers.get('content-range'),'bytes 0-4095/'+large.bytes);assert.deepEqual(range.body,expected);check('large-K-model-actual-range',{id:large.id,bytes:range.body.length,contentRange:range.row.contentRange});
 for(const relative of['/.git/config','/world-v1-server.mjs','/assets/production/world-v1/ghost-refinement-k/pearl-04/editable.blend','/.runtime/world-v1-local-current.json']){const r=await request(relative,{method:'HEAD',cap:65536});assert.equal(r.status,404);check('non-runtime-path-not-public',{path:relative,status:r.status});}
 const a=await client('K公网核验甲'),b=await client('K公网核验乙'),ids=[a.id,b.id];assert.equal(a.welcome.hostId,a.id);assert.notEqual(a.id,b.id);
 await Promise.all([a,b].map(c=>c.wait(m=>m.type==='state'&&m.room===room&&ids.every(id=>m.players?.some(p=>p.id===id)))));check('two-real-public-WSS-clients-share-room',{room,clients:2,protocol:'wss:'});
 const initial=a.welcome.players.find(p=>p.id===a.id).position;let seq=0;
 for(let i=0;i<16;i++){a.send({type:'input',seq:++seq,forward:1,strafe:0,lift:0,yaw:0,pitch:0,sprint:false});await sleep(80);}
 const stopSeq=++seq;a.send({type:'input',seq:stopSeq,forward:0,strafe:0,lift:0,yaw:0,pitch:0,sprint:false});const observed=await b.wait(m=>m.type==='state'&&m.players?.some(p=>p.id===a.id&&p.lastSeq>=stopSeq));const pose=observed.players.find(p=>p.id===a.id),distance=Math.hypot(pose.position.x-initial.x,pose.position.y-initial.y,pose.position.z-initial.z);assert.ok(distance>.25&&distance<10);check('peer-observes-ordinary-movement-and-neutral-input',{movementMeters:distance,stopSeq,observedSeq:pose.lastSeq,before:initial,after:pose.position});
 for(const mode of['day','night']){const after=Math.max(...b.messages.filter(m=>m.type==='state').map(m=>m.time));a.send({type:'host',action:mode});await b.wait(m=>m.type==='state'&&m.dayMode===mode&&m.timeMode===mode,{after});check('peer-observes-host-'+mode,{mode});}
 assert.deepEqual(socketErrors,[]);
}catch(error){failure=error.stack??error.message;}
finally{const closed=await Promise.all(sockets.map(ws=>new Promise(resolve=>{if(ws.readyState===WebSocket.CLOSED)return resolve(true);const timer=setTimeout(()=>ws.terminate(),2500),deadline=setTimeout(()=>resolve(false),7000);ws.once('close',()=>{clearTimeout(timer);clearTimeout(deadline);resolve(true);});ws.close(1000,'K public verification complete');})));const passed=closed.every(Boolean)&&sockets.every(ws=>ws.readyState===WebSocket.CLOSED);checks.push({id:'ephemeral-QA-sockets-closed',passed,clients:sockets.length});if(!passed)failure??='QA socket close deadline exceeded';}
const report={startedAt,checkedAt:new Date().toISOString(),build:'20261115K',publicUrl:origin+'/public/world-v1.html?room=CLASS507&v=20261115K',origin,passed:!failure&&checks.every(c=>c.passed),checks,http,commands,socketErrors,socketsClosed:sockets.every(ws=>ws.readyState===WebSocket.CLOSED),failure,limits:['All HTTP and WSS probes originate from the host computer and traverse the public tunnel; they are not independent mainland or Hong Kong network tests.','This is not browser/GPU rendering, twenty-device capacity, sustained bandwidth or uptime verification.','Only the selected small model is fully downloaded and hashed. The large island is verified by an actual 4096-byte range, not a complete download.','The temporary free tunnel and hosting PC must remain running. Private-path checks record status only; response bodies from those paths are not read or printed.']};
await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,checks:checks.length,socketsClosed:report.socketsClosed,failure,output:path.relative(root,output)}));if(!report.passed)process.exitCode=1;
