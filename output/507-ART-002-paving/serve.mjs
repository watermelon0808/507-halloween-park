import http from 'node:http';
import path from 'node:path';
import { readFile, realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const three = path.resolve(here,'../../node_modules/three');
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.glb':'model/gltf-binary','.json':'application/json','.jpg':'image/jpeg','.png':'image/png','.wasm':'application/wasm'};
const port=Number(process.argv[2]||8932);
http.createServer(async(req,res)=>{
  try{
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}
    const request=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    const vendor=request.startsWith('/three/');
    const base=await realpath(vendor?three:here);
    const suffix=vendor?request.slice(7):request.slice(1);
    const target=await realpath(path.resolve(base,suffix||'index.html'));
    const type=mime[path.extname(target)];
    if(!target.startsWith(base+path.sep)||!type){res.writeHead(404).end();return;}
    const bytes=await readFile(target);
    res.writeHead(200,{'Content-Type':type,'Content-Length':bytes.length,'Cache-Control':'no-store'}).end(req.method==='HEAD'?undefined:bytes);
  }catch{res.writeHead(404).end();}
}).listen(port,'127.0.0.1',()=>console.log('入口铺装试场 http://127.0.0.1:'+port));
