import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { loadModelWithRetry } from './asset-retry.js';
import { fitExhibit, disposeModel } from './entrance-exhibits.js';
import { ENTRANCE_EXHIBIT_DIR } from './entrance-exhibit-layout.js';
import { releasePreparedModelParser } from './model-lifetime.js';
import { WARDROBE_GUESTS, WARDROBE_PREVIEW_REASONS } from './wardrobe-guests.js';

const base=new URL('../../'+ENTRANCE_EXHIBIT_DIR,import.meta.url);
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

export async function listWardrobeCollection(){
  const response=await fetch(new URL('layout.json',base));
  if(!response.ok)throw Error('馆藏目录加载失败');
  const {stands}=await response.json();
  const identities=new Map(Object.entries(WARDROBE_GUESTS).map(([id,item])=>[item.gallery,id]));
  return stands.map(entry=>({...entry,variants:entry.variants.map(v=>({...v,character:identities.get(v.file),previewReason:WARDROBE_PREVIEW_REASONS[v.file]}))}));
}

export async function createCollectionPreview(variant){
  const gltf=await loadModelWithRetry(loader,new URL(variant.file,base).href);
  releasePreparedModelParser(gltf);
  try{
    const group=fitExhibit(gltf.scene,{...variant,height:1.8,animations:gltf.animations},false);
    return {group,update:dt=>group.userData.mixer?.update(dt),dispose:()=>disposeModel(group)};
  }catch(error){disposeModel(gltf.scene);throw error;}
}
