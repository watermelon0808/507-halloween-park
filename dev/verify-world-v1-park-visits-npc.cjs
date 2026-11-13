async page=>{
 const target=await page.evaluate(()=>{const regionId=window.parkDCurrent.id.split(':')[1],npc=window.parkDQACatalog.npcs.find(n=>n.id==='landmark-host:'+regionId);if(!npc)throw new Error('No landmark host in API for '+regionId);return {regionId,npc};});
 const samples=[];let reached=false;
 for(let step=0;step<42;step++){
  const s=await page.evaluate(()=>{const s=window.worldV1Review.stats();return{position:s.self.position,blocked:s.self.blocked,yaw:s.controls.yaw,action:s.self.action};});
  const dx=target.npc.position.x-s.position.x,dz=target.npc.position.z-s.position.z,distance=Math.hypot(dx,dz);samples.push({...s,distance});
  if(distance<2.8){reached=true;break;}
  const f=-dx*Math.sin(s.yaw)-dz*Math.cos(s.yaw),a=dx*Math.cos(s.yaw)-dz*Math.sin(s.yaw),keys=[];
  if(Math.abs(f)>.8)keys.push(f>0?'w':'s');if(Math.abs(a)>.8)keys.push(a>0?'d':'a');
  if(!keys.length)throw new Error('No native steering direction');
  for(const key of keys)await page.keyboard.down(key);await page.waitForTimeout(230);for(const key of keys)await page.keyboard.up(key);
 }
 await page.waitForTimeout(150);
 if(!reached){const result={target,samples,reached:false};await page.evaluate(result=>window.parkDVerification.visits.at(-1).npc=result,result);return result;}
 await page.keyboard.press('e');await page.locator('#dialogue').waitFor({state:'visible',timeout:3000});
 const dialogue=await page.locator('#dialogue').innerText();
 await page.locator('#npc-choices button').filter({hasText:/^开始：/}).click();
 await page.waitForFunction(region=>window.worldV1Review.stats().self.quest?.active?.regionId===region,target.regionId,{timeout:4000});
 const result=await page.evaluate(({target,samples,dialogue})=>{const s=window.worldV1Review.stats();return{target,samples,reached:true,dialogue,self:s.self,questStarted:s.self.quest?.active?.regionId===target.regionId};},{target,samples,dialogue});
 await page.screenshot({path:'output/playwright/park-d-'+target.regionId+'-npc-task.png'});
 await page.evaluate(result=>window.parkDVerification.visits.at(-1).npc=result,result);return result;
}
