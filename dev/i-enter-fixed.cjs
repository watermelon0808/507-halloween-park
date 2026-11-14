async page=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.bringToFront();await page.setViewportSize({width:1280,height:720});
 await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:60000,polling:100});
 await page.locator('#enter').click();
 await page.waitForFunction(()=>worldV1Review.stats().playing,null,{timeout:10000,polling:100});
 await page.locator('#settings-button').click();
 await page.locator('#settings [data-host="night"]').click();
 await page.locator('#settings .close').click();
 await page.locator('#game').focus();await page.waitForTimeout(600);
 return {url:page.url(),stats:await page.evaluate(()=>{const s=worldV1Review.stats();return {playing:s.playing,ready:s.ready,p:s.self.position,choice:document.querySelector('#aim-mode').value};}),errors};
}
