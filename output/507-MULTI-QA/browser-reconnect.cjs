const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const WebSocket=require('ws');
const {gunzipSync}=require('node:zlib');
const {chromium}=require(process.env.PARK_PLAYWRIGHT||'C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright');

const origin=new URL(process.argv[2]||'http://127.0.0.1:9007/');
assert.equal(origin.hostname,'127.0.0.1');
const room='NET_'+Date.now().toString(36);
const report={room,origin:origin.origin,errors:[]};
const output=path.join(__dirname,'browser-reconnect.json');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

function witness(){
  const url=new URL('/ws',origin);url.protocol='ws:';
  const ws=new WebSocket(url),state={ws};
  const ready=new Promise((resolve,reject)=>{
    ws.once('error',reject);
    ws.on('open',()=>ws.send(JSON.stringify({type:'join',aoi:1,name:'同房见证',room})));
    ws.on('message',data=>{
      const m=JSON.parse(data[0]===31?gunzipSync(data):data);
      if(m.type==='welcome')resolve();
      if(m.roster)state.roster=m.roster.map(row=>row.id);
    });
  });
  return {ready,state};
}

async function waiting(check,label,ms=15000){
  const expires=Date.now()+ms;
  while(Date.now()<expires){if(await check())return true;await delay(75);}
  if(!label)return false;
  throw Error(`Wait timed out: ${label}`);
}

(async()=>{
  const {ready,state}=witness();
  await ready;
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11']});
  try{
    const context=await browser.newContext({viewport:{width:960,height:540}});
    const page=await context.newPage();
    const connections=[];
    await page.routeWebSocket(url=>new URL(url).hostname===origin.hostname&&new URL(url).port===origin.port,route=>{
      const remote=route.connectToServer();connections.push({client:route,remote});
    });
    page.on('pageerror',error=>report.errors.push(error.message));
    const url=new URL(origin);url.searchParams.set('review','1');url.searchParams.set('room',room);
    await page.goto(url.href,{waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:'进入乐园',exact:true}).click({timeout:75000});
    const snapshot=()=>page.evaluate(()=>{
      const q=window.worldV1Review.stats();
      return {session:q.session,position:q.self?.position,playing:q.playing,loadText:document.querySelector('#load-text').textContent};
    });
    await waiting(async()=>(await snapshot()).playing,'first browser join');
    const initial=await snapshot();report.before=initial;
    await page.locator('#game').focus();
    await page.keyboard.down('d');await delay(480);
    await context.setOffline(true);
    const offlineEnded=await waiting(async()=>!(await snapshot()).session.connected,null,4200);
    if(!offlineEnded){
      const {client,remote}=connections.at(-1);
      client.close({code:1001,reason:'local QA disconnect'});
      remote.close({code:1001,reason:'local QA disconnect'});
    }
    report.disconnectMode=offlineEnded?'browser network offline':'browser offline plus forced WebSocket close';
    await waiting(async()=>!(await snapshot()).session.connected,'client disconnect surfaced');
    await waiting(()=>state.roster?.length===1&&!state.roster.includes(initial.session.ownId),'old player removed');
    report.whileOffline=await snapshot();
    await page.keyboard.up('d');
    await context.setOffline(false);
    const t=performance.now();
    await page.getByRole('button',{name:'重新连接',exact:true}).click({timeout:15000});
    await waiting(async()=>{const sample=await snapshot();return sample.playing&&sample.session.ownId!==initial.session.ownId;},'fresh session reconnect');
    const afterReconnect=await snapshot();
    report.reconnectMs=Math.round(performance.now()-t);
    report.after=afterReconnect;
    assert.equal(afterReconnect.session.roomInstanceId,initial.session.roomInstanceId);
    assert.equal(afterReconnect.session.serverInstanceId,initial.session.serverInstanceId);
    await delay(550);
    const beforeWalking=await snapshot();
    report.driftBeforeFreshKey=distance(afterReconnect.position,beforeWalking.position);
    assert.ok(report.driftBeforeFreshKey<.20);
    await page.locator('#game').focus();await page.keyboard.down('d');await delay(760);await page.keyboard.up('d');
    report.freshWalkingDistance=distance(beforeWalking.position,(await snapshot()).position);
    assert.ok(report.freshWalkingDistance>.8);
    assert.deepEqual(report.errors,[]);
  }finally{state.ws.close();await browser.close();}
})().catch(error=>{report.failure=error.stack;console.error(error);process.exitCode=1;}).finally(()=>fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n'));
