async page=>{
 const checks=[],errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.setViewportSize({width:1280,height:800});
 const read=()=>page.evaluate(()=>{const s=window.worldV1Review.stats();return{self:s.self,presentation:s.presentation,controls:s.controls,fps:s.fps};});
 const check=(id,pass,evidence)=>checks.push({id,passed:!!pass,evidence});
 const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
 await page.goto('http://127.0.0.1:8790/public/world-v1.html?room=MOTION_QA&review=1');
 if(await page.evaluate(()=>!!window.worldMotionDelayFixture))throw new Error('Open a fresh QA browser before running; an existing delay fixture would contaminate the baseline.');
 await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:120000});
 await page.getByRole('button',{name:'进入乐园',exact:true}).click();await page.waitForFunction(()=>window.worldV1Review.stats().playing);await page.waitForTimeout(800);
 for(const[key,heading]of[['w',0],['s',Math.PI],['a',Math.PI/2],['d',-Math.PI/2]]){
  await page.keyboard.down(key);await page.waitForTimeout(750);const s=await read();await page.keyboard.up(key);await page.waitForTimeout(150);
  check('body-faces-'+key,Math.abs(wrap(s.presentation.bodyYaw-heading))<.12&&Math.abs(s.controls.yaw)<.001,{heading:s.presentation.bodyYaw,lookYaw:s.controls.yaw,velocity:s.self.velocity});
  if(key==='s')await page.screenshot({path:'output/playwright/world-v1/motion-front-walking.png'});
 }
 async function sampleFrames(frames){return await page.evaluate(frames=>new Promise(resolve=>{const rows=[];function sample(){const s=window.worldV1Review.stats();rows.push({time:performance.now(),position:s.presentation.position,camera:s.presentation.camera,prediction:s.presentation.prediction});if(rows.length<frames)requestAnimationFrame(sample);else resolve(rows);}requestAnimationFrame(sample);}),frames);}
 await page.waitForTimeout(650);const stationary=await sampleFrames(45);const stationaryMotion=Math.max(...stationary.map(p=>Math.hypot(...p.camera.map((v,i)=>v-stationary[0].camera[i]))));
 check('stationary-camera-stays-still',stationaryMotion<.008,{maximumMovementMetres:stationaryMotion});
 await page.keyboard.down('w');const walking=await sampleFrames(90);await page.keyboard.up('w');
 function metrics(rows){let reverse=0,relative=0,maxFrameMs=0,maxSpeed=0;const initial=rows[0],arm=initial.camera.map((v,i)=>v-[initial.position.x,initial.position.y,initial.position.z][i]);for(let i=1;i<rows.length;i++){const a=rows[i-1],b=rows[i],dt=(b.time-a.time)/1000;reverse=Math.max(reverse,b.position.z-a.position.z);relative=Math.max(relative,Math.hypot(...b.camera.map((v,j)=>v-[b.position.x,b.position.y,b.position.z][j]-arm[j])));maxFrameMs=Math.max(maxFrameMs,dt*1000);maxSpeed=Math.max(maxSpeed,Math.hypot(b.position.x-a.position.x,b.position.y-a.position.y,b.position.z-a.position.z)/dt);}return{maxReverseMetres:reverse,maxCameraBodyRelativeDriftMetres:relative,maxFrameMs,maxSpeed,coveredMetres:rows[0].position.z-rows.at(-1).position.z};}
 const m=metrics(walking);check('walking-no-packet-snapback',m.maxReverseMetres<.01&&m.maxCameraBodyRelativeDriftMetres<.025&&m.coveredMetres>1,m);
 await page.keyboard.press('v');await page.keyboard.down('s');await page.waitForTimeout(350);const first=await sampleFrames(35);await page.keyboard.up('s');const fp=await read();check('first-person-follows-same-presentation',fp.controls.firstPerson&&Math.max(...first.map(s=>Math.hypot(s.camera[0]-s.position.x,s.camera[2]-s.position.z)))<.001,fp.presentation);await page.keyboard.press('v');
 await page.keyboard.press('f');await page.waitForTimeout(2200);const mount=await read();await page.keyboard.down('w');await page.keyboard.down('Space');await page.waitForTimeout(550);await page.keyboard.up('Space');await page.keyboard.up('w');const flight=await read();check('flight-forward-and-rise-survive-replay',flight.self.mode==='fly'&&flight.self.position.y>mount.self.position.y+2&&flight.self.position.z<mount.self.position.z-3,{before:mount.self.position,after:flight.self.position});
 await page.keyboard.press('f');await page.waitForTimeout(3600);const landed=await read();check('landing-completes-after-reconciliation',landed.self.mode==='walk'&&!landed.self.action,{mode:landed.self.mode,action:landed.self.action});
 // Only this QA page delays authoritative state messages by varying 0–35ms.
 // The real WebSocket and server input path remain intact.
 await page.addInitScript(()=>{window.worldMotionDelayFixture=true;const Native=window.WebSocket;window.WebSocket=class extends Native{set onmessage(listener){let count=0;super.onmessage=event=>{let delay=0;try{if(JSON.parse(event.data).type==='state')delay=[0,35,9,23][count++%4];}catch{}setTimeout(()=>listener.call(this,event),delay);};}};});
 await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:120000});await page.getByRole('button',{name:'进入乐园',exact:true}).click();await page.waitForFunction(()=>window.worldV1Review.stats().playing);await page.waitForTimeout(600);
 await page.keyboard.down('w');const jittered=await sampleFrames(100);await page.keyboard.up('w');const j=metrics(jittered);check('actual-websocket-with-client-delay-fixture-remains-continuous',j.maxReverseMetres<.015&&j.maxCameraBodyRelativeDriftMetres<.025&&j.coveredMetres>1,j);
 check('runtime-no-browser-errors',errors.length===0,errors);
 const report={time:new Date().toISOString(),scope:'Real browser inputs with readonly motion diagnostics. Second pass adds an explicit QA-only 0–35ms state-message delay fixture, not a twenty-device network benchmark.',checks,errors,passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).map(c=>c.id),stats:await read()};await page.evaluate(r=>window.worldMotionVerification=r,report);return report;
}
