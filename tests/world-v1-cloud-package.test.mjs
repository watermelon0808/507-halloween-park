import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {gzipSync,brotliCompressSync,gunzipSync,brotliDecompressSync} from 'node:zlib';
import QRCode from 'qrcode';
import {cloudPayloadPath,cloudOrigin,packageFrozenWorld} from '../tools/package-world-v1-cloud.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
async function fixture(t,{extra={}}={}){
 const workspace=await fs.mkdtemp(path.join(os.tmpdir(),'twilight-cloud-test-')),build='TEST_CLOUD',source=path.join(workspace,'.runtime/world-v1-published',build);await fs.mkdir(source,{recursive:true});
 t.after(async()=>{const resolved=await fs.realpath(workspace),parent=await fs.realpath(os.tmpdir());assert.equal(path.dirname(resolved).toLowerCase(),parent.toLowerCase());assert.ok(path.basename(resolved).startsWith('twilight-cloud-test-'));await fs.rm(resolved,{recursive:true,force:true});});
 const access=Buffer.from(JSON.stringify({publicOrigin:'https://obsolete-example.trycloudflare.com',qrRoom:'OLD',qrUrl:'/assets/world-v1/preview/join.png'})),files={
  'package.json':Buffer.from('{"type":"module","scripts":{"start":"node server.mjs"}}\n'),
  'package-lock.json':Buffer.from('{"lockfileVersion":3,"packages":{}}\n'),
  'world-v1-server.mjs':Buffer.from('// frozen world-v1 test entry\n'),
  'public/world-v1.html':Buffer.from('<!doctype html><title>TEST_CLOUD</title>\n'),
  'assets/world-v1/world.json':Buffer.from('{"build":"TEST_CLOUD"}\n'),
  'assets/world-v1/preview/access.json':access,
  'assets/world-v1/preview/access.json.gz':gzipSync(access),
  'assets/world-v1/preview/access.json.br':brotliCompressSync(access),
  'assets/world-v1/preview/join.png':await QRCode.toBuffer('https://obsolete-example.trycloudflare.com/public/world-v1.html'),
  ...extra,
 };
 const rows=[];for(const[file,bytes]of Object.entries(files)){const target=path.join(source,file);await fs.mkdir(path.dirname(target),{recursive:true});await fs.writeFile(target,bytes);rows.push({file,bytes:bytes.length,sha256:sha(bytes)});}
 const publication=Buffer.from(JSON.stringify({completed:true,build,entry:'world-v1-server.mjs',files:rows,bytes:rows.reduce((n,r)=>n+r.bytes,0)})+'\n');await fs.writeFile(path.join(source,'publication.json'),publication);
 return{workspace,build,source,files,publication,options:{workspace,build,publicationSha256:sha(publication)}};
}

test('cloud package paths reject traversal, private runtime, credentials and Blender sources',()=>{
 for(const file of['../secret.key','/tmp/key.pem','C:/secrets.txt','src/../secret.js','src\\private.js','src/.env','src/.git/config.js','src/node_modules/x.js','assets/a.blend','assets/source.py','public/%2e%2e/key.js','public/a.js.','public/a.js '])assert.throws(()=>cloudPayloadPath(file),file);
 for(const file of['world-v1-server.mjs','package-lock.json','src/world-v1/client.js.br','assets/production/world-v1/regions/common/layout.json','assets/world-v1/street-common.glb.gz'])assert.equal(cloudPayloadPath(file),file);
});

test('cloud invitation requires a new HTTPS DNS origin, never an old tunnel or private/insecure target',()=>{
 assert.equal(cloudOrigin('https://park.example.com'),'https://park.example.com');assert.equal(cloudOrigin(undefined),null);
 for(const value of['http://park.example.com','https://127.0.0.1','https://park.local','https://a.trycloudflare.com','https://user:pass@park.example.com','https://park.example.com:8443','https://park.example.com/game','https://park.example.com/?room=x','https://park..example.com'])assert.throws(()=>cloudOrigin(value));
});

test('default planning never creates a staging copy or hashes model payloads and reports the missing domain',async t=>{
 const f=await fixture(t),plan=await packageFrozenWorld(f.options);assert.equal(plan.applied,false);assert.equal(plan.sourcePayloadsHashed,0);assert.deepEqual(plan.pending,['new HTTPS origin']);assert.equal(plan.runtimeEntrypoint,'world-v1-server.mjs');await assert.rejects(fs.stat(path.join(f.workspace,plan.destination)),{code:'ENOENT'});
 await assert.rejects(packageFrozenWorld({...f.options,apply:true}),/HTTPS origin is required/);
});

