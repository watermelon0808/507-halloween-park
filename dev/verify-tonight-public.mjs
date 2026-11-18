import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {gunzipSync} from 'node:zlib';
import WebSocket from 'ws';

const root=path.resolve(import.meta.dirname,'..'),run=promisify(execFile),sha=b=>createHash('sha256').update(b).digest('hex');
const state=JSON.parse(await fs.readFile(path.join(root,'.runtime/tonight-tunnel.json'),'utf8'));
const active=JSON.parse(await fs.readFile(path.join(root,'.runtime/tonight-active.json'),'utf8'));
const frozen=path.join(root,'.runtime/world-v1-published',active.package),origin=state.publicOrigin;
const checks=[],sockets=[],errors=[],room='TONIGHT_QA_'+Date.now().toString(36),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const record=(id,details={})=>checks.push({id,passed:true,...details});
async function request(relative,{method='GET',range}={}){
 const begin=performance.now();
 const result=await run(path.join(process.env.SystemRoot,'System32/curl.exe'),['--disable','--silent','--show-error','--max-time','45','--connect-timeout','15',...(method==='HEAD'?['--head']:[]),...(range?['--header','Range: '+range,'--header','Accept-Encoding: identity']:['--compressed']),'--write-out','\n%{http_code}',new URL(relative,origin).href],{encoding:'buffer',windowsHide:true,maxBuffer:128*1024*1024,timeout:50000});
 const split=result.stdout.lastIndexOf(10),status=Number(result.stdout.subarray(split+1).toString()),body=result.stdout.subarray(0,split);
 return {status,body,ms:Math.round(performance.now()-begin)};
}
async function client(name){
 const url=new URL('/ws',origin);url.protocol='wss:';
 const ws=new WebSocket(url,'twilight-gzip-v1',{origin,handshakeTimeout:20000}),messages=[];
 sockets.push(ws);let gzipFrames=0;
 ws.on('error',error=>errors.push(error.message));
 ws.on('message',(bytes,binary)=>{try{if(binary){bytes=gunzipSync(bytes);gzipFrames++;}messages.push(JSON.parse(bytes.toString()));if(messages.length>500)messages.shift();}catch(error){errors.push(error.message);}});
 await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
 async function wait(predicate){const end=Date.now()+20000;while(Date.now()<end){const found=messages.find(predicate);if(found)return found;if(ws.readyState!==WebSocket.OPEN)throw Error('WSS closed');await sleep(25);}throw Error('WSS wait timeout '+name);}
 const send=value=>ws.send(JSON.stringify(value));send({type:'join',room,name});
 const welcome=await wait(m=>m.type==='welcome');
 return {ws,wait,send,welcome,get gzipFrames(){return gzipFrames;}};
}
let failure=null;
try{
 for(const relative of ['/public/world-v1.html','/src/world-v1/world.css','/src/world-v1/client.js']){
  const response=await request(relative);assert.equal(response.status,200);assert.equal(sha(response.body),sha(await fs.readFile(path.join(frozen,relative.slice(1)))));record('public-exact-resource',{path:relative,bytes:response.body.length,ms:response.ms});
 }
 const apiResponse=await request('/api/world');assert.equal(apiResponse.status,200);const api=JSON.parse(apiResponse.body);assert.equal(api.world.build,active.build);record('public-api',{build:api.world.build,assets:api.assets.length,roomCapacity:api.limits.roomCapacity,ms:apiResponse.ms});
 const access=await request('/assets/world-v1/preview/access.json');assert.equal(access.status,200);assert.equal(JSON.parse(access.body).publicOrigin,origin);record('public-current-invitation');
 const model=api.assets.filter(a=>a.url?.endsWith('.glb')).sort((a,b)=>a.bytes-b.bytes)[0];assert.ok(model);const response=await request(model.url);assert.equal(response.status,200);assert.equal(response.body.length,model.bytes);assert.equal(sha(response.body),model.sha256);record('public-full-small-glb',{assetId:model.id,url:model.url,bytes:response.body.length,ms:response.ms});
 const large=api.assets.filter(a=>a.url?.endsWith('.glb')).sort((a,b)=>b.bytes-a.bytes)[0],partial=await request(large.url,{range:'bytes=0-4095'});assert.equal(partial.status,206);assert.equal(partial.body.length,4096);assert.equal(partial.body.subarray(0,4).toString(),'glTF');record('public-large-glb-range',{assetId:large.id,url:large.url,fullBytes:large.bytes,rangeBytes:partial.body.length,ms:partial.ms});
 const publication=JSON.parse(await fs.readFile(path.join(frozen,'publication.json'),'utf8'));
 for(const row of publication.playerAssets??[]){
  const relative='/'+row.file;
  if(row.file.endsWith('.glb')){const response=await request(relative,{range:'bytes=0-4095'});assert.equal(response.status,206);assert.equal(response.body.length,4096);const handle=await fs.open(path.join(frozen,row.file),'r'),bytes=Buffer.alloc(4096);try{await handle.read(bytes,0,4096,0);}finally{await handle.close();}assert.deepEqual(response.body,bytes);record('public-player-glb-range',{path:relative,fullBytes:row.bytes,rangeBytes:4096,ms:response.ms});}
  else{const response=await request(relative);assert.equal(response.status,200);assert.equal(sha(response.body),row.sha256);record('public-player-profile-exact',{path:relative,bytes:response.body.length,ms:response.ms});}
 }
 if(publication.playerAssets){const response=await request('/vendor/three/examples/jsm/libs/meshopt_decoder.module.js');assert.equal(response.status,200);assert.ok(response.body.includes(Buffer.from('WebAssembly')));assert.ok(!/\bfetch\s*\(/.test(response.body.toString()));record('public-meshopt-decoder-self-contained',{bytes:response.body.length});}
 for(const relative of ['/.git/config','/.runtime/tonight-tunnel.json','/world-v1-server.mjs','/dev/Start-Tonight.ps1','/output/tonight-test.log','/assets/production/manifest.json']){const r=await request(relative,{method:'HEAD'});assert.equal(r.status,404);record('private-route-404',{path:relative});}
 const a=await client('今晚通道核验甲'),b=await client('今晚通道核验乙'),ids=[a.welcome.id,b.welcome.id];assert.notEqual(...ids);
 await Promise.all([a,b].map(c=>c.wait(m=>m.type==='state'&&ids.every(id=>m.players?.some(p=>p.id===id)))));
 assert.equal(a.ws.protocol,'twilight-gzip-v1');assert.equal(b.ws.protocol,'twilight-gzip-v1');assert.ok(a.gzipFrames>0&&b.gzipFrames>0);record('two-public-wss-clients-share-room',{room,ids,gzipFrames:[a.gzipFrames,b.gzipFrames]});
 const initial=a.welcome.players.find(p=>p.id===a.welcome.id).position;let seq=0;
 for(let n=0;n<12;n++){a.send({type:'input',seq:++seq,forward:1,strafe:0,lift:0,yaw:0,pitch:0,sprint:false});await sleep(80);}
 a.send({type:'input',seq:++seq,forward:0,strafe:0,lift:0,yaw:0,pitch:0,sprint:false});const observed=await b.wait(m=>m.type==='state'&&m.players?.some(p=>p.id===a.welcome.id&&p.lastSeq>=seq)),peer=observed.players.find(p=>p.id===a.welcome.id);const moved=Math.hypot(peer.position.x-initial.x,peer.position.y-initial.y,peer.position.z-initial.z);assert.ok(moved>.25);record('public-peer-movement',{meters:moved,observedSeq:peer.lastSeq});
 assert.deepEqual(errors,[]);
}catch(error){failure=error.stack??String(error);}
finally{
 await Promise.all(sockets.map(ws=>new Promise(resolve=>{if(ws.readyState===WebSocket.CLOSED)return resolve();const timer=setTimeout(()=>{ws.terminate();resolve();},3000);ws.once('close',()=>{clearTimeout(timer);resolve();});ws.close(1000,'Tonight QA complete');})));
}
const report={checkedAt:new Date().toISOString(),passed:!failure,package:active.package,build:active.build,gameUrl:state.gameUrl,checks,socketErrors:errors,socketsClosed:sockets.every(ws=>ws.readyState===WebSocket.CLOSED),failure,limits:['Probes originate on this hosting PC and traverse the public HTTPS/WSS tunnel. Independent device and network access is not verified.','This verifies routes, package bytes, WebSocket room sharing and peer movement; browser rendering and twenty-device capacity need separate checks.','Hosting PC, game, gateway and cloudflared must stay running. A recreated free tunnel gets a new URL.']};
const output=path.join(root,'output/tonight-public-protocol-verification.json');await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,checks:checks.length,socketsClosed:report.socketsClosed,failure,output}));if(failure)process.exitCode=1;
