import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneRig } from 'three/addons/utils/SkeletonUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createGrounds } from './grounds.js';
import { createAttractions } from './attractions.js';
import { createArchitecture } from './architecture.js';
import { createShopfronts } from './storefronts.js';
import { createEntranceDetails } from './entrance-details.js';
import { createLakeFestival } from './lake-festival.js';
import { createAtmosphere } from './atmosphere.js';

const shots = {
  entrance: [[0,6.264,64],[0,9.514,29],26],
  parterre: [[0,6.064,57],[0,6.414,49],40],
  street: [[0,6.064,-86],[0,6.734,-197],32],
  plaza: [[0,7.064,-165],[0,6.55,-209],30],
  tables: [[0,5.664,-185],[0,8.64,-198],24],
  lake: [[-107.9731,6.2037,-271.3736],[-22,.6,-323],28],
  aerial: [[-71,750,-185],[-71,0,-185],0],
  rides: [[-16,6.564,-195],[-86,18.064,-74],28],
  wardrobe: [[8.2,5.864,55.3],[22.1,7.014,45.95],35],
  fitting: [[22.34,5.664,46],[31.8,5.604,46],24],
  highland: [[0,7.064,21],[0,11.477,-144],30],
  hoop: [[0,6.464,-96],[0,13.064,-56],35],
  coaster: [[-227,6.564,-40],[-148,35.064,-148],32],
  fireworks: [[-39,7.064,-235],[-2,40,-370],24],
};
const params=new URLSearchParams(location.search);
const canvas=document.querySelector('#park'),status=document.querySelector('#loading');
const select=document.querySelector('#view');
document.body.classList.toggle('capture',params.get('capture')==='1');
window.addEventListener('error',event=>{
  status.hidden=false;status.textContent='地图加载出错 · '+event.message;
});
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate=false;
renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;
const scene=new THREE.Scene();
scene.name='暮光乐园 · v5 主园区';
const day=new THREE.Group(),night=new THREE.Group();
day.name='白昼布景';night.name='万圣夜布景';scene.add(day,night);
const streetCamera=new THREE.PerspectiveCamera(48,1,.15,3600);
const planCamera=new THREE.OrthographicCamera(-580,580,326.25,-326.25,.1,3600);
let camera=streetCamera, shot='entrance', isNight=true, focal=26;
let time=0, previous=performance.now(),completed=false;
const actions=[], assets=new Map(), loader=new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
renderer.info.autoReset=false;
function load(url) {
  if(!assets.has(url))assets.set(url,loader.loadAsync(url));
  return assets.get(url).then(gltf=>{
    let hasSkin=false;gltf.scene.traverse(n=>{if(n.isSkinnedMesh)hasSkin=true;});
    const root=hasSkin?cloneRig(gltf.scene):gltf.scene.clone(true);
    root.animations=gltf.animations;root.userData.assetUrl=url;return root;
  });
}
const ctx={THREE,scene,day,night,load,registerUpdate(fn){actions.push(fn);}};
createLakeFestival(ctx);
const atmosphere=createAtmosphere(renderer,scene,night);
const composer=new EffectComposer(renderer);
const basePass=new RenderPass(scene,camera);
const bloom=new UnrealBloomPass(new THREE.Vector2(innerWidth,innerHeight),.33,.30,1.05);
composer.addPass(basePass);composer.addPass(bloom);composer.addPass(new OutputPass());
const rotation=new THREE.Euler(0,0,0,'YXZ');
function resize() {
  const w=canvas.clientWidth,h=canvas.clientHeight,aspect=w/h;
  streetCamera.aspect=aspect;
  // Match the horizontal 36 mm Blender sensor; the reviewed film gate is 16:9.
  streetCamera.fov=THREE.MathUtils.radToDeg(2*Math.atan(18/(focal*aspect)));
  streetCamera.updateProjectionMatrix();
  planCamera.left=-580;planCamera.right=580;planCamera.top=580/aspect;planCamera.bottom=-580/aspect;
  planCamera.updateProjectionMatrix();renderer.setSize(w,h,false);composer.setSize(w,h);
}
function setShot(id) {
  if(!Object.hasOwn(shots,id))throw new Error('未知机位 '+id);
  const [eye,at,mm]=shots[id];shot=id;focal=mm||26;
  camera=mm?streetCamera:planCamera;basePass.camera=camera;
  camera.up.set(0,mm?1:0,mm?0:-1);camera.position.fromArray(eye);camera.lookAt(...at);
  camera.updateMatrixWorld();select.value=id;resize();renderer.shadowMap.needsUpdate=true;
}
function setTime(value) {
  if(!['day','night'].includes(value))throw new Error('未知时段 '+value);
  isNight=value==='night';day.visible=!isNight;night.visible=isNight;
  bloom.strength=isNight?.31:.065;bloom.radius=isNight?.38:.22;bloom.threshold=isNight?1.06:1.8;
  for(const id of ['day','night'])document.getElementById(id).setAttribute('aria-pressed',String(id===value));
}
const keys=new Set(),forward=new THREE.Vector3(),right=new THREE.Vector3();
function move(dt) {
  if(camera!==streetCamera||!keys.size)return;
  camera.getWorldDirection(forward);forward.y=0;forward.normalize();right.crossVectors(forward,camera.up);
  const step=dt*(keys.has('KeyY')?24:7);
  const f=Number(keys.has('KeyW'))-Number(keys.has('KeyS')),s=Number(keys.has('KeyD'))-Number(keys.has('KeyA'));
  const factor=step/Math.max(1,Math.hypot(f,s));
  camera.position.addScaledVector(forward,f*factor).addScaledVector(right,s*factor);
  camera.position.y=THREE.MathUtils.clamp(camera.position.y+step*(Number(keys.has('KeyR'))-Number(keys.has('KeyF'))),4.85,400);
}
function draw(dt) {
  time+=dt;move(dt);for(const action of actions)action(time,isNight,dt);
  atmosphere(time,isNight,camera);renderer.info.reset();composer.render(dt);
}
function stats(){
  let population=0, visibleWrongSeason=0;
  scene.traverseVisible(object=>{
    if(object.userData.mapRole==='visitor'||object.userData.isCrowdActor===true)population++;
    const season=object.userData.season||object.userData.mode;
    if(season===(isNight?'day':'night'))visibleWrongSeason++;
  });
  return {preset:shot,phase:isNight?'night':'day',assets:[...assets.keys()],
    camera:{position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),
      target:shots[shot][1],projection:camera.type,projectionMatrix:camera.projectionMatrix.toArray()},
    dayVisible:day.visible,nightVisible:night.visible,population,visibleWrongSeason,
    drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
}
setShot(Object.hasOwn(shots,params.get('view'))?params.get('view'):'entrance');
setTime(params.get('time')==='day'?'day':'night');
const build=Promise.all([createArchitecture(ctx),createShopfronts(ctx),createEntranceDetails(ctx),createGrounds(ctx),createAttractions(ctx)]).then(()=>{
  draw(0);completed=true;status.hidden=true;previous=performance.now();
  renderer.setAnimationLoop(()=>{
    const now=performance.now(),dt=Math.min(.08,Math.max(0,(now-previous)/1000));previous=now;draw(dt);
  });
}).catch(error=>{
  status.hidden=false;status.textContent='地图未能完整加载 · '+error.message;console.error(error);throw error;
});
window.parkReview={
  async ready(preset=shot,phase=isNight?'night':'day'){
    await build;setShot(preset);setTime(phase);draw(0);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));return stats();
  },stats,
};
for(const id of ['day','night'])document.getElementById(id).onclick=()=>{setTime(id);canvas.focus();};
select.onchange=()=>{setShot(select.value);if(select.value==='fireworks')setTime('night');canvas.focus();};
window.addEventListener('resize',resize);
window.addEventListener('blur',()=>keys.clear());
document.addEventListener('visibilitychange',()=>{keys.clear();previous=performance.now();});
window.addEventListener('keydown',e=>{
  if(e.target.closest?.('select,button')||e.altKey||e.ctrlKey||e.metaKey)return;
  if(['KeyW','KeyA','KeyS','KeyD','KeyR','KeyF','KeyY'].includes(e.code)){keys.add(e.code);e.preventDefault();}
});
window.addEventListener('keyup',e=>keys.delete(e.code));
let pointer=null;
canvas.addEventListener('pointerdown',e=>{if(e.button!==0||!completed)return;
  pointer=[e.pointerId,e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId);canvas.focus();});
canvas.addEventListener('pointermove',e=>{
  if(!pointer||e.pointerId!==pointer[0]||camera!==streetCamera)return;
  rotation.setFromQuaternion(camera.quaternion);
  rotation.y-=(e.clientX-pointer[1])*.0028;
  rotation.x=THREE.MathUtils.clamp(rotation.x-(e.clientY-pointer[2])*.0028,-1.48,1.48);
  camera.quaternion.setFromEuler(rotation);pointer[1]=e.clientX;pointer[2]=e.clientY;
});
canvas.addEventListener('lostpointercapture',()=>{pointer=null;});

