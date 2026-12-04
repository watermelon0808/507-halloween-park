const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require(process.env.CHAR001_PLAYWRIGHT||'C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright');

const root=path.resolve(__dirname,'..');
const library=path.join(root,'02-角色','发型');
const catalog=JSON.parse(fs.readFileSync(path.join(library,'catalog.json'),'utf8'));
const proof=path.join(__dirname,'发型');
const thumbs=path.join(library,'预览');
const origin=process.env.CHAR001_EDITOR_ORIGIN||'http://127.0.0.1:8991/';
const game=process.env.CHAR001_GAME_ORIGIN||'http://127.0.0.1:8992/';
const report={editor:origin,game,styles:[],errors:[]};
fs.mkdirSync(proof,{recursive:true});
fs.mkdirSync(thumbs,{recursive:true});

function observe(page){
  page.on('pageerror',error=>report.errors.push(String(error)));
  page.on('response',response=>{
    if(response.status()>=400&&!/\/预览\/|\/favicon\.ico$/.test(decodeURI(response.url())))report.errors.push(`${response.status()} ${response.url()}`);
  });
  page.on('console',line=>{
    if(line.type()==='error'&&!line.text().startsWith('Failed to load resource')||/发型载入失败/.test(line.text()))report.errors.push(line.text());
  });
}

function selected(page,id){
  return page.waitForFunction(id=>{
    const mount=window.charEditor?.getModel()?.getObjectByName('char001-hairstyle');
    return mount?.visible&&mount.userData.style===id&&mount.children.length===1;
  },id,{timeout:18000});
}

async function browseStyles(page){
  const alpha=new Map();
  for(const type of ['male','female']){
    await page.locator(`[data-base=${type}]`).click();
    await page.waitForFunction(type=>window.charEditor.getInfo().asset?.base===type,type,{timeout:35000});
    await selected(page,catalog.defaults[type]);
    await page.locator('[data-tab=hair]').click();
    await page.locator('#motion').evaluate(select=>{
      const neutral=new Option('中性姿态','neutral');select.append(neutral);select.value='neutral';select.dispatchEvent(new Event('change'));
    });
    const styles=catalog.styles.filter(style=>style.base===type||style.bases?.includes(type));
    const cards=page.locator('button[data-hair-style]');
    assert.equal(await cards.count(),styles.length);
    for(const entry of styles){
      await page.locator(`[data-hair-style=${entry.id}]`).click();
      await selected(page,entry.id);
      await page.locator('[data-view=hair]').click();
      const measures=await page.evaluate(()=>{
        const root=window.charEditor.getModel(),mount=root.getObjectByName('char001-hairstyle');
        const meshes=[];mount.traverse(node=>{if(node.isMesh)meshes.push({name:node.name,tris:(node.geometry.index?.count??node.geometry.attributes.position.count)/3,morphs:Object.keys(node.morphTargetDictionary??{}),color:node.material.color?.getHexString()});});
        const legacy=[];root.traverse(node=>{
          if(!/^(hair|groom)(?:[_ .]|$)/i.test(node.name))return;
          for(let parent=node.parent;parent;parent=parent.parent)if(parent===mount)return;
          legacy.push(node.visible);
        });
        return {meshes,legacy};
      });
      assert.ok(measures.meshes.length>0);
      assert.ok(!measures.legacy.some(Boolean),'old hair visibility');
      alpha.set(entry.id,measures.meshes[0].color);
      const canvas=page.locator('#stage canvas');
      for(const [angle,yaw] of [['front',0],['side',Math.PI/2],['back',Math.PI],['quarter',Math.PI/4]]){
        await page.evaluate(yaw=>window.charEditor.setView(yaw,0),yaw);
        await canvas.screenshot({path:path.join(proof,`${entry.id}-${angle}.png`)});
      }
      if(entry.thumbnail?.startsWith('预览/'))fs.copyFileSync(path.join(proof,`${entry.id}-quarter.png`),path.join(library,entry.thumbnail));
      await page.locator('[data-view=head]').click();
      await page.evaluate(()=>window.charEditor.setView(.44,.06));
      await canvas.screenshot({path:path.join(proof,`${entry.id}-detail.png`)});
      const checkedWidth=await page.evaluate(()=>{
        const editor=window.charEditor,profile=editor.getProfile(),mount=editor.getModel().getObjectByName('char001-hairstyle');
        const measurements=[];
        for(const weight of [.85,-.85]){
          editor.setProfile({...profile,shape:{...profile.shape,headWidth:weight}});
          mount.traverse(node=>{
            const index=node.morphTargetDictionary?.[`shape_headWidth_${weight>0?'plus':'minus'}`];
            if(index!==undefined)measurements.push({targetWeight:Math.abs(weight),weight:node.morphTargetInfluences[index]});
          });
        }
        editor.setProfile(profile);
        return measurements;
      });
      assert.ok(checkedWidth.length>0&&checkedWidth.every(pair=>pair.weight===pair.targetWeight));
      report.styles.push({id:entry.id,base:type,checkedWidth,...measures});
    }
  }

  const long=catalog.defaults.female;
  await page.locator(`[data-hair-style=${long}]`).click();
  await selected(page,long);
  await page.locator('[data-view=hair]').click();
  await page.evaluate(()=>window.charEditor.setView(2.07,0));
  for(const action of ['run','ride']){
    await page.locator('#motion').selectOption(action);
    await page.waitForTimeout(450);
    await page.locator('#stage canvas').screenshot({path:path.join(proof,`${long}-${action}.png`)});
  }

  const tint=page.locator('#hair-tint'),id=await page.evaluate(()=>window.charEditor.getProfile().hairStyle);
  await tint.evaluate(input=>{input.value='#922d4b';input.dispatchEvent(new Event('change',{bubbles:true}));});
  const color=await page.evaluate(()=>{
    const root=window.charEditor.getModel().getObjectByName('char001-hairstyle');
    let hex;root.traverse(mesh=>{if(mesh.isMesh&&!hex)hex=mesh.material.color?.getHexString();});
    return {tint:window.charEditor.getProfile().hairTint,hex};
  });
  assert.equal(color.tint,'#922d4b');assert.notEqual(color.hex,alpha.get(id));
  await page.locator('#save').click();
  await page.reload({waitUntil:'domcontentloaded'});
  await selected(page,id);
  assert.equal(await page.evaluate(()=>window.charEditor.getProfile().hairTint),'#922d4b');
  report.saved={id,tint:color.tint};
}

