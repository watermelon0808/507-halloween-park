async page=>{
 // Run only in the owned K3-CANVAS-QA session. Screenshots deliberately make
 // this a visual/logic diagnostic, never a controlled FPS acceptance test.
 const marker=page.url(),clearLookout=marker.includes('clear-lookout'),previewOnly=marker.includes('preview-only');
 const requestedLookout=marker.includes('lake-fireworks')?'lake:lake-fireworks':marker.includes('lake-theatre')?'lake:lake-theatre':null;
 const origin='http://127.0.0.1:8797',runId=Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,8),room='K3_LAKE_'+runId;
 const screenshots=[],visits=[],observations=[],errors=[],consoleErrors=[],notes=[];
 const wire={room,selfId:null,latest:null,events:[],samples:[],commands:[],notices:[],errors:[],dropped:0,retainedBytes:0,limits:{records:768,bytes:1048576,frameBytes:2097152},scope:'Playwright receipt timestamps plus actual server state times; no socket replacement or gameplay messages injected.'};
 const bindings=[];let stopped=false,ownedPage=false,qaLeft=false,lastKept=-Infinity,lastCue=null,water={status:'not-attempted'},firework=null,sourceMetadata=null,clearance=null,result;
 const keep=(list,row)=>{const bytes=JSON.stringify(row).length*2;if(wire.samples.length+wire.events.length+wire.commands.length+wire.notices.length>=wire.limits.records||wire.retainedBytes+bytes>wire.limits.bytes){wire.dropped++;return;}wire.retainedBytes+=bytes;list.push(row);};
 const onError=e=>{if(errors.length<64)errors.push({at:Date.now(),message:e.message});};
 const onConsole=m=>{if(m.type()==='error'&&consoleErrors.length<64)consoleErrors.push({at:Date.now(),message:m.text()});};
 const onSocket=socket=>{
  if(socket.url()!=='ws://127.0.0.1:8797/ws')return;let joined=false;
  const parse=payload=>{const bytes=typeof payload==='string'?payload.length*2:payload?.byteLength??0;if(bytes>wire.limits.frameBytes){wire.dropped++;return null;}try{if(typeof payload!=='string'){if(!Buffer.isBuffer(payload)||payload[0]===31&&payload[1]===139)throw Error('Unsupported binary/application-gzip frame; event evidence unavailable.');payload=payload.toString('utf8');}return JSON.parse(payload);}catch(e){if(wire.errors.length<32)wire.errors.push(e.message);return null;}};
  const sent=frame=>{if(stopped)return;const m=parse(frame.payload);if(!m)return;if(m.type==='join'){joined=m.room===room;return;}if(joined&&['host','interact','travel'].includes(m.type))keep(wire.commands,{receivedEpochMs:Date.now(),message:m});};
  const received=frame=>{if(stopped||!joined)return;const m=parse(frame.payload);if(!m)return;
   if(m.type==='notice'){keep(wire.notices,{receivedEpochMs:Date.now(),message:m.message});return;}
   if(!['welcome','state'].includes(m.type)||m.room!==room)return;if(m.type==='welcome')wire.selfId=m.id;if(!wire.selfId)return;
   const p=(m.players||[]).find(p=>p.id===wire.selfId),at=Date.now();
   const state={receivedEpochMs:at,serverTime:m.time,hostId:m.hostId,selfId:wire.selfId,dayMode:m.dayMode,timeMode:m.timeMode,position:p?.position??null,action:p?.action?{kind:p.action.kind,startAt:p.action.startAt,endAt:p.action.endAt}:null,fireworks:m.fireworks??null,lakeShow:m.lakeShow??null,parade:m.parade?{id:m.parade.id,startAt:m.parade.startAt}:null};wire.latest=state;
   const cue=JSON.stringify([state.dayMode,state.fireworks,state.lakeShow,state.parade]);if(cue!==lastCue){lastCue=cue;keep(wire.events,state);}if(at-lastKept>=250){lastKept=at;keep(wire.samples,state);}
  };
  socket.on('framesent',sent);socket.on('framereceived',received);bindings.push({socket,sent,received});
 };
 const until=async(predicate,timeoutMs,label)=>{const end=Date.now()+timeoutMs;while(Date.now()<end){if(predicate())return;await page.waitForTimeout(100);}throw Error('Timed out: '+label);};
 const read=()=>page.evaluate(()=>{
  const s=worldV1Review.stats(),c=worldV1Review.stage.camera,canvas=document.querySelector('#game');
  return{sampleAt:performance.now(),epochMs:Date.now(),position:{...s.self.position},mode:s.self.mode,grounded:s.self.grounded,blocked:s.self.blocked,action:s.self.action,travelEpoch:s.self.travelEpoch||0,controls:s.controls,camera:{position:c.position.toArray(),quaternion:c.quaternion.toArray(),fov:c.fov},quality:document.querySelector('#quality').value,dpr:devicePixelRatio,canvas:{width:canvas.width,height:canvas.height},nightBlend:s.nightBlend,loaded:s.loaded,loading:s.loading,lake:s.lake,effects:s.effects,spirits:s.spirits,programs:worldV1Review.stage.renderer.info.programs.length,calls:s.calls,triangles:s.triangles,notice:document.querySelector('#notice').hidden?null:document.querySelector('#notice').textContent,interaction:document.querySelector('#interact').hidden?null:document.querySelector('#interact span').textContent};
 });
 const setting=async action=>{await page.locator('#settings-button').click();await page.locator('#host-controls button[data-host="'+action+'"]').click();await page.locator('#settings .close').click();await page.locator('#game').focus();};
 const travel=async id=>{
  const before=await read();await page.locator('#map-button').click();const section=page.locator('#destinations details[data-region="common"]');if(await section.getAttribute('open')===null)await section.locator('summary').click();await section.locator('button[data-destination="'+id+'"]').click();
  await page.waitForFunction(epoch=>{const p=worldV1Review.stats().self;return(p.travelEpoch||0)>epoch&&!p.action;},before.travelEpoch,{timeout:60000});await page.locator('#game').focus();const after=await read();visits.push({destination:id,before,after,server:wire.latest});return after;
 };
 const aim=async target=>{
  await page.locator('#game').focus();
  for(let attempt=0;attempt<18;attempt++){
   const s=await read(),p=s.camera.position,dx=target.x-p[0],dz=target.z-p[2],yaw=Math.atan2(-dx,-dz),pitch=Math.atan2(target.y-p[1],Math.hypot(dx,dz)),dy=Math.atan2(Math.sin(yaw-s.controls.yaw),Math.cos(yaw-s.controls.yaw)),dp=pitch-s.controls.pitch;
   if(Math.abs(dy)<.035&&Math.abs(dp)<.035)return{target,attempts:attempt,final:s};
   const code=Math.abs(dy)>.035?(dy>0?'ArrowLeft':'ArrowRight'):(dp>0?'ArrowUp':'ArrowDown'),duration=Math.max(16,Math.min(350,Math.abs(Math.abs(dy)>.035?dy/1.5:dp/1.1)*1000));
   await page.keyboard.down(code);try{await page.waitForTimeout(duration);}finally{await page.keyboard.up(code);}
  }
  throw Error('Real arrow-key look did not converge; retain actual camera rather than forcing a view.');
 };
 const strafeClear=async()=>{
  const before=await read(),axis={x:Math.cos(before.controls.yaw),z:-Math.sin(before.controls.yaw)},trace=[],started=Date.now();let progress=0,error=null;
  await page.locator('#game').focus();await page.keyboard.down('d');
  try{while(progress<6.5){if(Date.now()-started>8000)throw Error('Normal D could not reach6.5m; keep the actual blocked view.');await page.waitForTimeout(80);const s=await read(),dx=s.position.x-before.position.x,dz=s.position.z-before.position.z;progress=dx*axis.x+dz*axis.z;trace.push({sampleAt:s.sampleAt,position:s.position,progress,grounded:s.grounded,blocked:s.blocked});if(s.mode!=='walk'||!s.grounded||Math.abs(s.position.y-before.position.y)>.5||s.action)throw Error('Normal D left safe standing/walking state; stop without relocating.');if(Math.hypot(dx,dz)>8||progress<-.5)throw Error('Normal D went beyond the intended short strafe.');}}
  catch(e){error=e.message;}finally{await page.keyboard.up('d');}
  await page.waitForTimeout(250);const after=await read(),dx=after.position.x-before.position.x,dz=after.position.z-before.position.z;
  return{completed:!error,targetSignedMeters:6.5,axis,before,after,signedProgressMeters:dx*axis.x+dz*axis.z,crossAxisMeters:-dx*axis.z+dz*axis.x,trace,error,method:'Only normal D down/up; no Shift or position/camera mutation.'};
 };
 const capture=async(label,requestedAge)=>{const before=await read(),wireBefore=wire.latest,path='output/playwright/K3-full-lake-'+runId+'-'+label+'.png';await page.screenshot({path});const after=await read(),server=wire.latest;screenshots.push({label,path,requestedFireworkAge:requestedAge,fireworkAgeBefore:firework?wireBefore?.serverTime-firework.startAt:null,fireworkAgeAfter:firework?server?.serverTime-firework.startAt:null,lakeAgeAtScreenshot:server?.lakeShow?server.serverTime-server.lakeShow.startAt:null,before,after,server});};
 page.on('pageerror',onError);page.on('console',onConsole);page.on('websocket',onSocket);
 try{
  if(!(/^about:blank(?:#.*)?$/.test(page.url())||page.url().startsWith(origin+'/')))throw Error('Use only the owned loopback QA page, never a user tab.');
  if(page.context().browser()?.browserType().name()!=='chromium')throw Error('Owned Chromium QA session required.');
  ownedPage=true;
  await page.setViewportSize({width:1600,height:900});
  const response=await page.request.get(origin+'/api/world');let catalog;try{if(response.status()!==200)throw Error('Local API unavailable');catalog=await response.json();}finally{await response.dispose();}
  sourceMetadata={build:catalog.world.build,performanceFixesK3:catalog.world.performanceFixesK3,serverTime:catalog.serverTime,lakeShowPosition:catalog.world.lakeLife?.showPosition};
  await page.goto(origin+'/public/world-v1.html?room='+room+'&review=1',{waitUntil:'domcontentloaded'});await page.bringToFront();await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:180000});await page.locator('#player-name').fill('湖面完整演出验收');await page.locator('#enter').click();await page.waitForFunction(()=>worldV1Review.stats().playing,null,{timeout:15000});
  await until(()=>wire.latest?.hostId===wire.selfId,8000,'actual welcome identifies this visitor as room host');await setting('night');await page.waitForFunction(()=>worldV1Review.stats().nightBlend>.999,null,{timeout:15000});await until(()=>wire.latest?.dayMode==='night',8000,'authoritative night state');
  const destinations=catalog.world.park?.destinations||[],lookout=requestedLookout||['lake:lake-dock','lake:lake-theatre','lake:lake-fireworks'].find(id=>destinations.some(d=>d.id===id));if(!lookout||!destinations.some(d=>d.id===lookout))throw Error('Requested real lake lookout map destination is unavailable.');
  // Water is independent of host fireworks. Try its genuine shore interaction
  // first, then accept only the actual received event, never an assumed link.
  if(destinations.some(d=>d.id==='lake:lake-waterstage')){
   try{
    await travel('lake:lake-waterstage');const atControl=await read();
    if(!wire.latest?.lakeShow){await page.waitForFunction(()=>{const b=document.querySelector('#interact');return !b.hidden&&/启动湖上水幕/.test(b.textContent);},null,{timeout:3500});await page.keyboard.press('e');await until(()=>!!wire.latest?.lakeShow,8000,'water event after actual E');}
    const event={...wire.latest.lakeShow};await until(()=>wire.latest.serverTime>=event.startAt&&!wire.latest.action,8000,'water start and hand-action recovery');water={status:'observed',event,atControl,firstVisibleObservation:await read(),source:wire.latest.lakeShow.source};
   }catch(error){water={status:'unverified',error:error.message,lastServer:wire.latest};notes.push({kind:'water-preparation-failed',message:error.message});if(await page.locator('#map').evaluate(e=>e.open))await page.locator('#map .close').click();}
  }else water={status:'unavailable',reason:'No east-shore map node in this publication.'};
  await travel(lookout);await page.keyboard.press('Escape');if(!(await read()).controls.firstPerson)await page.keyboard.press('v');await page.waitForFunction(()=>worldV1Review.cameraStats().firstPerson,null,{timeout:3000});
  const center=catalog.world.lakeLife?.showPosition;if(!center)throw Error('Publication has no actual lake show position.');observations.push({label:'native-first-person-aim',...await aim({x:center.x,y:center.y+55,z:center.z})});
  if(clearLookout&&!requestedLookout){clearance=await strafeClear();observations.push({label:'native-clear-lookout-re-aim',...await aim({x:center.x,y:center.y+55,z:center.z})});if(!clearance.completed)notes.push({kind:'clear-lookout-stopped',message:clearance.error});}
  if(requestedLookout){const before=await read();await page.waitForTimeout(250);const after=await read(),standing=before.grounded&&after.grounded&&before.mode==='walk'&&after.mode==='walk'&&!after.action&&Math.hypot(after.position.x-before.position.x,after.position.y-before.position.y,after.position.z-before.position.z)<.05;clearance={completed:standing,mapDestination:lookout,noStrafe:true,before,after,error:standing?null:'Selected map lookout did not remain grounded and stationary.'};observations.push({label:'explicit-map-lookout-standing',...clearance});}
  if(previewOnly){await capture(requestedLookout?'preview-'+requestedLookout.slice(5):clearLookout?'preview-clear-lookout':'preview-entry-lookout',null);result={completed:!clearance||clearance.completed,previewOnly:true,fireworkWholeDurationObserved:false,fireworksStartedByHelper:false};}
  else{
  if(clearance&&!clearance.completed)throw Error(clearance.error);
  const previous=wire.latest?.fireworks?.id;await setting('fireworks');await until(()=>wire.latest?.fireworks?.id?.startsWith('host:')&&wire.latest.fireworks.id!==previous,8000,'new authoritative host firework event');firework={...wire.latest.fireworks};if(firework.duration!==65)throw Error('Expected65second source show; actual duration='+firework.duration);
  observations.push({label:'firework-announced-before-start',server:wire.latest,view:await read()});
  for(const age of[6.5,20,45,57,64]){
   await until(()=>wire.latest&&wire.latest.serverTime>=firework.startAt+age,Math.max(8000,(firework.startAt+age-wire.latest.serverTime)*1000+8000),'real firework age '+age);
   if(wire.latest.fireworks?.id!==firework.id)throw Error('Target show disappeared or was replaced before screenshot age '+age);
   if(Date.now()-wire.latest.receivedEpochMs>2500)throw Error('Stale server state; cannot claim screenshot event age.');
   await capture('fireworks-age'+String(Math.floor(age)).padStart(2,'0'),age);
  }
  await until(()=>wire.latest.serverTime>=firework.startAt+firework.duration+9,20000,'full65second show and real trail/retention cleanup');await until(()=>wire.latest.fireworks?.id!==firework.id,8000,'actual server cleanup of target event');await capture('after-full-show-cleanup',firework.duration+9);
  observations.push({label:'finished',server:wire.latest,view:await read()});result={completed:true,fireworkWholeDurationObserved:true};
  }
 }catch(error){result={completed:false,error:error.message};}
 finally{
  stopped=true;for(const {socket,sent,received}of bindings){socket.off('framesent',sent);socket.off('framereceived',received);}page.off('websocket',onSocket);page.off('pageerror',onError);page.off('console',onConsole);
  if(ownedPage){for(const code of['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','w','a','s','d','Shift'])await page.keyboard.up(code).catch(()=>{});try{await page.goto('about:blank#k3-full-lake-show-left');qaLeft=page.url()==='about:blank#k3-full-lake-show-left';}catch(error){notes.push({kind:'qa-page-cleanup-failed',message:error.message});}}
 }
 return{...result,runId,room,origin,options:{marker,clearLookout,previewOnly,requestedLookout,effectiveClearLookout:clearLookout&&!requestedLookout},clearance,sourceMetadata,water,firework,screenshots,visits,observations,wire,errors,consoleErrors,notes,qaLeft,scope:previewOnly?'One actual pre-fireworks lookout PNG using normal controls; not a complete show or performance acceptance.':'Actual map UI, shore E, room-host night/fireworks UI, V and arrow keys; no position/camera/clock injection. Six real PNGs intended for human visual review, not performance acceptance.',limits:['The camera and actual game quality are recorded, not silently forced. Screenshots, live read-only stats and wire observers add overhead; no bad frames are filtered or FPS pass declared.','Water starts before map travel and fireworks setup, so its early seconds may be missed and it may finish before the fireworks finale. Only actual received water IDs/ages and visible observations establish overlap. This is not a complete72second water-show acceptance.','Wire samples are bounded and sampled at250ms; cue transitions and actual UI commands are separately retained. Server event age and Playwright receipt time are distinct; screenshot before/after times bound capture latency.','A completed capture is not art approval. Inspect lake reflections, opposite-shore silhouettes, ghost volume, star/trail shape, clipping, glare and the opening/theme/finale composition in the actual PNGs.']};
}
