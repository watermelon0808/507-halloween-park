import {AnimationMixer, Group, MathUtils, Object3D, Quaternion, Sphere, Vector3} from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {getActionPose, isActionBusy, RIDE_HAND_TARGETS} from '../action-rules.js';
import {createBroomModel} from '../broom-model.js';
import {createBroomView} from '../broom-view.js';
import {createTwoBoneIK} from './humanoid-ik.js';

const clipNames = ['idle','walk','run','jump','cast','mount','land','broom','sit','swim','wave'];
const sides = [['left','L',-1],['right','R',1]];
const acrossPalm = new Vector3(1,0,0);
const clamp = value => MathUtils.clamp(value,0,1);
const progress = (time,from,to) => clamp((time-from)/Math.max(.001,to-from));

function selectClip({action,time,broom,seated,mode,wave,moving,running},pose,busy,firstPerson){
 const phase = busy ? progress(time,action.startAt,action.endAt) : 0;
 if(busy&&action.kind==='broom-takeoff')return ['mount',.85*progress(time,action.startAt,action.effectAt)+.15*progress(time,action.effectAt,action.endAt)];
 if(busy&&action.kind==='broom-land')return ['land',.18*progress(time,action.startAt,action.effectAt)+.82*progress(time,action.effectAt,action.endAt)];
 if(pose.ride&&pose.ride.phase!=='pending'&&(pose.ride.kind==='ride-leave'||pose.ride.seatBlend>.01))return ['sit',null,pose.ride.seatBlend];
 if(seated)return ['sit'];
 if(broom)return ['broom'];
 if(mode==='swim'||mode==='dive')return ['swim'];
 if(busy&&action.kind==='jump')return ['jump',phase];
 if(busy&&action.kind.startsWith('element-')&&(!moving||firstPerson))return ['cast',phase];
 if(wave)return ['wave'];
 if(moving)return [running?'run':'walk'];
 return ['idle'];
}

export function loadDayVisitorPrototype({scene,animations},renderer){
 const clips=new Map(animations.map(clip=>[clip.name,clip]));
 if(clipNames.some(name=>!clips.has(name)))throw new Error('日间游客动作包不完整');
 for(const name of ['VisitorArms','VisitorBody']) {
  const mesh=scene.getObjectByName(name);
  if(!mesh?.isSkinnedMesh||!mesh.material.map?.image?.width)throw new Error('日间游客网格或贴图不完整');
  mesh.boundingSphere=new Sphere(new Vector3(0,.88,0),1.45);
  for(const value of Object.values(mesh.material))if(value?.isTexture)
   value.anisotropy=Math.min(8,renderer?.capabilities?.getMaxAnisotropy()??1);
 }
 return {scene,clips};
}

export function createDayVisitorBroomView(camera){
 const view=createBroomView(camera);
 view.root.getObjectByName('skeleton-broom').position.z+=.30;
 return view;
}

