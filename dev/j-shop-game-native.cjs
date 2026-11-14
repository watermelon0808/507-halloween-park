async page=>{
 const room=__AUTHORED_ROOM__,roomId=room.id;
 await page.bringToFront();await page.locator('#game').focus();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const read=()=>page.evaluate(id=>{const s=worldV1Review.stats();return{p:s.self.position,yaw:s.controls.yaw,pitch:s.controls.pitch,pointerLocked:s.controls.pointerLocked,action:s.self.action,g:s.self.indoorGamesG?.games.find(g=>g.roomId===id),souvenirs:s.self.souvenirs,notice:document.querySelector('#notice').textContent,interaction:document.querySelector('#interact').textContent};},roomId);
 const visits=[];
 async function aim(target){for(let i=0;i<8;i++){const s=await read();if(s.pointerLocked){await page.keyboard.press('Escape');continue;}const dx=target.x-s.p.x,dz=target.z-s.p.z,h=Math.hypot(dx,dz),a=Math.atan2(-dx,-dz),d=Math.atan2(Math.sin(a-s.yaw),Math.cos(a-s.yaw)),pitch=target.y===undefined?s.pitch:Math.atan2(target.y-(s.p.y+1.3),h),dp=pitch-s.pitch;if(Math.abs(d)<.012&&Math.abs(dp)<.012)return;await page.mouse.move(640,360);await page.mouse.down();await page.mouse.move(640+Math.max(-500,Math.min(500,-d/.002)),360+Math.max(-250,Math.min(250,-dp/.002)),{steps:2});await page.mouse.up();}}
 async function go(x,z,label){for(let n=0;n<30;n++){const s=await read(),d=Math.hypot(x-s.p.x,z-s.p.z);if(d<.16){visits.push({label,...s});return;}await aim({x,z});await page.keyboard.down('w');await page.waitForTimeout(Math.min(400,Math.max(35,(d-.09)/3.8*1000)));await page.keyboard.up('w');await page.waitForTimeout(90);}throw Error('Native walk blocked '+label+': '+JSON.stringify(await read()));}
 async function press(){await page.keyboard.press('e');await page.waitForTimeout(1200);}
 async function green(){await page.waitForFunction(()=>{const n=document.querySelector('#indoor-cue-meter'),v=+n.getAttribute('aria-valuenow');return !document.querySelector('#indoor-cue').hidden&&v>=75&&v<=82;},null,{timeout:7000,polling:10});await press();}
 function expect(s,phase,label){if(s.g?.phase!==phase)throw Error(label+': '+JSON.stringify(s));}
 const initial=await read();
 if(room.kind==='shell'){
  const sequence=initial.g.sequence??__OBSERVED_SEQUENCE__;
  await page.waitForFunction(id=>worldV1Review.stats().self.indoorGamesG.games.find(g=>g.roomId===id)?.phase==='memory',roomId,{timeout:8000});
  for(let n=0;n<sequence.length;n++){const target=room.fixtures['item-'+sequence[n]];await go(target.x,target.z+1.65,'note-'+n);await aim(target);await press();const s=await read();if(s.g.failures!==initial.g.failures)throw Error('Memory note failed: '+JSON.stringify(s));}
 }
 if(room.kind==='herb'){
  expect(initial,'wash','Herb start');await aim(room.fixtures.target);await page.keyboard.press('x');await page.waitForTimeout(3300);expect(await read(),'prune','Water did not clean the herb');
  await green();expect(await read(),'harvest','Pruning timing');
  const source=room.fixtures.source;await go(source.x,source.z+1.65,'seedling-source');await aim(source);await press();expect(await read(),'carry','Seedling pickup');
  await page.screenshot({path:'output/playwright/J-'+roomId+'-held-seedling.png'});
  await go(source.x,room.room.z,'carry-clear-source');await go(room.fixtures.output.x,room.room.z,'carry-aisle');await go(room.fixtures.output.x,room.fixtures.output.z+1.65,'plant-output');await aim(room.fixtures.output);await press();
 }
 if(room.kind==='repair'){
  expect(initial,'repair','Repair start');
  for(let i=0;i<3;i++){const target=room.fixtures['item-'+i];await go(target.x,target.z+1.65,'repair-piece-'+i);await aim(target);for(let n=0;n<initial.g.solution[i];n++)await press();}
  await go(room.console.x,room.room.z,'repair-assembly');await aim(room.console);await press();expect(await read(),'charge','Physical part assembly');await aim(room.fixtures.target);await page.keyboard.press('c');await page.waitForTimeout(3200);
 }
 if(['paper','costume'].includes(room.kind)){
  if(initial.g.phase==='choose'){const pick=room.fixtures['item-'+initial.g.expected];await go(pick.x,pick.z+1.65,'chosen-material');await aim(pick);await press();expect(await read(),'craft','Material pickup');}else expect(initial,'craft','Craft resume');
  await go(room.console.x,room.room.z,'craft-workbench');
  for(let n=initial.g.phase==='craft'?initial.g.progress:0;n<3;n++){
   const start=Date.now();while(Date.now()-start<900){const s=await read();expect(s,'craft','Craft tracking');if(s.g.guidance)await aim(s.g.guidance);await page.waitForTimeout(30);}
   let pressed=false,cueError=null;const cue=page.waitForFunction(()=>{const v=+document.querySelector('#indoor-cue-meter').getAttribute('aria-valuenow');return !document.querySelector('#indoor-cue').hidden&&v>=72&&v<=86;},null,{timeout:9000,polling:10}).then(async()=>{await page.keyboard.press('e');pressed=true;}).catch(e=>{cueError=e;pressed=true;});
   while(!pressed){const s=await read();expect(s,'craft','Craft tracking');if(s.g.guidance)await aim(s.g.guidance);await page.waitForTimeout(30);}await cue;if(cueError)throw cueError;
   const contactStart=Date.now();while(Date.now()-contactStart<700){const s=await read();if(s.g.guidance)await aim(s.g.guidance);await page.waitForTimeout(50);}await page.waitForTimeout(500);
   const after=await read();if(after.g.failures!==initial.g.failures)throw Error('Craft fold failed: '+JSON.stringify(after));
  }
  expect(await read(),'launch','Completed all three folds');await go(room.fixtures.output.x,room.room.z,'display-approach');await go(room.fixtures.output.x,room.fixtures.output.z+1.2,'display-point');await aim({...room.fixtures.output,y:room.room.y+3});
  await page.evaluate(id=>{const n=worldV1Review.stage.scene.getObjectByName('G_ROOM_'+id+'_CARRY_TEMPLATE');if(!n)throw Error('Authored carry model absent');window.jReleaseProbe={running:true,samples:[]};function record(){if(!jReleaseProbe.running)return;const s=worldV1Review.stats(),g=s.self.indoorGamesG?.games.find(g=>g.roomId===id),position=n.position.clone().setFromMatrixPosition(n.matrixWorld).toArray();let visible=true;for(let p=n;p;p=p.parent)visible=visible&&p.visible;jReleaseProbe.samples.push({at:performance.now(),time:s.self.indoorGamesG?.time,phase:g?.phase,launchAt:g?.launchAt,position,visible});requestAnimationFrame(record);}requestAnimationFrame(record);},roomId);await press();
 }
 await page.waitForTimeout(1600);const finished=await read();const renderedRelease=await page.evaluate(()=>{if(!window.jReleaseProbe)return null;jReleaseProbe.running=false;return jReleaseProbe.samples;});await page.screenshot({path:'output/playwright/J-'+roomId+'-game.png'});
 return{roomId,initial,visits,finished,renderedRelease,errors,scope:'Actual mouse look, native W/E and visible/public demonstration notes; authored carry world matrix sampled read-only after real inputs. No direct interaction command, state, coordinate or clock mutation.'};
}
