import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url)),dest=path.join(root,'output/live17');
const read=p=>fs.readFile(path.join(root,p)),json=async p=>JSON.parse(await read(p)),hash=b=>createHash('sha256').update(b).digest('hex');
const tests=(await read('output/park17-final-tests.txt')).toString();assert.match(tests,/fail 0/);const count=Number(tests.match(/pass (\d+)/)?.[1]);assert.ok(count>=365);
for(const file of ['output/ride17-browser-verification.json','output/signature17-world-browser-verification.json','output/signature17-magic-browser-verification.json','output/signature17-mine-browser-verification.json'])assert.equal((await json(file)).passed,true,file);
const world=await json('output/signature17-world-browser-verification.json');assert.equal(world.finalDayCameraRecheck.passed,true);assert.equal(world.finalBeastMotionRecheck.passed,true);
const manifest=await json('assets/production/manifest.json');assert.equal(manifest.version,'0.17.0');assert.equal(manifest.userApproved,false);
const baseline=await json('output/runtime-delivery-verification.json');assert.equal(baseline.allPassed,true);for(const file of baseline.files)assert.equal(hash(await read(file.file)),file.sha256,'Unplanned model change: '+file.file);
for(const [file,digest]of [['assets/production/entrance-lake-v1/entrance-lake-v1.blend','6dedc2392d9cbd080b2c3dee87f2e85dfbe20ad0c8e534b2945162824ee459a2'],['assets/park/production-scenery.glb','02a41c66ef1c2bf1f673f152029a31d467eaaeb94633fbe86dcd6a92dca1ccc1']])assert.equal(hash(await read(file)),digest);
try{await fs.access(dest);throw Error('A live17 snapshot already exists; preserve it and inspect before preparing again.');}catch(error){if(error.code!=='ENOENT')throw error;}
execFileSync(process.execPath,[path.join(root,'tools/stage-park17.mjs'),'output/live17'],{cwd:root,stdio:'ignore'});
const files=[];
async function record(relative){const data=await read(relative),copy=await fs.readFile(path.join(dest,relative));assert.equal(hash(data),hash(copy),'Snapshot differs: '+relative);files.push({file:relative,sha256:hash(data),bytes:data.length});}
async function walk(relative){for(const entry of await fs.readdir(path.join(root,relative),{withFileTypes:true})){const file=relative+'/'+entry.name;if(entry.isDirectory())await walk(file);else await record(file);}}
await walk('src');for(const file of ['server.mjs','index.html','package.json','package-lock.json'])await record(file);
for(const file of baseline.files){await record(file.file);await record(file.file+'.gz');}
const report={version:'0.17.0',state:'prepared-for-activation',preparedAt:new Date().toISOString(),runtimeRoot:'output/live17',previousRuntimeRoot:'output/live16',files,automatedTests:count,unchangedRuntimeModels:baseline.files.length,sourceCopied:true,runtimeAssetsHardLinked:true,publicTunnelRestarted:false,artApproved:false};
await fs.writeFile(path.join(root,'output/park17-publication.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({prepared:true,version:report.version,runtimeRoot:report.runtimeRoot,files:files.length,tests:count,unchangedModels:baseline.files.length,publicServerChanged:false}));
