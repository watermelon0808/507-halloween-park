import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {createHash,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {gunzipSync,brotliDecompressSync,gzipSync,brotliCompressSync} from 'node:zlib';

const ROOT='/srv/twilight-park/current',PORT=18796,BUILD='20261115K2';
const PIN='5a38258c4dce2ce15a43fb3a6169387e1f43fd3a61258acd0ae6e4016449cdac';
const sha=b=>createHash('sha256').update(b).digest('hex');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function decoded(body,encoding){
  if(!encoding)return body;
  if(encoding==='gzip')return gunzipSync(body,{maxOutputLength:64*1024*1024});
  if(encoding==='br')return brotliDecompressSync(body,{maxOutputLength:64*1024*1024});
  throw Error('Unexpected content encoding');
}
function request(relative,{encoding='identity',method='GET',range,cap=64*1024*1024}={}){
  assert.ok(relative.startsWith('/')&&!relative.includes('\r')&&!relative.includes('\n'));
  return new Promise((resolve,reject)=>{
    const req=http.request({hostname:'127.0.0.1',port:PORT,path:relative,method,headers:{'Accept-Encoding':encoding,...(range?{Range:range}:{})}},res=>{
      const chunks=[];let bytes=0;
      res.on('data',b=>{bytes+=b.length;if(bytes>cap){res.destroy(Error('Response exceeds verification cap'));return;}chunks.push(b);});
      res.on('error',reject);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}));
    });
    req.setTimeout(20000,()=>req.destroy(Error('Internal HTTP timeout')));req.on('error',reject);req.end();
  });
}
function infrastructure(){
  const raw=execFileSync('/usr/bin/systemctl',['show','caddy.service','--no-pager','-p','MainPID','-p','ActiveState'],{encoding:'utf8',timeout:5000});
  const values=Object.fromEntries(raw.trim().split('\n').map(l=>l.split('=')));
  assert.equal(values.ActiveState,'active');assert.equal(Number(values.MainPID),1211,'Existing Caddy PID changed');
  const locals=execFileSync('ss',['-H','-lnt'],{encoding:'utf8',timeout:5000}).trim().split('\n').filter(Boolean).map(l=>l.trim().split(/\s+/)[3]);
  assert.ok(locals.some(v=>v.endsWith(':80')),'Caddy port 80 missing');
  assert.ok(locals.includes('127.0.0.1:3080'),'AI loopback listener missing');
  const game=locals.filter(v=>v.endsWith(':'+PORT));assert.deepEqual(game,['127.0.0.1:'+PORT],'Game must remain loopback-only');
  return{caddyPid:1211,caddyActive:true,port80Listening:true,ai3080LoopbackListening:true,game18796LoopbackOnly:true,aiHttpContentRead:false};
}

