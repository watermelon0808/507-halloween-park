import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';

const root = path.resolve(process.argv[2]);
const manifestFile = path.join(root, 'cloud-deployment.json');
const manifest = JSON.parse(await fs.readFile(manifestFile, 'utf8'));
if (manifest.build !== '20261119S2' || !manifest.completed) {
  throw new Error('Expected the verified S2 cloud staging copy');
}
const relative = 'public/world-v1.html';
const file = path.join(root, relative);
const original = await fs.readFile(file, 'utf8');
if (original.includes('id="site-filing"')) throw new Error('Filing already added');
const filing = '<a id="site-filing" href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer" style="position:fixed;bottom:3px;right:12px;z-index:210;color:#c6c9d0;background:rgba(16,20,29,.75);padding:3px 7px;border-radius:4px;font:11px/1.5 sans-serif;text-decoration:none">蜀ICP备2026073407号-1</a>';
const updated = original.replace('临时试玩入口需要房主的电脑与公网通道保持运行。', '网站由云服务器运行。邀请同学使用同一房间链接加入。').replace('</body>', filing + '\n</body>');
if (updated === original || !updated.includes(filing)) throw new Error('HTML update failed');
await fs.writeFile(file, updated);
const bytes = Buffer.from(updated);
const row = manifest.payloads.find(item => item.file === relative);
if (!row) throw new Error('HTML missing from cloud manifest');
row.bytes = bytes.length;
row.sha256 = createHash('sha256').update(bytes).digest('hex');
row.transform = 'cloud-hosting-copy-and-verified-icp-link';
manifest.bytes = manifest.payloads.reduce((sum, item) => sum + item.bytes, 0);
manifest.filing = {number: '蜀ICP备2026073407号-1', verifiedThrough: 'Aliyun ICP order, authority approved 2026-11-23 08:50', verifiedAt: new Date().toISOString()};
manifest.scope = 'S2 deployment copy with new-domain invitation, cloud-hosting hint and verified ICP link. Original frozen game and artwork preserved.';
await fs.writeFile(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
console.log(JSON.stringify({build:manifest.build, htmlBytes:row.bytes, htmlSha256:row.sha256, files:manifest.payloads.length, bytes:manifest.bytes}));
