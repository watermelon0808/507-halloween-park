const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright');
const src=path.resolve(__dirname,'../overlay/src'),origin='http://127.0.0.1:9031';
const probe=`
  if(window.__fogTileRequest){
    const q=window.__fogTileRequest;window.__fogTileRequest=null;
    const a=new Uint16Array(w*h*4),b=new Uint16Array(a.length),cpuMask=this.tiles.bytes.slice();
    renderer.readRenderTargetPixels(this.field,0,0,w,h,a);
    this.tiles.bytes.fill(255);this.tiles.texture.needsUpdate=true;
    this.quad.render(renderer);renderer.readRenderTargetPixels(this.field,0,0,w,h,b);
    this.tiles.bytes.set(cpuMask);this.tiles.texture.needsUpdate=true;
    let different=0,visible=0,peak=0,leaks=0;
    for(let i=0;i<a.length;i++){
      if(a[i]!==b[i])different++;
      if((i&3)===3&&b[i]!==0){visible++;peak=Math.max(peak,THREE.DataUtils.fromHalfFloat(b[i]));
        const texel=i>>2,u=(texel%w+.5)/w,v=(Math.floor(texel/w)+.5)/h;
        for(const [du,dv] of [[-1/w,-1/h],[-1/w,1/h],[1/w,-1/h],[1/w,1/h]]){
          const x=THREE.MathUtils.clamp(Math.floor((u+du)*32),0,31),y=THREE.MathUtils.clamp(Math.floor((v+dv)*18),0,17);
          const t=(y*32+x)*4;
          if(!(cpuMask[t]|cpuMask[t+1]|cpuMask[t+2]|cpuMask[t+3]))leaks++;
        }
      }
    }
    window.__fogTileResult={site:q,w,h,comparedChannels:a.length,differentChannels:different,nonzeroFogPixels:visible,peakOpacity:peak,emptyCompositeTileLeaks:leaks};
  }
`;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--use-angle=d3d11','--enable-gpu','--disable-renderer-backgrounding']});
  const result={origin,night:true,method:'On the same WebGL frame, draw its actual HDR fog field twice with identical scene depth, camera, radiance, time, sources and density. Second pass forces all volume bits in every tile. Compare every stored half-float channel and verify bilateral support in tiles classified empty.',samples:[],errors:[]};
  try{
    const p=await browser.newPage({viewport:{width:1280,height:720}});p.setDefaultTimeout(120000);
    p.on('pageerror',e=>result.errors.push(String(e)));
    p.on('console',m=>{if(m.type()==='error'&&/shader|webgl|framebuffer|uniform/i.test(m.text()))result.errors.push(m.text().slice(0,2000));});
    await p.addInitScript(()=>localStorage.setItem('world-v1-quality','medium'));
    for(const sub of ['park-rendering.js','world-v1/vfx-001-fog.js','world-v1/vfx-001-fog-tiles.js']){
      await p.route('**/src/'+sub+'*',r=>{
        let body=fs.readFileSync(path.join(src,sub),'utf8');
        if(sub.endsWith('vfx-001-fog.js')){
          const anchor='renderer.setRenderTarget(this.field);this.quad.render(renderer);';
          assert.ok(body.includes(anchor));body=body.replace(anchor,anchor+probe);
        }
        return r.fulfill({contentType:'text/javascript',body});
      });
    }
    await p.goto(origin+'/public/world-v1.html?review=1&room=VFXCORE',{waitUntil:'domcontentloaded'});
    await p.locator('#player-name').fill('渲染核验');await p.locator('#enter').click();await p.locator('body.playing').waitFor();
    await p.waitForFunction(()=>window.worldV1Review?.stats().nightBlend>.98&&window.parkVfx001?.stats().active);
    const cameras=[['entrance',null,[12,8,83],[-3,14,25],46],['street','entry',[-3,6.4,-64],[0,8.5,-119],46],
      ['lake','lake:lake-dock',[-32,8,-228],[35,24,-399],56]];
    for(const [site,dest,eye,look,fov] of cameras){
      if(dest){
        await p.evaluate(d=>worldV1Review.send({type:'travel',destination:d}),dest);
        await p.waitForFunction(z=>Math.abs(worldV1Review.stats().self?.position?.z-z)<10,dest==='entry'?-80:-235);
      }
      await p.evaluate(({eye,look,fov})=>{worldV1Review.setCamera(eye,look);const c=worldV1Review.stage.camera;c.fov=fov;c.updateProjectionMatrix();},{eye,look,fov});
      await pause(1200);
      for(const quality of ['low','medium','high']){
        await p.evaluate(q=>parkVfx001.set({quality:q}),quality);await pause(300);
        await p.evaluate(s=>{window.__fogTileResult=null;window.__fogTileRequest=s;},site);
        await p.waitForFunction(()=>window.__fogTileResult,undefined,{timeout:10000});
        const stats=await p.evaluate(()=>window.__fogTileResult);result.samples.push({...stats,quality});
        console.log(site,quality,stats.differentChannels,stats.emptyCompositeTileLeaks,stats.nonzeroFogPixels);
        assert.ok(stats.nonzeroFogPixels>50&&stats.differentChannels===0&&stats.emptyCompositeTileLeaks===0);
      }
    }
    assert.deepEqual(result.errors,[]);
  } finally {
    fs.writeFileSync(path.join(__dirname,'tiles-runtime.json'),JSON.stringify(result,null,2));
    await browser.close();
  }
}
main().catch(e=>{console.error(e);process.exitCode=1});
