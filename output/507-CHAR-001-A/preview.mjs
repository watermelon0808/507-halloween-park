import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createServer} from 'node:http';
import path from 'node:path';

const root=import.meta.dirname;
const port=Number(process.argv[2]??8979);
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.glb':'model/gltf-binary','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp'};
const server=createServer(async(request,response)=>{
  try{
    if(!['GET','HEAD'].includes(request.method)){response.writeHead(405).end();return;}
    const pathname=decodeURIComponent(new URL(request.url,'http://localhost').pathname);
    if(pathname==='/'){
      response.writeHead(302,{Location:encodeURI('/04-三维预览/index.html')}).end();
      return;
    }
    const file=path.resolve(root,'.'+pathname),relative=path.relative(root,file);
    const type=mime[path.extname(file)];
    if(relative.startsWith('..')||path.isAbsolute(relative)||!type)throw Error('Unknown preview path');
    const size=(await fs.stat(file)).size;
    response.writeHead(200,{'Content-Type':type,'Content-Length':size,'Cache-Control':'no-store'});
    if(request.method==='HEAD')response.end();else createReadStream(file).pipe(response);
  }catch{response.writeHead(404).end('文件未找到');}
});
server.listen(port,'127.0.0.1',()=>console.log('Three.js 确认入口 http://127.0.0.1:'+port));
