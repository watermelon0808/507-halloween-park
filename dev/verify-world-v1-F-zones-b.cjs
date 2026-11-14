async page=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:120000});
 if(!await page.evaluate(()=>worldV1Review.stats().playing)){await page.click('#enter');await page.waitForFunction(()=>worldV1Review.stats().playing);}
 const rows=[];
 for(const zone of ['forest','academy','ancient','anime']){
  const origin=await page.evaluate(async zone=>{const r=worldV1Review,a=await(await fetch('/api/world')).json();await r.stage.load(zone);const epoch=r.stats().self.travelEpoch;r.send({type:'travel',destination:zone==='common'?'entry':zone});return{epoch,center:a.world.regions.find(x=>x.id===zone).nativeOrigin};},zone);
  await page.waitForFunction(epoch=>worldV1Review.stats().self.travelEpoch!==epoch,origin.epoch,{timeout:16000});
  await page.evaluate(({zone,center})=>{const c=[center[0],center[2],-center[1]],offset=zone==='underground'?[12,10,18]:zone==='ocean'?[40,24,48]:[55,35,65];worldV1Review.setCamera(c.map((n,i)=>n+offset[i]),[c[0],c[1]+8,c[2]]);},{zone,center:origin.center});
  for(const mode of ['day','night']){
   await page.evaluate(mode=>worldV1Review.send({type:'host',action:mode}),mode);
   await page.waitForFunction(mode=>mode==='night'?worldV1Review.stats().nightBlend>.98:worldV1Review.stats().nightBlend<.02,mode,{timeout:10000});
   await page.waitForTimeout(1600);await page.screenshot({path:'output/playwright/world-v1-F-'+zone+'-'+mode+'.png'});
   rows.push(await page.evaluate(({zone,mode})=>{const s=worldV1Review.stats();return{zone,mode,calls:s.calls,triangles:s.triangles,fps:s.fps,cast:s.parkCast,position:s.self.position,loaded:s.loaded,loading:s.loading,lights:s.streetLighting,refraction:s.refraction};},{zone,mode}));
  }
 }
 return{scope:'Actual browser, local private F; four region arrivals and rendered day/night frames. Not external-device acceptance.',errors,rows};
}
