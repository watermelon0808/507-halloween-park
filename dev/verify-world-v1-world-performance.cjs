async page=>{
 const origin='http://127.0.0.1:8794',phase=origin.endsWith(':8794')?'baseline':'optimized';
 const errors=[],regions=[],startedAt=new Date().toISOString();page.on('pageerror',e=>errors.push(String(e)));
 await page.setViewportSize({width:1440,height:900});await page.goto(origin+'/public/world-v1.html?room=WORLD_PERF_'+phase.toUpperCase()+'&review=1');
 await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:180000});await page.getByRole('button',{name:'进入乐园',exact:true}).click();await page.waitForFunction(()=>window.worldV1Review.stats().playing);
 await page.getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('button',{name:'切换万圣夜',exact:true}).click();await page.getByRole('button',{name:'关闭设置',exact:true}).click();
 await page.waitForFunction(()=>window.worldV1Review.stats().nightBlend>.9995,null,{timeout:60000});
 const catalog=await page.evaluate(()=>fetch('/api/world').then(r=>r.json()));
 const list=['common','sky','ocean','underground','forest','academy','ancient','anime'].map(id=>catalog.world.regions.find(r=>r.id===id));
 async function stats(){return await page.evaluate(()=>{const s=worldV1Review.stats();return{...s,self:s.self&&{position:s.self.position,velocity:s.self.velocity,mode:s.self.mode,action:s.self.action,grounded:s.self.grounded}};});}
 async function sample(label,milliseconds=1500){await page.evaluate(()=>worldV1Review.cpu?.reset());return await page.evaluate(({label,milliseconds})=>new Promise(resolve=>{const rows=[],start=performance.now();let last=start;function run(t){const s=worldV1Review.stats();rows.push({ms:t-last,calls:s.calls,triangles:s.triangles,position:s.presentation.position,camera:s.presentation.camera,programs:worldV1Review.stage.renderer.info.programs.length,slots:s.visibleLightSlots,fx:s.effects.activeCasts});last=t;if(t-start<milliseconds){requestAnimationFrame(run);return;}const values=rows.slice(1).map(r=>r.ms).sort((a,b)=>a-b),mean=values.reduce((a,b)=>a+b,0)/values.length,from=rows[0],to=rows.at(-1);resolve({label,frames:rows.length,meanMs:mean,p95Ms:values[Math.floor(values.length*.95)],maxMs:values.at(-1),over50ms:values.filter(v=>v>50).length,over100ms:values.filter(v=>v>100).length,fps:1000/mean,meanCalls:rows.reduce((a,r)=>a+r.calls,0)/rows.length,meanTriangles:rows.reduce((a,r)=>a+r.triangles,0)/rows.length,programs:[...new Set(rows.map(r=>r.programs))],pointLightSlots:[...new Set(rows.map(r=>r.slots))],maxCasts:Math.max(...rows.map(r=>r.fx||0)),distance:Math.hypot(to.position.x-from.position.x,to.position.y-from.position.y,to.position.z-from.position.z),heightDelta:to.position.y-from.position.y,cpu:worldV1Review.cpu?.stats()||s.cpu,from:from.position,to:to.position});}requestAnimationFrame(run);}),{label,milliseconds});}
 for(const region of list){
  await page.keyboard.press('m');await page.getByRole('button',{name:region.name,exact:true}).click();await page.waitForFunction(()=>worldV1Review.stats().self?.action?.kind==='zone-transit');await page.waitForFunction(()=>!worldV1Review.stats().self?.action,null,{timeout:30000});
  await page.waitForFunction(()=>worldV1Review.stats().loading.length===0,null,{timeout:120000});await page.waitForTimeout(600);
  const entry=await stats(),row={id:region.id,name:region.name,entry:entry.self.position,loaded:entry.loaded,samples:[],actions:[]};
  row.samples.push(await sample('idle'));
  await page.screenshot({path:'output/playwright/world-v1-performance/'+phase+'-'+region.id+'-night.png'});
  await page.keyboard.down('w');row.samples.push(await sample('walking'));await page.keyboard.up('w');await page.waitForTimeout(200);
  for(const[key,element]of[['z','fire'],['x','water'],['c','lightning']]){
   await page.waitForFunction(()=>!worldV1Review.stats().self?.action,null,{timeout:10000});await page.waitForTimeout(180);await page.keyboard.down('d');await page.keyboard.press(key);
   await page.waitForFunction(e=>worldV1Review.stats().self?.action?.element===e,element,{timeout:5000});row.samples.push(await sample('moving-cast-'+element,1900));await page.keyboard.up('d');await page.waitForFunction(()=>!worldV1Review.stats().self?.action,null,{timeout:10000});
  }
  await page.keyboard.press('f');await page.waitForTimeout(2300);const mounted=await stats();
  if(mounted.self.mode==='fly'){
   row.actions.push({kind:'broom-takeoff',passed:true});await page.keyboard.down('w');await page.keyboard.down('Space');row.samples.push(await sample('flight-forward-rise',900));await page.keyboard.up('Space');await page.keyboard.down('Control');row.samples.push(await sample('flight-forward-descend',900));await page.keyboard.up('Control');await page.keyboard.up('w');
   await page.keyboard.press('f');await page.waitForTimeout(3200);const landed=await stats();row.actions.push({kind:'broom-land',passed:landed.self.mode==='walk'&&!landed.self.action,evidence:landed.self});
  }else row.actions.push({kind:'broom-unavailable-at-this-location',mode:mounted.self.mode,notice:await page.locator('#notice').innerText(),expectedForDryOceanCity:region.id==='ocean'});
  row.final=await stats();regions.push(row);await page.evaluate(rows=>window.worldPerformanceRows=rows,regions);
 }
 return{startedAt,finishedAt:new Date().toISOString(),origin,phase,viewport:[1440,900],quality:'medium',pixelRatio:'unchanged default',browserMode:'Chromium default headless via pinned Playwright CLI',scope:'One desktop client, actual map travel and keyboard walk/three moving casts/broom rise+forward+descend where location allows. Sequential regions retain already loaded assets. Not a20-device acceptance test or GPU timer.',regions,errors,passed:regions.length===8&&errors.length===0,sourceRuntimeSha256:catalog.world.seasonal.runtimeSha256};
}
