import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { brotliCompressSync, gzipSync } from 'node:zlib';

if (process.argv.length !== 3) throw new Error('Usage: node deploy/aliyun/prepare-domain-package.mjs <cloud-package-directory>');
const root = path.resolve(process.argv[2]);
for (const directory of [root, path.join(root, 'public')]) {
  if (!(await fs.lstat(directory)).isDirectory()) throw new Error('Expected a local cloud staging directory');
}
const manifestFile = path.join(root, 'cloud-deployment.json');
if (!(await fs.lstat(manifestFile)).isFile()) throw new Error('Cloud manifest must be a regular file');
const manifest = JSON.parse(await fs.readFile(manifestFile, 'utf8'));
if (manifest.completed !== true || manifest.applied !== true || manifest.publicOrigin !== 'https://denghaonan.cn') {
  throw new Error('Expected a verified cloud staging copy for https://denghaonan.cn');
}
const relative = 'public/world-v1.html';
const file = path.join(root, relative);
if (!(await fs.lstat(file)).isFile()) throw new Error('Game page must be a regular file');
const original = await fs.readFile(file, 'utf8');
const row = manifest.payloads.find(item => item.file === relative);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
if (row?.sha256 !== sha256(original)) throw new Error('Game page does not match its manifest hash');
const filingNumber = '蜀ICP备2026073407号-1';
const filing = `<a id="site-filing" href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer" style="position:fixed;bottom:3px;right:12px;z-index:210;color:#c6c9d0;background:rgba(16,20,29,.75);padding:3px 7px;border-radius:4px;font:11px/1.5 sans-serif;text-decoration:none">${filingNumber}</a>`;
if (original.includes('id="site-filing"') && !original.includes(filing)) {
  throw new Error('Review the existing filing link before staging this build');
}

const updated = original.includes(filing) ? original : original
  .replace('临时试玩入口需要房主的电脑与公网通道保持运行。', '网站由云服务器运行。邀请同学使用同一房间链接加入。')
  .replace('</body>', filing + '\n</body>');
if (!updated.includes(filing)) throw new Error('Filing link could not be added to the game page');

async function replaceFile(destination, contents) {
  const temporary = `${destination}.${randomUUID()}.tmp`;
  await fs.writeFile(temporary, contents, { flag: 'wx' });
  try { await fs.rename(temporary, destination); }
  finally { await fs.rm(temporary, { force: true }); }
}

if (updated !== original || manifest.filing?.number !== filingNumber) {
  const bytes = Buffer.from(updated);
  const changes = [{ destination: file, oldRow: row, bytes }];
  for (const [suffix, compress] of [['.br', brotliCompressSync], ['.gz', gzipSync]]) {
    const sidecar = manifest.payloads.find(item => item.file === relative + suffix);
    if (!sidecar) continue;
    const destination = file + suffix;
    if (!(await fs.lstat(destination)).isFile() || sha256(await fs.readFile(destination)) !== sidecar.sha256) {
      throw new Error('Game page sidecar does not match its manifest: ' + suffix);
    }
    changes.push({ destination, oldRow: sidecar, bytes: compress(bytes) });
  }
  for (const { destination, oldRow, bytes } of changes) {
    await replaceFile(destination, bytes);
    oldRow.bytes = bytes.length;
    oldRow.sha256 = sha256(bytes);
    oldRow.transform = 'cloud-hosting-copy-and-verified-icp-link';
  }
  manifest.bytes = manifest.payloads.reduce((sum, item) => sum + item.bytes, 0);
  manifest.filing = { number: filingNumber, verifiedThrough: 'Aliyun ICP order, authority approved 2026-11-23 08:50', verifiedAt: new Date().toISOString() };
  manifest.scope = 'Cloud deployment copy with domain invitation, cloud-hosting hint and verified ICP link.';
  await replaceFile(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
}
console.log(JSON.stringify({ build: manifest.build, htmlBytes: row.bytes, htmlSha256: row.sha256, files: manifest.payloads.length, bytes: manifest.bytes }));
