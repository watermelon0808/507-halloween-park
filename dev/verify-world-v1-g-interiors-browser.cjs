async page=>{
 const errors=[],shaderErrors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')shaderErrors.push(m.text());});
 await page.goto('http://127.0.0.1:8796/public/world-v1.html?review=1&room=G_INTERIORS_QA');await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:120000});await page.click('#enter');await page.waitForFunction(()=>worldV1Review.stats().playing);
 const api=await page.evaluate(()=>fetch('/api/world').then(r=>r.json())),room=api.world.indoorGamesG.rooms.find(r=>r.id==='main-street-books');
 await page.click('#map-button');const destination=page.locator('[data-destination="room-g:main-street-books"]').first();if(!await destination.isVisible())await page.locator('#destinations details[data-region="common"] summary').click();await destination.click();
 await page.waitForFunction(()=>worldV1Review.stats().self?.travelEpoch>0&&!worldV1Review.stats().self?.action,null,{timeout:45000});await page.waitForTimeout(700);
 const before=await page.evaluate(()=>worldV1Review.stats().self.position);await page.keyboard.down('w');await page.waitForTimeout(1600);await page.keyboard.up('w');await page.waitForTimeout(500);
 const after=await page.evaluate(()=>worldV1Review.stats().self.position);await page.screenshot({path:'output/playwright/G-books-native-w.png'});
 const snapshot=await page.evaluate(()=>{const s=worldV1Review.stats();return{self:s.self,indoor:s.indoorG,loaded:s.loaded,lake:s.lake,fps:s.fps};});
 const nearest=snapshot.indoor.interactions.sort((a,b)=>Math.hypot(a.position.x-after.x,a.position.z-after.z)-Math.hypot(b.position.x-after.x,b.position.z-after.z))[0];
 await page.keyboard.press('e');await page.waitForTimeout(500);const game=await page.evaluate(()=>worldV1Review.stats().indoorG.games);
 await page.evaluate(()=>{worldV1Review.send({type:'host',action:'night'});worldV1Review.setCamera([0,9,-220],[0,8,-365]);});await page.waitForTimeout(1700);await page.screenshot({path:'output/playwright/G-lake-actual-night.png'});
 return{errors,shaderErrors,room:{id:room.id,before,after,centre:room.room,nearest},games:game,loaded:snapshot.loaded,lake:snapshot.lake,fps:snapshot.fps,scope:'Actual browser map button, native W and E; fixed production room/door route; no player-position injection'};
}
