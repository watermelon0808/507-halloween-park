// Isolated, loopback-only browser acceptance harness. Never part of a game release.
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import {pathToFileURL} from 'node:url';
import WebSocket from 'ws';

const root=path.resolve(import.meta.dirname,'../..'),build=process.argv[2]??'20261119S1';
if(!/^(?:20261119S[1-9][0-9]*|20261118T3)$/.test(build))throw Error('Supply an existing session-fix package or the preserved T3 baseline');
const frozen=path.join(root,'.runtime/world-v1-published',build);
const publication=JSON.parse(await fs.readFile(path.join(frozen,'publication.json'),'utf8'));
if(!publication.completed||publication.build!==build)throw Error('Frozen candidate not complete');
const {createWorldV1Server}=await import(pathToFileURL(path.join(frozen,'world-v1-server.mjs')));
const app=await createWorldV1Server({host:'127.0.0.1',port:8814});
const qaRoom='NATIVE_'+Date.now().toString(36),token=crypto.randomBytes(24).toString('hex');
const socketsByName=new Map(),bots=[],events=[],errors=[];
let stopping=false;
const log=async(value)=>{events.push({at:new Date().toISOString(),...value});await fs.writeFile(path.join(import.meta.dirname,'native-events.json'),JSON.stringify(events,null,2));};
app.wss.on('connection',ws=>{
 let joinedName;
 ws.on('message',(bytes,binary)=>{
  if(binary)return;
  try{const m=JSON.parse(bytes.toString());if(m.type==='join'&&m.room===qaRoom&&/^QA-(?:A|B|BOT[3-7])$/.test(m.name)){joinedName=m.name;socketsByName.set(joinedName,ws);}}
  catch{}
 });
 ws.on('close',()=>{if(joinedName&&socketsByName.get(joinedName)===ws)socketsByName.delete(joinedName);});
});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function startBots(){
 if(bots.length)return bots.map(b=>({name:b.name,id:b.id}));
 for(let n=3;n<=7;n++){
  const name='QA-BOT'+n,ws=new WebSocket('ws://127.0.0.1:8814/ws'),bot={name,ws,id:null,notices:[],messages:[]};bots.push(bot);
  ws.on('error',e=>errors.push({name,error:e.message}));
  ws.on('message',bytes=>{const m=JSON.parse(bytes);bot.messages.push(m);if(bot.messages.length>80)bot.messages.shift();if(m.type==='welcome')bot.id=m.id;if(m.type==='notice')bot.notices.push(m.message);});
  await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
  ws.send(JSON.stringify({type:'join',room:qaRoom,name}));
  const end=Date.now()+8000;while(!bot.id&&Date.now()<end)await sleep(20);
  if(!bot.id)throw Error('QA bot did not join: '+name);
 }
 return bots.map(b=>({name:b.name,id:b.id}));
}
function state(){const room=app.rooms.get(qaRoom);return{build,room:qaRoom,hostId:room?.hostId??null,roomInstanceId:room?.instanceId??null,mode:room?.dayMode??null,players:room?[...room.players.values()].map(p=>({id:p.id,name:p.name,position:{...p.position},yaw:p.yaw,lastSeq:p.lastSeq,mode:p.mode})):[],errors};}
async function closeBots(){await Promise.all(bots.map(b=>new Promise(resolve=>{if(b.ws.readyState===WebSocket.CLOSED)return resolve();b.ws.once('close',resolve);b.ws.close(1000,'Native QA complete');setTimeout(()=>b.ws.terminate(),1500).unref();})));}
function reply(res,status,body){const bytes=Buffer.from(JSON.stringify(body));res.writeHead(status,{'Content-Type':'application/json','Content-Length':bytes.length,'Cache-Control':'no-store'});res.end(bytes);}
const control=http.createServer(async(req,res)=>{
 if(req.headers['x-qa-token']!==token){reply(res,403,{error:'QA token required'});return;}
 let body='';try{for await(const chunk of req){body+=chunk;if(body.length>1000000)throw Error('QA payload too large');}const args=body?JSON.parse(body):{};
  if(req.method==='GET'&&req.url==='/state'){reply(res,200,state());return;}
  if(req.method==='POST'&&req.url==='/bots'){reply(res,200,{bots:await startBots(),...state()});return;}
  if(req.method==='POST'&&req.url==='/disconnect'){
   if(!['QA-A','QA-B'].includes(args.name))throw Error('Only named browser QA connections may be disconnected');
   const socket=socketsByName.get(args.name);if(!socket)throw Error('QA browser socket missing');
   socket.close(1012,'QA verifies reconnect');await log({stage:'controlled-disconnect',name:args.name});reply(res,200,{closed:args.name});return;
  }
  if(req.method==='POST'&&req.url==='/unauthorized-host'){
   const bot=bots[0],room=app.rooms.get(qaRoom);if(!bot||!room)throw Error('QA bots missing');const previous=room.dayMode;
   bot.ws.send(JSON.stringify({type:'host',action:'night',id:room.hostId,playerId:room.hostId,hostId:room.hostId}));
   const end=Date.now()+3000;while(!bot.notices.some(n=>n.includes('主持人'))&&Date.now()<end)await sleep(15);
   reply(res,200,{rejected:bot.notices.some(n=>n.includes('主持人')),previous,after:room.dayMode,notices:bot.notices});return;
  }
  if(req.method==='POST'&&req.url==='/record'){await log(args);reply(res,200,{saved:true});return;}
  if(req.method==='POST'&&req.url==='/finish'){await log(args);await closeBots();await fs.writeFile(path.join(import.meta.dirname,'native-browser-final.json'),JSON.stringify(args,null,2));reply(res,200,{saved:true});return;}
  reply(res,404,{error:'Unknown isolated QA endpoint'});
 }catch(error){reply(res,400,{error:error.stack||String(error)});}
});
await new Promise((resolve,reject)=>{control.once('error',reject);control.listen(8815,'127.0.0.1',resolve);});
const ready={pid:process.pid,build,gameOrigin:'http://127.0.0.1:8814',controlOrigin:'http://127.0.0.1:8815',room:qaRoom,token,frozenPublicationSha256:crypto.createHash('sha256').update(await fs.readFile(path.join(frozen,'publication.json'))).digest('hex'),onlyLoopback:true,publicServiceChanged:false};
await fs.writeFile(path.join(import.meta.dirname,'native-ready.json'),JSON.stringify(ready,null,2));
console.log(JSON.stringify({...ready,token:'[local QA only]'}));
async function close(){if(stopping)return;stopping=true;await closeBots();await app.close();control.closeAllConnections();await new Promise(resolve=>control.close(resolve));}
for(const signal of['SIGINT','SIGTERM'])process.on(signal,async()=>{await close();process.exit(0);});
