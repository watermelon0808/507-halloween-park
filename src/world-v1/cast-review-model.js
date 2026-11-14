import * as THREE from 'three';
import {clone as cloneSkeleton} from 'three/addons/utils/SkeletonUtils.js';
const ROLES=['idle','walk','greet','parade'];

export function measureReviewActor(actor){
 actor.updateWorldMatrix(true,true);let meshes=0;actor.traverse(n=>{if(n.isMesh){meshes++;if(n.isSkinnedMesh)n.skeleton.update();}});
 const bounds=new THREE.Box3().setFromObject(actor,true),size=bounds.getSize(new THREE.Vector3());
 if(!meshes||bounds.isEmpty()||![...bounds.min,...bounds.max].every(Number.isFinite)||size.length()<.01)throw new Error('角色没有可审阅的实体网格');
 return{bounds,size,meshes};
}
export function cloneReviewCharacter(gltf,definition){
 const art=definition.art??definition,template=gltf.scene.getObjectByName(art.characterRoot);
 if(!template)throw new Error('角色根节点缺失：'+definition.id);
 template.updateWorldMatrix(true,true);const actor=cloneSkeleton(template);
 // Preserve the authored world transform and handedness, even when a pack
 // has a transformed ancestor. Framing only translates a separate stage.
 actor.matrix.copy(template.matrixWorld);actor.matrix.decompose(actor.position,actor.quaternion,actor.scale);actor.visible=true;
 const clips={};for(const role of ROLES){const name=art.clips?.[role]??definition.clips?.[role],clip=gltf.animations.find(c=>c.name===name);if(!clip?.tracks?.length)throw new Error('原生动作缺失：'+role+' / '+definition.id);for(const t of clip.tracks){const target=THREE.PropertyBinding.parseTrackName(t.name).nodeName;if(target&&target!==actor.name&&!actor.getObjectByName(target))throw new Error('动作骨架不在独立角色中：'+target);}clips[role]=clip;}
 actor.traverse(n=>{if(n.isMesh){n.castShadow=true;n.receiveShadow=true;if(n.isSkinnedMesh){n.frustumCulled=false;for(const bone of n.skeleton.bones)if(!actor.getObjectById(bone.id))throw new Error('骨架克隆缺少角色内的骨骼：'+n.name);}}});
 return{actor,clips,...measureReviewActor(actor)};
}
export function frameReviewCamera(camera,controls,bounds,aspect){
 const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3()),radius=Math.max(.1,size.length()*.5),halfFov=THREE.MathUtils.degToRad(camera.fov*.5),view=new THREE.Vector3(...(size.z>size.x*2&&size.z>size.y*2?[1,.22,-.55]:[.28,.12,-1])).normalize(),right=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),view).normalize(),up=new THREE.Vector3().crossVectors(view,right),tanY=Math.tan(halfFov),tanX=tanY*aspect;let distance=.2;
 // Fit the actual box in this view's horizontal and vertical frusta. A sphere
 // fit wasted most of a wide viewport for a long dragon or a small animal.
 for(const x of[bounds.min.x,bounds.max.x])for(const y of[bounds.min.y,bounds.max.y])for(const z of[bounds.min.z,bounds.max.z]){const p=new THREE.Vector3(x,y,z).sub(center);distance=Math.max(distance,p.dot(view)+1.16*Math.max(Math.abs(p.dot(right))/tanX,Math.abs(p.dot(up))/tanY)+radius*.025);}
 controls.target.copy(center);camera.position.copy(center).addScaledVector(view,distance);camera.near=Math.max(.005,radius/150);camera.far=Math.max(100,distance+radius*20);camera.updateProjectionMatrix();controls.minDistance=radius*.45;controls.maxDistance=Math.max(distance*6,radius*8);controls.update();
 return{size,center,radius,distance};
}
export function transitionReviewAction(mixer,previous,clip,{loop=true,restart=false,fade=.18}={}){
 const next=mixer.clipAction(clip);
 if(previous===next&&restart)next.reset();
 else if(previous!==next){next.reset();if(previous)next.crossFadeFrom(previous,fade,false);}
 next.setLoop(loop?THREE.LoopRepeat:THREE.LoopOnce,Infinity);next.clampWhenFinished=true;next.enabled=true;next.play();return next;
}
export function disposeReviewActor(actor){
 // SkeletonUtils creates private Skeleton instances. Mesh geometry, source
 // materials and textures remain owned by the reusable asset pack cache.
 const skeletons=new Set();actor?.traverse(n=>{if(n.isSkinnedMesh)skeletons.add(n.skeleton);});for(const skeleton of skeletons)skeleton.dispose();actor?.removeFromParent();
}
