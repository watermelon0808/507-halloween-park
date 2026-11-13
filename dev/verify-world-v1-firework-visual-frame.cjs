async page=>{
 const state=await page.evaluate(()=>{
  const qa=window.fireworksVisualQA,r=window.worldV1Review,fx=r.effects,ages=qa.ages??[8.25,23.30,64.60],age=ages[qa.frames.length];
  if(age===undefined)throw Error('All three review frames were already captured');
  qa.originalUpdate??=fx.update;const absolute=r.cameraStats().time;
  fx.update=(time,context)=>qa.originalUpdate(absolute,context);
  fx.fireworks({id:'review-'+qa.variant+'-'+qa.frames.length,seed:'same-silken-review-2718',duration:65,span:270,startAt:absolute-age,position:{x:0,y:4,z:-190}});
  qa.pending={variant:qa.variant,index:qa.frames.length,age,absolute,seed:'same-silken-review-2718',span:270,duration:65,reviewCamera:true};
  return qa.pending;
 });
 await page.waitForTimeout(350);
 const result=await page.evaluate(()=>{const qa=window.fireworksVisualQA,r=window.worldV1Review,s=r.stats(),result={...qa.pending,camera:r.cameraStats(),calls:s.calls,triangles:s.triangles,fps:s.fps,effects:s.effects,nightBlend:s.nightBlend};qa.frames.push(result);return result;});
 await page.screenshot({path:'output/playwright/fireworks-silken-'+state.variant+'-'+state.index+'.png'});
 return result;
}
