import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url)),read=p=>fs.readFile(path.join(root,p)),json=async p=>JSON.parse(await read(p)),hash=b=>createHash('sha256').update(b).digest('hex'),backup=path.join(root,'output/release16-before');
assert.match((await read('output/zone16-final-tests.txt')).toString(),/pass 336/);assert.ok((await json('output/zone16-browser-verification.json')).passed);assert.ok((await json('output/pool-content-v4-verification.json')).passed);
const manifest=await json('output/manifest16-staged.json');manifest.releaseState='published-for-playtest';manifest.policy.future='七区与两池已有可完成的代表流程与独立见闻；0.16已接入两池功能机关与移动施法修正。正式20角色、换装、更多建筑内容与完整候乘通路仍有后续工作；新美术待按区域确认。';manifest.runtimeIntegration.published=true;manifest.runtimeIntegration.publishedAt=new Date().toISOString();
await fs.mkdir(path.join(backup,'assets/park/zones'),{recursive:true});await fs.mkdir(path.join(backup,'assets/production'),{recursive:true});await fs.copyFile(path.join(root,'assets/production/manifest.json'),path.join(backup,'assets/production/manifest.json'));
const files=[];
for(const id of ['trial','expedition']){
  const report=await json(`assets/production/pool-content-v4/${id}/report.json`),bytes=await read(report.glb);assert.equal(hash(bytes),report.glbSha256);
  for(const suffix of ['.glb','.glb.gz']){const file=`assets/park/zones/${id}${suffix}`,out=path.join(root,file),old=await read(file);await fs.writeFile(path.join(backup,file),old);const data=suffix==='.glb'?bytes:gzipSync(bytes,{level:9});await fs.writeFile(out+'.next16',data);await fs.rename(out+'.next16',out);files.push({file,sha256:hash(data),bytes:data.length});}
  report.gameIntegrated=true;report.status='integrated-under-review';report.userApproved=false;await fs.writeFile(path.join(root,`assets/production/pool-content-v4/${id}/report.json`),JSON.stringify(report,null,2)+'\n');
}
await fs.writeFile(path.join(root,'assets/production/manifest.json.next16'),JSON.stringify(manifest,null,2)+'\n');await fs.rename(path.join(root,'assets/production/manifest.json.next16'),path.join(root,'assets/production/manifest.json'));
for(const file of ['server.mjs','src/main.js','src/action-rules.js','src/adventure-client.js','src/element-aim.js','src/world-zone-rules.js','src/world-zone-state.js','src/world-zone-client.js','src/world-zone-presentation.js','src/world-zone.css','src/pool-content-layout.js','index.html','package.json'])files.push({file,sha256:hash(await read(file))});
await fs.writeFile(path.join(root,'output/game16-publication.json'),JSON.stringify({version:'0.16.0',publishedAt:new Date().toISOString(),files,assetBackup:'output/release16-before',previousRunningSource:'output/live152',artApproved:false,publicTunnelRestarted:false},null,2)+'\n');console.log(JSON.stringify({published:true,version:'0.16.0',regionalPackagesReplaced:2,publicTunnelRestarted:false}));
