async page=>{
 const checks=[],errors=[];const check=(id,passed,evidence)=>checks.push({id,passed:!!passed,evidence});page.on('pageerror',error=>errors.push(String(error)));
 await page.goto('http://127.0.0.1:8796/public/world-v1.html?room=NETWORK_HUD_QA&review=1');
 const cdp=await page.context().newCDPSession(page);await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:true});await page.bringToFront();
 await page.waitForFunction(()=>window.worldV1Review?.stats().ready,null,{timeout:120000});await page.getByRole('button',{name:'进入乐园',exact:true}).click();await page.waitForFunction(()=>worldV1Review.stats().playing);
 await page.getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('button',{name:'切换万圣夜',exact:true}).click();await page.getByRole('button',{name:'关闭设置',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#time-label').textContent.includes('万圣夜'));await page.keyboard.press('z');
 await page.waitForFunction(()=>document.querySelector('[data-element="fire"] .skill-state').textContent.includes('准备'));
 check('real-keyboard-cast-preparation-visible',true,await page.locator('[data-element="fire"]').innerText());
 await page.keyboard.down('w');const before=await page.evaluate(()=>worldV1Review.stats().self.position);
 await page.waitForFunction(()=>document.querySelector('[data-element="fire"] .skill-state').textContent.includes('释放'));
 const shared=await page.locator('[data-element] .skill-state').allTextContents();check('current-shared-cooldown-on-all-five-elements',shared.length===5&&shared.every(text=>text.includes('共享冷却')),shared);
 await page.waitForTimeout(400);const during=await page.evaluate(()=>worldV1Review.stats().self);await page.keyboard.up('w');check('cast-keeps-real-keyboard-movement',Math.hypot(during.position.x-before.x,during.position.z-before.z)>.5&&!during.blocked,{before,position:during.position,blocked:during.blocked});
 await page.waitForFunction(()=>document.querySelector('[data-element="fire"] .skill-state').textContent.includes('收招'));check('recovery-separate-from-cooldown',true,await page.locator('[data-element="fire"]').innerText());
 await page.waitForFunction(()=>document.querySelector('[data-element="fire"] .skill-state').textContent==='可释放');check('cooldown-expiry-restores-ready-label',true,await page.locator('[data-element="fire"]').innerText());
 await page.keyboard.press('g');await page.waitForFunction(()=>worldV1Review.stats().self.giantUntil>worldV1Review.stats().self.updatedAt);
 const giant=await page.locator('[data-action="giant"]').innerText();check('giant-effect-and-cooldown-shown-independently',giant.includes('巨化 ')&&giant.includes('冷却 ')&&giant.includes('持续 15秒'),giant);
 await page.waitForFunction(()=>!worldV1Review.stats().self.action);await page.keyboard.down('w');await page.waitForTimeout(150);await page.keyboard.press('Escape');await page.keyboard.down('w');await page.waitForTimeout(200);const held=await page.evaluate(()=>worldV1Review.stats().self);await page.keyboard.up('w');check('held-W-repeat-resumes-after-control-reset',Math.hypot(held.velocity.x,held.velocity.z)>3,{velocity:held.velocity});
 check('no-uncaught-browser-errors',errors.length===0,errors);
 await page.screenshot({path:'output/playwright/world-v1-network-hud-live.png'});
 return{checkedAt:new Date().toISOString(),scope:'Real8796 game UI, native keyboard casting/moving, authority giant buff and actual cooldown countdown. No forced player state, local browser only; separate WAN wire report covers network.',passed:checks.every(row=>row.passed),checks,errors};
}
