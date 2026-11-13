import * as THREE from 'three';
import { createWorldEffects, ELEMENT_TIMINGS } from '../../src/world-v1/effects.js';
const $=id=>document.getElementById(id),scene=new THREE.Scene();scene.background=new THREE.Color('#080f1d');
$('reduced').checked=matchMedia('(prefers-reduced-motion: reduce)').matches;
const camera=new THREE.PerspectiveCamera(52,innerWidth/innerHeight,.1,1500);
const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setSize(innerWidth,innerHeight);renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1;document.body.append(renderer.domElement);
scene.add(new THREE.HemisphereLight(0x9cbbe0,0x17202c,1.6));const sun=new THREE.DirectionalLight(0xc9dbed,2.5);sun.position.set(30,60,40);scene.add(sun);
// Explicit diagnostic grid: no game scenery is represented by this helper.
const grid=new THREE.GridHelper(500,50,0x364355,0x17283a);scene.add(grid);
const errors=[];window.addEventListener('error',e=>errors.push(e.message));
let epoch=1000;
let effects,mode='fireworks',time=0,playing=true,last=0,serial=0,lastCast=null,aimX=0,aimY=0,frames=0,sum=0;
const origin=new THREE.Vector3(0,1.7,0),direction=new THREE.Vector3(0,0,-1),keys=new Set();
const clock=new THREE.Timer();clock.connect(document);
function view(name){mode=name;grid.visible=name!=='fireworks';if(name==='fireworks'){camera.position.set(20,75,210);camera.lookAt(0,95,-160);}else if(name==='rack'){camera.position.set(3,2.3,5);camera.lookAt(0,.6,0);}else{camera.position.set(8,5.5,13);camera.lookAt(0,2,-10);}}
async function build(){
  if(window.vfxPreview)window.vfxPreview.ready=false;$('status').textContent='载入Blender模板…';
  effects?.dispose();effects=createWorldEffects(scene,{quality:$('quality').value,reducedMotion:$('reduced').checked});
  await effects.loadArt();effects.placeLauncher(new THREE.Vector3());await effects.prewarm(renderer,camera);
  $('status').textContent='Blender模板已加载 · 无动态灯 · 单浏览器检查';restart();if(window.vfxPreview)window.vfxPreview.ready=true;
}
function restart(){effects.reset();effects.fireworks({id:'preview-show',seed:'TWILIGHT-1.0-2026',position:{x:0,y:0,z:-160},startAt:epoch,span:230,duration:38});time=0;lastCast=null;$('timeline').value='0';}
function cast(element){
  view('skills');const t=ELEMENT_TIMINGS[element],startAt=epoch+time,id='preview-cast-'+(++serial);
  const e={id,actorId:'preview-actor',element,position:origin,direction,startAt,effectAt:startAt+t.windup,recoverAt:startAt+t.windup+t.active,endAt:startAt+t.windup+t.active+t.recovery,getOrigin:()=>origin,getDirection:()=>direction};
  effects.cast(e);lastCast=e;return e;
}
function draw(){effects.update(epoch+time,{camera,viewportHeight:renderer.domElement.height});renderer.render(scene,camera);}
renderer.setAnimationLoop(()=>{
  clock.update();const dt=Math.min(.05,clock.getDelta());if(playing)time=(time+dt)%38;
  if(mode==='skills'){const speed=dt*3;origin.x+=(Number(keys.has('d'))-Number(keys.has('a')))*speed;origin.z+=(Number(keys.has('s'))-Number(keys.has('w')))*speed;direction.set(aimX*.65,aimY*.35,-1).normalize();}
  const start=performance.now();if(effects)draw();sum+=performance.now()-start;frames++;
  if(frames%30===0){$('timeline').value=String(time);$('time-label').value=time.toFixed(2);$('stats').textContent=JSON.stringify({...effects?.getStats(),calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,points:renderer.info.render.points,geometries:renderer.info.memory.geometries,cpuRenderMs:+(sum/frames).toFixed(2),errors},null,2);}
});
$('fireworks').onclick=()=>view('fireworks');$('skills').onclick=()=>view('skills');$('rack').onclick=()=>view('rack');
$('play').onclick=()=>{playing=!playing;$('play').textContent=playing?'暂停':'播放';};$('restart').onclick=restart;
$('record').onclick=()=>{
  view('fireworks');restart();playing=true;$('play').textContent='暂停';const stream=renderer.domElement.captureStream(30),chunks=[];
  const type=MediaRecorder.isTypeSupported('video/webm;codecs=vp9')?'video/webm;codecs=vp9':'video/webm';
  const recorder=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:7000000});$('record').disabled=true;
  recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};recorder.onstop=()=>{stream.getTracks().forEach(t=>t.stop());const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(chunks,{type:'video/webm'}));a.download='world-v1-firework-cycle.webm';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);$('record').disabled=false;};
  recorder.start();setTimeout(()=>recorder.stop(),12000);
};
$('quality').onchange=build;$('reduced').onchange=build;
$('timeline').oninput=()=>{time=+$('timeline').value;playing=false;$('play').textContent='播放';$('time-label').value=time.toFixed(2);draw();};
$('elements').onclick=e=>{const element=e.target.dataset.element;if(element)cast(element);};
$('hit').onclick=()=>{if(lastCast)effects.impact({id:'confirmed-'+serial,actionId:lastCast.id,element:lastCast.element,startAt:epoch+time,position:origin.clone().addScaledVector(direction,12)});};
addEventListener('pointermove',e=>{aimX=e.clientX/innerWidth*2-1;aimY=1-e.clientY/innerHeight*2;});
addEventListener('keydown',e=>{if(['INPUT','SELECT'].includes(e.target.tagName))return;keys.add(e.key.toLowerCase());const element=['fire','water','lightning','ice','shadow'][Number(e.key)-1];if(element)cast(element);});
addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));addEventListener('blur',()=>keys.clear());
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
view('fireworks');
  window.vfxPreview={setEpoch(value){if(!Number.isFinite(value))throw new Error("finite epoch required");epoch=value;restart();return epoch;},sample(t){time=t;playing=false;$('timeline').value=String(t);$('time-label').value=t.toFixed(2);draw();return this.stats();},cast,view,
  stress(count=20){effects.reset();view('skills');const startAt=epoch+time;for(let i=0;i<count;i++){const element=Object.keys(ELEMENT_TIMINGS)[i%5],t=ELEMENT_TIMINGS[element];effects.cast({id:'stress-'+serial+'-'+i,actorId:i,element,startAt,effectAt:startAt+t.windup,recoverAt:startAt+t.windup+t.active,endAt:startAt+t.windup+t.active+t.recovery,position:{x:(i%5-2)*2,y:1.5,z:-Math.floor(i/5)*3},direction:{x:0,y:0,z:-1}});}serial++;return startAt-epoch;},
  stats(){return{...effects?.getStats(),calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,points:renderer.info.render.points,geometries:renderer.info.memory.geometries,errors,time,origin:origin.toArray(),direction:direction.toArray()};},get root(){return effects?.root;},get lastCast(){return lastCast;}};
try{await build();window.vfxPreview.ready=true;}catch(e){errors.push(e.stack);$('status').textContent=e.message;console.error(e);}
