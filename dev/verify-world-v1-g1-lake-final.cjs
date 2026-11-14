async page=>{
 const errors=[],consoleErrors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')consoleErrors.push(m.text());});
 await page.reload();await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:120000});await page.click('#enter');await page.waitForFunction(()=>worldV1Review.stats().playing);
 const host=async mode=>{await page.click('#settings-button');await page.locator('#settings [data-host="'+mode+'"]').click();await page.locator('#settings .close').click();};
 const before=await page.evaluate(()=>worldV1Review.stats().self.travelEpoch||0);await page.click('#map-button');await page.locator('#destinations button[data-destination="lake:lake-waterstage"]').click();await page.waitForFunction(before=>{const s=worldV1Review.stats().self;return s.travelEpoch>before&&!s.action;},before,{timeout:45000});
 const arrival=await page.evaluate(()=>worldV1Review.stats().self.position);await host('day');await page.waitForTimeout(250);await host('night');await page.waitForTimeout(2500);
 const prompt=await page.locator('#interact').textContent();await page.keyboard.press('e');await page.waitForTimeout(3600);
 const show=await page.evaluate(()=>worldV1Review.stats().lake);await page.evaluate(()=>worldV1Review.setCamera([70,11,-230],[0,12,-390]));await page.waitForTimeout(1500);await page.screenshot({path:'output/playwright/G1-lake-final-night.png'});
 const night=await page.evaluate(()=>{const s=worldV1Review.stats();return{fps:s.fps,calls:s.calls,triangles:s.triangles,water:s.renderWork.reflection,nightBlend:s.nightBlend,lake:s.lake};});await host('day');await page.waitForTimeout(2700);await page.screenshot({path:'output/playwright/G1-lake-final-day.png'});
 return{scope:'Native map travel, host day/night buttons and E at the actual shore switch. Same fixed review camera for day/night captures, no player-position injection.',arrival,prompt,show,night,day:await page.evaluate(()=>({lake:worldV1Review.stats().lake,nightBlend:worldV1Review.stats().nightBlend})),errors,consoleErrors};
}
