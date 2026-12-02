import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {createMapPreviewServer} from '../../../tools/serve-main-park-v5.mjs';

const base = import.meta.url;
const read = (path, encoding) => readFile(new URL(path,base), encoding);
const fallback = createMapPreviewServer().listeners('request')[0];
const gateFiles = {
  before:'../../507-ART-001/model/eclipse-gate-art001.glb',
  after:'../model/eclipse-gate-art001-r1.glb'
};
const shots = {
  entrance:'S01 入口',wholeGate:'双塔全貌',eye:'游客眼高',ringDetail:'月蚀环',
  capital:'柱头与砌石',roofDetail:'塔檐与蓝瓦',parterre:'S02 花坛'
};
const reviewPort = Number(process.argv[2]||8931);
http.createServer(async(req,res)=>{
  if (!['GET','HEAD'].includes(req.method)) {res.writeHead(405).end();return;}
  const url = new URL(req.url,'http://localhost');
  const variant = url.searchParams.get('variant') === 'before' ? 'before' : 'after';
  const match = /^\/review\/(before|after)\.(js|glb)$/.exec(url.pathname);
  let body,mime;
  try {
    if(url.pathname==='/') {
      let html = await read('../../../public/main-park-v5.html','utf8');
      html=html.replace('<title>暮光乐园 · 主园区昼夜漫游</title>','<title>月蚀双塔门楼 · R1 对照</title>')
        .replace('"imports":{','"imports":{"/src/main-park-v5/architecture.js":"/review/'+variant+'.js",')
        .replace('src="/src/main-park-v5/map.js"', 'src="/src/main-park-v5/r1-map.js"')
        .replace('<strong>暮光乐园</strong>', '<strong>月蚀门楼</strong><a style="color:inherit" href="?variant=before">001 原候选</a><a style="color:inherit" href="?variant=after">R1 精修</a><button id="walk">穿门</button>')
        .replace(/(<select[^>]+id="view"[^>]*>)[\s\S]*?<\/select>/, '$1'+Object.entries(shots).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select>');
      body=html;mime='text/html';
    } else if(url.pathname==='/src/main-park-v5/r1-map.js') {
      body=(await read('../../../src/main-park-v5/map.js','utf8'))+'\n'+(await read('../../507-ART-001/preview/review-hooks.js','utf8'))+'\n'+(await read('./r1-hooks.js','utf8')); mime='text/javascript';
    } else if(match) {
      const [,version,extension]=match;
      if(extension==='glb') {body=await read(gateFiles[version]);mime='model/gltf-binary';}
      else {
        body=(await read('../../507-ART-001/preview/gate.js','utf8')).replace('/review/candidate.glb','/review/'+version+'.glb');
        mime='text/javascript';
      }
    } else {await fallback(req,res);return;}
    res.writeHead(200,{'Content-Type':mime,'Content-Length':Buffer.byteLength(body),'Cache-Control':'no-store'}).end(req.method==='HEAD'?undefined:body);
  } catch(error) {res.writeHead(error.code==='ENOENT'?404:500).end(String(error.message));}
}).listen(reviewPort,'127.0.0.1',()=>console.log('R1 http://127.0.0.1:'+reviewPort));
