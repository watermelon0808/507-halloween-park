const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require(process.env.CHAR001_PLAYWRIGHT||'C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright');

const origin='http://127.0.0.1:9007';
const report={origin,capture:'Edge foreground, loopback transport, simulated server-to-browser silence',errors:[]};

async function run(){
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11']});
  try{
    const page=await browser.newPage({viewport:{width:960,height:600}});
    await page.addInitScript(()=>localStorage.setItem('world-v1-quality','low'));
    page.on('pageerror',error=>report.errors.push(error.message));
    let blocked=false,sent=[];
    await page.routeWebSocket('**/ws',client=>{
      const server=client.connectToServer();
      client.onMessage(packet=>{sent.push({time:performance.now(),message:JSON.parse(packet)});server.send(packet);});
      server.onMessage(packet=>{if(!blocked)client.send(packet);});
    });
    await page.goto(origin+'/?review=1&room=LINK_RECOVERY');
    const enter=page.locator('#enter');
    await page.getByRole('button',{name:'进入乐园',exact:true}).click({timeout:110000});
    await page.waitForFunction(()=>window.worldV1Review?.stats().playing);
    const identity=()=>page.evaluate(()=>window.worldV1Review.stats().session);
    const initial=await identity();assert.ok(initial.ownId);
    const at=()=>page.evaluate(()=>window.worldV1Review.stats().self?.position);

    await page.locator('#settings-button').click();
    await page.keyboard.press('KeyM');
    assert.deepEqual(await page.locator('dialog[open]').evaluateAll(dialogs=>dialogs.map(dialog=>dialog.id)),['settings']);
    await page.locator('#settings .close').click();
    await page.locator('#view-button').click();
    assert.equal(await page.evaluate(()=>document.activeElement.id),'game');
    await page.keyboard.press('Space');
    await page.waitForFunction(()=>window.worldV1Review.stats().self?.action?.kind==='jump');
    report.focusAndModal=true;

    const beforeTurn=await page.evaluate(()=>window.worldV1Review.stats().controls.yaw);
    const turningAt=performance.now();
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(6000);
    await page.keyboard.up('ArrowRight');
    const afterTurn=await page.evaluate(()=>window.worldV1Review.stats().controls.yaw);
    const turnPackets=sent.filter(row=>row.time>=turningAt&&row.message.type==='input');
    assert.notEqual(afterTurn,beforeTurn);
    assert.ok(turnPackets.length>70&&turnPackets.length<155,`unexpected turn packet count ${turnPackets.length}`);
    report.heldTurn={beforeTurn,afterTurn,packets:turnPackets.length,elapsedMs:Math.round(performance.now()-turningAt)};

    const startDrop=performance.now();blocked=true;
    await page.keyboard.down('KeyD');
    await page.getByRole('button',{name:'重新连接',exact:true}).waitFor({timeout:25000});
    assert.match(await page.locator('#load-text').innerText(),/暂未响应.*操作已暂停/);
    assert.equal((await identity()).ownId,null);
    report.silentTransportStoppedMs=Math.round(performance.now()-startDrop);
    blocked=false;sent=[];
    await enter.click();
    await page.waitForFunction(()=>window.worldV1Review.stats().playing);
    const rejoined=await identity();
    assert.notEqual(rejoined.ownId,initial.ownId);
    await page.waitForTimeout(400);
    assert.ok(sent.filter(row=>row.message.type==='input').every(row=>row.message.strafe===0));
    await page.keyboard.up('KeyD');
    const position=await at();
    await page.keyboard.down('KeyD');
    await page.waitForFunction(previous=>{
      const next=window.worldV1Review.stats().self?.position;
      return next&&Math.hypot(next.x-previous.x,next.z-previous.z)>.25;
    },position,{timeout:5000});
    await page.keyboard.up('KeyD');
    report.reconnect={oldIdReplaced:true,heldKeyCleared:true,freshMovement:true};
    assert.deepEqual(report.errors,[]);
  }finally{await browser.close();}
}
run().catch(error=>{report.failure=error.stack;process.exitCode=1;console.error(error);}).finally(()=>{
  fs.writeFileSync(path.join(__dirname,'browser-link-recovery.json'),JSON.stringify(report,null,2)+'\n');
});