async function verify(){
  assert.equal(process.platform,'linux','Remote Linux verification only; --self-check performs no network/service access');
  const checks=[],sockets=[],startedAt=new Date().toISOString();let failure=null,wsReport=null;
  const check=(name,data={})=>checks.push({name,passed:true,...data});
  try{
    infrastructure();check('existing-caddy-and-ai-listeners-before');
    const manifest=JSON.parse(await fs.readFile(path.join(ROOT,'cloud-deployment.json'),'utf8'));
    assert.equal(manifest.build,BUILD);assert.equal(manifest.sourcePublicationSha256,PIN);assert.equal(manifest.publicOrigin,'https://denghaonan.cn');
    const publicationBytes=await fs.readFile(path.join(ROOT,'source-publication.json'));assert.equal(sha(publicationBytes),PIN);
    const publication=JSON.parse(publicationBytes);
    for(const row of publication.sourcePatches)assert.equal(sha(await fs.readFile(path.join(ROOT,row.file))),row.sha256,'Frozen source hash mismatch');
    check('pinned-K2-publication-and-source-patches',{sourcePatches:publication.sourcePatches.length});

    const html=await request('/public/world-v1.html',{cap:1024*1024});assert.equal(html.status,200);assert.ok(html.body.includes(Buffer.from(BUILD)));check('K2-HTML');
    let plain=await request('/api/world');assert.equal(plain.status,200);assert.equal(plain.headers['content-encoding'],undefined);
    assert.equal(Number(plain.headers['content-length']),plain.body.length);
    const apiHash=sha(plain.body),apiBytes=plain.body.length;
    let api=JSON.parse(plain.body);plain=null;
    assert.equal(api.world.build,BUILD);assert.equal(api.world.jumpFixesK2?.baseBuild,'20261115K1');assert.equal(api.world.jumpFixesK2?.formalRelease,false);assert.equal(api.limits.roomCapacity,20);
    const asset=api.assets.find(a=>a.url.startsWith('/assets/world-v1/')&&a.url.endsWith('.glb')&&a.bytes>4096);assert.ok(asset);const assetCount=api.assets.length;api=null;
    check('K2-API-build-metadata',{assetCount,roomCapacity:20,identityBytes:apiBytes});
    for(const encoding of['gzip','br']){
      const r=await request('/api/world',{encoding});assert.equal(r.status,200);assert.equal(r.headers['content-encoding'],encoding);assert.match(r.headers.vary,/Accept-Encoding/);
      assert.equal(Number(r.headers['content-length']),r.body.length);assert.equal(sha(decoded(r.body,encoding)),apiHash);
      check('API-'+encoding+'-headers-and-decoded-content',{wireBytes:r.body.length,decodedBytes:apiBytes});
    }
    const clientFile='src/world-v1/client.js',clientHash=manifest.payloads.find(row=>row.file===clientFile)?.sha256;assert.ok(clientHash);
    for(const encoding of['gzip','br']){
      const r=await request('/'+clientFile,{encoding,cap:4*1024*1024});assert.equal(r.status,200);assert.equal(r.headers['content-encoding'],encoding);
      assert.equal(Number(r.headers['content-length']),r.body.length);assert.equal(sha(decoded(r.body,encoding)),clientHash);check('client-'+encoding+'-sidecar-content',{wireBytes:r.body.length});
    }
    const access=await request('/assets/world-v1/preview/access.json',{cap:65536});assert.equal(access.status,200);
    assert.deepEqual(JSON.parse(access.body),{publicOrigin:'https://denghaonan.cn',qrRoom:'CLASS507',qrUrl:'/assets/world-v1/preview/join.png'});assert.equal(access.headers['cache-control'],'no-cache');
    check('new-domain-invitation',{origin:'https://denghaonan.cn',backendCacheControl:access.headers['cache-control'],domainDnsTlsFilingVerified:false});
    const vendor=await request('/vendor/three/build/three.module.js',{cap:4*1024*1024});assert.equal(vendor.status,200);assert.ok(vendor.body.length>1000);check('three-module-vendor-route',{bytes:vendor.body.length});
    const range=await request(asset.url,{range:'bytes=0-4095',cap:8192});assert.equal(range.status,206);assert.equal(range.headers['content-encoding'],undefined);assert.equal(range.headers['content-range'],'bytes 0-4095/'+asset.bytes);assert.equal(range.body.length,4096);
    const file=await fs.open(path.join(ROOT,asset.url.slice(1)),'r'),expected=Buffer.alloc(4096);try{assert.equal((await file.read(expected,0,4096,0)).bytesRead,4096);}finally{await file.close();}
    assert.deepEqual(range.body,expected);assert.equal(expected.toString('ascii',0,4),'glTF');check('actual-GLB-range-206',{assetId:asset.id,bytes:4096});
    for(const relative of['/world-v1-server.mjs','/server.mjs','/.env','/AGENTS.md','/cloud-deployment.json','/source-publication.json']){
      const r=await request(relative,{method:'HEAD',cap:0});assert.equal(r.status,404);check('private-path-404',{path:relative});
    }

    const {WebSocket}=createRequire(path.join(ROOT,'package.json'))('ws');
    const room='K2_INTERNAL_'+Date.now().toString(36)+'_'+randomUUID().slice(0,8);
    async function connect(name){
      const ws=new WebSocket('ws://127.0.0.1:'+PORT+'/ws',{perMessageDeflate:true,maxPayload:4*1024*1024,handshakeTimeout:10000});sockets.push(ws);
      const state={welcome:null,latest:null,error:null};
      ws.on('error',e=>{state.error=e.code??e.name;});
      ws.on('message',(b,binary)=>{try{assert.equal(binary,false);const m=JSON.parse(b);if(m.type==='welcome')state.welcome=m;if(m.type==='state')state.latest=m;}catch{state.error='invalid-K2-frame';}});
      const wait=async predicate=>{const end=Date.now()+15000;while(Date.now()<end){if(state.error)throw Error('Internal WS failure: '+state.error);if(predicate())return;if(ws.readyState>=WebSocket.CLOSING)throw Error('Internal WS closed early');await sleep(20);}throw Error('Internal WS state timeout');};
      await wait(()=>ws.readyState===WebSocket.OPEN);assert.equal(ws.extensions,'','K2 should decline permessage-deflate');ws.send(JSON.stringify({type:'join',room,name}));
      await wait(()=>state.welcome!==null);assert.equal(state.welcome.room,room);return{ws,state,wait};
    }
    const a=await connect('InternalAlpha'),b=await connect('InternalBeta'),ids=[a.state.welcome.id,b.state.welcome.id];assert.notEqual(...ids);
    for(const c of[a,b]){
      await c.wait(()=>c.state.latest?.room===room&&ids.every(id=>c.state.latest.players?.some(p=>p.id===id)));
      assert.equal(c.state.latest.players.find(p=>p.id===ids[0]).name,'InternalAlpha');assert.equal(c.state.latest.players.find(p=>p.id===ids[1]).name,'InternalBeta');
    }
    wsReport={clients:2,welcomeReceived:2,bothObservedBothPlayers:true,distinctNicknamesMatched:true,permessageDeflateNegotiated:false,transport:'ws loopback',positionInjected:false};
    check('two-real-WS-clients-share-isolated-room',wsReport);
    infrastructure();check('existing-caddy-and-ai-listeners-after');
  }catch(error){failure={name:error.name,code:error.code??null,message:String(error.message).slice(0,240)};process.exitCode=1;}
  finally{
    for(const ws of sockets)try{ws.close(1000,'internal verification complete');}catch{}
    const end=Date.now()+1500;while(sockets.some(ws=>ws.readyState!==3)&&Date.now()<end)await sleep(20);
    for(const ws of sockets)if(ws.readyState!==3)ws.terminate();
    await sleep(30);
  }
  console.log(JSON.stringify({startedAt,checkedAt:new Date().toISOString(),build:BUILD,passed:!failure,checks,failure,ws:wsReport,socketsClosed:sockets.every(ws=>ws.readyState===3),limits:['Loopback HTTP/WS only; public DNS, HTTPS/WSS, browsers, twenty-player capacity and mainland/Hong Kong networks remain unverified.','No AI HTTP response or credentials read; no services/config/files changed by this verifier.','Frozen K2 backend declines permessage-deflate; the old PC gateway compression is not present here.']}));
}

if(process.argv.includes('--self-check')){
  const sample=Buffer.from('Internal verification checks compressed response bytes.');
  assert.deepEqual(decoded(sample),sample);assert.deepEqual(decoded(gzipSync(sample),'gzip'),sample);assert.deepEqual(decoded(brotliCompressSync(sample),'br'),sample);assert.throws(()=>decoded(sample,'unexpected'));
  console.log(JSON.stringify({selfCheckPassed:true,checks:4,networkOrServiceAccess:false,scope:'Only representation decoding and unknown-encoding rejection; remote checks were not executed.'}));
}else await verify();