export function createDayVisitor(asset,{camera}={}){
 const firstPerson=!!camera,group=new Group(),body=new Group(),model=clone(asset.scene);
 group.name=firstPerson?'day-visitor-first-person-hands':'day-visitor-player';
 group.userData.characterType='day-visitor';
 group.userData.eyeHeight=1.65;
 group.add(body);
 body.add(model);
 model.rotation.y=Math.PI;
 const skeletons=new Set();
 model.traverse(node=>{
  if(!node.isSkinnedMesh)return;
  skeletons.add(node.skeleton);
  node.castShadow=!firstPerson;
  node.receiveShadow=true;
  node.visible=!firstPerson||node.name==='VisitorArms';
 });
 if(firstPerson){
  body.position.set(0,-1.61,-.19);
  camera.add(group);
  group.visible=false;
 }
 const bone=(name)=>{
  const result=model.getObjectByName(name);
  if(!result?.isBone)throw new Error('日间游客缺少骨骼 '+name);
  return result;
 };
 const broom=firstPerson?null:createBroomModel();
 if(broom){
  broom.position.y=.884;
  broom.position.z=.12;
  broom.visible=false;
  group.add(broom);
 }
 const hands={};
 for(const [side,suffix,sign] of sides){
  const upperArm=bone('UpperArm_'+suffix),lower=bone('ForeArm_'+suffix),end=bone('Hand_'+suffix);
  const palm=new Object3D();
  palm.name='day-visitor-palm-'+side;
  palm.position.set(0,.058,.004);
  end.add(palm);
  hands[side]={palm,end,sign,ik:createTwoBoneIK({root:group,upper:upperArm,lower,end,effector:palm}),
   broomGrip:broom?.getObjectByName('broom-grip-'+side),weight:0,target:new Vector3(),
   grip:0,axis:new Vector3(),hasAxis:false};
 }
 const mixer=new AnimationMixer(model);
 const slots=new Map(Array.from(asset.clips,([name,clip])=>[name,{
  name,clip,action:mixer.clipAction(clip),weight:0,clock:0,started:false
 }]));
 const local=new Vector3(),goal=new Vector3(),worldAxis=new Vector3(),pole=new Vector3();
 const rootRotation=new Quaternion(),inverse=new Quaternion(),wrist=new Quaternion(),turn=new Quaternion();
 let activeClip='',gaitClock=0,started=false,flight=0,bank=0,visibleAmount=0;

 function applyClips(options,pose,busy,dt){
  const [name,phase,seatBlend]=selectClip(options,pose,busy,firstPerson);
  const fade=started?1-Math.exp(-dt*26):1;
  const seatedFraction=seatBlend??1;
  gaitClock+=dt*(options.running?1.62:1.55);
  for(const slot of slots.values()){
   const expected=slot.name===name?seatedFraction:seatBlend!=null&&slot.name==='idle'?1-seatedFraction:0;
   slot.weight+=(expected-slot.weight)*fade;
   if(slot.weight<.0005){
    if(slot.started){slot.action.stop();slot.started=false;}
    continue;
   }
   if(!slot.started){
    slot.action.play();
    slot.action.paused=true;
    slot.started=true;
   }
   if(slot.name===name&&phase!=null)slot.clock=Math.min(slot.clip.duration-.0001,phase*slot.clip.duration);
   else if(slot.name==='walk'||slot.name==='run')slot.clock=gaitClock%1*slot.clip.duration;
   else if(slot.name!=='sit'&&(!['jump','mount','land','cast'].includes(slot.name)||slot.name===name))
    slot.clock=(slot.clock+dt)%slot.clip.duration;
   slot.action.time=slot.clock;
   slot.action.setEffectiveWeight(slot.weight);
  }
  activeClip=name;
  started=true;
  mixer.update(0);
 }

 function update(dt,options={}){
  const delta=Math.max(0,Math.min(Number.isFinite(dt)?dt:0,.1)),time=options.time??0;
  let action=options.action;
  if(firstPerson&&action?.kind==='contact'&&Array.isArray(action.contactPoint)){
   local.fromArray(action.contactPoint).sub(body.position);
   action={...action,contactPoint:local.toArray()};
  }
  const pose=getActionPose(action,time),busy=isActionBusy(action,time),actionBroom=busy&&action.kind.startsWith('broom-');
  const smoothing=1-Math.exp(-delta*20),riding=!!options.broom&&!options.seated&&!pose.ride;
  const swimming=options.mode==='swim'||options.mode==='dive';
  if(firstPerson){
   const visible=options.active&&(busy||riding||options.seated||swimming||options.handTargets);
   visibleAmount=options.active?visibleAmount+(Number(!!visible)-visibleAmount)*smoothing:0;
   group.visible=!!visible||visibleAmount>.015;
   if(!group.visible)return;
  }
  applyClips({...options,action,time},pose,busy,delta);
  flight=options.seated||pose.ride?0:actionBroom?pose.mount:flight+(Number(riding)-flight)*smoothing;
  bank+=(MathUtils.clamp(options.flightBank??0,-1,1)*flight-bank)*smoothing;
  if(firstPerson){
   body.position.y=-1.61-.09*flight;
   body.position.z=-.19-.13*flight;
  }
  if(broom){
   const amount=actionBroom&&action.kind==='broom-takeoff'?MathUtils.smoothstep(time,action.startAt,action.startAt+.45):actionBroom?pose.mount:1;
   broom.visible=(actionBroom||riding||flight>.015)&&amount>.003;
   broom.position.y=.884+Math.sin(time*2.3)*.013*flight;
   broom.rotation.z=bank*.12;
   body.rotation.z=broom.rotation.z;
   body.position.y=broom.position.y-.884;
   broom.scale.setScalar(Math.max(.001,amount));
  }
  group.getWorldQuaternion(rootRotation);
  inverse.copy(rootRotation).invert();
  for(const [side] of sides){
   const hand=hands[side],explicit=options.handTargets?.[side];
   const castHand=busy&&action.kind.startsWith('element-')&&pose[side]&&(side==='right'||action.kind==='element-water');
   const actionTarget=pose[side]&&(!actionBroom||firstPerson);
   let weight=0,axis=null;
   if(explicit&&!(riding&&castHand)){
    local.set(explicit.x??explicit[0],explicit.y??explicit[1],explicit.z??explicit[2]);
    goal.copy(group.localToWorld(local));
    axis=options.gripAxis?.isVector3?options.gripAxis:options.gripAxis?.[side];
    weight=(options.handWeight??1)*(pose.ride?.handWeight??1);
   }else if(castHand||actionTarget&&!riding){
    goal.copy(body.localToWorld(local.fromArray(pose[side])));
    weight=pose.ride?.handWeight??pose.weight;
   }else if(hand.broomGrip&&broom.visible&&flight>.025){
    hand.broomGrip.getWorldPosition(goal);
    broom.getWorldDirection(worldAxis);
    axis=worldAxis;
    weight=flight;
   }else if(firstPerson&&options.seated){
    goal.copy(body.localToWorld(local.fromArray(RIDE_HAND_TARGETS[side])));
    weight=.9;
   }
   if(weight>0){
    hand.target.copy(goal);
    hand.hasAxis=!!axis?.isVector3&&axis.lengthSq()>1e-8;
    if(hand.hasAxis)hand.axis.copy(axis).normalize();
   }
   hand.weight+=(weight-hand.weight)*smoothing;
   const grip=typeof options.handGrip==='number'?options.handGrip:(options.handGrip?.[side]??(riding?.9:options.seated?.2:castHand?.75:0));
   hand.grip+=(grip-hand.grip)*smoothing;
   if(hand.weight<.001)continue;
   let endRotation;
   if(hand.hasAxis){
    hand.end.getWorldQuaternion(wrist);
    local.copy(acrossPalm).applyQuaternion(wrist);
    worldAxis.copy(hand.axis);
    if(local.dot(worldAxis)<0)worldAxis.negate();
    endRotation=wrist.premultiply(turn.setFromUnitVectors(local,worldAxis)).premultiply(inverse).normalize();
   }
   pole.set(hand.sign*.56,-.48,.57).applyQuaternion(rootRotation);
   hand.ik.solve({target:hand.target,pole,endRotation,weight:clamp(hand.weight)});
  }
 }

 if(!firstPerson)update(0);
 return {
  group,update,
  getHandPosition(side='right',out=new Vector3()){return hands[side]?.palm.getWorldPosition(out)??null;},
  getHandQuaternion(side='right',out=new Quaternion()){return hands[side]?.palm.getWorldQuaternion(out)??null;},
  getHandGrip(side='right'){return hands[side]?.grip??0;},
  get activeClip(){return activeClip;},
  dispose(){
   mixer.stopAllAction();
   mixer.uncacheRoot(model);
   for(const skeleton of skeletons)skeleton.dispose();
   group.removeFromParent();
  },
 };
}
