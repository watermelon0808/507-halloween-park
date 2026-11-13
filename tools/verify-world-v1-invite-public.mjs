import fs from 'node:fs';
import WebSocket from 'ws';
import {publicInviteOrigin} from '../src/world-v1/invite.js';

const browser=JSON.parse(fs.readFileSync('output/world-v1-invite-browser-verification.json','utf8').replace(/^\uFEFF/,'')),game=new URL(browser.publicQaLink),room=game.searchParams.get('room'),checks=[];
if(!publicInviteOrigin(game.origin)||!room)throw new Error('Browser did not copy a public room invitation');
const html=await fetch(game,{signal:AbortSignal.timeout(30000)});checks.push({id:'copied-public-url-serves-game',passed:html.status===200&&(await html.text()).includes('id="invite-button"'),url:game.href,status:html.status});
const config=await fetch(new URL('/assets/world-v1/preview/access.json',game),{signal:AbortSignal.timeout(30000)});checks.push({id:'public-share-config-served',passed:config.status===200&&(await config.json()).publicOrigin===game.origin,status:config.status});
async function join(name){const endpoint=new URL('/ws',game);endpoint.protocol='wss:';const ws=new WebSocket(endpoint),messages=[];ws.on('message',raw=>messages.push(JSON.parse(raw)));await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{ws.terminate();reject(new Error('Public WSS open timeout'));},20000);ws.once('open',()=>{clearTimeout(timer);resolve();});ws.once('error',e=>{clearTimeout(timer);reject(e);});});ws.send(JSON.stringify({type:'join',room,name}));return{ws,messages};}
async function until(fn){const start=Date.now();while(!fn()){if(Date.now()-start>20000)throw new Error('Public invitation room state timeout');await new Promise(resolve=>setTimeout(resolve,25));}}
const clients=[];
try{
 const a=await join('邀请验证甲');clients.push(a);const b=await join('邀请验证乙');clients.push(b);await until(()=>clients.every(c=>c.messages.some(m=>m.type==='welcome')));
 const aw=a.messages.find(m=>m.type==='welcome'),bw=b.messages.find(m=>m.type==='welcome'),ids=[aw.id,bw.id];await until(()=>clients.every(c=>c.messages.some(m=>m.room===room&&ids.every(id=>m.players?.some(p=>p.id===id)))));
 checks.push({id:'two-public-clients-use-copied-room',passed:aw.room===room&&bw.room===room,room,playerIds:ids});
 const initial=aw.players.find(p=>p.id===aw.id).position;a.ws.send(JSON.stringify({type:'input',seq:1,forward:1,strafe:0,lift:0,yaw:0,pitch:0,sprint:false}));await until(()=>b.messages.some(m=>m.type==='state'&&m.players?.some(p=>p.id===aw.id&&p.lastSeq===1&&p.position.z<initial.z-.05)));
 const shared=b.messages.find(m=>m.players?.some(p=>p.id===aw.id&&p.lastSeq===1&&p.position.z<initial.z-.05)).players.find(p=>p.id===aw.id);checks.push({id:'second-public-client-sees-first-client-moving',passed:true,before:initial,observed:shared.position});
}finally{for(const c of clients)c.ws.close();}
const report={checkedAt:new Date().toISOString(),scope:'Current copied public invitation: real HTTPS and two real public WSS clients from this computer, no claim of two physical networks or classroom capacity.',game:game.href,checks,passed:browser.passed&&checks.every(c=>c.passed)};fs.writeFileSync('output/world-v1-invite-public-verification.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));if(!report.passed)process.exitCode=1;
