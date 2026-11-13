import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

const pending=new WeakMap();
// Call during createWorld, before generic root static batching. Renaming only
// protects the legacy objects from being welded into unrelated scenery.
export function createOuterEnvironmentHooks({root,replacementRegion={minX:-64,maxX:64,minZ:-68,maxZ:100}}={}){
  const targets=new Set(),box=new THREE.Box3(),saved=new Map();let active=false;
  const parkLandscape=root.getObjectByName('park-landscape'),festivalLandscape=root.getObjectByName('festival-landscape');
  for(const child of parkLandscape?.children||[])if((child.isMesh||child.isLine)&&!['campfire-flames'].includes(child.name))targets.add(child);
  for(const child of festivalLandscape?.children||[])if((child.isMesh||child.isLine)&&child.name!=='festival-mist-bank')targets.add(child);
  const inside=b=>b.min.x>=replacementRegion.minX&&b.max.x<=replacementRegion.maxX&&b.min.z>=replacementRegion.minZ&&b.max.z<=replacementRegion.maxZ;
  root.updateMatrixWorld(true);
  for(const object of root.children){
    if(!object.visible||!object.userData.legacyMainScenery||object.name==='park-ground-with-lake-hole'||/^(district-gate-|ticket-sign-|arcade-stall-)/.test(object.name))continue;
    if(!object.isMesh&&!object.isLine)continue;
    box.setFromObject(object);if(box.isEmpty()||inside(box))continue;
    targets.add(object);if(!object.name)object.name=`legacy-outer-env-${targets.size}`;
  }
  const owns=object=>{for(let current=object;current&&current!==root;current=current.parent)if(targets.has(current))return true;return false;};
  return{parkLandscape,festivalLandscape,replacementRegion,targets:[...targets],owns,
    activate(){if(active)return;active=true;for(const object of targets){saved.set(object,object.visible);object.visible=false;}},
    update(){if(active)for(const object of targets)object.visible=false;},
    restore(){if(!active)return;active=false;for(const[object,visible]of saved)object.visible=visible;saved.clear();},
  };
}

export function loadOuterParkArt({root,hooks,renderer,cameraOccluders=[],loader=new GLTFLoader()}={}){
  if(pending.has(root))return pending.get(root);
  const promise=(async()=>{
    const gltf=await loader.loadAsync(new URL('../assets/park/outer-park-environment.glb',import.meta.url).href),model=gltf.scene;
    const manifest=typeof model.userData.outerEnvironmentManifest==='string'?JSON.parse(model.userData.outerEnvironmentManifest):model.userData.outerEnvironmentManifest;
    if(manifest?.status!=='integrated-under-review')throw new Error('Missing authored outer environment contract');
    const geometries=new Set(),materials=new Set(),textures=new Set(),glow=new Set(),occluders=[],meshes=[];
    model.traverse(object=>{
      if(!object.isMesh)return;
      let source=object;while(!source.userData.outer_role&&source.parent&&source.parent!==model)source=source.parent;
      const role=source.userData.outer_role||'scenery';object.userData.outer_role=role;object.receiveShadow=true;
      object.castShadow=role==='tree'&&!/foliage|petal/i.test([object.material].flat().map(m=>m.name).join(' '));
      geometries.add(object.geometry);meshes.push(object);
      for(const mat of[object.material].flat()){
        materials.add(mat);if(mat.emissive?.getHex()&&mat.emissiveIntensity>0)glow.add(mat);
        for(const value of Object.values(mat))if(value?.isTexture){textures.add(value);value.anisotropy=Math.min(8,renderer?.capabilities?.getMaxAnisotropy?.()||1);}
        const sourceMat=gltf.parser?.json?.materials?.find(m=>m.name===mat.name);
        for(const[slot,required]of[['map',sourceMat?.pbrMetallicRoughness?.baseColorTexture],['normalMap',sourceMat?.normalTexture],['roughnessMap',sourceMat?.pbrMetallicRoughness?.metallicRoughnessTexture]]){
          if(required&&!(mat[slot]?.image?.width>0&&mat[slot]?.image?.height>0))throw new Error(`Undecoded outer park image ${mat.name}/${slot}`);
        }
      }
    });
    model.name='authored-outer-park-environment';model.updateMatrixWorld(true);
    const inverse=model.matrixWorld.clone().invert(),buckets=new Map(),instances=[];
    for(const object of meshes){
      const p=new THREE.Vector3().setFromMatrixPosition(object.matrixWorld),mats=[object.material].flat();
      const key=[object.geometry.uuid,...mats.map(m=>m.uuid),object.castShadow,Math.floor(p.x/48),Math.floor(p.z/48)].join('|');
      const list=buckets.get(key)||[];list.push(object);buckets.set(key,list);
    }
    const matrix=new THREE.Matrix4();
    for(const objects of buckets.values()){
      if(objects.length<2)continue;
      const first=objects[0],instance=new THREE.InstancedMesh(first.geometry,first.material,objects.length);
      instance.name='outer-authored-instances';instance.castShadow=first.castShadow;instance.receiveShadow=true;instance.userData.outer_role=first.userData.outer_role;
      objects.forEach((o,i)=>{instance.setMatrixAt(i,matrix.multiplyMatrices(inverse,o.matrixWorld));o.removeFromParent();});instance.computeBoundingSphere();model.add(instance);instances.push(instance);
    }
    // Low vegetation/cables do not push the third-person camera into the player.
    // Camera box builders must not mistake a whole instanced cell for one wall.
    model.traverse(o=>{if(o.isMesh&&!o.isInstancedMesh&&['fixture','rail'].includes(o.userData.outer_role)&&![o.material].flat().some(m=>m.transparent))occluders.push(o);});
    const removed=[];for(let i=cameraOccluders.length-1;i>=0;i--)if(hooks?.owns?.(cameraOccluders[i]))removed.unshift({object:cameraOccluders.splice(i,1)[0],index:i});
    cameraOccluders.push(...occluders);root.add(model);hooks?.activate?.();let disposed=false;
    return{root:model,manifest,colliders:[],cameraOccluders:occluders,lightMarkers:manifest.lightMarkers||[],
      update(time,night=0){if(disposed)return;const n=Math.max(0,Math.min(1,Number.isFinite(night)?night:0));for(const mat of glow)mat.emissiveIntensity=.1+n*1.15;hooks?.update?.();},
      dispose(){if(disposed)return;disposed=true;model.removeFromParent();hooks?.restore?.();for(let i=cameraOccluders.length-1;i>=0;i--)if(occluders.includes(cameraOccluders[i]))cameraOccluders.splice(i,1);for(const{object,index}of removed)cameraOccluders.splice(Math.min(index,cameraOccluders.length),0,object);instances.forEach(o=>o.dispose());geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());model.clear();pending.delete(root);},
    };
  })().catch(error=>{pending.delete(root);throw error;});pending.set(root,promise);return promise;
}
