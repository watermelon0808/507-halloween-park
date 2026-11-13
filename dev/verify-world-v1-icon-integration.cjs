async page=>{
 const errors=[],images=[];page.on('pageerror',error=>errors.push(error.message));page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('favicon.ico'))errors.push(r.status()+' '+r.url());});
 await page.setViewportSize({width:1440,height:900});await page.goto('http://127.0.0.1:8790/public/world-v1.html?room=ICON_QA&review=1');
 await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:120000});await page.getByRole('button',{name:'进入乐园',exact:true}).click();await page.waitForFunction(()=>window.worldV1Review.stats().playing);
 await page.evaluate(()=>window.worldV1Review.loadAll());const catalog=await page.evaluate(()=>fetch('/api/world').then(r=>r.json()));
 const source=await page.evaluate(()=>fetch('/src/world-v1/scene.js').then(r=>r.text()));if(!source.includes('Math.min(220,l.candela*.05)')||!source.includes('scene.background.copy(scene.fog.color)')||!source.includes('l.landmark&&distance(l)<260*260'))throw new Error('Current calibration and bounded landmark-reservation code did not load');
 for(const mode of['night','day']){
  await page.evaluate(mode=>window.worldV1Review.send({type:'host',action:mode}),mode);await page.waitForFunction(mode=>mode==='night'?window.worldV1Review.stats().nightBlend>.999:window.worldV1Review.stats().nightBlend<.001,mode,{timeout:15000});
  for(const icon of catalog.world.icons.landmarks){
   const[x,y,z]=icon.position,h=icon.height,view={position:[x+h*.6,y+h*.55,z+h*1.7],target:[x,y+h*.42,z]};
   await page.evaluate(view=>window.worldV1Review.setCamera(view.position,view.target),view);await page.waitForTimeout(500);const path=`output/playwright/world-v1-icon-integration/${icon.region}-${mode}.png`;await page.screenshot({path});
   const state=await page.evaluate(()=>{const s=window.worldV1Review.stage;return{environmentIntensity:s.scene.environmentIntensity,background:s.scene.background.getHexString(),fog:s.scene.fog.color.getHexString(),visiblePointLights:s.scene.children.filter(x=>x.isPointLight&&x.visible).map(x=>({intensity:x.intensity,position:x.position.toArray(),color:x.color.getHexString()}))};});
   if(state.visiblePointLights.length>8)throw new Error('Medium-quality point-light budget exceeded');
   const landmarkLights=state.visiblePointLights.filter(l=>catalog.world.icons.lightMarkers.some(m=>m.game.every((v,i)=>Math.abs(v-l.position[i])<.001)));if(landmarkLights.length>2||landmarkLights.some(l=>l.intensity>220.001))throw new Error('Landmark light reservation/cap exceeded');
   if(mode==='night'&&icon.region==='common'&&!landmarkLights.some(l=>Math.abs(l.position[0]-50)<.001))throw new Error('Far visible pumpkin light was dropped');
   images.push({region:icon.region,mode,path,camera:view,kind:'Actual WebGL full-world review camera; not a normal player-control capture',lighting:{...state,landmarkLights:landmarkLights.length,mediumBudgetRespected:true}});
  }
  const forest={position:[-314,10,-296],target:[-330,23,-320]};await page.evaluate(view=>window.worldV1Review.setCamera(view.position,view.target),forest);await page.waitForTimeout(500);const path=`output/playwright/world-v1-icon-integration/forest-approach-${mode}.png`;await page.screenshot({path});images.push({region:'forest',mode,path,camera:forest,kind:'Actual WebGL ground-height approach review camera; not walking-path gameplay proof'});
 }
 const stats=await page.evaluate(()=>window.worldV1Review.stats());const result={checkedAt:new Date().toISOString(),scope:'Independent actual WebGL eight-icon day/night captures plus two forest approach views after real-time light calibration and bounded landmark reservation; no source art changes; not visual approval',calibratedCodePresent:true,boundedLandmarkReservationCodePresent:true,sourceAssets:catalog.world.assets.filter(a=>['festival','icons'].includes(a.id)),images,stats,errors,passed:images.length===18&&errors.length===0};await page.evaluate(r=>window.iconIntegrationVerification=r,result);return result;
}
