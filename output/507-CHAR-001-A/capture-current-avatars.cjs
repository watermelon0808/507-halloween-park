const {chromium}=require('C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright');
const fs=require('node:fs');
const path=require('node:path');
const origin=process.argv[2]||'http://127.0.0.1:8944';

(async()=>{
 const api=await (await fetch(origin+'/api/world')).json();
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11']});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/char-a-diagnosis',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset="utf-8"><script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.js","three/addons/":"/vendor/three/examples/jsm/"}}</script>`}));
  await page.goto(origin+'/char-a-diagnosis');
  const state=await page.evaluate(async({actionProfile})=>{
   const T=await import('/vendor/three/build/three.module.js');
   const {loadPlayerArt}=await import('/src/world-v1/player-art.js');
   const render=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
   render.setSize(1440,1000);render.setScissorTest(true);
   render.toneMapping=T.ACESFilmicToneMapping;
   document.body.style.cssText='margin:0;background:#24272d;color:#e8e9eb;font:17px Microsoft Yahei, sans-serif';
   document.body.append(render.domElement);
   const player=await loadPlayerArt({renderer:render,dayVisitorActionProfile:actionProfile});
   if(!player.hasVisitor||!player.hasFemaleVisitor)throw Error('Missing canonical visitor prototype');
   const notes=[
    '男生 · 正面：鼻翼 / 眼睑阴影', '男生 · 45°：原材质接缝与发梢', '男生 · 侧面：附加发束', '男生 · 全身：默认服装与身形',
    '女生 · 正面：眼睛与发际', '女生 · 45°：面颊 / 领口接合', '女生 · 侧面：发壳末端与领口', '女生 · 全身：同款服装与同一动作体系'
   ];
   const view=[];
   for(let i=0;i<8;i++){
    const scene=new T.Scene();scene.background=new T.Color(0x38404a);
    scene.add(new T.HemisphereLight(0xffffff,0x9399a2,1.92));
    const key=new T.DirectionalLight(0xffffff,2.34);key.position.set(-2.4,3.5,-4.15);scene.add(key);
    const character=i<4?'visitor':'visitor-female';
    const actor=player.create({appearance:{character}});await actor.wardrobeReady;
    actor.update(0,{time:0});scene.add(actor.group);
    const full=i%4===3, angle=(i%4)*Math.PI/4;
    const distance=full?3.35:.71;
    const camera=new T.PerspectiveCamera(full?32:27,360/469,.02,15);
    camera.position.set(full?0:distance*Math.sin(angle),full?1.0:1.618,full?-distance:-distance*Math.cos(angle));
    camera.lookAt(0,full?.883:1.596,0);
    const caption=document.createElement('div');
    caption.style.cssText=`position:absolute;width:360px;top:${(i<4?0:500)+469}px;height:31px;line-height:31px;left:${i%4*360}px;text-align:center;background:#24272d`;
    caption.textContent=notes[i];document.body.append(caption);
    view.push({scene,camera});
   }
   for(let i=0;i<view.length;i++){
    render.setViewport(i%4*360,i<4?531:31,360,469);render.setScissor(i%4*360,i<4?531:31,360,469);
    render.render(view[i].scene,view[i].camera);
   }
   return {diagnostics:player.diagnostics,studio:'neutral white fill and key, fixed exposure',eyesAndTorsoPerspective:[27,32],resolution:[1440,1000]};
  },{actionProfile:api.world.dayVisitorActionProfile});
  await page.screenshot({path:path.join(__dirname,'现状-冻结男女同光同距.png')});
  await page.evaluate(()=>{
   for(const [number,left,top] of [[1,538,60],[2,583,324],[3,191,738],[4,508,928],[5,911,889]]){
    const marker=document.createElement('span');
    marker.style.cssText=`position:absolute;left:${left}px;top:${top}px;display:grid;place-items:center;width:20px;height:20px;border-radius:50%;color:#26211e;background:#f4d4a2;border:1px solid #31271a;font:bold 13px sans-serif;transform:translate(-50%,-50%)`;
    marker.textContent=String(number);document.body.append(marker);
   }
  });
  await page.screenshot({path:path.join(__dirname,'现状-问题标注.png')});
  fs.writeFileSync(path.join(__dirname,'现状-浏览器核查.json'),JSON.stringify({build:api.world.build,actionProfile:api.world.dayVisitorActionProfile??'default player.glb',errors,...state},null,2));
  if(errors.length)throw Error(errors.join('\n'));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
