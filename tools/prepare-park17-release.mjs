import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root=new URL('../',import.meta.url),read=p=>fs.readFile(new URL(p,root),'utf8'),write=(p,s)=>fs.writeFile(new URL(p,root),s);
for(const name of ['package.json','package-lock.json']){const data=JSON.parse(await read(name));data.version='0.17.0';if(data.packages?.[''])data.packages[''].version='0.17.0';await write(name,JSON.stringify(data,null,2)+'\n');}
await write('index.html',(await read('index.html')).replace('七域见闻试玩 0.16','七域挑战试玩 0.17').replace('七大主区 · 42 项盖章体验 · 九段机关见闻','七大主区 · 七种专属挑战 · 42 项盖章体验'));
const manifest=JSON.parse(await read('assets/production/manifest.json'));
manifest.version='0.17.0';manifest.userApproved=false;
manifest.policy.future='0.17在七区原代表主线之外加入七种专属挑战、进度对白及设施登乘与离座确认。正式20角色、换装、更多建筑内容与完整候乘通路仍有后续工作；新美术待按区域确认。';
manifest.runtimeIntegration.version='0.17.0';manifest.runtimeIntegration.previousPublicVersion='0.16.0';
manifest.gameplayRelease={version:'0.17.0',scopeDocument:'docs/0.17七区专属挑战与登乘.md',addedVisibleMeshes:0,reusedAuthoredTemplate:'assets/park/world-details.glb#ghost-water',signatureZones:7,stampCatalogCount:42,rideLifecycles:18,transportLifecycles:2,artApproval:'pending',verification:'output/park17-integration-verification.json'};
await write('assets/production/manifest.json',JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify({version:'0.17.0',workspace:fileURLToPath(root),publicServerChanged:false,artApproved:false}));
