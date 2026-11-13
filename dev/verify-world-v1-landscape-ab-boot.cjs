async page=>{
 const cellSize=page.url().endsWith('#128')?128:64;
 let interception=null;
 await page.route('**/src/world-v1/scene.js',async route=>{
  const response=await route.fetch(),original=await response.text(),needle='spatialInstances.set(id,partitionStaticInstances(gltf.scene,{excludedNodes}));';
  if(!original.includes(needle))throw new Error('Scene audit fixture no longer matches the reviewed call');
  const body=cellSize===128?original.replace(needle,"spatialInstances.set(id,partitionStaticInstances(gltf.scene,{excludedNodes,...(id==='landscape'?{cellSize:128}:{})}));"):original;
  interception={cellSize,changed:body!==original,originalBytes:original.length,responseStatus:response.status()};
  await route.fulfill({response,body,contentType:'text/javascript; charset=utf-8'});
 });
 await page.setViewportSize({width:1440,height:900});
 await page.goto('http://127.0.0.1:8796/public/world-v1.html?room=LANDSCAPE_D_AB_'+cellSize+'&review=1',{waitUntil:'domcontentloaded'});
 const cdp=await page.context().newCDPSession(page);await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:true});await page.bringToFront();
 await page.locator('#enter').waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('#enter').disabled,null,{timeout:90000});await page.locator('#enter').click();
 await page.waitForFunction(()=>window.worldV1Review?.stats().playing&&document.querySelector('#loading').hidden,null,{timeout:10000});
 const boot=await page.evaluate(({cellSize,interception})=>{const r=window.worldV1Review,s=r.stats();window.landscapeAB={cellSize,interception,states:[],fixture:{url:location.href,viewport:[innerWidth,innerHeight,devicePixelRatio],build:document.querySelector('#hud small').textContent,quality:document.querySelector('#quality').value},boot:{self:s.self,controls:s.controls,partition:s.renderWork.spatialInstances.landscape,loaded:s.loaded}};return window.landscapeAB;},{cellSize,interception});return boot;
}
