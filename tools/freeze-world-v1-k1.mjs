import fs from 'node:fs/promises';
import {createReadStream,constants} from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gzipSync,brotliCompressSync,gunzipSync,brotliDecompressSync} from 'node:zlib';

const root=path.resolve(import.meta.dirname,'..'),build='20261115K1',baseBuild='20261115K';
const base=path.join(root,'.runtime/world-v1-published',baseBuild),relativeRoot='.runtime/world-v1-published/'+build,target=path.join(root,relativeRoot);
export const K1_SOURCE_PATCHES=['world-v1-server.mjs','src/world-v1/client.js','src/world-v1/aim-control.js','src/world-v1/motion.js','src/world-v1/game-rules.js','src/world-v1/player-wire.js','src/world-v1/network-transport.js'];
const sha=b=>createHash('sha256').update(b).digest('hex');
async function digest(file){const h=createHash('sha256');for await(const block of createReadStream(file))h.update(block);return h.digest('hex');}
function safe(file){assert.ok(typeof file==='string'&&!path.isAbsolute(file)&&!file.includes('\\')&&!file.includes(':')&&!file.split('/').some(p=>!p||p==='.'||p==='..'),'Invalid publication path');}

// Derive only these bug fixes from immutable K. No working-tree models, world
// layouts or other in-progress source files are allowed into this candidate.
export async function freezeK1({apply=false}={}){
 const baseBytes=await fs.readFile(path.join(base,'publication.json')),baseline=JSON.parse(baseBytes);
 assert.equal(sha(baseBytes),'0ce1a9cae8c267589b473358b4f2db8c5eed45359fbc32c8fecd19bc3cfbdfce');
 assert.equal(baseline.completed,true);assert.equal(baseline.build,baseBuild);
 const patches=new Map();
 for(const file of K1_SOURCE_PATCHES){safe(file);const bytes=await fs.readFile(path.join(root,file));patches.set(file,bytes);
  for(const [suffix,encode,decode]of[['.gz',gzipSync,gunzipSync],['.br',brotliCompressSync,brotliDecompressSync]]){const compressed=encode(bytes);assert.deepEqual(decode(compressed),bytes);patches.set(file+suffix,compressed);}
 }
 const htmlFile='public/world-v1.html',html=await fs.readFile(path.join(base,htmlFile),'utf8');assert.ok(html.includes(baseBuild));patches.set(htmlFile,Buffer.from(html.replaceAll(baseBuild,build)));
 const worldFile='assets/world-v1/world.json',baseWorldBytes=await fs.readFile(path.join(base,worldFile)),world=JSON.parse(baseWorldBytes);
 assert.equal(sha(baseWorldBytes),'4f332ef1876695595d38a986ace37520aaf89a6d7092bf55937250656320f5a1');assert.equal(world.build,baseBuild);
 world.build=build;world.networkFixesK1={baseBuild,scope:['WAN input acknowledgement and replay','opt-in ordered gzip transport','stable reticle','register existing ride collision'],artChanged:false,formalRelease:false};patches.set(worldFile,Buffer.from(JSON.stringify(world)));
 const records=new Map(baseline.files.map(row=>[row.file,row]));assert.equal(records.size,baseline.files.length);
 const planned=[];
 for(const file of [...new Set([...records.keys(),...patches.keys()])].sort()){
  safe(file);const original=records.get(file);if(original){assert.equal(await digest(path.join(base,file)),original.sha256,'Frozen K changed '+file);assert.equal((await fs.stat(path.join(base,file))).size,original.bytes);}
  const bytes=patches.get(file);planned.push(bytes?{file,bytes:bytes.length,sha256:sha(bytes),source:'K1-bounded-bugfix'}:{...original,source:baseBuild});
 }
 const report={schemaVersion:1,completed:apply,build,baseBuild,basePublicationSha256:sha(baseBytes),relativeRoot,entry:'world-v1-server.mjs',createdAt:new Date().toISOString(),files:planned,bytes:planned.reduce((n,r)=>n+r.bytes,0),allSourceAndTargetHashesMatch:apply,allCompressionSidecarsRoundTripByteEquivalent:true,dependencyReuse:baseline.dependencyReuse,formalRelease:false,userVisualApproval:false,localOnly:true,sourcePatches:K1_SOURCE_PATCHES.map(file=>({file,sha256:sha(patches.get(file))})),acceptance:{codePending:true,nativePending:true},scope:{artChanged:false,allWorldCollisionsComplete:false,fullWorldAcceptance:false,independentNetworksPending:true}};
 if(!apply){console.log(JSON.stringify({checked:true,build,files:planned.length,changed:planned.filter(r=>r.source!==baseBuild).length,pointerSwitched:false}));return report;}
 await fs.mkdir(target); // An existing candidate is never overwritten.
 for(const row of planned){const destination=path.join(target,row.file);await fs.mkdir(path.dirname(destination),{recursive:true});if(patches.has(row.file))await fs.writeFile(destination,patches.get(row.file),{flag:'wx'});else{const source=path.join(base,row.file),metadata=await fs.stat(source);await fs.copyFile(source,destination,constants.COPYFILE_EXCL);await fs.utimes(destination,metadata.atime,metadata.mtime);}assert.equal(await digest(destination),row.sha256,'Candidate copy changed '+row.file);}
 for(const row of report.sourcePatches)assert.equal(await digest(path.join(root,row.file)),row.sha256,'Source changed during freeze '+row.file);
 await fs.symlink(path.join(root,'node_modules'),path.join(target,'node_modules'),process.platform==='win32'?'junction':'dir');
 await fs.writeFile(path.join(target,'publication.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 await fs.writeFile(path.join(root,'output/K1-freeze.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({build,files:planned.length,bytes:report.bytes,pointerSwitched:false,acceptancePending:true}));return report;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.resolve(import.meta.filename))await freezeK1({apply:process.argv.includes('--apply')});
