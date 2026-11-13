async page=>{
 await page.setViewportSize({width:1440,height:900});await page.addInitScript(()=>{window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));});
 await page.goto('https://navy-experimental-fuji-drinking.trycloudflare.com/public/world-v1.html?room=PUBLIC_E_VERIFY&review=1',{waitUntil:'domcontentloaded'});const cdp=await page.context().newCDPSession(page);await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:true});await page.bringToFront();
 await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:180000});await page.locator('#enter').click();await page.waitForFunction(()=>worldV1Review.stats().playing,null,{timeout:30000});
 await page.screenshot({path:'output/playwright/world-v1-E-public-entry.png'});return await page.evaluate(()=>({errors:qaErrors,ready:worldV1Review.stats().ready,playing:worldV1Review.stats().playing,loaded:worldV1Review.stats().loaded,position:worldV1Review.stats().self.position,camera:worldV1Review.cameraStats(),header:document.querySelector('#hud small').textContent}));
}
