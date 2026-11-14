import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const OUTPUT=path.join(ROOT,'docs/project-history/F角色与室内试玩备份核验.json');
const DEFAULT_BASE='788d46af872b9ba1a4c60a7ca186ae20c161f7bd';
const DEFAULT_TAG='checkpoint-world-v1-cast-interiors-20261114F';
const NPC_SAMPLE_OID='544643706b7400695a669d4e2e4a5c7e360c2f909444070aba34ed13942db666';
const NPC_SAMPLE_SIZE=843220;
const GIT_ENV={...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'Never',GCM_GUI_PROMPT:'0',GIT_TRACE:'0',GIT_TRACE_CURL:'0',GIT_CURL_VERBOSE:'0',GCM_TRACE:'0'};

class VerificationError extends Error{constructor(code){super(code);this.code=code;}}
const requireTrue=(condition,code)=>{if(!condition)throw new VerificationError(code);};
function git(args,input){
 try{return execFileSync('git',args,{cwd:ROOT,input,windowsHide:true,timeout:120000,maxBuffer:64*1024*1024,stdio:['pipe','pipe','pipe'],env:GIT_ENV});}
 catch{throw new VerificationError('git-'+args[0]+'-failed');}
}
function options(){
 const result={base:DEFAULT_BASE,tag:DEFAULT_TAG,commit:null},args=process.argv.slice(2);
 for(let i=0;i<args.length;i++){
  const name=args[i];requireTrue(['--base','--commit','--tag'].includes(name)&&i+1<args.length,'invalid-command-options');result[name.slice(2)]=args[++i];
 }
 requireTrue(/^[a-f0-9]{40}$/i.test(result.base)&&/^[a-f0-9]{40}$/i.test(result.commit??''),'full-base-and-commit-sha-required');
 git(['check-ref-format','refs/tags/'+result.tag]);result.base=result.base.toLowerCase();result.commit=result.commit.toLowerCase();return result;
}
function repository(){
 const origin=git(['remote','get-url','origin']).toString('utf8').trim();let owner,repo;
 if(origin.startsWith('https://')){
  const url=new URL(origin);requireTrue(url.hostname==='github.com'&&!url.username&&!url.password&&!url.search&&!url.hash,'origin-must-be-a-credential-free-github-repository');const parts=url.pathname.split('/').filter(Boolean);requireTrue(parts.length===2,'invalid-github-origin');[owner,repo]=parts;
 }else{
  const match=/^(?:git@github\.com:|ssh:\/\/git@github\.com\/)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/.exec(origin);requireTrue(!!match,'origin-must-be-a-github-repository');[,owner,repo]=match;
 }
 repo=repo.replace(/\.git$/,'');requireTrue(/^[A-Za-z0-9_.-]+$/.test(owner)&&/^[A-Za-z0-9_.-]+$/.test(repo),'invalid-github-repository-name');
 return {owner,repo,fullName:owner+'/'+repo,https:'https://github.com/'+owner+'/'+repo+'.git'};
}
function tree(commit){
 return git(['ls-tree','-r','-z','--full-tree',commit]).toString('utf8').split('\0').filter(Boolean).map(row=>{const split=row.indexOf('\t'),[mode,type,blob]=row.slice(0,split).split(' ');return {mode,type,blob,path:row.slice(split+1)};});
}
function smallBlobs(entries){
 const ids=[...new Set(entries.filter(e=>e.type==='blob').map(e=>e.blob))],checks=git(['cat-file','--batch-check=%(objectname) %(objecttype) %(objectsize)'],ids.join('\n')+'\n').toString('utf8').trim().split('\n'),small=[];
 for(const line of checks){const[oid,kind,size]=line.split(' ');if(kind==='blob'&&Number(size)<=1024)small.push(oid);}
 if(!small.length)return new Map();
 const bytes=git(['cat-file','--batch'],small.join('\n')+'\n'),result=new Map();let at=0;
 for(const ignored of small){const end=bytes.indexOf(10,at),[oid,kind,size]=bytes.toString('utf8',at,end).split(' '),length=Number(size);requireTrue(kind==='blob'&&Number.isSafeInteger(length),'invalid-git-blob-header');at=end+1;result.set(oid,bytes.subarray(at,at+length));at+=length+1;}
 requireTrue(at===bytes.length,'invalid-git-batch-boundary');return result;
}
function pointers(baseEntries,commitEntries){
 const blobs=smallBlobs([...baseEntries,...commitEntries]),parsed=new Map();
 for(const[blob,bytes]of blobs){const match=/^version https:\/\/git-lfs.github.com\/spec\/v1\n(?:ext-[^\n]+\n)*oid sha256:([a-f0-9]{64})\nsize ([0-9]+)\n$/.exec(bytes.toString('utf8'));if(match)parsed.set(blob,{oid:match[1],size:Number(match[2])});}
 const baseOids=new Set(baseEntries.flatMap(e=>parsed.has(e.blob)?[parsed.get(e.blob).oid]:[])),newObjects=new Map();let sampleNpc=null;
 for(const entry of commitEntries){
  const pointer=parsed.get(entry.blob);if(!pointer)continue;
  if(entry.path==='assets/world-v1/ambient-spirits-f.glb')sampleNpc=pointer;
  if(baseOids.has(pointer.oid))continue;
  let row=newObjects.get(pointer.oid);if(!row){row={oid:pointer.oid,size:pointer.size,paths:[],blobs:new Set()};newObjects.set(pointer.oid,row);}requireTrue(row.size===pointer.size,'conflicting-lfs-pointer-size');row.paths.push(entry.path);row.blobs.add(entry.blob);
 }
 for(const row of newObjects.values())for(const blob of row.blobs)git(['lfs','pointer','--check','--strict','--stdin'],blobs.get(blob));
 requireTrue(sampleNpc?.oid===NPC_SAMPLE_OID&&sampleNpc?.size===NPC_SAMPLE_SIZE&&newObjects.has(NPC_SAMPLE_OID),'expected-new-sampleNpc-pointer-missing');
 return {baseOidCount:baseOids.size,objects:[...newObjects.values()].sort((a,b)=>a.oid.localeCompare(b.oid)).map(({blobs,...row})=>({...row,paths:row.paths.sort()}))};
}
async function hashFile(file){const hash=crypto.createHash('sha256');for await(const bytes of fs.createReadStream(file))hash.update(bytes);return hash.digest('hex');}
async function limited(items,limit,task){
 const result=new Array(items.length);let cursor=0;
 await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(cursor<items.length){const index=cursor++;try{result[index]=await task(items[index]);}catch(error){result[index]={oid:items[index].oid,passed:false,error:error instanceof VerificationError?error.code:'verification-step-failed'};}}}));return result;
}
function credential(repo){
 const raw=git(['credential','fill'],`protocol=https\nhost=github.com\npath=${repo.owner}/${repo.repo}.git\n\n`).toString('utf8'),fields=new Map(raw.split('\n').filter(Boolean).map(line=>{const i=line.indexOf('=');return[line.slice(0,i),line.slice(i+1)];}));
 requireTrue(fields.has('password')&&fields.get('password').length>0,'repository-credential-unavailable');return {username:fields.get('username')??'x-access-token',password:fields.get('password')};
}
async function fetchChecked(url,init,step){
 try{return await fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(45000)});}catch{throw new VerificationError(step+'-request-failed');}
}
async function privateRepository(repo,credentials){
 const response=await fetchChecked(`https://api.github.com/repos/${repo.owner}/${repo.repo}`,{headers:{Authorization:'Bearer '+credentials.password,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'world-v1-F-backup-verifier'}},'github-private-repository');
 requireTrue(response.status===200,'github-repository-status-'+response.status);let data;try{data=await response.json();}catch{throw new VerificationError('github-repository-invalid-json');}
 requireTrue(data.private===true&&data.full_name?.toLowerCase()===repo.fullName.toLowerCase(),'repository-is-not-the-expected-private-repository');return {fullName:repo.fullName,private:true,verifiedReadOnly:true};
}
function remoteRefs(repo,commit,tag){
 const refs=new Map(git(['ls-remote',repo.https,'HEAD','refs/heads/main','refs/tags/'+tag,'refs/tags/'+tag+'^{}']).toString('utf8').trim().split('\n').filter(Boolean).map(line=>{const[oid,name]=line.split(/\s+/);return[name,oid];}));
 requireTrue(refs.get('HEAD')===commit&&refs.get('refs/heads/main')===commit,'remote-main-or-head-does-not-match-requested-commit');const direct=refs.get('refs/tags/'+tag),peeled=refs.get('refs/tags/'+tag+'^{}')??direct;requireTrue(peeled===commit,'remote-tag-does-not-resolve-to-requested-commit');return {HEAD:refs.get('HEAD'),main:refs.get('refs/heads/main'),tag,tagObject:direct,tagCommit:peeled};
}
function actionURL(href){
 let url;try{url=new URL(href);}catch{throw new VerificationError('invalid-lfs-action-url');}
 const host=url.hostname.toLowerCase(),allowed=host==='github.com'||host.endsWith('.githubusercontent.com')||host==='githubusercontent.com'||host.endsWith('.amazonaws.com');requireTrue(url.protocol==='https:'&&!url.username&&!url.password&&allowed,'unexpected-lfs-download-origin');return url;
}
async function downloadActions(repo,credentials,objects){
 const actions=new Map(),authorization='Basic '+Buffer.from(credentials.username+':'+credentials.password).toString('base64');
 for(let offset=0;offset<objects.length;offset+=100){
  const chunk=objects.slice(offset,offset+100),response=await fetchChecked(repo.https+'/info/lfs/objects/batch',{method:'POST',headers:{Authorization:authorization,Accept:'application/vnd.git-lfs+json','Content-Type':'application/vnd.git-lfs+json'},body:JSON.stringify({operation:'download',transfers:['basic'],ref:{name:'refs/heads/main'},objects:chunk.map(({oid,size})=>({oid,size}))})},'lfs-batch');
  requireTrue(response.status===200,'lfs-batch-status-'+response.status);let body;try{body=await response.json();}catch{throw new VerificationError('lfs-batch-invalid-json');}
  requireTrue(Array.isArray(body.objects),'lfs-batch-objects-missing');
  for(const wanted of chunk){const object=body.objects.find(row=>row.oid===wanted.oid);requireTrue(object&&!object.error&&object.size===wanted.size&&typeof object.actions?.download?.href==='string','lfs-object-download-action-unavailable');actionURL(object.actions.download.href);actions.set(wanted.oid,object.actions.download);}
 }
 return actions;
}
async function actionFetch(action,{range=false}={}){
 let url=actionURL(action.href),headers=new Headers(action.header??{});headers.set('Accept-Encoding','identity');if(range)headers.set('Range','bytes=0-0');else headers.delete('Range');
 for(let redirect=0;redirect<=3;redirect++){
  let response;try{response=await fetch(url,{headers,redirect:'manual',signal:AbortSignal.timeout(90000)});}catch{throw new VerificationError('lfs-download-request-failed');}
  if([301,302,303,307,308].includes(response.status)){
   const location=response.headers.get('location');await response.body?.cancel();requireTrue(!!location&&redirect<3,'lfs-download-redirect-limit');const next=actionURL(new URL(location,url).href);if(next.origin!==url.origin){headers.delete('Authorization');headers.delete('Cookie');}url=next;continue;
  }
  return response;
 }
 throw new VerificationError('lfs-download-redirect-limit');
}
async function probeObject(object,action){
 const response=await actionFetch(action,{range:true});if(response.status!==206){await response.body?.cancel();throw new VerificationError('bounded-lfs-range-status-'+response.status);}
 const contentRange=/^bytes 0-0\/([0-9]+)$/.exec(response.headers.get('content-range')??'');if(!contentRange||Number(contentRange[1])!==object.size){await response.body?.cancel();throw new VerificationError('bounded-lfs-range-size-mismatch');}
 const reader=response.body.getReader();let total=0;
 try{while(true){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;requireTrue(total<=1,'bounded-lfs-range-exceeded-one-byte');}}finally{await reader.cancel().catch(()=>{});}
 requireTrue(total===1,'bounded-lfs-range-empty');return {oid:object.oid,size:object.size,passed:true,httpStatus:206,boundedProbeBodyBytes:1,downloadActionAvailable:true,fullObjectDownloaded:false};
}
async function coldRestore(action,gitDir){
 const base=path.join(gitDir,'world-v1-F-cold-restore');fs.mkdirSync(base,{recursive:true});const directory=fs.mkdtempSync(path.join(base,'restore-')),target=path.join(directory,'ambient-spirits-f.glb'),response=await actionFetch(action);requireTrue(response.status===200,'cold-lfs-download-status-'+response.status);
 const handle=await fs.promises.open(target,'wx'),hash=crypto.createHash('sha256'),reader=response.body.getReader();let size=0;
 try{while(true){const{value,done}=await reader.read();if(done)break;size+=value.byteLength;requireTrue(size<=NPC_SAMPLE_SIZE,'cold-lfs-download-too-large');hash.update(value);await handle.writeFile(value);}}finally{await reader.cancel().catch(()=>{});await handle.close();}
 const streamSha=hash.digest('hex'),diskSha=await hashFile(target);requireTrue(size===NPC_SAMPLE_SIZE&&fs.statSync(target).size===NPC_SAMPLE_SIZE&&streamSha===NPC_SAMPLE_OID&&diskSha===NPC_SAMPLE_OID,'cold-lfs-content-verification-failed');
 return {path:path.relative(ROOT,target).replaceAll('\\','/'),oid:NPC_SAMPLE_OID,size,sha256:diskSha,passed:true,newIndependentStorage:true,reusedLocalLfsObject:false,source:'Fresh GitHub LFS download action; no local-object copy or LFS fetch cache was used.'};
}

