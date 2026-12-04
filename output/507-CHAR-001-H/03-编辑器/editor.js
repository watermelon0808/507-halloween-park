import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {controls,costumes,eyes,fromPreset,hair,normalizeProfile,presets,readProfile,skin,stagingStorage} from './character-profile.js';
import {prepareLook} from './character-look.js';
import {createFittings} from './character-fittings.js';
import {characterMotion,loadCharacterMotion} from './character-motion.js';
import {offsetsForShape} from './rig-fit.js';
import {createWardrobePhotoInput} from '../src/world-v1/wardrobe-photo-input.js';
import {prepareNeutralBrows} from './neutral-portrait.js';
import {createCharacterHair} from './character-hair.js';
import {createHairPanel} from './hair-panel.js';
import {hairStyleById} from './hair-library.js';

const $=selector=>document.querySelector(selector),stage=$('#stage'),loader=new GLTFLoader();
const renderer=new THREE.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));renderer.toneMapping=THREE.ACESFilmicToneMapping;
stage.prepend(renderer.domElement);
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(30,1,.02,40),here=new URL(location.href);
const orbit=new OrbitControls(camera,renderer.domElement);orbit.enableDamping=true;orbit.minDistance=.22;orbit.maxDistance=8;
const lights={sky:new THREE.HemisphereLight(),key:new THREE.DirectionalLight(),rim:new THREE.DirectionalLight()};
lights.key.position.set(-3.2,4.5,4.2);lights.rim.position.set(2.3,2.5,-3);scene.add(...Object.values(lights));
const studio=new THREE.Scene();studio.background=new THREE.Color(0x6b747f);
for(const [x,y,z,width,height,brightness] of [[-1.45,2.55,3.8,2.45,1.8,5.5],[1.8,1.8,2.9,1.7,1.2,2]]){
  const panel=new THREE.Mesh(new THREE.PlaneGeometry(width,height),new THREE.MeshBasicMaterial({
    color:new THREE.Color(0xfff8ee).multiplyScalar(brightness),toneMapped:false,side:THREE.DoubleSide,
  }));
  panel.position.set(x,y,z);panel.lookAt(0,1.4,0);studio.add(panel);
}
const generator=new THREE.PMREMGenerator(renderer),reflection=generator.fromScene(studio,.035);
scene.environment=reflection.texture;
studio.traverse(node=>{if(node.isMesh){node.geometry.dispose();node.material.dispose();}});
generator.dispose();
const palette={
  studio:[0x576475,0xf4f7fb,0x8c857e,1.4,0xfff7eb,2.25,0xdbe9ff,.58],
  day:[0x849eb6,0xf2f7ff,0xb8a787,1.52,0xffeed4,2.55,0xf2fbff,.45],
  night:[0x233348,0x8cbbec,0x8d6b58,.76,0xffc17a,1.77,0x87addf,.98],
};
const modelCache=new Map(),lastValues=new Map();
const editItems=new Map(),history=[],future=[];
let profile=readProfile(localStorage),activeTab='presets',view='full',comparison=false;
try{
  const submitted=here.searchParams.get('profile');
  if(submitted?.length<10000&&submitted)profile=normalizeProfile(JSON.parse(submitted));
}catch{}
if(here.searchParams.has('profile')){here.searchParams.delete('profile');window.history.replaceState(null,'',here);}
let model,modelBase,look,motion,fittings,portrait,hairstyle,baseLoaded,assetTicket=0,actionClock=0,profileSignature='';
let rigSignature='';
const info={preset:null,asset:null,errors:[]};

