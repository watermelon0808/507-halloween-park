async page => {
 const errors=[], packets=[], checks=[];
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('websocket',ws=>ws.on('framesent',f=>{try{const p=JSON.parse(f.payload);if(p.type==='host'||p.type==='action')packets.push(p);}catch{}}));
 await page.goto('https://header-develop-fred-depth.trycloudflare.com/public/world-v1.html?room=ROLLBACK_PUBLIC_QA&v=20261118T3&review=1');
 const cdp=await page.context().newCDPSession(page);await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:true});await page.bringToFront();
 await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:180000});
 await page.getByRole('textbox',{name:'你的名字',exact:true}).fill('公网骷髅验收');await page.getByRole('button',{name:'进入乐园',exact:true}).click();await page.waitForFunction(()=>worldV1Review.stats().playing);
 const read=()=>page.evaluate(()=>{const r=worldV1Review,s=r.stats(),a=r.stage.scene.children.find(n=>n.userData.playerId===s.self?.id);return{...r.motionSample(),mode:s.self.mode,ready:s.ready,playing:s.playing,skeletonRig:!!a?.getObjectByName('skeleton-flight-rig'),firstPerson:s.controls.firstPerson,fps:s.fps,time:document.querySelector('#time-label').textContent,build:document.querySelector('#hud small').textContent};});
 const check=(id,passed,evidence)=>checks.push({id,passed:!!passed,evidence});
 const initial=await read();check('public-T3-skeleton-boot',initial.ready&&initial.playing&&initial.skeletonRig&&initial.build.includes('20261118T3'),initial);
 await page.keyboard.down('Shift');await page.keyboard.down('w');await page.keyboard.press('Space');await page.waitForTimeout(1200);await page.keyboard.up('w');await page.keyboard.up('Shift');const ran=await read();check('public-run-and-jump-progress',Math.hypot(ran.position.x-initial.position.x,ran.position.z-initial.position.z)>3&&ran.prediction.jumpConfirmations>=1,{before:initial.position,after:ran.position,jumps:ran.prediction.jumpConfirmations});
 await page.keyboard.press('f');await page.waitForFunction(()=>{const p=worldV1Review.stats().self;return p.mode==='fly'&&!p.action;},null,{timeout:15000});
 const hover=await read();await page.keyboard.down('w');await page.keyboard.down('Space');await page.waitForTimeout(650);await page.keyboard.up('w');await page.keyboard.up('Space');const fly=await read();check('public-flight-horizontal-and-ascent',fly.mode==='fly'&&fly.position.y>hover.position.y+1&&Math.hypot(fly.position.x-hover.position.x,fly.position.z-hover.position.z)>2,{before:hover.position,after:fly.position});
 await page.getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('button',{name:'切换万圣夜',exact:true}).click();await page.getByRole('button',{name:'关闭设置',exact:true}).click();await page.waitForTimeout(800);
 await page.keyboard.press('v');await page.keyboard.down('w');await page.keyboard.press('z');await page.waitForTimeout(800);const casting=await read();await page.keyboard.up('w');await page.waitForTimeout(2200);const castEnd=await read();check('public-night-fire-cast-completes',casting.time.includes('万圣')&&casting.action?.kind==='cast'&&!castEnd.action&&castEnd.playing,{casting,castEnd});
 await page.screenshot({path:'output/tonight-20261118/rollback-T3-public-skeleton-flight.png'});
 await page.keyboard.down('ControlLeft');await page.waitForTimeout(800);await page.keyboard.up('ControlLeft');await page.keyboard.press('f');await page.waitForFunction(()=>{const p=worldV1Review.stats().self;return p.mode==='walk'&&!p.action;},null,{timeout:12000});const landed=await read();check('public-F-landing-completes',landed.grounded&&landed.mode==='walk',landed);
 await page.screenshot({path:'output/tonight-20261118/rollback-T3-public-skeleton-landed.png'});check('no-uncaught-public-browser-errors',errors.length===0,errors);
 const result={testedAt:new Date().toISOString(),scope:'One headed Chrome public HTTPS, native keys and real host settings UI; no forced game state or position.',checks,packets,errors,passed:checks.every(c=>c.passed)};await page.evaluate(r=>window.rollbackPublicResult=r,result);return result;
}
