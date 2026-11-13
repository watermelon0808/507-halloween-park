async page=>{
 if(await page.locator('dialog[open] .close').count())await page.locator('dialog[open] .close').click();
 await page.keyboard.press('m');await page.getByRole('button',{name:'暮光大街与月蚀湖',exact:true}).click();await page.waitForTimeout(5900);
 await page.getByRole('button',{name:'设置',exact:true}).click();await page.locator('#reduced-motion').uncheck();await page.locator('[data-host="parade"]').click();await page.getByRole('button',{name:'关闭设置',exact:true}).click();
 await page.waitForFunction(()=>!document.querySelector('#parade-status').hidden);const announcement=await page.locator('#parade-status').textContent();
 await page.waitForTimeout(9000);
 await page.keyboard.down('ArrowRight');await page.waitForTimeout(2090);await page.keyboard.up('ArrowRight');
 const sample=()=>page.evaluate(()=>{const stage=worldV1Review.stage,s=worldV1Review.stats(),group=stage.scene.getObjectByName('night-spirits-and-procession');return{time:worldV1Review.cameraStats().time,status:document.querySelector('#parade-status').textContent,spirits:s.spirits,calls:s.calls,fps:s.fps,instances:group.children.filter(n=>n.isInstancedMesh).map(n=>({name:n.name,count:n.count,matrix:Array.from(n.instanceMatrix.array.slice(0,Math.min(n.count,3)*16)),wind:Array.from(n.geometry.getAttribute('spiritWind').array.slice(0,4))}))};});
 const first=await sample();await page.screenshot({path:'output/playwright/world-v1-D-parade-opening.png'});await page.waitForTimeout(6000);const second=await sample();
 await page.evaluate(({announcement,first,second})=>Object.assign(window.spiritsDVerification,{announcement,first,second}),{announcement,first,second});
 return{announcement,first:{time:first.time,spirits:first.spirits},second:{time:second.time,spirits:second.spirits},status:second.status};
}
