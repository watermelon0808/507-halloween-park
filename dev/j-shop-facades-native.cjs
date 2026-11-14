async page=>{
 await page.bringToFront();await page.locator('#game').focus();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const read=()=>page.evaluate(()=>{const s=worldV1Review.stats();return{p:s.self.position,yaw:s.controls.yaw,pitch:s.controls.pitch,pointerLocked:s.controls.pointerLocked,epoch:s.self.travelEpoch,phase:document.querySelector('#time-label').textContent};});
 const visits=[];
 async function aim(target){for(let i=0;i<8;i++){const s=await read();if(s.pointerLocked){await page.keyboard.press('Escape');continue;}const dx=target.x-s.p.x,dz=target.z-s.p.z,a=Math.atan2(-dx,-dz),d=Math.atan2(Math.sin(a-s.yaw),Math.cos(a-s.yaw)),pitch=target.y===undefined?s.pitch:Math.atan2(target.y-(s.p.y+1.3),Math.hypot(dx,dz)),dp=pitch-s.pitch;if(Math.abs(d)<.012&&Math.abs(dp)<.012)return;await page.mouse.move(640,360);await page.mouse.down();await page.mouse.move(640+Math.max(-500,Math.min(500,-d/.002)),360+Math.max(-250,Math.min(250,-dp/.002)),{steps:2});await page.mouse.up();}}
 async function go(x,z,label){for(let n=0;n<60;n++){const s=await read(),d=Math.hypot(x-s.p.x,z-s.p.z);if(d<.17){visits.push({label,...s});return;}await aim({x,z});await page.keyboard.down('w');await page.waitForTimeout(Math.min(800,Math.max(35,(d-.09)/3.8*1000)));await page.keyboard.up('w');await page.waitForTimeout(90);}throw Error('Facade walk blocked '+label+': '+JSON.stringify(await read()));}
 if((await read()).p.x< -15){await go(-20.3,-135,'lantern-public-aisle');await go(-19.6,-133.144,'lantern-door-turn');await go(-15.7,-133.144,'lantern-exit');await go(-8.5,-130.5,'clear-left-queue-post');await go(0,-130.5,'main-street-centre');}
 else{if((await read()).p.x>15){await go(20.3,-150,'tailor-public-aisle');await go(19.6,-151.682,'tailor-door-turn');await go(15.7,-151.682,'tailor-exit');}await go(8.5,-153.5,'clear-roadside-queue-post');await go(0,-153.5,'main-street-centre');}
 const shots=[];
 for(const [id,x,z,y]of[['tailor',24.3,-150,8],['lanterns',-24.3,-135,8],['clockwork',-24.3,-78,11],['curios',24.3,-55,8],['apothecary',-24.3,-49,8]]){
  await go(0,z,'street-view-'+id);await aim({x,y,z});
  for(const mode of ['night','day']){await page.locator('#settings-button').click();await page.locator('#host-controls button[data-host="'+mode+'"]').click();await page.locator('#settings .close').click();await page.waitForFunction(mode=>{const b=worldV1Review.stats().nightBlend;return mode==='night'?b>.999:b<.001;},mode,{timeout:15000});await page.screenshot({path:'output/playwright/J-'+id+'-facade-'+mode+'.png'});shots.push({id,mode,...await read()});}
 }
 await page.locator('#settings-button').click();await page.locator('#host-controls button[data-host="night"]').click();await page.locator('#settings .close').click();
 return{shots,visits,errors,scope:'Actual first-person walk out of tailor and along the public street, mouse-drag views and native host day/night buttons. No coordinates, camera, time or scene state injected.'};
}
