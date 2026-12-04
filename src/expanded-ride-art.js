import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const EXPANDED_RIDE_IDS = Object.freeze(['drop','chairs','cups','saucer','train','raft','pendulum','carpet','octopus','jets','tower','balloon','ghostcar','glider']);
const loading = new WeakMap();
const bindings = [
  ['drop','carriage','carriage'],['chairs','rotor','rotor'],...Array.from({length:8},(_,i)=>['chairs','swing','swings',i]),
  ['cups','turntable','turntable'],...Array.from({length:3},(_,i)=>['cups','cup','cups',i]),['saucer','body','body'],
  ...Array.from({length:3},(_,i)=>['train',i===0?'engine':'coach','coaches',i]),['raft','boat','boat'],
  ['pendulum','arm','arm'],['pendulum','disc','disc'],['carpet','body','body'],['octopus','hub','hub'],
  ...Array.from({length:8},(_,i)=>['octopus','arm','arms',i]),...Array.from({length:8},(_,i)=>['octopus','cabin','cabins',i]),
  ...Array.from({length:8},(_,i)=>['jets','plane','planes',i]),...Array.from({length:8},(_,i)=>['jets','rod','rods',i]),
  ['tower','cabin','cabin'],['balloon','body','body'],['ghostcar','cart','cart'],...Array.from({length:3},(_,i)=>['glider','carrier','gliders',i]),
];
const partNames = [...new Set([...EXPANDED_RIDE_IDS.map(id=>`${id}-static`),...bindings.map(([id,part])=>`${id}-${part}`),'glider-bogie','glider-neck'])];
function targetFor(hooks,[id,part,key,index]) {
  if(id==='chairs'&&part==='swing')return hooks[id]?.swings?.[index]?.swing;
  if(id==='cups'&&part==='cup')return hooks[id]?.cups?.[index];
  const value=hooks[id]?.movers?.[key];return index===undefined?value:value?.[index];
}
function ownedResources(scene) {
  const geometries=new Set(),materials=new Set(),textures=new Set();
  scene.traverse(object=>{if(!object.isMesh)return;geometries.add(object.geometry);for(const material of[object.material].flat()){materials.add(material);for(const value of Object.values(material))if(value?.isTexture)textures.add(value);}});
  return {materials,dispose(){geometries.forEach(item=>item.dispose());materials.forEach(item=>item.dispose());textures.forEach(item=>item.dispose());}};
}

