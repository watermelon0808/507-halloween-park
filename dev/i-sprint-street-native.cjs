async page=>{
 await page.bringToFront();await page.locator('#game').focus();
 await page.evaluate(()=>{window.iStreet=[];window.iStreetRecord=true;function record(){if(!iStreetRecord)return;const s=worldV1Review.stats();iStreet.push({at:performance.now(),p:s.presentation.position,sim:s.self.position,yaw:s.controls.yaw,v:s.self.velocity,blocked:s.self.blocked,mode:s.self.mode,epoch:s.self.travelEpoch,stats:s.presentation.prediction});requestAnimationFrame(record);}requestAnimationFrame(record);});
 await page.keyboard.down('Shift');await page.keyboard.down('w');await page.waitForTimeout(24000);
 await page.keyboard.up('w');await page.keyboard.up('Shift');await page.waitForTimeout(1000);
 const samples=await page.evaluate(()=>{iStreetRecord=false;return iStreet;});let worst=0,reversals=0,maxInterval=0,blocked=0;const issues=[];
 for(let i=1;i<samples.length;i++){const a=samples[i-1],b=samples[i],dz=b.p.z-a.p.z;maxInterval=Math.max(maxInterval,b.at-a.at);if(b.blocked)blocked++;if(dz>worst)worst=dz;if(dz>.015&&b.at-samples[0].at<24000){reversals++;if(issues.length<20)issues.push({a,b,reverse:dz});}}
 await page.screenshot({path:'output/playwright/I-fixed-sprint-street.png'});
 return {samples:samples.length,elapsedMs:samples.at(-1).at-samples[0].at,start:samples[0],end:samples.at(-1),worstReverseMetres:worst,reverseFrames:reversals,blockedFrames:blocked,maxFrameIntervalMs:maxInterval,issues,scope:'Native continuous Shift+W 24seconds from the outer entrance through the main street. No game/clock/camera state or commands injected. Blocks and actual route are retained.'};
}
