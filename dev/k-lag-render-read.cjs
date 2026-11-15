async page=>{
 await page.bringToFront();
 const started=Date.now();
 try{await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:45000});}catch{}
 const read=()=>page.evaluate(()=>{
  const s=window.worldV1Review?.stats(),c=document.querySelector('canvas'),g=c?.getContext('webgl2'),x=g?.getExtension('WEBGL_debug_renderer_info');
  return{load:document.querySelector('#load-text')?.textContent,ready:s?.ready,playing:s?.playing,fps:s?.fps,calls:s?.calls,triangles:s?.triangles,cpu:s?.cpu,gpu:x?g.getParameter(x.UNMASKED_RENDERER_WEBGL):null,visible:document.visibilityState,canvas:[c?.width,c?.height],clock:s?.presentation?.clock};
 });
 const before=await read();
 if(!before.ready)return{elapsedMs:Date.now()-started,before};
 await page.locator('#player-name').fill('性能检查');await page.locator('#enter').click();
 await page.waitForFunction(()=>window.worldV1Review?.stats().playing,null,{timeout:15000});
 await page.locator('#game').focus();await page.keyboard.down('w');await page.waitForTimeout(1600);await page.keyboard.up('w');
 await page.waitForTimeout(4000);const after=await read();await page.goto('about:blank');
 return{elapsedMs:Date.now()-started,before,after,qaLeft:true,scope:'Actual native browser entry and walking; loopback bypasses public tunnel, visual settings unchanged.'};
}
