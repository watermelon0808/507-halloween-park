import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {PassThrough} from 'node:stream';
import {execFileSync} from 'node:child_process';
import {createGBackupCurlFetch,parseGBackupCurlHeaders,gBackupCurlConfig} from '../tools/g-backup-curl-http.mjs';

const gitDir=path.resolve(execFileSync('git',['rev-parse','--git-common-dir'],{encoding:'utf8'}).trim());
test('CONNECT/100 blocks never replace the actual final HTTP status and headers',()=>{
 const result=parseGBackupCurlHeaders('HTTP/1.1 200 Connection established\r\nProxy-Agent: fixture\r\n\r\nHTTP/1.1 100 Continue\r\n\r\nHTTP/2 206\r\nContent-Range: bytes 0-0/123\r\nContent-Length: 1\r\nX-Fixture: final\r\n\r\n');assert.equal(result.status,206);assert.equal(result.headers.get('content-range'),'bytes 0-0/123');assert.equal(result.headers.has('proxy-agent'),false);
});
test('native curl receives secrets only through stdin, preserves strict one-byte cap, returns Response and removes private headers',async t=>{
 const base=await fs.mkdtemp(path.join(gitDir,'G-curl-test-'));t.after(()=>fs.rmdir(base));let argv,config;
 const execute=(exe,args,options,done)=>{argv=args;assert.ok(exe.toLowerCase().endsWith('system32'+path.sep+'curl.exe'));assert.equal(options.windowsHide,true);const stdin=new PassThrough();const chunks=[];stdin.on('data',b=>chunks.push(b));stdin.on('end',async()=>{config=Buffer.concat(chunks).toString();const header=JSON.parse(/^dump-header = (.+)$/m.exec(config)[1]);await fs.writeFile(header,'HTTP/1.1 200 Connection established\r\n\r\nHTTP/2 206\r\nContent-Range: bytes 0-0/123\r\nContent-Length: 1\r\n\r\n');done(null,Buffer.from('x'));});return{stdin};};
 const response=await createGBackupCurlFetch(base,{execute})('https://github.com/fixture?signed=secret-fixture',{headers:{Authorization:'Bearer private-fixture',Range:'bytes=0-0'},maxBodyBytes:1,redirect:'manual'});
 assert.deepEqual(argv,['--disable','--config','-']);assert.ok(!argv.join(' ').includes('private-fixture'));assert.ok(config.includes('private-fixture'));assert.match(config,/max-filesize = 1\n/);assert.match(config,/proto = "=https"/);assert.ok(!config.includes('insecure'));assert.equal(response instanceof Response,true);assert.equal(response.status,206);assert.equal(await response.text(),'x');assert.deepEqual(await fs.readdir(base),[]);
});
test('ignored Range/oversized download errors fail closed; bounded redirect headers stay available for original hop validation',async t=>{
 const base=await fs.mkdtemp(path.join(gitDir,'G-curl-test-'));t.after(()=>fs.rmdir(base));
 const executeFor=status=>(exe,args,options,done)=>{const stdin=new PassThrough(),chunks=[];stdin.on('data',b=>chunks.push(b));stdin.on('end',async()=>{const config=Buffer.concat(chunks).toString(),header=JSON.parse(/^dump-header = (.+)$/m.exec(config)[1]);await fs.writeFile(header,`HTTP/2 ${status}\r\nContent-Length: 999999\r\nLocation: https://media.githubusercontent.com/fixture\r\n\r\n`);done(Object.assign(Error('secret stderr must not escape'),{code:63}),Buffer.alloc(0));});return{stdin};};
 await assert.rejects(createGBackupCurlFetch(base,{execute:executeFor(200)})('https://github.com/fixture',{maxBodyBytes:1,redirect:'manual'}),e=>e.code==='native-curl-exit-63'&&!e.message.includes('secret'));
 const redirected=await createGBackupCurlFetch(base,{execute:executeFor(302)})('https://github.com/fixture',{maxBodyBytes:1,redirect:'manual'});assert.equal(redirected.status,302);assert.equal(await redirected.text(),'');assert.deepEqual(await fs.readdir(base),[]);
 assert.throws(()=>gBackupCurlConfig('http://github.com/fixture',{},'headers'),e=>e.code==='native-curl-https-required');
});
