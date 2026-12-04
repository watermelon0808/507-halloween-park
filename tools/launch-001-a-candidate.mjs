import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFile,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {pipeline} from 'node:stream';

const site = fileURLToPath(new URL('../public/launch-001-a/', import.meta.url));
const prefix = '/public/launch-001-a/';
const editorPath = '/public/char001/03-编辑器/index.html';
const host = '127.0.0.1';
const port = Number(process.env.PARK_SITE_PORT || 9020);
const gamePort = Number(process.env.PARK_GAME_PORT || 9010);
const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json','.txt':'text/plain; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.avif':'image/avif','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.ico':'image/x-icon','.woff':'font/woff','.woff2':'font/woff2','.mp4':'video/mp4','.webm':'video/webm'};

function reply(res, status, text) {
  if (!res.headersSent) res.writeHead(status, {'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});
  res.end(text);
}
async function serve(req,res,name) {
  const file = path.resolve(site,name);
  if (!file.startsWith(path.resolve(site) + path.sep)) return reply(res,404,'未找到资源');
  const ext = path.extname(file);
  if (!types[ext]) return reply(res,404,'未找到资源');
  const info = await stat(file).catch(()=>null);
  if (!info?.isFile()) return reply(res,404,'未找到资源');
  const headers = {'Content-Type':types[ext],'Cache-Control':'no-cache','ETag':`W/"${info.size}-${Math.trunc(info.mtimeMs)}"`,'Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff'};
  if(req.headers['if-none-match'] === headers.ETag){res.writeHead(304,headers);return res.end();}
  let start=0,end=info.size-1,code=200;
  if (req.headers.range) {
    const match=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if(match && (match[1] || match[2])){
      start=match[1]?Number(match[1]):Math.max(0,info.size-Number(match[2]));
      end=match[1] && match[2]?Math.min(end,Number(match[2])):end;
    }else start=info.size;
    if(start>end || start>=info.size){
      res.writeHead(416,{...headers,'Content-Range':`bytes */${info.size}`});return res.end();
    }
    code=206;headers['Content-Range']=`bytes ${start}-${end}/${info.size}`;
  }
  res.writeHead(code,{...headers,'Content-Length':info.size ? end-start+1 : 0});
  if(req.method==='HEAD' || !info.size)return res.end();
  pipeline(createReadStream(file,{start,end}),res,()=>{});
}
function gameRequest(req,options={}){
  return http.request({hostname:host,port:gamePort,path:req.url,method:req.method,headers:req.headers,...options});
}
async function candidateGamePage(req,res){
  const upstream = await fetch(`http://${host}:${gamePort}/public/world-v1.html`,{signal:AbortSignal.timeout(8000)});
  if(!upstream.ok)return reply(res,502,'游戏服务暂时不可用，请返回选房后重试。');
  const original = await upstream.text();
  const start = original.indexOf('<div id="loading"');
  const end = original.indexOf('<dialog id="dialogue"', start);
  const entry = 'src="/src/world-v1/client.js"';
  if(start < 0 || end <= start || !original.includes(entry))return reply(res,502,'游戏入园接口已更新，请联系制作人。');
  const loading = await readFile(path.join(site,'game-loading.html'),'utf8');
  const page = (original.slice(0,start) + loading + '\n' + original.slice(end))
    .replace('</head>',`<link rel="stylesheet" href="${prefix}game-loading.css"></head>`)
    .replace(entry,`src="${prefix}game-start.js"`);
  res.writeHead(200,{'Content-Type':types['.html'],'Cache-Control':'no-store'});
  res.end(req.method==='HEAD'?undefined:page);
}
async function candidateGameClient(req,res){
  // Keep native relative imports, camera, identity, socket and retry handlers in the same module.
  const upstream = await fetch(`http://${host}:${gamePort}/src/world-v1/client.js`,{signal:AbortSignal.timeout(8000)});
  if(!upstream.ok)return reply(res,502,'游戏暂时不可用。');
  const source = await upstream.text();
  const bootCall = /requestAnimationFrame\(frame\);\s*boot\(\);\s*$/;
  if(!bootCall.test(source))return reply(res,502,'游戏启动接口已更新。');
  const adapted = source.replace(bootCall,`requestAnimationFrame(frame);
import {enterWhenReady} from '${prefix}game-admission.js';
await enterWhenReady(boot, () => ready, () => {
  if ($('#mute').checked) return;
  audio.unlock(); fireworksAudio.unlock(); indoorView?.unlock(); indoorGView?.unlock();
  if (mainParkAim) parkAmbience.unlock();
});`);
  res.writeHead(200,{'Content-Type':types['.js'],'Cache-Control':'no-store'});
  res.end(req.method==='HEAD'?undefined:adapted);
}
const server=http.createServer(async(req,res)=>{
  try{
    if(!['GET','HEAD'].includes(req.method))return reply(res,405,'只支持读取');
    const url=new URL(req.url,'http://localhost'), pathname=decodeURIComponent(url.pathname);
    if(pathname==='/api/launch-candidate'){
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
      return res.end(req.method==='HEAD'?undefined:JSON.stringify({id:'507-LAUNCH-001-A',gamePort}));
    }
    if(pathname==='/'){
      // Game invites retain the room, and the existing in-game editor can return its saved creation.
      if(url.searchParams.has('appearance') || url.searchParams.has('room')){
        res.writeHead(302,{Location:(url.searchParams.has('appearance')?'/public/world-v1.html':'/enter')+url.search,'Cache-Control':'no-store'});return res.end();
      }
      return await serve(req,res,'index.html');
    }
    if(pathname==='/enter')return await serve(req,res,'entry.html');
    if(pathname==='/public/world-v1.html' && !url.searchParams.has('review'))return await candidateGamePage(req,res);
    if(pathname==='/src/world-v1/launch-site-client.js')return await candidateGameClient(req,res);
    if(pathname.startsWith(prefix))return await serve(req,res,pathname.slice(prefix.length));
    if(pathname===editorPath && (url.searchParams.get('arrival')==='launch' || url.searchParams.has('game'))){
      // Present the existing studio with a candidate-only "choose room" handoff.
      const upstream=await fetch(`http://${host}:${gamePort}${encodeURI(editorPath)}`,{signal:AbortSignal.timeout(8000)});
      if(!upstream.ok)return reply(res,502,'角色工坊暂时不可用，请返回后重试。');
      const page=(await upstream.text()).replace('</body>',`<script type="module" src="${prefix}editor-return.js"></script></body>`);
      res.writeHead(200,{'Content-Type':types['.html'],'Cache-Control':'no-store'});
      return res.end(req.method==='HEAD'?undefined:page);
    }
    const proxy=gameRequest(req);
    proxy.on('response',up=>{res.writeHead(up.statusCode,up.headers);pipeline(up,res,()=>{});});
    proxy.on('error',()=>reply(res,502,'游戏服务未连接，请启动本机游戏服务后刷新。'));
    res.on('close',()=>proxy.destroy());proxy.end();
  }catch(error){reply(res,error instanceof URIError?400:502,'当前资源暂时不可用');}
});
server.on('upgrade',(req,socket,head)=>{
  if(req.url!=='/ws')return socket.destroy();
  const tunnel=gameRequest(req);
  tunnel.on('upgrade',(up,remote,extra)=>{
    const headers = up.rawHeaders.reduce((s,v,i)=>s+v+(i%2?'\r\n':': '),'');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\n${headers}\r\n`);
    if(extra.length)socket.write(extra);
    if(head.length)remote.write(head);
    socket.on('error',()=>remote.destroy());remote.on('error',()=>socket.destroy());
    socket.on('close',()=>remote.destroy());remote.on('close',()=>socket.destroy());
    socket.pipe(remote).pipe(socket);
  });
  tunnel.on('response',()=>socket.destroy());tunnel.on('error',()=>socket.destroy());
  socket.on('error',()=>tunnel.destroy());tunnel.end();
});
server.listen(port,host,()=>console.log(`官网候选 http://${host}:${port}/  游戏服务 ${host}:${gamePort}`));
