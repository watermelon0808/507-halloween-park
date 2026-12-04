const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {gunzipSync} = require('node:zlib');
const {chromium} = require(process.env.PARK_PLAYWRIGHT || 'C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright');
const WebSocket = require('ws');

const origin = new URL(process.argv[2] || 'http://127.0.0.1:9006/');
assert.equal(origin.hostname, '127.0.0.1', 'Require a local QA server');
const prefix = process.argv[3] || 'baseline';
assert.match(prefix, /^[a-z0-9-]+$/);
const protocolClients = process.argv.includes('--browser50') ? 49 : process.argv.includes('--browser5plus') ? 4 : 0;
const rosterSize = protocolClients||process.argv.includes('--solo') ? 1 : 5;
const movingPeers=protocolClients>0&&process.argv.includes('--moving-peers');
const primaryViewport=process.argv.includes('--1080')?{width:1920,height:1080}:{width:960,height:540};
const room = `QA${rosterSize}_${Date.now().toString(36)}`;
const report = {origin:origin.origin, room, runtime:null, actualBrowserTabs:rosterSize, protocolClients,primaryViewport,movingPeers,
  renderNote:'All Edge contexts share one host GPU. Median/p95 are frame intervals, including client presentation delays.',
  checks:{}, errors:[], transientRequests:[]};
const save = () => fs.writeFileSync(path.join(__dirname,`browser-${prefix}.json`), JSON.stringify(report,null,2)+'\n');
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
const distance = (a,b) => Math.hypot((a?.x??0)-(b?.x??0),(a?.z??0)-(b?.z??0));
const maxRestDrift = .22;

function wire(payload){
  try {return JSON.parse(Buffer.isBuffer(payload)&&payload[0]===31?gunzipSync(payload):payload);} catch {return null;}
}
function watch(page,label){
  const state={players:new Map(), moves:[], auth:[], received:0};
  page.on('pageerror',error=>report.errors.push({label,error:error.message}));
  page.on('crash',()=>report.errors.push({label,error:'page crashed'}));
  page.on('response',res=>{if(res.status()>=400&&!res.url().endsWith('/favicon.ico'))report.transientRequests.push({label,status:res.status(),url:res.url()});});
  page.on('websocket',ws=>{
    ws.on('framereceived',({payload})=>{
      const msg=wire(payload);if(!msg)return;
      if(msg.type==='welcome')Object.assign(state,{id:msg.selfId??msg.id,host:msg.hostId,instance:msg.roomInstanceId,server:msg.serverInstanceId});
      if(msg.type==='state'||msg.type==='welcome'){
        state.received++;
        state.count=msg.playerCount??msg.players?.length;
        for(const p of msg.players??[]){
          state.players.set(p.id,p);
          const captured=state.remoteMotion?.get(p.id);
          if(captured){captured.samples++;captured.maxMetres=Math.max(captured.maxMetres,distance(captured.position,p.position));}
          if(p.id===state.id){state.auth.push({t:performance.now(),position:{...p.position},velocity:p.velocity,mode:p.mode,lastSeq:p.lastSeq});if(state.auth.length>1400)state.auth.shift();}
        }
      }
    });
    ws.on('framesent',({payload})=>{
      const msg=wire(payload);
      if(msg?.type==='input'){
        state.moves.push({t:performance.now(),forward:msg.forward,strafe:msg.strafe,seq:msg.seq});
        if(state.moves.length>1400)state.moves.shift();
      }
    });
  });
  return state;
}

async function waitFor(check,description,timeout=18000){
  const until=Date.now()+timeout;
  while(Date.now()<until){if(await check())return;await delay(60);}
  throw Error(`Timed out waiting for ${description}`);
}

