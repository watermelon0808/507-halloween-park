async page=>{
 const started=await page.evaluate(()=>window.hPublicStarted),errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:55000});}catch{return{ready:false,elapsedMs:Date.now()-started,errors,loading:await page.locator('#load-text').textContent()};}
 const observedReadyMs=Date.now()-started;if(!await page.evaluate(()=>worldV1Review.stats().playing)){await page.locator('#enter').click();await page.waitForFunction(()=>worldV1Review.stats().playing,null,{timeout:15000});}await page.screenshot({path:'output/playwright/H1-public-entry.png'});
 const before=await page.evaluate(()=>{const s=worldV1Review.stats();return{p:s.self.position,yaw:s.controls.yaw};});await page.keyboard.down('w');await page.waitForTimeout(700);await page.keyboard.up('w');await page.waitForTimeout(300);const after=await page.evaluate(()=>{const s=worldV1Review.stats();return{p:s.self.position,playing:s.playing,version:document.querySelector('#hud small').textContent,loaded:s.loaded};});
 return{ready:true,observedReadyMs,elapsedMs:Date.now()-started,before,after,errors,scope:'Actual public HTTPS/WSS browser on this PC, resumed readiness observation and native W/release. Earliest ready instant may precede this observation; not independent-device acceptance or controlled bandwidth comparison.'};
}
