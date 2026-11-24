import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import WebSocket from 'ws';

const origin = new URL(process.argv[2]).origin;
const output = process.argv[3];
const report = {origin, startedAt:new Date().toISOString(), checks:[], passed:false};
const clients = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const check = (name, details={}) => report.checks.push({name, passed:true, ...details});
async function waitFor(predicate, label, timeout=20000) {
  const deadline = Date.now()+timeout;
  while (!predicate()) {
    const failure = clients.find(client => client.error);
    if (failure) throw failure.error;
    if (Date.now()>deadline) throw Error('Timed out '+label);
    await sleep(25);
  }
}
async function get(path, options={}) {
  return fetch(origin+path, {...options, signal:AbortSignal.timeout(30000)});
}
try {
  const home = await get('/');
  assert.equal(home.status,200);
  assert.equal(new URL(home.url).hostname,new URL(origin).hostname);
  const html = await home.text();
  assert.ok(html.includes('20261119S2'));
  assert.ok(html.includes('蜀ICP备2026073407号-1'));
  check('homepage-game-and-verified-icp-link', {url:home.url});
  const response = await get('/api/world');
  assert.equal(response.status,200);
  const api = await response.json();
  assert.equal(api.world.build,'20261119S2');
  assert.equal(api.limits.roomCapacity,20);
  check('S2-api-and-room-capacity',{capacity:20,assets:api.assets.length});
  for (const url of ['/src/world-v1/client.js','/src/world-v1/world.css','/vendor/three/build/three.module.js']) {
    const result = await get(url);
    assert.equal(result.status,200,url);
    const body = await result.text();
    assert.ok(body.length>100);
    assert.ok(!body.trimStart().startsWith('<!DOCTYPE'));
    check('module-or-stylesheet',{url,contentType:result.headers.get('content-type')});
  }
  const invitation = await get('/assets/world-v1/preview/access.json');
  assert.equal(invitation.status,200);
  assert.equal((await invitation.json()).publicOrigin,'https://denghaonan.cn');
  check('canonical-invitation-origin');
  const asset = api.assets.find(asset=>asset.url.endsWith('.glb') && asset.bytes>4096);
  assert.ok(asset);
  const range = await get(asset.url,{headers:{Range:'bytes=0-4095'}});
  assert.equal(range.status,206);
  const model = Buffer.from(await range.arrayBuffer());
  assert.equal(model.length,4096);
  assert.equal(model.toString('ascii',0,4),'glTF');
  check('real-model-range-request',{asset:asset.id});
  for (const url of ['/.env','/AGENTS.md','/cloud-deployment.json','/world-v1-server.mjs']) {
    assert.equal((await get(url,{method:'HEAD'})).status,404,url);
  }
  check('private-server-files-return-404');
  const room='CLOUD_VERIFY_'+crypto.randomBytes(5).toString('hex');
  const socketUrl=new URL('/ws',origin);
  socketUrl.protocol=socketUrl.protocol==='https:'?'wss:':'ws:';
  for(let index=0;index<7;index++) {
    const socket=new WebSocket(socketUrl,['twilight-gzip-v1'],{perMessageDeflate:false,maxPayload:8*1024*1024,handshakeTimeout:20000});
    const client={socket,welcome:null,state:null,error:null,binaryFrames:0,notices:[]};
    clients.push(client);
    socket.on('error',error=>{client.error=error;});
    socket.on('message',(data,binary)=>{
      try {
        if(binary) client.binaryFrames++;
        const message=JSON.parse(binary?gunzipSync(data).toString():data.toString());
        if(message.type==='welcome') client.welcome=message;
        if(message.type==='welcome'||message.type==='state') client.state=message;
        if(message.type==='notice') client.notices.push(message.message);
      }catch(error){client.error=error;}
    });
    await waitFor(()=>socket.readyState===WebSocket.OPEN,'opening client '+index);
    assert.equal(socket.protocol,'twilight-gzip-v1');
    socket.send(JSON.stringify({type:'join',room,name:'CloudCheck'+(index+1)}));
    await waitFor(()=>client.welcome,'joining client '+index);
  }
  const ids=clients.map(client=>client.welcome.id);
  assert.equal(new Set(ids).size,7);
  await waitFor(()=>clients.every(client=>ids.every(id=>client.state?.players?.some(player=>player.id===id))),'seven-player visibility');
  for(const client of clients) {
    assert.equal(client.state.selfId,client.welcome.id);
    assert.equal(client.state.serverInstanceId,clients[0].state.serverInstanceId);
  }
  assert.equal(clients.filter(client=>client.state.isHost).length,1);
  assert.ok(clients.every(client=>client.binaryFrames>0));
  check('seven-clients-see-each-other-and-exactly-one-host',{clients:7,distinctIdentities:7,compressedFrames:true,room});
  const position=(client,id=client.welcome.id)=>client.state.players.find(player=>player.id===id).position;
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  const before=clients.map(client=>({...position(client)}));
  const input=(client,seq,forward,strafe)=>client.socket.send(JSON.stringify({type:'input',seq,forward,strafe,lift:0,yaw:0,pitch:0,sprint:true}));
  input(clients[0],1,1,0);
  input(clients[1],1,0,1);
  await sleep(650);
  input(clients[0],2,0,0);
  input(clients[1],2,0,0);
  await sleep(250);
  const moved=clients.map((client,index)=>distance(position(client),before[index]));
  assert.ok(moved[0]>.3 && moved[1]>.3,JSON.stringify(moved));
  assert.ok(moved.slice(2).every(value=>value<.05),JSON.stringify(moved));
  check('simultaneous-inputs-move-only-their-own-players',{xzDistances:moved});
  const afterStop=clients.slice(0,2).map(client=>({...position(client)}));
  await sleep(700);
  const drift=clients.slice(0,2).map((client,index)=>distance(position(client),afterStop[index]));
  assert.ok(drift.every(value=>value<.08),JSON.stringify(drift));
  check('stopped-inputs-remain-stopped',{xzDrift:drift});
  const guest=clients.find(client=>!client.state.isHost);
  const originalMode=guest.state.timeMode;
  guest.socket.send(JSON.stringify({type:'host',action:'night'}));
  await waitFor(()=>guest.notices.length>0,'guest permission notice');
  assert.equal(guest.state.timeMode,originalMode);
  check('guest-cannot-change-host-time');
  report.passed=true;
}catch(error){
  report.failure={message:error.message,stack:error.stack};
  process.exitCode=1;
}finally{
  for(const client of clients)client.socket.close(1000,'Deployment verification complete');
  await sleep(1500);
  for(const client of clients)if(client.socket.readyState!==WebSocket.CLOSED)client.socket.terminate();
  report.completedAt=new Date().toISOString();
  report.limitations=['Seven automated connections from one workstation. Independent mainland/Hong Kong devices and complete gameplay/art acceptance remain separate.'];
  await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
}
