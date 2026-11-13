async page=>{
 await page.keyboard.press('m');
 await page.getByRole('button',{name:'暮光大街与月蚀湖',exact:true}).click();
 await page.waitForFunction(()=>window.worldV1Review.stats().self.action?.zoneId==='entry',{timeout:5000});
 await page.waitForFunction(()=>!window.worldV1Review.stats().self.action,{timeout:10000});
 await page.waitForTimeout(300);
 await page.screenshot({path:'output/playwright/park-d-return-main.png'});
 return await page.evaluate(()=>{const r=window.parkDVerification,s=window.worldV1Review.stats();r.returnMain={self:s.self,controls:s.controls,loaded:s.loaded,build:document.querySelector('#hud small').textContent};r.errors=[...new Set(window.parkDErrors||[])];r.finishedAt=Date.now();r.fixture={url:location.href,viewport:[innerWidth,innerHeight,devicePixelRatio],nativeUIOnly:true,noForcedCoordinates:true,ghostIntegrationNotIncluded:true};return r;});
}
