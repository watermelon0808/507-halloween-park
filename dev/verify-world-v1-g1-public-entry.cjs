async page=>{
 const errors=[],bad=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)bad.push({status:r.status(),path:new URL(r.url()).pathname});});
 const started=Date.now();await page.goto('https://navy-experimental-fuji-drinking.trycloudflare.com/public/world-v1.html?room=G1_PUBLIC_QA&review=1&v=20261114G1');
 try{await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:120000});}catch{return{ready:false,elapsedMs:Date.now()-started,errors,bad,loading:await page.locator('#load-text').textContent(),scope:'Public browser initial load still pending;not an entry success claim.'};}
 await page.click('#enter');await page.waitForFunction(()=>worldV1Review.stats().playing,null,{timeout:20000});await page.waitForTimeout(1000);
 const stats=await page.evaluate(()=>{const s=worldV1Review.stats();return{ready:s.ready,playing:s.playing,loaded:s.loaded,position:s.self.position,connection:document.querySelector('#connection').textContent,version:document.querySelector('#hud small').textContent};});await page.screenshot({path:'output/playwright/G1-public-entry.png'});
 return{...stats,elapsedMs:Date.now()-started,errors,bad,scope:'Actual HTTPS/WebGL/WSS browser entry on this PC via temporary public tunnel. Not an independent classmate/device test.'};
}
