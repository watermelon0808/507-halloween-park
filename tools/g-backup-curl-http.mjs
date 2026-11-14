import fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';

const fail=code=>Object.assign(new Error(code),{code});
const quote=value=>'"'+String(value).replaceAll('\\','\\\\').replaceAll('"','\\"').replaceAll('\r','\\r').replaceAll('\n','\\n').replaceAll('\t','\\t')+'"';
export function parseGBackupCurlHeaders(text){
 let result=null;
 for(const block of text.split(/\r?\n\r?\n/)){
  const lines=block.split(/\r?\n/),m=/^HTTP\/\d+(?:\.\d+)?\s+(\d{3})(.*)$/i.exec(lines[0]);if(!m||Number(m[1])<200||/connection established/i.test(m[2]))continue;
  const headers=new Headers();for(const line of lines.slice(1)){const at=line.indexOf(':');if(at>0)headers.append(line.slice(0,at).trim(),line.slice(at+1).trim());}result={status:Number(m[1]),headers};
 }
 if(!result)throw fail('native-curl-response-headers-missing');return result;
}
export function gBackupCurlConfig(url,{method='GET',headers,body,timeoutMs=45000,maxBodyBytes=8*1024*1024},headerFile){
 const parsed=new URL(url);if(parsed.protocol!=='https:'||parsed.username||parsed.password)throw fail('native-curl-https-required');
 if(!Number.isSafeInteger(maxBodyBytes)||maxBodyBytes<1||String(body??'').startsWith('@')||[url,headerFile,body??''].some(v=>String(v).includes('\0')))throw fail('native-curl-invalid-config-input');
 const h=new Headers(headers);h.set('Accept-Encoding','identity');
 return['silent','show-error','no-location','proto = "=https"','proto-redir = "=https"',`url = ${quote(url)}`,`request = ${quote(method)}`,`max-time = ${Math.ceil(timeoutMs/1000)}`,`connect-timeout = ${Math.min(30,Math.ceil(timeoutMs/1000))}`,`max-filesize = ${maxBodyBytes}`,`dump-header = ${quote(headerFile)}`,...[...h].map(([k,v])=>`header = ${quote(k+': '+v)}`),...(body===undefined?[]:[`data-binary = ${quote(body)}`])].join('\n')+'\n';
}
// G verifier only: no automatic redirects, no disk body/cache, no diagnostics
// containing curl stderr, URLs, signed actions or credentials.
export function createGBackupCurlFetch(gitDirectory,{execute=execFile}={}){
 return async function curlFetch(url,init={}){
  const gitDir=await fs.realpath(gitDirectory),temporary=await fs.mkdtemp(path.join(gitDir,'G-curl-headers-')),headerFile=path.join(temporary,'response.headers'),maxBodyBytes=init.maxBodyBytes??8*1024*1024,timeoutMs=init.timeoutMs??45000;
  try{
   const config=gBackupCurlConfig(url,{...init,maxBodyBytes,timeoutMs},headerFile),exe=path.join(process.env.SystemRoot??'C:\\Windows','System32','curl.exe');
   const result=await new Promise(resolve=>{
    const child=execute(exe,['--disable','--config','-'],{encoding:'buffer',windowsHide:true,timeout:timeoutMs+2000,maxBuffer:maxBodyBytes+64*1024},(error,stdout)=>resolve({error,body:stdout??Buffer.alloc(0)}));
    child.stdin.on('error',()=>{});child.stdin.end(config);
   });
   let parsed;try{parsed=parseGBackupCurlHeaders(await fs.readFile(headerFile,'utf8'));}catch{throw fail('native-curl-response-headers-unavailable');}
   const redirect=[301,302,303,307,308].includes(parsed.status);
   // A redirect body is never needed. curl may abort that body at the strict
   // range cap; the existing verifier still validates Location and each hop.
   if(result.error&&!(Number(result.error.code)===63&&redirect))throw fail('native-curl-exit-'+(Number.isInteger(Number(result.error.code))?Number(result.error.code):'failed'));
   if(init.redirect==='error'&&redirect)throw fail('native-curl-unexpected-redirect');
   if(result.body.length>maxBodyBytes)throw fail('native-curl-body-limit');
   return new Response(redirect||[204,205,304].includes(parsed.status)||init.method==='HEAD'?null:result.body,{status:parsed.status,headers:parsed.headers});
  }finally{let failed=false;await fs.unlink(headerFile).catch(e=>{if(e.code!=='ENOENT')failed=true;});await fs.rmdir(temporary).catch(e=>{if(e.code!=='ENOENT')failed=true;});if(failed)throw fail('native-curl-private-header-cleanup-failed');}
 };
}
