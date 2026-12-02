const path=require('node:path'),fs=require('node:fs/promises'),{createHash}=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_LIBRARY||'C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright');
const mode=process.argv[2]||'all', origin=process.env.PAVING_URL||'http://127.0.0.1:8932';
const shots=[
 ['a','day','dry','eye'],['b','day','dry','eye'],['a','night','wet','eye'],['b','night','wet','eye'],
 ['a','day','dry','ring'],['a','night','dry','ring'],['a','night','wet','ring'],['a','day','dry','step'],['a','day','dry','plan']
];
(async()=>{
 const dir=path.join(__dirname,'runtime');await fs.mkdir(dir,{recursive:true});
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11','--disable-renderer-backgrounding','--disable-background-timer-throttling']});
 try{
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
  page.setDefaultTimeout(90000);
  const problems=[],result=[],inputs={};
  page.on('pageerror',e=>problems.push(e.message));page.on('console',m=>{if(m.type()==='error')problems.push(m.text());});
  page.on('requestfailed',r=>problems.push(r.url()+' '+r.failure()?.errorText));
  page.on('response',r=>{if(r.status()>=400 && !r.url().endsWith('favicon.ico'))problems.push(r.status()+' '+r.url());});
  await page.goto(origin,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>!!window.pavingReview);await page.evaluate(()=>window.pavingReview.ready);
  for(const [variant,phase,water,view] of shots){
    if(mode==='bench' && view!=='eye')continue;
    const state={variant,phase,water,view}, meta=await page.evaluate(opts=>window.pavingReview.set(opts),state);
    await page.waitForTimeout(350);const id=[variant,phase,water,view].join('-');
    if(mode!=='bench')await page.screenshot({type:'jpeg',quality:95,path:path.join(dir,id+'.jpg'),style:'#lab > :not(canvas){visibility:hidden}'});
    if(mode!=='stills' && view==='eye'){
      await page.evaluate(()=>window.pavingReview.benchmark()); // independent warm-up on the same path
      meta.motion=await page.evaluate(()=>window.pavingReview.benchmark());
    }
    result.push({id,...meta});
  }
  for(const file of ['paving.glb','paving-b.glb']){
    inputs[file]=createHash('sha256').update(await fs.readFile(path.join(__dirname,'model',file))).digest('hex');
  }
  const report={date:new Date().toISOString(),inputs,three:'0.186.1',edge:browser.version(),headless:true,devicePixelRatio:1,shadow:'2048 PCF',
    notes:'Identical eye camera and 240-frame lateral/forward path after a full 240-frame warm-up per case. GPU timer queries cover renderer.render including shadows. Stage plane included. No game or players loaded.',
    result,errors:[...new Set(problems)]};
  await fs.writeFile(path.join(dir,mode==='bench'?'performance.json':'cameras.json'),JSON.stringify(report,null,2));
  console.log(report.result.map(x=>[x.id,x.calls,x.triangles,x.motion?.p95_ms]));if(problems.length)throw Error(report.errors.join('\n'));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
