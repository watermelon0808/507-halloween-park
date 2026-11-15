async page=>{
 // Owned K3-CANVAS-QA only. Prepare here; parent decides when to run:
 // Playwright.cmd -s=K3-CANVAS-QA run-code --filename dev/k3-native-render-census.cjs
 const origin='http://127.0.0.1:8797',runId=Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,9),room='K3_DRAW_'+runId;
 const errors=[],consoleErrors=[],notes=[],phases=[],socketCleanups=[],network={latest:null,transitions:[],parseErrors:[],messages:0};
 let phase='setup',sourceMetadata=null,setup=null,result,owned=false;
 const fail=message=>{throw Error(message);};
 const onError=e=>errors.push({phase,message:e.message}),onConsole=m=>{if(m.type()==='error'&&consoleErrors.length<64)consoleErrors.push({phase,message:m.text()});};
 const onSocket=socket=>{
  if(socket.url()!==origin.replace('http:','ws:')+'/ws')return;
  const onFrame=event=>{
   try{
    const m=JSON.parse(typeof event.payload==='string'?event.payload:event.payload.toString('utf8'));
    if(!['welcome','state'].includes(m.type)||m.room!==room)return;
    network.messages++;network.latest={receivedEpochMs:Date.now(),type:m.type,room:m.room,time:m.time,hostId:m.hostId,selfId:m.type==='welcome'?m.id:network.latest?.selfId,dayMode:m.dayMode,timeMode:m.timeMode,players:m.players?.length??null,fireworks:m.fireworks?{id:m.fireworks.id,startAt:m.fireworks.startAt}:null,parade:m.parade?{id:m.parade.id,startAt:m.parade.startAt}:null,lakeShow:m.lakeShow?{id:m.lakeShow.id,startAt:m.lakeShow.startAt}:null};
    const key=JSON.stringify([m.dayMode,m.timeMode,m.fireworks?.id,m.parade?.id,m.lakeShow?.id]);if(key!==network.key){network.key=key;if(network.transitions.length<64)network.transitions.push({...network.latest});}
   }catch(e){if(network.parseErrors.length<8)network.parseErrors.push({phase,message:e.message});}
  };
  socket.on('framereceived',onFrame);socketCleanups.push(()=>socket.off('framereceived',onFrame));
 };
 page.on('pageerror',onError);page.on('console',onConsole);page.on('websocket',onSocket);
 const release=async()=>{for(const key of['w','a','s','d','Shift','Space','Control','ArrowRight','ArrowLeft'])await page.keyboard.up(key).catch(()=>{});};
 const command=async action=>{
  await page.locator('#settings-button').click();await page.locator('#host-controls button[data-host="'+action+'"]').click();await page.locator('#settings .close').click();
  await page.waitForFunction(mode=>document.querySelector('#time-label')?.textContent.includes(mode==='day'?'白昼':'万圣夜'),action,{timeout:10000,polling:25});
  return{action,requestedThrough:'actual host settings buttons',observed:network.latest};
 };
 function cleanEvents(){
  const s=network.latest;if(!s)fail('No owned-room native WS state was observed; event/host isolation cannot be established.');
  if(s.hostId!==s.selfId)fail('The actual UI player is not this unique QA room host.');
  if(s.fireworks||s.parade||s.lakeShow)fail('An active show would contaminate this scenery census.');
  const hour=new Date((s.time+8*3600)*1000).getUTCHours();if((hour>=20||hour<6)&&s.time%3600<90)fail('Within automatic hourly-show eligibility; retry later without changing clocks.');
 }
 const capture=async name=>{
  phase=name;cleanEvents();
  const row=await page.evaluate(async name=>{
   const T=await import('/vendor/three/build/three.module.js'),review=worldV1Review,stage=review.stage,renderer=stage.renderer;
   if(typeof stage.render!=='function'||typeof renderer.renderBufferDirect!=='function'||typeof renderer.info?.reset!=='function')throw Error('Required actual stage-render frame boundary is unavailable.');
   if(window.k3RenderCensus?.active)throw Error('Another census wrapper remains active.');
   const original={stage:stage.render,direct:renderer.renderBufferDirect,render:renderer.render,reset:renderer.info.reset};
   const maxDraws=8192,maxBytes=4*1024*1024,maxMetadataBytes=4*1024*1024,maxMeasuredDraws=65536,encoder=new TextEncoder(),draws=[],objects=new Map(),geometries=new Map(),materials=new Map(),cameras=new Map(),targets=new Map(),objectRefs=new Map(),cameraRefs=new Map(),contexts=[],renderStack=[],diagnosticErrors=[],renderErrors=[],largestDraws=[],assetTotals=new Map(),meshTotals=new Map(),passTotals=new Map(),geometryTotals=new Map(),materialTotals=new Map(),featureTotals=new Map(),meshCameras=new Map();
   let retainedBytes=0,metadataBytes=0,droppedDraws=0,droppedBytes=0,aggregationDrops=0,observedDrawInvocations=0,renderInvocations=0,sumCalls=0,sumTriangles=0,resets=0,depth=0,nestedDirect=false,selected=false,finished=false,timer,resolveResult;
   const state=window.k3RenderCensus={active:true,phase:name,restored:false,cleanup:null},targetKeys=new WeakMap();let targetSequence=0;
   const promise=new Promise(resolve=>resolveResult=resolve),shadowCameras=new Map(),shadowTextures=new Map();
   stage.scene.traverse(n=>{if(n.isLight&&n.shadow){if(n.shadow.camera)shadowCameras.set(n.shadow.camera.uuid,{light:n.name||n.type,id:n.id});if(n.shadow.map?.texture)shadowTextures.set(n.shadow.map.texture.uuid,{light:n.name||n.type,id:n.id});}});
   const water=stage.scene.getObjectByName('shared-reflection-connected-H0-waters'),waterTexture=water?.material?.uniforms?.mirrorSampler?.value?.uuid;
   const text=value=>typeof value==='string'?value.slice(0,320):value;
   function reserve(value){const bytes=encoder.encode(JSON.stringify(value)).byteLength;if(retainedBytes+bytes>maxBytes){droppedBytes+=bytes;return false;}retainedBytes+=bytes;return true;}
   function reserveMetadata(value){const bytes=encoder.encode(JSON.stringify(value)).byteLength;if(metadataBytes+bytes>maxMetadataBytes)return false;metadataBytes+=bytes;return true;}
   function register(map,key,value){if(map.has(key))return true;if(!reserveMetadata(value))return false;map.set(key,value);return true;}
   const drawRange=range=>({start:range.start,count:Number.isFinite(range.count)?range.count:'Infinity'});
   function cameraInfo(camera){
    if(cameras.has(camera.uuid))return true;
    const row={uuid:camera.uuid,id:camera.id,name:text(camera.name),type:camera.type,main:camera===stage.camera,shadow:shadowCameras.get(camera.uuid)??null,position:new T.Vector3().setFromMatrixPosition(camera.matrixWorld).toArray(),projection:camera.projectionMatrix.toArray(),view:camera.matrixWorldInverse.toArray(),layers:camera.layers.mask};
    if(!register(cameras,camera.uuid,row))return false;if(!cameraRefs.has(camera.uuid))cameraRefs.set(camera.uuid,{projection:camera.projectionMatrix.clone(),view:camera.matrixWorldInverse.clone(),coordinateSystem:renderer.coordinateSystem,reversedDepth:renderer.capabilities.reversedDepthBuffer??false});return true;
   }
   function targetInfo(target){
    // RenderTarget has no uuid in this Three version. Use actual object
    // identity and retain its texture uuid, never alias offscreen work to null.
    let key='default-framebuffer';if(target){key=targetKeys.get(target);if(!key){key='render-target-'+(++targetSequence);targetKeys.set(target,key);}}if(targets.has(key))return key;
    const row={uuid:key,textureUuid:target?.texture?.uuid??null,textureName:text(target?.texture?.name??''),width:target?.width??renderer.domElement.width,height:target?.height??renderer.domElement.height,samples:target?.samples??0,colorSpace:target?.texture?.colorSpace??renderer.outputColorSpace,shadow:shadowTextures.get(target?.texture?.uuid)??null,waterMirror:!!waterTexture&&target?.texture?.uuid===waterTexture};return register(targets,key,row)?key:null;
   }
   function objectInfo(object,geometry){
    if(objects.has(object.id))return true;const ancestors=[];let asset=null;
    for(let n=object;n;n=n.parent){if(n.name)ancestors.push(text(n.name));if(n.name?.startsWith('authored:'))asset=n.name.slice(9);}
    const row={id:object.id,uuid:object.uuid,name:text(object.name),type:object.type,asset:asset??'unmapped-runtime-object',ancestors:ancestors.slice(0,14),geometryId:geometry.id,geometryUuid:geometry.uuid,positions:geometry.attributes.position?.count??null,indexCount:geometry.index?.count??null,groups:geometry.groups.length,drawRange:drawRange(geometry.drawRange),instanced:!!object.isInstancedMesh,instanceCount:object.isInstancedMesh?object.count:null,skinned:!!object.isSkinnedMesh,batched:!!object.isBatchedMesh,frustumCulled:object.frustumCulled,castShadow:object.castShadow,cellSource:text(object.userData?.spatialSource??null),sourceNames:(object.userData?.sourceNames??[]).slice(0,32).map(text),sourceNamesTotal:object.userData?.sourceNames?.length??0};
    if(!register(objects,object.id,row))return false;objectRefs.set(object.id,{object,matrix:object.matrixWorld.clone(),count:object.count,instanceVersion:object.instanceMatrix?.version});return true;
   }
   function materialInfo(material){return materials.has(material.id)||register(materials,material.id,{id:material.id,uuid:material.uuid,name:text(material.name),type:material.type,transparent:material.transparent,transmission:material.transmission??0,side:material.side,alphaTest:material.alphaTest,alphaHash:material.alphaHash});}
   function geometryInfo(geometry){return geometries.has(geometry.id)||register(geometries,geometry.id,{id:geometry.id,uuid:geometry.uuid,name:text(geometry.name),positions:geometry.attributes.position?.count??null,indexCount:geometry.index?.count??null,groups:geometry.groups.length,attributes:Object.keys(geometry.attributes),drawRange:drawRange(geometry.drawRange)});}
   function passInfo(camera,targetKey){
    const context=renderStack.at(-1),target=targets.get(targetKey),shadow=shadowCameras.get(camera.uuid);
    if(shadow)return{kind:'shadow',camera:camera.uuid,target:targetKey,light:shadow.light};
    if(target?.waterMirror)return{kind:'water-mirror',camera:camera.uuid,target:targetKey};
    if(context?.world&&context.camera===camera.uuid&&context.target===targetKey)return{kind:camera===stage.camera?'main-world':'other-world-camera',camera:camera.uuid,target:targetKey};
    if(context?.world&&context.camera===camera.uuid)return{kind:'world-camera-internal-target',camera:camera.uuid,target:targetKey,limit:'Usually Three transmission; retained as internal-target without private-render-state attribution.'};
    return{kind:'other-renderer-scene',camera:camera.uuid,target:targetKey};
   }
   function addTotal(map,key,description,row){let value=map.get(key);if(!value){value={key,...description,drawInvocations:0,calls:0,triangles:0};map.set(key,value);}value.drawInvocations++;value.calls+=row.deltaCalls;value.triangles+=row.deltaTriangles;}
   function aggregate(row){
    addTotal(assetTotals,objects.get(row.object).asset,{asset:objects.get(row.object).asset},row);addTotal(meshTotals,String(row.object),{object:objects.get(row.object)},row);addTotal(passTotals,JSON.stringify(row.pass),{pass:row.pass},row);
    addTotal(geometryTotals,String(row.geometry),{geometry:geometries.get(row.geometry)},row);addTotal(materialTotals,String(row.material),{material:materials.get(row.material)},row);
    const o=objects.get(row.object),m=materials.get(row.material),features={instanced:o.instanced,skinned:o.skinned,batched:o.batched,transparent:m.transparent,transmission:m.transmission>0,side:m.side};addTotal(featureTotals,JSON.stringify(features),{features},row);
    if(!meshCameras.has(row.object))meshCameras.set(row.object,new Set());meshCameras.get(row.object).add(row.camera);
    largestDraws.push(row);largestDraws.sort((a,b)=>b.deltaTriangles-a.deltaTriangles);if(largestDraws.length>20)largestDraws.pop();
   }
   function direct(...args){
    const beforeCalls=renderer.info.render.calls,beforeTriangles=renderer.info.render.triangles,currentTarget=renderer.getRenderTarget(),context=renderStack.at(-1);observedDrawInvocations++;if(depth++)nestedDirect=true;let thrown;
    try{return Reflect.apply(original.direct,this,args);}catch(error){thrown=error;throw error;}
    finally{
     depth--;const deltaCalls=renderer.info.render.calls-beforeCalls,deltaTriangles=renderer.info.render.triangles-beforeTriangles;sumCalls+=deltaCalls;sumTriangles+=deltaTriangles;
     try{
      if(thrown)renderErrors.push({message:thrown.message,object:args[4]?.id??null});
      if(observedDrawInvocations>maxMeasuredDraws)aggregationDrops++;
      else{
       const[camera,,geometry,material,object,group]=args,target=targetInfo(currentTarget);
       if(!target||!cameraInfo(camera)||!objectInfo(object,geometry)||!geometryInfo(geometry)||!materialInfo(material))aggregationDrops++;
       else{const row={seq:observedDrawInvocations,camera:camera.uuid,target,object:object.id,geometry:geometry.id,material:material.id,group:group?{start:group.start,count:group.count,materialIndex:group.materialIndex}:null,count:object.isInstancedMesh?object.count:geometry.isInstancedBufferGeometry?geometry.instanceCount:1,drawRange:drawRange(geometry.drawRange),before:{calls:beforeCalls,triangles:beforeTriangles},after:{calls:renderer.info.render.calls,triangles:renderer.info.render.triangles},deltaCalls,deltaTriangles,pass:passInfo(camera,target),renderContext:context?.id??null};aggregate(row);if(draws.length<maxDraws&&reserve(row))draws.push(row);else droppedDraws++;}
      }
     }catch(error){aggregationDrops++;if(diagnosticErrors.length<16)diagnosticErrors.push({where:'draw-record',message:error.message});}
    }
   }
   function render(...args){
    const context={id:renderInvocations++,world:args[0]===stage.scene,scene:args[0]?.uuid??null,camera:args[1]?.uuid??null,target:targetInfo(renderer.getRenderTarget()),depth:renderStack.length};if(contexts.length<1024&&reserveMetadata(context))contexts.push(context);else aggregationDrops++;renderStack.push(context);try{return Reflect.apply(original.render,this,args);}finally{renderStack.pop();}
   }
   function reset(...args){resets++;return Reflect.apply(original.reset,this,args);}
   function restore(){renderer.renderBufferDirect=original.direct;renderer.render=original.render;renderer.info.reset=original.reset;stage.render=original.stage;state.active=false;state.restored=renderer.renderBufferDirect===original.direct&&renderer.render===original.render&&renderer.info.reset===original.reset&&stage.render===original.stage;}
   function rank(map){
    const all=[...map.values()].sort((a,b)=>b.triangles-a.triangles||b.calls-a.calls);return{top20:all.slice(0,20),otherGroups:all.length>20?{groups:all.length-20,calls:all.slice(20).reduce((n,r)=>n+r.calls,0),triangles:all.slice(20).reduce((n,r)=>n+r.triangles,0)}:null,totalGroups:all.length};
   }
   function instanceSnapshot(){
    const ranked=[...meshTotals.values()].filter(row=>row.object.instanced).sort((a,b)=>b.triangles-a.triangles).slice(0,20),rows=[];let sphereTests=0;const maxSphereTests=50000;
    for(const entry of ranked){const ref=objectRefs.get(entry.object.id),mesh=ref.object,descriptor=objects.get(entry.object.id),cameraIds=[...meshCameras.get(mesh.id)],row={object:descriptor,totalSubmittedInstancesPerDraw:ref.count,totalBoundsSphere:mesh.boundingSphere?{center:mesh.boundingSphere.clone().applyMatrix4(ref.matrix).center.toArray(),radius:mesh.boundingSphere.clone().applyMatrix4(ref.matrix).radius}:null,totalBoundsBox:mesh.boundingBox?{min:mesh.boundingBox.clone().applyMatrix4(ref.matrix).min.toArray(),max:mesh.boundingBox.clone().applyMatrix4(ref.matrix).max.toArray()}:null,boundsBoxUnknown:mesh.boundingBox?null:'No existing aggregate box; no runtime bounds recomputation',cameras:[]};
     if(mesh.count!==ref.count||mesh.instanceMatrix.version!==ref.instanceVersion||!mesh.matrixWorld.equals(ref.matrix)){row.unknown='Instance buffer/count/world matrix changed after its sampled draw';rows.push(row);continue;}
     if(!mesh.geometry.boundingSphere){row.unknown='Existing source geometry sphere unavailable; no runtime bounds were computed';rows.push(row);continue;}
     for(const id of cameraIds){const camera=cameraRefs.get(id),frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projection,camera.view),camera.coordinateSystem,camera.reversedDepth),matrix=new T.Matrix4(),world=new T.Matrix4(),sphere=new T.Sphere();let visible=0,checked=0,unknown=null;
      for(let i=0;i<ref.count&&sphereTests<maxSphereTests;i++){mesh.getMatrixAt(i,matrix);world.multiplyMatrices(ref.matrix,matrix);const e=world.elements,columns=[[e[0],e[1],e[2]],[e[4],e[5],e[6]],[e[8],e[9],e[10]]];if(!e.every(Number.isFinite)||columns.some((a,j)=>columns.slice(j+1).some(b=>Math.abs(a.reduce((n,v,k)=>n+v*b[k],0))>1e-6*Math.max(1,Math.hypot(...a)*Math.hypot(...b))))){unknown='Non-finite or sheared transform; simple transformed-sphere upper bound not asserted';break;}sphere.copy(mesh.geometry.boundingSphere).applyMatrix4(world);if(frustum.intersectsSphere(sphere))visible++;checked++;sphereTests++;}
      if(checked!==ref.count&&!unknown)unknown='Diagnostic sphere-test budget exhausted';row.cameras.push({uuid:id,checked,total:ref.count,individualSphereVisibleUpperBound:unknown?null:visible,definitelyOutsideFrustumLowerBound:unknown?null:ref.count-visible,unknown,limit:'Individual-sphere geometric frustum upper bound only; no occlusion, pixel visibility or GPU-time inference.'});
     }rows.push(row);
    }return{rows,sphereTests,maxSphereTests};
   }
   function complete(info){
    if(finished)return;finished=true;clearTimeout(timer);restore();queueMicrotask(()=>{
     try{
      const afterStats=stage.stats(),dataComplete=aggregationDrops===0&&diagnosticErrors.length===0&&!nestedDirect,aggregateCalls=[...assetTotals.values()].reduce((n,r)=>n+r.calls,0),aggregateTriangles=[...assetTotals.values()].reduce((n,r)=>n+r.triangles,0),allMatched=sumCalls===info.totals?.calls&&sumTriangles===info.totals?.triangles&&aggregateCalls===sumCalls&&aggregateTriangles===sumTriangles,frameComplete=info.renderReturned===true&&resets===1&&contexts.some(c=>c.world&&c.camera===stage.camera.uuid)&&state.restored;
      resolveResult({...info,phase:name,completed:frameComplete&&dataComplete&&allMatched&&!renderErrors.length,frameBoundaryComplete:frameComplete,dataComplete,allDrawDeltasMatchFrameTotals:allMatched,restored:state.restored,drawLimits:{maxDraws,maxBytes,maxMeasuredDraws,maxMetadataBytes,retainedDraws:draws.length,observedDrawInvocations,retainedBytes,metadataBytes,rawDroppedDraws:droppedDraws,rawDroppedBytes:droppedBytes,rawRowsComplete:droppedDraws===0,aggregationDrops,nestedDirect},resetCount:resets,recordedTotals:{calls:sumCalls,triangles:sumTriangles},diagnosticErrors,renderErrors,contexts,cameras:[...cameras.values()],targets:[...targets.values()],aggregates:{assets:[...assetTotals.values()],passes:[...passTotals.values()],geometries:[...geometryTotals.values()],materials:[...materialTotals.values()],features:[...featureTotals.values()]},topAssets:rank(assetTotals),topMeshes:rank(meshTotals),topPasses:rank(passTotals),largestDraws:largestDraws.map(row=>({...row,objectDescriptor:objects.get(row.object),materialDescriptor:materials.get(row.material)})),instancedSnapshot:instanceSnapshot(),after:{nightBlend:afterStats.nightBlend,loaded:afterStats.loaded,loading:afterStats.loading,renderWork:afterStats.renderWork,atmosphere:afterStats.atmosphere,postprocessing:afterStats.postprocessing,camera:stage.camera.position.toArray(),body:review.motionSample?.().position},limits:['Complete bounded-map aggregation continues after raw-row8192/4MiB retention cap; rawRowsComplete explicitly reports truncation. Metadata/measurement-budget exhaustion, nesting or counter mismatch invalidates the full census.','No render-state, quality, visibility, camera, clock, transforms or geometry changes. Wrapper overhead makes this unsuitable for FPS/CPU timing.','Internal transmission targets and other renderer scenes remain explicit when not provable from public object identities.']});
     }catch(error){resolveResult({...info,phase:name,completed:false,restored:state.restored,diagnosticErrors:[...diagnosticErrors,{where:'summary',message:error.message}]});}
    });
   }
   function stageRender(...args){
    if(selected)return Reflect.apply(original.stage,this,args);
    const s=stage.stats(),eligible=name==='day-stable'?s.nightBlend<.001:name==='night-transition'?s.nightBlend>=.12&&s.nightBlend<=.88:s.nightBlend>.9995;
    if(!eligible)return Reflect.apply(original.stage,this,args);selected=true;const info={startedAt:performance.now(),before:{nightBlend:s.nightBlend,loaded:s.loaded,loading:s.loading,camera:stage.camera.position.toArray(),quaternion:stage.camera.quaternion.toArray(),body:review.motionSample?.().position,viewport:{innerWidth,innerHeight,canvasWidth:renderer.domElement.width,canvasHeight:renderer.domElement.height,pixelRatio:renderer.getPixelRatio()}},renderReturned:false};
    renderer.renderBufferDirect=direct;renderer.render=render;renderer.info.reset=reset;
    try{const value=Reflect.apply(original.stage,this,args);info.renderReturned=!(value&&typeof value.then==='function');return value;}
    catch(error){renderErrors.push({where:'stage-render',message:error.message});throw error;}
    finally{info.finishedAt=performance.now();info.totals={calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};complete(info);}
   }
   state.cleanup=()=>complete({renderReturned:false,reason:'Census cancelled before a complete frame'});stage.render=stageRender;
   timer=setTimeout(()=>complete({renderReturned:false,reason:'No eligible complete stage.render frame within timeout'}),10000);
   return await promise;
  },name);
  row.network=network.latest;phases.push(row);cleanEvents();if(!row.completed)fail('Incomplete or truncated census frame: '+name);return row;
 };
 try{
  const initialURL=page.url();if(initialURL!=='about:blank'&&!initialURL.startsWith('about:blank#')&&!initialURL.startsWith(origin+'/'))fail('Use only the owned private K3-CANVAS-QA page.');owned=true;
  await page.setViewportSize({width:1280,height:720});const response=await page.request.get(origin+'/api/world');try{const api=await response.json();sourceMetadata={build:api.world?.build,performanceFixesK3:api.world?.performanceFixesK3??null,serverTime:api.serverTime};}finally{await response.dispose();}
  const navigation=await page.goto(origin+'/public/world-v1.html?room='+room+'&review=1',{waitUntil:'domcontentloaded'});await page.bringToFront();
  await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:90000});await page.locator('#player-name').fill('绘制清单诊断房主');await page.locator('#enter').click();await page.waitForFunction(()=>worldV1Review.stats().playing,null,{timeout:15000});await page.waitForFunction(()=>document.querySelector('#host-controls')?.hidden===false,null,{timeout:10000,polling:25});
  await command('day');await page.waitForFunction(()=>worldV1Review.stage.stats().nightBlend<.001,null,{timeout:15000,polling:50});
  if(await page.evaluate(()=>worldV1Review.stats().controls.firstPerson))await page.locator('#view-button').click();await page.locator('#game').focus();
  await page.keyboard.down('w');await page.keyboard.down('Shift');try{await page.waitForFunction(()=>worldV1Review.motionSample().position.z<=43,null,{timeout:8000,polling:25});}finally{await page.keyboard.up('w');await page.keyboard.up('Shift');}
  await page.waitForTimeout(450);await page.keyboard.down('d');await page.keyboard.down('Shift');try{await page.waitForFunction(()=>worldV1Review.motionSample().position.x>=5.5,null,{timeout:4000,polling:25});}finally{await page.keyboard.up('d');await page.keyboard.up('Shift');}
  await page.waitForTimeout(1000);await page.waitForFunction(()=>{const s=worldV1Review.stage.stats();return s.loading.length===0;},null,{timeout:15000,polling:100});
  setup=await page.evaluate(()=>{const r=worldV1Review.stage.renderer,c=worldV1Review.stage.camera,gl=r.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');return{viewport:{innerWidth,innerHeight,devicePixelRatio,canvasWidth:r.domElement.width,canvasHeight:r.domElement.height,clientWidth:r.domElement.clientWidth,clientHeight:r.domElement.clientHeight,pixelRatio:r.getPixelRatio()},gpu:{userAgent:navigator.userAgent,version:gl.getParameter(gl.VERSION),shadingLanguage:gl.getParameter(gl.SHADING_LANGUAGE_VERSION),renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null},camera:{position:c.position.toArray(),quaternion:c.quaternion.toArray(),fov:c.fov,aspect:c.aspect},body:worldV1Review.motionSample().position,quality:document.querySelector('#quality')?.value,playerPositionInjected:false,cameraInjected:false,gameClockChanged:false};});
  setup.navigation={status:navigation?.status(),url:page.url(),serverAddress:await navigation?.serverAddr().catch(()=>null)};
  if(setup.quality!=='medium'||setup.viewport.innerWidth!==1280||setup.viewport.innerHeight!==720)fail('Expected actual1280x720 medium UI defaults; no quality change was applied.');
  if(Object.keys(sourceMetadata.performanceFixesK3?.sourceSha256??{}).length!==18)fail('Expected embedded18-source candidate metadata.');
  await capture('day-stable');phase='host-night-ui';await command('night');await capture('night-transition');
  await page.waitForFunction(()=>worldV1Review.stage.stats().nightBlend>.9995,null,{timeout:15000,polling:50});await capture('night-stable');
  result={completed:true};
 }catch(error){result={completed:false,error:error.message,failedPhase:phase};}
 finally{
  if(owned){await release();await page.evaluate(()=>window.k3RenderCensus?.active&&window.k3RenderCensus.cleanup?.()).catch(error=>notes.push({type:'wrapper-cleanup-error',message:error.message}));}
  const cleanup=owned?await page.evaluate(()=>({censusActive:window.k3RenderCensus?.active??false,wrappersRestored:window.k3RenderCensus?.restored??null})).catch(()=>null):null;
  if(owned)await page.goto('about:blank').catch(error=>notes.push({type:'leave-error',message:error.message}));for(const cleanupSocket of socketCleanups)cleanupSocket();page.off('pageerror',onError);page.off('console',onConsole);page.off('websocket',onSocket);
  result={...result,runId,room,origin,sourceMetadata,setup,phases,network,cleanup,errors,consoleErrors,notes,qaLeft:page.url()==='about:blank',scope:'Owned loopback actual UI host and WASD route; three complete real stage.render frames only. No injected player/camera/clock, no visibility/quality changes or added render calls. Draw and snapshot instrumentation is diagnostic overhead, not FPS acceptance.',limits:['Natural third-person camera remains live; this deliberately does not freeze or inject the old night-profile camera. Compare actual captured positions/quaternions.','One UI-host player replaces the earlier two-player/lightweight-host diagnostic; counts cannot be treated as an identical-player strict A/B.','Each complete stage.render must reset renderer.info exactly once and full bounded aggregation must match its complete totals. Raw retention caps are reported separately; missing metadata/aggregation, unsupported nesting or mismatch invalidates the census.','Instance sphere tests are an offline same-camera geometric visibility upper bound, capped at50000; unknown or changed buffers remain explicit.'],formalPerformanceAcceptance:false};
 }
 return result;
}
