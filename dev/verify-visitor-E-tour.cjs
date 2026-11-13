async page=>{
 const results=[];await page.locator('#map-button').click();await page.screenshot({path:'output/playwright/world-v1-E-map.png'});results.push(await page.evaluate(()=>({test:'map',groups:document.querySelectorAll('#destinations details').length,here:document.querySelector('#map-player').textContent,distances:document.querySelector('#destinations button small').textContent,backdrop:getComputedStyle(document.querySelector('#map'),'::backdrop').backgroundColor,hudVisibility:getComputedStyle(document.querySelector('#hud')).visibility})));
 const names={ancient:'灯尽古都',sky:'坠月天域',ocean:'沉冠海国',underground:'灰烬深城',forest:'噬影密林',academy:'黑月学院',anime:'结界之都'};
 for(const id of Object.keys(names)){
  if(!(await page.locator('#map').evaluate(e=>e.open)))await page.locator('#map-button').click();await page.locator(`#destinations details[data-region="${id}"]`).evaluate(e=>e.open=true);await page.locator(`#destinations button[data-destination="${id}"]`).click();
  await page.waitForFunction(id=>worldV1Review.stats().self.action?.zoneId===id&&worldV1Review.stats().self.action?.applied,id,{timeout:90000});await page.waitForTimeout(1000);await page.keyboard.press('KeyE');await page.waitForFunction(()=>document.querySelector('#dialogue').open,null,{timeout:7000});
  const row=await page.evaluate(id=>({id,position:worldV1Review.stats().self.position,npc:document.querySelector('#npc-name').textContent,choices:document.querySelector('#npc-choices').textContent,camera:worldV1Review.cameraStats(),errors:qaErrors.slice()}),id);results.push(row);await page.screenshot({path:`output/playwright/world-v1-E-${id}-dialogue.png`});await page.locator('#dialogue .close').click();await page.waitForTimeout(2800);results.push(await page.evaluate(id=>({id,noticeHidden:document.querySelector('#notice').hidden,camera:worldV1Review.cameraStats()}),id));
 }
 await page.locator('#passport-button').click();await page.screenshot({path:'output/playwright/world-v1-E-passport.png'});await page.locator('#passport .close').click();
 return results;
}
