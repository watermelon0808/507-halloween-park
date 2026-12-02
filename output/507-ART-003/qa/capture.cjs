const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {chromium}=require(process.env.PLAYWRIGHT_ROOT||path.join(os.homedir(),'Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright'));
const origin=process.env.ART003_URL||'http://127.0.0.1:8933';
const out=path.resolve(__dirname,'../evidence');
const [variant='after',mode='stills']=process.argv.slice(2);
if(!['before','after'].includes(variant)||!['stills','bench','profile','film'].includes(mode))throw Error('Invalid variant or capture mode');
const quantile=(a,p)=>a.length?[...a].sort((x,y)=>x-y)[Math.max(0,Math.ceil(a.length*p)-1)]:null;
async function main(){
  await fs.mkdir(out,{recursive:true});
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
  try {
    const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
    page.setDefaultTimeout(120000);
    const errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
    page.on('requestfailed',r=>errors.push(r.url()+' '+r.failure()?.errorText));
    await page.goto(origin+'/?variant='+variant+'&time=day&view=entrance&capture=1');
    await page.waitForFunction(()=>window.art003&&window.gateReview&&window.botanicalQA);
    await page.evaluate(()=>window.art003.ready);
    const report={variant,mode,utc:new Date().toISOString(),browser:browser.version(),resolution:[1920,1080],phases:{},errors};
    for(const phase of mode==='film'?['day']:['day','night']){
      const records=report.phases[phase]={};
      await page.evaluate(p=>window.art003.snapshot('entrance',p),phase);
      if(mode==='stills') {
        let views=['entrance','parterre'];
        if(variant==='after')views.push('bed');
        if(variant==='after'&&phase==='day')views.push('foliage','grass','flowers');
        for(const view of views){
          const meta=await page.evaluate(([v,p])=>window.art003.snapshot(v,p),[view,phase]);
          if(meta.state.visibleWrongSeason||meta.conditions.canvas.join()!=='1920,1080'||meta.state.phase!==phase)throw Error('Invalid stage at '+view);
          records[view]={camera:meta.state.camera,lens:meta.state.lensMM,time:meta.state.timeSeconds,draws:meta.state.drawCalls,triangles:meta.state.triangles,conditions:meta.conditions};
          await page.screenshot({path:path.join(out,variant+'-'+phase+'-'+view+'.jpg'),type:'jpeg',quality:94});
        }
      }
      if(mode==='profile'){
        records.corridor=await page.evaluate(()=>botanicalQA.corridor());
        for(const view of ['entrance','parterre','foliage','grass']){
          await page.evaluate(([v,p])=>window.art003.snapshot(v,p),[view,phase]);
          const state=await page.evaluate(()=>({resources:botanicalQA.inventory(),mask:botanicalQA.layerCounts()}));
          if(!state.resources.roots.length)throw Error('No tagged vegetation root');
          if(view==='entrance'||view==='parterre')state.shadow=await page.evaluate(()=>botanicalQA.shadowCost());
          records[view]=state;
        }
      }
      if(mode==='bench'){
        await page.evaluate(p=>gateReview.walk(p,5),phase);
        const r=await page.evaluate(p=>gateReview.walk(p,14),phase);
        const dt=r.frames.map(x=>x[1]),gpu=r.gpuQuery.samples.map(x=>x[1]),calls=r.frames.map(x=>x[2]),triangles=r.frames.map(x=>x[3]);
        records.walk={...r,summary:{fps:1000*dt.length/r.frames.at(-1)[0],p50:quantile(dt,.5),p95:quantile(dt,.95),
          p99:quantile(dt,.99),over20ms:dt.filter(x=>x>20).length,gpuP95:r.gpuQuery.disjoints?null:quantile(gpu,.95),
          callsP50:quantile(calls,.5),callsMax:Math.max(...calls),trisP50:quantile(triangles,.5),trisMax:Math.max(...triangles)}};
      }
      if(mode==='film'){
        const r=await page.evaluate(p=>gateReview.walk(p,17,true),phase);
        await fs.writeFile(path.join(out,'walk-source.webm'),Buffer.from(r.movie,'base64'));delete r.movie;records.walk=r;
      }
    }
    await fs.writeFile(path.join(out,variant+'-'+mode+'.json'),JSON.stringify(report));
    console.log(variant,mode,'done',errors);
    if(errors.length)throw Error(errors.join('\n'));
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