export function attachExpandedRideArt({root,hooks,asset,renderer,cameraOccluders=[],ids=EXPANDED_RIDE_IDS}) {
  if(!root?.isObject3D||!asset?.scene?.isObject3D)throw new Error('Expanded rides require world root and GLTF scene');
  const enabled=new Set(ids),selectedBindings=bindings.filter(([id])=>enabled.has(id));
  const resources=ownedResources(asset.scene),parts=new Map(partNames.filter(key=>enabled.has(key.split('-')[0])).map(key=>[key,asset.scene.getObjectByName(`expanded-${key}`)]));
  const targets=selectedBindings.map(binding=>targetFor(hooks,binding));
  if(ids.some(id=>!hooks?.[id]?.staticLegacy?.isObject3D)||targets.some(node=>!node?.isObject3D)||[...parts.values()].some(node=>!node?.children.length)){
    resources.dispose();throw new Error('Expanded ride hooks or authored components incomplete; original models retained');
  }
  const hidden=new Map(),oldTree=new Set(),attached=[],occluders=[],meshTargets=new Map(),followers=[];
  const emptyGeometry=new THREE.BufferGeometry();emptyGeometry.setAttribute('position',new THREE.Float32BufferAttribute([],3));emptyGeometry.setDrawRange(0,0);
  const hide=node=>{if(hidden.has(node))return;hidden.set(node,node.visible);node.visible=false;node.traverse(child=>oldTree.add(child));};
  for(const target of targets)if(target.isMesh&&!meshTargets.has(target)){meshTargets.set(target,target.geometry);target.geometry=emptyGeometry;oldTree.add(target);}
  for(const id of ids)hide(hooks[id].staticLegacy);
  // Keep every mechanical group and original seat Empty, including nested arms,
  // cabins and chairs. Only the former rendered surfaces are replaced.
  for(const target of targets)target.traverse(node=>{if((node.isMesh||node.isLine||node.isPoints)&&!meshTargets.has(node))hide(node);});
  const oldOccluders=cameraOccluders.flatMap((node,index)=>oldTree.has(node)?[{node,index}]:[]);
  for(let i=cameraOccluders.length-1;i>=0;i--)if(oldTree.has(cameraOccluders[i]))cameraOccluders.splice(i,1);
  function attach(key,parent,suffix='') {
    const clone=parts.get(key).clone(true);clone.name=`authored-expanded-${key}${suffix}`;
    clone.traverse(object=>{if(!object.isMesh)return;object.castShadow=object.receiveShadow=true;for(const material of[object.material].flat()){material.envMapIntensity=.85;for(const value of Object.values(material))if(value?.isTexture)value.anisotropy=Math.min(8,renderer?.capabilities?.getMaxAnisotropy?.()??1);}});
    parent.add(clone);attached.push(clone);cameraOccluders.push(clone);occluders.push(clone);return clone;
  }
  for(const id of ids)attach(`${id}-static`,root);
  for(const [i,[id,part,,index]] of selectedBindings.entries())attach(`${id}-${part}`,targets[i],index===undefined?'':`-${index}`);
  for(const node of enabled.has('glider')?hooks.glider.movers.gliders:[])followers.push({node,bogie:attach('glider-bogie',node),neck:attach('glider-neck',node)});
  const glow=[...resources.materials].filter(material=>material.name.startsWith('Expanded_Controlled_Amber'));
  const worldQ=new THREE.Quaternion(),inverseQ=new THREE.Quaternion(),bearingQ=new THREE.Quaternion(),matrix=new THREE.Matrix4();
  const up=new THREE.Vector3(0,1,0),forward=new THREE.Vector3(),origin=new THREE.Vector3(),delta=new THREE.Vector3();
  let disposed=false;
  const result={
    update(time,night=0){
      if(disposed)return;const n=Number.isFinite(night)?THREE.MathUtils.clamp(night,0,1):0;
      glow.forEach(material=>{material.emissiveIntensity=.07+1.55*n;});
      // The hanging carrier banks while its wheel bogie stays on the fixed rail.
      // A telescopic authored hanger joins the two without changing any seat pose.
      for(const{node,bogie,neck}of followers){
        node.getWorldQuaternion(worldQ);inverseQ.copy(worldQ).invert();
        forward.set(0,0,-1).applyQuaternion(worldQ);matrix.lookAt(origin,forward,up);bearingQ.setFromRotationMatrix(matrix);
        bogie.position.copy(up).multiplyScalar(4.1).applyQuaternion(inverseQ);bogie.quaternion.copy(inverseQ).multiply(bearingQ);
        neck.position.set(0,3.6,0);delta.copy(bogie.position).sub(neck.position);const length=delta.length();
        neck.quaternion.setFromUnitVectors(up,delta.multiplyScalar(1/Math.max(.001,length)));neck.scale.set(1,length,1);
      }
    },
    dispose(){
      if(disposed)return;disposed=true;attached.forEach(node=>node.removeFromParent());hidden.forEach((visible,node)=>{node.visible=visible;});meshTargets.forEach((geometry,node)=>{node.geometry=geometry;});
      for(let i=cameraOccluders.length-1;i>=0;i--)if(occluders.includes(cameraOccluders[i]))cameraOccluders.splice(i,1);
      oldOccluders.forEach(({node,index})=>{if(!cameraOccluders.includes(node))cameraOccluders.splice(Math.min(index,cameraOccluders.length),0,node);});
      emptyGeometry.dispose();resources.dispose();asset.scene.clear();loading.delete(root);
    },
  };
  result.update(0,0);return result;
}

export function loadExpandedRideArt(options) {
  if(loading.has(options.root))return loading.get(options.root);
  const promise=new GLTFLoader().loadAsync(new URL('../assets/park/expanded-rides.glb',import.meta.url).href).then(asset=>{
    const resources=ownedResources(asset.scene),atlas=[...resources.materials].filter(m=>m.name.startsWith('Expanded_')&&!/Controlled_Amber|Flume_Water/.test(m.name));
    if(atlas.length!==6||atlas.some(material=>['map','normalMap','metalnessMap','roughnessMap'].some(key=>!material[key]?.image?.width))){resources.dispose();throw new Error('Expanded ride PBR maps did not decode; original models retained');}
    return attachExpandedRideArt({...options,asset});
  }).catch(error=>{loading.delete(options.root);throw error;});
  loading.set(options.root,promise);return promise;
}
