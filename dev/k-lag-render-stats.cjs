async page=>{
 await page.bringToFront();
 return await page.evaluate(()=>{
  const s=window.worldV1Review?.stats(),c=document.querySelector('canvas'),g=c?.getContext('webgl2'),x=g?.getExtension('WEBGL_debug_renderer_info');
  return{load:document.querySelector('#load-text')?.textContent,ready:s?.ready,playing:s?.playing,fps:s?.fps,calls:s?.calls,triangles:s?.triangles,cpu:s?.cpu,gpu:x?g.getParameter(x.UNMASKED_RENDERER_WEBGL):null,visible:document.visibilityState,canvas:[c?.width,c?.height],clock:s?.presentation?.clock};
 });
}
