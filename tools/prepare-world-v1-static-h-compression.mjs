/** Precompress explicit runtime JS/CSS only; originals are never rewritten. */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {gzip,brotliCompress,gunzipSync,brotliDecompressSync,constants} from 'node:zlib';
import {promisify} from 'node:util';
const root=path.resolve(import.meta.dirname,'..'),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),gz=promisify(gzip),br=promisify(brotliCompress),records=[];
const args=process.argv.slice(2),reportOption=args.find(a=>a.startsWith('--report=')),inputs=args.filter(a=>a!==reportOption),reportFile=reportOption?.slice('--report='.length)||'output/H-runtime-static-compression.json';
if(!reportFile.startsWith('output/')||path.relative(root,path.resolve(root,reportFile)).startsWith('..'))throw Error('Report must stay inside project output');
if(!inputs.length)inputs.push('src/world-v1/sky-shape-h-data.js');
for(const input of inputs){
 const file=path.resolve(root,input),relative=path.relative(root,file);if(relative.startsWith('..')||path.isAbsolute(relative)||!/^src[\\/]|^public[\\/]/.test(relative)||!['.js','.mjs','.css'].includes(path.extname(file)))throw Error('Use an explicit runtime JS/CSS file inside src or public');
 const before=await fs.stat(file),bytes=await fs.readFile(file),sourceSha256=sha(bytes),[gzipBytes,brotliBytes]=await Promise.all([gz(bytes,{level:9}),br(bytes,{params:{[constants.BROTLI_PARAM_QUALITY]:9,[constants.BROTLI_PARAM_MODE]:constants.BROTLI_MODE_TEXT}})]),after=await fs.stat(file);
 if(before.size!==after.size||before.mtimeMs!==after.mtimeMs||sha(await fs.readFile(file))!==sourceSha256)throw Error('Runtime source changed during compression; no new sidecars selected');
 if(!gunzipSync(gzipBytes).equals(bytes)||!brotliDecompressSync(brotliBytes).equals(bytes))throw Error('Compression round-trip mismatch');
 const encodings=[];
 for(const[encoding,suffix,body]of[['gzip','.gz',gzipBytes],['br','.br',brotliBytes]]){
  const target=file+suffix,temporary=target+'.'+crypto.randomUUID()+'.tmp';
  try{await fs.writeFile(temporary,body,{flag:'wx'});await fs.rename(temporary,target);const stamp=(Math.ceil(before.mtimeMs)+1)/1000;await fs.utimes(target,stamp,stamp);}finally{await fs.unlink(temporary).catch(e=>{if(e.code!=='ENOENT')throw e;});}
  const stat=await fs.stat(target);if(stat.mtimeMs<before.mtimeMs)throw Error('Compressed sidecar timestamp is older than its source');encodings.push({encoding,path:path.relative(root,target).replaceAll('\\','/'),bytes:body.length,sha256:sha(body),mtimeMs:stat.mtimeMs,roundTripByteEquivalent:true,savingPercent:Math.round((1-body.length/bytes.length)*10000)/100});
 }
 const final=await fs.stat(file);if(final.mtimeMs!==before.mtimeMs||sha(await fs.readFile(file))!==sourceSha256)throw Error('Runtime source changed before completion; rerun compression for the current source');
 records.push({source:relative.replaceAll('\\','/'),sourceBytes:bytes.length,sourceSha256,sourceMtimeMs:before.mtimeMs,originalUnchanged:true,encodings});
}
const report={scope:'Explicit working runtime JS/CSS precompression. No running service restarted, no source rewritten, no publication.',files:records};await fs.writeFile(path.join(root,reportFile),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({report:reportFile,files:records.length,roundTripByteEquivalent:records.every(r=>r.encodings.every(e=>e.roundTripByteEquivalent))}));
