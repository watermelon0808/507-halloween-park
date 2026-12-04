import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const candidate = path.dirname(fileURLToPath(import.meta.url));
const project = path.resolve(candidate, '../..');
const baseline = path.join(project, '.runtime/char001-10play-local-9010');
const runtime = path.join(project, '.runtime/507-vfx-001-playable');
fs.mkdirSync(runtime, {recursive: true});
for (const dir of ['assets','node_modules']) {
  const destination = path.join(runtime,dir);
  const source = fs.realpathSync(path.join(baseline,dir));
  if (!fs.existsSync(destination)) fs.symlinkSync(source,destination,'junction');
  if (fs.realpathSync(destination) !== source) throw Error('Unexpected linked directory: '+destination);
}
for (const entry of ['src','public','package.json','package-lock.json','world-v1-server.mjs']) {
  const dest = path.join(runtime,entry);
  if (!fs.existsSync(dest)) fs.cpSync(path.join(baseline,entry),dest,{recursive:true});
}
fs.cpSync(path.join(candidate,'overlay'),runtime,{recursive:true,force:true});
const serverFile = path.join(runtime,'world-v1-server.mjs');
const original = fs.readFileSync(serverFile,'utf8');
const initial = "dayMode:'auto',rides:{}";
const night = "dayMode:'night',rides:{}";
if (!original.includes(initial) && !original.includes(night)) throw Error('Room defaults changed; verify the candidate startup.');
if (original.includes(initial)) fs.writeFileSync(serverFile,original.replace(initial,night));
const htmlPath = path.join(runtime,'public/world-v1.html');
let html = fs.readFileSync(path.join(baseline,'public/world-v1.html'),'utf8');
html=html.replace('</head>','<link rel="stylesheet" href="/public/vfx-001/panel.css"></head>')
  .replace('</body>','<script type="module" src="/public/vfx-001/panel.js"></script></body>');
fs.writeFileSync(htmlPath,html);
console.log(runtime);
