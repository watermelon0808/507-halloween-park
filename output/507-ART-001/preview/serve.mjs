import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createMapPreviewServer} from '../../../tools/serve-main-park-v5.mjs';

const files = new Map([
  ['/review/gate.js', ['./gate.js','text/javascript']],
  ['/review/candidate.glb', ['../model/eclipse-gate-art001.glb','model/gltf-binary']],
]);
const directory = import.meta.url;
const originalServer = createMapPreviewServer();
const fallback = originalServer.listeners('request')[0];

const server = http.createServer(async (req,res) => {
  if (!['GET','HEAD'].includes(req.method)) { res.writeHead(405);res.end();return; }
  try {
    let content, type;
    const route = new URL(req.url, 'http://localhost').pathname;
    if (route === '/') {
      let html = await readFile(new URL('../../../public/main-park-v5.html',directory),'utf8');
      html = html.replace('src="/src/main-park-v5/map.js"', 'src="/src/main-park-v5/map-art-001.js"');
      html = html.replace('<title>暮光乐园 · 主园区昼夜漫游</title>', '<title>507-ART-001 · 门楼对照</title>');
      const variant = new URL(req.url,'http://localhost').searchParams.get('variant')==='before'?'before':'after';
      if(variant==='after') html = html.replace('"imports":{','"imports":{"/src/main-park-v5/architecture.js":"/review/gate.js",');
      html = html.replace('<strong>暮光乐园</strong>', '<strong>月蚀门楼</strong><a style="color:inherit" href="?variant=before">原版</a> <a style="color:inherit" href="?variant=after">候选</a><button type="button" id="walk">穿门漫游</button>');
      html = html.replace('<option value="entrance">','<option value="eye">游客眼高</option><option value="wholeGate">双塔全貌</option><option value="entrance">');
      content = html; type='text/html';
    } else if (route === '/src/main-park-v5/map-art-001.js') {
      // Renderer, display settings, scene assembly and controls come from the frozen viewer.
      const map = await readFile(new URL('../../../src/main-park-v5/map.js',directory),'utf8');
      const hook = await readFile(new URL('./review-hooks.js',directory),'utf8');
      content = map+'\n'+hook; type='text/javascript';
    } else if(files.has(route)) {
      const [name,mime]=files.get(route);
      content=await readFile(new URL(name,directory)); type=mime;
    } else { await fallback(req,res);return; }
    res.writeHead(200, {'Content-Type':type,'Content-Length':Buffer.byteLength(content),'Cache-Control':'no-store'});
    res.end(req.method==='HEAD'?undefined:content);
  } catch(error) {
    res.writeHead(error.code==='ENOENT'?404:500);res.end(String(error.message));
  }
});
const port=Number(process.env.GATE_REVIEW_PORT||8917);
server.listen(port,'127.0.0.1',()=>console.log('507-ART-001   http://127.0.0.1:'+port));
