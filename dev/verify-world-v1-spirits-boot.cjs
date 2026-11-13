async page=>{
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.setViewportSize({width:1440,height:900});await page.goto('http://127.0.0.1:8796/public/world-v1.html?room=SPIRITS_D_QA&review=1');const cdp=await page.context().newCDPSession(page);await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:true});await page.bringToFront();
 await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:180000});await page.getByRole('button',{name:'进入乐园',exact:true}).click();await page.waitForFunction(()=>worldV1Review.stats().playing);
 await page.getByRole('button',{name:'设置',exact:true}).click();await page.locator('[data-host="day"]').click();await page.getByRole('button',{name:'关闭设置',exact:true}).click();await page.waitForFunction(()=>worldV1Review.stats().nightBlend<.0008,null,{timeout:12000});
 const day=await page.evaluate(()=>worldV1Review.stats());await page.screenshot({path:'output/playwright/world-v1-D-final-arrival-day.png'});
 await page.getByRole('button',{name:'设置',exact:true}).click();await page.locator('[data-host="night"]').click();await page.getByRole('button',{name:'关闭设置',exact:true}).click();await page.waitForFunction(()=>worldV1Review.stats().nightBlend>.9985,null,{timeout:12000});
 const night=await page.evaluate(()=>worldV1Review.stats());await page.screenshot({path:'output/playwright/world-v1-D-final-arrival-night.png'});
 const checks=[{id:'eight-authored-templates-loaded',passed:day.spirits.ready&&day.spirits.templates===8&&day.loaded.includes('spirits')},{id:'day-no-ghosts',passed:day.spirits.ambientVisible===0&&day.spirits.paradeVisible===0},{id:'night-roaming-spirits',passed:night.spirits.ambientVisible>0},{id:'no-renderer-or-shader-errors',passed:errors.length===0},{id:'idle-countdown-hidden',passed:await page.locator('#skill-countdown').isHidden()}];
 await page.evaluate(value=>window.spiritsDVerification=value,{createdAt:new Date().toISOString(),checks,errors,day:day.spirits,night:night.spirits});
 return{checks,errors,day:day.spirits,night:night.spirits};
}
