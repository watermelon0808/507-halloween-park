async page=>{
 await page.bringToFront();await page.locator('#game').focus();
 const read=()=>page.evaluate(()=>{const s=worldV1Review.stats();return{p:s.self.position,presentation:s.presentation.position,v:s.self.velocity,bodyYaw:s.presentation.bodyYaw,aimYaw:s.self.aimYaw,yaw:s.controls.yaw,pitch:s.controls.pitch,mode:s.self.mode,action:s.self.action,firstPerson:s.controls.firstPerson,prediction:s.presentation.prediction};});
 const before=await read();await page.keyboard.press('f');await page.waitForTimeout(2400);const mounted=await read();
 await page.keyboard.down('w');await page.keyboard.down('Shift');await page.keyboard.down('Space');await page.waitForTimeout(1000);
 await page.keyboard.press('z');await page.waitForTimeout(350);const castStart=await read();
 await page.keyboard.down('ArrowRight');await page.waitForTimeout(600);await page.keyboard.up('ArrowRight');const castTurn=await read();
 await page.keyboard.up('Space');await page.keyboard.up('w');await page.keyboard.down('d');await page.keyboard.down('Control');await page.waitForTimeout(1000);const descend=await read();
 for(const k of ['Control','d','Shift'])await page.keyboard.up(k);await page.waitForTimeout(1800);
 await page.keyboard.press('v');await page.keyboard.down('s');await page.keyboard.press('x');await page.waitForTimeout(400);const firstPersonCast=await read();await page.keyboard.up('s');
 await page.screenshot({path:'output/playwright/I-fixed-flight-moving-cast.png'});await page.keyboard.press('v');
 return{before,mounted,castStart,castTurn,descend,firstPersonCast,scope:'Native F summon and takeoff; Shift+W+Space climbing; Z fire then ArrowRight aim turn during preparation; Shift+D+Ctrl simultaneous descent/movement; first-person backward moving water cast. No state/clock/camera/commands injected.'};
}