function activeButtons(kind,value){
  document.querySelectorAll('[data-'+kind+']').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset[kind]===value)));
}
function status(text){$('#editor-status').textContent=text;}
function lightMode(){
  const selected=$('#lighting').value,[bg,sky,ground,fill,key,intensity,rim,rimIntensity]=palette[selected];
  scene.background=new THREE.Color(bg);lights.sky.color.setHex(sky);lights.sky.groundColor.setHex(ground);lights.sky.intensity=fill;
  lights.key.color.setHex(key);lights.key.intensity=intensity;lights.rim.color.setHex(rim);lights.rim.intensity=rimIntensity;
  scene.environmentIntensity={studio:.48,day:.35,night:.16}[selected];
}
function frame(part,keepAngle=false){
  view=part;activeButtons('view',part);
  const height=baseLoaded?.height??1.76,wide=Math.min(camera.aspect,1.0);
  const proportions={full:[.52,3.89],head:[.915,.79],hair:[.83,1.72],torso:[.68,1.37],legs:[.29,1.79],hands:[.57,1.75]};
  const [fraction,distance]=proportions[part]??proportions.full;
  let y=height*fraction,r=distance*height/1.76/wide;
  const hair=part==='hair'&&hairStyleById(current().hairStyle);
  if(hair?.minWorldGltf&&hair?.maxWorldGltf){
    const lower=Math.min(hair.minWorldGltf[1]-.075,height*.78),upper=hair.maxWorldGltf[1]+.09;
    y=(lower+upper)/2;
    r=Math.max(.9,(upper-lower)/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)))+.13)/wide;
  }
  const direction=keepAngle?camera.position.clone().sub(orbit.target).normalize():new THREE.Vector3(part==='hands'?height*.12:0,.026,r).normalize();
  orbit.target.set(0,y,0);camera.position.copy(orbit.target).addScaledVector(direction,r);
  orbit.update();
}
function current(){return comparison?normalizeProfile({base:profile.base}):profile;}
function updatePreview(){
  if(!model)return;
  const value=current(),signature=JSON.stringify(value);
  if(modelBase!==value.base)return;
  if(look&&signature!==profileSignature){
    look.apply(value);
    const shape=JSON.stringify(value.shape);
    if(shape!==rigSignature){
      rigSignature=shape;
      motion.setRigOffsets?.(offsetsForShape(value.shape,baseLoaded.offsets));
    }
    void hairstyle?.select(value);
    void fittings.set(value.accessory);profileSignature=signature;
  }
}
function modelAsset(base){
  const modelUrl=new URL('../02-角色/'+base+'.glb',import.meta.url);
  if(!modelCache.has(base))modelCache.set(base,Promise.all([loader.loadAsync(modelUrl.href),
    fetch(new URL(base+'-morph-report.json',modelUrl)).then(response=>response.ok?response.json():null).catch(()=>null)])
    .then(([gltf,report])=>({scene:gltf.scene,height:new THREE.Box3().setFromObject(gltf.scene,true).getSize(new THREE.Vector3()).y,offsets:report?.boneOffsets}))
    .catch(error=>{modelCache.delete(base);throw error;}));
  return modelCache.get(base);
}
async function loadModel(base){
  const id=++assetTicket;
  $('#stage-status').textContent='正在载入模型…';
  try{
    const [asset,driver]=await Promise.all([modelAsset(base),loadCharacterMotion()]);
    if(id!==assetTicket)return;
    fittings?.dispose();portrait?.dispose();hairstyle?.dispose();look?.dispose();motion?.dispose?.();
    if(model){const skins=new Set();model.traverse(node=>{if(node.isSkinnedMesh)skins.add(node.skeleton);});for(const skin of skins)skin.dispose();scene.remove(model);}
    baseLoaded=asset;modelBase=base;model=clone(asset.scene);scene.add(model);model.updateMatrixWorld(true);
    hairstyle=createCharacterHair(model,{onStatus:event=>hairPanel.status(event)});
    look=prepareLook(model);portrait=prepareNeutralBrows(model);fittings=createFittings(model);motion=characterMotion(model,driver);actionClock=0;
    profileSignature='';rigSignature='';updatePreview();frame(view);
    const jawOption=$('#expression option[value=open]');
    jawOption.disabled=!look.hasMorph('expr_jaw_open');
    if(jawOption.disabled&&jawOption.selected)$('#expression').value='neutral';
    info.asset={base,morphs:look.morphs,height:asset.height};
    $('#stage-status').textContent=(base==='male'?'男生':'女生')+' · 实时模型';
  }catch(error){if(id===assetTicket){info.errors.push(error.message);$('#stage-status').textContent='模型无法打开，请查看验收记录。';console.error(error);}}
}
function syncHistory(){
  $('#undo').disabled=!history.length;$('#redo').disabled=!future.length;
}
function commit(previous){
  if(JSON.stringify(previous)===JSON.stringify(profile))return;
  history.push(previous);if(history.length>40)history.shift();future.length=0;syncHistory();
}
function shapeScope(control){return /面部|头部|脸|眼|鼻|嘴|唇|眉|耳/.test(control.group)?'face':'body';}
function newState(value,store=true){
  const previous=profile;profile=normalizeProfile(value);comparison=false;
  $('#base-view').setAttribute('aria-pressed','false');
  if(store)commit(previous);
  if(previous.base!==profile.base){void loadModel(profile.base);renderPresets();}
  syncControls();updatePreview();
}
function jumpHistory(from,to){
  if(!from.length)return;
  to.push(profile);const target=from.pop();newState(target,false);syncHistory();
}
const hairPanel=createHairPanel({onStyle:id=>{
  newState({...profile,hairStyle:id});
  if(view==='hair')frame('hair',true);
},onTint:hex=>newState({...profile,hairTint:hex})});
function syncControls(){
  activeButtons('base',profile.base);
  for(const [id,{range,number}] of editItems){const n=profile.shape[id]??0;range.value=n;number.value=n;}
  for(const key of ['tone','eyes','hair','outfit','style','accessory','makeup'])$('#'+key).value=profile[key];
  hairPanel.sync(profile);
}
function renderPresets(){
  $('#preset-list').replaceChildren(...presets[profile.base].map(([id,name],index)=>{
    const button=document.createElement('button'),caption=document.createElement('span');
    button.type='button';caption.textContent=id;button.append(caption,name);button.dataset.preset=id;
    button.onclick=()=>{info.preset=id;newState(fromPreset(profile.base,index));status('已套用 '+name);};return button;
  }));
}
function sliders(){
  const groups=new Map();
  for(const channel of controls){
    const parent=$('#'+shapeScope(channel)+'-sliders');
    if(!groups.has(channel.group)){
      const group=document.createElement('details'),title=document.createElement('summary');
      group.open=!parent.children.length;title.textContent=channel.group;group.append(title);parent.append(group);groups.set(channel.group,group);
    }
    const label=document.createElement('label'),range=document.createElement('input'),number=document.createElement('input'),reset=document.createElement('button');
    label.className='slider';label.append(channel.label,range,number,reset);groups.get(channel.group).append(label);
    range.type='range';number.type='number';range.name=channel.id;number.setAttribute('aria-label',channel.label+'数值');
    reset.type='button';reset.textContent='还原';reset.setAttribute('aria-label','还原'+channel.label);
    for(const field of [range,number]){field.min=channel.negative?-1:0;field.max=1;field.step=.01;}
    range.oninput=()=>{
      if(!lastValues.has(channel.id))lastValues.set(channel.id,profile);
      newState({...profile,shape:{...profile.shape,[channel.id]:range.valueAsNumber}},false);
    };
    range.onchange=()=>{if(lastValues.has(channel.id)){commit(lastValues.get(channel.id));lastValues.delete(channel.id);}};
    number.onchange=()=>newState({...profile,shape:{...profile.shape,[channel.id]:number.valueAsNumber}});
    reset.onclick=()=>newState({...profile,shape:{...profile.shape,[channel.id]:0}});
    editItems.set(channel.id,{range,number});
  }
}
function tab(name){
  activeTab=name;activeButtons('tab',activeTab);
  document.querySelectorAll('[data-page]').forEach(section=>{section.hidden=section.dataset.page!==activeTab;});
  if(name==='face'||name==='body'||name==='hair')frame({face:'head',body:'full',hair:'hair'}[name]);
}
function random(scope){
  const n=presets[profile.base].length,chosen=fromPreset(profile.base,Math.floor(Math.random()*n));
  if(scope==='all'){newState(chosen);return;}
  if(scope==='style'){newState({...profile,tone:chosen.tone,hair:chosen.hair,hairTint:null,hairStyle:chosen.hairStyle,outfit:chosen.outfit,eyes:chosen.eyes});return;}
  const shape={...profile.shape};
  for(const control of controls)if(shapeScope(control)===scope)shape[control.id]=(chosen.shape[control.id]??0)+(Math.random()-.5)*.18;
  newState({...profile,shape});
}
function remember(){
  try{localStorage.setItem(stagingStorage,JSON.stringify(profile));status('造型已保存。');}catch{status('当前浏览器无法保存，可以导出文件。');}
}
function enter(){
  remember();
  const provided=here.searchParams.get('game');
  const game=new URL(/^http:\/\/127\.0\.0\.1:\d{4,5}$/.test(provided??'') ? provided : 'http://127.0.0.1:8992/');
  game.searchParams.set('room',here.searchParams.get('room')||'CHAR001');game.searchParams.set('appearance',JSON.stringify(profile));
  location.assign(game.href);
}
function timeOptions(){
  const expression=$('#expression').value,value={neutral:{},blink:{blink:1},smile:{smile:.72},open:{jaw:.60}}[expression];
  return value??{};
}
for(const [id,items] of Object.entries({tone:skin,eyes,hair,outfit:costumes}))
  $('#'+id).replaceChildren(...Object.entries(items).map(([key,{label}])=>new Option(label,key)));
