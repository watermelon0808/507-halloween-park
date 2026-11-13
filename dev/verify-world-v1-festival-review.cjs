async page=>{
 const errors=[],checks=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
 await page.goto('http://127.0.0.1:8790/public/world-v1-festival-review.html');await page.setViewportSize({width:1600,height:1000});await page.waitForFunction(()=>document.querySelectorAll('nav button').length===14);
 const data=await page.evaluate(()=>fetch('/assets/world-v1/festival-review/index.json').then(r=>r.json()));
 async function image(selector,expected){
  await page.locator(selector).evaluate(async image=>{await image.decode();});
  const result=await page.locator(selector).evaluate(image=>({src:image.getAttribute('src'),width:image.naturalWidth,height:image.naturalHeight}));
  if(result.width!==expected.width||result.height!==expected.height)throw new Error('Wrong decoded image dimensions '+selector);return result;
 }
 for(const v of data.views){
  await page.getByRole('button',{name:v.name,exact:true}).click();
  for(const[mode,text]of[['day','白天'],['night','夜晚']]){
   await page.getByRole('button',{name:text,exact:true}).click();const decoded=await image('#main-image',v.dimensions[mode]);if(decoded.src!==v[mode])throw new Error('Wrong image URL');
   const context=await page.locator('#context').textContent();if(context!==v.context)throw new Error('Missing model/scene context');checks.push({view:v.id,mode,decoded:true,contextShown:true});
  }
  await page.getByRole('button',{name:'日夜并排',exact:true}).click();await image('#pair-day',v.dimensions.day);await image('#pair-night',v.dimensions.night);
 }
 await page.getByRole('button',{name:data.views[0].name,exact:true}).click();await page.getByRole('button',{name:'夜晚',exact:true}).click();await image('#main-image',data.views[0].dimensions.night);await page.screenshot({path:'output/playwright/world-v1-festival-review/desktop.png',fullPage:true});
 const desktop=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
 await page.setViewportSize({width:390,height:844});
 for(const v of data.views){await page.getByRole('button',{name:v.name,exact:true}).click();await image('#main-image',v.dimensions.night);}
 await page.getByRole('button',{name:data.views[0].name,exact:true}).click();await page.getByRole('button',{name:'日夜并排',exact:true}).click();await image('#pair-day',data.views[0].dimensions.day);await image('#pair-night',data.views[0].dimensions.night);
 const mobile=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);await page.screenshot({path:'output/playwright/world-v1-festival-review/mobile.png',fullPage:true});
 await page.setViewportSize({width:1600,height:1000});await page.getByRole('button',{name:'夜晚',exact:true}).click();await page.locator('#main-image').scrollIntoViewIfNeeded();
 const links=await page.locator('a').evaluateAll(a=>a.map(x=>x.getAttribute('href')));
 if(!links.includes('/public/world-v1.html?room=CLASS507')||!links.includes('/assets/world-v1/preview/join.png'))throw new Error('Missing game or QR link');
 const report={checkedAt:new Date().toISOString(),scope:'Actual browser checks of 14 tabs, 28 image decodes, 14 day/night comparisons and desktop/mobile layout; not art approval',views:data.views.length,images:checks.length,checks,pairsLoaded:14,mobileTabsOpened:14,desktopNoHorizontalOverflow:desktop,mobileNoHorizontalOverflow:mobile,gameAndQrLinksPresent:true,errors,passed:checks.length===28&&desktop&&mobile&&errors.length===0};await page.evaluate(r=>window.festivalGalleryVerification=r,report);return report;
}
