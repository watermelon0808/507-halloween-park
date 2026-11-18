async basePage => {
  const config=__QA_CONFIG_JSON__,checks=[],errors=[],httpErrors=[],contexts=[];
  const control=async(method,path,data)=>{
    const response=await basePage.request.fetch(config.controlOrigin+path,{method,headers:{'x-qa-token':config.token},...(data?{data}:{}),timeout:15000});
    const value=await response.json();if(!response.ok())throw Error('QA control '+path+': '+JSON.stringify(value));return value;
  };
  const record=(stage,values)=>control('POST','/record',{stage,values});
  function check(name,passed,details={}){checks.push({name,passed:!!passed,details});if(!passed)throw Error(name+': '+JSON.stringify(details));}
  const delay=milliseconds=>basePage.waitForTimeout(milliseconds);
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  const positions=state=>Object.fromEntries(state.players.map(p=>[p.id,{...p.position}]));
  const read=page=>page.evaluate(()=>{
    const review=window.worldV1Review,s=review?.stats();
    return {ready:s?.ready??false,playing:s?.playing??false,self:s?.self?{id:s.self.id,name:s.self.name,position:{...s.self.position},lastSeq:s.self.lastSeq}:null,session:s?.session??null,fps:s?.fps,
      hud:document.querySelector('#connection')?.textContent,loadingVisible:!document.querySelector('#loading')?.hidden,hostHidden:document.querySelector('#host-controls')?.hidden,
      bodyPlaying:document.body.classList.contains('playing'),loadText:document.querySelector('#load-text')?.textContent,
      enterDisabled:document.querySelector('#enter')?.disabled,enterText:document.querySelector('#enter')?.textContent,
      actorIds:review?.stage.scene.children.filter(n=>n.userData.playerId).map(n=>n.userData.playerId)??[],
      hidden:document.hidden,focused:document.hasFocus(),timeOrigin:performance.timeOrigin};
  });
  async function openVisitor(letter){
    const browser=basePage.context().browser(),context=await browser.newContext({viewport:{width:1280,height:800}});contexts.push(context);
    const page=await context.newPage();
    page.on('pageerror',error=>{errors.push({visitor:letter,error:String(error)});record('pageerror',errors.at(-1)).catch(()=>{});});
    page.on('response',response=>{if(response.status()>=400)httpErrors.push({visitor:letter,status:response.status(),url:response.url()});});
    const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:true});
    const url=config.gameOrigin+'/public/world-v1.html?room='+encodeURIComponent(config.room)+'&v='+encodeURIComponent(config.build)+'&review=1&qa='+letter;
    await page.goto(url,{waitUntil:'domcontentloaded',timeout:30000});
    const watcher=setInterval(()=>read(page).then(value=>record('boot-progress-'+letter,value)).catch(()=>{}),10000);
    try{await page.waitForFunction(()=>window.worldV1Review?.stats().ready,undefined,{timeout:180000});}
    finally{clearInterval(watcher);}
    await page.locator('#player-name').fill('QA-'+letter);await page.locator('#enter').click();
    await page.waitForFunction(()=>window.worldV1Review?.stats().playing,undefined,{timeout:30000});
    await record('joined-'+letter,await read(page));return{context,page};
  }
  let report;
  try{
    const a=await openVisitor('A'),b=await openVisitor('B');
    check('two-real-independent-browser-contexts',a.context!==b.context);
    const observedBuilds=await Promise.all([a.page,b.page].map(page=>page.locator('#hud small').textContent()));
    check('native-browsers-observe-exact-frozen-build-and-hash-pins',observedBuilds.every(text=>text.includes(config.build))&&config.hashPins?.passed&&config.hashPins.build===config.build,{observedBuilds,hashPins:config.hashPins});
    let ar=await read(a.page),br=await read(b.page);
    const firstA=ar.self.id,firstB=br.self.id,firstDocument=ar.timeOrigin;
    check('each-browser-bound-to-its-own-distinct-player',firstA!==firstB&&ar.self.name==='QA-A'&&br.self.name==='QA-B',{a:ar,b:br});
    check('only-one-initial-browser-is-host',ar.session.isHost&&!br.session.isHost&&ar.session.hostId===firstA&&br.session.hostId===firstA);
    check('same-server-and-room-epochs',ar.session.serverInstanceId===br.session.serverInstanceId&&ar.session.roomInstanceId===br.session.roomInstanceId);
    await a.page.locator('#settings-button').click();
    check('host-settings-visible-only-to-host',await a.page.locator('#host-controls').isVisible());
    await a.page.locator('[data-host="day"]').click();await a.page.locator('#settings .close').click();
    await b.page.locator('#settings-button').click();
    check('guest-host-settings-actually-hidden',!(await b.page.locator('#host-controls').isVisible())&&(await read(b.page)).hostHidden);
    await b.page.screenshot({path:config.outputRoot+'/native-guest-settings.png'});await b.page.locator('#settings .close').click();
    await control('POST','/bots',{});
    await Promise.all([a.page,b.page].map(page=>page.waitForFunction(()=>document.querySelector('#connection').textContent.includes('7 / 20'),undefined,{timeout:15000})));
    let state=await control('GET','/state');
    check('seven-real-connections-two-browser-renderers',state.players.length===7&&new Set(state.players.map(p=>p.id)).size===7,state);
    const pairs=[];for(let i=0;i<state.players.length;i++)for(let j=i+1;j<state.players.length;j++)pairs.push({a:state.players[i].name,b:state.players[j].name,distance:distance(state.players[i].position,state.players[j].position)});
    check('initial-seven-spawns-are-separated-at-least-1-point-6m',pairs.length===21&&pairs.every(pair=>pair.distance>=1.6-1e-6),{minimum:Math.min(...pairs.map(pair=>pair.distance)),positions:state.players.map(({name,position})=>({name,position})),pairs});
    const unauthorized=await control('POST','/unauthorized-host',{});
    check('nonhost-forged-identity-does-not-authorize-host-command',unauthorized.rejected&&unauthorized.previous===unauthorized.after,unauthorized);
    await delay(1000);
    const idleCheck=(before,after,active)=>after.players.filter(p=>!active.includes(p.id)).map(p=>({id:p.id,drift:distance(p.position,before[p.id])}));
    let before=positions(await control('GET','/state'));
    await a.page.locator('#game').focus();await a.page.keyboard.down('w');await delay(1800);await a.page.keyboard.up('w');await delay(700);
    state=await control('GET','/state');let p=state.players.find(p=>p.id===firstA),idle=idleCheck(before,state,[firstA]);
    check('native-A-W-moves-only-A',p.position.z<before[firstA].z-.3&&Math.abs(p.position.x-before[firstA].x)<.08&&idle.every(p=>p.drift<.01),{before,after:state,idle});
    before=positions(state);
    await b.page.locator('#game').focus();await b.page.keyboard.down('d');await delay(1800);await b.page.keyboard.up('d');await delay(700);
    state=await control('GET','/state');p=state.players.find(p=>p.id===firstB);idle=idleCheck(before,state,[firstB]);
    check('native-B-D-moves-only-B',p.position.x>before[firstB].x+.3&&Math.abs(p.position.z-before[firstB].z)<.08&&idle.every(p=>p.drift<.01),{before,after:state,idle});
    before=positions(state);
    await a.page.locator('#game').focus();await b.page.locator('#game').focus();
    await a.page.keyboard.down('w');await b.page.keyboard.down('d');await delay(1800);
    await Promise.all([a.page.keyboard.up('w'),b.page.keyboard.up('d')]);await delay(900);
    state=await control('GET','/state');const movedA=state.players.find(p=>p.id===firstA),movedB=state.players.find(p=>p.id===firstB);idle=idleCheck(before,state,[firstA,firstB]);
    check('simultaneous-browser-keys-retain-independent-directions',movedA.position.z<before[firstA].z-.3&&Math.abs(movedA.position.x-before[firstA].x)<.08&&movedB.position.x>before[firstB].x+.3&&Math.abs(movedB.position.z-before[firstB].z)<.08&&idle.every(p=>p.drift<.01),{before,after:state,idle,focusA:await read(a.page),focusB:await read(b.page)});
    await a.page.screenshot({path:config.outputRoot+'/native-A-seven-connected.png'});
    await b.page.screenshot({path:config.outputRoot+'/native-B-seven-connected.png'});
    await control('POST','/disconnect',{name:'QA-A'});
    await a.page.waitForFunction(()=>window.worldV1Review?.stats().playing===false&&!document.querySelector('#loading').hidden,undefined,{timeout:15000});
    ar=await read(a.page);
    check('disconnected-browser-clears-own-identity-and-host-authority',!ar.playing&&ar.self===null&&!ar.session.connected&&ar.session.ownId===null&&ar.hostHidden&&!ar.bodyPlaying&&!ar.enterDisabled,ar);
    await b.page.waitForFunction(()=>window.worldV1Review?.stats().session.isHost,undefined,{timeout:15000});
    br=await read(b.page);check('only-remaining-browser-receives-host-handoff',br.session.isHost&&br.session.ownId===firstB,br);
    before=positions(await control('GET','/state'));
    await a.page.locator('#game').focus();await a.page.keyboard.down('Shift');await a.page.keyboard.down('w');
    await a.page.keyboard.press('Space');await a.page.keyboard.press('n');await a.page.keyboard.press('z');await delay(1500);
    await a.page.keyboard.up('w');await a.page.keyboard.up('Shift');
    state=await control('GET','/state');ar=await read(a.page);idle=idleCheck(before,state,[]);
    check('offline-native-keys-do-not-predict-or-control-peers',ar.self===null&&!ar.playing&&!ar.session.connected&&!state.players.some(p=>p.id===firstA)&&idle.every(p=>p.drift<.01)&&state.mode==='day',{browser:ar,state,idle});
    await a.page.screenshot({path:config.outputRoot+'/native-disconnected-overlay.png'});
    const rejoinStarted=Date.now();await a.page.locator('#player-name').fill('QA-A');await a.page.locator('#enter').click();
    await a.page.waitForFunction(()=>window.worldV1Review?.stats().playing,undefined,{timeout:30000});
    await a.page.waitForFunction(()=>document.querySelector('#connection').textContent.includes('7 / 20'),undefined,{timeout:15000});
    ar=await read(a.page);br=await read(b.page);state=await control('GET','/state');
    check('manual-rejoin-binds-fresh-id-and-does-not-inherit-host',ar.self.id!==firstA&&ar.session.ownId===ar.self.id&&!ar.session.isHost&&ar.session.hostId===firstB&&br.session.isHost&&state.players.length===7&&!state.players.some(p=>p.id===firstA),{a:ar,b:br,state});
    check('rejoin-keeps-loaded-document-and-advances-connection-generation',ar.timeOrigin===firstDocument&&ar.session.generation>=2,{elapsedMs:Date.now()-rejoinStarted,beforeTimeOrigin:firstDocument,after:ar});
    before=positions(state);const newA=ar.self.id;
    await a.page.locator('#game').focus();await a.page.keyboard.down('w');await delay(1400);await a.page.keyboard.up('w');await delay(700);
    state=await control('GET','/state');idle=idleCheck(before,state,[newA]);p=state.players.find(p=>p.id===newA);
    check('new-connection-native-input-controls-only-new-identity',p.position.z<before[newA].z-.3&&idle.every(p=>p.drift<.01),{before,after:state,idle});
    await a.page.locator('#settings-button').click();
    check('rejoined-old-host-now-sees-guest-settings',!(await a.page.locator('#host-controls').isVisible()));
    await a.page.screenshot({path:config.outputRoot+'/native-rejoined-guest.png'});
    check('no-native-page-exceptions',errors.length===0,errors);
    check('no-game-resource-http-errors',httpErrors.length===0,httpErrors);
    report={passed:true,build:config.build,frozenPublicationSha256:config.frozenPublicationSha256,hashPins:config.hashPins,checks,errors,httpErrors,scope:'Two independent real Chrome browser contexts plus five real idle WebSockets on a loopback-only copy of the frozen candidate. Native keyboard/UI, controlled server disconnect, manual rejoin. Not seven devices or an external-network FPS acceptance.'};
  }catch(error){report={passed:false,build:config.build,checks,errors,httpErrors,error:String(error.stack||error)};}
  finally{
    if(report)await control('POST','/finish',report).catch(()=>{});
    for(const context of contexts)await context.close().catch(()=>{});
  }
  return report;
}
