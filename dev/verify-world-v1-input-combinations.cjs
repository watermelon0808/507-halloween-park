async page=>{
 const start=await page.evaluate(()=>performance.now());
 await page.keyboard.down('w');await page.keyboard.down('ShiftLeft');await page.keyboard.down('ShiftRight');await page.waitForTimeout(130);await page.keyboard.up('ShiftLeft');await page.waitForTimeout(130);await page.keyboard.up('ShiftRight');await page.waitForTimeout(130);await page.keyboard.up('w');
 await page.keyboard.down('ControlLeft');await page.keyboard.down('ControlRight');await page.keyboard.down('t');await page.waitForTimeout(80);await page.keyboard.up('ControlLeft');await page.keyboard.up('ControlRight');await page.keyboard.up('t');await page.waitForTimeout(900);
 const result=await page.evaluate(start=>{const s=worldV1Review.stats(),p=window.pulsePackets.filter(p=>p.at>=start);return{packets:p,position:s.self.position,stats:s.presentation.prediction,connection:document.querySelector('#connection').textContent,notice:document.querySelector('#notice').textContent,build:document.querySelector('#hud small').textContent,invalidNotices:p.filter(p=>p.type==='notice'&&p.message?.includes('无效'))};},start);await page.screenshot({path:'output/playwright/world-v1-D2-input-combinations.png'});return result;
}
