import {Color,Group,Matrix4} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {controls,hair} from './character-profile.js';
import {hairAssetUrl,hairStyleById} from './hair-library.js';

const loader=new GLTFLoader(),templates=new Map();
const legacyHairName=/^(?:hair|groom)(?:[_ .]|$)/i;
const tint=new Color();

function loadTemplate(entry){
  if(!templates.has(entry.id)){
    templates.set(entry.id,loader.loadAsync(hairAssetUrl(entry.file)).then(gltf=>{
      let meshes=0;
      gltf.scene.traverse(node=>{if(node.isMesh)meshes++;});
      if(!meshes)throw Error('发型模型中没有可见网格');
      return gltf.scene;
    }).catch(error=>{templates.delete(entry.id);throw error;}));
  }
  return templates.get(entry.id);
}

/** Bring the neutral glTF hair into the existing head joint without touching its rig. */
export function createCharacterHair(root,{onStatus,castShadow=false}={}){
  const head=root.getObjectByName('head');
  if(!head)return null;
  const original=[];
  root.traverse(node=>{if(legacyHairName.test(node.name))original.push([node,node.visible]);});
  root.updateWorldMatrix(true,true);
  const mount=new Group();mount.name='char001-hairstyle';
  mount.matrixAutoUpdate=false;
  mount.matrix.copy(new Matrix4().copy(head.matrixWorld).invert().multiply(root.matrixWorld));
  head.add(mount);
  let desired=null,current=null,state,version=0;

  function release(){
    if(!current)return;
    mount.remove(current.asset);
    for(const [material] of current.materials)material.dispose();
    for(const skeleton of current.skeletons)skeleton.dispose();
    current=null;
    delete mount.userData.style;
    for(const [mesh,visible] of original)mesh.visible=visible;
  }

  function apply(){
    if(!current)return;
    tint.set(state.hairTint??hair[state.hair]?.color??0xffffff);
    tint.multiplyScalar(state.hairTint?3:1.78);
    for(const [material,color] of current.materials)material.color.copy(color).multiply(tint);
    for(const {id,positive,negative} of controls){
      const value=state.shape[id]??0;
      for(const [mesh,index,sign] of [...(current.morphs.get(positive)??[]),...(current.morphs.get(negative)??[])])
        mesh.morphTargetInfluences[index]=Math.max(0,value*sign);
    }
  }

  async function select(profile){
    state=profile;
    const entry=hairStyleById(profile.hairStyle);
    if(desired===entry?.id){apply();return;}
    const sequence=++version;
    desired=entry?.id;
    if(!entry){release();return;}
    onStatus?.({status:'loading',id:entry.id});
    try{
      const template=await loadTemplate(entry);
      if(sequence!==version)return;
      const asset=clone(template),materials=[],skeletons=new Set(),morphs=new Map();
      asset.traverse(node=>{
        if(!node.isMesh)return;
        node.castShadow=castShadow;
        if(node.isSkinnedMesh)skeletons.add(node.skeleton);
        for(const [name,index] of Object.entries(node.morphTargetDictionary??{})){
          if(!morphs.has(name))morphs.set(name,[]);
          morphs.get(name).push([node,index,name.endsWith('_minus')?-1:1]);
        }
        const copyMaterial=originalMaterial=>{
          if(!originalMaterial.color)return originalMaterial;
          const material=originalMaterial.clone();
          if(material.alphaTest>0)material.alphaToCoverage=true;
          materials.push([material,material.color.clone()]);
          return material;
        };
        node.material=Array.isArray(node.material)?node.material.map(copyMaterial):copyMaterial(node.material);
      });
      release();
      for(const [mesh] of original)mesh.visible=false;
      mount.add(asset);
      mount.userData.style=entry.id;
      current={asset,materials,skeletons,morphs};
      apply();onStatus?.({status:'ready',id:entry.id});
    }catch(error){
      if(sequence===version){
        desired=null;release();onStatus?.({status:'error',id:entry.id});
        console.warn('发型载入失败，已恢复原发型',error);
      }
    }
  }

  return {select,dispose(){++version;release();mount.removeFromParent();}};
}