async function run(){
 const report={checkedAt:new Date().toISOString(),passed:false,scope:'Requested commit versus base tree; read-only private GitHub ref and LFS download verification. No index changes, uploads, commits, pushes, force operations, visibility changes or global configuration.',credentials:'Git credential helper used internally for this repository only; no credentials, action URLs or authorization headers are recorded.',checks:[],newObjects:[],remoteObjectProbes:[]};
 try{
  const args=options(),repo=repository();report.base=args.base;report.commit=args.commit;report.tag=args.tag;report.repository=repo.fullName;
  requireTrue(git(['rev-parse','--verify',args.commit+'^{commit}']).toString().trim()===args.commit,'requested-local-commit-is-invalid');git(['merge-base','--is-ancestor',args.base,args.commit]);
  const resolved=pointers(tree(args.base),tree(args.commit));report.baseUniqueLfsOids=resolved.baseOidCount;report.newUniqueLfsOids=resolved.objects.length;report.newUniqueLfsBytes=resolved.objects.reduce((sum,row)=>sum+row.size,0);report.newLfsPathCount=resolved.objects.reduce((sum,row)=>sum+row.paths.length,0);
  const media=/^LocalMediaDir=(.+)$/m.exec(git(['lfs','env']).toString());requireTrue(!!media,'local-lfs-media-directory-unavailable');
  report.newObjects=await limited(resolved.objects,2,async object=>{const file=path.join(media[1].trim(),object.oid.slice(0,2),object.oid.slice(2,4),object.oid);requireTrue(fs.existsSync(file),'local-lfs-object-missing');const size=fs.statSync(file).size,hash=await hashFile(file);return {...object,localVerifiedSize:size,localVerifiedSha256:hash,passed:size===object.size&&hash===object.oid};});
  requireTrue(report.newObjects.every(row=>row.passed),'local-new-lfs-object-verification-failed');report.checks.push({id:'all-new-local-lfs-content-and-canonical-pointers',passed:true,count:report.newObjects.length});
  const credentials=credential(repo);report.privateRepository=await privateRepository(repo,credentials);report.remoteRefs=remoteRefs(repo,args.commit,args.tag);report.checks.push({id:'private-repository-and-remote-head-main-tag',passed:true});
  const actions=await downloadActions(repo,credentials,resolved.objects);report.remoteObjectProbes=await limited(resolved.objects,4,object=>probeObject(object,actions.get(object.oid)));requireTrue(report.remoteObjectProbes.every(row=>row.passed),'one-or-more-remote-lfs-download-probes-failed');report.checks.push({id:'every-new-remote-lfs-action-serves-a-one-byte-range',passed:true,count:report.remoteObjectProbes.length});
  const gitDir=path.resolve(ROOT,git(['rev-parse','--git-common-dir']).toString().trim());report.coldRestore=await coldRestore(actions.get(NPC_SAMPLE_OID),gitDir);report.checks.push({id:'new-storage-real-sampleNpc-cold-download-sha-and-size',passed:true});report.passed=true;
 }catch(error){report.failure=error instanceof VerificationError?error.code:'backup-verification-step-failed';}
 report.limits=['New OIDs are defined against file pointers in the requested base tree, not estimated remote billing or a declaration that every old historical object was restored.','Remote availability for all new objects is checked with bounded one-byte GET ranges. Only ambient-spirits-f.glb is fully downloaded and SHA-verified from remote storage.','This is backup recovery evidence, not browser, game-performance or external-device verification.'];
 fs.mkdirSync(path.dirname(OUTPUT),{recursive:true});fs.writeFileSync(OUTPUT,JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({passed:report.passed,commit:report.commit??null,newUniqueLfsOids:report.newUniqueLfsOids??null,newUniqueLfsBytes:report.newUniqueLfsBytes??null,remoteObjectsAvailable:report.remoteObjectProbes.filter(row=>row.passed).length,coldRestorePassed:report.coldRestore?.passed??false,failure:report.failure??null,report:path.relative(ROOT,OUTPUT).replaceAll('\\','/')}));if(!report.passed)process.exitCode=1;
}
if(process.argv.includes('--help'))console.log('node tools/verify-world-v1-F-backup.mjs --base '+DEFAULT_BASE+' --commit <40-character-commit> --tag '+DEFAULT_TAG+'\nRun only after the intended private-repository commit and tag have been pushed.');else await run();
