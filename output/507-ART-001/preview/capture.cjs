// Run with the pinned desktop Playwright runtime available in this project environment.
const path=require('node:path'),fs=require('node:fs/promises'),os=require('node:os');
const crypto=require('node:crypto');
const pw=process.env.PLAYWRIGHT_ROOT||path.join(os.homedir(),'Desktop','GPT SKILL LIST','_runtimes','playwright','node_modules','playwright');
const {chromium}=require(pw);
const dir=path.join(__dirname,'..','runtime');
const base='http://127.0.0.1:'+Number(process.env.GATE_REVIEW_PORT||8917)+'/';
const mode=process.argv[2]||'stills';
const variants=(process.argv[3]||'before,after').split(',');
const phases=(process.argv[4]||'day,night').split(',');
const percentile=(arr,p)=>arr.slice().sort((a,b)=>a-b)[Math.ceil(arr.length*p)-1];
function summary(r){
  const ms=r.frames.map(f=>f[1]),calls=r.frames.map(f=>f[2]),tris=r.frames.map(f=>f[3]);
  return {frames:ms.length,avgFps:ms.length*1000/r.frames.at(-1)[0],p50Ms:percentile(ms,.5),
    p95Ms:percentile(ms,.95),p99Ms:percentile(ms,.99),worstMs:Math.max(...ms),
    above20ms:ms.filter(t=>t>20).length,medianCalls:percentile(calls,.5),maxCalls:Math.max(...calls),
    medianTris:percentile(tris,.5),maxTris:Math.max(...tris)};
}
(async()=>{
  await fs.mkdir(dir,{recursive:true});
  const headed = mode!=='stills';
  const browser=await chromium.launch({channel:'msedge',headless:!headed,args:['--enable-gpu','--use-angle=d3d11','--disable-background-timer-throttling','--disable-renderer-backgrounding','--window-position=80,40']});
  try {
    const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
    page.setDefaultTimeout(120000);
    const errors=[],warnings=new Set();
    page.on('pageerror',err=>errors.push(String(err)));
    page.on('console',e=>{if(e.type()==='error')errors.push(e.text());if(e.type()==='warning')warnings.add(e.text());});
    page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
    page.on('requestfailed',r=>errors.push(r.url()+' '+r.failure().errorText));
    for(const variant of variants) {
      const gate=variant==='before'?path.join(__dirname,'../../../assets/world-v1/main-park-v5/architecture/eclipse-gate.glb'):path.join(__dirname,'../model/eclipse-gate-art001.glb');
      const sha256=crypto.createHash('sha256').update(await fs.readFile(gate)).digest('hex');
      const expectedRoute=variant==='before'?'/assets/world-v1/main-park-v5/architecture/eclipse-gate.glb':'/review/candidate.glb';
      let servedSha256='';
      await page.route('**'+expectedRoute,async route=>{
        const delivered=await route.fetch();
        const payload=await delivered.body();
        servedSha256=crypto.createHash('sha256').update(payload).digest('hex');
        await route.fulfill({response:delivered,body:payload});
      },{times:1});
      await page.goto(base+'?variant='+variant+'&capture=1',{waitUntil:'networkidle'});
      await page.waitForFunction(()=>!!window.gateReview);
      await page.evaluate(()=>parkReview.ready('entrance','day'));
      if(sha256!==servedSha256) throw new Error('On-disk '+sha256+' and served '+servedSha256+' gate versions differ.');
      for(const phase of phases) {
        const tag=variant+'-'+phase;
        const metadata={variant,phase,sha256,servedSha256,mode,headed,browserVersion:browser.version(),datetime:new Date().toISOString()};
        await page.evaluate(async phase=>{await parkReview.ready('entrance',phase);},phase);
        if(mode==='stills') {
          metadata.stills={};
          for(const view of ['entrance','parterre','wholeGate','eye']) {
            metadata.stills[view]=await page.evaluate(([view,phase])=>gateReview.still(view,phase),[view,phase]);
            await page.screenshot({path:path.join(dir,tag+'-'+view+'.png')});
          }
        } else {
          const warmup=await page.evaluate(async phase=>await gateReview.walk(phase,5),phase);
          metadata.warmupSeconds=5;
          const result=await page.evaluate(async ([phase,record])=>await gateReview.walk(phase,14,record),[phase,mode==='video']);
          if(result.movie) {
            await fs.writeFile(path.join(dir,tag+'-walk.webm'),Buffer.from(result.movie,'base64'));
            delete result.movie;
          }
          metadata.result=result;metadata.summary=summary(result);
          console.log(tag,JSON.stringify(metadata.summary));
        }
        metadata.errors=[...errors];metadata.warnings=[...warnings];
        await fs.writeFile(path.join(dir,tag+'-'+mode+'.json'),JSON.stringify(metadata,null,2));
        console.log(tag,mode,errors.length);
      }
    }
    if(errors.length){console.error(errors.join('\n').slice(0,3000));process.exitCode=1;}
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
