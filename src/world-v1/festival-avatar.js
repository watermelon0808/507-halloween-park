import {AnimationMixer, Group, LoopOnce, Quaternion, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {loadModelWithRetry} from './asset-retry.js';
import {FESTIVAL_AVATARS} from './festival-catalog.js';
import {releasePreparedModelParser} from './model-lifetime.js';

const loader = new GLTFLoader();
const loaded = new Map();

function findModel(file) {
  if (!loaded.has(file)) {
    const url = new URL(`../../assets/world-v1/festival-visitors/${file}`, import.meta.url).href;
    loaded.set(file,loadModelWithRetry(loader,url).then(gltf=>{
      releasePreparedModelParser(gltf);
      return gltf;
    }).catch(error=>{loaded.delete(file);throw error;}));
  }
  return loaded.get(file);
}

export function createFestivalAvatar(character) {
  const group=new Group(),fit=new Group(),materials=new Set(),skeletons=new Set(),actions=new Map();
  const {file,height,target}=FESTIVAL_AVATARS[character];
  group.name=character;
  group.userData.eyeHeight=target*.79;
  group.userData.characterType='festival-costume';
  fit.scale.setScalar(target/height);
  group.add(fit);
  let model, mixer, activeClip, disposed=false;

  const wardrobeReady=findModel(file).then(({scene,animations})=>{
    if (disposed) return;
    model=clone(scene);
    model.traverse(node=>{
      if (!node.isMesh) return;
      node.castShadow=node.receiveShadow=true;
      node.material=node.material.clone();
      node.material.userData.wardrobeActorOwned=true;
      materials.add(node.material);
      if(node.isSkinnedMesh)skeletons.add(node.skeleton);
    });
    fit.add(model);
    mixer=new AnimationMixer(model);
    for(const clip of animations)actions.set(clip.name,mixer.clipAction(clip));
    for(const name of ['Idle','Walk','Run','Jump'])if(!actions.has(name))throw new Error(file+' 缺少动作 '+name);
    actions.get('Jump').setLoop(LoopOnce,1).clampWhenFinished=true;
    actions.get('Idle').play();
    activeClip='Idle';
  });

  const handOffsets={left:new Vector3(-.21,target*.45,-.22),right:new Vector3(.21,target*.45,-.22)};
  return {
    group,wardrobeReady,
    get activeClip(){return activeClip;},
    update(dt,{grounded,moving,running,seated,broom}={}){
      if(!mixer)return;
      const targetClip=seated||broom?'Idle':grounded===false?'Jump':moving?(running?'Run':'Walk'):'Idle';
      if(activeClip!==targetClip){
        actions.get(activeClip).fadeOut(.13);
        actions.get(targetClip).reset().setEffectiveWeight(1).fadeIn(.13).play();
        activeClip=targetClip;
      }
      mixer.update(dt);
    },
    getHandPosition(side='right',out=new Vector3()){
      return group.localToWorld(out.copy(handOffsets[side]??handOffsets.right));
    },
    getHandQuaternion(_side='right',out=new Quaternion()){return group.getWorldQuaternion(out);},
    getHandGrip(){return 1;},
    dispose(){
      disposed=true;
      mixer?.stopAllAction();
      if(model)mixer.uncacheRoot(model);
      for(const material of materials)material.dispose();
      for(const skeleton of skeletons)skeleton.dispose();
      group.removeFromParent();
    },
  };
}
