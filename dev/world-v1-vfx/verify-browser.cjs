async page => {
  const out='output/playwright/world-v1-vfx';
  const errors=[],failures=[],checks=[],screenshots=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',e=>{if(e.type()==='error')errors.push(e.text());});page.on('response',r=>{if(r.status()>=400)failures.push(r.url());});
  await page.setViewportSize({width:1440,height:900});await page.goto('http://127.0.0.1:8893/dev/world-v1-vfx/');await page.waitForFunction(()=>window.vfxPreview?.ready);
  const capture=async name=>{const path=out+'/'+name+'.png';await page.screenshot({path});screenshots.push(path);};
  for(const t of[1.8,4,7,10,31.5]){await page.evaluate(t=>{window.vfxPreview.view('fireworks');window.vfxPreview.sample(t);},t);await capture('fireworks-'+t);}
  for(const element of['fire','water','lightning','ice','shadow']){
    await page.getByRole('button',{name:{fire:'1 火',water:'2 水',lightning:'3 雷',ice:'4 冰',shadow:'5 暗影'}[element],exact:true}).click();
    const action=await page.evaluate(()=>window.vfxPreview.lastCast);const start=action.startAt-1000;
    const phases=[];for(const[t,phase]of[[start+.15,'windup'],[action.effectAt-1000+.32,'active'],[action.recoverAt-1000+.12,'recovery']]){
      const mouse={windup:[1100,300],active:[650,500],recovery:[1250,250]}[phase];await page.mouse.move(...mouse);await page.keyboard.down('d');await page.waitForTimeout(100);await page.keyboard.up('d');
      const a=await page.evaluate(t=>{window.vfxPreview.sample(t);const g=window.vfxPreview.root.children.find(o=>o.userData.actionId===window.vfxPreview.lastCast.id);return {phase:g.userData.phase,position:g.position.toArray(),quaternion:g.quaternion.toArray(),stats:window.vfxPreview.stats()};},t);
      phases.push(a);if(a.phase!==phase)throw new Error(element+' expected '+phase);
      if(phase==='active'){await capture('skill-'+element);await page.getByRole('button',{name:'确认命中事件',exact:true}).click();const hit=await page.evaluate(t=>window.vfxPreview.sample(t+.07),t);if(hit.activeImpacts<1)throw new Error(element+' missing confirmed impact');}
    }
    const steeringObserved=phases[0].quaternion.some((n,i)=>Math.abs(n-phases[1].quaternion[i])>.001)&&phases[1].quaternion.some((n,i)=>Math.abs(n-phases[2].quaternion[i])>.001);if(!steeringObserved)throw new Error(element+' fixed direction');
    checks.push({element,phases:phases.map(x=>({phase:x.phase,position:x.position,quaternion:x.quaternion,calls:x.stats.calls})),movementObserved:phases[2].position[0]>phases[0].position[0],steeringObserved,confirmedImpactObserved:true});
  }
  await page.getByRole('button',{name:'发射架近景',exact:true}).click();await capture('blender-launch-rack');
  const stress=await page.evaluate(()=>{const t=window.vfxPreview.stress(20);return window.vfxPreview.sample(t+1.1);});await capture('twenty-synthetic-effects');
  const quality=[];for(const value of['medium','low','high']){await page.getByRole('combobox',{name:'质量'}).selectOption(value);await page.waitForFunction(()=>window.vfxPreview.ready);quality.push(await page.evaluate(()=>{window.vfxPreview.view('fireworks');return window.vfxPreview.sample(12.5);}));}
  const report={checkedAt:new Date().toISOString(),method:'Independent VFX WebGL preview; real button clicks, mouse and D movement; deterministic preview clock for reproducible captures.',checks,quality,stress,errors,failures,screenshots,limits:['Single local browser and synthetic effect concurrency; not 20 devices or multiplayer acceptance.','No actor model or authoritative skill/hit rules in this isolated preview.','CPU render timing is not a GPU performance measurement.']};
  if(errors.length||failures.length)throw new Error(JSON.stringify({errors,failures}));return report;
}
