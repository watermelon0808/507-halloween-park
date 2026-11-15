async page=>{
 const local='http://127.0.0.1:8799',errors=[],consoleErrors=[],transport={messages:0,applicationBytes:0,binaryFrames:0,opened:false,closed:false,error:null};
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')consoleErrors.push(m.text());});
 const invite=await(await page.request.get(local+'/assets/world-v1/preview/access.json')).json();
 // Keep the real public HTML origin and native WebSocket. Fetch only large
 // scenery/code/API resources from loopback to isolate WAN control testing.
 await page.route(invite.publicOrigin+'/**',async route=>{
  const url=new URL(route.request().url());if(!['/assets/','/src/','/vendor/','/api/'].some(prefix=>url.pathname.startsWith(prefix))){await route.continue();return;}
  const range=route.request().headers().range,response=await page.request.get(local+url.pathname+url.search,{headers:{'Accept-Encoding':'identity',...(range?{Range:range}:{})}}),headers={'content-type':response.headers()['content-type']||'application/octet-stream'};
  if(response.headers()['content-range'])headers['content-range']=response.headers()['content-range'];await route.fulfill({status:response.status(),headers,body:await response.body()});
 });
 page.on('websocket',socket=>{socket.on('framesent',()=>{transport.opened=true;});socket.on('framereceived',frame=>{transport.messages++;transport.applicationBytes+=typeof frame.payload==='string'?Buffer.byteLength(frame.payload):frame.payload.length;if(typeof frame.payload!=='string')transport.binaryFrames++;});socket.on('socketerror',error=>{transport.error=error;});socket.on('close',()=>{transport.closed=true;});});
 await page.goto(invite.publicOrigin+'/public/world-v1.html?room=K2_NATIVE_QA&v=20261115K2&review=1',{waitUntil:'domcontentloaded'});await page.bringToFront();
 const started=Date.now(),checkpoints=[];let result;
 const stats=()=>page.evaluate(()=>{const s=worldV1Review.stats();return{fps:s.fps,position:s.self?.position,mode:s.self?.mode,action:s.self?.action,aim:[s.self?.aimYaw,s.self?.aimPitch],prediction:s.presentation.prediction,clock:s.presentation.clock,playing:s.playing};}).then(s=>{checkpoints.push(s);return s;});
 try{
  await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:90000});
  await page.locator('#player-name').fill('联机修复实测');await page.locator('#enter').click();await page.waitForFunction(()=>worldV1Review.stats().playing,null,{timeout:20000});
  await page.locator('#game').focus();const before=await stats();
  await page.evaluate(()=>{
   window.k2MovementObservation={running:true,phase:'idle',frames:[]};
   let previous=0;const record=at=>{const probe=window.k2MovementObservation;if(!probe.running)return;if(at-previous>=100){previous=at;const s=worldV1Review.stats(),r=document.querySelector('#crosshair').getBoundingClientRect();probe.frames.push({at,phase:probe.phase,p:{...s.presentation.position},yaw:s.controls.yaw,reticleHidden:document.querySelector('#crosshair').hidden,centreError:Math.hypot(r.x+r.width/2-innerWidth/2,r.y+r.height/2-innerHeight/2)});}requestAnimationFrame(record);};requestAnimationFrame(record);
  });
  await page.evaluate(()=>k2MovementObservation.phase='sprint');await page.keyboard.down('Shift');await page.keyboard.down('w');await page.waitForTimeout(2200);
  await page.evaluate(()=>k2MovementObservation.phase='turn');await page.keyboard.down('ArrowRight');await page.waitForTimeout(650);await page.keyboard.up('ArrowRight');await page.waitForTimeout(900);
  await page.keyboard.up('w');await page.keyboard.up('Shift');await page.evaluate(()=>k2MovementObservation.phase='stop');await page.waitForTimeout(1400);const stopped=await stats();
  await page.keyboard.press('f');await page.waitForFunction(()=>worldV1Review.stats().self.action?.kind==='broom-takeoff',null,{timeout:8000});await page.keyboard.down('Space');await page.waitForFunction(()=>worldV1Review.stats().self.mode==='fly'&&!worldV1Review.stats().self.action,null,{timeout:10000});
  await page.evaluate(()=>k2MovementObservation.phase='flight');await page.keyboard.down('w');await page.keyboard.down('Shift');await page.keyboard.down('Space');await page.waitForTimeout(1600);await page.keyboard.up('Space');await page.keyboard.down('Control');await page.waitForTimeout(900);await page.keyboard.up('Control');await page.keyboard.up('w');await page.keyboard.up('Shift');const flew=await stats();
  await page.locator('#settings-button').click();await page.locator('[data-host="night"]').click();await page.locator('#settings .close').click();await page.waitForTimeout(700);await page.locator('#game').focus();await page.keyboard.press('z');await page.waitForFunction(()=>worldV1Review.stats().self.action?.element==='fire',null,{timeout:5000});const cast=await stats();
  await page.keyboard.down('ArrowLeft');await page.waitForTimeout(500);await page.keyboard.up('ArrowLeft');await page.waitForFunction(()=>!worldV1Review.stats().self.action,null,{timeout:8000});const afterCast=await stats();
  await page.evaluate(()=>k2MovementObservation.phase='landing');await page.keyboard.down('Control');await page.waitForFunction(()=>worldV1Review.stats().self.position.y<10,null,{timeout:12000});await page.keyboard.up('Control');await page.waitForTimeout(800);await page.keyboard.press('f');await page.waitForFunction(()=>{const s=worldV1Review.stats().self;return s.mode==='walk'&&!s.action;},null,{timeout:15000});const landed=await stats();
  await page.evaluate(()=>k2MovementObservation.phase='jump');await page.keyboard.press('Space');await page.waitForFunction(()=>!worldV1Review.stats().self.grounded,null,{timeout:5000});await page.waitForFunction(()=>{const s=worldV1Review.stats().self;return s.grounded&&!s.action;},null,{timeout:6000});const after=await stats();
  const observation=await page.evaluate(()=>{k2MovementObservation.running=false;return{movement:k2MovementObservation.frames,build:document.querySelector('#hud small').textContent};});
  const frames=observation.movement,summary={samples:frames.length,maxReticleCentreError:Math.max(...frames.filter(f=>!f.reticleHidden).map(f=>f.centreError)),maxSprintBackwardStep:0,maxSprintSideStep:0,stopDrift:0};
  let stopOrigin;for(let i=1;i<frames.length;i++){const p=frames[i-1],q=frames[i],x=q.p.x-p.p.x,z=q.p.z-p.p.z;if(q.phase==='sprint'&&p.phase===q.phase){summary.maxSprintBackwardStep=Math.max(summary.maxSprintBackwardStep,Math.sin(q.yaw)*x+Math.cos(q.yaw)*z);summary.maxSprintSideStep=Math.max(summary.maxSprintSideStep,Math.abs(Math.cos(q.yaw)*x-Math.sin(q.yaw)*z));}if(q.phase==='stop'){stopOrigin??=q.p;summary.stopDrift=Math.max(summary.stopDrift,Math.hypot(q.p.x-stopOrigin.x,q.p.z-stopOrigin.z));}}
  result={ready:true,elapsedMs:Date.now()-started,before,stopped,flew,cast,afterCast,landed,jumpCompleted:true,after,summary,transport:{...transport},build:observation.build,errors,consoleErrors,scope:'Native UI/keyboard and public HTML origin, loopback model/code/API downloads, actual public WSS from host PC, isolated QA room. Not independent mainland/HK devices or cold loading.'};
 }catch(error){result={ready:!!await page.evaluate(()=>window.worldV1Review?.stats().ready),error:error.message,errors,consoleErrors,transport:{...transport},connection:await page.locator('#connection').textContent(),notice:await page.locator('#notice').textContent(),loading:await page.locator('#load-text').textContent()};}
 finally{for(const key of['w','Shift','ArrowLeft','ArrowRight','Space','Control'])await page.keyboard.up(key).catch(()=>{});await page.goto('about:blank');await page.unrouteAll({behavior:'wait'});}
 return{...result,checkpoints,qaLeft:true};
}
