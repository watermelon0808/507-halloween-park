import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzip} from 'node:zlib';
import {promisify} from 'node:util';
import crypto from 'node:crypto';
const zip=promisify(gzip),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const manifest=JSON.parse(await fs.readFile(path.join(root,'assets/world-v1/world.json'),'utf8')),queue=manifest.assets.filter(a=>a.url.endsWith('.glb'));
const rows=[];async function worker(){while(queue.length){const a=queue.shift(),file=path.join(root,a.url.slice(1)),bytes=await fs.readFile(file),hash=crypto.createHash('sha256').update(bytes).digest('hex');if(hash!==a.sha256)throw new Error('Manifest is stale: '+a.id);const result=await zip(bytes,{level:8}),tmp=file+'.gz.tmp',target=file+'.gz';let unchanged=false;try{unchanged=(await fs.readFile(target)).equals(result);}catch(error){if(error.code!=='ENOENT')throw error;}
 if(!unchanged){await fs.writeFile(tmp,result);await fs.rename(tmp,target);}else{const original=await fs.stat(file),compressed=await fs.stat(target);if(compressed.mtimeMs<original.mtimeMs)await fs.utimes(target,original.atime,original.mtime);}
 rows.push({id:a.id,bytes:bytes.length,gzipBytes:result.length,sha256:hash});}}
await Promise.all([worker(),worker()]);rows.sort((a,b)=>a.id.localeCompare(b.id));
const report={checkedAt:new Date().toISOString(),method:'Lossless HTTP gzip only. No vertex, UV, texture or animation removed.',assets:rows,bytes:rows.reduce((s,r)=>s+r.bytes,0),gzipBytes:rows.reduce((s,r)=>s+r.gzipBytes,0)};
await fs.writeFile(path.join(root,'output/world-v1-compression-verification.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({assets:rows.length,bytes:report.bytes,gzipBytes:report.gzipBytes}));
