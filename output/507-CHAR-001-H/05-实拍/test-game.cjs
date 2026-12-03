const {chromium}=require(process.env.CHAR001_PLAYWRIGHT||'C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright');
const {writeFileSync}=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {gunzipSync}=require('node:zlib');
const WebSocket=require(require('node:module').createRequire(path.resolve(__dirname,'../../../package.json')).resolve('ws'));
const origin=process.argv[2]||'http://127.0.0.1:8992',room='CHAR'+Date.now().toString(36).slice(-6).toUpperCase();
const result={origin,room,screen:[1280,720],browser:'Edge, GPU ANGLE Direct3D 11',checks:{},timings:{},errors:[]};
const output=name=>path.join(__dirname,name);
const save=()=>writeFileSync(output('game.json'),JSON.stringify(result,null,2));
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const profile={male:{base:'male',shape:{height:.38,shoulders:.47,eyeSize:.26},outfit:'merlot'},female:{base:'female',shape:{waist:.29,hips:.46,eyeSize:.27},outfit:'petrol',accessory:'raven-mask'}};

function listen(page,label){
  const seen={players:new Map()};
  page.on('pageerror',error=>result.errors.push([label,error.message]));
  page.on('console',line=>{if(line.type()==='error'||/角色缺少骨骼|游客配饰加载失败|第一人称角色加载失败/.test(line.text()))result.errors.push([label,line.text()]);});
  page.on('response',response=>{if(response.status()>=400&&!response.url().endsWith('/favicon.ico'))result.errors.push([label,response.status(),decodeURI(response.url())]);});
  page.on('websocket',socket=>socket.on('framereceived',({payload})=>{
    let wire;try{wire=JSON.parse(Buffer.isBuffer(payload)&&payload[0]===31?gunzipSync(payload):payload);}catch{return;}
    if(wire.type==='welcome'){seen.id=wire.selfId??wire.id;seen.room=wire.roomInstanceId;}
    if(wire.players)for(const player of wire.players)seen.players.set(player.id,player);
  }));
  return seen;
}

async function wait(check,limit=15000){
  const until=Date.now()+limit;
  while(Date.now()<until){if(await check())return;await delay(160);}
  throw Error('等待超时 '+check.toString().replace(/\s+/g,' ').slice(0,190));
}

async function join(page,seen,base,{reload=false,legacy=false}={}){
  const url=new URL(origin);url.searchParams.set('room',room);url.searchParams.set('review','1');
  if(legacy)url.searchParams.set('avatar','legacy');
  else url.searchParams.set('appearance',JSON.stringify(profile[base]));
  seen.id=null;const start=Date.now();
  if(reload)await page.reload({waitUntil:'domcontentloaded'});else await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'进入乐园',exact:true}).waitFor({timeout:420000});
  await page.locator('#player-name').fill(base==='male'?'男游客·测试':base==='female'?'女游客·测试':'旧游客·测试');
  result.timings[base+(reload?'-reload':'')+'-ready']=(Date.now()-start)/1000;
  await page.locator('#enter').click();
  await page.locator('body.playing').waitFor({timeout:55000});
  await wait(()=>seen.id&&seen.players.has(seen.id));
  result.timings[base+(reload?'-reload':'')+'-in-room']=(Date.now()-start)/1000;
  save();
}

async function roster(page){return page.evaluate(()=>window.worldV1Review.characterCandidates());}
async function measure(page,label){
  const frames=await page.evaluate(()=>new Promise(resolve=>{
    const values=[];
    let last,start;
    const frame=time=>{
      start??=time;if(last!==undefined)values.push(Math.round((time-last)*100)/100);last=time;
      if(time-start<3500)requestAnimationFrame(frame);else{
        const {renderer}=window.worldV1Review.stage;
        const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
        const {calls,triangles}=renderer.info.render;
        const sorted=values.toSorted((a,b)=>a-b);
        resolve({frames:values.length,medianMs:sorted[Math.floor(sorted.length*.5)],p95Ms:sorted[Math.floor(sorted.length*.95)],maxMs:sorted.at(-1),drawCalls:calls,triangles,gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null});
      }
    };
    requestAnimationFrame(frame);
  }));
  result.checks[label]=frames;save();
}

async function fillRoom(page){
  const invite=await page.evaluate(()=>location.origin.replace(/^http/,'ws')+'/ws');
  const guests=await Promise.all(Array.from({length:6},(_,index)=>new Promise((resolve,reject)=>{
    const websocket=new WebSocket(invite);
    websocket.once('error',reject);
    websocket.once('open',()=>{
      const base=index%2===0?'female':'male';
      websocket.send(JSON.stringify({type:'join',room,name:'性能测试'+(index+1),appearance:{character:'char001-'+base,char001:profile[base]}}));
      resolve(websocket);
    });
  })));
  try{
    await wait(async()=> (await roster(page)).filter(row=>row.profile&&row.visible).length===8,45000);
    await measure(page,'twoBrowsersAndSixLocalPeerClients');
    await page.locator('#settings-button').click();
    await page.locator('#quality').selectOption('low');
    await page.locator('#settings .close').click();
    await delay(1000);
    await measure(page,'eightPlayersLowQuality');
    await page.locator('#settings-button').click();
    await page.locator('#quality').selectOption('medium');
    await page.locator('#settings .close').click();
  }finally{for(const guest of guests)guest.close();}
}

