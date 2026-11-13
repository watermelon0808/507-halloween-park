async page=>{
 await page.unroute('**/src/world-v1/effects.js');

 await page.setViewportSize({width:1440,height:900});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:8796/public/world-v1.html?room=FIREWORK_SILKEN_QA_after&review=1',{waitUntil:'domcontentloaded'});
 const cdp=await page.context().newCDPSession(page);await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:true});await page.bringToFront();
 await page.locator('#enter').waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('#enter').disabled,null,{timeout:90000});await page.locator('#enter').click();
 await page.waitForFunction(()=>window.worldV1Review?.stats().playing&&document.querySelector('#loading').hidden,null,{timeout:20000});
 await page.evaluate(()=>{window.fireworksVisualQA={variant:'after',frames:[]};const r=window.worldV1Review;r.setDay('night');r.setCamera([0,12,70],[0,112,-190]);});
 await page.waitForFunction(()=>window.worldV1Review.stats().nightBlend>.999,null,{timeout:15000});
 return {variant:'after',errors,url:page.url(),boot:await page.evaluate(()=>({quality:document.querySelector('#quality').value,stats:window.worldV1Review.stats(),camera:window.worldV1Review.cameraStats(),devicePixelRatio,viewport:[innerWidth,innerHeight]}))};
}
