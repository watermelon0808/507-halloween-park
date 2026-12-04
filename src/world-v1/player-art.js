import { createSkeleton, createFirstPersonHands } from '../avatar.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createBroomView } from '../broom-view.js';
import { loadSkeletonArt } from '../skeleton-art.js';
import { loadBroomArt } from '../broom-model.js';
import { createDayVisitor, createDayVisitorBroomView, loadDayVisitorPrototype } from './day-visitor-avatar.js';
import { DAY_VISITOR_ACTION_ASSETS, usesAuthoredBroom } from './day-visitor-profiles.js';
import { isCustomVisitor, normalizeWardrobe } from './wardrobe.js';
import { dressActor } from './wardrobe-art.js';
import { isSlimeAvatar } from './slime-catalog.js';
import { createSlimeAvatar, createSlimeFirstPerson } from './slime-avatar.js';
import { isFestivalAvatar } from './festival-catalog.js';
import { createFestivalAvatar } from './festival-avatar.js';

const visitorUrl=new URL('../../assets/world-v1/day-visitor/player.glb',import.meta.url).href;
const femaleUrl=new URL('../../assets/world-v1/day-visitor/female-player.glb',import.meta.url).href;

export async function loadPlayerArt({ renderer, dayVisitorActionProfile } = {}) {
  const authoredBroom=usesAuthoredBroom(dayVisitorActionProfile);
  const authored=Object.hasOwn(DAY_VISITOR_ACTION_ASSETS,dayVisitorActionProfile);
  const url=authored?new URL('../../'+DAY_VISITOR_ACTION_ASSETS[dayVisitorActionProfile],import.meta.url).href:visitorUrl;
  const [visitor,femaleScene] = await Promise.all([
    new GLTFLoader().loadAsync(url).then(gltf=>{
      const candidate=loadDayVisitorPrototype(gltf,renderer);
      if(authored&&!candidate.authoredActionPhases||authoredBroom&&candidate.broomProfile!==dayVisitorActionProfile)throw new Error('日间游客动作版本不匹配');
      return candidate;
    }).catch(error=>{
      console.warn('日间游客模型加载失败，使用备用人物。',error);
      return null;
    }),
    new GLTFLoader().loadAsync(femaleUrl).then(({scene})=>{
      for(const name of ['VisitorArms','VisitorBody','VisitorFace','VisitorEyes','VisitorBrows','VisitorHair']){
        const node=scene.getObjectByName(name);
        if(!node?.isMesh&&!node?.children.some(child=>child.isSkinnedMesh))throw new Error('女性游客模型缺少 '+name);
      }
      if(scene.userData.visitorBase!=='visitor-female')throw new Error('女性游客模型版本不匹配');
      return scene;
    }).catch(error=>{
      console.warn('女性游客模型加载失败。',error);
      return null;
    }),
    loadSkeletonArt({renderer}),
    loadBroomArt({renderer}),
  ]);
  const femaleVisitor=visitor&&femaleScene?{...visitor,scene:femaleScene}:null;
  const visitorFor=character=>character==='visitor-female'?(femaleVisitor??visitor):visitor;
  const create=(options={})=>{
    const appearance=normalizeWardrobe(options.appearance);
    if(isSlimeAvatar(appearance.character))return createSlimeAvatar(appearance.character);
    if(isFestivalAvatar(appearance.character))return createFestivalAvatar(appearance.character);
    const accent={velvet:0x8f324d,jade:0x358778}[appearance.outfit]??options.accent;
    const guest=isCustomVisitor(appearance.character)?undefined:appearance.character;
    const asset=visitorFor(appearance.character);
    const actor=asset&&appearance.character!=='skeleton'?createDayVisitor(asset,{guest,faceShape:appearance.faceShape}):createSkeleton({...options,accent});
    return dressActor(actor,appearance);
  };
  const prototype=create();
  return {
    create,
    hasVisitor:!!visitor,
    hasFemaleVisitor:!!femaleVisitor,
    createFirstPerson(camera,appearance) {
      const {character,faceShape}=normalizeWardrobe(appearance);
      if(isSlimeAvatar(character)||isFestivalAvatar(character)){
        const hands=createSlimeFirstPerson(camera);
        const broomView=createBroomView(camera),disposeHands=hands.dispose;
        hands.broomView=broomView;
        hands.dispose=()=>{broomView.dispose();disposeHands();};
        return hands;
      }
      const asset=visitorFor(character);
      const useVisitor=asset&&character!=='skeleton';
      const hands = useVisitor ? createDayVisitor(asset,{camera,guest:isCustomVisitor(character)?undefined:character,faceShape}) : createFirstPersonHands(camera);
      hands.guestSkin?.ready.catch(error=>console.warn('第一人称角色加载失败',error));
      const broomView = hands.authoredBroom ? null : useVisitor ? createDayVisitorBroomView(camera) : createBroomView(camera);
      const disposeHands = hands.dispose;
      hands.broomView = broomView;
      hands.dispose = () => { broomView?.dispose(); disposeHands(); };
      return hands;
    },
    prototype: prototype.group,
    diagnostics: { character: visitor?'日间游客':'Skeleton', broom: 'Blender classroom broom',
      revision: visitor?(authored?`day-visitor-${dayVisitorActionProfile}`:'day-visitor-preview'):'classroom-stable-skeleton', fullAndFirstPersonMatched: true },
  };
}
