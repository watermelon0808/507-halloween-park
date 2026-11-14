async page=>{
 await page.bringToFront();await page.locator('#game').focus();
 const read=()=>page.evaluate(()=>{const s=worldV1Review.stats();return {p:s.self.position,bodyYaw:s.presentation.bodyYaw,cameraYaw:s.controls.yaw,action:s.self.action,choice:document.querySelector('#aim-mode').value};});
 const turns=[];
 for(const keys of [['w'],['w','d'],['d'],['s','d'],['s'],['s','a'],['a'],['w','a']]){
  await page.waitForTimeout(3000);
  for(const k of keys)await page.keyboard.down(k);
  await page.waitForTimeout(450);for(const k of keys)await page.keyboard.up(k);
  await page.waitForTimeout(450);const before=await read();
  await page.keyboard.press('x');await page.waitForTimeout(250);const after=await read();
  turns.push({keys,before,after,bodyTurn:Math.abs(Math.atan2(Math.sin(after.bodyYaw-before.bodyYaw),Math.cos(after.bodyYaw-before.bodyYaw)))});
 }
 await page.screenshot({path:'output/playwright/I-fixed-aim-eight-directions.png'});
 return {turns,scope:'Eight native WASD travel directions then released keys and water cast; camera unchanged; read-only stats, no game state or commands injected.'};
}
