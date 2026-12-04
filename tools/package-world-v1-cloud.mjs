import fs from 'node:fs/promises';
import {createReadStream,constants} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {gzipSync,brotliCompressSync} from 'node:zlib';
import QRCode from 'qrcode';

const ROOT=path.resolve(import.meta.dirname,'..'),ACCESS='assets/world-v1/preview/access.json',QR='assets/world-v1/preview/join.png';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
async function digest(file){const hash=createHash('sha256');for await(const bytes of createReadStream(file))hash.update(bytes);return hash.digest('hex');}

export function cloudOrigin(value){
 if(value===undefined)return null;
 const u=new URL(value),host=u.hostname.toLowerCase();
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash||!host.includes('.')||!host.split('.').every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))||/^\d+\.\d+\.\d+\.\d+$/.test(host)||/(?:^|\.)(?:localhost|local|lan|internal|home)$/.test(host)||/(?:^|\.)trycloudflare\.com$/.test(host))throw Error('Use the new HTTPS DNS origin without credentials, port, path or old tunnel hostname');
 return u.origin;
}

export function cloudPayloadPath(file){
 if(typeof file!=='string'||!file||path.isAbsolute(file)||/[\\:\x00-\x1f\x7f]/.test(file)||/%(?:2e|2f|5c)/i.test(file)||file.split('/').some(p=>!p||p==='.'||p==='..'||/[. ]$/.test(p)||/^(?:\.git|\.runtime|node_modules|__pycache__|\.env(?:\..*)?)$/i.test(p)))throw Error('Unsafe publication payload path: '+file);
 if(!/^(?:package(?:-lock)?\.json|(?:world-v1-)?server\.mjs(?:\.(?:gz|br))?|(?:src|public|assets)\/.+)$/.test(file))throw Error('Non-runtime publication path: '+file);
 const plain=file.replace(/\.(?:gz|br)$/,'');
 const photoDependency=/^assets\/world-v1\/visitor-photo\/(?:face_landmarker\.task|(?:LICENSE|NOTICE)\.txt|wasm\/vision_wasm_(?:nosimd_)?internal\.wasm)$/.test(plain);
 if(!photoDependency&&!/\.(?:js|mjs|json|html|css|glb|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|otf|mp3|ogg|m4a|wav|mp4|webm)$/i.test(plain))throw Error('Private or authoring file is not a runtime payload: '+file);
 return file;
}

async function unlinked(workspace,file){
 const relative=path.relative(workspace,file);if(!relative||relative.startsWith('..')||path.isAbsolute(relative))throw Error('File must stay inside the workspace');
 let current=workspace;for(const part of relative.split(path.sep)){current=path.join(current,part);let stat;try{stat=await fs.lstat(current);}catch(e){if(e.code==='ENOENT')return;throw e;}if(stat.isSymbolicLink())throw Error('Linked package input/output is not allowed: '+current);}
}

