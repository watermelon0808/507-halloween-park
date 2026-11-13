async page=>{
 const setup=await page.evaluate(()=>{window.landscapeAB.inspections??=[];const ids=['ocean','underground','academy'],id=ids[window.landscapeAB.inspections.length];if(!id)throw new Error('Night inspection complete');return{id};});
 await page.keyboard.press('m');await page.locator('#destinations button[data-destination="landmark:'+setup.id+'"]').click();await page.waitForFunction(id=>window.worldV1Review.stats().self.action?.zoneId==='landmark:'+id&&window.worldV1Review.stats().self.action.applied,setup.id,{timeout:20000});await page.waitForFunction(()=>!window.worldV1Review.stats().self.action);await page.waitForTimeout(250);
 const path='output/playwright/landscape-d-calibrated-'+setup.id+'-night.png';await page.screenshot({path});
 return await page.evaluate(({id,path})=>{const r=window.worldV1Review,s=r.stats(),result={id,path,self:s.self,camera:r.cameraStats(),nightBlend:s.nightBlend,calls:s.calls,triangles:s.triangles,loaded:s.loaded};window.landscapeAB.inspections.push(result);return result;},{id:setup.id,path});
}
