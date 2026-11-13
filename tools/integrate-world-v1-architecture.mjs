import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
const root=path.resolve(fileURLToPath(new URL('../',import.meta.url)));
const json=async p=>JSON.parse(await fs.readFile(path.join(root,p),'utf8'));
async function sha(file){const hash=createHash('sha256');for await(const chunk of createReadStream(file))hash.update(chunk);return hash.digest('hex');}
const arrival=await json('assets/production/world-v1/arrival-landmarks/report.json');
const wild=await json('assets/production/world-v1/regional-landmarks-wild/staged-catalog.json');
const civic=await json('assets/production/world-v1/regional-landmarks-civic/index.json');
const rows=[{id:'arrival-landmarks',...arrival,layout:'assets/production/world-v1/arrival-landmarks/layout.json'},...wild.assets,...civic.models];
if(rows.length!==8||new Set(rows.map(r=>r.id)).size!==8)throw new Error('All eight architectural packs are required.');
const results=[];
for(const row of rows){
 const source=path.join(root,row.source),staged=path.join(root,row.stagedRuntime),layoutFile=path.join(root,row.layout);
 if(await sha(source)!==row.sourceSha256||await sha(staged)!==row.runtimeSha256)throw new Error('Source/export changed: '+row.id);
 const originalLayoutSha256=await sha(layoutFile),layout=await json(row.layout);
 if(row.layoutSha256&&row.layoutSha256!==originalLayoutSha256)throw new Error('Layout changed: '+row.id);
 if(layout.runtimeSha256!==row.runtimeSha256)throw new Error('Layout does not describe this GLB: '+row.id);
 const runtime='assets/world-v1/'+row.id+'.glb',target=path.join(root,runtime),directory=path.join(root,'assets/world-v1',row.id);
 try{if(await sha(target)!==row.runtimeSha256)throw new Error('A different runtime already exists: '+row.id);}catch(error){if(error.code!=='ENOENT')throw error;await fs.copyFile(staged,target);}
 await fs.mkdir(directory,{recursive:true});
 const data=await fs.readFile(target),compressed=gzipSync(data,{level:8});
 if(createHash('sha256').update(gunzipSync(compressed)).digest('hex')!==row.runtimeSha256)throw new Error('Lossless compression failed: '+row.id);
 await fs.writeFile(target+'.gz',compressed);
 layout.runtime=runtime;layout.integration={stage:'registered-awaiting-browser-verification',sourceLayout:row.layout,sourceLayoutSha256:originalLayoutSha256,visibleGeometryUnchanged:true,userApproved:false};
 await fs.writeFile(path.join(directory,'layout.json'),JSON.stringify(layout,null,2)+'\n');
 results.push({id:row.id,source:row.source,sourceSha256:row.sourceSha256,stagedRuntime:row.stagedRuntime,runtime,runtimeSha256:await sha(target),bytes:data.length,gzipBytes:compressed.length,sourceLayout:row.layout,sourceLayoutSha256:originalLayoutSha256,runtimeLayoutSha256:await sha(path.join(directory,'layout.json')),visibleGeometryUnchanged:true});
}
await fs.writeFile(path.join(root,'output/world-v1-architecture-copy-verification.json'),JSON.stringify({checkedAt:new Date().toISOString(),passed:true,packs:results,newGeometryAuthoredInBlender:true,oldModelsOverwritten:false,runtimeBrowserVerified:false,userArtApproved:false},null,2)+'\n');
console.log(JSON.stringify({packs:results.length,bytes:results.reduce((s,r)=>s+r.bytes,0),gzipBytes:results.reduce((s,r)=>s+r.gzipBytes,0)}));
