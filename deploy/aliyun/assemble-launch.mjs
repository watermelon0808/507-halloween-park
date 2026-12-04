import fs from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

const root = path.resolve(import.meta.dirname, '../..');
const tested = path.join(root, '.runtime/507-vfx-001-playable');
const native = path.join(root, 'candidates/507-vfx-001/overlay/world-v1-server.mjs');
const build = process.argv[2];
if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(build??'')) throw Error('Supply a fresh release ID.');
const work = path.join(root, '.runtime', 'launch-input-'+build);
await fs.mkdir(work);
const at = name => path.join(work, name);
function replace(source, pattern, replacement, label) {
  const result = source.replace(pattern, replacement);
  if (result === source) throw Error('Approved integration anchor changed: '+label);
  return result;
}
const aliases = new Map([['02-角色','roles'],['03-编辑器','studio'],['发型','hair'],['配饰','accessories'],['预览','previews']]);
const aliasPaths = value => value.replace(
  /(?<=\/|\.\.\/)(?:02-角色|03-编辑器|发型|配饰|预览)(?=[\/\\])/g, word => aliases.get(word));
const patchFile = async (name, edits) => fs.writeFile(at(name), edits(await fs.readFile(at(name), 'utf8')));
await fs.mkdir(at('public'),{recursive:true});
await fs.cp(path.join(tested,'src'),at('src'),{recursive:true});
for (const name of ['package.json','package-lock.json','public/world-v1.html']) {
  await fs.copyFile(path.join(tested,name),at(name));
}
await fs.cp(path.join(root,'public/launch-001-a'),at('public/launch-001-a'),{recursive:true});
await fs.cp(path.join(tested,'public/char001/src'),at('public/char001/src'),{recursive:true});
async function copyCharacter(from, to) {
  await fs.mkdir(to,{recursive:true});
  for (const file of await fs.readdir(from,{withFileTypes:true})) {
    const name=aliases.get(file.name)??file.name;
    const source=path.join(from,file.name), dest=path.join(to,name);
    if(file.isDirectory())await copyCharacter(source,dest);
    else if(file.name==='LICENSE'){
      await fs.writeFile(dest+'.json',JSON.stringify({license:await fs.readFile(source,'utf8')}));
    }else{
      await fs.copyFile(source,dest);
    }
  }
}
for(const name of ['02-角色','03-编辑器']){
  await copyCharacter(path.join(tested,'public/char001',name),at('public/char001/'+aliases.get(name)));
}
async function rewritePublic(dir){
  for(const entry of await fs.readdir(dir,{withFileTypes:true})){
    const file=path.join(dir,entry.name);
    if(entry.isDirectory())await rewritePublic(file);
    else if(/\.(html|js|json)$/.test(file)&&!file.includes(path.sep+'vendor'+path.sep)){
      const original=await fs.readFile(file,'utf8');
      const adapted=aliasPaths(original).replace(/"预览\//g,'"previews/');
      if(adapted!==original)await fs.writeFile(file,adapted);
    }
  }
}
await rewritePublic(at('public'));
await patchFile('public/char001/src/world-v1/visitor-photo.js',original=>original
  .replace(/(?:\.\.\/)+assets\/world-v1\/visitor-photo/g,'/assets/world-v1/visitor-photo'));
for(const name of ['client','guest-avatar','player-art','wardrobe'])await patchFile('src/world-v1/'+name+'.js',aliasPaths);
const photo=await fs.readFile(at('public/char001/src/world-v1/visitor-photo.js'),'utf8');
if(!photo.includes('/assets/world-v1/visitor-photo'))throw Error('Character studio photo URL was not staged.');
await patchFile('public/char001/studio/index.html',source=>replace(source,'</body>',
  '<script type="module" src="/public/launch-001-a/editor-return.js"></script>\n</body>','studio return'));
const prefix='/public/launch-001-a/';
const loading=await fs.readFile(at('public/launch-001-a/game-loading.html'),'utf8');
await patchFile('public/world-v1.html',source=>{
  const start=source.indexOf('<div id="loading"'), end=source.indexOf('<dialog id="dialogue"',start);
  if(start<0||end<=start)throw Error('Cannot find the accepted admission markup.');
  const html=source.slice(0,start)+loading+'\n'+source.slice(end);
  return replace(
    replace(html, /<link rel="stylesheet" href="\/public\/vfx-001\/panel\.css">/,'<!-- Spatial fog uses the room lighting. -->','candidate CSS'),
    '<script type="module" src="/public/vfx-001/panel.js"></script>','','candidate debug panel')
    .replace('</head>',`<link rel="stylesheet" href="${prefix}game-loading.css"></head>`)
    .replace('src="/src/world-v1/client.js"',`src="${prefix}game-start.js"`);
});
await patchFile('src/world-v1/client.js',source=>replace(source,
  /requestAnimationFrame\(frame\);\s*boot\(\);\s*$/,
  `requestAnimationFrame(frame);
import {enterWhenReady} from '${prefix}game-admission.js';
await enterWhenReady(boot, () => ready, () => {
  if ($('#mute').checked) return;
  audio.unlock(); fireworksAudio.unlock(); indoorView?.unlock(); indoorGView?.unlock();
  if (mainParkAim) parkAmbience.unlock();
});
`,'one-step admission'));
await patchFile('public/launch-001-a/game-start.js',source=>replace(source,'/src/world-v1/launch-site-client.js','/src/world-v1/client.js','static game module'));
await patchFile('public/launch-001-a/index.html',source=>replace(source,'素材署名</a></span>',
  '素材署名</a>　·　<a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">蜀ICP备2026073407号-1</a></span>','filing'));
const fontLicence=await fs.readFile(at('public/launch-001-a/font-license.txt'),'utf8');
await fs.writeFile(at('public/launch-001-a/font-license.json'),JSON.stringify({license:fontLicence}));
await patchFile('public/launch-001-a/credits.html',source=>source.replaceAll('font-license.txt','font-license.json'));

let server=await fs.readFile(native,'utf8');
server=replace(server,"if(p==='/')p='/public/world-v1.html';",
  "if(p==='/')p='/public/launch-001-a/index.html';\n  if(p==='/enter')p='/public/launch-001-a/entry.html';",'root routes');
server=replace(server,"'.wasm':'application/wasm'","'.wasm':'application/wasm','.woff':'font/woff','.mp4':'video/mp4','.webm':'video/webm'",'media MIME');
server=replace(server,'const encodings=encodingOrder(req);',`
    if (raw.startsWith('/?')) {
      const query = new URLSearchParams(raw.slice(2));
      if (query.has('room')) {
        res.writeHead(302, {Location:'/enter?'+query.toString(), 'Cache-Control':'no-store'});
        res.end();return;
      }
    }
    const encodings=encodingOrder(req);`,'room invitation');
await fs.writeFile(at('world-v1-server.mjs'),server);
const junction=process.platform==='win32'?'junction':'dir';
for (const name of ['assets','node_modules']) await fs.symlink(await fs.realpath(path.join(tested,name)),at(name),junction);
await fs.mkdir(at('.runtime'),{recursive:true});
await fs.symlink(path.join(root,'.runtime/world-v1-cloud'),at('.runtime/world-v1-cloud'),junction);
await fs.mkdir(at('deploy/aliyun'),{recursive:true});
await fs.mkdir(at('tools'),{recursive:true});
await fs.copyFile(path.join(root,'tools/package-world-v1-cloud.mjs'),at('tools/package-world-v1-cloud.mjs'));
await fs.copyFile(path.join(root,'deploy/aliyun/prepare-domain-package.mjs'),at('deploy/aliyun/prepare-domain-package.mjs'));
let pack=await fs.readFile(path.join(root,'deploy/aliyun/package-main-park.mjs'),'utf8');
pack=replace(pack,'const stat = await fs.lstat(current);',`const stat = index===0 && parts[0]==='assets' ?
      await fs.stat(current) : await fs.lstat(current);`,'snapshot asset junction');
pack=replace(pack,'(await fs.lstat(directory)).isDirectory()','(await fs.stat(directory)).isDirectory()','snapshot output junction');
pack=replace(pack,'  await addScriptClosure(files);',`
  for(const directory of ['public/launch-001-a','public/char001']){
    for(const item of await fs.readdir(path.join(root,directory),{recursive:true,withFileTypes:true})){
      if(item.isFile() && !item.name.endsWith('.txt'))
        files.add(path.relative(root,path.join(item.parentPath,item.name)).split(path.sep).join('/'));
    }
  }
  for(const file of ['assets/world-v1/lead-delivery/material-overrides.json',
    'assets/world-v1/lead-delivery/textures/wardrobe_sign.png'])files.add(file);
  const overrides=await readJson(await runtimeFile('assets/world-v1/lead-delivery/material-overrides.json'));
  const maps=new Set(Object.values(overrides.sets).flatMap(set=>[set.albedo,set.roughness,set.normal]));
  for(const material of overrides.materials)if(material.albedo)maps.add(material.albedo);
  for(const file of maps){
    if(!/^[A-Za-z0-9_.-]+\\.(?:png|jpe?g|webp)$/.test(file??''))throw Error('Invalid override texture: '+file);
    files.add('assets/world-v1/lead-delivery/textures/'+file);
  }
  await addScriptClosure(files);`,'public runtime');
pack=replace(pack,"!dependency.startsWith('src/')","!dependency.startsWith('src/') && !files.has(dependency)",'public script closure');
await fs.writeFile(at('deploy/aliyun/package-main-park.mjs'),pack);
console.log('Release input '+work);
execFileSync(process.execPath,[at('deploy/aliyun/package-main-park.mjs'),build],{cwd:work,stdio:'inherit'});
