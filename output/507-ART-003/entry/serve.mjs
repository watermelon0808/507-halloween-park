import http from 'node:http';
import path from 'node:path';
import {readFile, realpath} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createMapPreviewServer} from '../../../tools/serve-main-park-v5.mjs';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const read=(name)=>readFile(path.join(root,name),'utf8');
const fallback=createMapPreviewServer().listeners('request')[0];
const types={'.js':'text/javascript; charset=utf-8','.html':'text/html; charset=utf-8','.glb':'model/gltf-binary','.jpg':'image/jpeg','.webp':'image/webp','.png':'image/png','.json':'application/json','.css':'text/css'};
const shots={entrance:'S01 入口',parterre:'S02 花坛',bed:'花坛全貌',wholeGate:'双塔全貌',eye:'游客眼高',foliage:'树叶与枝条',grass:'草地近景',flowers:'花卉与花坛',steps:'西侧踏步'};
const art='output/507-ART-003/';
const source001='output/507-ART-001/preview/';
const sourceR1='output/507-ART-001-R1/preview/';
const files=new Map([
  ['/review/r1.glb','output/507-ART-001-R1/model/eclipse-gate-art001-r1.glb'],
  ['/review/granite.glb','output/507-ART-002-paving/model/paving.glb']
]);
const port=Number(process.argv[2]||8933);
http.createServer(async(req,res)=>{
  if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
  const url=new URL(req.url,'http://localhost');
  let pathname,body,mime;
  try{
    pathname=decodeURIComponent(url.pathname);
    if(pathname==='/'){
      body=(await read('public/main-park-v5.html'))
        .replace('<title>暮光乐园 · 主园区昼夜漫游</title>','<title>暮光乐园 · 入口园林候选</title>')
        .replace('"imports":{','"imports":{"/src/main-park-v5/architecture.js":"/review/gate.js",')
        .replace('src="/src/main-park-v5/map.js"','src="/src/main-park-v5/art003-map.js"')
        .replace('<strong>暮光乐园</strong>', '<strong>入口园林</strong><a href="?variant=before" style="color:inherit">原入口</a><a href="?variant=after" style="color:inherit">园林候选</a><button id="walk">穿门</button>')
        .replace(/(<select[^>]+id="view"[^>]*>)[\s\S]*?<\/select>/,'$1'+Object.entries(shots).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select>');
      mime=types['.html'];
    }else if(pathname==='/review/gate.js'){
      body=(await read(source001+'gate.js')).replace('/review/candidate.glb','/review/r1.glb');mime=types['.js'];
    }else if(pathname==='/src/main-park-v5/art003-map.js'){
      const map=await read('src/main-park-v5/map.js');
      const token='createAttractions(ctx)]).then(()=>{';
      if(!map.includes(token))throw Error('v5 build interface differs from the approved revision');
      body=`import {assembleEntrance} from '/art003/entry/assemble.js';\n`+
        map.replace(token,"createAttractions(ctx)]).then(async()=>{if(params.get('variant')!=='before'){await assembleEntrance({...ctx,camera:streetCamera,renderer});}").concat('\n',
          await read(source001+'review-hooks.js'),'\n',(await read(sourceR1+'r1-hooks.js')).replace("if(params.get('variant')==='before')return;","// Both 003 views use the locked R1 gate."),'\n',
          await read(art+'entry/review.js'),'\n',await read(art+'qa/diagnostics.js'));
      mime=types['.js'];
    }else if(pathname==='/review/paving-finish.js'){
      // Reuse exactly the reviewed A finish. The stand-alone test camera and its
      // six studio lights are deliberately not part of this material module.
      const original=await read('output/507-ART-002-paving/preview.js');
      const begin=original.indexOf('function configure(material){'),end=original.indexOf('async function getModel(variant){');
      if(begin<0||end<begin)throw Error('Reviewed A material source unavailable');
      body='export function pavingFinish(wet,texMax){\n'+original.slice(begin,end)+'\nreturn configure;\n}';mime=types['.js'];
    }else if(files.has(pathname)){
      body=await readFile(path.join(root,files.get(pathname)));mime=types['.glb'];
    }else if(pathname.startsWith('/art003/')){
      const rel=pathname.slice('/art003/'.length),base=await realpath(path.join(root,art));
      const target=await realpath(path.resolve(base,rel));
      mime=types[path.extname(target)];
      if(!target.startsWith(base+path.sep)||!mime){res.writeHead(404).end();return;}
      body=await readFile(target);
    }else{await fallback(req,res);return;}
    res.writeHead(200,{'Content-Type':mime,'Content-Length':Buffer.byteLength(body),'Cache-Control':'no-store'}).end(req.method==='HEAD'?undefined:body);
  }catch(e){res.writeHead(e.code==='ENOENT'?404:500).end(e.message);}
}).listen(port,'127.0.0.1',()=>console.log('入口园林 http://127.0.0.1:'+port));