async function enter(page,room,id,base){
  const url=new URL(origin);url.searchParams.set('room',room);url.searchParams.set('game',new URL(game).origin);
  url.searchParams.set('profile',JSON.stringify({base,hairStyle:id,hairTint:'#922d4b'}));
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await selected(page,id);
  await page.locator('#enter').click();
  await page.waitForURL(new RegExp(new URL(game).origin.replaceAll('.','\\.')+'\\/'));
  const review=new URL(page.url());review.searchParams.set('review','1');
  await page.goto(review.href,{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'进入乐园',exact:true}).click({timeout:110000});
  await renderedInGame(page,id);
}

function renderedInGame(page,id){
  return page.waitForFunction(id=>{
    const world=window.worldV1Review;
    const actors=world?.characterCandidates()?.filter(actor=>actor.profile?.hairStyle===id)??[];
    return actors.some(actor=>world.stage.scene.getObjectsByProperty('name','char001-hairstyle').some(mount=>{
      if(mount.userData.style!==id)return false;
      for(let node=mount;node;node=node.parent)if(node.userData.playerId===actor.id)return true;
      return false;
    }));
  },id,{timeout:55000});
}

(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding']});
  try{
    const page=await browser.newPage({viewport:{width:1240,height:800},deviceScaleFactor:1});observe(page);
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await browseStyles(page);
    if(!process.argv.includes('--editor-only')){
      const room=('HAIR'+Date.now().toString(36)).toUpperCase();
      const other=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});observe(other);
      const alternate=base=>catalog.styles.filter(entry=>entry.base===base).at(-1).id;
      const male=alternate('male'),female=alternate('female');
      await enter(page,room,male,'male');
      await enter(other,room,female,'female');
      await renderedInGame(page,female);await renderedInGame(other,male);
      report.multiplayer={room,male,female,eachPageRenderedOtherHair:true};
      await other.screenshot({path:path.join(proof,'game-hair.png')});
    }
    assert.deepEqual(report.errors,[]);
  }finally{
    await browser.close();
    fs.writeFileSync(path.join(proof,'hair-review.json'),JSON.stringify(report,null,2)+'\n');
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
