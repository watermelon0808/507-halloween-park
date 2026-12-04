import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
import {gunzipSync} from 'node:zlib';
import {WebSocket} from 'ws';
import {createWorldV1Server} from '../../world-v1-server.mjs';
import {WORLD_GZIP_PROTOCOL} from '../../src/world-v1/network-transport.js';

const started=new Date();
const room='LOCAL_RECOVERY_QA';
const evidence={startedAt:started.toISOString(),target:'isolated local main park',checks:{}};
const clients=new Set();
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
let app;

function listener(port=0){return createWorldV1Server({port,host:'127.0.0.1',parkScope:'main',walletDb:':memory:'});}

async function until(condition,label,timeout=7000){
  const deadline=performance.now()+timeout;
  while(performance.now()<deadline){
    const result=condition();
    if(result)return result;
    await wait(25);
  }
  throw Error(`Timeout: ${label}`);
}

async function connect(port,name,{autoPong=true,walletToken,expectRejection=false}={}){
  const ws=new WebSocket(`ws://127.0.0.1:${port}/ws`,[WORLD_GZIP_PROTOCOL],{autoPong});
  const client={ws,id:null,notice:null,closed:null,error:null,seq:0,edgeSeq:1};
  clients.add(client);
  ws.on('error',error=>client.error=error.message);
  ws.on('close',code=>client.closed={code,at:performance.now()});
  ws.on('open',()=>ws.send(JSON.stringify({type:'join',name,room,aoi:1,...(walletToken?{parkWalletToken:walletToken}:{})})));
  ws.on('message',(payload,binary)=>{
    // Decode only before admission. Authoritative positions below come from
    // the isolated server and don't depend on driver/render throughput.
    if(client.id||client.notice)return;
    try{
      const message=JSON.parse((binary?gunzipSync(payload):payload).toString());
      if(message.type==='welcome'){client.id=message.id;client.welcome=message;}
      if(message.type==='notice')client.notice=message.message;
    }catch(error){client.error=error.message;}
  });
  await until(()=>client.id||client.notice||client.closed||client.error,`join ${name}`,16000);
  if(expectRejection){assert.match(client.notice??'',/满50人/);assert.equal(client.id,null);}
  else assert.ok(client.id,client.notice??client.error??'closed on entry');
  return client;
}

function input(client,forward,{edge=false}={}){
  const seq=++client.seq;
  if(edge)client.edgeSeq=seq;
  client.ws.send(JSON.stringify({type:'input',seq,edgeSeq:client.edgeSeq,
    ...(edge?{edgeAt:performance.now()/1000}:{}),forward,strafe:0,lift:0,yaw:0,pitch:0,aimYaw:0,aimPitch:0,sprint:false}));
}

const players=()=>app.rooms.get(room)?.players;
const own=client=>players().get(client.id);

async function move(client,observer){
  const origin={...own(client).position};
  const other=observer?{...own(observer).position}:null;
  input(client,1,{edge:true});
  const timer=setInterval(()=>input(client,1),100);
  try{await until(()=>distance(origin,own(client).position)>1,'movable avatar');}
  finally{clearInterval(timer);}
  if(observer)assert.ok(distance(other,own(observer).position)<.05,'An idle peer must not inherit a movement input');
  return distance(origin,own(client).position);
}

try{
  app=await listener();
  const port=app.port;
  const stalled=await connect(port,'Half-open QA',{autoPong:false});
  const peers=[];
  for(let i=0;i<49;i++)peers.push(await connect(port,`Idle transport QA ${i+1}`));
  assert.equal(players().size,50);
  const overflow=await connect(port,'51st arrival',{expectRejection:true});
  overflow.ws.close();
  evidence.checks.capacity={admitted:players().size,overflowNotice:overflow.notice};

  const moved=await move(stalled,peers[0]);
  const lastInputAt=performance.now();
  const lastInputPosition={...own(stalled).position};
  await until(()=>Math.hypot(own(stalled).velocity.x,own(stalled).velocity.z)<.01,'orphaned held input stopped',4000);
  const stopped={...own(stalled).position};
  const stoppedMs=performance.now()-lastInputAt;
  await wait(350);
  assert.ok(distance(stopped,own(stalled).position)<.05);
  evidence.checks.inputIsolation={movedMetres:moved,idlePeerHorizontalDriftBelowMetres:.05};
  evidence.checks.staleInput={stoppedMs,extraMetres:distance(stopped,lastInputPosition)};

  await until(()=>stalled.closed,'half-open socket closed',19000);
  await until(()=>players().size===49&&!players().has(stalled.id),'abandoned slot removed');
  assert.ok(peers.every(peer=>peer.ws.readyState===WebSocket.OPEN));
  evidence.checks.halfOpen={closeCode:stalled.closed.code,msAfterLastInput:stalled.closed.at-lastInputAt,activePeers:49};
  const recovered=await connect(port,'Half-open QA',{walletToken:stalled.welcome.parkWalletToken});
  assert.notEqual(recovered.id,stalled.id);
  assert.equal(recovered.welcome.roomInstanceId,stalled.welcome.roomInstanceId);
  assert.equal(players().size,50);
  if(stalled.welcome.parkWalletToken)assert.equal(recovered.welcome.parkWalletToken,stalled.welcome.parkWalletToken);
  evidence.checks.rejoined={sameRoom:true,newPlayerId:true,players:50,controlMetres:await move(recovered,peers[0]),walletTokenResumed:Boolean(stalled.welcome.parkWalletToken)};

  recovered.ws.terminate();
  await until(()=>players().size===49,'ordinary disconnect leaves a slot');
  const replacement=await connect(port,'Half-open QA',{walletToken:recovered.welcome.parkWalletToken});
  assert.equal(players().size,50);
  evidence.checks.normalDisconnect={rejoined:players().size===50,newPlayerId:replacement.id!==recovered.id};

  const beforeRestart=performance.now();
  await app.close();
  await until(()=>replacement.closed,'client sees server replacement');
  app=await listener(port);
  const afterRestart=await connect(port,'After isolated service restart');
  assert.notEqual(afterRestart.welcome.serverInstanceId,replacement.welcome.serverInstanceId);
  assert.notEqual(afterRestart.welcome.roomInstanceId,replacement.welcome.roomInstanceId);
  assert.equal(players().size,1);
  const firstControlMetres=await move(afterRestart);
  evidence.checks.serverReplacement={samePort:true,newServerInstance:true,newRoomInstance:true,
    elapsedMs:performance.now()-beforeRestart,firstControlMetres};
}catch(error){
  evidence.error=error.stack;
  process.exitCode=1;
}finally{
  for(const client of clients)client.ws.terminate();
  await app?.close();
  evidence.endedAt=new Date().toISOString();
  await writeFile(new URL('./load-recovery.json',import.meta.url),JSON.stringify(evidence,null,2)+'\n');
  console.log(JSON.stringify(evidence,null,2));
}