async function setup(context,index){
  await context.addInitScript(quality=>{
    localStorage.setItem('world-v1-quality',quality);
    window.__qaKeyTrace=[];
    window.addEventListener('keydown',event=>{
      if(!window.__qaTrack||!event.code.startsWith('Key'))return;
      window.__qaKeyTrace.push({code:event.code,at:performance.now(),trusted:event.isTrusted,focus:document.hasFocus(),hidden:document.hidden});
    },true);
  },index===0?'medium':'low');
  const page=await context.newPage(),state=watch(page,index);
  const url=new URL(origin);url.searchParams.set('review','1');url.searchParams.set('room',room);
  const started=Date.now();
  await page.bringToFront();
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  try{await page.getByRole('button',{name:'进入乐园',exact:true}).waitFor({timeout:75000});}
  catch(error){
    report.loadFailure={tab:index+1,status:await page.locator('#load-text').textContent({timeout:4000}).catch(()=>''),
      readyText:await page.locator('#enter').textContent({timeout:4000}).catch(()=>''), visibility:await page.evaluate(()=>({focus:document.hasFocus(),visibility:document.visibilityState})).catch(()=>null)};
    throw error;
  }
  await page.locator('#player-name').fill(`控制实测${index+1}`);
  await page.locator('#enter').click();
  await waitFor(()=>state.id&&state.players.has(state.id),`tab ${index+1} to join`);
  await page.waitForFunction(()=>window.worldV1Review?.stats().playing,null,{timeout:35000});
  return {page,state,index,entrySeconds:(Date.now()-started)/1000};
}

async function localFrameStats(page){
  return page.evaluate(()=>new Promise(resolve=>{
    const data=[];let start,last;
    function next(time){
      start??=time;
      if(last!==undefined)data.push(time-last);
      last=time;
      if(time-start<4100){requestAnimationFrame(next);return;}
      data.sort((a,b)=>a-b);
      const q=p=>Math.round(data[Math.max(0,Math.ceil(data.length*p)-1)]*10)/10;
      const stats=window.worldV1Review.stats(),renderer=window.worldV1Review.stage.renderer;
      const gl=renderer.getContext(),info=gl.getExtension('WEBGL_debug_renderer_info');
      resolve({frames:data.length,averageFps:Math.round(10*1000*data.length/(time-start))/10,medianMs:q(.5),p95Ms:q(.95),maxMs:q(1),
        crowd:stats.crowd,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
        gpu:info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):null});
    }
    requestAnimationFrame(next);
  }));
}

