async page=>{
 await page.setViewportSize({width:1280,height:800});
 const errors=[],consoleErrors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')consoleErrors.push(m.text());});
 const read=()=>page.evaluate(()=>{const s=worldV1Review.stats();return{p:s.self.position,yaw:s.controls.yaw,pitch:s.controls.pitch,pointerLocked:s.controls.pointerLocked,firstPerson:s.controls.firstPerson};});
 async function aim(x,z,pitch){for(let i=0;i<9;i++){const s=await read();if(s.pointerLocked){await page.keyboard.press('Escape');continue;}const a=Math.atan2(-(x-s.p.x),-(z-s.p.z)),d=Math.atan2(Math.sin(a-s.yaw),Math.cos(a-s.yaw)),dp=pitch-s.pitch;if(Math.abs(d)<.012&&Math.abs(dp)<.012)return;await page.mouse.move(640,360);await page.mouse.down();await page.mouse.move(640+Math.max(-500,Math.min(500,-d/.002)),360+Math.max(-250,Math.min(250,-dp/.002)),{steps:3});await page.mouse.up();}}
 async function go(x,z){for(let n=0;n<35;n++){const s=await read(),d=Math.hypot(x-s.p.x,z-s.p.z);if(d<.14)return;await aim(x,z,s.pitch);await page.keyboard.down('w');await page.waitForTimeout(Math.min(350,Math.max(30,(d-.08)/3.8*1000)));await page.keyboard.up('w');await page.waitForTimeout(80);}throw Error('Fixture walking blocked '+JSON.stringify(await read()));}
 await page.locator('#game').focus();await page.keyboard.press('e');await page.waitForTimeout(400);
 await go(-24.397969,-133.857048);await aim(-26.3,-135,.978886);await page.waitForTimeout(700);
 const frames=[];for(const mode of ['night','day']){await page.locator('#settings-button').click();await page.locator('#host-controls button[data-host="'+mode+'"]').click();await page.locator('#settings .close').click();await page.waitForFunction(mode=>{const b=worldV1Review.stats().nightBlend;return mode==='night'?b>.999:b<.001;},mode,{timeout:15000});await page.screenshot({path:'output/playwright/K-paper-fixture-'+mode+'.png'});frames.push({mode,...await read(),camera:await page.evaluate(()=>worldV1Review.cameraStats())});}
 await page.locator('#settings-button').click();await page.locator('#host-controls button[data-host="night"]').click();await page.locator('#settings .close').click();
 return{frames,errors,consoleErrors,scope:'Native W walking and mouse-drag look, real host day/night controls; no camera, clock, scene or player-state injection.'};
}