export async function packageFrozenWorld({workspace=ROOT,build,publicationSha256,origin,room='CLASS507',output,apply=false}={}){
 workspace=await fs.realpath(workspace);
 if(typeof build!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(build)||typeof publicationSha256!=='string'||!/^[a-f0-9]{64}$/.test(publicationSha256))throw Error('An explicit frozen build and pinned publication SHA256 are required');
 if(!/^[A-Za-z0-9_-]{1,48}$/.test(room))throw Error('Invalid room ID');
 const publicOrigin=cloudOrigin(origin),source=path.join(workspace,'.runtime/world-v1-published',build),manifestFile=path.join(source,'publication.json');await unlinked(workspace,manifestFile);
 const manifestBytes=await fs.readFile(manifestFile);if(sha(manifestBytes)!==publicationSha256)throw Error('Frozen publication SHA256 mismatch');const manifest=JSON.parse(manifestBytes);
 if(manifest.completed!==true||manifest.build!==build||manifest.entry!=='world-v1-server.mjs'||!Array.isArray(manifest.files))throw Error('Only a completed world-v1 frozen publication can be packaged');
 const rows=new Map(),caseNames=new Set();let totalBytes=0;
 for(const row of manifest.files){cloudPayloadPath(row.file);if(caseNames.has(row.file.toLowerCase())||!Number.isSafeInteger(row.bytes)||row.bytes<0||!/^[a-f0-9]{64}$/.test(row.sha256))throw Error('Duplicate or invalid publication payload: '+row.file);caseNames.add(row.file.toLowerCase());rows.set(row.file,row);totalBytes+=row.bytes;}
 if(totalBytes!==manifest.bytes)throw Error('Publication byte total mismatch');
 for(const required of['package.json','package-lock.json','world-v1-server.mjs','public/world-v1.html','assets/world-v1/world.json',ACCESS,QR])if(!rows.has(required))throw Error('Missing required runtime payload: '+required);
 for(const file of rows.keys())if(file.startsWith('assets/world-v1/preview/')&&![ACCESS,QR].some(known=>file===known||file===known+'.gz'||file===known+'.br'))throw Error('Additional preview asset needs an explicit invitation review: '+file);
 const cloudRoot=path.join(workspace,'.runtime/world-v1-cloud'),destination=path.resolve(workspace,output??path.relative(workspace,path.join(cloudRoot,build))),relative=path.relative(cloudRoot,destination);
 if(!relative||relative.startsWith('..')||path.isAbsolute(relative))throw Error('Output must be a new directory beneath .runtime/world-v1-cloud');await unlinked(workspace,destination);
 const plan={build,sourcePublicationSha256:publicationSha256,files:rows.size,sourceBytes:totalBytes,destination:path.relative(workspace,destination).split(path.sep).join('/'),publicOrigin,room,runtimeEntrypoint:'world-v1-server.mjs',nodeHost:'127.0.0.1',nodePort:18796,applied:false,sourcePayloadsHashed:0,domainDnsOrCertificateVerified:false,remoteDeploymentPerformed:false,pending:publicOrigin?[]:['new HTTPS origin'],scope:'Plan only: no model reads, staging copies, archive, dependency installation, remote access or service changes.'};
 if(!apply)return plan;
 if(!publicOrigin)throw Error('A new HTTPS origin is required before generating cloud invitation assets');
 try{await fs.lstat(destination);throw Error('Cloud output already exists; preserve it and choose a new output directory');}catch(e){if(e.code!=='ENOENT')throw e;}
 const game=new URL('/public/world-v1.html',publicOrigin);game.searchParams.set('room',room);game.searchParams.set('v',build);
 const generated=new Map([[ACCESS,Buffer.from(JSON.stringify({publicOrigin,qrRoom:room,qrUrl:'/'+QR})+'\n')],[QR,await QRCode.toBuffer(game.href,{type:'png',width:512,margin:3,errorCorrectionLevel:'M'})]]);
 for(const [file,bytes]of [...generated])for(const [suffix,encode]of[['.gz',gzipSync],['.br',brotliCompressSync]])if(rows.has(file+suffix))generated.set(file+suffix,encode(bytes));
 await fs.mkdir(destination,{recursive:true});await fs.writeFile(path.join(destination,'.cloud-package-incomplete'),'Do not deploy: package validation is incomplete.\n',{flag:'wx'});const packaged=[];
 for(const row of rows.values()){
  const from=path.join(source,row.file),to=path.join(destination,row.file);await unlinked(workspace,from);const metadata=await fs.stat(from);
  if(!metadata.isFile()||metadata.size!==row.bytes||await digest(from)!==row.sha256)throw Error('Frozen payload changed: '+row.file);plan.sourcePayloadsHashed++;
  await fs.mkdir(path.dirname(to),{recursive:true});await fs.copyFile(from,to,constants.COPYFILE_EXCL);if(await digest(to)!==row.sha256)throw Error('Copied payload SHA256 mismatch: '+row.file);
  const override=generated.get(row.file);if(override)await fs.writeFile(to,override);const targetHash=override?sha(override):row.sha256,targetBytes=override?override.length:row.bytes;if(override&&await digest(to)!==targetHash)throw Error('Generated invitation SHA256 mismatch: '+row.file);
  if(/\.(?:json|html|css|js|mjs)$/.test(row.file)&&/https?:\/\/[a-z0-9-]+\.trycloudflare\.com/i.test(await fs.readFile(to,'utf8')))throw Error('Old tunnel URL remains in packaged runtime text: '+row.file);
  packaged.push({file:row.file,bytes:targetBytes,sha256:targetHash,sourceSha256:row.sha256,...(override?{transform:'new-domain-invitation'}:{})});
 }
 if(sha(await fs.readFile(manifestFile))!==publicationSha256)throw Error('Source publication changed while packaging');
 await fs.writeFile(path.join(destination,'source-publication.json'),manifestBytes,{flag:'wx'});
 const report={...plan,applied:true,completed:true,createdAt:new Date().toISOString(),gameUrl:game.href,bytes:packaged.reduce((n,r)=>n+r.bytes,0),payloads:packaged,sourceModifiedByPackager:false,sourcePayloadsHashed:rows.size,gameArtworkChanged:false,invitationChanged:true,standardWsCompressionEnabled:false,scope:'Validated local staging copy derived from the pinned frozen publication. Only invitation JSON/QR and any existing sidecars are regenerated. No archive, dependencies, DNS, TLS, SSH, remote deployment or services were created.'};
 await fs.writeFile(path.join(destination,'cloud-deployment.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});await fs.unlink(path.join(destination,'.cloud-package-incomplete'));return report;
}

if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 try{const options={};for(let i=2;i<process.argv.length;i++){const argument=process.argv[i];if(argument==='--apply'){if(options.apply)throw Error('Duplicate --apply');options.apply=true;continue;}const match=/^--(build|publication-sha256|origin|room|output)(?:=(.*))?$/.exec(argument);if(!match)throw Error('Unknown option: '+argument);const key=match[1]==='publication-sha256'?'publicationSha256':match[1];if(Object.hasOwn(options,key))throw Error('Duplicate option: '+key);const value=match[2]??process.argv[++i];if(!value||value.startsWith('--'))throw Error('Missing option value: '+key);options[key]=value;}const report=await packageFrozenWorld(options);console.log(JSON.stringify({...report,payloads:report.payloads?{count:report.payloads.length}:undefined},null,2));}catch(error){console.error(error.message);process.exitCode=1;}
}
