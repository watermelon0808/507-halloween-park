import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import QRCode from 'qrcode';

const ROOT=path.resolve(import.meta.dirname,'..'),STATE=path.join(ROOT,'.runtime/world-v1-k-tunnel.json');
const BACKEND={hostname:'127.0.0.1',port:8796};
const ACCESS='/assets/world-v1/preview/access.json',QR='/assets/world-v1/preview/k-public-join.png';

// This local access adapter changes no frozen game files. All game bytes and
// WebSocket frames still come from the fixed, already verified K backend.
export async function createKPublicGateway({port=8799,stateFile=STATE}={}){
 const agent=new http.Agent({keepAlive:true,maxSockets:128,maxFreeSockets:16}),connections=new Set();let qrCache=null;
 async function current(){
  const state=JSON.parse((await fs.readFile(stateFile,'utf8')).replace(/^\uFEFF/,''));
  if(state.build!=='20261115K'||state.ready!==true)throw Error('not ready');
  const origin=new URL(state.publicOrigin),game=new URL(state.gameUrl);
  if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash||game.origin!==origin.origin||game.pathname!=='/public/world-v1.html'||game.searchParams.get('room')!=='CLASS507'||game.searchParams.get('v')!=='20261115K'||game.username||game.password||game.hash)throw Error('invalid public route');
  return{publicOrigin:origin.origin,gameUrl:game.href};
 }
 function reply(req,res,status,type,body){
  res.writeHead(status,{'Content-Type':type,'Content-Length':body.length,'Cache-Control':'no-store, max-age=0','Pragma':'no-cache','X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:body);
 }
 const server=http.createServer(async(req,res)=>{
  const pathname=req.url?.split('?')[0];
  if(['GET','HEAD'].includes(req.method)&&[ACCESS,QR].includes(pathname)){
   try{
    const state=await current();
    if(pathname===ACCESS){reply(req,res,200,'application/json; charset=utf-8',Buffer.from(JSON.stringify({publicOrigin:state.publicOrigin,qrRoom:'CLASS507',qrUrl:QR})));return;}
    const key=state.publicOrigin+'|'+state.gameUrl;
    if(qrCache?.key!==key)qrCache={key,promise:QRCode.toBuffer(state.gameUrl,{type:'png',width:512,margin:3,errorCorrectionLevel:'M'})};
    const entry=qrCache;let png;try{png=await entry.promise;}catch(error){if(qrCache===entry)qrCache=null;throw error;}
    reply(req,res,200,'image/png',png);
   }catch{reply(req,res,503,'application/json; charset=utf-8',Buffer.from('{"error":"K public tunnel is not ready"}'));}
   return;
  }
  let incoming;
  const upstream=http.request({...BACKEND,path:req.url,method:req.method,headers:req.headers,agent},response=>{
   incoming=response;res.writeHead(response.statusCode,response.statusMessage,response.rawHeaders);response.pipe(res);response.on('error',()=>res.destroy());
  });
  upstream.setTimeout(120000,()=>upstream.destroy(new Error('backend inactive')));
  upstream.on('error',()=>{if(!res.headersSent)reply(req,res,502,'text/plain; charset=utf-8',Buffer.from('K game backend is unavailable'));else res.destroy();});
  req.on('aborted',()=>upstream.destroy());res.on('close',()=>{if(!res.writableEnded){upstream.destroy();incoming?.destroy();}});req.pipe(upstream);
 });
 server.on('connection',socket=>{connections.add(socket);socket.on('error',()=>socket.destroy());socket.once('close',()=>connections.delete(socket));});
 server.on('upgrade',(req,client,head)=>{
  if(req.url!=='/ws'){client.end('HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');return;}
  client.pause();client.setNoDelay(true);const upstream=net.connect(BACKEND.port,BACKEND.hostname);upstream.setNoDelay(true);connections.add(upstream);let connected=false;
  const connectTimer=setTimeout(()=>upstream.destroy(new Error('backend connect timeout')),10000);
  const destroy=()=>{clearTimeout(connectTimer);upstream.destroy();client.destroy();};
  client.once('close',destroy);client.on('error',destroy);upstream.once('close',()=>{connections.delete(upstream);destroy();});
  upstream.on('error',()=>{if(!connected&&!client.destroyed)client.end('HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');else client.destroy();});
  upstream.setTimeout(120000,destroy);
  upstream.once('connect',()=>{
   connected=true;clearTimeout(connectTimer);
   const headers=[];for(let i=0;i<req.rawHeaders.length;i+=2)headers.push(req.rawHeaders[i]+': '+req.rawHeaders[i+1]);
   upstream.write(req.method+' '+req.url+' HTTP/'+req.httpVersion+'\r\n'+headers.join('\r\n')+'\r\n\r\n');if(head.length)upstream.write(head);
   upstream.pipe(client);client.pipe(upstream);client.resume();
  });
 });
 server.headersTimeout=30000;server.requestTimeout=120000;
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',()=>{server.off('error',reject);resolve();});});
 return{server,host:'127.0.0.1',port:server.address().port,backend:'http://127.0.0.1:8796',async close(){agent.destroy();for(const socket of connections)socket.destroy();await new Promise(resolve=>server.close(resolve));}};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const gateway=await createKPublicGateway();console.log('K public gateway: http://127.0.0.1:'+gateway.port+' -> '+gateway.backend);
 for(const signal of['SIGTERM','SIGINT'])process.on(signal,async()=>{await gateway.close();process.exit(0);});
}