async function beginLocalMotionSampling(page){
  await page.evaluate(()=>{
    const start=window.worldV1Review.motionSample().position;
    window.__qaKeyTrace=[];window.__qaTrack=true;window.__qaMoveAt=null;
    function sample(now){
      if(!window.__qaTrack)return;
      const p=window.worldV1Review.motionSample().position;
      if(p&&Math.hypot(p.x-start.x,p.z-start.z)>=.035){window.__qaMoveAt=now;return;}
      requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  });
}

function position(player){return {...player.state.players.get(player.state.id).position};}

async function measureWalk(player,players,key){
  const {page,state,index}=player;
  await page.bringToFront();
  await page.locator('#game').focus();
  await delay(260);
  const before=players.map(position),id=state.id,t=performance.now();
  await beginLocalMotionSampling(page);
  await page.keyboard.down(key);
  await delay(980);
  await page.keyboard.up(key);
  await delay(410);
  const local=await page.evaluate(()=>{
    window.__qaTrack=false;
    return {event:window.__qaKeyTrace[0],firstMotionAt:window.__qaMoveAt};
  });
  const after=players.map(position);
  const drift=after.map((point,i)=>Math.round(distance(point,before[i])*1000)/1000);
  const startInput=state.moves.find(m=>m.t>=t&&(m.forward||m.strafe));
  const authMotion=state.auth.find(row=>row.t>=t&&distance(row.position,before[index])>=.035);
  const frameLatencyMs=local.event&&local.firstMotionAt!==null?Math.round(Math.max(0,local.firstMotionAt-local.event.at)*10)/10:null;
  const authoritativeMotionAfterInputMs=startInput&&authMotion?Math.round((authMotion.t-startInput.t)*10)/10:null;
  const otherInputs=players.map((p,i)=>i===index?null:p.state.moves.filter(m=>m.t>=t&&(m.forward||m.strafe)).length);
  const result={player:index+1,key,drift,otherInputs,frameLatencyMs,authoritativeMotionAfterInputMs,keyupStopped:Math.hypot(state.auth.at(-1)?.velocity?.x??0,state.auth.at(-1)?.velocity?.z??0)<.18,
    focus:local.event?.focus,identityPreserved:state.id===id};
  report.checks.walks??=[];report.checks.walks.push(result);save();
  assert.ok(result.focus,'keyboard targets focused game');
  assert.ok(result.identityPreserved,'connection identity stable');
  assert.ok(drift[index]>.40,`tab ${index+1} did not move with ${key}: ${JSON.stringify(result)}`);
  assert.ok(drift.every((delta,i)=>i===index||delta<=maxRestDrift),`key moved wrong player: ${JSON.stringify(result)}`);
  assert.ok(otherInputs.every((count,i)=>i===index||count===0),`idle tab unexpectedly sent nonzero input: ${JSON.stringify(result)}`);
  assert.ok(result.keyupStopped,'keyup stopped movement');
}

async function checkFocus(players){
  const [one,two]=players;
  await one.page.bringToFront();await one.page.locator('#game').focus();
  await one.page.keyboard.down('a');await delay(330);
  if(two)await two.page.bringToFront();
  // Headless contexts may retain focus when another tab is raised. The actual
  // window blur listener is exercised explicitly for that case.
  const nativeBlur=await one.page.evaluate(()=>!document.hasFocus());
  if(!nativeBlur)await one.page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await delay(460);
  const blurred=position(one);
  await delay(440);
  const driftOnBlur=distance(blurred,position(one));
  await one.page.keyboard.up('a');
  await one.page.bringToFront();await one.page.locator('#game').focus();
  await one.page.keyboard.press('m');
  assert.equal(await one.page.locator('#map').evaluate(dialog=>dialog.open),true);
  const before=position(one);
  await one.page.keyboard.down('d');await delay(530);await one.page.keyboard.up('d');
  const driftInMap=distance(before,position(one));
  await one.page.keyboard.press('m');
  assert.equal(await one.page.locator('#map').evaluate(dialog=>dialog.open),false);
  report.checks.focus={nativeBlur,driftOnBlur,driftInMap};save();
  assert.ok(driftOnBlur<maxRestDrift,'walking continued after window blur');
  assert.ok(driftInMap<maxRestDrift,'game moved while map was open');
  await measureWalk(one,players,'d');
}

async function checkKeyCollisions(player){
  const {page,state}=player;
  await page.bringToFront();
  await page.locator('#settings-button').click();
  await page.keyboard.press('m');
  const dialogsAfterSettingsM=await page.locator('dialog[open]').evaluateAll(dialogs=>dialogs.map(dialog=>dialog.id));
  await page.evaluate(()=>{for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();});
  await page.locator('#view-button').click();
  const choice=await page.evaluate(()=>({view:window.worldV1Review.stats().controls.firstPerson,focus:document.activeElement.id,
    start:window.worldV1Review.motionSample().position.y}));
  const beforeJump=performance.now();await page.keyboard.press('Space');
  await delay(580);
  const peak=Math.max(0,...state.auth.filter(s=>s.t>=beforeJump).map(s=>s.position.y-choice.start));
  const viewAfterSpace=await page.evaluate(()=>window.worldV1Review.stats().controls.firstPerson);
  report.checks.keyCollisions={dialogsAfterSettingsM,focusedAfterViewClick:choice.focus,viewAfterSpace,jumpPeakMetres:peak,
    modalIsolation:dialogsAfterSettingsM.length===1&&dialogsAfterSettingsM[0]==='settings',
    viewClickThenSpace:choice.focus==='game'&&viewAfterSpace===choice.view&&peak>.12};save();
  if(prefix.startsWith('fixed')){
    assert.ok(report.checks.keyCollisions.modalIsolation,'Map overlapped Settings');
    assert.ok(report.checks.keyCollisions.viewClickThenSpace,'Space did not reliably jump after a View click');
  }
}

async function checkOppositeInputs(players){
  const first=players[0],last=players.at(-1);
  const active=[first,last];
  const emulation=await Promise.all(active.map(({page})=>page.context().newCDPSession(page)));
  try{
    for(const session of emulation)await session.send('Emulation.setFocusEmulationEnabled',{enabled:true});
    for(const player of active){await player.page.bringToFront();await player.page.locator('#game').focus();}
    await delay(280);
    const start=players.map(position);
    await Promise.all([first.page.keyboard.down('w'),last.page.keyboard.down('s')]);
    await delay(800);
    await Promise.all([first.page.keyboard.up('w'),last.page.keyboard.up('s')]);
    await delay(350);
    const end=players.map(position),difference=end.map((p,i)=>({x:p.x-start[i].x,z:p.z-start[i].z}));
    const a=difference[0],b=difference.at(-1);
    const dot=a.x*b.x+a.z*b.z;
    report.checks.simultaneousOppositeInputs={focusEmulated:true,differences:difference,dot};save();
    assert.ok(dot<-.25,'two independent browsers did not retain opposite walking directions');
    assert.ok(difference.slice(1,-1).every(p=>Math.hypot(p.x,p.z)<maxRestDrift),'simultaneous inputs moved unrelated players');
  }finally{
    for(const session of emulation){await session.send('Emulation.setFocusEmulationEnabled',{enabled:false}).catch(()=>{});await session.detach().catch(()=>{});}
  }
}

async function checkTurn(player){
  const {page,state}=player;
  await page.bringToFront();await page.locator('#game').focus();
  const before=await page.evaluate(()=>window.worldV1Review.stats().controls.yaw);
  const t=performance.now();
  await page.keyboard.down('ArrowRight');await delay(3200);await page.keyboard.up('ArrowRight');
  const span=performance.now()-t;
  const result=await page.evaluate(()=>({yaw:window.worldV1Review.stats().controls.yaw,connected:window.worldV1Review.stats().session.connected}));
  const placed=state.moves.filter(row=>row.t>=t).map(row=>row.t);
  let peakPerSecond=0;for(let left=0,right=0;right<placed.length;right++){
    while(placed[right]-placed[left]>=1000)left++;
    peakPerSecond=Math.max(peakPerSecond,right-left+1);
  }
  report.checks.turn={span,packets:placed.length,peakPerSecond,angularDifference:Math.abs(Math.atan2(Math.sin(result.yaw-before),Math.cos(result.yaw-before))),connected:result.connected};save();
  if(prefix.startsWith('fixed'))assert.ok(peakPerSecond<=25&&result.connected,'held turn overloaded the connection');
}

async function protocolPeer(i){
  const url=new URL('/ws',origin);url.protocol='ws:';
  const ws=new WebSocket(url);
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error(`protocol peer ${i} timed out`)),20000);
    const stop=error=>{clearTimeout(timer);reject(error);};
    ws.on('error',stop);
    ws.on('open',()=>ws.send(JSON.stringify({type:'join',aoi:1,room,name:`压力同伴${i}`})));
    ws.on('message',payload=>{
      const m=wire(payload);
      if(m?.type==='welcome'){clearTimeout(timer);resolve({ws,id:m.id});}
      else if(m?.type==='notice')stop(Error(`peer ${i}: ${m.message}`));
    });
  });
}

