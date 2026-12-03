import {Box3,Group,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';

const assets=new Map(),loader=new GLTFLoader();
const names=new Set(['raven-mask','foam-blade']);
function source(name){
  if(!assets.has(name))assets.set(name,loader.loadAsync(new URL('../02-角色/配饰/'+name+'.glb',import.meta.url).href)
    .then(gltf=>gltf.scene).catch(error=>{assets.delete(name);throw error;}));
  return assets.get(name);
}

export function createFittings(root){
  const head=root.getObjectByName('head');
  const mount=new Group();mount.name='char001-headwear';
  const center=new Vector3(),eyePoint=new Vector3(),scale=new Vector3();
  let selected='',generation=0;
  async function set(name){
    if(selected===name)return;
    selected=name;
    const request=++generation;
    mount.clear();mount.removeFromParent();
    if(!head||!names.has(name))return;
    try{
      const part=clone(await source(name));
      if(generation!==request)return;
      root.updateMatrixWorld(true);
      const from=new Box3().setFromObject(part,true),character=new Box3().setFromObject(root,true);
      from.getCenter(center);from.getSize(scale);
      const left=root.getObjectByName('eye_l'),right=root.getObjectByName('eye_r');
      if(left&&right){left.getWorldPosition(eyePoint);eyePoint.lerp(right.getWorldPosition(new Vector3()),.5);}
      else eyePoint.copy(head.getWorldPosition(new Vector3())).add(new Vector3(0,.085,.065));
      const mask=name==='raven-mask';
      const size=(mask ? .132 : .179)/Math.max(scale.x,.001);
      part.scale.multiplyScalar(size);
      part.position.addScaledVector(center,-size);
      const target=mask?eyePoint.add(new Vector3(0,-.009,.023)):new Vector3(eyePoint.x,character.max.y+.035,eyePoint.z-.052);
      mount.quaternion.identity();mount.scale.setScalar(1);
      mount.position.copy(root.worldToLocal(target));
      root.add(mount);head.attach(mount);mount.add(part);
    }catch(error){if(generation===request){selected='';console.warn('头饰加载失败',error);}}
  }
  return {set,dispose(){++generation;mount.removeFromParent();mount.clear();}};
}
