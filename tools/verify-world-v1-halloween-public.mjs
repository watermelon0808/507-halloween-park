import fs from 'node:fs';
import crypto from 'node:crypto';
import WebSocket from 'ws';
const origin=fs.readFileSync('output/world-v1-preview-tunnel.txt','utf8').match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0];
if(!origin)throw new Error('Preview address is missing');
const checks=[];
const check=(id,passed,evidence)=>{checks.push({id,passed:!!passed,evidence});if(!passed)throw new Error(id);};
const data=await fetch(origin+'/api/world',{signal:AbortSignal.timeout(60000)}).then(r=>r.json());
check('published-two-new-packages',data.world.assets.some(a=>a.id==='festival')&&data.world.assets.some(a=>a.id==='icons'),data.world.assets.map(a=>a.id));
for(const id of ['festival','icons']){
 const a=data.world.assets.find(a=>a.id===id),response=await fetch(origin+a.url,{method:'HEAD',headers:{'Accept-Encoding':'gzip'},signal:AbortSignal.timeout(30000)}),local=fs.readFileSync('.'+a.url),gzip=response.headers.get('content-encoding')==='gzip',expectedLength=gzip?fs.statSync('.'+a.url+'.gz').size:a.bytes;
 check('public-model-headers-and-local-binary-'+id,response.ok&&Number(response.headers.get('content-length'))===expectedLength&&crypto.createHash('sha256').update(local).digest('hex')===a.sha256,{httpStatus:response.status,contentEncoding:response.headers.get('content-encoding'),transferredLength:expectedLength,rawBytes:a.bytes,localSha256:a.sha256,bodyDownloadedByThisCheck:false});
}
for(const path of ['/public/world-v1.html','/public/world-v1-festival-review.html','/assets/world-v1/festival-review/index.json','/assets/production/world-v1/icons/editable.blend','/.env']){
 const response=await fetch(origin+path,{signal:AbortSignal.timeout(30000)});const expected=path.startsWith('/assets/production/')||path==='/.env'?404:200;check('http-'+path,response.status===expected,{status:response.status});await response.arrayBuffer();
}
const clients=[];
try{
 for(const name of ['验证甲','验证乙']){const ws=new WebSocket(origin.replace('https:','wss:')+'/ws'),messages=[];clients.push({ws,messages});ws.on('message',b=>messages.push(JSON.parse(b)));await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});ws.send(JSON.stringify({type:'join',room:'HALLOWEEN_PUBLIC_QA',name}));}
 const until=async predicate=>{const deadline=Date.now()+20000;while(!predicate()){if(Date.now()>deadline)throw new Error('Public socket timeout');await new Promise(r=>setTimeout(r,30));}};
 await until(()=>clients.every(c=>c.messages.some(m=>m.type==='welcome')));
 clients[0].ws.send(JSON.stringify({type:'host',action:'night'}));await until(()=>clients.every(c=>c.messages.some(m=>m.type==='state'&&m.timeMode==='night'&&m.players.length===2)));
 check('two-public-sockets-share-night',true,{clients:2,scope:'Two sockets on this computer via the public tunnel, not twenty devices or different network operators.'});
}finally{for(const c of clients)c.ws.close();}
const report={checkedAt:new Date().toISOString(),passed:checks.every(c=>c.passed),origin,game:origin+'/public/world-v1.html?room=CLASS507',review:origin+'/public/world-v1-festival-review.html',formalRelease:false,checks,limitations:['An earlier full public model-body request exceeded its 60-second timeout. This report verifies public model headers and local binary SHA, not a completed full public model download.','Temporary tunnel first-load bandwidth is limited. Twenty devices and different network operators have not been tested.']};
fs.writeFileSync('output/world-v1-halloween-public-verification.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,checks:checks.length,game:report.game,review:report.review}));
