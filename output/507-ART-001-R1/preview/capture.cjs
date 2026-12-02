const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_ROOT || path.join(os.homedir(),'Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright'));
const output=path.join(__dirname,'../runtime');
const variant=process.argv[2]||'before';
if(!['before','after'].includes(variant))throw Error('Use before or after');
const origin='http://127.0.0.1:8931';
const measureOnly=process.argv[3]==='bench';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const pct=(arr,q)=>[...arr].sort((a,b)=>a-b)[Math.ceil(arr.length*q)-1];
async function main(){
  await fs.mkdir(output,{recursive:true});
  const onDisk=variant==='before'?'../../507-ART-001/model/eclipse-gate-art001.glb':'../model/eclipse-gate-art001-r1.glb';
  const modelHash=hash(await fs.readFile(path.resolve(__dirname,onDisk)));
  const browser=await chromium.launch({channel:'msedge',headless:!measureOnly,args:['--enable-gpu','--use-angle=d3d11','--disable-background-timer-throttling','--disable-renderer-backgrounding','--window-position=80,40']});
  try {
    const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
    page.setDefaultTimeout(120000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',e=>{if(e.type()==='error')errors.push(e.text());});
    page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
    let served;
    await page.route('**/review/'+variant+'.glb',async request=>{
      const response=await request.fetch();
      const payload=await response.body();
      served=hash(payload);
      await request.fulfill({response,body:payload});
    },{times:1});
    await page.goto(origin+'/?variant='+variant+'&view=entrance&time=day&capture=1');
    await page.waitForFunction(()=>!!window.r1Review);
    await page.evaluate(()=>r1Review.ready);
    if(served!==modelHash)throw Error('Served model SHA does not match working file.');
    const result={variant,modelHash,served,browser:browser.version(),headed:measureOnly,utc:new Date().toISOString(),errors,phases:{}};
    for(const phase of ['day','night']) {
      await page.evaluate(phase=>parkReview.ready('entrance',phase),phase);
      if(!measureOnly){
        const shots=phase==='day'?['entrance','ringDetail','capital','roofDetail']:['entrance','ringDetail'];
        result.phases[phase]={};
        for(const shot of shots) {
          const data=await page.evaluate(([s,p])=>r1Review.snapshot(s,p),[shot,phase]);
          if(data.state.visibleWrongSeason || data.conditions.canvas.join()!=='1920,1080')throw Error('Wrong phase or resolution.');
          result.phases[phase][shot]=data;
          await page.screenshot({path:path.join(output,[variant,phase,shot].join('-')+'.jpg'),quality:96});
        }
      }else{
        await page.evaluate(p=>gateReview.walk(p,5),phase);
        const record=await page.evaluate(p=>gateReview.walk(p,14),phase);
        const dt=record.frames.map(f=>f[1]),calls=record.frames.map(f=>f[2]),tris=record.frames.map(f=>f[3]);
        const gpu=record.gpuQuery.samples.map(item=>item[1]);
        record.summary={fps:dt.length*1000/record.frames.at(-1)[0],p50:pct(dt,.5),p95:pct(dt,.95),p99:pct(dt,.99),
          callsP50:pct(calls,.5),callsMax:Math.max(...calls),trisP50:pct(tris,.5),trisMax:Math.max(...tris),over20ms:dt.filter(v=>v>20).length,
          gpuP50:gpu.length?pct(gpu,.5):null,gpuP95:gpu.length?pct(gpu,.95):null};
        result.phases[phase]=record;
        console.log(variant,phase,record.summary);
      }
    }
    await fs.writeFile(path.join(output,variant+'-'+(measureOnly?'bench':'stills')+'.json'),JSON.stringify(result));
    console.log('DONE',variant,'errors',errors);
    if(errors.length)process.exitCode=1;
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
