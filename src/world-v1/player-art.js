import { createSkeleton, createFirstPersonHands } from '../avatar.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createBroomView } from '../broom-view.js';
import { loadSkeletonArt } from '../skeleton-art.js';
import { loadBroomArt } from '../broom-model.js';
import { createDayVisitor, createDayVisitorBroomView, loadDayVisitorPrototype } from './day-visitor-avatar.js';

const visitorUrl=new URL('../../assets/world-v1/day-visitor/player.glb',import.meta.url).href;

export async function loadPlayerArt({ renderer } = {}) {
  const [visitor] = await Promise.all([
    new GLTFLoader().loadAsync(visitorUrl).then(gltf=>loadDayVisitorPrototype(gltf,renderer)).catch(error=>{
      console.warn('日间游客模型加载失败，使用备用人物。',error);
      return null;
    }),
    loadSkeletonArt({renderer}),
    loadBroomArt({renderer}),
  ]);
  const create=visitor?()=>createDayVisitor(visitor):options=>createSkeleton(options);
  const prototype=create();
  return {
    create,
    createFirstPerson(camera) {
      const hands = visitor ? createDayVisitor(visitor,{camera}) : createFirstPersonHands(camera);
      const broomView = visitor ? createDayVisitorBroomView(camera) : createBroomView(camera);
      const disposeHands = hands.dispose;
      hands.broomView = broomView;
      hands.dispose = () => { broomView.dispose(); disposeHands(); };
      return hands;
    },
    prototype: prototype.group,
    diagnostics: { character: visitor?'日间游客':'Skeleton', broom: 'Blender classroom broom',
      revision: visitor?'day-visitor-preview':'classroom-stable-skeleton', fullAndFirstPersonMatched: true },
  };
}
