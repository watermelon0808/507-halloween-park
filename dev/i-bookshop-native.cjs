async page=>{
 await page.bringToFront();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const read=()=>page.evaluate(()=>{const s=worldV1Review.stats();return{p:s.self.position,mode:s.self.mode,grounded:s.self.grounded,blocked:s.self.blocked,yaw:s.controls.yaw,pointerLocked:s.controls.pointerLocked,firstPerson:s.controls.firstPerson,epoch:s.self.travelEpoch,action:s.self.action,games:s.self.indoorGamesG?.games,notice:document.querySelector('#notice').textContent,interaction:document.querySelector('#interact').textContent,loaded:s.loaded,roomNode:!!worldV1Review.stage.packs.get('shop-books-h2')};});
 const visits=[];
 async function face(x,z){for(let i=0;i<8;i++){const s=await read();if(s.pointerLocked){await page.keyboard.press('Escape');continue;}const target=Math.atan2(-(x-s.p.x),-(z-s.p.z)),delta=Math.atan2(Math.sin(target-s.yaw),Math.cos(target-s.yaw));if(Math.abs(delta)<.012)return;await page.mouse.move(640,360);await page.mouse.down();await page.mouse.move(640+Math.max(-500,Math.min(500,-delta/.002)),360,{steps:2});await page.mouse.up();}}
 async function go(x,z,label){for(let n=0;n<30;n++){const s=await read(),distance=Math.hypot(x-s.p.x,z-s.p.z);if(distance<.16){visits.push({label,...s});return;}await face(x,z);await page.keyboard.down('w');await page.waitForTimeout(Math.min(400,Math.max(35,(distance-.09)/3.8*1000)));await page.keyboard.up('w');await page.waitForTimeout(90);}throw new Error('Native walking did not reach '+label+': '+JSON.stringify(await read()));}
 await page.locator('#map-button').click();await page.locator('#destinations button[data-destination="room-g:main-street-books"]').click();
 await page.waitForFunction(()=>{const s=worldV1Review.stats();return s.self?.travelEpoch>0&&!s.self.action&&Math.hypot(s.self.position.x-16.5,s.self.position.z+112.03)<1;},null,{timeout:60000,polling:100});
 await page.locator('#game').focus();if(!(await read()).firstPerson)await page.keyboard.press('v');
 visits.push({label:'map-arrival',...await read()});await page.screenshot({path:'output/playwright/I-bookshop-native-entry.png'});
 for(const[x,z,label]of[[21.7,-111.5,'inside-door'],[20.1,-111.5,'door-turn'],[20.1,-106.5,'stair-approach'],[21.5,-106.5,'first-tread'],[26.9,-106.5,'half-floor'],[26.9,-104.7,'landing-turn'],[21.5,-104.7,'upper-floor'],[20.6,-104.7,'upper-exit']])await go(x,z,label);
 await page.screenshot({path:'output/playwright/I-bookshop-native-upstairs.png'});
 return{visits,errors,scope:'Actual map selection, mouse drag and native W walking through the doorway, both stair flights and landing, using read-only feedback. No coordinate/aim/clock injection or direct interaction commands.'};
}
