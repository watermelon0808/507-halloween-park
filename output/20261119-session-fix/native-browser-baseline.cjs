async basePage => {
 const config=__QA_CONFIG_JSON__,browser=basePage.context().browser(),context=await browser.newContext({viewport:{width:1280,height:800}}),page=await context.newPage(),errors=[];
 const control=async(method,path,data)=>{const r=await basePage.request.fetch(config.controlOrigin+path,{method,headers:{'x-qa-token':config.token},...(data?{data}:{})});return r.json();};
 const read=()=>page.evaluate(()=>{const s=worldV1Review.stats();return{playing:s.playing,self:s.self?{id:s.self.id,position:{...s.self.position}}:null,hud:document.querySelector('#connection').textContent,hostHidden:document.querySelector('#host-controls').hidden,loadingHidden:document.querySelector('#loading').hidden,bodyPlaying:document.body.classList.contains('playing')};});
 page.on('pageerror',e=>errors.push(String(e)));let report;
 try{
  const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:true});
  await page.goto(config.gameOrigin+'/public/world-v1.html?room='+config.room+'&review=1&qa=baseline',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.worldV1Review?.stats().ready,undefined,{timeout:180000});
  await page.locator('#player-name').fill('QA-A');await page.locator('#enter').click();await page.waitForFunction(()=>worldV1Review.stats().playing);
  const before=await read();await control('POST','/disconnect',{name:'QA-A'});
  await page.waitForFunction(()=>document.querySelector('#connection').textContent.includes('连接已断开'),undefined,{timeout:10000});
  const disconnected=await read();
  await page.locator('#game').focus();await page.keyboard.down('w');await page.waitForTimeout(1400);await page.keyboard.up('w');await page.waitForTimeout(300);
  const afterKeys=await read(),server=await control('GET','/state');
  const offlineDistance=Math.hypot(afterKeys.self.position.x-disconnected.self.position.x,afterKeys.self.position.z-disconnected.self.position.z);
  const reproduced=disconnected.playing&&disconnected.self!==null&&!disconnected.hostHidden&&disconnected.loadingHidden&&server.players.length===0&&offlineDistance>.3;
  await page.screenshot({path:config.outputRoot+'/baseline-T3-disconnected-still-playing.png'});
  report={passed:reproduced,testKind:'Preserved T3 baseline regression reproduction; not game acceptance',baselineGameAccepted:false,regressionReproduced:reproduced,build:config.build,before,disconnected,afterKeys,offlineDistanceMetres:offlineDistance,authoritativeRemainingPlayers:server.players.length,errors};
 }catch(error){report={passed:false,testKind:'Baseline regression reproduction',build:config.build,error:String(error.stack||error),errors};}
 finally{if(report)await control('POST','/finish',report).catch(()=>{});await context.close();}
 return report;
}
