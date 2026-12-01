// Local map-only viewer. Both the old review bookmark and / open the fresh map.
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repository = fileURLToPath(new URL('../',import.meta.url));
const folders = [
  ['/vendor/three/build/', 'node_modules/three/build'],
  ['/vendor/three/examples/jsm/', 'node_modules/three/examples/jsm'],
  ['/assets/world-v1/main-park-v5/', 'assets/world-v1/main-park-v5'],
  ['/src/main-park-v5/', 'src/main-park-v5'],
];
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.json':'application/json','.glb':'model/gltf-binary',
  '.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.wasm':'application/wasm'};
const entryPaths = new Set(['/','/public/main-park-v5.html','/public/world-v1.html']);
async function lookup(raw) {
  const name = decodeURIComponent(raw.split('?')[0]);
  if (entryPaths.has(name))return path.join(repository,'public/main-park-v5.html');
  const folder=folders.find(([prefix])=>name.startsWith(prefix));
  if(!folder||/[\\:\0]/.test(name)||name.split('/').some(p=>p==='.'||p==='..'))return;
  const base=await realpath(path.join(repository,folder[1]));
  const resolved=await realpath(path.join(base,name.slice(folder[0].length)));
  if(!resolved.startsWith(base+path.sep)||!Object.hasOwn(mime,path.extname(resolved)))return;
  return resolved;
}
async function serveMapFile(req,res){
  try {
    if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);res.end();return;}
    const file=await lookup(req.url||'/');
    if(!file)throw new Error('missing');
    const info=await stat(file);
    if(!info.isFile())throw new Error('missing');
    const tag='W/"'+info.size+'-'+Math.trunc(info.mtimeMs)+'"';
    if(req.headers['if-none-match']===tag){res.writeHead(304,{etag:tag});res.end();return;}
    res.writeHead(200,{'Content-Type':mime[path.extname(file)],'Content-Length':info.size,
      'Cache-Control':'no-cache',ETag:tag,'X-Content-Type-Options':'nosniff'});
    if(req.method==='HEAD')res.end();
    else createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  } catch {res.writeHead(404);res.end();}
}
export function createMapPreviewServer(){
  return http.createServer(serveMapFile);
}
if(process.argv[1] && import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  createMapPreviewServer().listen(Number(process.env.PARK_MAP_PORT??8898),'127.0.0.1',function(){
    console.log('暮光乐园地图预览 http://127.0.0.1:'+this.address().port+'/');
  });
}
