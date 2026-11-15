async page => {
 // Run only through k3-run-seasonal-cells-ab.ps1 after the GPU/CPU window is clear.
 // This helper restores page hooks; the runner closes its unique owned session in finally.
 const origin='http://127.0.0.1:8797',marker='about:blank#K3-SEASONAL-AB-OWNED';
 const publication='5e0efd7cf5762a798d2d6253a076c547911c24c34c3365014e6a2c3a86bfde1a';
 const scenePath='/src/world-v1/scene.js',needle="id==='landscape'?instanceCellSize:64",replacement="['landscape','seasonal'].includes(id)?instanceCellSize:64";
 const baselineSceneSha='981b54fe368de8683f84ea7132703f6674e55df97a2af9413d3b0c32ba212e2d';
 const candidateSceneSha='ba04820af6ae2dba4454f726ceca4173f62cf68a45b5cb79d371cb46651a86c2';
 const expectedSources={
 "world-v1-server.mjs": "c34479f85b927ea29d41ad2f348e9d75a949059712e9c769973af08c5fed3e7a",
 "src/world-v1/client.js": "7ef2180d41170a464da7aca8f6f6815e4cf6dea85792b69d2cd79295c61c6a0e",
 "src/world-v1/motion.js": "a51eb941ee7ec81eeba8f7209806b29b9ef2ca3922164b4f824e0ddb528a1858",
 "src/world-v1/game-rules.js": "d068e47e1e9225d7502ce475fc757b7c25fbfa6459b6530c597e64f14dbdeedd",
 "src/world-v1/input-edges.js": "4df7c60c53f5cf8d6769319e8adb65a278ac9505940ff82fa9dcc6b4c3592357",
 "src/world-v1/terrain-rules.js": "808fbfb189e0a8b3f3a7a5dd4b94ac5839b03f8f89b8a2e2d4a5af6e7c27536a",
 "src/world-v1/camera-comfort.js": "d04f0815eed44fb7f1f72aa04237771cfe559039ae6a7bdf3ed270a1be1a2c25",
 "src/world-v1/chase-camera.js": "d461c237412c99744c1bcc65d3746d5aba1d2bce5c0dd7a35006de275e4b1b53",
 "src/world-v1/scene.js": "981b54fe368de8683f84ea7132703f6674e55df97a2af9413d3b0c32ba212e2d",
 "src/world-v1/model-lifetime.js": "f86cc1f9e2c622b9ef78428e91665da9632e8916ecbf44efdd2a8048a964a2fc",
 "src/world-v1/authored-transforms.js": "840ec80212671898919a3a24ba06c1bd421f8a35bd002d379f41bd606f27aee1",
 "src/world-v1/camera-raycast.js": "f96a82b0cb33eea980e27ebd01017febe85664f0d59aff434a965355e12d9f80",
 "src/world-v1/vendor/three-mesh-bvh-0.9.18/index.module.js": "bdfb3f6f69fd1a33a6c02e4ea3e24977c402335d9aba86d1b8f2853fafa7df1f",
 "src/world-v1/vendor/three-mesh-bvh-0.9.18/license.json": "abc1b4d76f1ba268866be73eb24615ca06b20fcfc01f7356b015dcb7d7a6bee3",
 "src/world-v1/vendor/three-mesh-bvh-0.9.18/provenance.json": "008000a428d9fd0d6b37786aae0591f92ec3a12f893438b51b8b11c3f1a1a5d7",
 "src/park-rendering.js": "fbc93b80319036a3813d104517dd7606220859079d674d9d0aad26c5e6127eea",
 "src/world-v1/quidditch-view-f.js": "217b83fe6b531de318ce11f7d3e775887f8a0ea70d1ef01a35f121864a57d617",
 "src/avatar.js": "361162fefcc3e9518b5740c9058a8602923380ff72f62d138d5a010274c9f1c6"
};
 // The controlled camera isolates rendering work. No player pose or clock is injected.
 const fixedView={position:[7.053960342407227,5.55658272639654,47.94360689622885],target:[7.053960342407227,5.665763662531175,42.44469068272052],quaternion:[.009926028646819334,0,0,.9999507357641688],fov:62};
 const runId=Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,9),runs=[],errors=[],consoleErrors=[],routeErrors=[],notes=[],cleanups=[];
 const sha=async bytes=>Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',typeof bytes==='string'?new TextEncoder().encode(bytes):bytes))).map(v=>v.toString(16).padStart(2,'0')).join('');
 const fail=message=>{throw Error(message);};
 let phase='guard',owned=false,activeRun=null,routeHandler=null,result;
 const onError=e=>errors.push({phase,message:e.message}),onConsole=m=>{if(m.type()==='error'&&consoleErrors.length<64)consoleErrors.push({phase,message:m.text()});};
 const onSocket=socket=>{
  if(socket.url()!==origin.replace('http:','ws:')+'/ws')return;
  const onFrame=frame=>{try{const m=JSON.parse(typeof frame.payload==='string'?frame.payload:frame.payload.toString('utf8'));if(!activeRun||!['welcome','state'].includes(m.type)||m.room!==activeRun.room)return;
   activeRun.wsMessages++;const old=activeRun.network,mine=m.type==='welcome'?m.id:old?.selfId;
   activeRun.network={receivedEpochMs:Date.now(),type:m.type,room:m.room,time:m.time,hostId:m.hostId,selfId:mine,dayMode:m.dayMode,timeMode:m.timeMode,players:m.players?.length??null,parade:m.parade?{id:m.parade.id,startAt:m.parade.startAt}:null,fireworks:m.fireworks?{id:m.fireworks.id,startAt:m.fireworks.startAt}:null,lakeShow:m.lakeShow?{id:m.lakeShow.id,startAt:m.lakeShow.startAt}:null};
   const key=JSON.stringify([m.dayMode,m.timeMode,m.parade?.id,m.fireworks?.id,m.lakeShow?.id]);if(key!==activeRun.networkKey){activeRun.networkKey=key;if(activeRun.networkTransitions.length<64)activeRun.networkTransitions.push({...activeRun.network});}
  }catch(e){if(activeRun&&activeRun.networkErrors.length<8)activeRun.networkErrors.push(e.message);}};
  socket.on('framereceived',onFrame);cleanups.push(()=>socket.off('framereceived',onFrame));
 };
 async function command(action){
  const before=activeRun.network;await page.locator('#settings-button').click();await page.locator('#host-controls button[data-host="'+action+'"]').click();await page.locator('#settings .close').click();
  if(['day','night'].includes(action))await page.waitForFunction(mode=>document.querySelector('#time-label')?.textContent.includes(mode==='day'?'白昼':'万圣夜'),action,{timeout:10000,polling:50});
  activeRun.uiCommands.push({action,requestedEpochMs:Date.now(),before,after:activeRun.network});
 }
 function assertQuiet(){const s=activeRun.network;if(!s||s.hostId!==s.selfId)fail('Unique UI room host is not established');if(s.parade||s.fireworks||s.lakeShow)fail('Actual show contaminated scenery measurement');}
 async function stableMode(mode){
  await command(mode);
  for(let attempt=0;attempt<2;attempt++){
   if(activeRun.network?.parade){await command('parade-stop');await command('day');await page.waitForTimeout(250);if(mode==='night')await command('night');}
   await page.waitForFunction(mode=>{const s=worldV1Review.stage.stats();return s.loading.length===0&&(mode==='day'?s.nightBlend<.001:s.nightBlend>.9995);},mode,{timeout:20000,polling:100});
   if(!activeRun.network?.parade)break;
  }
  assertQuiet();
 }
 async function snapshot(modeRoots){return await page.evaluate(roots=>{
  const review=worldV1Review,stage=review.stage,r=stage.renderer,s=stage.stats(),c=stage.camera;
  const actualRoots=roots.flatMap(row=>row.names.map(name=>{const n=stage.scene.getObjectByName('authored:'+row.asset)?.getObjectByName(name);let effective=!!n;for(let p=n;p;p=p.parent)if(!p.visible)effective=false;return{asset:row.asset,mode:row.mode,requestedName:name,actualName:n?.name??null,visible:n?.visible??null,effectiveVisible:n?effective:null};}));
  return{at:performance.now(),timeOrigin:performance.timeOrigin,viewport:{width:innerWidth,height:innerHeight,canvasWidth:r.domElement.width,canvasHeight:r.domElement.height,pixelRatio:r.getPixelRatio()},quality:document.querySelector('#quality')?.value,camera:{position:c.position.toArray(),quaternion:c.quaternion.toArray(),fov:c.fov,aspect:c.aspect},body:review.motionSample?.().position,nightBlend:s.nightBlend,loaded:s.loaded.toSorted(),loading:s.loading,programs:r.info.programs.length,geometries:r.info.memory.geometries,textures:r.info.memory.textures,postprocessing:s.postprocessing,visibleLightSlots:s.visibleLightSlots,activePointLights:s.activePointLights,activeLandmarkLights:s.activeLandmarkLights,shadowAnchorGame:s.shadowAnchorGame,atmosphere:s.atmosphere,actualRoots,spatialInstances:s.renderWork.spatialInstances,reflection:s.renderWork.reflection,heap:performance.memory?{usedJSHeapSize:performance.memory.usedJSHeapSize,totalJSHeapSize:performance.memory.totalJSHeapSize,jsHeapSizeLimit:performance.memory.jsHeapSizeLimit}:null};
 },modeRoots);}
 async function measure(){return await page.evaluate(async()=>{
  const stage=worldV1Review.stage,renderer=stage.renderer,original=stage.render;if(window.k3SeasonalABMeter?.active)throw Error('Another meter is active');
  const limits={warmFrames:90,warmMinMs:2000,measureFrames:120,measureMinMs:3000,maxTotalMs:30000,maxSamples:4096};
  const state=window.k3SeasonalABMeter={active:true,restored:false,stop:null},startedAt=performance.now(),frames=[],rafs=[],renderErrors=[];
  let warmFrames=0,warmAt=null,measureAt=null,lastRaf=null,rafId=null,timer,done=false,droppedFrames=0,droppedRafs=0;
  let resolve;const promise=new Promise(r=>resolve=r);
  const quantiles=values=>{if(!values.length)return null;const a=values.toSorted((a,b)=>a-b),q=p=>a[Math.min(a.length-1,Math.floor((a.length-1)*p))];return{count:a.length,min:a[0],mean:a.reduce((s,v)=>s+v,0)/a.length,p50:q(.5),p95:q(.95),p99:q(.99),max:a.at(-1)};};
  function stop(reason){if(done)return;done=true;clearTimeout(timer);if(rafId!=null)cancelAnimationFrame(rafId);stage.render=original;state.active=false;state.restored=stage.render===original;const finishedAt=performance.now();
   resolve({completed:reason==='complete'&&state.restored&&!droppedFrames&&!droppedRafs&&!renderErrors.length,reason,startedAt,warmAt,measureAt,finishedAt,warmFrames,limits,frames,rafs,droppedFrames,droppedRafs,renderErrors,restored:state.restored,summary:{stageRenderCpuMs:quantiles(frames.map(f=>f.submitCpuMs)),wrapperBookkeepingMs:quantiles(frames.map(f=>f.bookkeepingMs)),rafIntervalMs:quantiles(rafs.map(f=>f.intervalMs).filter(v=>v!==null)),renderCalls:quantiles(frames.map(f=>f.calls)),submittedTriangles:quantiles(frames.map(f=>f.triangles)),programCounts:[...new Set(frames.map(f=>f.programs))],measureDurationMs:measureAt===null?null:finishedAt-measureAt},scope:'One lightweight complete-stage.render CPU wrapper, plus independent native RAF timestamps. No per-draw instrumentation, stage.stats polling, screenshots, GL sync, extra renderer.render or GPU timer queries inside measured window.'});
  }
  function render(...args){const begin=performance.now();let returned;try{returned=Reflect.apply(original,this,args);return returned;}catch(error){renderErrors.push(error.message);throw error;}finally{const end=performance.now();
   if(warmAt===null){warmFrames++;if(warmFrames>=limits.warmFrames&&end-startedAt>=limits.warmMinMs){warmAt=end;measureAt=performance.now();lastRaf=null;}}
   else{const camera=stage.camera,row={sampleAt:end,submitCpuMs:end-begin,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,programs:renderer.info.programs.length,cameraPosition:camera.position.toArray(),cameraQuaternion:camera.quaternion.toArray(),bookkeepingMs:0};row.bookkeepingMs=performance.now()-end;if(frames.length<limits.maxSamples)frames.push(row);else droppedFrames++;if(returned&&typeof returned.then==='function')renderErrors.push('Asynchronous stage.render is unsupported');if(frames.length>=limits.measureFrames&&end-measureAt>=limits.measureMinMs)stop('complete');}
  }}
  function tick(requestedTime){if(done)return;const at=performance.now();if(warmAt!==null){if(rafs.length<limits.maxSamples)rafs.push({sampleAt:at,requestedTime,intervalMs:lastRaf===null?null:requestedTime-lastRaf});else droppedRafs++;lastRaf=requestedTime;}rafId=requestAnimationFrame(tick);}
  stage.render=render;state.stop=stop;rafId=requestAnimationFrame(tick);timer=setTimeout(()=>stop('timeout; warm/measurement requirements not satisfied'),limits.maxTotalMs);
  return await promise;
 });}
 try{
  if(page.url()!==marker)fail('Create a fresh owned K3 seasonal A/B session at the exact marker; existing sessions are forbidden.');owned=true;
  page.on('pageerror',onError);page.on('console',onConsole);page.on('websocket',onSocket);await page.setViewportSize({width:1280,height:720});
  for(const [index,variant] of ['A','B','A','B'].entries()){
   const label=variant+(Math.floor(index/2)+1);phase=label+':setup';activeRun={index:index+1,label,variant,room:'K3_SEASONAL_'+runId+'_'+index,network:null,networkKey:null,networkTransitions:[],networkErrors:[],wsMessages:0,uiCommands:[],sceneRequests:[],phases:[]};runs.push(activeRun);
   const response=await page.request.get(origin+'/api/world');let api;try{if(response.status()!==200)fail('Private API response is not200');api=await response.json();}finally{await response.dispose();}
   const pins=api.world?.performanceFixesK3?.sourceSha256;if(api.world?.build!=='20261115K3'||Object.keys(pins??{}).length!==18||Object.entries(expectedSources).some(([p,h])=>pins[p]!==h))fail('Private5e0e18-source baseline changed');
   activeRun.advertisedSources=pins;activeRun.assetManifestSignature=await sha(JSON.stringify(api.world.assets));if(index&&activeRun.assetManifestSignature!==runs[0].assetManifestSignature)fail('Asset manifest changed across variants');
   const modeRoots=Object.entries(api.world).flatMap(([asset,d])=>d&&typeof d==='object'?['day','night'].filter(m=>Array.isArray(d[m+'Nodes'])).map(mode=>({asset,mode,names:d[mode+'Nodes']})):[]);
   routeHandler=async route=>{let upstream;try{
    const request=route.request(),url=new URL(request.url());if(url.origin!==origin||url.pathname!==scenePath)return await route.continue();const headers={...request.headers(),'accept-encoding':'identity','cache-control':'no-cache'};delete headers['if-none-match'];delete headers['if-modified-since'];
    upstream=await route.fetch({headers});if(upstream.status()!==200)throw Error('Scene upstream is not200');const bytes=await upstream.body(),text=bytes.toString('utf8'),originalSha=await sha(bytes),count=text.split(needle).length-1;
    if(originalSha!==baselineSceneSha||count!==1||!text.includes('instanceCellSize=96'))throw Error('Scene source/one-match/default96 guard failed');const served=variant==='B'?text.replace(needle,replacement):text,servedSha=await sha(served);if(servedSha!==(variant==='B'?candidateSceneSha:baselineSceneSha))throw Error('Served overlay hash mismatch');
    const responseHeaders={...upstream.headers()};for(const key of['content-length','content-encoding','etag','last-modified'])delete responseHeaders[key];responseHeaders['content-type']='text/javascript; charset=utf-8';
    activeRun.sceneRequests.push({url:request.url(),upstreamSha256:originalSha,servedSha256:servedSha,replacements:variant==='B'?1:0});await route.fulfill({status:200,headers:responseHeaders,body:Buffer.from(served,'utf8')});
   }catch(error){routeErrors.push({phase,message:error.message});await route.abort('failed').catch(()=>{});}finally{await upstream?.dispose().catch(()=>{});}};
   await page.route(origin+scenePath+'*',routeHandler);
   const navigation=await page.goto(origin+'/public/world-v1.html?room='+activeRun.room+'&review=1',{waitUntil:'domcontentloaded'});if(navigation?.status()!==200)fail('HTML did not load200');activeRun.htmlSha256=await sha(await navigation.body());if(index&&activeRun.htmlSha256!==runs[0].htmlSha256)fail('HTML changed across variants');
   await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:90000});if(routeErrors.length||activeRun.sceneRequests.length!==1)fail('Scene overlay guard failed or scene request count is not1');
   await page.locator('#player-name').fill('分组A/B独立房主');await page.locator('#enter').click();await page.waitForFunction(()=>worldV1Review.stats().playing,null,{timeout:15000});await page.waitForFunction(()=>document.querySelector('#host-controls')?.hidden===false,null,{timeout:10000});
   if(await page.evaluate(()=>worldV1Review.stats().controls.firstPerson))await page.locator('#view-button').click();
   await page.evaluate(view=>worldV1Review.setCamera(view.position,view.target),fixedView);
   for(const mode of ['day','night']){
    phase=label+':'+mode;await stableMode(mode);const before=await snapshot(modeRoots);if(before.quality!=='medium'||before.viewport.width!==1280||before.viewport.height!==720||before.viewport.canvasWidth!==1280||before.viewport.canvasHeight!==720||Math.abs(before.camera.fov-fixedView.fov)>.0001)fail('Quality/view contract differs; no quality setting was changed');
    const measured=await measure(),after=await snapshot(modeRoots),maxPositionError=Math.max(0,...measured.frames.map(f=>Math.hypot(...f.cameraPosition.map((v,i)=>v-fixedView.position[i])))),maxRotationError=Math.max(0,...measured.frames.map(f=>2*Math.acos(Math.min(1,Math.abs(f.cameraQuaternion.reduce((s,v,i)=>s+v*fixedView.quaternion[i],0))))));
    const observation={mode,before,measured,after,network:activeRun.network,viewCheck:{maxPositionError,maxRotationError}};activeRun.phases.push(observation);assertQuiet();if(!measured.completed)fail('Measurement incomplete: '+measured.reason);if(maxPositionError>1e-6||maxRotationError>1e-6)fail('Actual measured camera did not match the fixed reference');
    const screenshot='output/playwright/K3-seasonal-ab-'+runId+'-'+(index+1)+variant+'-'+mode+'.png';observation.screenshot={path:screenshot,beforeEpochMs:Date.now()};await page.screenshot({path:screenshot,timeout:15000});observation.screenshot.afterEpochMs=Date.now();
   }
   activeRun.completed=true;await page.evaluate(()=>worldV1Review.clearCamera());await page.goto('about:blank');await page.unroute(origin+scenePath+'*',routeHandler);routeHandler=null;
  }
  if(errors.length||consoleErrors.length||routeErrors.length)fail('Browser/route errors retained; this is not a clean completed comparison');
  result={completed:runs.length===4&&runs.every(r=>r.completed)};
 }catch(error){result={completed:false,failedPhase:phase,error:error.message};}
 finally{
  if(owned){await page.evaluate(()=>{window.k3SeasonalABMeter?.stop?.('finally cleanup');window.worldV1Review?.clearCamera?.();}).catch(error=>notes.push({type:'meter-cleanup',message:error.message}));if(activeRun?.network?.parade&&page.url().startsWith(origin+'/')){try{await command('parade-stop');await command('day');}catch(error){notes.push({type:'owned-parade-ui-cleanup',message:error.message});}}if(routeHandler)await page.unroute(origin+scenePath+'*',routeHandler).catch(error=>notes.push({type:'route-cleanup',message:error.message}));await page.goto('about:blank').catch(error=>notes.push({type:'leave',message:error.message}));}
  for(const cleanup of cleanups)cleanup();page.off('pageerror',onError);page.off('console',onConsole);page.off('websocket',onSocket);
  result={...result,runId,origin,baselinePublication:publication,expectedSources,baselineSceneSha256:baselineSceneSha,candidateSceneSha256:candidateSceneSha,overlay:{needle,replacement,expectedMatches:1,landscapeCellSize:96,seasonalBaselineCellSize:64,seasonalCandidateCellSize:96,serverSourceEdited:false},fixedView,runs,errors,consoleErrors,routeErrors,notes,qaLeft:owned&&page.url()==='about:blank',browserClose:'The accompanying runner closes its unique owned CLI session in finally, including helper failures.',scope:'Warm A-B-A-B, each real host-controlled stable day then stable night,1280x720 medium. Complete-stage render CPU and RAF windows; no draw-level census during sampling. Exact one-line browser response overlay only.',limits:['The controlled review camera bypasses normal chase-camera work and is not a movement/camera-comfort test. Actual player root and clock are never injected.','New unique rooms, real-time NPC/ghost/action clocks, actual network/server activity and shader/driver caches are not identical snapshots. Record them; do not claim strict scene equality or universal60FPS.','Routing disables browser HTTP caching for both variants. ESM documents reload; GPU/driver and server OS caches can remain warm and drift across A1/B1/A2/B2.','The API correctly advertises unchanged frozen baseline pins; effective candidate scene SHA is separately recorded from the fulfilled browser response.','Stage timings are CPU submission, not GPU duration. RAF includes remaining loop work and small sampling overhead; screenshots occur only after sampling.','All measured samples and extreme intervals are retained, not just a ring tail; bounded-cap overflow or asynchronous stage.render invalidates a window.','Complete stage.render counters include the existing shadow/main/water/post work, as established by the source-pinned census. There is no per-pass GPU attribution in this lighter timing helper.','Automatic parade is stopped only via this owned host room UI before sampling. If a show appears during sampling, that attempt is retained as contaminated failure.'],formalPerformanceAcceptance:false};
 }
 return result;
}
