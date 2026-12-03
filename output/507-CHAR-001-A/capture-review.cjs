const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright');

const origin = process.argv[2] || 'http://127.0.0.1:8979';
const evidence = path.join(__dirname,'05-实机证据');
fs.mkdirSync(evidence,{recursive:true});
const report = { origin, engine:'Three.js 0.186.1', viewport:{width:1440,height:960}, checks:{}, errors:[] };

async function run(){
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11']});
  try{
    const page=await browser.newPage({viewport:report.viewport,deviceScaleFactor:1});
    page.on('pageerror',error=>report.errors.push(error.message));
    page.on('console',message=>{if(message.type()==='error')report.errors.push(message.text());});
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    for(const id of ['male','female']){
      await page.locator('[data-model='+id+']').click();
      await page.waitForFunction(selected=>window.reviewTech?.ready()===selected,id,{timeout:45000});
      const stats=await page.evaluate(()=>window.reviewTech.stats());
      assert.ok(stats.triangles>12000&&stats.skinMeshes>=4&&stats.joints>=45);
      assert.ok(stats.morphs.length>=2);
      for (const [view,surface] of [['front','color'],['side','color'],['back','color'],['quarter','color'],['head','color'],['hands','color'],['quarter','wire']]){
        await page.locator('[data-view='+view+']').click();
        await page.locator('[data-surface='+surface+']').click();
        await page.waitForTimeout(140);
        await page.locator('#stage').screenshot({path:path.join(evidence,id+'-'+view+'-'+surface+'.png')});
      }
      await page.locator('[data-surface=color]').click();
      const morphVerified=[];
      for(const [key,view] of [['ChinWidth','head'],['WaistGirth','quarter']]){
        await page.locator('[data-view='+view+']').click();
        await page.locator('#morph-key').selectOption(key);
        await page.locator('#morph').evaluate(input=>{input.value='.76';input.dispatchEvent(new Event('input',{bubbles:true}));});
        assert.equal(await page.evaluate(()=>window.reviewTech.stats().morphWeight),.76);
        await page.waitForTimeout(140);
        await page.locator('#stage').screenshot({path:path.join(evidence,id+'-'+key+'.png')});
        morphVerified.push(key);
      }
      report.checks[id]={...stats,morphVerified};
    }
    assert.deepEqual(report.errors,[]);
    const concepts=await browser.newPage({viewport:report.viewport,deviceScaleFactor:1});
    await concepts.goto(origin+encodeURI('/03-概念参考/index.html'),{waitUntil:'networkidle'});
    assert.equal(await concepts.locator('img').count(),6);
    assert.equal(await concepts.locator('img').evaluateAll(images=>images.every(image=>image.naturalWidth>=1500)),true);
    await concepts.screenshot({path:path.join(evidence,'concept-overview.png'),fullPage:true});
    report.checks.conceptsLoaded=6;
  }finally{await browser.close();fs.writeFileSync(path.join(evidence,'browser-check.json'),JSON.stringify(report,null,2));}
}

run().catch(error=>{console.error(error);process.exitCode=1;});
