import fs from 'node:fs/promises';
import path from 'node:path';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import WebSocket from 'ws';

const root=path.resolve(import.meta.dirname,'..');
const tunnel=JSON.parse(await fs.readFile(path.join(root,'.runtime/tonight-tunnel.json'),'utf8'));
const active=JSON.parse(await fs.readFile(path.join(root,'.runtime/tonight-active.json'),'utf8'));
const origin=process.argv[2]||tunnel.publicOrigin;
const count=Number(process.argv[3]||7),room='SEVEN_QA_'+Date.now().toString(36);
const clients=[],errors=[],checks=[],sleep=ms=>new Promise(r=>setTimeout(r,ms));
const wsUrl=new URL('/ws',origin);wsUrl.protocol=wsUrl.protocol==='https:'?'wss:':'ws:';
let failure=null;
async function client(n){
 const ws=new WebSocket(wsUrl,'twilight-gzip-v1',{origin,handshakeTimeout:25000});
 const c={ws,messages:[],n,binary:0,receivedBytes:0,notices:[],closed:null};clients.push(c);
 ws.on('error',e=>errors.push({client:n,error:e.message}));
 ws.on('close',(code,reason)=>{c.closed={code,reason:reason.toString()};});
 ws.on('message',(bytes,binary)=>{try{c.receivedBytes+=bytes.length;if(binary){bytes=gunzipSync(bytes);c.binary++;}const m=JSON.parse(bytes);c.messages.push(m);if(c.messages.length>120)c.messages.shift();if(m.type==='notice')c.notices.push(m.message);}catch(e){errors.push({client:n,error:e.message});}});
 await new Promise((res,rej)=>{ws.once('open',res);ws.once('error',rej);});
 c.send=m=>ws.send(JSON.stringify(m));
 c.wait=async pred=>{const until=Date.now()+25000;while(Date.now()<until){const m=c.messages.find(pred);if(m)return m;if(c.closed)throw Error('Client '+n+' closed '+JSON.stringify(c.closed));await sleep(30);}throw Error('Wait timed out client '+n+' notices '+JSON.stringify(c.notices));};
 c.send({type:'join',room,name:'七人验收'+n});c.welcome=await c.wait(m=>m.type==='welcome');return c;
}
try{
 await Promise.all(Array.from({length:count},(_,i)=>client(i+1)));
 const ids=clients.map(c=>c.welcome.id);assert.equal(new Set(ids).size,count);
 await Promise.all(clients.map(c=>c.wait(m=>m.type==='state'&&ids.every(id=>m.players?.some(p=>p.id===id)))));
 checks.push({id:'all-clients-admitted-and-see-all-players',passed:true,count,ids});
 const initials=clients.map(c=>c.welcome.players.find(p=>p.id===c.welcome.id).position);
 for(let step=1;step<=24;step++){
  for(const c of clients)c.send({type:'input',seq:step,forward:1,strafe:0,lift:0,yaw:(c.n-1)*Math.PI*2/count,pitch:0,sprint:step>12});
  await sleep(80);
 }
 for(const c of clients)c.send({type:'input',seq:25,forward:0,strafe:0,lift:0,yaw:(c.n-1)*Math.PI*2/count,pitch:0,sprint:false});
 const observed=await Promise.all(clients.map(c=>c.wait(m=>m.type==='state'&&ids.every(id=>m.players?.some(p=>p.id===id&&p.lastSeq>=25)))));
 const moves=ids.map((id,i)=>{const p=observed[(i+1)%count].players.find(p=>p.id===id);const q=initials[i];return{id,meters:Math.hypot(p.position.x-q.x,p.position.y-q.y,p.position.z-q.z),ack:p.lastSeq};});
 assert.ok(moves.every(m=>m.meters>.25));checks.push({id:'all-clients-move-and-every-peer-receives-latest-input',passed:true,moves});
 await sleep(3000);assert.ok(clients.every(c=>c.ws.readyState===WebSocket.OPEN));checks.push({id:'connections-remain-open-after-concurrent-movement',passed:true});
 assert.deepEqual(errors,[]);
}catch(e){failure=e.stack||String(e);}
finally{
 await Promise.all(clients.map(c=>new Promise(resolve=>{if(c.ws.readyState===WebSocket.CLOSED)return resolve();const t=setTimeout(()=>{c.ws.terminate();},3000);c.ws.once('close',()=>{clearTimeout(t);resolve();});c.ws.close(1000,'Seven-player audit complete');})));
}
const report={at:new Date().toISOString(),passed:!failure,origin,room,count,activeBuildAtStart:active.build,checks,errors,failure,clients:clients.map(c=>({n:c.n,id:c.welcome?.id,receivedBytes:c.receivedBytes,gzipFrames:c.binary,notices:c.notices,closed:c.closed})),socketsClosed:clients.every(c=>c.ws.readyState===WebSocket.CLOSED),limits:['Real concurrent WebSocket clients traverse the public tunnel from this PC; seven independent browser renderers/devices and networks are not measured.']};
const dest=path.join(root,'output/tonight-20261118/seven-player-'+Date.now()+'.json');await fs.writeFile(dest,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,count,checks:checks.length,socketsClosed:report.socketsClosed,failure,report:dest}));if(failure)process.exitCode=1;
