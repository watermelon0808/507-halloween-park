async page=>{
 const room=__AUTHORED_ROOM__,roomId=room.id,checkStairs=__CHECK_STAIRS__;
 await page.bringToFront();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const read=()=>page.evaluate(id=>{const s=worldV1Review.stats();return{p:s.self.position,grounded:s.self.grounded,blocked:s.self.blocked,yaw:s.controls.yaw,pitch:s.controls.pitch,pointerLocked:s.controls.pointerLocked,firstPerson:s.controls.firstPerson,epoch:s.self.travelEpoch,action:s.self.action,g:s.self.indoorGamesG?.games.find(g=>g.roomId===id),souvenirs:s.self.souvenirs,notice:document.querySelector('#notice').textContent,interaction:document.querySelector('#interact').textContent};},roomId);
 const visits=[];
 async function face(x,z){for(let i=0;i<8;i++){const s=await read();if(s.pointerLocked){await page.keyboard.press('Escape');continue;}const a=Math.atan2(-(x-s.p.x),-(z-s.p.z)),d=Math.atan2(Math.sin(a-s.yaw),Math.cos(a-s.yaw));if(Math.abs(d)<.012)return;await page.mouse.move(640,360);await page.mouse.down();await page.mouse.move(640+Math.max(-500,Math.min(500,-d/.002)),360,{steps:2});await page.mouse.up();}}
 async function go(x,z,label){for(let n=0;n<30;n++){const s=await read(),d=Math.hypot(x-s.p.x,z-s.p.z);if(d<.16){visits.push({label,...s});return;}await face(x,z);await page.keyboard.down('w');await page.waitForTimeout(Math.min(400,Math.max(35,(d-.09)/3.8*1000)));await page.keyboard.up('w');await page.waitForTimeout(90);}throw Error('Native walking blocked at '+label+': '+JSON.stringify(await read()));}
 async function path(points,prefix){for(let i=0;i<points.length;i++){const p=points[i],prev=points[i-1],next=points[i+1];if(prev&&next){const a=[p[0]-prev[0],p[1]-prev[1],p[2]-prev[2]],b=[next[0]-p[0],next[1]-p[1],next[2]-p[2]],cross=Math.hypot(a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]);if(cross<.00001&&a[0]*b[0]+a[1]*b[1]+a[2]*b[2]>0)continue;}await go(p[0],-p[1],prefix+'-'+i);}}
 const epoch=(await read()).epoch??0;
 await page.locator('#map-button').click();await page.locator('#destinations button[data-destination="room-g:'+roomId+'"]').click();
 await page.waitForFunction(({id,epoch})=>{const s=worldV1Review.stats(),r=s.world;return s.self.travelEpoch>epoch&&!s.self.action;},{id:roomId,epoch},{timeout:60000,polling:100});
 await page.locator('#game').focus();if(!(await read()).firstPerson)await page.keyboard.press('v');
 visits.push({label:'map-arrival',...await read()});await face(room.room.x,room.room.z);await page.screenshot({path:'output/playwright/J-'+roomId+'-entry.png'});
 await path(room.routeNative,'door');await page.screenshot({path:'output/playwright/J-'+roomId+'-interior.png'});
 let upstairs=null;
 if(checkStairs){await path(room.stairApproachNative,'stair-approach');
 for(let i=0;i<room.stairsRoutes.length;i++){if(i>0){const last=room.stairsRoutes[i-1].at(-1),first=room.stairsRoutes[i][0],x=Math.sign(room.room.x)*21.9;await go(x,-last[1],'level-'+i+'-clear-return-rail');await go(x,-first[1],'level-'+i+'-central-aisle');}await path(room.stairsRoutes[i],'stairs-up-'+i);}
 upstairs=await read();await face(room.room.x,room.room.z);await page.screenshot({path:'output/playwright/J-'+roomId+'-upstairs.png'});
 for(let i=room.stairsRoutes.length-1;i>=0;i--){await path([...room.stairsRoutes[i]].reverse(),'stairs-down-'+i);if(i>0){const first=room.stairsRoutes[i][0],last=room.stairsRoutes[i-1].at(-1),x=Math.sign(room.room.x)*21.9;await go(x,-first[1],'level-'+i+'-down-clear-rail');await go(x,-last[1],'level-'+i+'-down-aisle');}}
 await path([...room.stairApproachNative].reverse(),'return-aisle');}
 await go(room.console.x,room.room.z,'workbench-approach');await face(room.console.x,room.console.z);await page.keyboard.press('e');await page.waitForTimeout(1100);
 const started=await read();
 return{roomId,visits,upstairs,started,errors,scope:'Native map button, actual mouse look, first-person W walking through doorway and every staircase, return to ground-floor E workbench; read-only feedback, no state/coordinate/action injection.'};
}
