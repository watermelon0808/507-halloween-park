import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import WebSocket from 'ws';

// Output-only audit: run only after the selected S2 public pointer is switched.
const root=path.resolve(import.meta.dirname,'../..');
const expectedBuild='20261119S2';
const origin='https://header-develop-fred-depth.trycloudflare.com';
const room='S2_QA_'+Date.now().toString(36),count=7;
const clients=[],checks=[],errors=[],assets=[];
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const wsUrl=new URL('/ws',origin);wsUrl.protocol='wss:';
let failure=null,activeAtStart=null,serverInstanceId=null,roomInstanceId=null;
const startedAt=new Date().toISOString();

async function waitFor(predicate,description,{timeout=30000}={}){
 const until=Date.now()+timeout;
 while(Date.now()<until){const result=predicate();if(result)return result;await sleep(25);}
 throw Error('Timed out: '+description);
}
function idsIn(message){return new Set((message?.players??[]).map(p=>p.id));}
function checkSnapshot(c,m){
 if(!['welcome','state'].includes(m.type))return;
 const expected=c.welcome?.id??(m.type==='welcome'?m.id:null);
 if(expected&&m.selfId!==expected)errors.push({client:c.n,kind:'wrong-self',expected,actual:m.selfId});
 if(m.room!==room)errors.push({client:c.n,kind:'wrong-room',actual:m.room});
 if(expected&&m.isHost!==(m.hostId===expected))errors.push({client:c.n,kind:'wrong-host-role'});
 if(c.welcome&&(m.serverInstanceId!==c.welcome.serverInstanceId||m.roomInstanceId!==c.welcome.roomInstanceId))errors.push({client:c.n,kind:'instance-changed'});
}
async function makeClient(n,name){
 const ws=new WebSocket(wsUrl,'twilight-gzip-v1',{origin,handshakeTimeout:30000});
 const c={n,name,ws,welcome:null,state:null,notices:[],errors:[],closed:null,receivedBytes:0,gzipFrames:0,snapshots:0};clients.push(c);
 ws.on('error',e=>errors.push({client:n,error:e.message}));
 ws.on('close',(code,reason)=>{c.closed={code,reason:reason.toString()};});
 ws.on('message',(bytes,binary)=>{try{
  c.receivedBytes+=bytes.length;if(binary){bytes=gunzipSync(bytes);c.gzipFrames++;}
  const m=JSON.parse(bytes);checkSnapshot(c,m);
  if(m.type==='welcome')c.welcome=m;
  if(m.type==='state'){c.state=m;c.snapshots++;}
  if(m.type==='notice')c.notices.push({at:Date.now(),message:m.message});
 }catch(e){errors.push({client:n,error:e.message});}});
 await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
 c.send=message=>ws.send(JSON.stringify(message));
 c.send({type:'join',room,name});
 await waitFor(()=>c.welcome,'welcome client '+n);
 return c;
}
async function sourceCheck(file,publication){
 const frozen=path.join(root,'.runtime/world-v1-published',expectedBuild,file);
 const bytes=await fs.readFile(frozen),row=publication.files.find(r=>r.file===file);
 assert.ok(row,'File absent from frozen publication '+file);assert.equal(sha(bytes),row.sha256);
 const response=await fetch(new URL('/'+file,origin),{signal:AbortSignal.timeout(30000),headers:{'Cache-Control':'no-cache'}});
 assert.equal(response.status,200,'Public source failed '+file);assert.equal(new URL(response.url).origin,origin);
 const actual=Buffer.from(await response.arrayBuffer());assert.equal(sha(actual),row.sha256,'Public source is not frozen S2 '+file);
 assets.push({file,status:response.status,bytes:actual.length,sha256:sha(actual),matchesFrozen:true});
}

