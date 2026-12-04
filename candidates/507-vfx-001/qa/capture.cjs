const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {chromium}=require('C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright');
const origin='http://127.0.0.1:9031', out=path.join(os.homedir(),'Desktop','507_VFX_001_REVIEW');
const kind=process.argv[2]||'stills', dir=['scout','detail','aerial'].includes(kind)?path.join(__dirname,'scout',kind):path.join(out,kind==='play'?'实机录屏':kind==='stills'?'实机画面':'兼容验证');
const log={kind,origin,room:'VFXQA'+Date.now().toString(36).toUpperCase(),browser:'Microsoft Edge',viewport:[1920,1080],records:[],errors:[]};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const save=()=>fs.writeFileSync(path.join(dir,kind+'-实测记录.json'),JSON.stringify(log,null,2));
const telemetry=async page=>page.evaluate(()=>{
  const r=worldV1Review,s=r.stats(),c=r.stage.camera;
  return {night:s.nightBlend,region:document.querySelector('#region').textContent,hud:document.querySelector('#connection').textContent,player:s.self?.position,playerMode:s.self?.mode,view:s.controls.firstPerson?'first':'third',camera:c.position.toArray(),rotation:c.quaternion.toArray(),fov:c.fov,lake:s.lake,effects:s.effects,refraction:s.refraction,reflection:s.renderWork.reflection,parade:document.querySelector('#parade-status').textContent,parkCast:s.parkCast,volume:parkVfx001.stats()};
});
async function mark(page,name,more={}){log.records.push({name,at:new Date().toISOString(),...(await telemetry(page)),...more});save();console.log(name);}
async function host(p,mode){await p.evaluate(m=>document.querySelector('[data-host="'+m+'"]').click(),mode);}
async function light(p,mode){await host(p,mode);await p.waitForFunction(m=>m==='night'?worldV1Review.stats().nightBlend>.97:worldV1Review.stats().nightBlend<.03,mode,{timeout:60000});}
async function travel(p,id,z){await p.evaluate(destination=>worldV1Review.send({type:'travel',destination}),id);await p.waitForFunction(z=>Math.abs(worldV1Review.stats().self.position.z-z)<10,z,{timeout:18000});await sleep(900);}
async function cam(p,pos,target,fov){await p.evaluate(({pos,target,fov})=>{const r=worldV1Review;r.setCamera(pos,target);r.stage.camera.fov=fov;r.stage.camera.updateProjectionMatrix();},{pos,target,fov});await sleep(450);}
async function key(p,code,time){await p.keyboard.down(code);await sleep(time);await p.keyboard.up(code);}
async function hud(p,hidden){await p.evaluate(h=>{let tag=document.querySelector('#qa-hide-hud');if(!tag){tag=document.createElement('style');tag.id='qa-hide-hud';document.head.append(tag);}tag.textContent=h?'body > :not(#game){display:none !important} #game{cursor:none!important}':'';},hidden);}
async function still(p,name){await p.screenshot({path:path.join(dir,name+'.jpg'),type:'jpeg',quality:97});await mark(p,name);}
async function clip(p,name,action){
 const cdp=await p.context().newCDPSession(p),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'vfx507-')),frames=[];
 cdp.on('Page.screencastFrame',m=>{cdp.send('Page.screencastFrameAck',{sessionId:m.sessionId}).catch(()=>{});const t=m.metadata.timestamp;if(t-(frames.at(-1)?.t||0)<1/25)return;
   const file='f'+String(frames.length).padStart(6,'0')+'.jpg';fs.writeFileSync(path.join(tmp,file),Buffer.from(m.data,'base64'));frames.push({file,t});});
 await mark(p,name+' · 开始');
 try{await cdp.send('Page.startScreencast',{format:'jpeg',quality:84,maxWidth:1920,maxHeight:1080,everyNthFrame:1});await action();await sleep(350);await cdp.send('Page.stopScreencast');assert.ok(frames.length>=10,'录像缺帧');}
 finally{await cdp.detach();}
 const timeline=['ffconcat version 1.0'];
 frames.forEach(({file,t},i)=>timeline.push('file '+file,'duration '+Math.max(.01,(frames[i+1]?.t||t+.1)-t).toFixed(4)));timeline.push('file '+frames.at(-1).file);
 fs.writeFileSync(path.join(tmp,'frames.ffconcat'),timeline.join('\n'));
 const encode=spawnSync('ffmpeg',['-loglevel','error','-y','-f','concat','-safe','0','-i','frames.ffconcat','-vf','fps=25','-an','-c:v','libx264','-preset','veryfast','-crf','21','-pix_fmt','yuv420p','-movflags','+faststart',path.join(dir,name+'.mp4')],{cwd:tmp,encoding:'utf8'});assert.equal(encode.status,0,encode.stderr);
 await mark(p,name+' · 完成',{capturedFrames:frames.length,seconds:frames.at(-1).t-frames[0].t});
 for(const {file} of frames)fs.unlinkSync(path.join(tmp,file));fs.unlinkSync(path.join(tmp,'frames.ffconcat'));fs.rmdirSync(tmp);
}
async function setVolume(p,value){await p.evaluate(v=>parkVfx001.set({enabled:v}),value);await sleep(300);}
const shotList=[
 ['01-月蚀门楼',[12,8,83],[-3,14,25],46],
 ['02-暮光大街',[-3,6.4,-64],[0,8.5,-119],46],
 ['03-镜湖与栈道',[78,6.8,-251],[29,21,-432],58]
];
async function stills(p){
 await light(p,'night');await hud(p,true);
 for(const [name,pos,target,fov]of shotList){
   if(name.startsWith('02'))await travel(p,'entry',-80);
   if(name.startsWith('03'))await travel(p,'lake:lake-dock',-235);
   await cam(p,pos,target,fov);await sleep(1000);
   for(const flag of [false,true]){await setVolume(p,flag);await still(p,name+(flag?' · 开':' · 关'));}
 }
 await travel(p,'arrival',68);
 await cam(p,[-.9,6.7,53.9],[-.35,5.8,49.4],45);
 await p.evaluate(()=>parkVfx001.set({scattering:0}));await sleep(260);await still(p,'04-局部散射关');
 await p.evaluate(()=>parkVfx001.set({scattering:1}));await sleep(260);await still(p,'04-花坛南瓜灯与散射');
 await cam(p,[4,8,47],[7,11,25],45);await still(p,'05-门楼石墙与建筑灯');
 await cam(p,[70,75,38],[-15,7,-140],55);await still(p,'06-入口到湖岸的高空雾层');
}
async function play(p){
 await light(p,'night');await setVolume(p,true);await p.locator('#game').focus();
 const walkTo=async(axis,to,k,sign)=>{
   await p.keyboard.down(k);
   try{await p.waitForFunction(([axis,to,sign])=>(worldV1Review.motionSample().position[axis]-to)*sign>=0,[axis,to,sign],{timeout:9500});}
   catch(err){await mark(p,'路径受阻',{axis,to,k});await p.screenshot({path:path.join(os.tmpdir(),'vfx-walk-block.jpg')});throw err;}
   finally{await p.keyboard.up(k);}
   await mark(p,'实走转折',{axis,to,k});
 };
 await p.keyboard.press('v');await p.waitForFunction(()=>worldV1Review.stats().controls.firstPerson);
 await clip(p,'07-第一人称步行',async()=>{await walkTo('x',7.7,'KeyD',1);await walkTo('z',50,'KeyW',-1);await sleep(900);});
 await p.keyboard.press('v');await p.waitForFunction(()=>!worldV1Review.stats().controls.firstPerson);
 await host(p,'parade');await sleep(8500);
 await clip(p,'08-第三人称游园与接待',async()=>{await walkTo('z',42,'KeyW',-1);await mark(p,'经过月蚀迎宾员',{serviceNPC:{id:'park-arrival-host',x:7,z:40}});await sleep(1000);await walkTo('x',1.8,'KeyA',-1);await walkTo('z',17,'KeyW',-1);await sleep(700);});
 await p.keyboard.press('f');await p.waitForFunction(()=>worldV1Review.stats().self.mode==='fly',undefined,{timeout:12000});
 await clip(p,'09-扫帚飞行与雾层',async()=>{await p.keyboard.down('KeyW');await key(p,'Space',4400);await sleep(2300);await key(p,'KeyT',2700);await p.keyboard.up('KeyW');});
 await light(p,'day');await cam(p,[-12,8,71],[0,12,18],54);await hud(p,true);
 await clip(p,'10-昼夜完整过渡',async()=>{
   await sleep(1300);await host(p,'night');await p.waitForFunction(()=>worldV1Review.stats().nightBlend>.36);await mark(p,'黄昏过渡采样');await p.waitForFunction(()=>worldV1Review.stats().nightBlend>.98);await sleep(1600);
   await host(p,'day');await p.waitForFunction(()=>worldV1Review.stats().nightBlend<.65);await mark(p,'日出过渡采样');await p.waitForFunction(()=>worldV1Review.stats().nightBlend<.02);await sleep(1300);});
}
async function compat(p){
 await light(p,'night');await setVolume(p,true);await hud(p,true);
 await travel(p,'lake:lake-dock',-235);await cam(p,[5,8.5,-232],[22,36,-405],58);
 await host(p,'fireworks');await sleep(4300);await still(p,'11a-水幕烟花与湖面');
 await travel(p,'park:boss-court',-184.4);
 await p.evaluate(()=>worldV1Review.clearCamera());await p.locator('#game').focus();await p.keyboard.press('z');await sleep(370);await still(p,'11b-魔法与体积雾');
 await host(p,'parade');await sleep(12000);await travel(p,'arrival',68);await cam(p,[9.3,6.25,45],[6.8,5.35,37.5],53);await still(p,'11c-主街巡游');
 await travel(p,'wardrobe',46);
 await cam(p,[18,6.45,39],[24.2,5.8,43.7],50);await still(p,'11d-换装室外窗与玻璃');
 const pane=await p.evaluate(()=>{
   const r=worldV1Review,choices=[],player=r.stats().self.position;
   r.stage.scene.traverseVisible(o=>{
     if(!o.isMesh||o.isInstancedMesh)return;
     const material=[o.material].flat().find(m=>/glass|glazing|pane|窗玻璃/i.test(m.name)&&((m.transparent&&m.opacity<1)||m.transmission>0));
     if(!material)return;
     if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
     const box=o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld), c=box.getCenter(r.stage.camera.position.clone()),s=box.getSize(r.stage.camera.position.clone());
     if(s.y<.4||s.y>10||Math.min(s.x,s.z)>1||Math.max(s.x,s.z)<.35||s.x+s.z>15)return;
     choices.push({name:o.name,material:material.name,center:c.toArray(),size:s.toArray(),opacity:material.opacity,transmission:material.transmission??0,distance:Math.hypot(c.x-player.x,c.y-player.y,c.z-player.z)});
   });return choices.sort((a,b)=>a.distance-b.distance)[0]||null;
 });
 if(pane){const [x,y,z]=pane.center,[w,,d]=pane.size;await cam(p,w<d?[x-3.5,y+.5,z+1.1]:[x-1.1,y+.5,z+3.5],pane.center,50);await still(p,'11g-透明窗材近景');await mark(p,'透明窗材记录',{pane});}
 await cam(p,[26.5,5.75,44.2],[22,5.6,47.7],68);
 for(const enabled of [false,true]){await setVolume(p,enabled);await still(p,'11f-换装室内墙与门洞'+(enabled?'开':'关'));}
 const xyz=await p.evaluate(()=>worldV1Review.stats().presentation.position);await cam(p,[xyz.x+.55,xyz.y+1.8,xyz.z+1.7],[xyz.x,xyz.y+1.56,xyz.z],32);await still(p,'11e-人物发际与雾');
}
async function scout(p){
 await light(p,'night');await hud(p,true);await travel(p,'lake:lake-dock',-235);
 const rows=[
   ['dock',[59,6.1,-242],[63,26,-430],50],['edge',[42,6.2,-246],[59,23,-422],52],
   ['west',[-90,8.4,-308],[73,23,-425],54],['look',[78,6.8,-251],[29,21,-432],58],
   ['prom',[100,9.7,-277],[41,19,-415],56],['turn',[62,7,-234],[39,13,-430],62],
 ];
 for(const [id,pos,t,f]of rows){await cam(p,pos,t,f);await still(p,id);}
}
async function stations(p){
 const definitions=(await (await p.request.get(origin+'/api/world')).json()).rideDefs;
 const shots=[
  ['carousel','幻夜木马',[12,4,19],[0,5,-12],53],
  ['pirate','幽灵海盗船',[13,4,14],[2,10,-16],60],
  ['coaster','暗林过山车',[-8,4,19],[8,8,-12],65],
  ['drop','月坠跳楼机',[-30,3,-17],[0,19,-14],65],
  ['ferris','月蚀摩天轮',[28,5,63],[4,33,-24],66]
 ];
 await light(p,'night');await hud(p,true);await setVolume(p,true);
 for(const [id,title,offset,look,fov] of shots){
  const def=definitions[id],e=def.boarding.entrance,v=[e.x,e.y,e.z];
  assert.equal(def.seats.length,10);
  await travel(p,'ride:'+id,e.z);
  await p.waitForFunction(r=>worldV1Review.stats().loaded.includes('ride-'+r),id,{timeout:45000});
  await cam(p,v.map((x,i)=>x+offset[i]),v.map((x,i)=>x+look[i]),fov);await sleep(450);
  const name='11i-'+title+'候乘区';await still(p,name);
  await mark(p,'候乘位置 '+id,{boarding:e,exit:def.boarding.exit,seats:def.seats.length});
 }
 await travel(p,'arrival',68);await cam(p,[5,7.5,24],[-1.5,7,-2],57);
 await host(p,'parade');await p.waitForFunction(()=>worldV1Review.stats().spirits.paradeVisible>=20,undefined,{timeout:75000});
 const findGhosts=()=>{const r=worldV1Review,scene=r.stage.scene,group=scene.getObjectByName('night-spirits-and-procession'),c=r.stage.camera,all=[];
  const known=new Set();group.traverseVisible(o=>{if(!o.isInstancedMesh||!o.name.startsWith('SPIRITS_')||!o.count)return;
   const key=o.name.split('_')[1];if(known.has(key))return;known.add(key);
   const m=c.matrixWorld.clone(),pos=c.position.clone();for(let i=0;i<o.count;i++){
    o.getMatrixAt(i,m);pos.setFromMatrixPosition(m).applyMatrix4(o.matrixWorld);if(Math.abs(pos.x)<5&&pos.z<43&&pos.z>-165){const ndc=pos.clone().project(c);
    all.push({position:pos.toArray(),inFrame:Math.abs(ndc.x)<.93&&Math.abs(ndc.y)<.94&&Math.abs(ndc.z)<1});}
   }
  });return all;};
 const centers=await p.evaluate(findGhosts);
 assert.ok(centers.length>=7,'巡游行列未在路线上找到足够实例');
 centers.sort((a,b)=>a.position[2]-b.position[2]);
 const [x,y,z]=centers[Math.floor(centers.length*.40)].position;
 await cam(p,[x+4.5,y+.2,z+11],[x,y+.3,z-5],61);
 const framed=await p.evaluate(findGhosts);assert.ok(framed.filter(a=>a.inFrame).length>=3,'镜头未包含多位演员');
 await still(p,'11h-主街幽灵队列穿雾');const stats=await p.evaluate(()=>worldV1Review.stats().spirits);
 await mark(p,'巡游实景队列',{spirits:stats,inFrameCenters:framed.filter(a=>a.inFrame),onAxisTemplates:framed.length});
}
async function detail(p){
 await light(p,'night');await hud(p,true);
 await travel(p,'ride:drop',-79.64);
 await p.waitForFunction(()=>worldV1Review.stats().loaded.includes('ride-drop'));
 for(const [tag,pos,look,fov] of [
  ['西侧',[-142,8,-104],[-108,24,-95],68],
  ['北侧',[-122,8,-140],[-108,24,-94],61],
  ['东侧',[-80,7,-96],[-108,19.5,-95],67],
  ['南侧',[-117,6.2,-61],[-108,19,-95],63]
 ]){await cam(p,pos,look,fov);await still(p,'补采-跳楼机'+tag);}
 await travel(p,'ride:carousel',-4.2);
 for(const [tag,pos,look,fov] of [
  ['上层窗',[9.4,9.65,3.7],[10,9.45,.8],45],
  ['下层窗',[8.1,6.15,2.75],[10,6.15,.8],49],
  ['从屋内看',[9.2,9.3,-.25],[9.95,9.35,.85],49]
 ]){await cam(p,pos,look,fov);await still(p,'补采-玻璃'+tag);}
}
async function main(){
 fs.mkdirSync(dir,{recursive:true});const b=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11','--disable-renderer-backgrounding','--disable-features=CalculateNativeWinOcclusion']});
 try{const p=await b.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});p.setDefaultTimeout(90000);
   p.on('pageerror',e=>log.errors.push(String(e)));
   p.on('console',e=>{if(e.type()==='error' && /shader|webgl|context lost/i.test(e.text()))log.errors.push(e.text().slice(0,2000));});
   await p.addInitScript(()=>localStorage.setItem('world-v1-quality','medium'));
   log.revision=await (await p.request.get(origin+'/public/vfx-001/revision.json')).json();
   assert.equal(log.revision.id,'507-VFX-001');
   const world=await (await p.request.get(origin+'/api/world')).json();log.serverVersion=world.version||world.world?.version||world.build||world.park?.build;
   await p.goto(origin+'/public/world-v1.html?room='+log.room+'&review=1',{waitUntil:'domcontentloaded'});
   await p.locator('#player-name').fill('园区雾效实测');await p.locator('#enter').click();await p.locator('body.playing').waitFor();
   await p.waitForFunction(()=>window.parkVfx001?.stats && window.worldV1Review?.stats().self?.position);
   await mark(p,'候选已进房');await ({stills,play,compat,scout,stations,detail,aerial}[kind])(p);assert.deepEqual(log.errors,[]);log.completed=true;
 } finally {save();await b.close();}
}
async function aerial(p){
 await light(p,'night');await hud(p,true);
 await travel(p,'entry',-80);
 for(const [tag,eye,aim,fov] of [
  ['主街原机位',[70,75,38],[-15,7,-140],55],
  ['南侧全园',[46,153,133],[0,0,-100],65],
  ['南侧后退',[66,147,174],[0,3,-122],61],
  ['西南全园',[-134,136,135],[7,5,-120],65]
 ]){
  await cam(p,eye,aim,fov);
  const landmarks=await p.evaluate(()=>{const c=worldV1Review.stage.camera,q={};for(const [id,xyz] of Object.entries({bed:[0,5,49],gate:[0,24,25],street:[0,5,-80],lake:[0,4,-330],wheel:[90,45,-456]})){const v=c.position.clone().fromArray(xyz).project(c);q[id]=[v.x,v.y,v.z].map(v=>Number(v.toFixed(4)));}return q;});
  for(const enabled of [false,true]){await setVolume(p,enabled);await still(p,tag+(enabled?'开':'关'));}
  const selection=await p.evaluate(async()=>{
   const url=performance.getEntriesByType('resource').find(r=>r.name.includes('vfx-001-fog.js'))?.name;
   const {ParkFogPass}=await import(url);const original=ParkFogPass.prototype.stats;
   let observations;
   try{ParkFogPass.prototype.stats=function(){observations={distance:this.viewDistance(),selected:this.volumeList.map(({r,fade})=>({id:r.id,center:r.center,fade}))};return original.call(this);};parkVfx001.stats();}finally{ParkFogPass.prototype.stats=original;}
   return observations;
  });assert.ok(selection?.selected.length);
  await mark(p,'地标投影-'+tag,{eye,aim,fov,landmarks,selection});
 }
}
main().catch(e=>{log.error=String(e);save();console.error(e);process.exitCode=1;});
