import fs from 'node:fs';
import crypto from 'node:crypto';
import WebSocket from 'ws';
import QRCode from 'qrcode';
import {publicInviteOrigin} from '../src/world-v1/invite.js';
const log=fs.readFileSync('output/world-v1-preview-tunnel.txt','utf8'),origin=log.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0];if(!origin)throw new Error('New preview tunnel has not returned an address');
if(!publicInviteOrigin(origin))throw new Error('Preview publication requires a public HTTPS origin');
const gameUrl=new URL('/public/world-v1.html',origin);gameUrl.searchParams.set('room','CLASS507');const game=gameUrl.href,review=origin+'/public/world-v1-review.html',checks=[];
for(const p of ['/public/world-v1.html','/public/world-v1-review.html','/assets/world-v1/review/index.json','/assets/world-v1/review/entrance-night.png','/assets/production/world-v1/master/world-v1-lighting-v2.blend','/.env']){
 const response=await fetch(origin+p,{signal:AbortSignal.timeout(60000)});const bytes=new Uint8Array(await response.arrayBuffer()),protectedPath=p.startsWith('/assets/production')||p==='/.env';const pass=response.status===(protectedPath?404:200);checks.push({path:p,status:response.status,bytes:bytes.length,passed:pass});if(!pass)throw new Error('Unexpected public HTTP status '+p+' '+response.status);
}
async function join(name){const ws=new WebSocket(origin.replace('https:','wss:')+'/ws'),messages=[];ws.on('message',b=>messages.push(JSON.parse(b.toString())));await new Promise((res,rej)=>{ws.once('open',res);ws.once('error',rej);});ws.send(JSON.stringify({type:'join',room:'PUBLIC_QA',name}));return{ws,messages};}
async function until(fn){const start=Date.now();while(!fn()){if(Date.now()-start>20000)throw new Error('Public WebSocket response timeout');await new Promise(r=>setTimeout(r,50));}}
const a=await join('验证甲'),b=await join('验证乙');try{
 await until(()=>a.messages.some(m=>m.type==='state'&&m.players?.length===2)&&b.messages.some(m=>m.type==='welcome'));
 a.ws.send(JSON.stringify({type:'host',action:'fireworks'}));await until(()=>[a,b].every(c=>c.messages.some(m=>m.fireworks)));
 const x=a.messages.find(m=>m.fireworks).fireworks,y=b.messages.find(m=>m.fireworks).fireworks;checks.push({type:'two-real-public-wss-clients',passed:x.id===y.id&&x.startAt===y.startAt&&x.seed===y.seed,sharedFirework:{id:x.id,startAt:x.startAt,seed:x.seed}});
}finally{a.ws.close();b.ws.close();}
fs.mkdirSync('assets/world-v1/preview',{recursive:true});await QRCode.toFile('assets/world-v1/preview/join.png',game,{width:600,margin:3,color:{dark:'#10151d',light:'#f2ebdd'}});
fs.writeFileSync('assets/world-v1/preview/access.json',JSON.stringify({publicOrigin:origin,qrRoom:'CLASS507',qrUrl:'/assets/world-v1/preview/join.png'},null,2)+'\n');
const report={checkedAt:new Date().toISOString(),status:'temporary-production-preview; not formal 1.0 release',origin,game,review,qr:'/assets/world-v1/preview/join.png',checks,passed:checks.every(x=>x.passed),limits:['Same computer tested its public HTTPS and WSS endpoints. This is not a different-operator or twenty-device acceptance test.','Computer, development server and this new tunnel must stay running. The frozen 0.17 tunnel was not restarted.'],sourceSha256:JSON.parse(fs.readFileSync('assets/production/world-v1/master/lighting-r4-report.json')).sourceSha256};
fs.writeFileSync('output/world-v1-preview-publication-verification.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({game,review,checks:checks.length,passed:report.passed}));
