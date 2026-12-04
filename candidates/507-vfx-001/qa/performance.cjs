const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require(path.join(os.homedir(),'Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright'));
const comparison=process.argv.includes('--street');
const out=path.join(os.homedir(),'Desktop/507_VFX_001_REVIEW/性能',comparison?'主街专项':'');
const origin='http://127.0.0.1:9031';
const cameras=[
  ['入口',null,[12,8,83],[-3,14,25],46],
  ['主街','entry',[-3,6.4,-64],[0,8.5,-119],46],
  ['湖岸','lake:lake-dock',[-32,8,-228],[35,24,-399],56],
];
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const mean=a=>a.reduce((t,v)=>t+v,0)/a.length;
function summarize(runs){
  const frame=runs.flatMap(r=>r.frame).sort((a,b)=>a-b);
  const gpu=runs.flatMap(r=>r.gpu).sort((a,b)=>a-b);
  const p=(a,v)=>a[Math.ceil(a.length*v)-1];
  const round=n=>Math.round(n*100)/100;
  return {frames:frame.length,averageFPS:round(1000/mean(frame)),onePercentLowFPS:round(1000/mean(frame.slice(-Math.ceil(frame.length*.01)))),
    p95FrameMs:round(p(frame,.95)),gpuSamples:gpu.length,gpuMeanMs:gpu.length?round(mean(gpu)):null,gpuP95Ms:gpu.length?round(p(gpu,.95)):null};
}
async function main(){
  fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11','--disable-renderer-backgrounding','--disable-features=CalculateNativeWinOcclusion','--enable-webgl-developer-extensions']});
  const report={start:new Date().toISOString(),resolution:[1920,1080],dpr:1,gameQuality:'medium',fogQuality:'auto',players:1,secondsPerBlock:7,order:[false,true,true,false],results:[],errors:[]};
  const raw=[];
  try{
    const cdp=await browser.newBrowserCDPSession(),system=await cdp.send('SystemInfo.getInfo');
    report.gpuDevices=system.gpu.devices;report.browser=browser.version();report.cpu=os.cpus()[0].model;
    const p=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
    p.on('pageerror',e=>report.errors.push(e.message));p.setDefaultTimeout(120000);
    await p.addInitScript(()=>localStorage.setItem('world-v1-quality','medium'));
    await p.goto(origin+'/public/world-v1.html?review=1&room=PERF'+Date.now().toString(36),{waitUntil:'domcontentloaded'});
    await p.locator('#player-name').fill('夜雾性能实测');await p.locator('#enter').click();
    await p.locator('body.playing').waitFor();
    await p.waitForFunction(()=>window.worldV1Review?.stats().nightBlend>.98&&window.parkVfx001?.stats().active);
    report.context=await p.evaluate(()=>{
      const stage=worldV1Review.stage,gl=stage.renderer.getContext();
      const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2'),debug=gl.getExtension('WEBGL_debug_renderer_info');
      const original=stage.render.bind(stage);let sample=null,queries=[],count=0;
      function poll(){
        const invalid=ext&&gl.getParameter(ext.GPU_DISJOINT_EXT);
        while(queries.length&&(invalid||gl.getQueryParameter(queries[0].q,gl.QUERY_RESULT_AVAILABLE))){
          const {q,owner}=queries.shift();
          if(!invalid)owner.gpu.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);
          gl.deleteQuery(q);
        }
      }
      stage.render=function(...args){
        if(!sample&&!queries.length)return original(...args);
        const t=performance.now();
        if(sample){if(sample.last)sample.frame.push(t-sample.last);sample.last=t;}
        poll();
        let q;
        if(sample&&ext&&++count%8===0&&queries.length<8&&!gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)){
          q=gl.createQuery();gl.beginQuery(ext.TIME_ELAPSED_EXT,q);
        }
        try{return original(...args);}finally{if(q){gl.endQuery(ext.TIME_ELAPSED_EXT);queries.push({q,owner:sample});}}
      };
      window.beginVfxPerf=()=>{worldV1Review.cpu.reset();sample={frame:[],gpu:[],last:0};count=0};
      window.endVfxPerf=async()=>{const captured=sample;sample=null;await new Promise(r=>setTimeout(r,250));return captured};
      return {renderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),timerQuery:!!ext,buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight]};
    });
    for(const [name,destination,pos,target,fov] of cameras.filter(c=>!comparison||c[0]==='主街')){
      if(destination){
        await p.evaluate(d=>worldV1Review.send({type:'travel',destination:d}),destination);
        await p.waitForFunction(d=>Math.abs(worldV1Review.stats().self?.position?.z-(d==='entry'?-80:-235))<10,destination);
      }
      await p.evaluate(({pos,target,fov})=>{worldV1Review.setCamera(pos,target);worldV1Review.stage.camera.fov=fov;worldV1Review.stage.camera.updateProjectionMatrix();},{pos,target,fov});
      await delay(4500);
      const before=await p.evaluate(()=>worldV1Review.stats().nightBlend);
      const runs=[];
      for(const enabled of report.order){
        await p.evaluate(flag=>{parkVfx001.set({enabled:flag});parkVfx001.baseline(!flag);},enabled);
        await delay(1200);
        await p.evaluate(()=>window.beginVfxPerf());await delay(report.secondsPerBlock*1000);
        const sample=await p.evaluate(()=>window.endVfxPerf());
        if(!await p.evaluate(()=>!!worldV1Review.stats().self?.position))throw Error('Room reset during sample: '+name);
        if(sample.frame.length<15)throw Error('Insufficient rendered frames: '+name);
        const diagnostics=await p.evaluate(()=>({fog:parkVfx001.stats(),cpu:worldV1Review.cpu.stats()}));
        runs.push({enabled,...sample,...diagnostics});
      }
      raw.push({name,runs});report.results.push({name,camera:pos,target,fov,nightBlend:before,off:summarize(runs.filter(r=>!r.enabled)),on:summarize(runs.filter(r=>r.enabled))});
      fs.writeFileSync(path.join(out,'帧采样.json'),JSON.stringify(raw));fs.writeFileSync(path.join(out,'1080p实测.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report.results.at(-1)));
    }
    report.complete=true;
  }finally{report.end=new Date().toISOString();fs.writeFileSync(path.join(out,'1080p实测.json'),JSON.stringify(report,null,2));await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
