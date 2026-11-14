async page=>{
 const errors=[],results=[];page.on('pageerror',e=>errors.push(e.message));
 for(const config of[{id:'physical-everywhere',cell:96,batch:4096,refraction:0},{id:'thin-window-lod',cell:96,batch:4096,refraction:1}]){
  await page.goto('http://127.0.0.1:8796/public/world-v1.html?review=1&instanceCell='+config.cell+'&batchLimit='+config.batch+'&refraction='+config.refraction);
  await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:90000});await page.click('#enter');await page.waitForFunction(()=>worldV1Review.stats().playing);
  await page.evaluate(async()=>{const r=worldV1Review;await Promise.all(['ride-ferris','ride-coaster','ride-pirate'].map(id=>r.stage.load(id)));r.setCamera([-25,9,-249],[0,13,-110]);r.send({type:'host',action:'night'});});
  await page.waitForFunction(()=>worldV1Review.stats().nightBlend>.99,null,{timeout:8000});await page.waitForTimeout(3500);
  const samples=await page.evaluate(async()=>{const rows=[];for(let i=0;i<90;i++){await new Promise(requestAnimationFrame);const s=worldV1Review.stats();rows.push({calls:s.calls,triangles:s.triangles,fps:s.fps});}const s=worldV1Review.stats();return{samples:rows,render:s.renderWork,cpu:s.cpu.timing,lightPools:s.streetLighting,point:s.activePointLights,wash:s.activeWashLights,refraction:s.refraction,cast:s.parkCast,spirits:s.spirits};});
  await page.screenshot({path:'output/playwright/world-v1-F-refraction-'+config.id+'.png'});results.push({config,...samples});
 }
 return{errors,scope:'Same machine, 1280x720 medium, same fixed lake camera, loaded ride set, night and 90 sampled frames each. Full rendered frame includes shadows/reflection/post. Not 20-device acceptance.',results};
}
