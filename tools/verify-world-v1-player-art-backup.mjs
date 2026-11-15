import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createGBackupCurlFetch} from './g-backup-curl-http.mjs';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const OUTPUT=path.join(ROOT,'docs/project-history/K3人物资产独立恢复核验.json');
const DEFAULT_BASE="73521636f72b5b478bb040a7ae3a0d56e436943b";
const DEFAULT_TAG="checkpoint-k3-player-art-20261116";
const EXPECTED_REMOTE_MAIN="75b992b9e3e1ac04dbb6ecce4da65976659ebb35";
const SAMPLE_PATH="assets/production/player-harry-nimbus-k/harry-01/attempt07/editable.blend";
const SAMPLE_OID="6d9f251d8d80f175588655e5be42fa01310a27f7926bef18fd1f12065bb2fb69";
const SAMPLE_SIZE=25635736;
const GIT_ENV={...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'Never',GCM_GUI_PROMPT:'0',GIT_TRACE:'0',GIT_TRACE_CURL:'0',GIT_CURL_VERBOSE:'0',GCM_TRACE:'0'};
delete GIT_ENV.GIT_CURL_VERBOSE;
let curlFetch;
function httpTransport(){return curlFetch??=(createGBackupCurlFetch(path.resolve(ROOT,git(['rev-parse','--git-common-dir']).toString().trim())));}
const progress=(stage,completed,total)=>console.log(JSON.stringify({stage,completed,total}));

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
 const baseOids=new Set(baseEntries.flatMap(e=>parsed.has(e.blob)?[parsed.get(e.blob).oid]:[])),newObjects=new Map();let sample=null;
 for(const entry of commitEntries){
  const pointer=parsed.get(entry.blob);if(!pointer)continue;
  if(entry.path===SAMPLE_PATH)sample=pointer;
  if(baseOids.has(pointer.oid))continue;
  let row=newObjects.get(pointer.oid);if(!row){row={oid:pointer.oid,size:pointer.size,paths:[],blobs:new Set()};newObjects.set(pointer.oid,row);}requireTrue(row.size===pointer.size,'conflicting-lfs-pointer-size');row.paths.push(entry.path);row.blobs.add(entry.blob);
 }
 for(const row of newObjects.values())for(const blob of row.blobs)git(['lfs','pointer','--check','--strict','--stdin'],blobs.get(blob));
 requireTrue(sample?.oid===SAMPLE_OID&&sample?.size===SAMPLE_SIZE&&newObjects.has(SAMPLE_OID),'expected-new-sample-pointer-missing');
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
 try{return await httpTransport()(url,{...init,redirect:'error',timeoutMs:45000});}catch(error){throw new VerificationError(step+'-'+(error.code??'request-failed'));}
}
async function privateRepository(repo,credentials){
 const response=await fetchChecked(`https://api.github.com/repos/${repo.owner}/${repo.repo}`,{headers:{Authorization:'Bearer '+credentials.password,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'world-v1-player-art-backup-verifier'}},'github-private-repository');
 requireTrue(response.status===200,'github-repository-status-'+response.status);let data;try{data=await response.json();}catch{throw new VerificationError('github-repository-invalid-json');}
 requireTrue(data.private===true&&data.full_name?.toLowerCase()===repo.fullName.toLowerCase(),'repository-is-not-the-expected-private-repository');return {fullName:repo.fullName,private:true,verifiedReadOnly:true};
}
function remoteRefs(repo,commit,tag){
 const refs=new Map(git(['ls-remote',repo.https,'HEAD','refs/heads/main','refs/tags/'+tag,'refs/tags/'+tag+'^{}']).toString('utf8').trim().split('\n').filter(Boolean).map(line=>{const[oid,name]=line.split(/\s+/);return[name,oid];}));
 git(['merge-base','--is-ancestor',commit,EXPECTED_REMOTE_MAIN]);requireTrue(refs.get('HEAD')===EXPECTED_REMOTE_MAIN&&refs.get('refs/heads/main')===EXPECTED_REMOTE_MAIN,'remote-main-or-head-does-not-match-expected-proof-commit');const direct=refs.get('refs/tags/'+tag),peeled=refs.get('refs/tags/'+tag+'^{}')??direct;requireTrue(peeled===commit,'remote-tag-does-not-resolve-to-requested-commit');return {HEAD:refs.get('HEAD'),main:refs.get('refs/heads/main'),tag,tagObject:direct,tagCommit:peeled};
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
  progress('remote-download-actions',Math.min(offset+100,objects.length),objects.length);
 }
 return actions;
}
async function actionFetch(action,{range=false}={}){
 let url=actionURL(action.href),headers=new Headers(action.header??{});headers.set('Accept-Encoding','identity');if(range)headers.set('Range','bytes=0-0');else headers.delete('Range');
 for(let redirect=0;redirect<=3;redirect++){
  let response;try{response=await httpTransport()(url,{headers,redirect:'manual',timeoutMs:range?90000:240000,maxBodyBytes:range?1:64*1024*1024});}catch(error){throw new VerificationError('lfs-download-'+(error.code??'request-failed'));}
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
 const base=path.join(gitDir,'world-v1-player-art-cold-restore');fs.mkdirSync(base,{recursive:true});const directory=fs.mkdtempSync(path.join(base,'restore-')),target=path.join(directory,path.basename(SAMPLE_PATH)),response=await actionFetch(action);requireTrue(response.status===200,'cold-lfs-download-status-'+response.status);
 const handle=await fs.promises.open(target,'wx'),hash=crypto.createHash('sha256'),reader=response.body.getReader();let size=0;
 try{while(true){const{value,done}=await reader.read();if(done)break;size+=value.byteLength;requireTrue(size<=SAMPLE_SIZE,'cold-lfs-download-too-large');hash.update(value);await handle.writeFile(value);}}finally{await reader.cancel().catch(()=>{});await handle.close();}
 const streamSha=hash.digest('hex'),diskSha=await hashFile(target);requireTrue(size===SAMPLE_SIZE&&fs.statSync(target).size===SAMPLE_SIZE&&streamSha===SAMPLE_OID&&diskSha===SAMPLE_OID,'cold-lfs-content-verification-failed');
 return {path:path.relative(ROOT,target).replaceAll('\\','/'),oid:SAMPLE_OID,size,sha256:diskSha,passed:true,newIndependentStorage:true,reusedLocalLfsObject:false,source:'Fresh GitHub LFS download action; no local-object copy or LFS fetch cache was used.'};
}

async function run(){
 const report={checkedAt:new Date().toISOString(),passed:false,scope:'Requested commit versus base tree; read-only private GitHub ref and LFS download verification. No index changes, uploads, commits, pushes, force operations, visibility changes or global configuration.',httpTransport:'Windows native curl with TLS verification, secrets through stdin, manual redirects and a one-byte body limit for range probes.',verifierSha256:await hashFile(fileURLToPath(import.meta.url)),transportHelperSha256:await hashFile(path.join(ROOT,'tools/g-backup-curl-http.mjs')),credentials:'Git credential helper used internally for this repository only; no credentials, action URLs or authorization headers are recorded.',checks:[],newObjects:[],remoteObjectProbes:[]};
 try{
  const args=options(),repo=repository();report.base=args.base;report.commit=args.commit;report.tag=args.tag;report.repository=repo.fullName;
  requireTrue(git(['rev-parse','--verify',args.commit+'^{commit}']).toString().trim()===args.commit,'requested-local-commit-is-invalid');git(['merge-base','--is-ancestor',args.base,args.commit]);
  const resolved=pointers(tree(args.base),tree(args.commit));report.baseUniqueLfsOids=resolved.baseOidCount;report.newUniqueLfsOids=resolved.objects.length;report.newUniqueLfsBytes=resolved.objects.reduce((sum,row)=>sum+row.size,0);report.newLfsPathCount=resolved.objects.reduce((sum,row)=>sum+row.paths.length,0);
  const media=/^LocalMediaDir=(.+)$/m.exec(git(['lfs','env']).toString());requireTrue(!!media,'local-lfs-media-directory-unavailable');
  let localChecked=0;progress('local-lfs-content',0,resolved.objects.length);report.newObjects=await limited(resolved.objects,2,async object=>{const file=path.join(media[1].trim(),object.oid.slice(0,2),object.oid.slice(2,4),object.oid);requireTrue(fs.existsSync(file),'local-lfs-object-missing');const size=fs.statSync(file).size,hash=await hashFile(file);localChecked++;if(localChecked%25===0||localChecked===resolved.objects.length)progress('local-lfs-content',localChecked,resolved.objects.length);return {...object,localVerifiedSize:size,localVerifiedSha256:hash,passed:size===object.size&&hash===object.oid};});
  requireTrue(report.newObjects.every(row=>row.passed),'local-new-lfs-object-verification-failed');report.checks.push({id:'all-new-local-lfs-content-and-canonical-pointers',passed:true,count:report.newObjects.length});
  progress('remote-ref-check',0,1);const credentials=credential(repo);report.privateRepository=await privateRepository(repo,credentials);report.remoteRefs=remoteRefs(repo,args.commit,args.tag);report.checks.push({id:'private-repository-and-remote-head-main-tag',passed:true});progress('remote-ref-check',1,1);
  progress('remote-download-actions',0,resolved.objects.length);const actions=await downloadActions(repo,credentials,resolved.objects);let probed=0;progress('remote-bounded-ranges',0,resolved.objects.length);report.remoteObjectProbes=await limited(resolved.objects,4,async object=>{const result=await probeObject(object,actions.get(object.oid));probed++;if(probed%25===0||probed===resolved.objects.length)progress('remote-bounded-ranges',probed,resolved.objects.length);return result;});requireTrue(report.remoteObjectProbes.every(row=>row.passed),'one-or-more-remote-lfs-download-probes-failed');report.checks.push({id:'every-new-remote-lfs-action-serves-a-one-byte-range',passed:true,count:report.remoteObjectProbes.length});
  progress('independent-cold-sample',0,1);const gitDir=path.resolve(ROOT,git(['rev-parse','--git-common-dir']).toString().trim());report.coldRestore=await coldRestore(actions.get(SAMPLE_OID),gitDir);report.checks.push({id:'new-storage-real-sample-cold-download-sha-and-size',passed:true});progress('independent-cold-sample',1,1);report.passed=true;
 }catch(error){report.failure=error instanceof VerificationError?error.code:'backup-verification-step-failed';}
 report.limits=['New OIDs are defined against file pointers in the requested base tree, not estimated remote billing or a declaration that every old historical object was restored.',`Remote availability for all new objects is checked with bounded one-byte GET ranges. Only ${SAMPLE_PATH} is fully downloaded and SHA-verified from remote storage.`,'This is backup recovery evidence, not browser, game-performance or external-device verification.'];
 fs.mkdirSync(path.dirname(OUTPUT),{recursive:true});fs.writeFileSync(OUTPUT,JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({passed:report.passed,commit:report.commit??null,newUniqueLfsOids:report.newUniqueLfsOids??null,newUniqueLfsBytes:report.newUniqueLfsBytes??null,remoteObjectsAvailable:report.remoteObjectProbes.filter(row=>row.passed).length,coldRestorePassed:report.coldRestore?.passed??false,failure:report.failure??null,report:path.relative(ROOT,OUTPUT).replaceAll('\\','/')}));if(!report.passed)process.exitCode=1;
}
async function checkTransport(){const report={checkedAt:new Date().toISOString(),passed:false,scope:'Minimal actual remote transport check: private repository GET, single-object download batch POST and one-byte remote range. Not a complete backup or cold restoration.'};try{const repo=repository(),credentials=credential(repo);await privateRepository(repo,credentials);const object={oid:SAMPLE_OID,size:SAMPLE_SIZE},actions=await downloadActions(repo,credentials,[object]);report.probe=await probeObject(object,actions.get(object.oid));report.passed=true;}catch(error){report.failure=error instanceof VerificationError?error.code:'transport-check-failed';}fs.writeFileSync(path.join(ROOT,'output/player-art-native-curl-transport-check.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({stage:'transport-check',passed:report.passed,failure:report.failure??null}));if(!report.passed)process.exitCode=1;}
if(process.argv.includes('--help'))console.log('node tools/verify-world-v1-player-art-backup.mjs --base '+DEFAULT_BASE+' --commit <40-character-commit> --tag '+DEFAULT_TAG+'\nRun only after the intended private-repository commit and tag have been pushed. Minimal transport check: --transport-check');else if(process.argv.includes('--transport-check'))await checkTransport();else await run();
