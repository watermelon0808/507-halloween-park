async page=>{
 const errors=[],checks=[];page.on('pageerror',error=>errors.push(String(error)));
 const check=(id,passed,evidence)=>checks.push({id,passed:!!passed,evidence});
 await page.setViewportSize({width:1440,height:900});
 await page.goto('http://127.0.0.1:8791/public/world-v1.html?room=ATMOSPHERE_QA&review=1');
 await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:120000});
 await page.getByRole('button',{name:'进入乐园',exact:true}).click();
 await page.waitForFunction(()=>window.worldV1Review.stats().playing);
 await page.evaluate(()=>window.worldV1Review.loadAll());
 const stats=()=>page.evaluate(()=>window.worldV1Review.stats());
 const initial=await stats();check('new-authored-packs-loaded',initial.loaded.includes('festival')&&initial.loaded.includes('icons'),initial.loaded);
 const readGhost=()=>page.evaluate(()=>{const stage=window.worldV1Review.stage,node=stage.packs.get('festival').scene.getObjectByName('FEST_GHOST_0');return{position:node.position.toArray(),quaternion:node.quaternion.toArray(),visible:node.visible};});
 await page.evaluate(()=>window.worldV1Review.send({type:'host',action:'day'}));await page.waitForFunction(()=>window.worldV1Review.stats().nightBlend<.001,null,{timeout:15000});
 const day=await stats(),dayGhost=await readGhost();check('day-hides-night-creatures',day.atmosphere.festival.visibleNightNodes===0&&!dayGhost.visible,day.atmosphere);
 const views={street:{position:[0,7.5,-48],target:[0,9,-165]},lake:{position:[117,13,-174],target:[0,13,-325]}};
 for(const[id,v]of Object.entries(views)){
  await page.evaluate(v=>window.worldV1Review.setCamera(v.position,v.target),v);
  for(const mode of['day','night']){
   await page.evaluate(mode=>window.worldV1Review.send({type:'host',action:mode} ),mode);await page.waitForFunction(mode=>mode==='night'?window.worldV1Review.stats().nightBlend>.999:window.worldV1Review.stats().nightBlend<.001,mode,{timeout:15000});
   await page.screenshot({path:'output/playwright/world-v1/atmosphere-after-'+id+'-'+mode+'.png'});
  }
 }
 const night=await stats(),one=await readGhost();await page.waitForTimeout(450);const two=await readGhost();
 check('night-creatures-appear-and-move',night.atmosphere.festival.visibleNightNodes>0&&one.visible&&two.position.some((v,i)=>Math.abs(v-one.position[i])>.01),{atmosphere:night.atmosphere,before:one,after:two});
 await page.evaluate(()=>window.worldV1Review.clearCamera());await page.waitForTimeout(300);
 await page.keyboard.down('w');await page.waitForTimeout(650);await page.keyboard.up('w');const walked=await stats();
 check('dressing-keeps-main-street-walkable',walked.self.position.z<initial.self.position.z-1,{before:initial.self.position,after:walked.self.position,blocked:walked.self.blocked});
 await page.getByRole('button',{name:'设置',exact:true}).click();await page.locator('#reduced-motion').check();await page.locator('#settings .close').click();
 const reducedOne=await readGhost();await page.waitForTimeout(350);const reducedTwo=await readGhost();
 check('reduced-motion-freezes-decoration',reducedOne.position.every((v,i)=>Math.abs(v-reducedTwo.position[i])<1e-8),{before:reducedOne,after:reducedTwo});
 await page.getByRole('button',{name:'设置',exact:true}).click();await page.locator('#reduced-motion').uncheck();await page.locator('#settings .close').click();
 check('no-uncaught-runtime-errors',errors.length===0,errors);
 const report={time:new Date().toISOString(),scope:'Real WebGL model/material loading, public host day/night UI messages and keyboard movement. Explicit review-camera views are for art framing, not a player-control test.',checks,errors,passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).map(c=>c.id),stats:await stats()};
 await page.evaluate(report=>window.worldAtmosphereVerification=report,report);return report;
}
