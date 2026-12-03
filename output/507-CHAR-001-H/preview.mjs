import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createServer} from 'node:http';
import path from 'node:path';

const root=import.meta.dirname,port=Number(process.argv[2]??8991);
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.wasm':'application/wasm','.task':'application/octet-stream','.json':'application/json; charset=utf-8','.glb':'model/gltf-binary','.png':'image/png','.webp':'image/webp','.mp4':'video/mp4'};
createServer(async(request,response)=>{
  try{
    if(!['GET','HEAD'].includes(request.method)){response.writeHead(405).end();return;}
    const url=new URL(request.url,'http://localhost');
    if(url.pathname==='/'){response.writeHead(302,{Location:encodeURI('/03-编辑器/index.html')+url.search}).end();return;}
    const file=path.resolve(root,'.'+decodeURIComponent(url.pathname));
    const relative=path.relative(root,file),type=mime[path.extname(file)];
    if(relative.startsWith('..')||path.isAbsolute(relative)||!type)throw Error();
    const stat=await fs.stat(file);
    if(!stat.isFile())throw Error();
    response.writeHead(200,{'Content-Type':type,'Content-Length':stat.size,'Cache-Control':'no-store'});
    if(request.method==='HEAD')response.end();else createReadStream(file).pipe(response);
  }catch{response.writeHead(404).end('审阅文件未找到');}
}).listen(port,'127.0.0.1',()=>console.log('人物编辑器 http://127.0.0.1:'+port));
