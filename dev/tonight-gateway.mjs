// Tonight-only adapter derived from tools/k-public-gateway.mjs; existing K services are unchanged.
import http from 'node:http';
import fs from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzip} from 'node:zlib';
import {promisify} from 'node:util';
import QRCode from 'qrcode';
import WebSocket,{WebSocketServer} from 'ws';

const ROOT=path.resolve(import.meta.dirname,'..'),STATE=path.join(ROOT,'.runtime/tonight-tunnel.json');
const BACKEND={hostname:'127.0.0.1',port:8806};
const ACCESS='/assets/world-v1/preview/access.json',QR='/assets/world-v1/preview/k-public-join.png';
const gzipAsync=promisify(gzip),GZIP_PROTOCOL='twilight-gzip-v1';

// This local access adapter changes no frozen game files. Game payload bytes
// still come from the fixed backend; only the downstream wire is compressed.
export async function createTonightPublicGateway({port=8809,stateFile=STATE,backendPort=BACKEND.port}={}){
 if(!Number.isInteger(backendPort)||backendPort<1||backendPort>65535)throw new TypeError('Invalid loopback backend port');
 let lastBackendPort=backendPort; const backend={hostname:'127.0.0.1',get port(){try{const active=JSON.parse(readFileSync(path.join(ROOT,'.runtime/tonight-active.json'),'utf8'));if(![8806,8807].includes(active.backendPort))throw Error('Invalid tonight backend');lastBackendPort=active.backendPort;}catch(error){if(error.code!=='ENOENT')console.error('Tonight pointer retained last valid backend:',error.message);}return lastBackendPort;}},agent=new http.Agent({keepAlive:true,maxSockets:128,maxFreeSockets:16}),connections=new Set(),relays=new Set();let qrCache=null;
 const wss=new WebSocketServer({noServer:true,autoPong:false,maxPayload:8192,closeTimeout:3000,handleProtocols:protocols=>protocols.has(GZIP_PROTOCOL)?GZIP_PROTOCOL:false,perMessageDeflate:{threshold:1024,serverNoContextTakeover:true,clientNoContextTakeover:true,concurrencyLimit:4,zlibDeflateOptions:{level:1}}});
 async function current(){
  const state=JSON.parse((await fs.readFile(stateFile,'utf8')).replace(/^\uFEFF/,''));
  if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(state.build)||state.ready!==true)throw Error('not ready');
  const origin=new URL(state.publicOrigin),game=new URL(state.gameUrl);
  if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash||game.origin!==origin.origin||game.pathname!=='/public/world-v1.html'||game.searchParams.get('room')!=='CLASS507'||game.searchParams.get('v')!==state.build||game.username||game.password||game.hash)throw Error('invalid public route');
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
  const upstream=http.request({...backend,path:req.url,method:req.method,headers:req.headers,agent},response=>{
   incoming=response;res.writeHead(response.statusCode,response.statusMessage,response.rawHeaders);response.pipe(res);response.on('error',()=>res.destroy());
  });
  upstream.setTimeout(120000,()=>upstream.destroy(new Error('backend inactive')));
  upstream.on('error',()=>{if(!res.headersSent)reply(req,res,502,'text/plain; charset=utf-8',Buffer.from('K game backend is unavailable'));else res.destroy();});
  req.on('aborted',()=>upstream.destroy());res.on('close',()=>{if(!res.writableEnded){upstream.destroy();incoming?.destroy();}});req.pipe(upstream);
 });
 server.on('connection',socket=>{connections.add(socket);socket.on('error',()=>socket.destroy());socket.once('close',()=>connections.delete(socket));});
 server.on('upgrade',(req,client,head)=>{
  if(req.url!=='/ws'){client.end('HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');return;}
  client.setNoDelay(true);
  wss.handleUpgrade(req,client,head,downstream=>{
   const upstream=new WebSocket('ws://'+backend.hostname+':'+backend.port+'/ws',{perMessageDeflate:false,autoPong:false,maxPayload:8*1024*1024,handshakeTimeout:10000,closeTimeout:3000});
   const pair={downstream,upstream};relays.add(pair);let ending=false;
   const terminate=()=>{downstream.terminate();upstream.terminate();relays.delete(pair);};
   const fail=()=>{if(ending)return;ending=true;downstream.close(1011,'K backend connection failed');upstream.terminate();setTimeout(terminate,3100).unref();};
   for(const[from,to]of[[downstream,upstream],[upstream,downstream]]){
    const queue=[];let bytes=0,sending=false,paused=false;
    function drain(){
     if(ending||sending||to.readyState!==WebSocket.OPEN||!queue.length)return;
     const entry=queue.shift();sending=true;
     if(entry.kind==='close'){bytes-=entry.size;sending=false;ending=true;to.close(entry.code===1005?1000:entry.code===1006?1011:entry.code,entry.data);setTimeout(terminate,3100).unref();return;}
     const done=error=>{sending=false;bytes-=entry.size;if(error){fail();return;}if(paused&&bytes<128*1024){paused=false;from.resume();}drain();};
     if(entry.kind==='message'){
      const appGzip=to===downstream&&downstream.protocol===GZIP_PROTOCOL;
      if(appGzip&&!entry.binary&&entry.data.length>=1024){gzipAsync(entry.data,{level:1}).then(data=>{if(ending)return;to.send(data,{binary:true,compress:false},done);},done);}
      else to.send(entry.data,{binary:entry.binary,compress:to===downstream&&!appGzip},done);
     }else to[entry.kind](entry.data,undefined,done);
    }
    function enqueue(kind,data,binary=false,code){
     if(ending)return;const size=data.length+16;
     // Bound stalled-peer memory without discarding or reordering snapshots.
     if(bytes+size>2*1024*1024||queue.length>=512){ending=true;downstream.close(1013,'Connection too slow; reconnect');upstream.close(1013,'Connection too slow; reconnect');setTimeout(terminate,3100).unref();return;}
     queue.push({kind,data,binary,size,code});bytes+=size;
     if(!paused&&(to.readyState!==WebSocket.OPEN||bytes>=256*1024)){paused=true;from.pause();}drain();
    }
    from.on('message',(data,binary)=>enqueue('message',data,binary));
    // Keep the backend's real browser round-trip measurement: never auto-pong
    // on either relay leg, and preserve control payloads in both directions.
    from.on('ping',data=>enqueue('ping',data));from.on('pong',data=>enqueue('pong',data));
    to.on('open',()=>{if(paused&&bytes<128*1024){paused=false;from.resume();}drain();});
    from.on('error',fail);
    from.on('close',(code,reason)=>{if(!ending&&to.readyState!==WebSocket.CLOSED)enqueue('close',reason,false,code);if(downstream.readyState===WebSocket.CLOSED&&upstream.readyState===WebSocket.CLOSED)relays.delete(pair);});
   }
  });
 });
 server.headersTimeout=30000;server.requestTimeout=120000;
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',()=>{server.off('error',reject);resolve();});});
 return{server,host:'127.0.0.1',port:server.address().port,backend:'http://127.0.0.1:'+backend.port,async close(){agent.destroy();for(const pair of relays){pair.downstream.terminate();pair.upstream.terminate();}for(const socket of connections)socket.destroy();await Promise.all([new Promise(resolve=>wss.close(resolve)),new Promise(resolve=>server.close(resolve))]);}};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const gateway=await createTonightPublicGateway();console.log('Tonight public gateway: http://127.0.0.1:'+gateway.port+' -> '+gateway.backend);
 for(const signal of['SIGTERM','SIGINT'])process.on(signal,async()=>{await gateway.close();process.exit(0);});
}
