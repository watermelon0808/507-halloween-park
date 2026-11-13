import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),relative='assets/production/world-v1/spirits-v1';
const hash=b=>createHash('sha256').update(b).digest('hex');
const layout=JSON.parse(await fs.readFile(path.join(root,relative,'staging/layout.json'),'utf8'));
const bytes=await fs.readFile(path.join(root,relative,'staging/spirits.glb')),source=await fs.readFile(path.join(root,layout.source));
if(hash(bytes)!==layout.runtimeSha256||hash(source)!==layout.sourceSha256||layout.templates.length!==8)throw Error('Final Blender source/export does not match its reviewed layout.');
for(const def of layout.templates)if(!def.root||!def.bodyNode||!(def.height>0)||!(def.tailAnchorY>0))throw Error('Incomplete spirit: '+def.id);
const target=path.join(root,'assets/world-v1/spirits.glb');
try{if(hash(await fs.readFile(target))!==hash(bytes))throw Error('Refusing to overwrite a different spirit runtime.');}catch(e){if(e.code!=='ENOENT')throw e;}
await fs.mkdir(path.join(root,'assets/world-v1/spirits'),{recursive:true});
await fs.writeFile(target,bytes);const gzip=gzipSync(bytes,{level:8});if(hash(gunzipSync(gzip))!==hash(bytes))throw Error('Gzip differs.');await fs.writeFile(target+'.gz',gzip);
const runtimeLayout={...layout,runtime:'assets/world-v1/spirits.glb',runtimeIntegrated:true,leaderNpcId:null,integration:{rendering:'24 instanced authored material parts; original body opacity maps retained',animation:'absolute server time; local lower-cloth bend only; no camera billboards',futureLeader:'registerParadeLeader(npcId,{group,mixer?,update?}); server catalogue id required',userArtApproved:false}};
await fs.writeFile(path.join(root,'assets/world-v1/spirits/layout.json'),JSON.stringify(runtimeLayout,null,2)+'\n');
const report={completed:true,source:layout.source,sourceSha256:hash(source),runtime:runtimeLayout.runtime,runtimeSha256:hash(bytes),runtimeBytes:bytes.length,gzipBytes:gzip.length,templates:layout.templates.map(t=>t.id),geometryRebuiltInEngine:false,originalSourceUnchanged:hash(await fs.readFile(path.join(root,layout.source)))===hash(source),userArtApproved:false};
await fs.writeFile(path.join(root,'output/world-v1-spirits-copy-verification.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
