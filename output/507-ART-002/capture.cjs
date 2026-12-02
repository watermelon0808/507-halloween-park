const path = require('node:path');
const fs = require('node:fs/promises');
const {createHash} = require('node:crypto');
const { chromium } = require(process.env.PLAYWRIGHT_LIBRARY || 'C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright');

async function main() {
  const out = path.join(__dirname,'runtime');
  await fs.mkdir(out,{recursive:true});
  const browser = await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
  try {
    const page = await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('requestfailed',req=>errors.push(req.url()+' '+req.failure()?.errorText));
    page.on('response',res=>{if(res.status()>=400) errors.push(res.status()+' '+res.url());});
    const url=process.env.LAB_URL || 'http://127.0.0.1:8922';
    await page.goto(url+'/');
    await page.waitForFunction(()=>!!window.labReview);
    await page.evaluate(()=>window.labReview.ready);
    const measurements=[];
    for (const id of ['paving','stairs','grass','flower','lawn','tree','tree-source']) {
      await page.evaluate(id=>window.labReview.select(id),id);
      for(const mode of ['day','rake']) {
        await page.evaluate(mode=>window.labReview.applyLight(mode),mode);
        await page.waitForTimeout(550);
        await page.screenshot({path:path.join(out,id+'-'+mode+'.jpg'),type:'jpeg',quality:94,
          style:'#lab > :not(canvas){visibility:hidden}'});
        const frameTiming = await page.evaluate(()=>window.labReview.measure(240));
        frameTiming.gpuTimer = await page.evaluate(()=>window.labReview.measureGpu());
        measurements.push(frameTiming);
      }
    }
    const fileNames = [
      'paving/basecolor.jpg','paving/normal_gl.jpg','paving/roughness.jpg','paving/stone-stairs-lod1.glb',
      'plant/grass-tuft.glb','garden/flower-gazania-1k.glb','lawn/basecolor.jpg','lawn/normal_gl.jpg','lawn/roughness.jpg',
      'tree/tree.glb','tree/source/tree-b-lod0.glb'
    ];
    const inputSha256 = {};
    for (const file of fileNames) inputSha256[file] = createHash('sha256')
      .update(await fs.readFile(path.join(__dirname,'samples',file))).digest('hex');
    await fs.writeFile(path.join(out,'measurements.json'),JSON.stringify({
      date:new Date().toISOString(), browser:browser.version(),three:'0.186.1',
      headless:true, antialias:true,shadow:'PCF 2048', viewport:[1920,1080],dpr:1,
      timing:'requestAnimationFrame, warmed rotating camera; 240 intervals per sample/light. Separate EXT_disjoint_timer_query_webgl2 around renderer.render for 60 fixed-view frames; disjoint windows discarded. Draw totals include shadow pass and test floor; resident textures accumulate across reviewed samples',
      inputSha256,measurements,errors
    },null,2));
    if(errors.length) throw new Error(errors.join('\n'));
    console.log(measurements.map(x=>[x.sample,x.mode,x.mean_fps.toFixed(1),x.calls,x.triangles,x.gpu]));
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
