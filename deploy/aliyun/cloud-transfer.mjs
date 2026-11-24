import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const directory = path.resolve(process.argv[2]);
const privateFile = path.join(directory, 'transfer-private.json');
const token = fs.existsSync(privateFile) ? JSON.parse(fs.readFileSync(privateFile, 'utf8')).token : crypto.randomBytes(24).toString('hex');
fs.writeFileSync(path.join(directory, 'transfer-private.json'), JSON.stringify({token, port:18798, pid:process.pid}));
const files = new Map([
  ['inspect.py', path.resolve('deploy/aliyun/inspect-domain-host.py')],
  ['install.py', path.resolve('deploy/aliyun/install-domain-s2.py')],
  ['release.json', path.join(directory, 'release.json')],
  ['gateway.mjs', path.resolve('tools/k-public-gateway.mjs')],
  ['node.tar.xz', path.join(directory, 'node.tar.xz')],
  ['publish.py', path.resolve('deploy/aliyun/publish-domain-s2.py')],
]);
const archive = path.join(directory, 'twilight-S2.tar.gz');
let downloaded = 0;
const server = http.createServer((req, res) => {
  const base = '/' + token + '/';
  if (!req.url.startsWith(base)) { res.writeHead(404).end(); return; }
  const name = req.url.slice(base.length);
  if (req.method === 'POST' && name === 'report') {
    const buffers = []; let count = 0;
    req.on('data', bytes => { count += bytes.length; if(count > 128*1024) req.destroy(); else buffers.push(bytes); });
    req.on('end', () => {
      try {
        const report = JSON.parse(Buffer.concat(buffers).toString('utf8'));
        fs.writeFileSync(path.join(directory, 'remote-report.json'), JSON.stringify(report, null, 2));
        fs.appendFileSync(path.join(directory, 'remote-events.jsonl'), JSON.stringify(report) + '\n');
        res.writeHead(200).end('ok');
      } catch { res.writeHead(400).end(); }
    }); return;
  }
  if (!['HEAD','GET'].includes(req.method)) { res.writeHead(405).end(); return; }
  const match = /^chunk-(\d{3})$/.exec(name);
  const file = match ? archive : files.get(name);
  if (!file || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
  const size = fs.statSync(file).size;
  const offset = match ? Number(match[1]) * 64*1024*1024 : 0;
  const length = match ? Math.min(64*1024*1024, size - offset) : size;
  if (length <= 0) { res.writeHead(404).end(); return; }
  let start = 0, end = length-1, status = 200;
  if (req.headers.range) {
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
    if (!range || Number(range[1]) >= length) { res.writeHead(416, {'Content-Range':`bytes */${length}`}).end(); return; }
    start = Number(range[1]); end = range[2] ? Math.min(Number(range[2]), end) : end; status = 206;
  }
  const headers = {'Content-Type':'application/octet-stream','Content-Length':end-start+1,'Accept-Ranges':'bytes','Cache-Control':'no-store'};
  if (status === 206) headers['Content-Range'] = `bytes ${start}-${end}/${length}`;
  res.writeHead(status, headers);
  if (req.method === 'HEAD') { res.end(); return; }
  const stream = fs.createReadStream(file, {start:offset+start, end:offset+end});
  stream.on('data', data => { downloaded += data.length; });
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
});
server.listen(18798, '127.0.0.1', () => console.log('Transfer listener ready on loopback port 18798'));
setInterval(() => fs.writeFileSync(path.join(directory,'transfer-stats.json'), JSON.stringify({downloaded, checkedAt:new Date().toISOString()})), 5000).unref();
