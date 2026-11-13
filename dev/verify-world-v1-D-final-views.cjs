async page=>{
 const queue=['landmark:ocean','landmark:sky','landmark:academy','landmark:lake'];
 const id=await page.evaluate(queue=>{window.spiritsDVerification.finalViews??=[];return queue[window.spiritsDVerification.finalViews.length];},queue);if(!id)return{complete:true};
 await page.keyboard.press('m');await page.locator('#destinations [data-destination="'+id+'"]').click();await page.waitForFunction(()=>worldV1Review.stats().self?.action?.kind==='zone-transit');await page.waitForFunction(()=>!worldV1Review.stats().self?.action,null,{timeout:15000});
 const images=[];for(const mode of id==='landmark:ocean'||id==='landmark:sky'?['day','night']:['night']){
  await page.getByRole('button',{name:'设置',exact:true}).click();await page.locator('[data-host="'+mode+'"]').click();await page.getByRole('button',{name:'关闭设置',exact:true}).click();await page.waitForFunction(mode=>mode==='day'?worldV1Review.stats().nightBlend<.0008:worldV1Review.stats().nightBlend>.9992,mode,{timeout:12000});const path='output/playwright/world-v1-D-final-'+id.replace(':','-')+'-'+mode+'.png';await page.screenshot({path});images.push({mode,path});
 }
 const result=await page.evaluate(({id,images})=>{const s=worldV1Review.stats(),value={id,images,position:s.self.position,blocked:s.self.blocked,yaw:s.controls.yaw,loaded:s.loaded,spirits:s.spirits,lightSlots:s.visibleLightSlots};window.spiritsDVerification.finalViews.push(value);return value;},{id,images});return result;
}
