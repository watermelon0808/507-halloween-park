async page=>{
 const roomsToCheck=['main-street-books'];
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.reload();await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:120000});await page.click('#enter');await page.waitForFunction(()=>worldV1Review.stats().playing);
 await page.evaluate(()=>{worldV1Review.clearCamera();window.gNativeRoomResults=[];window.gNativeKeys=[];document.addEventListener('keydown',e=>{if(e.code==='KeyE'){const s=worldV1Review.stats(),t=worldV1Review.cameraStats().time;gNativeKeys.push({time:t,systemTime:Date.now()/1000,clock:s.presentation.clock,cue:document.querySelector('#indoor-cue').dataset.ready,pointer:document.querySelector('#indoor-cue-pointer').style.left,game:s.indoorG.games.find(g=>g.roomId==='main-street-books')});}});});
 const rooms=await page.evaluate(()=>fetch('/api/world').then(r=>r.json()).then(a=>a.world.indoorGamesG.rooms));
 const read=()=>page.evaluate(()=>{const s=worldV1Review.stats();return{p:s.self.position,yaw:s.controls.yaw,epoch:s.self.travelEpoch,action:s.self.action,prompt:document.querySelector('#interact').textContent,games:s.indoorG.games,fps:s.fps};});
 const angle=a=>Math.atan2(Math.sin(a),Math.cos(a));
 async function face(yaw){
  for(let i=0;i<8;i++){const current=await read(),delta=angle(yaw-current.yaw);if(Math.abs(delta)<.01)return;
   const dx=Math.max(-300,Math.min(300,-delta/.002));await page.mouse.move(650,450);await page.mouse.down();await page.mouse.move(650+dx,450,{steps:2});await page.mouse.up();}
 }
 async function walk(target){
  let blocked=0;for(let i=0;i<32;i++){const before=await read(),dx=target.x-before.p.x,dz=target.z-before.p.z,d=Math.hypot(dx,dz);if(d<.24)return before.p;
   await face(Math.atan2(-dx,-dz));await page.keyboard.down('w');await page.waitForTimeout(Math.min(350,Math.max(45,(d-.1)/4*1000)));await page.keyboard.up('w');await page.waitForTimeout(75);const after=await read();
   if(Math.hypot(after.p.x-before.p.x,after.p.z-before.p.z)<.025){if(++blocked>=3)throw Error('Native walk blocked: '+JSON.stringify({target,before:before.p,after:after.p}));}else blocked=0;
  }throw Error('Native walk iteration limit');
 }
 function corners(route){const result=[route[0]];for(let i=1;i<route.length-1;i++){const a=route[i-1],b=route[i],c=route[i+1],v=[b.x-a.x,b.z-a.z],w=[c.x-b.x,c.z-b.z],den=Math.hypot(...v)*Math.hypot(...w);if(den&&v[0]*w[0]+v[1]*w[1]<den*.99)result.push(b);}result.push(route.at(-1));return result;}
 const results=[];
 for(const id of roomsToCheck){const room=rooms.find(r=>r.id===id),before=await read();await page.click('#map-button');const button=page.locator('#destinations button[data-destination="room-g:'+id+'"]');if(!await button.isVisible())await page.locator('#destinations details[data-region="'+room.regionId+'"] summary').click();await button.click();
  await page.waitForFunction(epoch=>{const s=worldV1Review.stats().self;return s.travelEpoch>epoch&&!s.action;},before.epoch??0,{timeout:45000});await page.waitForTimeout(500);const arrival=await read(),waypoints=corners(room.samples);
  try{for(const p of waypoints.slice(1))await walk(p);const inside=await read();await page.keyboard.press('e');await page.waitForTimeout(950);const active=await read();await page.screenshot({path:'output/playwright/G-native-'+id+'.png'});results.push({id,arrival:arrival.p,inside:inside.p,prompt:inside.prompt,game:active.games.find(g=>g.roomId===id),fps:active.fps,passed:!!active.games.find(g=>g.roomId===id)});}
  catch(error){results.push({id,arrival:arrival.p,error:error.message,last:await read(),passed:false});await page.keyboard.up('w');}
  await page.evaluate(results=>window.gNativeRoomResults=results,results);
 }
 const r=rooms.find(r=>r.id==='main-street-books'),game=()=>read().then(s=>s.games.find(g=>g.roomId===r.id));
 const g=await game(),item=r.fixtures['item-'+g.expected],standing={...item,x:item.x-1.2};await walk(standing);await face(-Math.PI/2);await page.keyboard.press('e');await page.waitForTimeout(1150);const picked=await game();
 await page.screenshot({path:'output/playwright/G-book-carry-third.png'});await page.keyboard.press('v');await page.waitForTimeout(350);await page.screenshot({path:'output/playwright/G-book-carry-first.png'});
 await walk({...r.fixtures.output,x:r.fixtures.output.x-1.2});await face(-Math.PI/2);const beforePlace=await read();await page.keyboard.press('e');await page.waitForTimeout(1200);const placed=await game();await page.screenshot({path:'output/playwright/G-book-placed-first.png'});
 await page.waitForFunction(()=>document.querySelector('#indoor-cue').dataset.ready==='true'&&!document.querySelector('#indoor-cue').hidden&&parseFloat(document.querySelector('#indoor-cue-pointer').style.left)>75&&parseFloat(document.querySelector('#indoor-cue-pointer').style.left)<82,null,{timeout:8000});await page.keyboard.press('e');await page.waitForTimeout(100);const stampObserved=await page.evaluate(()=>worldV1Review.stats().self.action);await page.waitForTimeout(1500);const keyObservations=await page.evaluate(()=>window.gNativeKeys);const final=await read(),reward=await page.evaluate(()=>worldV1Review.stats().self.souvenirs);
 return{scope:'Native map, W/mouse/E, pick actual requested book, first/third-person carry, walk to output, contact/place, timed stamp and actual souvenir.',errors,keyObservations,stampObserved,results,picked,placed,beforePlace:beforePlace.p,final:final.games.find(g=>g.roomId===r.id),reward};
}
