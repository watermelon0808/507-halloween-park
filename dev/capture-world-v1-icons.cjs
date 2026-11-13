async page=>{
 const catalog=await page.evaluate(()=>fetch('/api/world').then(r=>r.json())),images=[];
 for(const mode of ['night','day']){
  await page.evaluate(mode=>window.worldV1Review.send({type:'host',action:mode}),mode);
  await page.waitForFunction(mode=>mode==='night'?window.worldV1Review.stats().nightBlend>.999:window.worldV1Review.stats().nightBlend<.001,mode,{timeout:15000});
  for(const icon of catalog.world.icons.landmarks){
   const[x,y,z]=icon.position,h=icon.height;
   const view={position:[x+h*.6,y+h*.55,z+h*1.7],target:[x,y+h*.42,z]};
   await page.evaluate(view=>window.worldV1Review.setCamera(view.position,view.target),view);await page.waitForTimeout(350);
   const path=`output/playwright/world-v1/icon-${icon.region}-${mode}.png`;await page.screenshot({path});images.push({id:icon.region,mode,path,camera:view,kind:'actual game WebGL capture with explicit review camera; not a normal player view'});
  }
 }
 const report={time:new Date().toISOString(),images,sourceAssets:catalog.world.assets.filter(a=>['festival','icons'].includes(a.id)),stats:await page.evaluate(()=>window.worldV1Review.stats())};
 await page.evaluate(report=>window.worldIconsCapture=report,report);return report;
}
