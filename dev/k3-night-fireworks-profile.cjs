async page=>{
 // Invoke only with the existing, agent-owned K3-CANVAS-QA headless session:
 // Playwright.cmd -s=K3-CANVAS-QA run-code --filename dev/k3-night-fireworks-profile.cjs
 // This helper creates no Node listener, imports no Node modules into the VM,
 // does not attach user Chrome and does not change runtime files or clocks.
 const origin='http://127.0.0.1:8797',runId=Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,10),room='K3NF_'+runId;
 const hostURL=origin+'/__k3_qa_host?run='+runId,errors=[],consoleErrors=[],notes=[],phaseResults=[],cpuProfiles=[];
 let hostPage=null,hostNavigation=null,gameNavigation=null,cdp=null,activeProfile=null,phase='setup',sourceMetadata=null,fixedView=null,browserSamples=null;
 const onError=e=>errors.push({phase,message:e.message});
 const onConsole=m=>{if(m.type()==='error'&&consoleErrors.length<64)consoleErrors.push({phase,message:m.text()});};
 const fail=message=>{throw new Error(message);};
 const hostState=()=>hostPage.evaluate(()=>structuredClone(window.k3Host.latest));
 const hostCommand=async action=>{
  const command=await hostPage.evaluate(action=>{
   const p=window.k3Host;if(p.socket.readyState!==WebSocket.OPEN)throw Error('QA host socket is not open');
   const before=p.messages;p.socket.send(JSON.stringify({type:'host',action}));return{action,before,requestedEpochMs:Date.now()};
  },action);
  await hostPage.waitForFunction(({action,before})=>{
   const h=window.k3Host,s=h.latest;if(!s||h.messages<=before)return false;
   return action==='fireworks'?s.fireworks?.id?.startsWith('host:'):s.timeMode===action&&s.dayMode===action;
  },command,{timeout:8000,polling:25});
  return{...command,acknowledgedEpochMs:Date.now(),state:await hostState()};
 };
 const beginProfile=async name=>{
  if(!['night-first-no-fireworks','fireworks-alone'].includes(name))return;
  try{await cdp.send('Profiler.start');activeProfile=name;}
  catch(error){notes.push({phase:name,type:'profiler-start-error',message:error.message});}
 };
 const endProfile=async()=>{
  if(!activeProfile)return;const name=activeProfile;activeProfile=null;
  try{
   const {profile}=await cdp.send('Profiler.stop');cpuProfiles.push({phase:name,samplingIntervalMicroseconds:1000,profile});
  }catch(error){notes.push({phase:name,type:'profiler-stop-error',message:error.message});}
 };
 const cleanNightWindow=async()=>{
  const s=await hostState(),hour=new Date((s.time+8*3600)*1000).getUTCHours();
  if(s.fireworks)fail('Existing fireworks would contaminate isolated night; rerun outside the automatic show.');
  if(hour>=20||hour<6){if(s.time%3600<90)fail('Within the real hourly-fireworks eligibility window; isolated night cannot be claimed. Retry after second90 without changing clocks.');}
 };
 const collectPhase=async(name,milliseconds,action,{noFireworks=false}={})=>{
  phase=name;if(noFireworks)await cleanNightWindow();await beginProfile(name);
  const marker=await page.evaluate(name=>{
   const p=window.k3NightProbe;p.phase=name;const marker={phase:name,at:performance.now(),epochMs:Date.now()};p.phaseMarkers.push(marker);worldV1Review.cpu.reset();return marker;
  },name);
  let command=null;
  try{
   if(action)command=await hostCommand(action);
   const started=Date.now(),end=started+milliseconds;
   while(Date.now()<end){
    await page.waitForTimeout(Math.max(0,Math.min(500,end-Date.now())));
    if(noFireworks&&(await hostState()).fireworks)fail('An automatic fireworks show entered the isolated-night phase.');
   }
   const observation=await page.evaluate(()=>{
    const s=worldV1Review.stage.stats(),m=worldV1Review.motionSample?.();
    return{sampleAt:performance.now(),nightBlend:s.nightBlend,loaded:s.loaded,loading:s.loading,programs:worldV1Review.stage.renderer.info.programs.length,position:m?.position,cpu:worldV1Review.cpu.stats().timing,timeLabel:document.querySelector('#time-label')?.textContent};
   });
   phaseResults.push({name,milliseconds,marker,command,observation,hostAtEnd:await hostState(),completed:true});
  }catch(error){phaseResults.push({name,milliseconds,marker,command,completed:false,error:error.message,hostAtEnd:await hostState().catch(()=>null)});throw error;}
  finally{await endProfile();}
 };
 page.on('pageerror',onError);page.on('console',onConsole);
 let result;
 try{
  const initialURL=page.url();
  if(initialURL!=='about:blank'&&!initialURL.startsWith('about:blank#')&&!initialURL.startsWith(origin+'/'))fail('Use only the owned K3-CANVAS-QA private-page session, never a user browser tab.');
  if(page.context().browser()?.browserType().name()!=='chromium')fail('Chromium owned QA context required for the page-scoped CDP profile.');
  await page.setViewportSize({width:1280,height:720});
  hostPage=await page.context().newPage();
  hostPage.on('pageerror',e=>errors.push({phase,source:'lightweight-host',message:e.message}));
  hostPage.on('console',m=>{
   if(m.type()!=='error')return;const entry={phase,source:'lightweight-host',message:m.text(),url:m.location().url};
   if(entry.url===hostURL&&/\b404\b/.test(entry.message))notes.push({...entry,type:'expected-real-404-host-document'});
   else if(consoleErrors.length<64)consoleErrors.push(entry);
  });
  hostPage.on('websocket',socket=>socket.on('socketerror',message=>notes.push({phase,source:'lightweight-host',type:'websocket-socketerror',url:socket.url(),message})));
  // A synthetic route.fulfill document can be classified differently by
  // Chromium Local Network Access and block ws://loopback. A real same-origin
  // network navigation establishes the actual loopback address space. The
  // private server returns a plain404 for this unique path: no Three or game
  // JS runs, no endpoint/file is added, and no browser permission is bypassed.
  const hostResponse=await hostPage.goto(hostURL,{waitUntil:'domcontentloaded'});
  const hostHeaders=hostResponse?.headers()??{};
  hostNavigation={url:hostURL,status:hostResponse?.status(),serverAddress:await hostResponse?.serverAddr().catch(()=>null),contentType:hostHeaders['content-type']??null,contentSecurityPolicy:hostHeaders['content-security-policy']??null,actualNetworkDocument:true,syntheticRouteFulfilled:false};
  if(hostNavigation.status!==404)fail('Expected the existing private server plain404 QA document; refusing an unexpected host page.');
  await hostPage.evaluate(()=>{document.title='K3 diagnostic host socket only';document.body.textContent='Private QA WebSocket host; no game renderer.';});
  await hostPage.evaluate(async({room,origin})=>{
   const h=window.k3Host={messages:0,latest:null,errors:[],observations:[],socket:null,socketEvents:[],document:{origin:location.origin,url:location.href,secureContext:isSecureContext}};
   const socket=h.socket=new WebSocket(origin.replace('http:','ws:')+'/ws');
   await new Promise((resolve,reject)=>{
    socket.onopen=()=>{h.socketEvents.push({type:'open',epochMs:Date.now(),url:socket.url});resolve();};
    socket.onerror=()=>{const event={type:'error',epochMs:Date.now(),url:socket.url,readyState:socket.readyState};h.socketEvents.push(event);h.errors.push(event);reject(Error('Private QA host connection failed; inspect lightweight-host console/socketEvents and hostNavigation.'));};
    socket.onclose=e=>h.socketEvents.push({type:'close',epochMs:Date.now(),code:e.code,reason:e.reason,wasClean:e.wasClean});
   });
   socket.onmessage=event=>{
    try{
     const m=JSON.parse(event.data);if(m.type==='notice')h.errors.push({epochMs:Date.now(),message:m.message});
     if(m.type==='welcome'){h.id=m.id;socket.send(JSON.stringify({type:'host',action:'day'}));}
     if(m.type==='welcome'||m.type==='state'){
      h.messages++;h.latest={receivedEpochMs:Date.now(),type:m.type,time:m.time,hostId:m.hostId,id:h.id,room:m.room,dayMode:m.dayMode,timeMode:m.timeMode,fireworks:m.fireworks,parade:m.parade?{id:m.parade.id,startAt:m.parade.startAt}:null,lakeShow:m.lakeShow,players:(m.players||[]).map(p=>({id:p.id,name:p.name,position:p.position}))};
      const key=[m.dayMode,m.timeMode,m.fireworks?.id,m.parade?.id,m.lakeShow?.id].join('|');if(key!==h.lastKey){h.lastKey=key;h.observations.push(structuredClone(h.latest));}
     }
    }catch(error){h.errors.push({epochMs:Date.now(),message:error.message});}
   };
   socket.send(JSON.stringify({type:'join',room,name:'灯光诊断房主'}));
  },{room,origin});
  await hostPage.waitForFunction(()=>{const s=k3Host.latest;return s?.id&&s.hostId===s.id&&s.timeMode==='day'&&s.dayMode==='day';},null,{timeout:12000,polling:25});
  if((await hostState()).fireworks)fail('Automatic fireworks already exist in the new room; do not call this an isolated run.');
  const response=await page.request.get(origin+'/api/world');
  try{const config=await response.json();sourceMetadata={build:config.world?.build,performanceFixesK3:config.world?.performanceFixesK3??null,serverTime:config.serverTime};}
  finally{await response.dispose();}
  const gameResponse=await page.goto(origin+'/public/world-v1.html?room='+room+'&review=1',{waitUntil:'domcontentloaded'});
  const gameHeaders=gameResponse?.headers()??{};gameNavigation={url:page.url(),status:gameResponse?.status(),serverAddress:await gameResponse?.serverAddr().catch(()=>null),contentType:gameHeaders['content-type']??null,contentSecurityPolicy:gameHeaders['content-security-policy']??null};
  await page.bringToFront();
  await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:90000});
  await page.locator('#player-name').fill('日夜烟花诊断游客');await page.locator('#enter').click();
  await page.waitForFunction(()=>worldV1Review.stats().playing,null,{timeout:12000});await page.locator('#game').focus();
  await page.evaluate(()=>{if(typeof worldV1Review.cpu?.stats!=='function'||typeof worldV1Review.cpu?.reset!=='function')throw Error('Required read-only review CPU stats/reset contract unavailable');});
  await hostPage.waitForFunction(()=>k3Host.latest.players.length===2,null,{timeout:8000});
  // Actual controls only. No player position, mode, simulation or clock injection.
  await page.keyboard.down('w');await page.keyboard.down('Shift');
  try{await page.waitForFunction(()=>worldV1Review.motionSample().position.z<=43,null,{timeout:8000,polling:25});}
  finally{await page.keyboard.up('w');await page.keyboard.up('Shift');}
  await page.waitForTimeout(450);await page.keyboard.down('d');await page.keyboard.down('Shift');
  try{await page.waitForFunction(()=>worldV1Review.motionSample().position.x>=5.5,null,{timeout:4000,polling:25});}
  finally{await page.keyboard.up('d');await page.keyboard.up('Shift');}
  await page.waitForTimeout(1000);
  fixedView=await page.evaluate(()=>{
   const c=worldV1Review.stage.camera,position=c.position.toArray(),target=c.position.clone().add(c.getWorldDirection(c.position.clone()).multiplyScalar(40)).toArray(),body=worldV1Review.motionSample().position;
   worldV1Review.setCamera(position,target);return{position,target,body,renderOnly:true,source:'Frozen from actual third-person camera after real WASD travel; body is not relocated.'};
  });
  await page.evaluate(()=>{
   const p=window.k3NightProbe={running:true,phase:'pre-phase',frames:[],states:[],phaseMarkers:[],longTasks:[],longAnimationFrames:[],observerErrors:[],observers:[],programObservations:[],programCache:new Map()};
   const renderer=worldV1Review.stage.renderer,gl=renderer.getContext();
   p.gpu={userAgent:navigator.userAgent,version:gl.getParameter(gl.VERSION),shadingLanguage:gl.getParameter(gl.SHADING_LANGUAGE_VERSION)};
   const debug=gl.getExtension('WEBGL_debug_renderer_info');if(debug)p.gpu.renderer=gl.getParameter(debug.UNMASKED_RENDERER_WEBGL);
   p.observePrograms=()=>{
    const newlyObservedIds=[];
    for(const program of renderer.info.programs)if(!p.programCache.has(program.program)){
     newlyObservedIds.push(program.id);const record={id:program.id,firstObservedAt:performance.now(),phase:p.phase};p.programCache.set(program.program,record);p.programObservations.push(record);
    }
    return{count:renderer.info.programs.length,known:p.programCache.size,newlyObservedIds,policy:'CPU-side renderer program count/IDs only. No GL status queries in the measurement window.'};
   };
   p.supportedEntryTypes=PerformanceObserver.supportedEntryTypes||[];
   for(const type of['longtask','long-animation-frame'])if(p.supportedEntryTypes.includes(type)){
    try{
     const observer=new PerformanceObserver(list=>{for(const e of list.getEntries()){
      const marker=p.phaseMarkers.filter(m=>m.at<=e.startTime).at(-1),record={name:e.name,startTime:e.startTime,duration:e.duration,phaseAtStart:marker?.phase??'pre-phase',phaseAtObservation:p.phase,observedAt:performance.now()};
      if(type==='long-animation-frame'){record.blockingDuration=e.blockingDuration;record.renderStart=e.renderStart;record.styleAndLayoutStart=e.styleAndLayoutStart;record.scripts=(e.scripts||[]).slice(0,16).map(s=>({sourceURL:s.sourceURL,sourceFunctionName:s.sourceFunctionName,sourceCharPosition:s.sourceCharPosition,invoker:s.invoker,invokerType:s.invokerType,executionStart:s.executionStart,duration:s.duration,pauseDuration:s.pauseDuration,forcedStyleAndLayoutDuration:s.forcedStyleAndLayoutDuration}));p.longAnimationFrames.push(record);}else p.longTasks.push(record);
     }});observer.observe({type,buffered:false});p.observers.push(observer);
    }catch(error){p.observerErrors.push({type,message:error.message});}
   }
   let previousStateAt=-Infinity;
   const frame=rafAt=>{
    if(!p.running)return;const sampleAt=performance.now(),start=sampleAt;
    p.frames.push({rafAt,sampleAt,epochMs:Date.now(),phase:p.phase,programs:renderer.info.programs.length,heapUsed:performance.memory?.usedJSHeapSize??null,timeLabel:document.querySelector('#time-label')?.textContent});
    if(sampleAt-previousStateAt>=200){previousStateAt=sampleAt;const s=worldV1Review.stage.stats(),cpu=worldV1Review.cpu.stats();p.states.push({sampleAt,phase:p.phase,nightBlend:s.nightBlend,loaded:s.loaded,loading:s.loading,calls:s.calls,triangles:s.triangles,cpu:cpu.timing,programs:p.observePrograms(),heap:performance.memory?{used:performance.memory.usedJSHeapSize,total:performance.memory.totalJSHeapSize,limit:performance.memory.jsHeapSizeLimit}:null,observationWorkMs:performance.now()-start});}
    requestAnimationFrame(frame);
   };
   p.stop=()=>{p.running=false;for(const observer of p.observers)observer.disconnect();};requestAnimationFrame(frame);
  });
  cdp=await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:1000});
  await collectPhase('day-baseline',5000,null);
  await collectPhase('night-first-no-fireworks',5500,'night',{noFireworks:true});
  await collectPhase('day-return',4500,'day');
  await collectPhase('night-repeat-no-fireworks',5500,'night',{noFireworks:true});
  await collectPhase('fireworks-alone',12000,'fireworks');
  result={completed:true};
 }catch(error){result={completed:false,error:error.message,failedPhase:phase};}
 finally{
  await endProfile();
  await page.evaluate(()=>{const p=window.k3NightProbe;if(p){p.stop();p.phase='post-measurement';p.phaseMarkers.push({phase:p.phase,at:performance.now(),epochMs:Date.now()});}}).catch(()=>{});
  let profilerDisabled=true;if(cdp){try{await cdp.send('Profiler.disable');}catch(error){profilerDisabled=false;notes.push({phase,type:'profiler-disable-error',message:error.message});}}
  browserSamples=await page.evaluate(profilerDisabled=>{
   const p=window.k3NightProbe;if(!p)return null;p.stop();
   // All phase profilers and RAF/LoAF observers have stopped before this
   // explicit GL synchronization. These queries are outside measurement.
   const renderer=worldV1Review.stage.renderer,gl=renderer.getContext(),started=performance.now(),checks=[];
   if(profilerDisabled)for(const program of renderer.info.programs){let linked=null,log=null,error=null;try{linked=!!gl.getProgramParameter(program.program,gl.LINK_STATUS);if(!linked)log=gl.getProgramInfoLog(program.program)?.slice(0,1200);}catch(e){error=e.message;}checks.push({id:program.id,linked,log,error});}
   const finalLinkAudit={outsideMeasurement:true,profilerDisabled,allPhaseProfilersStopped:profilerDisabled,observersAndRafSamplingStopped:true,startedAt:started,finishedAt:performance.now(),checks,skippedReason:profilerDisabled?null:'Profiler disable was not confirmed; skip driver synchronization.'};
   function collectFinalProgramMaterialMapping(renderer,roots,observations,guard){
    if(!guard.profilerDisabled||guard.running!==false||guard.phase!=='post-measurement')throw Error('Program/material inspection is post-measurement only');
    if(typeof renderer.properties?.has!=='function'||typeof renderer.properties?.get!=='function')throw Error('Expected installed Three WebGLProperties has/get API');
    const startedAt=performance.now(),observed=new Map(observations.map(row=>[row.id,row])),targetIds=new Set(observations.filter(row=>['night-first-no-fireworks','fireworks-alone'].includes(row.phase)).map(row=>row.id)),programIds=new Set(renderer.info.programs.map(program=>program.id));
    const programs=renderer.info.programs.map(program=>({id:program.id,cacheKey:program.cacheKey,type:program.type,name:program.name,usedTimes:program.usedTimes,firstObserved:observed.get(program.id)??null})),materials=[],meshes=[],materialCache=new Map(),seen=new Set(),visibleLights={},nonzeroVisibleLights={};let renderables=0,cachedMaterials=0;
    const visible=node=>{for(let n=node;n;n=n.parent)if(n.visible===false)return false;return true;};
    const attribute=value=>value?{present:true,count:value.count,itemSize:value.itemSize,version:value.version,usage:value.usage}:{present:false};
    const texture=value=>value?{present:true,uuid:value.uuid,width:value.image?.width??value.source?.data?.width??null,height:value.image?.height??value.source?.data?.height??null}:{present:false};
    const flags=['instancing','instancingColor','instancingMorph','batching','batchingColor','skinning','morphTargets','morphNormals','morphColors','morphTargetsCount','vertexAlphas','vertexTangents','toneMapping','outputColorSpace','numClippingPlanes','numIntersection'];
    function materialRecord(material){
     if(materialCache.has(material))return materialCache.get(material);materialCache.set(material,null);
     // get() allocates a properties record if absent. Never use it to inspect
     // an unprepared material; read only caches that already exist.
     if(!renderer.properties.has(material))return null;
     const cached=renderer.properties.get(material),map=cached.programs;if(!(map instanceof Map))return null;cachedMaterials++;
     const entries=[...map].map(([cacheKey,program])=>({cacheKey,programId:program.id,current:cached.currentProgram===program,presentInRendererInfo:programIds.has(program.id)}));if(!entries.some(entry=>targetIds.has(entry.programId)))return null;
     const defines=Object.fromEntries(Object.entries(material.defines||{}).map(([key,value])=>[key,value===null||['string','number','boolean'].includes(typeof value)?value:{type:typeof value}]));
     const row={id:material.id,uuid:material.uuid,name:material.name,type:material.type,transparent:material.transparent,opacity:material.opacity,alphaHash:material.alphaHash,alphaTest:material.alphaTest,alphaToCoverage:material.alphaToCoverage,side:material.side,vertexColors:material.vertexColors,toneMapped:material.toneMapped,defines,cachedProgramEntries:entries,currentProgramId:cached.currentProgram?.id??null,lastCachedParameters:Object.fromEntries(flags.filter(key=>Object.hasOwn(cached,key)).map(key=>[key,cached[key]]))};
     materialCache.set(material,row);materials.push(row);return row;
    }
    for(const root of roots)root?.traverse(node=>{
     if(seen.has(node))return;seen.add(node);const effectiveVisible=visible(node);
     if(node.isLight&&effectiveVisible){visibleLights[node.type]=(visibleLights[node.type]||0)+1;if(node.intensity>0)nonzeroVisibleLights[node.type]=(nonzeroVisibleLights[node.type]||0)+1;}
     if(!(node.isMesh||node.isPoints||node.isLine||node.isSprite))return;renderables++;
     const references=[];for(const[slot,material]of(Array.isArray(node.material)?node.material:[node.material]).entries()){if(!material)continue;const row=materialRecord(material);if(row)references.push({slot,id:row.id,uuid:row.uuid});}if(!references.length)return;
     const ancestors=[];for(let n=node;n;n=n.parent)if(n.name)ancestors.unshift(n.name);
     meshes.push({id:node.id,uuid:node.uuid,name:node.name,type:node.type,path:ancestors.join('/'),selfVisible:node.visible,effectiveVisible,frustumCulled:node.frustumCulled,isInstancedMesh:!!node.isInstancedMesh,isBatchedMesh:!!node.isBatchedMesh,isSkinnedMesh:!!node.isSkinnedMesh,instanceCount:node.isInstancedMesh?node.count:null,instanceColor:attribute(node.instanceColor),morphTexture:texture(node.morphTexture),morphAttributes:Object.fromEntries(Object.entries(node.geometry?.morphAttributes||{}).map(([key,value])=>[key,value.length])),morphInfluences:node.morphTargetInfluences?.length??0,bones:node.skeleton?.bones?.length??0,geometry:{id:node.geometry?.id,uuid:node.geometry?.uuid,positionCount:node.geometry?.attributes.position?.count,indexCount:node.geometry?.index?.count??0,color:attribute(node.geometry?.attributes.color),hasTangent:!!node.geometry?.attributes.tangent},materials:references});
    });
    const mappedIds=new Set(materials.flatMap(material=>material.cachedProgramEntries.map(entry=>entry.programId)));
    return{outsideMeasurement:true,profilerDisabled:true,observersAndRafSamplingStopped:true,startedAt,finishedAt:performance.now(),programs,targetProgramIds:[...targetIds],materials,meshes,unmappedTargetProgramIds:[...targetIds].filter(id=>!mappedIds.has(id)),observedButNoLongerInRendererInfo:observations.filter(row=>!programIds.has(row.id)),counts:{visitedObjects:seen.size,renderables,uniqueMaterials:materialCache.size,cachedMaterials,targetMaterials:materials.length,targetMeshes:meshes.length},finalContext:{visibleLights,nonzeroVisibleLights,toneMapping:renderer.toneMapping,outputColorSpace:renderer.outputColorSpace,shadowMapEnabled:renderer.shadowMap?.enabled},limits:['Map entries show material-program cache membership. Shared-material mesh rows are possible users, not attribution to one draw, pass or phase.','currentProgram/lastCachedParameters and mesh features are final-state values, not values captured at first compilation.','Program firstObserved is the existing CPU-side sampling observation, not GPU compilation timing.','Only materials using a newly observed night/fireworks program are expanded; all live renderer programs retain their full cacheKey. Off-scene or disposed materials may remain unmapped.'],glCallsPerformed:0,runtimeMutationsPerformed:false};
   }
   // K3-PROGRAM-MATERIAL-MAPPING-END
   let finalProgramMaterialMapping;
   try{finalProgramMaterialMapping=profilerDisabled?collectFinalProgramMaterialMapping(renderer,[worldV1Review.stage.scene,worldV1Review.stage.camera],p.programObservations,{profilerDisabled,running:p.running,phase:p.phase}):{outsideMeasurement:true,skippedReason:'Profiler disable was not confirmed.'};}
   catch(error){finalProgramMaterialMapping={outsideMeasurement:true,error:error.message};}
   return{frames:p.frames,states:p.states,phaseMarkers:p.phaseMarkers,longTasks:p.longTasks,longAnimationFrames:p.longAnimationFrames,supportedEntryTypes:p.supportedEntryTypes,observerErrors:p.observerErrors,programObservations:p.programObservations,finalLinkAudit,finalProgramMaterialMapping,gpu:p.gpu};
  },profilerDisabled).catch(error=>{notes.push({phase,type:'sample-collection-error',message:error.message});return null;});
  const hostObservations=hostPage?await hostPage.evaluate(()=>({document:k3Host.document,errors:k3Host.errors,socketEvents:k3Host.socketEvents,observations:k3Host.observations,latest:k3Host.latest})).catch(()=>null):null;
  for(const key of['w','d','Shift'])await page.keyboard.up(key).catch(()=>{});
  if(cdp)await cdp.detach().catch(()=>{});
  if(hostPage){await hostPage.evaluate(()=>{window.k3Host?.socket?.close(1000,'QA finished');}).catch(()=>{});await hostPage.close().catch(()=>{});}
  await page.evaluate(()=>worldV1Review?.clearCamera?.()).catch(()=>{});await page.goto('about:blank').catch(()=>{});
  page.off('pageerror',onError);page.off('console',onConsole);
  result={...result,runId,room,origin,hostNavigation,gameNavigation,sourceMetadata,fixedView,phaseResults,browserSamples,hostObservations,cpuProfiles,errors,consoleErrors,notes,qaLeft:true,
   cpuProfileSummary:cpuProfiles.map(p=>({phase:p.phase,nodes:p.profile.nodes.length,samples:p.profile.samples?.length??0,durationSeconds:(p.profile.endTime-p.profile.startTime)/1e6})),
   limits:{scope:'Controlled rendering diagnostic, not FPS acceptance or a complete fireworks show.',ownedContext:'Caller must use K3-CANVAS-QA; CDP attaches only to its passed page.',driverAndBrowserCachesForciblyCleared:false,nightShadersPreviouslySeenByThisChrome:true,firstNightMeans:'First transition in this run, not a cold GPU/driver-cache claim.',profilingObserverOverhead:true,glLinkStatusQueriedOnlyAfterAllMeasurement:true,playerPositionInjected:false,gameClockChanged:false,runtimeModified:false,fireworksWindow:'12seconds from host command includes its real3second lead-in and about9seconds of launch/burst activity, covering the nominal first6.25second burst and some trails. Full65second show/finale cost is not established.',profileStorage:'CPU profiles are returned as JSON for a subsequent trusted Node/fs wx extraction. No VM filesystem escape or added local service.'}};
 }
 return result;
}
