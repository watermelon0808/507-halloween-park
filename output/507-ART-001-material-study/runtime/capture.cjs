// Run with the pinned desktop Playwright installation and the independent ART-001 server on 8917.
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {createHash} = require('node:crypto');
const {chromium} = require(process.env.PLAYWRIGHT_ROOT || path.join(os.homedir(),'Desktop','GPT SKILL LIST','_runtimes','playwright','node_modules','playwright'));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const original = path.resolve(__dirname,'../../507-ART-001/model/eclipse-gate-art001.glb');
const materialStudy = path.resolve(__dirname,'../gate-tower-sandstone.glb');
const variants = [
  ['A',original,'56eb467948f27e54e45a5c645a447cdf054e72496c6755742a0d226a1ffbbda3'],
  ['B',materialStudy,'d770655c49fbcd868dd5ca8bdb8204e87b8925f70d2f9aa82debb4d3bb1f86d6'],
];
const url = 'http://127.0.0.1:8917/?variant=after&capture=1';
const tower = [[-20.8,5.714,41],[-17.1,9.4,31.7],42];
async function capture(browser, [id,file,expected]) {
  const context = await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:1,serviceWorkers:'block'});
  try {
    const bytes = await fs.readFile(file);
    if (digest(bytes)!==expected) throw new Error('Wrong model version on disk: '+id);
    const page = await context.newPage();
    page.setDefaultTimeout(90000);
    await page.addInitScript(()=>{
      const fetchPage=window.fetch.bind(window);
      window.fetch=async (...args)=>{
        const r=await fetchPage(...args);
        if(new URL(r.url,location.href).pathname==='/review/candidate.glb'){
          window.reviewedGateHash=r.clone().arrayBuffer().then(async bytes=>{
            const h=await crypto.subtle.digest('SHA-256',bytes);
            return [...new Uint8Array(h)].map(x=>x.toString(16).padStart(2,'0')).join('');
          });
        }
        return r;
      };
    });
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('requestfailed',r=>errors.push(r.url()+' '+r.failure()?.errorText));
    page.on('response',r=>{if(r.status()>=400) errors.push(r.status()+' '+r.url());});
    // Add the same fixed inspection camera to both in-memory review pages.
    await page.route('**/src/main-park-v5/map-art-001.js',async route=>{
      const upstream=await route.fetch();
      await route.fulfill({response:upstream,body:await upstream.text()+'\nshots.towerStudy = '+JSON.stringify(tower)+';\n'});
    });
    if(id==='B') await page.route('**/review/candidate.glb',route=>route.fulfill({contentType:'model/gltf-binary',body:bytes}));
    const load=page.waitForResponse(r=>new URL(r.url()).pathname==='/review/candidate.glb');
    await page.goto(url,{waitUntil:'networkidle'});
    const response=await load;
    await page.waitForFunction(()=>!!window.reviewedGateHash);
    const networkHash=await page.evaluate(()=>window.reviewedGateHash);
    if(networkHash!==expected) throw new Error('Unexpected browser response digest: '+id);
    await page.waitForFunction(()=>!!window.gateReview);
    await page.evaluate(()=>parkReview.ready('entrance','day'));
    const frames=[];
    for(const phase of ['day','night']){
      for(const camera of ['entrance','towerStudy']){
        const result=await page.evaluate(([shot,time])=>gateReview.still(shot,time),[camera,phase]);
        const {state,conditions}=result;
        if(state.visibleWrongSeason || state.assets.length!==18 || state.phase!==phase || state.preset!==camera || !state.assets.includes('/review/candidate.glb')) throw Error('Invalid scene in '+id+phase+camera);
        const filename=id+'-'+phase+'-'+camera+'.png';
        const pixels=await page.screenshot({path:path.join(__dirname,filename)});
        const {renderer,webglVersion,threeRevision,canvas,dpr,bloom,exposure}=conditions;
        frames.push({filename,sha256:digest(pixels),phase,camera,pov:state.camera,lensMM:state.lensMM,fovDegrees:state.fovDegrees,
          display:{canvas,dpr,renderer,webglVersion,threeRevision,bloom,exposure},sceneSeconds:state.timeSeconds,
          calls:state.drawCalls,triangles:state.triangles,assets:state.assets.length,wrongSeason:state.visibleWrongSeason});
      }
    }
    if(errors.length) throw Error(errors.join('\n'));
    return {id,model:path.basename(file),networkURL:response.url(),networkStatus:response.status(),sha256:networkHash,
      bytes:bytes.length,frames,errors};
  }finally{await context.close();}
}
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11']});
  try{
    const pair=[];
    for(const variant of variants) pair.push(await capture(browser,variant));
    for(const a of pair[0].frames){
      const b=pair[1].frames.find(x=>x.phase===a.phase&&x.camera===a.camera);
      for(const key of ['pov','lensMM','fovDegrees','display','sceneSeconds','assets','wrongSeason']){
        if(JSON.stringify(a[key])!==JSON.stringify(b[key])) throw Error('Comparison setup diverged at '+key);
      }
    }
    await fs.writeFile(path.join(__dirname,'evidence.json'),JSON.stringify({url,utc:new Date().toISOString(),edge:browser.version(),runs:pair},null,2));
    console.log(pair.map(r=>[r.id,r.sha256,r.frames.map(f=>[f.filename,f.calls,f.triangles])]));
  }finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