test('small frozen fixture copies only verified payloads and regenerates invitation, QR and compression sidecars',async t=>{
 const f=await fixture(t),origin='https://park.example.com',report=await packageFrozenWorld({...f.options,origin,apply:true}),directory=path.join(f.workspace,report.destination);
 assert.equal(report.completed,true);assert.equal(report.remoteDeploymentPerformed,false);assert.equal(report.domainDnsOrCertificateVerified,false);assert.equal(report.standardWsCompressionEnabled,false);assert.equal(report.sourcePayloadsHashed,Object.keys(f.files).length);
 for(const row of report.payloads){const bytes=await fs.readFile(path.join(directory,row.file));assert.equal(bytes.length,row.bytes);assert.equal(sha(bytes),row.sha256);}
 const access=await fs.readFile(path.join(directory,'assets/world-v1/preview/access.json'));assert.deepEqual(JSON.parse(access),{publicOrigin:origin,qrRoom:'CLASS507',qrUrl:'/assets/world-v1/preview/join.png'});assert.deepEqual(gunzipSync(await fs.readFile(path.join(directory,'assets/world-v1/preview/access.json.gz'))),access);assert.deepEqual(brotliDecompressSync(await fs.readFile(path.join(directory,'assets/world-v1/preview/access.json.br'))),access);
 const expectedQr=await QRCode.toBuffer(report.gameUrl,{type:'png',width:512,margin:3,errorCorrectionLevel:'M'});assert.deepEqual(await fs.readFile(path.join(directory,'assets/world-v1/preview/join.png')),expectedQr);
 assert.deepEqual(await fs.readFile(path.join(directory,'package-lock.json')),f.files['package-lock.json']);assert.deepEqual(await fs.readFile(path.join(directory,'source-publication.json')),f.publication);assert.deepEqual(await fs.readFile(path.join(f.source,'assets/world-v1/preview/access.json')),f.files['assets/world-v1/preview/access.json']);
 await assert.rejects(fs.stat(path.join(directory,'node_modules')),{code:'ENOENT'});await assert.rejects(fs.stat(path.join(directory,'.cloud-package-incomplete')),{code:'ENOENT'});assert.equal((await fs.readdir(path.dirname(directory))).some(n=>/\.(tgz|zip|tar\.gz)$/.test(n)),false);
 await assert.rejects(packageFrozenWorld({...f.options,origin,apply:true}),/already exists/);
});

test('wrong manifest pin, case-colliding paths, source tampering and unsafe destinations fail closed',async t=>{
 const f=await fixture(t);await assert.rejects(packageFrozenWorld({...f.options,publicationSha256:'0'.repeat(64)}),/publication SHA256 mismatch/);
 const collision=await fixture(t,{extra:{'src/case.js':Buffer.from('// lower\n'),'src/CASE.js':Buffer.from('// upper\n')}});await assert.rejects(packageFrozenWorld(collision.options),/Duplicate or invalid/);
 await assert.rejects(packageFrozenWorld({...f.options,output:'../outside'}),/Output must/);await assert.rejects(packageFrozenWorld({...f.options,output:'.runtime/world-v1-published/rewrite'}),/Output must/);
 await fs.writeFile(path.join(f.source,'world-v1-server.mjs'),'changed');await assert.rejects(packageFrozenWorld({...f.options,origin:'https://park.example.com',apply:true}),/Frozen payload changed/);
 const partial=path.join(f.workspace,'.runtime/world-v1-cloud',f.build);await fs.stat(path.join(partial,'.cloud-package-incomplete'));await assert.rejects(fs.stat(path.join(partial,'cloud-deployment.json')),{code:'ENOENT'});
});

test('an unexpected old tunnel in runtime text is rejected instead of rewritten silently',async t=>{
 const f=await fixture(t,{extra:{'src/old-share.js':Buffer.from('export const old="https://another-obsolete.trycloudflare.com";')}});await assert.rejects(packageFrozenWorld({...f.options,origin:'https://park.example.com',apply:true}),/Old tunnel URL remains/);
});

test('source directory links cannot introduce files from outside the selected frozen publication',async t=>{
 const f=await fixture(t,{extra:{'src/linked/file.js':Buffer.from('// fixture\n')}}),original=path.join(f.source,'src/linked'),moved=path.join(f.source,'src/link-target');await fs.rename(original,moved);await fs.symlink(moved,original,'junction');
 await assert.rejects(packageFrozenWorld({...f.options,origin:'https://park.example.com',apply:true}),/Linked package input/);
});

test('inspection and deployment templates keep the game loopback-only and never select the old npm start entry',async()=>{
 const root=new URL('../deploy/aliyun/',import.meta.url),inspect=await fs.readFile(new URL('inspect-host.sh',root),'utf8'),service=await fs.readFile(new URL('twilight-park.service.in',root),'utf8'),proxy=await fs.readFile(new URL('nginx-https.conf.in',root),'utf8');
 assert.match(inspect,/ss -H -lnt/);assert.doesNotMatch(inspect,/\b(?:printenv|curl|wget|ssh|sudo|apt|yum|dnf)\b/);assert.doesNotMatch(inspect,/systemctl\s+(?:start|stop|restart|enable)|\/proc\/.*(?:cmdline|environ)|\bps\s/);
 assert.match(service,/Environment=WORLD_V1_HOST=127\.0\.0\.1/);assert.match(service,/Environment=WORLD_V1_PORT=18796/);assert.match(service,/ExecStart=@@NODE_EXECUTABLE@@ .*\/world-v1-server\.mjs/);assert.doesNotMatch(service,/ExecStart=.*npm|ExecStart=.*\/server\.mjs/);assert.match(proxy,/proxy_pass http:\/\/127\.0\.0\.1:18796/);assert.match(proxy,/proxy_set_header Upgrade \$http_upgrade/);
});
