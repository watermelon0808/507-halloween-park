import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';

const root=fileURLToPath(new URL('../',import.meta.url)),qa=path.join(root,'output/qa15'),state=path.join(root,'output/game15-publish-preparation.json');
const read=async file=>JSON.parse(await fs.readFile(path.join(root,file),'utf8'));
const sha=data=>createHash('sha256').update(data).digest('hex');
if(process.argv[2]==='--prepare'){
  const tests=await fs.readFile(path.join(root,'output/game15-stage-tests.txt'),'utf8');
  if(!tests.includes('ℹ fail 0')||!tests.includes('ℹ pass 281'))throw Error('Staged regression has not passed');
  const browser=await read('output/realm15-browser-verification.json');if(!browser.result?.passed||browser.result.completed!==9)throw Error('Nine real normal-UI side stories have not completed');
  const production=await read('assets/production/seven-zones-v3/production-report.json'),files=[];
  async function prepare(relative,data){
    const target=path.join(root,relative);await fs.mkdir(path.dirname(target),{recursive:true});await fs.writeFile(target+'.next15',data);files.push({file:relative,sha256:sha(data),bytes:data.length});
  }
  for(const pack of production.packages){
    const relative=`assets/park/zones/${pack.id}.glb`,data=await fs.readFile(path.join(root,'assets/production/seven-zones-v3/runtime',pack.id+'.glb'));
    if(sha(data)!==pack.sha256)throw Error('Art report is stale: '+pack.id);
    await prepare(relative,data);await prepare(relative+'.gz',gzipSync(data,{level:9}));
  }
  for(const relative of ['src/main.js','src/broom-rules.js','src/travel-rules.js','src/park-guide.js','server.mjs','index.html','tests/travel-server.test.mjs','tests/seven-zone-world.test.mjs'])await prepare(relative,await fs.readFile(path.join(qa,relative)));
  for(const relative of ['package.json','package-lock.json']){
    const data=await read(relative);data.version='0.15.0';if(data.packages?.[''])data.packages[''].version='0.15.0';await prepare(relative,Buffer.from(JSON.stringify(data,null,2)+'\n'));
  }
  const manifest=await read('output/manifest15-staged.json');manifest.stage='integrated-under-review';manifest.releaseState='published-for-playtest';manifest.gameIntegrated=true;manifest.version='0.15.0';
  for(const asset of manifest.assets)if(asset.stage==='export-verified'&&asset.sourceFiles?.some(p=>p.includes('seven-zones-v3'))){
    asset.stage='integrated-under-review';asset.gameIntegrated=true;asset.currentRepresentation='blender-authored-runtime-v3';asset.integrationStatus='integrated-under-review';
    if(asset.plannedPublishRuntimeFiles){asset.stagedRuntimeFiles=asset.runtimeFiles;asset.runtimeFiles=asset.plannedPublishRuntimeFiles;delete asset.plannedPublishRuntimeFiles;}
    if(asset.scopeNote)asset.scopeNote=asset.scopeNote.replace('当前导出已验证，独立浏览器QA和公开发布仍待根线程合并证据。','0.15已完成独立浏览器试玩并接入公开试玩，最终风格仍待审阅。');
    asset.integrationEvidence=['output/game15-final-tests.txt','output/realm15-browser-verification.json','output/game15-integration-verification.json'];
  }
  if(manifest.coverage)manifest.coverage.publicDiscoveryAssemblies=9;
  if(manifest.runtimeIntegration){manifest.runtimeIntegration.version='0.15.0';manifest.runtimeIntegration.sourceGeneration='seven-zones-v3';manifest.runtimeIntegration.scope='七区与两池V3精修及九段机关见闻已接入，42项原盖章体验、交通与旧项目保留。新美术全部待用户审阅，正式20角色与换装仍未实现，未完成20台真实设备验收。';}
  for(const batch of manifest.productionBatches||[])if(batch.id==='regional-polish-v15'){batch.stage='integrated-under-review';batch.gameIntegrated=true;batch.integrationEvidence=['output/realm15-browser-verification.json','output/game15-integration-verification.json'];}
  await prepare('assets/production/manifest.json',Buffer.from(JSON.stringify(manifest,null,2)+'\n'));
  for(const pack of production.packages){pack.status='integrated-under-review';pack.gameIntegrated=true;pack.runtime=`assets/park/zones/${pack.id}.glb`;pack.sourceRuntime=`assets/production/seven-zones-v3/runtime/${pack.id}.glb`;}
  production.status='integrated-under-review';production.gameIntegrated=true;production.published=true;production.publishedAt=new Date().toISOString();
  await prepare('assets/production/seven-zones-v3/production-report.json',Buffer.from(JSON.stringify(production,null,2)+'\n'));
  await fs.writeFile(state,JSON.stringify({version:'0.15.0',preparedAt:new Date().toISOString(),files},null,2)+'\n');
  console.log(JSON.stringify({prepared:true,files:files.length,liveReleaseUnchanged:true}));
}else if(process.argv[2]==='--commit'){
  const preparation=JSON.parse(await fs.readFile(state,'utf8')),backup=path.join(root,'output/release15-before');
  // The operator stops only the game HTTP process before this short commit;
  // the public tunnel is kept running, so its URL stays unchanged.
  try{await fetch('http://127.0.0.1:8787/api/info',{signal:AbortSignal.timeout(1200)});throw Error('Stop the game HTTP process before committing the prepared release.');}catch(error){if(error.message.startsWith('Stop the game'))throw error;}
  for(const file of preparation.files)if(sha(await fs.readFile(path.join(root,file.file)+'.next15'))!==file.sha256)throw Error('Prepared file changed: '+file.file);
  await fs.mkdir(backup,{recursive:true});
  for(const file of preparation.files){const target=path.join(root,file.file),previous=path.join(backup,file.file);await fs.mkdir(path.dirname(previous),{recursive:true});try{await fs.copyFile(target,previous);}catch(error){if(error.code!=='ENOENT')throw error;}await fs.rename(target+'.next15',target);}
  await fs.writeFile(path.join(root,'output/game15-publication.json'),JSON.stringify({version:'0.15.0',committedAt:new Date().toISOString(),files:preparation.files,backup:'output/release15-before',backupScope:'Files as present in the workspace immediately before publication; not claimed as a complete historical server snapshot.',publicTunnelRestarted:false},null,2)+'\n');
  console.log(JSON.stringify({published:true,version:'0.15.0',files:preparation.files.length,publicUrlUnchanged:true}));
}else throw Error('Use --prepare, then --commit while the game HTTP process is stopped.');
