async page=>{
 const id=await page.evaluate(()=>window.parkDCurrent.id),slug=id.replace(':','-'),screenshots=[];
 const read=()=>page.evaluate(()=>{const r=window.worldV1Review,s=r.stats();return{self:s.self,controls:s.controls,camera:r.cameraStats(),loaded:s.loaded,calls:s.calls,triangles:s.triangles,fps:s.fps,nightBlend:s.nightBlend,cpu:r.cpu.stats()};});
 if((await read()).controls.firstPerson)await page.keyboard.press('v');
 for(const mode of ['day','night']){
  const s=await read();if(mode==='day'?s.nightBlend>.0008:s.nightBlend<.9992){await page.getByRole('button',{name:'设置',exact:true}).click();await page.locator('[data-host="'+mode+'"]').click();await page.getByRole('button',{name:'关闭设置',exact:true}).click();await page.waitForFunction(n=>n?window.worldV1Review.stats().nightBlend>.9992:window.worldV1Review.stats().nightBlend<.0008,mode==='night',{timeout:12000});}
  const path='output/playwright/park-d-'+slug+'-'+mode+'.png';await page.screenshot({path});screenshots.push({mode,view:'third-person',path,state:await read()});
  if(['arrival','landmark:lake'].includes(id)){await page.keyboard.press('v');await page.waitForTimeout(180);const path='output/playwright/park-d-'+slug+'-first-'+mode+'.png';await page.screenshot({path});screenshots.push({mode,view:'first-person',path,state:await read()});await page.keyboard.press('v');await page.waitForTimeout(180);}
 }
 await page.evaluate(()=>window.worldV1Review.cpu.reset());await page.waitForTimeout(1400);const idle=await read();await page.evaluate(()=>window.worldV1Review.cpu.reset());
 await page.keyboard.down('w');const walk=await page.evaluate(()=>new Promise(resolve=>{const rows=[],start=performance.now();function frame(){const s=window.worldV1Review.stats();rows.push({t:performance.now(),position:s.presentation.position,self:s.self.position,blocked:s.self.blocked,velocity:s.self.velocity});if(performance.now()-start<420)requestAnimationFrame(frame);else resolve(rows);}requestAnimationFrame(frame);}));await page.keyboard.up('w');const walking=await read();
 await page.keyboard.down('s');await page.waitForTimeout(420);await page.keyboard.up('s');await page.waitForTimeout(150);
 const direction={x:-Math.sin(idle.controls.yaw),z:-Math.cos(idle.controls.yaw)},reverseFrames=walk.slice(1).filter((r,i)=>{const d={x:r.position.x-walk[i].position.x,z:r.position.z-walk[i].position.z};return d.x*direction.x+d.z*direction.z<-.00001;}).length;
 const result=await page.evaluate(({screenshots,idle,walking,walk,reverseFrames})=>{const v=window.parkDCurrent;v.screenshots=screenshots;v.idle=idle;v.walking=walking;v.walkSamples=walk;v.walkReverseFrames=reverseFrames;v.walkBlockedFrames=walk.filter(r=>r.blocked).length;v.phase='views-complete';window.parkDVerification.visits.push(v);return v;},{screenshots,idle,walking,walk,reverseFrames});return result;
}
