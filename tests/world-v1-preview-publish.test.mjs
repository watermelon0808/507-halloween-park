import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {publishWorldV1Preview} from '../tools/publish-world-v1-preview.mjs';

const workspace=fileURLToPath(new URL('../',import.meta.url));
test('manual publication copies an isolated build, preserves gzip times and switches only a complete pointer',async()=>{
 // Tiny independent fixture inside the workspace; never publishes the actual game or starts a server.
 const root=path.join(workspace,'.runtime','publisher-tests',randomUUID()),write=async(file,text)=>{await fs.mkdir(path.dirname(path.join(root,file)),{recursive:true});await fs.writeFile(path.join(root,file),text);};
 for(const file of['world-v1-server.mjs','server.mjs','package.json','package-lock.json','src/world-v1/client.js','public/world-v1.html','public/world-v1-seasonal-review.html','assets/world-v1/world.json',...['common','sky','forest','underground','ocean','academy','ancient','anime'].map(id=>`assets/production/world-v1/regions/${id}/layout.json`),...['three','ws','qrcode'].map(id=>`node_modules/${id}/package.json`)])await write(file,'{}');
 for(const name of['skeleton-soldier.glb','broom-v1.glb','fishing-action-props.glb']){await write('assets/park/'+name,'original model');await write('assets/park/'+name+'.gz','sidecar');await fs.utimes(path.join(root,'assets/park/'+name),1000,1000);await fs.utimes(path.join(root,'assets/park/'+name+'.gz'),900,900);}
 await write('public/unrelated.html','not published');await write('assets/park/old-game.glb','not published');await write('assets/production/world-v1/regions/common/editable.blend','not published');
 const first=await publishWorldV1Preview({root,build:'fixture-A'}),target=path.join(root,first.relativeRoot);let pointer=JSON.parse(await fs.readFile(path.join(root,'.runtime/world-v1-current.json'),'utf8'));
 assert.equal(first.completed,true);assert.equal(first.allSourceAndTargetHashesMatch,true);assert.equal(pointer.build,'fixture-A');
 assert.equal(createHash('sha256').update(await fs.readFile(path.join(target,'publication.json'))).digest('hex'),pointer.reportSha256);
 for(const row of first.files){const bytes=await fs.readFile(path.join(target,row.file));assert.equal(bytes.length,row.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),row.sha256);}
 for(const excluded of['public/unrelated.html','assets/park/old-game.glb','assets/production/world-v1/regions/common/editable.blend'])await assert.rejects(fs.access(path.join(target,excluded)));
 assert.equal(await fs.realpath(path.join(target,'node_modules')),await fs.realpath(path.join(root,'node_modules')));
 assert.ok((await fs.stat(path.join(target,'assets/park/broom-v1.glb.gz'))).mtimeMs<(await fs.stat(path.join(target,'assets/park/broom-v1.glb'))).mtimeMs,'A stale sidecar must remain stale');
 await write('src/world-v1/client.js','work in progress');assert.equal(await fs.readFile(path.join(target,'src/world-v1/client.js'),'utf8'),'{}');
 await assert.rejects(publishWorldV1Preview({root,build:'fixture-A'}),/EEXIST/);
 await assert.rejects(publishWorldV1Preview({root,build:'../outside'}),/unused build/);
 const second=await publishWorldV1Preview({root,build:'fixture-B'}),secondTarget=path.join(root,second.relativeRoot);pointer=JSON.parse(await fs.readFile(path.join(root,'.runtime/world-v1-current.json'),'utf8'));assert.equal(pointer.build,'fixture-B');
 assert.equal(await fs.readFile(path.join(target,'src/world-v1/client.js'),'utf8'),'{}','Previous build must remain unchanged after the atomic switch');
 await fs.unlink(path.join(root,'assets/production/world-v1/regions/ocean/layout.json'));
 await assert.rejects(publishWorldV1Preview({root,build:'fixture-broken'}),/ENOENT/);
 assert.deepEqual(JSON.parse(await fs.readFile(path.join(root,'.runtime/world-v1-current.json'),'utf8')),pointer,'A failed publish must leave the current pointer unchanged');
 await fs.copyFile(path.join(workspace,'Start-World-1.0.ps1'),path.join(root,'Start-World-1.0.ps1'));
 if(process.platform==='win32'){
  const output=execFileSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(root,'Start-World-1.0.ps1'),'-Check'],{encoding:'utf8'});
  assert.ok(output.includes(path.join(secondTarget,'world-v1-server.mjs')),'Launcher must prefer the complete snapshot');
  await write('.runtime/world-v1-current.json',JSON.stringify({...pointer,relativeRoot:'../outside'}));
  assert.throws(()=>execFileSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(root,'Start-World-1.0.ps1'),'-Check'],{encoding:'utf8',stdio:'pipe'}),'Bad pointers must fail rather than fall back to another server');
 }
 // Keep the small test snapshot as evidence; no recursive deletion or movement.
});
