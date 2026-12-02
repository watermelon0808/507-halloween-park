import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const lib = path.resolve(here, '../../node_modules/three');
const types = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css',
  '.json':'application/json; charset=utf-8', '.jpg':'image/jpeg', '.png':'image/png', '.glb':'model/gltf-binary',
  '.gltf':'model/gltf+json', '.bin':'application/octet-stream', '.wasm':'application/wasm', '.webp':'image/webp' };
const port = Number(process.argv[2] || 8922);
const server = http.createServer(async (req, res) => {
  try {
    const url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const vendor = url.startsWith('/three/');
    const base = vendor ? lib : here;
    const suffix = vendor ? url.slice(7) : url.slice(1);
    const target = path.resolve(base, suffix || 'index.html');
    if (!target.startsWith(base + path.sep) || !types[path.extname(target)] || !(await stat(target)).isFile()) {
      res.writeHead(404).end(); return;
    }
    res.writeHead(200, {'Content-Type': types[path.extname(target)], 'Cache-Control':'no-cache'});
    res.end(await readFile(target));
  } catch { res.writeHead(404).end(); }
});
server.listen(port, '127.0.0.1', () => console.log('507-ART-002 http://127.0.0.1:' + port));
