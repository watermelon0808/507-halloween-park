async page=>{
 const errors=[],rows=[];page.on('pageerror',e=>errors.push(e.message));
 await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:120000});
 if(!await page.evaluate(()=>window.worldV1Review.stats().playing))await page.getByRole('button',{name:'进入乐园',exact:true}).click();
 const read=()=>page.evaluate(()=>window.worldV1Review.stats());
 const selected=await page.evaluate(()=>window.nextRideVerification||'ferris');
 for(const[id,name]of[['ferris','月蚀摩天轮'],['carousel','幻夜旋转木马'],['pirate','幽灵海盗船'],['coaster','暗林过山车']].filter(r=>r[0]===selected)){
  await page.keyboard.press('Escape');await page.getByRole('button',{name:'地图 M'}).click();await page.getByRole('button',{name,exact:true}).click();
  await page.waitForFunction(id=>{const p=window.worldV1Review.stats().self;return p?.action?.zoneId==='ride:'+id&&p.action.applied;},id,{timeout:20000});
  await page.waitForTimeout(1000);await page.keyboard.press('e');await page.getByRole('button',{name:'排队登乘',exact:true}).click();
  await page.waitForFunction(id=>window.worldV1Review.stats().self.ride?.id===id,id);
  const boarding=await read();await page.screenshot({path:`output/playwright/world-v1/${id}-boarding.png`});
  await page.waitForFunction(()=>window.worldV1Review.stats().self.ride?.phase==='running',null,{timeout:60000});
  await page.waitForTimeout(1800);await page.keyboard.press('v');await page.waitForTimeout(200);
  const sample=await page.evaluate(id=>{
   const r=window.worldV1Review,p=r.stats().self,scene=r.stage.ridePacks.get(id).gltf.scene,seat=scene.getObjectByName(`seat-${id}-${String(p.ride.seatIndex).padStart(2,'0')}`),eye=scene.getObjectByName(`eye-${id}-${String(p.ride.seatIndex).padStart(2,'0')}`);
   scene.updateMatrixWorld(true);const xyz=o=>({x:o.matrixWorld.elements[12],y:o.matrixWorld.elements[13],z:o.matrixWorld.elements[14]}),s=xyz(seat),e=xyz(eye),pose=p.ride.pose;
   const hip={x:p.position.x+pose.up.x*.94,y:p.position.y+pose.up.y*.94,z:p.position.z+pose.up.z*.94};
   return{player:p,seat:s,eye:e,camera:{x:r.stage.camera.position.x,y:r.stage.camera.position.y,z:r.stage.camera.position.z},hipError:Math.hypot(s.x-hip.x,s.y-hip.y,s.z-hip.z),eyeError:Math.hypot(e.x-r.stage.camera.position.x,e.y-r.stage.camera.position.y,e.z-r.stage.camera.position.z)};
  },id);
  await page.screenshot({path:`output/playwright/world-v1/${id}-first-person.png`});await page.waitForTimeout(1200);await page.keyboard.press('v');await page.waitForTimeout(200);await page.screenshot({path:`output/playwright/world-v1/${id}-third-person.png`});
  await page.waitForFunction(()=>!window.worldV1Review.stats().self.ride,null,{timeout:150000});
  const exited=await read();rows.push({id,name,boarding:boarding.self,seatSample:sample,exited:exited.self,passed:sample.hipError<.16&&sample.eyeError<.16&&!exited.self.ride&&exited.self.mode==='walk'});
  await page.evaluate(rows=>window.rideBrowserVerification={rows,completed:rows.length},rows);
 }
 return{checkedAt:new Date().toISOString(),scope:'Four complete real-time rides through map/NPC/public UI. No simulated clock or forced player pose.',rows,errors,passed:errors.length===0&&rows.every(r=>r.passed)};
}