async function testRide(page,seen){
  await page.locator('#map-button').click();
  const destination=page.locator('button[data-destination="ride:carousel"]').last();
  const group=destination.locator('xpath=ancestor::details[1]');
  if(await group.count()&&!await group.evaluate(node=>node.open))await group.locator('summary').click();
  const before=seen.players.get(seen.id).travelEpoch;
  await destination.click();
  await wait(()=>seen.players.get(seen.id).travelEpoch!==before,45000);
  await page.locator('#game').focus();await page.keyboard.press('KeyE');
  const conversations=page.locator('#dialogue[open]');
  await conversations.waitFor({timeout:17000});
  const ride=conversations.getByRole('button',{name:/购票登乘/});
  const ticket=await ride.innerText();
  const balance=()=>page.locator('#park-wallet b').textContent().then(Number);
  const beforeBalance=await balance();await ride.click();
  await wait(()=>seen.players.get(seen.id)?.ride?.phase==='running',105000);
  result.checks.carousel={phase:seen.players.get(seen.id)?.ride?.phase,ticket,beforeBalance,runningBalance:await balance()};
  await page.screenshot({path:output('game-carousel.png')});
  await wait(()=>!seen.players.get(seen.id)?.ride,115000);
  result.checks.carousel.exit=true;
}

async function run(){
  const reply=await (await fetch(origin+'/api/world')).json();
  result.build=reply.world?.mainParkBuild;
  assert.equal(result.build,'20261204-507-CHAR001-H');
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-features=CalculateNativeWinOcclusion']});
  try{
    const [a,b]=await Promise.all([0,1].map(()=>browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1}).then(context=>context.newPage())));
    const [one,two]=[listen(a,'male'),listen(b,'female')];
    await join(a,one,'male');
    await wait(async()=> (await roster(a)).some(row=>row.profile?.base==='male'),40000);
    await delay(3500);
    await measure(a,'oneBrowserPlayer');
    await join(b,two,'female');
    await wait(async()=> (await roster(a)).filter(row=>row.profile).length===2&&(await roster(b)).filter(row=>row.profile).length===2,40000);
    assert.equal(one.room,two.room);
    const roles=await roster(a);
    assert.deepEqual(roles.find(row=>row.id===two.id).profile.shape,profile.female.shape);
    assert.equal(roles.find(row=>row.id===two.id).profile.accessory,'raven-mask');
    result.checks.twoBrowserClients=roles;
    await a.bringToFront();
    await measure(a,'twoBrowserPlayers');
    const before=two.players.get(one.id).position;
    await a.locator('#game').focus();await a.keyboard.down('KeyD');await delay(1050);await a.keyboard.up('KeyD');
    await wait(()=>{const p=two.players.get(one.id).position;return Math.hypot(p.x-before.x,p.z-before.z)>1;});
    const after=two.players.get(one.id).position;
    result.checks.peerMovementMetres=Math.hypot(after.x-before.x,after.z-before.z);
    await a.screenshot({path:output('game-two-players.png')});
    await a.locator('#settings-button').click();await a.locator('[data-host=day]').click();
    await a.locator('#settings .close').click();await delay(2200);
    await a.screenshot({path:output('game-day.png')});
    await a.locator('#game').focus();
    await a.keyboard.press('KeyV');
    await a.waitForFunction(()=>window.worldV1Review.cameraStats().firstPerson);
    result.checks.firstPerson=await a.evaluate(()=>window.worldV1Review.cameraStats().position);
    await a.screenshot({path:output('game-first-person.png')});
    await a.keyboard.press('KeyV');
    const ground=await a.evaluate(()=>window.worldV1Review.stats().self.position.y);
    await a.keyboard.press('Space');
    await wait(async()=>await a.evaluate(ground=>window.worldV1Review.stats().self.position.y>ground+.18,ground),5000);
    result.checks.jumpRaisedAboveGround=true;
    await delay(1600);
    await a.keyboard.press('KeyF');
    await wait(async()=>await a.evaluate(()=>window.worldV1Review.stats().self.mode==='fly'),7000);
    await a.keyboard.down('Space');await delay(700);await a.keyboard.up('Space');
    result.checks.broomFlight={aboveGround:await a.evaluate(ground=>window.worldV1Review.stats().self.position.y-ground,ground),palms:(await roster(a)).find(row=>row.id===one.id)?.palms};
    await a.screenshot({path:output('game-broom.png')});
    await a.keyboard.press('KeyF');await delay(2300);
    try{await fillRoom(a);}catch(error){result.checks.crowdIssue=error.message;}
    const firstId=one.id;
    await join(a,one,'male',{reload:true});
    await wait(async()=> (await roster(b)).some(row=>row.id===one.id&&row.profile?.shape?.height===.38),55000);
    assert.notEqual(firstId,one.id);assert.equal(one.room,two.room);
    result.checks.refreshKeepsProfile=true;
    save();
    try {await testRide(a,one);}catch(error){result.checks.carouselIssue=error.message;}
    await join(a,one,'legacy',{legacy:true});
    assert.equal(one.players.get(one.id).appearance.character,'visitor');
    result.checks.legacyFallback=true;
    save();
  }finally{await browser.close();}
}
run().catch(error=>{result.failure=error.message;console.error(error);process.exitCode=1;}).finally(save);
