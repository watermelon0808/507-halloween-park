import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {WebSocket} from 'ws';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const input=new URL(process.argv[2]),origin=input.origin;
const sourceRoot=resolve(process.argv[3]||fileURLToPath(new URL('../',import.meta.url)));
if(input.protocol!=='https:')throw Error('Public smoke test requires HTTPS');
const request=async(path,options={})=>{const r=await fetch(origin+path,{signal:AbortSignal.timeout(25000),...options});if(!r.ok)throw Error(`${path}: HTTP ${r.status}`);return r;};
const startedAt=new Date().toISOString(),home=await request('/');
const localIndex=await readFile(resolve(sourceRoot,'index.html'),'utf8'),eyebrow=localIndex.match(/class="eyebrow">([^<]+)/)?.[1],version=eyebrow?.match(/试玩 ([\d.]+)/)?.[1];
if(!eyebrow||!(await home.text()).includes(eyebrow))throw Error('Public page is not the current game');
const info=await(await request('/api/info')).json(),file='assets/park/effect-carriers.glb',asset=await request('/'+file),bytes=Buffer.from(await asset.arrayBuffer());
const digest=data=>createHash('sha256').update(data).digest('hex');
if(digest(bytes)!==digest(await readFile(resolve(sourceRoot,file))))throw Error('Public GLB differs from the current source');
const room='PUBLICQA_'+Date.now().toString(36).toUpperCase(),clients=[];
function client(name){
  const ws=new WebSocket(origin.replace(/^https:/,'wss:')+`/ws?room=${room}&name=${name}`,{origin,handshakeTimeout:20000}),messages=[],waiters=new Set();clients.push(ws);
  function wait(predicate){const seen=messages.find(predicate);if(seen)return Promise.resolve(seen);return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{waiters.delete(check);reject(Error('Public WS message timeout'));},20000);const check=message=>{if(predicate(message)){clearTimeout(timer);waiters.delete(check);resolve(message);}};waiters.add(check);});}
  ws.on('message',data=>{const message=JSON.parse(data);messages.push(message);for(const check of [...waiters])check(message);if(messages.length>100)messages.shift();});
  ws.on('error',error=>{messages.push({type:'client-error',error:error.message});});
  return{ws,wait,joined:wait(m=>m.type==='welcome')};
}
try{
  const a=client('PublicProbeA'),first=await a.joined,b=client('PublicProbeB'),second=await b.joined;
  const shared=await a.wait(m=>m.type==='state'&&m.playerCount===2);
  a.ws.send(JSON.stringify({type:'emote',emote:'wave'}));const wave=await b.wait(m=>m.type==='emote'&&m.id===first.id);
  const mode=second.dayMode==='day'?'night':'day';a.ws.send(JSON.stringify({type:'setTime',mode}));await b.wait(m=>m.type==='state'&&m.timeMode==='manual'&&m.dayMode===mode);
  if(mode!=='night'){a.ws.send(JSON.stringify({type:'setTime',mode:'night'}));await b.wait(m=>m.type==='state'&&m.timeMode==='manual'&&m.dayMode==='night');}
  a.ws.send(JSON.stringify({type:'element',element:'water',direction:{x:0,y:0,z:-1}}));
  const casting=await a.wait(m=>m.type==='action'&&m.id===first.id&&m.action?.kind==='element-water');
  if(casting.action.aimSeq!==0)throw Error('Public server lacks the current continuous aim protocol');
  await new Promise(resolve=>setTimeout(resolve,120));
  a.ws.send(JSON.stringify({type:'aim',actionId:casting.action.id,seq:1,direction:{x:1,y:0,z:0}}));
  await new Promise(resolve=>setTimeout(resolve,120));
  a.ws.send(JSON.stringify({type:'aim',actionId:casting.action.id,seq:2,direction:{x:0,y:1,z:0}}));
  const aimed=await b.wait(m=>m.type==='aim'&&m.actionId===casting.action.id&&m.seq===1);
  if(aimed.direction.x!==1)throw Error('Public peer did not observe the changed aim');
  const release=await b.wait(m=>m.type==='element'&&m.actionId===casting.action.id);
  // The public round trip may exceed the entire anticipation. Check the
  // release against its authoritative sequence, never against future input.
  if(release.aimSeq===1&&release.direction.x!==1||release.aimSeq===2&&release.direction.y!==1)throw Error('Public release direction differs from its acknowledged sequence');
  const channelAim=await b.wait(m=>m.type==='aim'&&m.actionId===casting.action.id&&m.seq===2);
  if(channelAim.direction.y!==1)throw Error('Public channel cannot turn after release');
  const invite=new URL(origin);invite.searchParams.set('room','CLASS507');
  const qr=await request('/api/qr?url='+encodeURIComponent(invite.href));if(!(await qr.text()).includes('<svg'))throw Error('Public invitation QR did not render');
  const privatePaths=['/server.mjs','/.runtime/cloudflared/2026.10.7/cloudflared.exe','/assets/production/manifest.json'];
  for(const path of privatePaths){const r=await fetch(origin+path,{method:'HEAD',signal:AbortSignal.timeout(15000)});if(r.status!==404)throw Error('Non-runtime file unexpectedly reachable: '+path);}
  const report={version,startedAt,checkedAt:new Date().toISOString(),publicUrl:invite.href,origin,passed:true,httpsPage:true,roomLimit:info.roomLimit,model:{file,bytes:bytes.length,sha256:digest(bytes),contentType:asset.headers.get('content-type')},websocket:{protocol:'wss:',browserOriginHeaderValidated:true,welcomedClients:2,sharedPlayerCount:shared.playerCount,remoteWaveObserved:wave.emote==='wave',hostDayNightObserved:true,continuousAimObserved:{directionUpdates:2,releaseMatchesAcknowledgedSequence:true,firstUpdatePhase:aimed.time<casting.action.effectAt?'windup':'active',secondUpdatePhase:channelAim.time<casting.action.effectAt?'windup':'active'}},invitationQr:true,nonRuntimePathsReturned404:privatePaths,limits:['These two protocol probes ran from the hosting computer through the public edge, not from two physical networks.','Different mainland ISP access and 20-device performance require actual classmates to test.']};
  await writeFile(new URL('../output/public-access-verification.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
  await writeFile(new URL('../output/当前公网试玩地址.txt',import.meta.url),invite.href+'\n');
  console.log(JSON.stringify(report));
}finally{for(const ws of clients)ws.close();setTimeout(()=>{for(const ws of clients)ws.terminate();},1000).unref();}
