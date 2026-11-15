async page=>{
 const origin='http://127.0.0.1:8797',marker=page.url(),lookOnly=marker.includes('look-only'),firstPersonRequested=marker.includes('first-person'),runId=Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,8),room='K3_AIM_'+runId,errors=[],consoleErrors=[],cases=[],screenshots=[];
 let result,metadata=null,originalAimMode=null,selectedAimMode=null,restoredAimMode=false;
 const onError=e=>{if(errors.length<64)errors.push(e.message);},onConsole=m=>{if(m.type()==='error'&&consoleErrors.length<64)consoleErrors.push(m.text());};
 page.on('pageerror',onError);page.on('console',onConsole);
 // K3-CAST-SUMMARY-BEGIN
 function summarizeCastObservations(states,cases){
  const angle=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b)),distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  return cases.map(c=>{
   const observed=states.filter(s=>s.self?.action?.id===c.actionId),windup=observed.filter(s=>s.time<s.self.action.effectAt),directions=observed.filter(s=>Number.isFinite(s.self.aimYaw)&&Number.isFinite(s.self.action.direction?.x)&&Math.hypot(s.self.action.direction.x,s.self.action.direction.z)>.00001);
   const projectiles=new Map();for(const s of states)for(const p of s.projectiles||[])if(p.actionId===c.actionId&&!projectiles.has(p.id))projectiles.set(p.id,p);
   let controlTurn=0;for(let i=1;i<windup.length;i++)controlTurn+=angle(windup[i].controls.yaw,windup[i-1].controls.yaw);
   return{label:c.label,actionId:c.actionId,mode:c.started?.self?.mode??null,observedActionSamples:observed.length,windupSamples:windup.length,windupCaught:c.started?c.started.time<c.started.self.action.effectAt:null,
    actionDirectionVsSelfAimMaxRadians:directions.length?Math.max(...directions.map(s=>Math.abs(angle(Math.atan2(-s.self.action.direction.x,-s.self.action.direction.z),s.self.aimYaw)))):null,
    controlYawAtStart:c.started?.controls?.yaw??null,selfAimYawAtStart:c.started?.self?.aimYaw??null,bodyYawBeforeCast:c.before?.bodyYaw??null,bodyYawAtStart:c.started?.bodyYaw??null,bodyYawAfterWindup:c.afterWindup?.bodyYaw??null,bodyYawAfterRecovery:c.finished?.bodyYaw??null,
    bodyRecoveryVsControlRadians:Number.isFinite(c.finished?.bodyYaw)&&Number.isFinite(c.finished?.controls?.yaw)?angle(c.finished.bodyYaw,c.finished.controls.yaw):null,
    windupDisplayedTravelMeters:windup.length>=2?distance(windup[0].body.position,windup.at(-1).body.position):null,windupControlTurnRadians:windup.length>=2?controlTurn:null,
    authoritativeProjectiles:[...projectiles.values()].map(p=>({id:p.id,actionId:p.actionId,element:p.element,startAt:p.startAt,direction:p.direction,releaseYaw:Math.hypot(p.direction.x,p.direction.z)>.00001?Math.atan2(-p.direction.x,-p.direction.z):null})),
    renderSamplesWithSolidProjectileMeshes:states.filter(s=>s.label===c.label&&s.renderedProjectiles.some(n=>n.meshes>0&&n.effectivelyVisible)).length,
    limit:'Self/action comes from the existing predicted review state; projectile directions come from authoritative combat state. Render model roots carry no actionId, so nearby visible model samples are evidence to inspect, not an exact per-projectile association or pixel-quality pass.'};
  });
 }
 // K3-CAST-SUMMARY-END
 const release=async()=>{for(const key of['w','a','s','d','Shift','Space','Control','ArrowRight','ArrowLeft'])await page.keyboard.up(key).catch(()=>{});};
 const read=()=>page.evaluate(()=>k3CastProbe.read());
 const phase=label=>page.evaluate(label=>{k3CastProbe.label=label;k3CastProbe.markers.push({at:performance.now(),label});},label);
 const readyToCast=()=>page.waitForFunction(()=>{const s=worldV1Review.stats(),p=s.self,time=worldV1Review.motionSample?.().prediction.requestedTime??p?.updatedAt;return s.playing&&p&&!p.action&&time>=(p.cooldowns?.cast??0)+.08;},null,{timeout:12000,polling:50});
 const active=action=>page.waitForFunction(effectAt=>{const m=worldV1Review.motionSample?.();return(m?.prediction.requestedTime??m?.updatedAt??0)>=effectAt;},action.effectAt,{timeout:6000,polling:25});
 async function cast(label,key,element,{moving=false,flying=false,screenshot=false}={}){
  await readyToCast();await phase(label);await page.locator('#game').focus();
  if(moving){await page.keyboard.down('w');await page.keyboard.down('Shift');if(flying)await page.keyboard.down('Space');}
  const before=await read(),previous=before.self.action?.id??null;await page.keyboard.press(key);
  await page.waitForFunction(({element,previous})=>{const a=worldV1Review.stats().self?.action;return a?.element===element&&a.id!==previous;},{element,previous},{timeout:5000,polling:25});
  const started=await read(),entry={label,key,element,moving,flying,before,started,actionId:started.self.action.id};cases.push(entry);
  if(moving)await page.keyboard.down('ArrowRight');
  try{await active(started.self.action);}finally{if(moving)await page.keyboard.up('ArrowRight');}
  entry.afterWindup=await read();
  if(screenshot){const path='output/K3-moving-cast-'+runId+'-'+label+'.png';await page.screenshot({path});screenshots.push({path,label,at:entry.afterWindup.at,actionId:entry.actionId,actualMode:entry.afterWindup.self.mode,actualFirstPerson:entry.afterWindup.controls.firstPerson});}
  await release();await readyToCast();entry.finished=await read();
 }
 try{
  await page.setViewportSize({width:1280,height:720});await page.goto(origin+'/public/world-v1.html?room='+room+'&review=1',{waitUntil:'domcontentloaded'});await page.bringToFront();
  await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:90000});await page.locator('#player-name').fill('施法方向实测');await page.locator('#enter').click();await page.waitForFunction(()=>worldV1Review.stats().playing,null,{timeout:15000});
  await page.locator('#settings-button').click();originalAimMode=await page.locator('#aim-mode').inputValue();
  if(marker.includes('aim-reticle'))await page.locator('#aim-mode').selectOption('reticle');else if(marker.includes('aim-avatar'))await page.locator('#aim-mode').selectOption('avatar');
  selectedAimMode=await page.locator('#aim-mode').inputValue();await page.locator('#host-controls button[data-host="night"]').click();await page.locator('#settings .close').click();
  await page.waitForFunction(()=>worldV1Review.stats().nightBlend>.99&&document.querySelector('#time-label').textContent.includes('万圣夜'),null,{timeout:15000});
  const response=await page.request.get(origin+'/api/world');try{const api=await response.json();metadata={build:api.world?.build,performanceFixesK3:api.world?.performanceFixesK3??null,elementProjectiles:api.world?.elementProjectiles?{source:api.world.elementProjectiles.source,runtime:api.world.elementProjectiles.runtime,runtimeSha256:api.world.elementProjectiles.runtimeSha256,templates:api.world.elementProjectiles.templates}:null};}finally{await response.dispose();}
  await page.evaluate(()=>{
   const review=worldV1Review,initial=review.stats();let actor;review.stage.scene.traverse(n=>{if(n.userData?.playerId===initial.self.id)actor=n;});if(!actor)throw Error('Actual local3D actor not found');
   const fx=review.stage.scene.getObjectByName('WORLD_V1_EFFECTS'),projectileRoot=review.stage.scene.getObjectByName('authoritative-element-projectiles'),arms=['skeleton-right-upper-arm','skeleton-right-forearm','skeleton-left-upper-arm','skeleton-left-forearm'].map(name=>actor.getObjectByName(name)).filter(Boolean);
   const firstHands=review.stage.camera.getObjectByName('skeleton-first-person-hands'),firstArms=arms.map(n=>firstHands?.getObjectByName(n.name)).filter(Boolean);
   const p=window.k3CastProbe={running:true,label:'setup',frames:[],states:[],keys:[],markers:[],notices:[],dropped:{frames:0,states:0,keys:0,notices:0},limits:{frames:6000,states:1200,keys:600,notices:100}};
   const keep=(name,row)=>{if(p[name].length<p.limits[name])p[name].push(row);else p.dropped[name]++;};
   const visible=n=>{for(let a=n;a;a=a.parent)if(!a.visible)return false;return true;};
   const handSample=()=>({present:!!firstHands,visible:firstHands?.visible??false,effectivelyVisible:!!firstHands&&visible(firstHands),arms:firstArms.map(n=>({name:n.name,quaternion:n.quaternion.toArray(),visible:n.visible,effectivelyVisible:visible(n)}))});
   p.actorModel={name:actor.name,authoring:actor.userData.artAuthoring??null,meshes:0,visibleMeshes:0,skinnedMeshes:0,sprites:0,vertices:0,authoredNodes:[],projectileRootPresent:!!projectileRoot,castEffectsRootPresent:!!fx};actor.traverse(n=>{if(n.isMesh){p.actorModel.meshes++;if(visible(n))p.actorModel.visibleMeshes++;p.actorModel.vertices+=n.geometry?.attributes.position?.count??0;}if(n.isSkinnedMesh)p.actorModel.skinnedMeshes++;if(n.isSprite)p.actorModel.sprites++;if(n.name.startsWith('authored-skeleton-'))p.actorModel.authoredNodes.push(n.name);});
   const model=n=>{let meshes=0,sprites=0,points=0;n.traverse(child=>{if(child.isMesh)meshes++;if(child.isSprite)sprites++;if(child.isPoints)points++;});return{name:n.name,position:n.getWorldPosition(n.position.clone()).toArray(),quaternion:n.getWorldQuaternion(n.quaternion.clone()).toArray(),forward:n.position.clone().set(0,0,-1).applyQuaternion(n.getWorldQuaternion(n.quaternion.clone())).toArray(),effectivelyVisible:visible(n),meshes,sprites,points,actionId:n.userData.actionId??null,phase:n.userData.phase??null};};
   p.read=()=>{const s=review.stats(),self=s.self,m=review.motionSample?.(),time=m?.prediction.requestedTime??self.updatedAt;return{at:performance.now(),time,label:p.label,self:{id:self.id,position:{...self.position},velocity:{...self.velocity},yaw:self.yaw,pitch:self.pitch,aimYaw:self.aimYaw,aimPitch:self.aimPitch,mode:self.mode,grounded:self.grounded,blocked:self.blocked,action:self.action?{...self.action}:null,cooldowns:{...self.cooldowns}},controls:{...s.controls},bodyYaw:s.presentation.bodyYaw,body:{position:actor.position.toArray(),quaternion:actor.quaternion.toArray(),visible:visible(actor),authoring:actor.userData.artAuthoring??null},projectiles:(s.combat?.projectiles||[]).filter(q=>q.actorId===self.id),renderedProjectiles:projectileRoot?projectileRoot.children.filter(n=>!n.isPoints&&!n.isLineSegments).map(model):[],castEffects:fx?fx.children.filter(n=>n.visible&&n.userData.actionId).map(model):[],skillCountdown:document.querySelector('#skill-countdown').textContent,skillCountdownVisible:!document.querySelector('#skill-countdown').hidden,motion:m,firstPersonHands:handSample()};};
   const key=e=>keep('keys',{at:performance.now(),label:p.label,type:e.type,code:e.code,repeat:e.repeat,trusted:e.isTrusted});window.addEventListener('keydown',key,true);window.addEventListener('keyup',key,true);
   const observer=new MutationObserver(()=>{const n=document.querySelector('#notice');if(!n.hidden)keep('notices',{at:performance.now(),label:p.label,text:n.textContent});});observer.observe(document.querySelector('#notice'),{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden']});
   p.stop=()=>{p.running=false;observer.disconnect();window.removeEventListener('keydown',key,true);window.removeEventListener('keyup',key,true);};
   let last=-Infinity;const frame=at=>{if(!p.running)return;keep('frames',{at,sampleAt:performance.now(),label:p.label,bodyPosition:actor.position.toArray(),bodyQuaternion:actor.quaternion.toArray(),visible:visible(actor),arms:arms.map(n=>({name:n.name,quaternion:n.quaternion.toArray()})),motion:review.motionSample?.()??null,firstPerson:review.cameraStats?.().firstPerson??null,firstPersonHands:handSample()});if(at-last>=90){last=at;keep('states',p.read());}requestAnimationFrame(frame);};requestAnimationFrame(frame);
  });
  await page.locator('#game').focus();
  // K3-CAST-VIEW-BEGIN
  if(firstPersonRequested){
   await phase('first-person-idle');
   if(!(await read()).controls.firstPerson)await page.keyboard.press('v');
   await page.waitForFunction(()=>worldV1Review.stats().controls.firstPerson&&!worldV1Review.stats().self.action&&k3CastProbe.frames.some(f=>f.label==='first-person-idle'&&f.firstPerson===true&&f.firstPersonHands.present&&!f.firstPersonHands.visible&&f.firstPersonHands.arms.length===4),null,{timeout:6000,polling:25});
  }
  // K3-CAST-VIEW-END
  // K3-CAST-ROUTE-BEGIN: the look-only route must never walk or mount.
  for(let i=0;i<4;i++){
   await readyToCast();await phase('face-'+i);
   if(i){const yaw=(await read()).controls.yaw;await page.keyboard.down('ArrowRight');try{await page.waitForFunction(base=>{const yaw=worldV1Review.stats().controls.yaw;return Math.atan2(Math.sin(yaw-base),Math.cos(yaw-base))<-(Math.PI/2-.035);},yaw,{timeout:3000,polling:25});}finally{await page.keyboard.up('ArrowRight');}}
   if(!lookOnly){const start=(await read()).self.position;await page.keyboard.down('w');try{await page.waitForFunction(start=>{const s=worldV1Review.stats(),p=s.self.position;return Math.hypot(p.x-start.x,p.z-start.z)>.95&&Math.abs(Math.atan2(Math.sin(s.presentation.bodyYaw-s.controls.yaw),Math.cos(s.presentation.bodyYaw-s.controls.yaw)))<.18;},start,{timeout:3000,polling:25});}finally{await page.keyboard.up('w');}}
   await page.waitForFunction(()=>{const v=worldV1Review.stats().self.velocity;return Math.hypot(v.x,v.z)<.01;},null,{timeout:4000,polling:25});
   await cast('stationary-'+i,'z','fire',{screenshot:i===0||i===2});
  }
  if(!lookOnly){await cast('moving-turn-fire','z','fire',{moving:true,screenshot:true});
   await page.keyboard.press('f');await page.waitForFunction(()=>{const p=worldV1Review.stats().self;return p.mode==='fly'&&!p.action;},null,{timeout:12000,polling:50});
   await cast('flying-rise-turn-water','x','water',{moving:true,flying:true,screenshot:true});}
  // K3-CAST-ROUTE-END
  const samples=await page.evaluate(()=>{k3CastProbe.stop();return{actorModel:k3CastProbe.actorModel,frames:k3CastProbe.frames,states:k3CastProbe.states,keyEvents:k3CastProbe.keys,phaseMarkers:k3CastProbe.markers,notices:k3CastProbe.notices,dropped:k3CastProbe.dropped,limits:k3CastProbe.limits};});
  result={completed:true,...samples,summary:summarizeCastObservations(samples.states,cases)};
 }catch(error){result={completed:false,error:error.message,samples:await page.evaluate(()=>{const p=window.k3CastProbe;if(!p)return null;p.stop();return{actorModel:p.actorModel,frames:p.frames,states:p.states,keyEvents:p.keys,phaseMarkers:p.markers,notices:p.notices,dropped:p.dropped};}).catch(()=>null)};}
 finally{
  await release();await page.evaluate(()=>window.k3CastProbe?.stop()).catch(()=>{});
  if(originalAimMode&&selectedAimMode!==originalAimMode)try{await page.locator('#settings-button').click();await page.locator('#aim-mode').selectOption(originalAimMode);await page.locator('#settings .close').click();restoredAimMode=true;}catch{}
  await page.goto('about:blank');page.off('pageerror',onError);page.off('console',onConsole);
 }
 return{...result,runId,room,origin,lookOnly,firstPersonRequested,sourceMetadata:metadata,originalAimMode,selectedAimMode,restoredAimMode,cases,screenshots,errors,consoleErrors,qaLeft:true,
  scope:lookOnly?'Actual owned loopback QA game and keyboard/UI: four stationary camera-only headings and fire casts, with body observations before casting, during windup and after recovery. No walking, mounting or input/position/yaw/clock/camera/renderer-state injection. Existing browser/driver caches retained; diagnostics and screenshots are not FPS or visual-quality acceptance.':'Actual owned loopback QA game and keyboard/UI: four walk-then-stop headings, moving fire and turning during preparation, real broom takeoff plus simultaneous rise/moving water. No input/position/yaw/clock/camera/renderer-state injection. Existing browser/driver caches retained; diagnostics and screenshots are not FPS or visual-quality acceptance.',
  observability:['The existing self.action has direction but no action.aimYaw field; self.aimYaw and actual action.direction are retained separately.','Authoritative projectiles are read through existing network combat state. Solid rendered model root positions/quaternions and meshes are also captured; those roots lack an actionId, so no exact model-to-projectile association is claimed.','A released projectile should retain its launch direction; later camera turns are checked against windup aim and later casts, not expected to steer an already-flying ball.','Per-RAF actual3D body and four arm joint quaternions are retained. Screenshots are actual game views; mesh presence alone is not a quality or animation-continuity pass.','The first-person marker uses the real V control and waits for a recorded hidden idle with four actual camera-local joints. Per-frame firstPerson and firstPersonHands describe the observed view, while original body/arms fields still describe the third-person actor, including when hidden. This does not certify pixel quality.']};
}
