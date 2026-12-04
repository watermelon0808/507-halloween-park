const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {chromium}=require(path.join(os.homedir(),'Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright'));
const {observeLegacyEntry,verifyAdmission}=require('../../output/507-LAUNCH-001-A/flow/single-admission.cjs');
const origin=process.argv[2]||'http://127.0.0.1:9042';
const room='LAUNCH'+Date.now().toString(36).toUpperCase();
const output=path.resolve('output/507-LAUNCH-PRODUCTION');
const report={origin,room,guests:[],errors:[],badRequests:[],trailer:{},dayNight:{}};
const launchAssets='/public/launch-001-a/';
async function openPage(browser){
  const context=await browser.newContext({viewport:{width:1280,height:800}});
  const page=await context.newPage();
  page.setDefaultTimeout(120000);
  page.on('pageerror',e=>report.errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400 && new URL(r.url()).origin===origin)report.badRequests.push([r.status(),new URL(r.url()).pathname]);});
  await observeLegacyEntry(page);
  return page;
}
async function reserve(page,name){
  const guest={name,joins:[]};report.guests.push(guest);
  page.on('websocket',ws=>ws.on('framesent',f=>{
    try { const m=JSON.parse(f.payload); if(m.type==='join')guest.joins.push({room:m.room,name:m.name,model:m.appearance.character}); }
    catch {}
  }));
  await page.fill('#nickname',name);
  assert.equal(await page.inputValue('#room'),room);
  await page.locator('form button[type=submit]').click();
  guest.first=await verifyAdmission(page);
  assert.equal(guest.joins.length,1);
  return guest;
}
(async()=>{
  fs.mkdirSync(output,{recursive:true});
  const b=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11','--disable-features=CalculateNativeWinOcclusion']});
  try {
    const p=await openPage(b);
    const home=await p.goto(origin+'/',{waitUntil:'networkidle'});
    assert.equal(home.status(),200);assert.equal(new URL(p.url()).pathname,'/');
    assert.equal(await p.evaluate(()=>performance.getEntriesByType('resource').filter(e=>/\/assets\/world-v1\/|\.m?p4\b|\.webm\b/.test(e.name)).length),0);
    const range=await p.request.get(origin+launchAssets+'media/twilight-park-507-trailer.mp4',{headers:{Range:'bytes=0-4095'}});
    assert.equal(range.status(),206);assert.match(range.headers()['content-type'],/^video\/mp4/);
    assert.equal((await range.body()).length,4096);
    await p.locator('[data-trailer-link]').first().click();
    await p.waitForFunction(()=>{const v=document.querySelector('#trailer-host video');return v?.currentTime>.3&&v.duration>=29;});
    report.trailer=await p.locator('#trailer-host video').evaluate(v=>({duration:v.duration,source:v.currentSrc,muted:v.muted,width:v.videoWidth,range:206}));
    assert.equal(report.trailer.muted,false);
    await p.screenshot({path:path.join(output,'正式宣传片.jpg'),type:'jpeg'});
    await p.keyboard.press('Escape');
    await p.waitForFunction(()=>!document.querySelector('#trailer-dialog').open&&!document.querySelector('#trailer-host video'));
    await p.locator('.hero-actions [data-enter]').click();
    await p.goto(origin+'/enter?room='+room,{waitUntil:'domcontentloaded'});
    await p.locator('[data-base=female]').click();
    await p.locator('#studio').click();
    await p.waitForURL(url=>url.pathname==='/public/char001/studio/index.html');
    await p.locator('#enter').waitFor();
    await p.waitForFunction(()=>!!document.querySelector('canvas') && !document.querySelector('#enter').disabled);
    await p.screenshot({path:path.join(output,'全身角色工坊.jpg'),type:'jpeg'});
    await p.locator('#enter').click();
    await p.waitForURL(url=>url.pathname==='/enter'&&url.hash==='#room');
    const first=await reserve(p,'A05角色工坊');
    assert.equal(first.joins[0].model,'char001-female');
    await p.evaluate(()=>document.querySelector('[data-host="night"]').click());
    await p.waitForFunction(()=>window.parkVfx001?.stats().active&&parkVfx001.stats().activeVolumes>0&&parkVfx001.stats().activeLights>0);
    report.dayNight.night=await p.evaluate(()=>parkVfx001.stats());await p.screenshot({path:path.join(output,'正式包夜雾.jpg'),type:'jpeg'});
    await p.evaluate(()=>document.querySelector('[data-host="day"]').click());await p.waitForFunction(()=>!parkVfx001.stats().active);
    report.dayNight.day=await p.evaluate(()=>parkVfx001.stats());
    const secondPage=await openPage(b);
    await secondPage.goto(origin+'/?room='+room,{waitUntil:'domcontentloaded'});await secondPage.locator('#next').click();
    const second=await reserve(secondPage,'A05邀请入园');
    for(const guest of [p,secondPage])await guest.waitForFunction(()=>document.querySelector('#connection').textContent.includes('2 / 50'));
    await secondPage.reload();second.refresh=await verifyAdmission(secondPage);
    await p.waitForFunction(()=>document.querySelector('#connection').textContent.includes('2 / 50'));
    assert.deepEqual(report.errors,[]);
    assert.deepEqual(report.badRequests.filter(([,u])=>u!=='/favicon.ico'),[]);
    report.passed=true;
  }finally{await b.close();fs.writeFileSync(path.join(output,'正式包浏览器.json'),JSON.stringify(report,null,2));}
})().catch(e=>{console.error(e);process.exitCode=1;});