function moveProtocolPeers(peers){
  const start=performance.now();let seq=0;
  return setInterval(()=>{
    seq++;
    const elapsed=performance.now()-start;
    for(const [i,{ws}] of peers.entries()){
      if(ws.readyState!==WebSocket.OPEN)continue;
      const phase=Math.floor((elapsed+i*137)/950)%4;
      const strafe=phase===0?.32:phase===2?-.32:0,forward=phase===1?.32:phase===3?-.32:0;
      ws.send(JSON.stringify({type:'input',seq,controlAt:elapsed/1000,forward,strafe,lift:0,yaw:0,pitch:0,sprint:false}));
    }
  },50);
}

(async()=>{
  report.runtime=(await (await fetch(new URL('/api/world',origin))).json()).world.mainParkBuild;
  save();
  const options={channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11','--disable-features=CalculateNativeWinOcclusion']};
  const browsers=[await chromium.launch(options)],peers=[];
  let movementTimer;
  try {
    const players=[];
    for(let i=0;i<rosterSize;i++){
      if(i===3)browsers.push(await chromium.launch(options));
      const viewport=i===0?primaryViewport:{width:680,height:420};
      const context=await browsers.at(-1).newContext({viewport,deviceScaleFactor:1});
      players.push(await setup(context,i));
      report.checks.joined=players.map(({state,entrySeconds})=>({id:state.id,host:state.host,roomInstanceId:state.instance,entrySeconds}));save();
    }
    const [first]=players;
    await first.page.bringToFront();
    await delay(3200);
    if(rosterSize===1){
      report.checks.unloaded=await localFrameStats(first.page);save();
      for(let start=0;start<protocolClients;start+=7)peers.push(...await Promise.all(Array.from({length:Math.min(7,protocolClients-start)},(_,i)=>protocolPeer(start+i+1))));
      await waitFor(()=>first.state.count===protocolClients+1,`${protocolClients+1} members in browser roster`);
      if(movingPeers){
        await waitFor(()=>peers.every(({id})=>first.state.players.get(id)?.position),'all protocol peers have initial authority positions');
        first.state.remoteMotion=new Map(peers.map(({id})=>[id,{position:{...first.state.players.get(id).position},samples:0,maxMetres:0}]));
        movementTimer=moveProtocolPeers(peers);
      }
    }else{
      await waitFor(()=>players.every(({state})=>state.count===5),'all five live browsers seeing the room roster');
      assert.equal(new Set(players.map(({state})=>state.id)).size,5);
      assert.equal(new Set(players.map(({state})=>state.instance)).size,1);
      assert.ok(players.every(({state})=>state.host===first.state.id));
      report.checks.isolatedSessionIds=true;
    }
    report.checks.roomCount=first.state.count;
    report.checks.loaded=await localFrameStats(first.page);save();
    if(movingPeers){
      const rows=[...first.state.remoteMotion.values()];
      const samples=rows.map(row=>row.samples).sort((a,b)=>a-b);
      report.checks.protocolMovement={sentPeers:peers.length,observedMovingPeers:rows.filter(row=>row.maxMetres>.15).length,
        minSamples:samples[0],medianSamples:samples[Math.floor(samples.length/2)],maxSamples:samples.at(-1),maxDistance:Math.max(...rows.map(row=>row.maxMetres))};
      first.state.remoteMotion=null;save();
      assert.ok(report.checks.protocolMovement.observedMovingPeers>=protocolClients*.8,'moving remote clients were not reflected in live server snapshots');
    }
    for(const player of players)await measureWalk(player,players,player.index%2?'a':'d');
    if(rosterSize>1)await checkOppositeInputs(players);
    await checkFocus(players);
    await checkKeyCollisions(first);
    await checkTurn(first);
    assert.deepEqual(report.errors,[]);
  } finally {
    clearInterval(movementTimer);
    for(const {ws} of peers)ws.close();
    await Promise.all(browsers.map(browser=>browser.close()));save();
  }
})().catch(error=>{report.failure=error.stack??String(error);save();console.error(error);process.exitCode=1;});
