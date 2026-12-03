import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

const $=selector=>document.querySelector(selector);
const mount=$('#stage'),status=$('#status'),surfaceButtons=[...document.querySelectorAll('[data-surface]')];
const choices={male:'../02-人体技术候选/male.glb',female:'../02-人体技术候选/female.glb'};
const renderer=new THREE.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1;
renderer.shadowMap.enabled=true;
mount.prepend(renderer.domElement);
const scene=new THREE.Scene();
scene.background=new THREE.Color(0x46515f);
const camera=new THREE.PerspectiveCamera(32,1,.01,40);
const orbit=new OrbitControls(camera,renderer.domElement);
orbit.enableDamping=true;
orbit.minDistance=.32;orbit.maxDistance=7;
orbit.maxPolarAngle=Math.PI*.94;
const light=new THREE.DirectionalLight(0xfff9ef,2.55);
light.position.set(-3.5,5.5,3.5);
light.castShadow=true;
Object.assign(light.shadow.camera,{left:-2,right:2,top:2,bottom:-2});
light.shadow.mapSize.set(1024,1024);
light.shadow.normalBias=.014;
const fill=new THREE.DirectionalLight(0xd9e8ff,.65);
fill.position.set(2,1.6,-3);
scene.add(light,fill,new THREE.HemisphereLight(0xf8fbff,0x777779,1.76));
const floor=new THREE.Mesh(new THREE.PlaneGeometry(100,100),new THREE.MeshStandardMaterial({color:0x4a5462,roughness:1}));
floor.rotation.x=-Math.PI/2;floor.position.y=-.004;floor.receiveShadow=true;scene.add(floor);
const clay=new THREE.MeshStandardMaterial({color:0xcccbc1,roughness:.73});
const wire=new THREE.MeshBasicMaterial({color:0xb0c0d1,wireframe:true});
const models=new Map(),loader=new GLTFLoader(),bounds=new THREE.Box3();
let model,current='male',angleMode='quarter',activeRequest=0,details=null,morphTargets=[];

function press(attribute,value){
  for(const button of document.querySelectorAll('[data-'+attribute+']'))button.setAttribute('aria-pressed',String(button.dataset[attribute]===value));
}
function setSurface(surface){
  scene.overrideMaterial=({clay,wire})[surface]??null;
  press('surface',surface);
}
function setView(view){
  angleMode=view;press('view',view);
  if(!model)return;
  const height=bounds.max.y-bounds.min.y;
  const offsets={front:[0,0,1],back:[0,0,-1],side:[1,0,0],quarter:[.69,.05,.74],head:[0,.015,1],hands:[.69,0,.74]};
  const focus={head:.905,hands:.54}[view]??.50;
  const target=new THREE.Vector3(0,bounds.min.y+height*focus,0);
  const distance=({head:.65,hands:1.70})[view]??(height*.67/Math.tan(THREE.MathUtils.degToRad(camera.fov/2))/Math.min(camera.aspect,1));
  camera.position.copy(new THREE.Vector3(...offsets[view]).normalize().multiplyScalar(distance).add(target));
  orbit.target.copy(target);orbit.update();
}
function metrics(asset){
  const info={triangles:0,skinMeshes:0,joints:0,morphNames:new Set(),materials:new Set()};
  asset.traverse(node=>{
    if(!node.isMesh)return;
    const geometry=node.geometry;
    info.triangles+=(geometry.index?.count??geometry.attributes.position.count)/3;
    for(const item of [].concat(node.material))info.materials.add(item);
    if(node.isSkinnedMesh){info.skinMeshes++;info.joints=Math.max(info.joints,node.skeleton.bones.length);}
    for(const name of Object.keys(node.morphTargetDictionary??{}))info.morphNames.add(name);
    node.castShadow=true;node.receiveShadow=true;
  });
  return info;
}
function showMetrics(details){
  const entries={三角面:Math.round(details.triangles).toLocaleString(),材质:details.materials.size,蒙皮网格:details.skinMeshes,骨骼:details.joints,形态键:details.morphNames.size,身高:(bounds.max.y-bounds.min.y).toFixed(3)+' m'};
  $('#stats').replaceChildren(...Object.entries(entries).flatMap(([label,value])=>{
    const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=value;return [dt,dd];
  }));
}
function setMorph(amount){
  for(const {influences,index} of morphTargets)influences[index]=amount;
}
function selectMorph(name){
  setMorph(0);morphTargets=[];
  model.traverse(node=>{
    const index=node.morphTargetDictionary?.[name];
    if(Number.isInteger(index))morphTargets.push({influences:node.morphTargetInfluences,index});
  });
  $('#morph').value=0;setMorph(0);
}
async function setModel(key){
  const request=++activeRequest;
  press('model',key);status.textContent='正在读取三维底模…';
  try{
    if(!models.has(key))models.set(key,loader.loadAsync(choices[key]).catch(error=>{models.delete(key);throw error;}));
    const {scene:next}=await models.get(key);
    if(request!==activeRequest)return;
    if(model)scene.remove(model);
    setMorph(0);model=next;current=key;scene.add(model);
    bounds.setFromObject(model,true);
    details=metrics(model);showMetrics(details);
    $('#morph-key').replaceChildren(...[...details.morphNames].map(name=>new Option(({ChinWidth:'下巴宽度',WaistGirth:'腰围'})[name]??name,name)));
    selectMorph($('#morph-key').value);
    $('#morph-panel').hidden=!morphTargets.length;
    setView(angleMode);
    status.textContent='已加载真实 GLB';
  }catch(error){
    if(request!==activeRequest)return;
    status.textContent='读取三维底模失败。请确认文件完整并从本地预览入口进入。';
    console.error(error);
  }
}

for(const button of document.querySelectorAll('[data-model]'))button.onclick=()=>void setModel(button.dataset.model);
for(const button of document.querySelectorAll('[data-view]'))button.onclick=()=>setView(button.dataset.view);
for(const button of surfaceButtons)button.onclick=()=>setSurface(button.dataset.surface);
$('#morph').oninput=event=>setMorph(event.target.valueAsNumber);
$('#morph-key').onchange=event=>selectMorph(event.target.value);
new ResizeObserver(()=>{
  renderer.setSize(mount.clientWidth,mount.clientHeight,false);
  camera.aspect=mount.clientWidth/mount.clientHeight;
  camera.updateProjectionMatrix();
  setView(angleMode);
}).observe(mount);
renderer.setAnimationLoop(()=>{orbit.update();renderer.render(scene,camera);});
window.reviewTech={ready:()=>model?current:null,stats:()=>details?{triangles:details.triangles,skinMeshes:details.skinMeshes,joints:details.joints,morphs:[...details.morphNames],drawCalls:renderer.info.render.calls,morphWeight:morphTargets[0]?.influences[morphTargets[0].index]??null}:null};
void setModel(current);
