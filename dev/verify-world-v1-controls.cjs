async page=>{
 const checks=[],errors=[],sentInputs=[];page.on('pageerror',e=>errors.push(String(e)));page.on('websocket',socket=>socket.on('framesent',frame=>{try{const p=JSON.parse(frame.payload);if(p.type==='input')sentInputs.push({at:Date.now(),input:p});}catch{}}));
 const read=()=>page.evaluate(()=>{const s=window.worldV1Review.stats();return{self:s.self,controls:s.controls,loaded:s.loaded,fps:s.fps};});
 const check=(id,pass,evidence)=>checks.push({id,pass:!!pass,evidence});
 const hold=async(key,ms)=>{await page.keyboard.down(key);await page.waitForTimeout(ms);await page.keyboard.up(key);await page.waitForTimeout(120);};
 const drag=async(dx,dy)=>{await page.mouse.move(550,420);await page.mouse.down();await page.mouse.move(550+dx,420+dy,{steps:12});await page.mouse.up();await page.waitForTimeout(150);};
 if(await page.evaluate(()=>window.worldV1Review?.stats().playing))await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:120000});
 if(!await page.evaluate(()=>window.worldV1Review.stats().playing))await page.getByRole('button',{name:'进入乐园',exact:true}).click();
 await page.waitForFunction(()=>window.worldV1Review.stats().playing);
 let before=await read();await hold('w',600);let after=await read();
 check('walk-without-pointer-lock',!before.controls.pointerLocked&&after.self.position.z<before.self.position.z-1,{before:before.self.position,after:after.self.position});
 before=after;await drag(150,-60);after=await read();
 check('unlocked-drag-yaw-pitch',!after.controls.pointerLocked&&after.controls.yaw<before.controls.yaw-.2&&after.controls.pitch>before.controls.pitch+.08,{before:before.controls,after:after.controls});
 before=after;await hold('w',650);after=await read();
 check('walk-relative-to-changed-heading',after.self.position.x>before.self.position.x+.4&&after.self.position.z<before.self.position.z-.8,{before:before.self.position,after:after.self.position,yaw:after.controls.yaw});
 before=after;await hold('d',450);after=await read();
 check('strafe-does-not-snap-view',after.self.position.x>before.self.position.x+.8&&Math.abs(after.controls.yaw-before.controls.yaw)<.001,{before:before.self.position,after:after.self.position});
 before=after;await hold('ArrowRight',400);await hold('ArrowUp',300);after=await read();
 check('keyboard-turn-and-look-up',after.controls.yaw<before.controls.yaw-.3&&after.controls.pitch>before.controls.pitch+.2,{before:before.controls,after:after.controls});
 await page.keyboard.press('v');before=await read();await drag(-100,30);after=await read();
 check('first-person-unlocked-look',after.controls.firstPerson&&after.controls.yaw>before.controls.yaw+.15,{before:before.controls,after:after.controls});
 await page.getByRole('button',{name:'鼠标跟随',exact:true}).click();await page.waitForTimeout(400);before=await read();
 if(before.controls.pointerLocked){await page.mouse.move(850,430,{steps:10});await page.waitForTimeout(120);after=await read();check('native-pointer-lock-look',Math.abs(after.controls.yaw-before.controls.yaw)>.05,{before:before.controls,after:after.controls});await page.keyboard.press('Escape');await page.waitForTimeout(250);after=await read();check('escape-unlocks-native-pointer',!after.controls.pointerLocked,after.controls);}
 else check('native-pointer-lock-look',false,{reason:'Native lock did not activate in this browser',controls:before.controls});
 // Failure fixture exercises the denied API branch without requiring the test browser to deny a permission.
 await page.evaluate(()=>{const c=document.querySelector('#game');window.savedWorldLock=c.requestPointerLock;c.requestPointerLock=()=>Promise.reject(new DOMException('Test: unavailable in embedded browser','NotSupportedError'));});
 await page.getByRole('button',{name:'鼠标跟随',exact:true}).click();await page.waitForTimeout(180);before=await read();await drag(120,0);after=await read();
 check('rejected-pointer-lock-falls-back-to-drag',before.controls.pointerLockFailed&&!after.controls.pointerLocked&&after.controls.yaw<before.controls.yaw-.15,{before:before.controls,after:after.controls,notice:await page.locator('#notice').textContent()});
 await page.evaluate(()=>{document.querySelector('#game').requestPointerLock=window.savedWorldLock;delete window.savedWorldLock;});
 await page.getByRole('button',{name:'地图 M',exact:true}).click();before=await read();await hold('ArrowRight',300);await hold('w',300);after=await read();
 check('modal-blocks-look-and-movement',Math.abs(after.controls.yaw-before.controls.yaw)<.001&&Math.hypot(after.self.position.x-before.self.position.x,after.self.position.z-before.self.position.z)<.3,{before:before.controls,after:after.controls});
 await page.locator('#map .close').click();before=await read();await hold('ArrowLeft',300);after=await read();
 check('closing-modal-restores-controls',after.controls.yaw>before.controls.yaw+.2,{before:before.controls,after:after.controls,focused:await page.evaluate(()=>document.activeElement.id)});
 await page.keyboard.press('v');await page.keyboard.down('w');await page.waitForTimeout(250);await page.keyboard.press('Space');await page.waitForTimeout(350);before=await read();await page.waitForTimeout(1000);await page.keyboard.up('w');after=await read();
 check('jump-keeps-horizontal-movement',before.self.action?.kind==='jump'&&Math.hypot(after.self.position.x-before.self.position.x,after.self.position.z-before.self.position.z)>.8,{air:before.self,after:after.self.position});
 await page.keyboard.press('f');await page.waitForTimeout(2300);before=await read();await page.keyboard.down('w');await hold('Space',500);await page.keyboard.up('w');after=await read();
 check('flight-climb-and-forward',before.self.mode==='fly'&&after.self.position.y>before.self.position.y+1.5&&Math.hypot(after.self.position.x-before.self.position.x,after.self.position.z-before.self.position.z)>2,{before:before.self.position,after:after.self.position});
 // Playwright explicitly enables focus emulation for every Chromium page.
 // Disable that override here so opening another page produces a genuine blur.
 const focusSession=await page.context().newCDPSession(page);await focusSession.send('Emulation.setFocusEmulationEnabled',{enabled:false});await page.bringToFront();
 await page.keyboard.down('w');await page.waitForTimeout(200);const priorInputs=sentInputs.length,blurAt=Date.now(),blank=await page.context().newPage(),blankSession=await page.context().newCDPSession(blank);await blankSession.send('Emulation.setFocusEmulationEnabled',{enabled:false});await blank.goto('about:blank');await blank.bringToFront();await blank.waitForTimeout(180);const actuallyBlurred=await page.evaluate(()=>!document.hasFocus()),stop=sentInputs.slice(priorInputs).find(p=>p.input.forward===0&&p.input.strafe===0&&p.input.lift===0&&!p.input.sprint);await blank.close();await page.bringToFront();await page.keyboard.up('w');await focusSession.send('Emulation.setFocusEmulationEnabled',{enabled:true});await focusSession.detach();
 check('native-tab-blur-sends-immediate-neutral-input',actuallyBlurred&&stop&&stop.at-blurAt<300,{actuallyBlurred,latencyMs:stop?.at-blurAt,packet:stop?.input,source:'A real blank browser page takes focus after disabling Playwright focus emulation; actual WebSocket frames are observed outside the page. No synthetic DOM blur.'});
 check('no-uncaught-browser-errors',errors.length===0,errors);
 await page.screenshot({path:'output/playwright/world-v1/controls-fallback.png'});
 const report={time:new Date().toISOString(),scope:'Actual desktop browser, native mouse/keyboard and real tab blur inputs. Review hook reads diagnostics. Denied API branch uses a page-local rejection fixture; this is not a test of the Codex embedded browser itself.',checks,errors,passed:checks.filter(c=>c.pass).length,failed:checks.filter(c=>!c.pass).map(c=>c.id),stats:await read()};
 await page.evaluate(r=>window.worldControlsVerification=r,report);return report;
}
