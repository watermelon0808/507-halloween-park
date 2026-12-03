const {chromium}=require(process.env.CHAR001_PLAYWRIGHT||'C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const os=require('node:os');
const origin=process.argv[2]||'http://127.0.0.1:8991';
const out=filename=>path.join(__dirname,filename);
const record={origin,screen:[1440,900],bases:{},errors:[]};
const save=()=>fs.writeFileSync(out('editor.json'),JSON.stringify(record,null,2));
const controls=JSON.parse(fs.readFileSync(out('../02-角色/controls.json'),'utf8')).controls;
const shot=(page,name)=>page.screenshot({path:out(name+'.png')});
const ready=(page,base)=>page.waitForFunction(base=>window.charEditor?.getInfo().asset?.base===base,base,{timeout:50000});

async function run(){
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11','--disable-renderer-backgrounding']});
  const context=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1});
  const videoDir=fs.mkdtempSync(path.join(os.tmpdir(),'char001-capture-'));
  let cdp,frames=0,last=-Infinity;
  try{
    const page=await context.newPage();
    page.on('pageerror',error=>record.errors.push(error.message));
    page.on('response',response=>{if(response.status()>=400&&!response.url().endsWith('/favicon.ico'))record.errors.push(`${response.status()} ${decodeURI(response.url())}`);});
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await ready(page,'male');
    cdp=await context.newCDPSession(page);
    cdp.on('Page.screencastFrame',event=>{
      void cdp.send('Page.screencastFrameAck',{sessionId:event.sessionId}).catch(()=>{});
      const time=event.metadata.timestamp??Date.now()/1000;
      if(time-last<.079)return;
      last=time;fs.writeFileSync(path.join(videoDir,String(++frames).padStart(6,'0')+'.jpg'),Buffer.from(event.data,'base64'));
    });
    await cdp.send('Page.startScreencast',{format:'jpeg',quality:78,maxWidth:1200,maxHeight:750,everyNthFrame:2});
    for(const base of ['male','female']){
      await page.locator(`[data-base="${base}"]`).click();await ready(page,base);
      const preset=await page.locator('#preset-list button').count();
      assert.equal(preset,8);
      await page.locator('#motion').evaluate(input=>{const mode=new Option('中立','neutral');input.add(mode);input.value='neutral';input.dispatchEvent(new Event('change'));});
      await page.locator('#reset-all').click();
      const proof=await page.evaluate(()=>({asset:window.charEditor.getInfo().asset,render:window.charEditor.getRender()}));
      assert.ok(controls.every(channel=>proof.asset.morphs.includes(channel.positive)&&proof.asset.morphs.includes(channel.negative)));
      record.bases[base]={preset,asset:proof.asset.base,morphKeys:proof.asset.morphs.length,draws:proof.render.drawCalls,triangles:proof.render.triangles};
      await page.locator('[data-view=full]').click();
      for(const [title,angle] of [['front',0],['quarter',.785],['side',1.571],['back',Math.PI]]){
        await page.evaluate(angle=>window.charEditor.setView(angle,0),angle);
        await page.waitForTimeout(110);await shot(page,base+'-full-'+title);
      }
      await page.locator('[data-view=head]').click();await page.waitForTimeout(100);await shot(page,base+'-face');
      await page.locator('#expression').selectOption('blink');await page.waitForTimeout(120);await shot(page,base+'-blink');
      await page.locator('#expression').selectOption('smile');await page.waitForTimeout(120);await shot(page,base+'-smile');
      await page.locator('#expression').selectOption('neutral');
      await page.locator('[data-view=hands]').click();await page.waitForTimeout(140);await shot(page,base+'-hands');
      await page.locator('[data-tab=style]').click();
      await page.locator('#accessory').selectOption(base==='male'?'foam-blade':'raven-mask');
      await page.locator('[data-view=head]').click();await page.waitForTimeout(350);await shot(page,base+'-fitting');
      await page.locator('#reset-all').click();
      const observed=[];
      for(const {id,positive,group} of controls){
        const face=/面部|头部|脸|眼|鼻|嘴|唇|眉|耳/.test(group);
        await page.locator(`[data-view=${face?'head':'full'}]`).click();
        await page.locator(`[data-tab=${face?'face':'body'}]`).click();
        const range=page.locator(`input[type=range][name=${id}]`);
        await range.scrollIntoViewIfNeeded();
        for(const weight of [.64,-.58,0]){
          await range.evaluate((element,weight)=>{element.value=weight;element.dispatchEvent(new Event('input',{bubbles:true}));},weight);
          await page.waitForTimeout(130);
        }
        observed.push(positive);
      }
      await page.locator('[data-tab=presets]').click();
      const distinct=new Set();
      for(let i=0;i<8;i++){
        await page.locator('#preset-list button').nth(i).click();
        const shape=await page.evaluate(()=>window.charEditor.getProfile().shape);
        assert.ok(Object.keys(shape).length>=3);distinct.add(JSON.stringify(shape));
      }
      assert.equal(distinct.size,8);
      record.bases[base].actualControls=observed.length;
      await page.locator('[data-view=full]').click();
      for(const action of ['walk','run','jump','crouch','wave','broom','ride','cast','hit']){
        await page.locator('#motion').selectOption(action);
        await page.waitForTimeout(500);
        if(action==='run'||action==='crouch'||action==='ride')await shot(page,base+'-'+action);
      }
      await page.locator('#motion').selectOption('idle');
      await page.locator('#save').click();
      save();
    }
    const photo=path.resolve(__dirname,'../../../output/507-006-photo/fixtures/nasa-public-domain-portrait.jpg');
    if(fs.existsSync(photo)){
      await page.locator('[data-tab=photo]').click();
      await page.locator('[data-photo-file]').setInputFiles(photo);
      await page.waitForFunction(()=>document.querySelector('[data-photo-status]').textContent.startsWith('五官已生成'),null,{timeout:30000});
      record.photo={source:'NASA public-domain project QA fixture',status:await page.locator('[data-photo-status]').textContent(),shape:await page.evaluate(()=>window.charEditor.getProfile().shape),requests:await page.evaluate(()=>performance.getEntriesByType('resource').filter(row=>row.name.includes('/visitor-photo/')).map(row=>({local:new URL(row.name).origin===location.origin,name:new URL(row.name).pathname})))};
      await shot(page,'photo-suggestion');
    }
  }finally{
    await cdp?.send('Page.stopScreencast').catch(()=>{});
    await browser.close();
    if(frames){
      execFileSync('ffmpeg',['-nostdin','-y','-loglevel','error','-framerate','12','-i',path.join(videoDir,'%06d.jpg'),'-vf','scale=trunc(iw/2)*2:trunc(ih/2)*2','-c:v','libx264','-preset','fast','-crf','22','-pix_fmt','yuv420p','-movflags','+faststart',out('editor-demo.mp4')]);
      record.videoFrames=frames;
      fs.rmSync(videoDir,{recursive:true,force:true});
    }
  }
}

run().catch(error=>{record.failure=error.message;console.error(error);process.exitCode=1;}).finally(save);
