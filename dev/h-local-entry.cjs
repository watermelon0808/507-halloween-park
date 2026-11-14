async page=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));const started=Date.now();await page.goto('http://127.0.0.1:8796/public/world-v1.html?room=H_LOCAL_REVIEW&review=1');
 try{await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:30000});}catch{return{ready:false,elapsedMs:Date.now()-started,loading:await page.locator('#load-text').textContent(),errors};}
 const readyMs=Date.now()-started;await page.locator('#enter').click();await page.waitForFunction(()=>worldV1Review.stats().playing,null,{timeout:10000});await page.waitForTimeout(1000);await page.screenshot({path:'output/playwright/H-local-entry.png'});
 return{ready:true,readyMs,errors,stats:await page.evaluate(()=>{const s=worldV1Review.stats();return{loaded:s.loaded,calls:s.calls,triangles:s.triangles,textures:s.textures,fps:s.fps,self:s.self.position,primary:s.parkCast}})};
}