for(const id of ['tone','eyes','hair','outfit','style','accessory','makeup']){
  const input=$('#'+id);input.onchange=()=>newState({...profile,...(id==='hair'?{hairTint:null}:{}),[id]:id==='makeup'?input.valueAsNumber:input.value});
}
document.querySelectorAll('[data-base]').forEach(button=>button.onclick=()=>{
  if(button.dataset.base!==profile.base)newState(normalizeProfile({base:button.dataset.base}));
});
const photo=createWardrobePhotoInput($('#photo-tools'),suggestion=>{
  const {jaw,cheeks,eyeSize,eyeSpacing,noseWidth,noseLength,mouthWidth,skin,hair}=suggestion;
  const tone={ivory:'fair',warm:'peach',amber:'honey',deep:'brown'}[skin]??profile.tone;
  const hairColor={ink:'coal',brown:'chestnut',silver:'ash',plum:'plum'}[hair]??profile.hair;
  newState({...profile,tone,hair:hairColor,hairTint:hairColor===profile.hair?profile.hairTint:null,shape:{...profile.shape,jawWidth:jaw,headWidth:cheeks,eyeSize,eyeSpacing,noseWidth,noseLength,mouthWidth}});
  $('[data-photo-status]').textContent='五官已生成，可以到头脸页微调。';
});
document.querySelectorAll('[data-tab]').forEach(button=>button.onclick=()=>{if(button.dataset.tab!=='photo')photo.close();tab(button.dataset.tab);});
window.addEventListener('pagehide',()=>photo.close());
document.querySelectorAll('[data-view]').forEach(button=>button.onclick=()=>frame(button.dataset.view));
document.querySelectorAll('[data-shuffle]').forEach(button=>button.onclick=()=>random(button.dataset.shuffle));
document.querySelectorAll('[data-reset]').forEach(button=>button.onclick=()=>{
  const shape={...profile.shape};for(const control of controls)if(shapeScope(control)===button.dataset.reset)delete shape[control.id];newState({...profile,shape});
});
$('#shuffle-all').onclick=()=>random('all');$('#undo').onclick=()=>jumpHistory(history,future);$('#redo').onclick=()=>jumpHistory(future,history);
$('#reset-all').onclick=()=>newState(normalizeProfile({base:profile.base}));$('#save').onclick=remember;$('#enter').onclick=enter;
$('#base-view').onclick=()=>{comparison=!comparison;$('#base-view').setAttribute('aria-pressed',String(comparison));updatePreview();};
$('#lighting').onchange=lightMode;$('#motion').onchange=()=>{actionClock=0;};
$('#export').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(profile,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='507-persona.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$('#import').onclick=()=>$('#import-file').click();
$('#import-file').onchange=async event=>{
  const [file]=event.target.files;event.target.value='';if(!file)return;
  if(file.size>40000){status('文件超过 40 KB，请选择造型配置文件。');return;}
  try{const raw=JSON.parse(await file.text());if(raw.schema!==1)throw Error();newState(raw);status('造型已载入。');}catch{status('无法读取造型，请选择导出的配置文件。');}
};
new ResizeObserver(()=>{renderer.setSize(stage.clientWidth,stage.clientHeight,false);camera.aspect=stage.clientWidth/stage.clientHeight;camera.updateProjectionMatrix();frame(view);}).observe(stage);
let lastFrame=performance.now();
renderer.setAnimationLoop(time=>{
  actionClock+=Math.min(Math.max(0,time-lastFrame)/1000,.05);lastFrame=time;
  motion?.pose($('#motion').value,actionClock,timeOptions());orbit.update();renderer.render(scene,camera);
});
sliders();renderPresets();syncControls();lightMode();frame(view);void loadModel(profile.base);
window.charEditor={getProfile:()=>profile,getInfo:()=>info,getRender:()=>({drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles}),
  evaluateMorph:name=>model?.getObjectByProperty('name',name)?.morphTargetInfluences??null,
  setProfile:value=>newState(value),getModel:()=>model, setView(azimuth,elevation,distance){
    const center=orbit.target,r=distance??camera.position.distanceTo(center);
    camera.position.set(center.x+r*Math.sin(azimuth)*Math.cos(elevation),center.y+r*Math.sin(elevation),center.z+r*Math.cos(azimuth)*Math.cos(elevation));orbit.update();
  }};
