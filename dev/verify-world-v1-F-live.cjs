async page=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.waitForFunction(()=>window.worldV1Review?.stats().ready);
 if(!await page.evaluate(()=>worldV1Review.stats().playing)){await page.click('#enter');await page.waitForFunction(()=>worldV1Review.stats().playing);}
 await page.keyboard.press('KeyN');await page.waitForFunction(()=>worldV1Review.stats().nightBlend>.97,null,{timeout:8000});
 const native=[];
 for(const key of['KeyW','KeyD','KeyS','KeyA']){
  await page.keyboard.down(key);await page.waitForTimeout(120);await page.keyboard.press('KeyZ');await page.waitForTimeout(700);
  native.push(await page.evaluate(()=>{const s=worldV1Review.stats();return{position:s.self.position,bodyYaw:s.presentation.bodyYaw,aimYaw:s.self.aimYaw,lookYaw:s.controls.yaw,direction:s.self.action?.direction,projectiles:worldV1Review.stage.scene.getObjectByName('authoritative-element-projectiles')?.children.filter(o=>o.name.includes('ELEMENT')).map(o=>({name:o.name,position:o.position.toArray(),rotation:o.quaternion.toArray()}))};}));
  await page.keyboard.up(key);await page.waitForTimeout(2000);
 }
 await page.screenshot({path:'output/playwright/world-v1-F-initial-night.png'});
 return await page.evaluate(({errors,native})=>{const s=worldV1Review.stats();return{errors,native,stats:{calls:s.calls,triangles:s.triangles,fps:s.fps,lighting:s.streetLighting,cpu:s.cpu.timing,prediction:s.presentation.prediction,clock:s.presentation.clock,position:s.self.position,loaded:s.loaded}};},{errors,native});
}