try{
 activeAtStart=JSON.parse(await fs.readFile(path.join(root,'.runtime/tonight-active.json'),'utf8'));
 assert.equal(activeAtStart.build,expectedBuild,'Wait until root switches S2 before running this audit');
 assert.equal(activeAtStart.backendPort,8807);
 const publication=JSON.parse(await fs.readFile(path.join(root,'.runtime/world-v1-published',expectedBuild,'publication.json'),'utf8'));
 assert.equal(publication.completed,true);assert.equal(publication.build,expectedBuild);
 await Promise.all(['public/world-v1.html','src/world-v1/client.js','src/world-v1/session-identity.js'].map(file=>sourceCheck(file,publication)));
 checks.push({id:'public-html-client-session-identity-match-frozen-S2',passed:true,files:assets});

 // The first host's nickname does not contain the word host; all six guests
 // deliberately use the same host-looking nickname to test non-authority.
 await makeClient(1,'普通游客');
 await Promise.all(Array.from({length:count-1},(_,i)=>makeClient(i+2,'房主')));
 const ids=clients.map(c=>c.welcome.id),hostId=clients[0].welcome.id;
 assert.equal(new Set(ids).size,count);
 serverInstanceId=clients[0].welcome.serverInstanceId;roomInstanceId=clients[0].welcome.roomInstanceId;
 assert.equal(typeof serverInstanceId,'string');assert.ok(serverInstanceId.length>8);
 assert.equal(typeof roomInstanceId,'string');assert.ok(roomInstanceId.length>8);
 for(const c of clients){
  assert.equal(c.welcome.selfId,c.welcome.id);assert.equal(c.welcome.hostId,hostId);
  assert.equal(c.welcome.isHost,c.n===1);assert.equal(c.welcome.serverInstanceId,serverInstanceId);
  assert.equal(c.welcome.roomInstanceId,roomInstanceId);
 }
 await Promise.all(clients.map(c=>waitFor(()=>c.state&&ids.every(id=>idsIn(c.state).has(id)),'all seven visible to '+c.n)));
 assert.equal(clients.filter(c=>c.state.isHost).length,1);
 checks.push({id:'seven-unique-socket-identities-one-host-same-instances-all-peers-visible',passed:true,count,ids,hostId,serverInstanceId,roomInstanceId});
 assert.equal(clients[0].welcome.players.find(p=>p.id===hostId).name,'普通游客');
 for(const c of clients.slice(1)){assert.equal(c.state.isHost,false);assert.equal(c.state.players.find(p=>p.id===c.welcome.id).name,'房主');}
 checks.push({id:'six-identical-host-looking-nicknames-do-not-grant-host',passed:true});

 const initial=clients[0].state.players.filter(p=>ids.includes(p.id)).map(p=>({id:p.id,position:{...p.position}}));
 let minimum=Infinity;const pairs=[];
 for(let i=0;i<initial.length;i++)for(let j=i+1;j<initial.length;j++){
  const a=initial[i],b=initial[j],metres=Math.hypot(a.position.x-b.position.x,a.position.z-b.position.z);
  minimum=Math.min(minimum,metres);pairs.push({a:a.id,b:b.id,metres});assert.ok(metres>=1.6-1e-6,'Arrival overlap '+metres);
 }
 checks.push({id:'all-21-arrival-pairs-at-least-1.6-metres-apart',passed:true,minimumMetres:minimum,pairs,initial});

 // Everyone uses the same sequence numbers with different headings. Input
 // ownership must come from the socket, not seq, nickname or player-list order.
 for(let seq=1;seq<=32;seq++){
  for(const c of clients)c.send({type:'input',seq,forward:1,strafe:0,lift:0,yaw:(c.n-1)*Math.PI*2/count,pitch:0,sprint:seq>16});
  await sleep(85);
 }
 for(const c of clients)c.send({type:'input',seq:33,forward:0,strafe:0,lift:0,yaw:(c.n-1)*Math.PI*2/count,pitch:0,sprint:false});
 await Promise.all(clients.map(c=>waitFor(()=>c.state&&ids.every(id=>c.state.players.some(p=>p.id===id&&p.lastSeq>=33)),'all peer input acknowledgements '+c.n)));
 const moves=clients.map(c=>{
  const p=clients[c.n%count].state.players.find(p=>p.id===c.welcome.id),from=initial.find(x=>x.id===p.id).position;
  const yaw=(c.n-1)*Math.PI*2/count,yawError=Math.abs(Math.atan2(Math.sin(p.yaw-yaw),Math.cos(p.yaw-yaw)));
  const metres=Math.hypot(p.position.x-from.x,p.position.z-from.z);
  assert.ok(metres>.25,'Player failed to move '+c.n);assert.ok(yawError<1e-5,'Input heading crossed player identities '+c.n);
  return{id:p.id,client:c.n,metres,expectedYaw:yaw,actualYaw:p.yaw,yawError,lastSeq:p.lastSeq};
 });
 checks.push({id:'same-input-sequences-with-seven-distinct-headings-control-correct-players',passed:true,moves});

 clients[0].send({type:'host',action:'day'});
 await Promise.all(clients.map(c=>waitFor(()=>c.state?.timeMode==='day'&&c.state?.dayMode==='day','actual host day command '+c.n)));
 const guest=clients[1],noticeIndex=guest.notices.length,before=guest.state.time;
 guest.send({type:'host',action:'night',id:hostId,selfId:hostId,hostId,isHost:true,name:'房主'});
 await waitFor(()=>guest.notices.slice(noticeIndex).some(n=>n.message==='只有主持人可调整演出。'),'forged host rejected');
 await Promise.all(clients.map(c=>waitFor(()=>c.state?.time>before,'post-forgery snapshot '+c.n)));
 for(const c of clients){assert.equal(c.state.timeMode,'day');assert.equal(c.state.dayMode,'day');assert.equal(c.state.hostId,hostId);assert.equal(c.state.isHost,c.n===1);}
 checks.push({id:'guest-cannot-forge-host-id-self-role-or-nickname-to-change-day-mode',passed:true,rejection:guest.notices.slice(noticeIndex)});

 await sleep(2500);assert.ok(clients.every(c=>c.ws.readyState===WebSocket.OPEN));assert.deepEqual(errors,[]);
 const activeAtEnd=JSON.parse(await fs.readFile(path.join(root,'.runtime/tonight-active.json'),'utf8'));
 assert.equal(activeAtEnd.build,expectedBuild);assert.equal(activeAtEnd.backendPid,activeAtStart.backendPid);
 assert.equal(activeAtEnd.publicationSha256,activeAtStart.publicationSha256);
 checks.push({id:'all-seven-remain-connected-and-public-backend-unchanged',passed:true});
}catch(error){failure=error.stack||String(error);}
finally{
 await Promise.all(clients.map(c=>new Promise(resolve=>{
  if(c.ws.readyState===WebSocket.CLOSED)return resolve();
  const timer=setTimeout(()=>c.ws.terminate(),3500);
  c.ws.once('close',()=>{clearTimeout(timer);resolve();});
  if(c.ws.readyState===WebSocket.OPEN)c.ws.close(1000,'S2 identity audit complete');else c.ws.terminate();
 })));
}
const socketsClosed=clients.every(c=>c.ws.readyState===WebSocket.CLOSED);
const report={startedAt,finishedAt:new Date().toISOString(),passed:!failure&&socketsClosed,expectedBuild,origin,room,count,activeAtStart,serverInstanceId,roomInstanceId,checks,errors,failure,socketsClosed,clients:clients.map(c=>({n:c.n,name:c.name,id:c.welcome?.id,selfId:c.welcome?.selfId,isHost:c.welcome?.isHost,receivedBytes:c.receivedBytes,gzipFrames:c.gzipFrames,snapshots:c.snapshots,notices:c.notices,closed:c.closed})),limits:['Seven real WebSocket clients use the public HTTPS/WSS tunnel from this PC. Seven independent browser renderers, hardware profiles and outside networks are not measured.','This audit changes only its unique QA room and closes every QA connection; it never joins CLASS507.']};
const dest=path.join(import.meta.dirname,'public-seven-identity-'+Date.now()+'.json');
await fs.writeFile(dest,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:report.passed,build:expectedBuild,checks:checks.length,count,socketsClosed,failure,report:dest}));
if(!report.passed)process.exitCode=1;
