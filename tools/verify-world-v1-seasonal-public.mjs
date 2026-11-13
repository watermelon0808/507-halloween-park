import fs from 'node:fs';
import crypto from 'node:crypto';
import WebSocket from 'ws';
const origin=fs.readFileSync('output/world-v1-preview-tunnel.txt','utf8').match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0];
if(!origin)throw new Error('Preview tunnel address missing');
const checks=[],check=(id,passed,evidence)=>{checks.push({id,passed:!!passed,evidence});if(!passed)throw new Error(id);};
const data=await fetch(origin+'/api/world',{signal:AbortSignal.timeout(60000)}).then(r=>r.json());
const local=JSON.parse(fs.readFileSync('assets/world-v1/world.json')),asset=data.world.assets.find(a=>a.id==='seasonal');
check('public-final-seasonal-catalog',asset?.sha256===local.seasonal.runtimeSha256&&!data.world.assets.some(a=>['festival','icons'].includes(a.id)),{runtimeSha256:asset?.sha256,sourceSha256:data.world.seasonal?.sourceSha256});
check('public-phase-collision-layers',data.dayColliders.length===117&&data.nightColliders.length===89,{day:data.dayColliders.length,night:data.nightColliders.length});
const head=await fetch(origin+asset.url,{method:'HEAD',headers:{'Accept-Encoding':'gzip'},signal:AbortSignal.timeout(30000)}),compressed=head.headers.get('content-encoding')==='gzip',length=compressed?fs.statSync('.'+asset.url+'.gz').size:asset.bytes;
check('public-model-headers-local-bytes',head.ok&&Number(head.headers.get('content-length'))===length&&crypto.createHash('sha256').update(fs.readFileSync('.'+asset.url)).digest('hex')===asset.sha256,{status:head.status,transferredLength:length,gzip:compressed,bodyDownloadedByThisCheck:false});
for(const p of ['/public/world-v1.html','/public/world-v1-seasonal-review.html','/assets/world-v1/seasonal-review/index.json','/assets/production/world-v1/seasonal/editable.blend','/.env']){
 const r=await fetch(origin+p,{signal:AbortSignal.timeout(30000)}),expected=p.startsWith('/assets/production/')||p==='/.env'?404:200;check('http-'+p,r.status===expected,{status:r.status});await r.arrayBuffer();
}
const clients=[];
async function until(predicate){const deadline=Date.now()+20000;while(!predicate()){if(Date.now()>deadline)throw new Error('Public socket response timeout');await new Promise(r=>setTimeout(r,30));}}
try{
 for(const name of ['验证甲','验证乙']){const ws=new WebSocket(origin.replace('https:','wss:')+'/ws'),messages=[];clients.push({ws,messages});ws.on('message',b=>messages.push(JSON.parse(b)));await new Promise((res,rej)=>{ws.once('open',res);ws.once('error',rej);});ws.send(JSON.stringify({type:'join',room:'SEASONAL_PUBLIC_QA',name}));}
 await until(()=>clients.every(c=>c.messages.some(m=>m.type==='welcome')));
 for(const mode of ['day','night']){clients.forEach(c=>c.messages.length=0);clients[0].ws.send(JSON.stringify({type:'host',action:mode}));await until(()=>clients.every(c=>c.messages.some(m=>m.type==='state'&&m.dayMode===mode&&m.timeMode===mode&&m.players.length===2)));check('two-public-clients-share-'+mode,true,{clients:2,authoritativeMode:mode});}
}finally{clients.forEach(c=>c.ws.close());}
const report={checkedAt:new Date().toISOString(),passed:checks.every(c=>c.passed),origin,game:origin+'/public/world-v1.html?room=CLASS507',review:origin+'/public/world-v1-seasonal-review.html',checks,formalRelease:false,limits:['Two WSS clients on this computer through the public tunnel; not two external devices or twenty-player acceptance.','Model HEAD and local binary SHA checked; this check does not download the full public model body.','Computer, server and temporary tunnel must remain running. First-load bandwidth and large-world rendering remain to be optimized.']};
fs.writeFileSync('output/world-v1-seasonal-public-verification.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,checks:checks.length,game:report.game}));
