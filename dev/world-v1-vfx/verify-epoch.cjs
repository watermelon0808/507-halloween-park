async page => {
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:8893/dev/world-v1-vfx/');await page.waitForFunction(()=>window.vfxPreview?.ready);
  const result=await page.evaluate(()=>{
    const p=window.vfxPreview,epoch=1.79e9;p.setEpoch(epoch);const checks=[];
    for(const element of ['fire','water','lightning','ice','shadow']){
      p.sample(1.123);const action=p.cast(element),phases=[];
      for(const [t,phase] of [[action.startAt+.017,'windup'],[action.effectAt+.123,'active'],[action.recoverAt+.057,'recovery']]){
        p.sample(t-epoch);const g=p.root.children.find(x=>x.userData.actionId===action.id),ages=[];g.traverse(o=>{for(const [key,u]of Object.entries(o.material?.uniforms??{}))if(/Age|Time/.test(key))ages.push({key,value:u.value,float32:Math.fround(u.value)});});
        if(g.userData.phase!==phase||ages.some(x=>!Number.isFinite(x.value)||Math.abs(x.value)>10||Math.abs(x.float32-x.value)>.00001))throw new Error(element+' epoch lost phase/precision');
        phases.push({phase,age:t-action.startAt,uniforms:ages});
      }checks.push({element,phases});
    }
    p.view('fireworks');p.sample(7.123);const uniforms=[];p.root.traverse(o=>{if(o.material?.uniforms?.uTime)uniforms.push(o.material.uniforms.uTime.value);});
    if(!uniforms.some(x=>Math.abs(x-7.123)<.000001))throw new Error('fireworks did not receive relative show time');
    return {epoch,absoluteFloat32Resolution:Math.fround(epoch+.123)-Math.fround(epoch),checks,fireworksUniformTimes:uniforms,stats:p.stats()};
  });
  await page.screenshot({path:'output/playwright/world-v1-vfx/epoch-1790000000.png'});if(errors.length)throw new Error(errors.join('\n'));
  return {checkedAt:new Date().toISOString(),method:'Actual WebGL shader render at epoch 1.79e9; five skills in three phases and fireworks; GPU uniforms remain short relative ages.',...result,errors,limits:['One local browser; not a network or 20-device acceptance.']};
}
