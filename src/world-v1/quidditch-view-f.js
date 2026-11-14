import * as THREE from 'three';
import {clone as cloneSkeleton} from 'three/addons/utils/SkeletonUtils.js';
import {getQuidditchFHand} from './quidditch-f.js';

// No meshes, score glyphs, broom or effects are fabricated here. They all come
// from the actual Blender pack. Its sporting bodies derive from the reviewed
// HP source, with lecture props removed and native forearm/grip performances.
export async function loadQuidditchFView({stage,world,onNote=()=>{}}={}){
 const layout=world?.quidditch?.art??world?.['quidditch-f'];if(!layout)return null;
 const id=world.quidditch?.assetId??'quidditch-f',pack=stage.packs?.get(id)??await stage.load(id),source=pack.scene;
 const node=name=>source.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
 const group=new THREE.Group();group.name='quidditch-f-playable';stage.scene.add(group);
 const materialCopies=new Map(),ownedMaterials=new Set();
 function ownMaterials(object){object.traverse(n=>{if(!n.isMesh)return;const own=m=>{if(!materialCopies.has(m)){const c=m.clone();materialCopies.set(m,c);ownedMaterials.add(c);}return materialCopies.get(m);};n.material=Array.isArray(n.material)?n.material.map(own):own(n.material);n.castShadow=true;n.receiveShadow=true;});}
 for(const name of layout.staticNodes){const src=node(name);if(!src)throw new Error('球场缺少源节点：'+name);const copy=src.clone(true);copy.visible=true;ownMaterials(copy);group.add(copy);}
 const quaffle=node('QF_QUAFFLE')?.clone(true),snitch=node('QF_SNITCH')?.clone(true),broom=node('QF_BROOM');
 if(!quaffle||!snitch||!broom)throw new Error('球场必须具有 Blender 球、飞贼与扫帚。');
 for(const prop of[quaffle,snitch]){prop.visible=false;ownMaterials(prop);group.add(prop);}
 const snitchMixer=new THREE.AnimationMixer(snitch);const wing=pack.animations.find(c=>c.name==='qf-snitch-wingbeat');if(wing)snitchMixer.clipAction(wing).play();
 const digitTemplates=Array.from({length:10},(_,i)=>node('QF_DIGIT_'+i));
 if(digitTemplates.some(n=>!n))throw new Error('记分牌缺少 Blender 数字。');
 const glyphs=new Map();let match=null,disposed=false,hp=null,actorsReady=false,lastAt=-Infinity;
 const riders=new Map(),goalNodes=new Map();for(const name of layout.staticNodes){if(name.startsWith('QF_GOAL_'))goalNodes.set(name,group.getObjectByName(name));}
 const lights=[];
 // Four fixed, unshadowed washes keep the long seating galleries and score
 // panel readable. Decorative lanterns stay emissive; never add one light per
 // bulb or per NPC. The light count remains constant across day/night.
 // The integrated park reserves these markers in its existing bounded light
 // pool at boot, avoiding a global shader-variant change on arena arrival.
 // Standalone source reviewers can still use this four-light fallback.
 for(const marker of(stage.sharedLightPool?[]:layout.authoredWashes??[])){
  const light=new THREE.PointLight(marker.color,0,marker.runtimeRange,2);light.position.set(...marker.game);light.userData.nightCandela=marker.runtimeCandela;light.castShadow=false;group.add(light);lights.push(light);
 }
 function text(key,value,position){
  const label=String(value).padStart(3,'0').slice(-3),old=glyphs.get(key);if(old?.value===label)return;
  if(old){group.remove(old.node);}
  const object=new THREE.Group();object.position.copy(position);
  [...label].forEach((d,i)=>{const digit=digitTemplates[Number(d)].clone(true);digit.visible=true;digit.position.set((i-1)*.80,0,0);ownMaterials(digit);object.add(digit);});group.add(object);glyphs.set(key,{value:label,node:object});
 }
 async function loadActors(){
  const actorAsset=layout.actorPoses.runtimeAssetId??layout.actorPoses.assetId;hp=stage.packs?.get(actorAsset)??await stage.load(actorAsset);if(disposed)return;
  const actors=layout.actorPoses.actors;
  for(const team of['amber','violet'])for(let i=0;i<3;i++){
   const index=(team==='amber'?0:3)+i,row=actors.find(r=>r.id===['harry','ron','hermione','luna','mcgonagall','snape'][index]);
   const original=hp.scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(row.characterRoot));if(!original)throw new Error('缺少已审核嘉宾：'+row.id);
   const actor=cloneSkeleton(original);actor.visible=true;actor.position.set(0,0,0);ownMaterials(actor);
   const rig=new THREE.Group();rig.name='quidditch-rider:'+team+'-'+i;rig.visible=false;rig.add(actor);
   const stick=broom.clone(true);stick.visible=true;stick.position.y=(row.broomHeight??.69)-.69;ownMaterials(stick);rig.add(stick);group.add(rig);
   const mixer=new THREE.AnimationMixer(actor),clips=new Map(pack.animations.filter(c=>c.name.startsWith('qf-'+row.id+'-')).map(c=>[c.name.slice(('qf-'+row.id+'-').length),c]));
   if(clips.size!==6)throw new Error('嘉宾缺少六段原生飞行动作：'+row.id);
   riders.set(team+'-'+i,{group:rig,actor,broom:stick,mixer,clips,current:null,clipName:null,castId:row.id,lastTime:0});
  }actorsReady=true;
 }
 const ready=loadActors().catch(e=>{onNote('飞行嘉宾加载失败：'+e.message);throw e;});
 function pose(rider,slot,time,dt){
  let name='flight',age=time;
  const a=slot.action,b=slot.broomAction;
  if(b?.kind==='broom-takeoff'){name='takeoff';age=time-b.startAt;}
  else if(b?.kind==='broom-land'){name='land';const duration=Math.max(.2,b.endAt-b.startAt);age=(time-b.startAt)/duration*1.65;}
  else if(slot.mode==='walk'){name='land';age=1.65;}
  else if(a&&time<a.endAt){name=a.operation==='pass'?'throw':['steal','reach'].includes(a.operation)?'reach':a.operation;age=time-a.startAt;}
  const clip=rider.clips.get(name)??rider.clips.get('flight');
  if(name!==rider.clipName){const next=rider.mixer.clipAction(clip);next.reset().play();next.setLoop(name==='flight'?THREE.LoopRepeat:THREE.LoopOnce,Infinity);next.clampWhenFinished=true;if(rider.current&&next!==rider.current)rider.current.crossFadeTo(next,.12,false);rider.current=next;rider.clipName=name;}
  rider.current.paused=true;rider.current.time=name==='flight'?age%clip.duration:THREE.MathUtils.clamp(age,0,clip.duration);rider.mixer.update(dt);
 }
 function update(dt,time,{quidditch,match:snapshot,player,dayMode='night'}={}){
  if(disposed||!Number.isFinite(time)||time<lastAt)return;lastAt=time;dt=THREE.MathUtils.clamp(dt||0,0,.1);match=quidditch??snapshot??null;
  const p=player?.position??player,near=!p||Math.hypot(p.x+80,p.z+590)<210;group.visible=near;
  if(!near)return;for(const light of lights)light.intensity=dayMode==='night'?light.userData.nightCandela:0;
  if(!match){quaffle.visible=snitch.visible=false;for(const r of riders.values())r.group.visible=false;return;}
  const live=match.status==='running'||match.status==='countdown';quaffle.visible=live;snitch.visible=!!match.snitch?.visible;
  if(quaffle.visible){const owner=match.slots.find(r=>r.id===match.quaffle.ownerId),target=owner?getQuidditchFHand(owner,time):match.quaffle.position;quaffle.position.set(target.x,target.y,target.z);quaffle.rotation.y=time*1.4;}
  if(snitch.visible){const p=match.snitch.position;snitch.position.set(p.x,p.y,p.z);snitch.rotation.y=time*2.2;snitchMixer.update(dt);}
  text('amber',match.scores.amber,new THREE.Vector3(-86,27.7,-631.5));text('violet',match.scores.violet,new THREE.Vector3(-74,27.7,-631.5));text('clock',match.secondsRemaining,new THREE.Vector3(-80,27.7,-631.5));
  for(const slot of match.slots){const rider=riders.get(slot.id);if(!rider)continue;rider.group.visible=slot.npc&&(live||slot.returning);if(!rider.group.visible)continue;
   const target=new THREE.Vector3(slot.position.x,slot.position.y,slot.position.z);if(rider.lastTime===0||target.distanceToSquared(rider.group.position)>225)rider.group.position.copy(target);else rider.group.position.lerp(target,1-Math.exp(-dt*16));
   const yaw=slot.action?.operation==='throw'||slot.action?.operation==='pass'?slot.aimYaw:slot.yaw;let delta=(yaw??0)-rider.group.rotation.y;delta=Math.atan2(Math.sin(delta),Math.cos(delta));rider.group.rotation.y+=delta*(1-Math.exp(-dt*12));
   rider.broom.visible=slot.mode==='fly'||slot.broomAction?.kind==='broom-takeoff';pose(rider,slot,time,dt);rider.lastTime=time;
  }
  for(const goal of match.goals){const n=goalNodes.get('QF_GOAL_'+goal.team.toUpperCase()+'_'+goal.id.at(-1));if(!n)continue;const e=match.log.findLast(e=>e.kind==='goal'&&e.goalId===goal.id),flash=e?Math.max(0,1-(time-e.time)/1.2):0;n.traverse(o=>{if(o.isMesh)for(const m of[o.material].flat())if(m.emissive?.getHex())m.emissiveIntensity=.7+flash*2.3;});}
 }
 function getHandTargets(playerId,time=lastAt){
  const q=match?.slots.find(r=>r.playerId===playerId);if(!q)return null;
  const held=match.quaffle.ownerId===q.id,a=q.action;if(!held&&(!a||time>=a.endAt))return null;
  const hand=getQuidditchFHand(q,time),yaw=q.yaw??0,d=new THREE.Vector3(hand.x-q.position.x,hand.y-q.position.y,hand.z-q.position.z).applyAxisAngle(THREE.Object3D.DEFAULT_UP,-yaw);
  return{right:d};
 }
 function getHandWorldTargets(playerId,time=lastAt){const q=match?.slots.find(r=>r.playerId===playerId);if(!q)return null;const held=match.quaffle.ownerId===q.id;if(!held&&(!q.action||time>=q.action.endAt))return null;const hand=getQuidditchFHand(q,time);return{right:new THREE.Vector3(hand.x,hand.y,hand.z)};}
 async function prewarm(){
  await ready;if(disposed||!stage.renderer?.compileAsync)return false;
  const visibility=[group,quaffle,snitch,...[...riders.values()].map(r=>r.group)].map(n=>[n,n.visible]);
  const intensities=lights.map(light=>light.intensity);
  let restored=false;const restore=()=>{if(restored)return;restored=true;for(const[n,visible]of visibility)n.visible=visible;lights.forEach((light,i)=>light.intensity=intensities[i]);};
  try{
   for(const[n]of visibility)n.visible=true;
   for(const light of lights)light.intensity=light.userData.nightCandela;
   const textures=new Set();for(const material of ownedMaterials)for(const channel of['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap'])if(material[channel])textures.add(material[channel]);
   for(const texture of textures)stage.renderer.initTexture?.(texture);
   const compiling=stage.renderer.compileAsync(group,stage.camera,stage.scene);
   // compileAsync gathers programs synchronously; visibility need not remain
   // changed while the GPU compiles. Restore before yielding to the next RAF.
   restore();await compiling;return true;
  }finally{restore();}
 }
 return{group,ready,prewarm,update,getHandTargets,getHandWorldTargets,get actorsReady(){return actorsReady;},dispose(){if(disposed)return;disposed=true;for(const r of riders.values()){r.mixer.stopAllAction();r.mixer.uncacheRoot(r.actor);}snitchMixer.stopAllAction();snitchMixer.uncacheRoot(snitch);group.removeFromParent();for(const m of ownedMaterials)m.dispose();}};
}
