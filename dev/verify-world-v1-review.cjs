async page=>{
 const errors=[],checks=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
 await page.goto('http://127.0.0.1:8790/public/world-v1-review.html');await page.setViewportSize({width:1600,height:900});await page.waitForFunction(()=>document.querySelectorAll('nav button').length===10);
 const titles=await page.locator('nav button').allTextContents();
 for(const title of titles){await page.getByRole('button',{name:title,exact:true}).click();for(const mode of ['白天','夜晚']){await page.getByRole('button',{name:mode,exact:true}).click();await page.waitForFunction(()=>{const i=document.querySelector('#main-image');return i.complete&&i.naturalWidth===1600&&i.naturalHeight===900;});checks.push({title,mode,valid:true});}}
 await page.getByRole('button',{name:'日夜并排',exact:true}).click();await page.waitForFunction(()=>[...document.querySelectorAll('#pair img')].every(i=>i.complete&&i.naturalWidth===1600));
 await page.getByRole('button',{name:'公共入口',exact:true}).click();await page.screenshot({path:'output/playwright/world-v1/review-desktop.png'});
 await page.setViewportSize({width:390,height:844});await page.locator('#pair').scrollIntoViewIfNeeded();const mobile=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);await page.screenshot({path:'output/playwright/world-v1/review-mobile.png',fullPage:true});await page.setViewportSize({width:1600,height:900});
 const report={checkedAt:new Date().toISOString(),scope:'Actual review-page controls, image decoding and mobile layout. This is not aesthetic approval.',checks,views:titles.length,images:checks.length,pairLoaded:true,mobileNoHorizontalOverflow:mobile,errors,passed:checks.length===20&&mobile&&errors.length===0};await page.evaluate(r=>window.galleryVerification=r,report);return report;
}
