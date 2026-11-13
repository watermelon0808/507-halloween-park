import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const records = new WeakMap(), live = new Set(), accents = new Map();
const keys = ['body','head','eyes','upper-arm','forearm','thigh','shin'];
let pack = null, promise = null;
const gripWeight=value=>Number.isFinite(value)?Math.max(0,Math.min(1,value)):0;
function resources(scene) {
  const geometry=new Set(),materials=new Set(),textures=new Set();scene.traverse(node=>{if(!node.isMesh)return;geometry.add(node.geometry);for(const m of[node.material].flat()){materials.add(m);for(const value of Object.values(m))if(value?.isTexture)textures.add(value);}});
  return{dispose(){geometry.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());}};
}
function palette(accent) {
  const color=new THREE.Color(accent).getHex();
  if(!accents.has(color)){
    const cloth=pack.cloth.clone(),eye=pack.eye.clone();cloth.color.setHex(color);eye.color.setHex(color);eye.emissive.setHex(color);eye.emissiveIntensity=.65;
    accents.set(color,{cloth,eye});
  }
  return accents.get(color);
}
function attach(record) {
  record.detach?.();
  const{parts,options}=record,colors=palette(options.accent),hidden=new Map(),children=[];let eyePrevious=null;
  record.hands={left:[],right:[]};
  const hide=parent=>{if(!parent)return;for(const child of parent.children)if(child.isMesh&&child!==parts.eyes){hidden.set(child,child.visible);child.visible=false;}};
  const add=(key,parent,mirror=false)=>{
    if(!parent)return;hide(parent);const clone=pack.parts.get(key).clone(true);clone.name=`authored-skeleton-${key}`;if(mirror)clone.scale.x=-1;
    clone.traverse(node=>{if(!node.isMesh)return;node.castShadow=!options.firstPerson;node.receiveShadow=true;const list=[node.material].flat().map(m=>m===pack.cloth?colors.cloth:m);node.material=list.length===1?list[0]:list;
      if(key==='forearm'&&node.morphTargetDictionary?.Grip!==undefined){node.morphTargetInfluences=node.morphTargetInfluences.slice();record.hands[mirror?'left':'right'].push(node);}
    });
    parent.add(clone);children.push(clone);
  };
  if(!options.firstPerson){add('body',parts.body);add('head',parts.head);}
  for(const side of['left','right']){
    const arm=parts[side+'Arm'],leg=parts[side+'Leg'];add('upper-arm',arm?.upper);add('forearm',arm?.lower,side==='left');
    if(!options.firstPerson){add('thigh',leg?.upper);add('shin',leg?.lower,side==='left');}
  }
  if(parts.eyes&&!options.firstPerson){eyePrevious={geometry:parts.eyes.geometry,material:parts.eyes.material};parts.eyes.geometry=pack.eyeGeometry;parts.eyes.material=colors.eye;}
  const previous=parts.group.userData.artAuthoring;parts.group.userData.artAuthoring='Blender';
  updateSkeletonHands(parts.group,{grip:{left:record.gripLeft,right:record.gripRight}});
  record.detach=()=>{children.forEach(node=>node.removeFromParent());hidden.forEach((visible,node)=>{node.visible=visible;});if(eyePrevious){parts.eyes.geometry=eyePrevious.geometry;parts.eyes.material=eyePrevious.material;}if(previous===undefined)delete parts.group.userData.artAuthoring;else parts.group.userData.artAuthoring=previous;record.hands=null;record.detach=null;};
}

// The animator owns smoothing. A scalar grips both hands; side weights allow a
// rod in one hand while the other casts. The palm sockets and geometry stay put.
export function updateSkeletonHands(group,{grip=0}={}) {
  const record=records.get(group);if(!record)return;
  record.gripLeft=gripWeight(typeof grip==='number'?grip:grip?.left);
  record.gripRight=gripWeight(typeof grip==='number'?grip:grip?.right);
  for(const mesh of record.hands?.left??[])mesh.morphTargetInfluences[mesh.morphTargetDictionary.Grip]=record.gripLeft;
  for(const mesh of record.hands?.right??[])mesh.morphTargetInfluences[mesh.morphTargetDictionary.Grip]=record.gripRight;
}

