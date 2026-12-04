const path=require('node:path'),fs=require('node:fs');
const {chromium}=require('C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright');
const root=path.resolve(__dirname,'../overlay/src');
(async()=>{const browser=await chromium.launch({channel:'msedge',headless:true,args:['--use-angle=d3d11','--enable-gpu']});
try{const p=await browser.newPage({viewport:{width:640,height:360}});
const errors=[];p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});p.on('pageerror',e=>errors.push(e.message));
await p.route('**/__vfx_shader_probe__',r=>r.fulfill({contentType:'text/html',body:'<html><canvas></canvas><script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.js","three/addons/":"/vendor/three/examples/jsm/"}}</script></html>'}));
for(const name of ['park-rendering.js','world-v1/vfx-001-fog.js','world-v1/vfx-001-fog-tiles.js'])await p.route('**/src/'+name,r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(root,name),'utf8')}));
await p.goto('http://127.0.0.1:9020/__vfx_shader_probe__');
const results=await p.evaluate(async()=>{
const THREE=await import('three'),{createParkRendering}=await import('/src/park-rendering.js'),w=640,h=360;
const canvas=document.querySelector('canvas'),renderer=new THREE.WebGLRenderer({canvas,antialias:false,preserveDrawingBuffer:true});renderer.setSize(w,h);renderer.toneMapping=THREE.ACESFilmicToneMapping;
const scene=new THREE.Scene();scene.background=new THREE.Color('#141729');
const camera=new THREE.PerspectiveCamera(55,w/h,.08,800);
const blocker=new THREE.Mesh(new THREE.BoxGeometry(1.4,8,.2),new THREE.MeshBasicMaterial({color:'#45464d'}));blocker.position.set(0,0,-2.5);scene.add(blocker);
const post=createParkRendering({renderer,scene,camera,profile:{cinematicLook:true,localParkFog:true,antialiasSamples:2,maxPixelRatio:1}}),fog=post.fogPass;
fog.setLayout({volumes:[{id:'back',center:[0,0,-10],radius:[7,2.5,4],color:'#c29fdd',density:.6,wind:[1,0],speed:.2}],lights:[]});
let t=1;
function render(quality,enabled){
 post.setQuality(quality==='low');post.setAntialiasSamples(quality==='low'?0:2);fog.set({enabled});
 fog.update({time:t,nightBlend:1,quality,enabled:true,reducedMotion:true});post.render(.016);renderer.getContext().finish();
 const out=document.createElement('canvas');out.width=w;out.height=h;const ct=out.getContext('2d');ct.drawImage(canvas,0,0);return ct.getImageData(0,0,w,h).data;
}
const diff=(a,b,x0,y0,x1,y1)=>{let d=0,n=0;for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)for(let c=0;c<3;c++){n++;d+=Math.abs(a[4*(y*w+x)+c]-b[4*(y*w+x)+c]);}return d/n;};
const rows=[];
for(const q of ['high','medium','low']){const a=render(q,false),b=render(q,true);
 rows.push({quality:q,frontDelta:diff(a,b,300,150,340,205),fogDelta:diff(a,b,416,150,445,195),stats:fog.stats(),glError:renderer.getContext().getError()});}
post.dispose();renderer.dispose();return rows;
});console.log(JSON.stringify({results,errors},null,2));if(errors.length||results.some(r=>r.glError||r.fogDelta<3||r.frontDelta>1.1))process.exitCode=1;
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
