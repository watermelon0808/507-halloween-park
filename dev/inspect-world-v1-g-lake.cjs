async page=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:120000});
 await page.click('#enter');await page.waitForFunction(()=>worldV1Review.stats().playing);
 await page.evaluate(()=>{worldV1Review.send({type:'host',action:'night'});worldV1Review.setCamera([0,10,-46],[30,27,-230]);});
 await page.waitForTimeout(3500);
 await page.screenshot({path:'output/playwright/G-lake-before.png'});
 return await page.evaluate(()=>{const q=worldV1Review,s=q.stats(),out=[];q.stage.scene.updateMatrixWorld(true);q.stage.scene.traverse(n=>{if(n.isMesh&&n.visible&&(n.name.match(/island|cloud|sky|aurora/i))){const b={name:n.name,position:n.matrixWorld.elements.slice(12,15),scale:n.scale.toArray(),material:n.material?.name};out.push(b);}});return{errors:s.error,playing:s.playing,skyCandidates:out,night:s.nightBlend,water:q.stage.scene.getObjectByName('shared-reflection-connected-H0-waters')?.visible,reflection:s.renderWork.reflection,stats:{calls:s.calls,triangles:s.triangles}};});
}