// Weak references point to the live Object3D, not the temporary argument object.
// The ephemeron map may keep its children strongly without retaining dead groups.
export function registerSkeletonArt(parts,{accent=0xf39c55,npc=false,firstPerson=false}={}) {
  if(!parts?.group?.isObject3D)throw new TypeError('Skeleton art registration requires an existing group');
  const previous=records.get(parts.group);if(previous){previous.detach?.();live.delete(previous.ref);}
  const ref=new WeakRef(parts.group),record={parts,options:{accent,npc,firstPerson},ref,detach:null,hands:null,gripLeft:0,gripRight:0};records.set(parts.group,record);live.add(ref);if(pack)attach(record);
  return()=>{const group=ref.deref(),active=group&&records.get(group);if(active===record){record.detach?.();records.delete(group);live.delete(ref);}};
}

export function installSkeletonArt(asset,{renderer}={}) {
  if(pack)throw new Error('Skeleton art is already installed');
  const owned=resources(asset.scene),parts=new Map(keys.map(key=>[key,asset.scene.getObjectByName('skeleton-'+key)]));
  if([...parts.values()].some(node=>!node?.children.length)){owned.dispose();throw new Error('Skeleton authored rigid parts incomplete');}
  const forearms=[];parts.get('forearm').traverse(node=>{if(node.isMesh)forearms.push(node);});
  if(forearms.length!==1||forearms[0].morphTargetDictionary?.Grip===undefined){owned.dispose();throw new Error('Skeleton authored Grip morph incomplete');}
  let cloth,eye;asset.scene.traverse(node=>{if(!node.isMesh)return;for(const material of[node.material].flat()){
    if(material.name==='Skeleton_Oxblood_Leather_Enamel')cloth=material;
    if(material.name==='Skeleton_Accent_Eye')eye=material;
    material.envMapIntensity=.7;
    for(const value of Object.values(material))if(value?.isTexture)value.anisotropy=Math.min(8,renderer?.capabilities?.getMaxAnisotropy?.()??1);
  }});
  if(!cloth||!eye||parts.get('eyes').children.length!==1){owned.dispose();throw new Error('Skeleton accent/eye material contract incomplete');}
  pack={asset,owned,parts,cloth,eye,eyeGeometry:parts.get('eyes').children[0].geometry};
  for(const ref of live){const group=ref.deref();if(!group){live.delete(ref);continue;}const record=records.get(group);if(record)attach(record);}
  return{authoring:'Blender',dispose:disposeSkeletonArt};
}
export function disposeSkeletonArt() {
  if(!pack)return;for(const ref of live){const group=ref.deref();if(group)records.get(group)?.detach?.();else live.delete(ref);}
  accents.forEach(p=>{p.cloth.dispose();p.eye.dispose();});accents.clear();pack.owned.dispose();pack.asset.scene.clear();pack=null;promise=null;
}
export function loadSkeletonArt({renderer}={}) {
  if(promise)return promise;if(pack)return Promise.resolve({authoring:'Blender',dispose:disposeSkeletonArt});
  promise=new GLTFLoader().loadAsync(new URL('../assets/park/skeleton-soldier.glb',import.meta.url).href).then(asset=>{
    const mapped=new Set();asset.scene.traverse(node=>{if(node.isMesh)for(const m of[node.material].flat())if(m.map)mapped.add(m);});
    if(mapped.size!==4||[...mapped].some(m=>['map','normalMap','metalnessMap','roughnessMap'].some(k=>!m[k]?.image?.width))){resources(asset.scene).dispose();throw new Error('Skeleton PBR textures failed to decode');}
    return installSkeletonArt(asset,{renderer});
  }).catch(error=>{promise=null;throw error;});return promise;
}
