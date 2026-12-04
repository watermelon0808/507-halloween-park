const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require(path.join(os.homedir(),'Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright'));
const out=path.join(os.homedir(),'Desktop/507_VFX_001_REVIEW/入口核验');
(async()=>{
  fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11']});
  try{
    const p=await browser.newPage({viewport:{width:1440,height:900}});
    p.setDefaultTimeout(120000);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    const response=await p.goto('http://127.0.0.1:9031/?room=ENTRY'+Date.now().toString(36),{waitUntil:'domcontentloaded'});
    await p.locator('#player-name').fill('普通入口实走');await p.locator('#enter').click();
    await p.locator('body.playing').waitFor();
    await p.waitForFunction(()=>window.parkVfx001?.stats().activeVolumes>0 && parkVfx001.stats().activeLights>0);
    const defaults=await p.evaluate(()=>parkVfx001.stats());
    await p.locator('#vfx001-toggle').click();
    const panel=p.locator('#vfx001-panel');
    await panel.getByLabel('空间夜雾').uncheck();
    await p.waitForFunction(()=>!parkVfx001.stats().active && !parkVfx001.stats().legacyFogBaseline);
    await panel.getByLabel('空间夜雾').check();
    await panel.getByLabel('雾效画质').selectOption('low');
    const low=await p.evaluate(()=>parkVfx001.stats());
    await panel.getByRole('button',{name:'恢复 B 方案'}).click();
    await p.waitForFunction(()=>parkVfx001.stats().settings.quality==='auto' && parkVfx001.stats().active);
    await p.screenshot({path:path.join(out,'夜雾实时调节.jpg'),type:'jpeg',quality:88});
    await panel.getByRole('button',{name:'关闭'}).click();await panel.waitFor({state:'hidden'});
    if(errors.length)throw Error(errors.join('\n'));
    fs.writeFileSync(path.join(out,'普通入口.json'),JSON.stringify({response:response.status(),finalURL:p.url(),defaults,low,reset:true,pageErrors:errors},null,2));
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
