async page=>{
 await page.evaluate(()=>{const qa=window.fireworksVisualQA,r=window.worldV1Review;r.effects.update=qa.originalUpdate;r.effects.fireworks({id:'profile-'+qa.variant,seed:'same-silken-review-2718',duration:65,span:270,startAt:Date.now()/1000-60,position:{x:0,y:4,z:-190}});r.effects.setProfiling(true);r.cpu.reset();});
 await page.waitForTimeout(500);
 const rows=await page.evaluate(()=>new Promise(resolve=>{const rows=[],start=performance.now();function tick(){const s=window.worldV1Review.stats();rows.push({time:performance.now(),calls:s.calls,triangles:s.triangles});if(performance.now()-start<1800)requestAnimationFrame(tick);else resolve(rows);}requestAnimationFrame(tick);}));
 return await page.evaluate(rows=>{const qa=window.fireworksVisualQA,r=window.worldV1Review;return{variant:qa.variant,fixture:qa.frames,rows,stats:r.stats(),camera:r.cameraStats(),note:'Short same-machine full-world sample; real-time finale age60–62.3, not a 20-client capacity benchmark.'};},rows);
}
