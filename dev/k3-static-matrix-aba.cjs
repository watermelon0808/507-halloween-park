async page=>{
 const root='http://127.0.0.1:8797',captureId=Date.now().toString(36),errors=[],onError=e=>errors.push(e.message),samples=[];let setup=null,restoration=null,result;
 const views=[{id:'entrance',position:[.82,5.56,73.46],target:[.82,5.56,40]},{id:'shop-street',position:[14,6,34],target:[0,5,18]},{id:'lake-skyline',position:[0,12,-95],target:[0,8,-220]}];
 await page.setViewportSize({width:1280,height:720});page.on('pageerror',onError);
 try{
  await page.goto(root+'/public/world-v1.html?room=K3_MATRIX_ABA_'+captureId+'&review=1',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:90000});await page.locator('#player-name').fill('独立矩阵诊断');await page.locator('#enter').click();await page.waitForFunction(()=>window.worldV1Review.stats().playing,null,{timeout:15000});await page.evaluate(()=>worldV1Review.send({type:'host',action:'day'}));await page.waitForFunction(()=>document.querySelector('#time-label').textContent.includes('白昼'));await page.waitForTimeout(12000);
  setup=await page.evaluate(()=>{
   const r=worldV1Review,seen=new Set(),rows=[],packs=[];
   for(const[id,p]of r.stage.packs){if(!p.scene.userData.authoredSource)continue;let count=0;p.scene.traverse(n=>{if(!seen.has(n)&&n.matrixAutoUpdate===false&&n.matrixWorldAutoUpdate===false){seen.add(n);rows.push({node:n,local:n.matrixAutoUpdate,world:n.matrixWorldAutoUpdate,baseline:n.matrixWorld.elements.slice(),assetId:id});count++;}});if(count)packs.push({assetId:id,nodes:count});}
   window.__k3MatrixABA={rows};const gl=r.stage.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');return{staticNodes:rows.length,packs,gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),userAgent:navigator.userAgent,build:document.querySelector('#hud small').textContent,quality:document.querySelector('#quality').value,loaded:r.stats().loaded,scope:'Diagnostic only. No source files or visible meshes changed. B temporarily enables both transform flags only on currently frozen authored nodes; A2 restores their exact captured flags.'};
  });
  if(!setup.staticNodes)throw Error('No frozen authored nodes found');
  for(const view of views){
   await page.evaluate(v=>worldV1Review.setCamera(v.position,v.target),view);await page.waitForTimeout(1000);
   for(const phase of['A-frozen','B-auto','A2-restored']){
    const toggled=await page.evaluate(auto=>{let changed=0;for(const r of __k3MatrixABA.rows){r.node.matrixAutoUpdate=auto?true:r.local;r.node.matrixWorldAutoUpdate=auto?true:r.world;changed++;}return changed;},phase==='B-auto');await page.waitForTimeout(750);await page.evaluate(()=>worldV1Review.cpu.reset());const start=await page.evaluate(()=>performance.now());await page.waitForTimeout(2500);
    const sample=await page.evaluate(()=>{
     const r=worldV1Review,s=r.stats(),rows=__k3MatrixABA.rows;let matrixDriftNodes=0,maxMatrixDelta=0;for(const entry of rows){let changed=false;for(let i=0;i<16;i++){const d=Math.abs(entry.node.matrixWorld.elements[i]-entry.baseline[i]);maxMatrixDelta=Math.max(maxMatrixDelta,d);if(d>1e-6)changed=true;}if(changed)matrixDriftNodes++;}
     return{cpu:s.cpu,calls:s.calls,triangles:s.triangles,textures:s.textures,geometries:s.geometries,loaded:[...s.loaded].sort(),loading:s.loading,renderWork:s.renderWork,resourceMemory:s.resourceMemory,frameFps:s.fps,at:performance.now(),matrixDriftNodes,maxMatrixDelta,heap:performance.memory?{used:performance.memory.usedJSHeapSize,total:performance.memory.totalJSHeapSize}:null};
    });samples.push({view,phase,toggled,durationMs:sample.at-start,...sample});
   }
  }
  result={passed:true,root,captureId,viewport:{width:1280,height:720},headless:true,setup,samples,errors,scope:'Controlled same-page frozen/auto/restored ABA, three fixed review-camera views. Main-thread render submission is not GPU elapsed time. No source/frozen/quality changes; user browser untouched.'};
 }catch(error){result={passed:false,error:error.message,root,captureId,setup,samples,errors};}
 finally{
  restoration=await page.evaluate(()=>{const saved=window.__k3MatrixABA;if(!saved)return{needed:false};let mismatches=0;for(const r of saved.rows){r.node.matrixAutoUpdate=r.local;r.node.matrixWorldAutoUpdate=r.world;if(r.node.matrixAutoUpdate!==r.local||r.node.matrixWorldAutoUpdate!==r.world)mismatches++;}const nodes=saved.rows.length;delete window.__k3MatrixABA;worldV1Review.clearCamera();return{needed:true,restoredNodes:nodes,flagMismatches:mismatches};}).catch(error=>({error:error.message}));await page.goto('about:blank').catch(()=>{});page.off('pageerror',onError);
 }
 return{...result,restoration,qaLeft:true};
}
