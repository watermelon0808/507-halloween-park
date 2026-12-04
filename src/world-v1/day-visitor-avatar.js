import {AnimationMixer, Group, MathUtils, Object3D, Quaternion, Sphere, Vector3} from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {getActionPose, isActionBusy, RIDE_HAND_TARGETS} from '../action-rules.js';
import {createBroomModel} from '../broom-model.js';
import {createBroomView} from '../broom-view.js';
import {createTwoBoneIK} from './humanoid-ik.js';
import {castUsesHand,createDayVisitorCastLayer} from './day-visitor-cast.js';
import {createDayVisitorHandVolumeUpdate} from './day-visitor-hand-volume.js';
import {correctDayVisitorJumpArms,createVisitorWorldJump} from './day-visitor-jump-correction.js';
import {createVisitorFootwork} from './day-visitor-footwork.js';
import {dayVisitorJumpPhase,matchDayVisitorGaitToTravel,movingDayVisitorJumpWeight,VISITOR_RUN_STRIDE,VISITOR_RUN_SUPPORT,VISITOR_WALK_STRIDE,VISITOR_WALK_SUPPORT} from './day-visitor-gait.js';
import {createBroomCastClearance,dayVisitorBroomTransition,loadDayVisitorBroomMotion,VISITOR_BROOM_MOTION_NODE} from './day-visitor-broom.js';
import {createDayVisitorBroomViewArms} from './day-visitor-broom-view-arms.js';
import {usesAuthoredBroom} from './day-visitor-profiles.js';
import {createGuestSkin} from './guest-avatar.js';
import {createVisitorFace} from './visitor-face-geometry.js';

const clipNames = ['idle','walk','run','jump','cast','mount','land','broom','sit','swim','wave'];
const sides = [['left','L',-1],['right','R',1]];
const acrossPalm = new Vector3(1,0,0);
const clamp = value => MathUtils.clamp(value,0,1);
const progress = (time,from,to) => clamp((time-from)/Math.max(.001,to-from));

function selectClip({action,time,broom,seated,mode,wave,moving,running,broomTransition},pose,busy){
 const phase = busy ? progress(time,action.startAt,action.endAt) : 0;
 if(broomTransition)return [broomTransition.name,broomTransition.phase];
 if(busy&&action.kind==='broom-takeoff')return ['mount',.85*progress(time,action.startAt,action.effectAt)+.15*progress(time,action.effectAt,action.endAt)];
 if(busy&&action.kind==='broom-land')return ['land',.18*progress(time,action.startAt,action.effectAt)+.82*progress(time,action.effectAt,action.endAt)];
 if(pose.ride&&pose.ride.phase!=='pending'&&(pose.ride.kind==='ride-leave'||pose.ride.seatBlend>.01))return ['sit',null,pose.ride.seatBlend];
 if(seated)return ['sit'];
 if(broom)return ['broom'];
 if(mode==='swim'||mode==='dive')return ['swim'];
 if(busy&&action.kind==='jump')return ['jump',phase];
 if(wave)return ['wave'];
 if(moving)return [running?'run':'walk'];
 return ['idle'];
}

export function loadDayVisitorPrototype({scene,animations},renderer){
 const clips=new Map(animations.map(clip=>[clip.name,clip]));
 if(clipNames.some(name=>!clips.has(name)))throw new Error('日间游客动作包不完整');
 clips.set('run',matchDayVisitorGaitToTravel(clips.get('run'),VISITOR_RUN_SUPPORT));
 clips.set('walk',matchDayVisitorGaitToTravel(clips.get('walk'),VISITOR_WALK_SUPPORT));
 let authoredActionPhases=false,broomProfile;
 scene.traverse(node=>{
  if(node.userData.dayVisitorActionProfile==='reference-01')authoredActionPhases=true;
  const profile=node.userData.dayVisitorBroomProfile;
  if(usesAuthoredBroom(profile))broomProfile=profile;
 });
 if(broomProfile==='reference-03')correctDayVisitorJumpArms(clips.get('jump'));
 const firstPersonJump=clips.get('jump');
 clips.set('jump',createVisitorWorldJump(firstPersonJump,authoredActionPhases));
 const authoredBroom=broomProfile?loadDayVisitorBroomMotion(scene,clips):null;
 for(const name of ['VisitorArms','VisitorBody']) {
  const mesh=scene.getObjectByName(name);
  if(!mesh?.isSkinnedMesh||!mesh.material.map?.image?.width)throw new Error('日间游客网格或贴图不完整');
  mesh.boundingSphere=new Sphere(new Vector3(0,.88,0),1.45);
  for(const value of Object.values(mesh.material))if(value?.isTexture)
   value.anisotropy=Math.min(8,renderer?.capabilities?.getMaxAnisotropy()??1);
 }
 return {scene,clips,firstPersonJump,authoredActionPhases,authoredBroom,broomProfile};
}

export function createDayVisitorBroomView(camera){
 const view=createBroomView(camera);
 view.root.getObjectByName('skeleton-broom').position.z+=.30;
 return view;
}

export function createDayVisitor(asset,{camera,guest,loadGuest,faceShape}={}){
 const firstPerson=!!camera,group=new Group(),body=new Group(),model=clone(asset.scene);
 const female=asset.scene.userData.visitorBase==='visitor-female';
 group.name=firstPerson?'day-visitor-first-person-hands':'day-visitor-player';
 group.userData.characterType='day-visitor';
 group.userData.visitorBase=female?'visitor-female':'visitor';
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
 const broomMotion=asset.authoredBroom?model.getObjectByName(VISITOR_BROOM_MOTION_NODE):null;
 const broom=firstPerson&&!broomMotion?null:createBroomModel();
 const broomParent=broomMotion?.parent??group;
 if(broom){
  if(broomMotion){
   // Use the airborne pose as the mixer's rest value so the first landing
   // keys cannot blend the visible broom toward a stowed export transform.
   broomMotion.position.copy(asset.authoredBroom.steadyPosition);
   broomMotion.quaternion.copy(asset.authoredBroom.steadyRotation);
   broom.position.copy(broomMotion.position);
   broom.quaternion.copy(broomMotion.quaternion);
  }else broom.position.set(0,.884,.12);
  broom.visible=false;
  broomParent.add(broom);
  if(firstPerson)broom.traverse(part=>{part.castShadow=false;});
 }
 const hands={};
 for(const [side,suffix,sign] of sides){
  const upperArm=bone('UpperArm_'+suffix),lower=bone('ForeArm_'+suffix),end=bone('Hand_'+suffix);
  const palm=new Object3D();
  palm.name='day-visitor-palm-'+side;
  palm.position.set(0,.058,.004);
  end.add(palm);
  hands[side]={palm,upper:upperArm,lower,end,sign,ik:createTwoBoneIK({root:group,upper:upperArm,lower,end,effector:palm}),
   ikJoints:[upperArm,lower,end],ikBase:[new Quaternion(),new Quaternion(),new Quaternion()],ikApplied:false,
   broomGrip:broom?.getObjectByName('broom-grip-'+side),weight:0,releaseTarget:new Vector3(),
   grip:0,axis:new Vector3(),hasAxis:false};
 }
 const faceControls=[];
 if(!guest){
  faceControls.push(createVisitorFace(model.getObjectByName(firstPerson?'VisitorArms':'VisitorBody'),faceShape,{handsOnly:firstPerson||female}));
  if(female&&!firstPerson){
   for(const [name,palette] of [['VisitorFace','skin'],['VisitorEyes','geometry-only'],['VisitorBrows','geometry-only'],['VisitorHair','hair']]){
    model.getObjectByName(name).traverse(mesh=>{
     if(!mesh.isSkinnedMesh)return;
     const finish=palette==='skin'&&!mesh.material.name.endsWith('skin')?'detail':palette;
     faceControls.push(createVisitorFace(mesh,faceShape,{handsOnly:finish==='hair',palette:finish}));
    });
   }
  }
 }
 const broomViewArms=firstPerson&&broomMotion?createDayVisitorBroomViewArms(model.getObjectByName('VisitorArms'),group,hands):null;
 const guestSkin=guest?createGuestSkin(guest,model,{firstPerson,load:loadGuest}):null;
 const broomCastClearance=broomMotion?createBroomCastClearance(hands.right,broom):null;
 const mixer=new AnimationMixer(model);
 const slots=new Map(Array.from(asset.clips).filter(([name])=>name!=='cast').map(([name,worldClip])=>{
  const clip=firstPerson&&name==='jump'?(asset.firstPersonJump??worldClip):worldClip;
  return [name,{name,clip,action:mixer.clipAction(clip),weight:0,clock:0,started:false}];
 }));
 const castLayer=createDayVisitorCastLayer(model,group,asset.clips.get('cast'),asset.authoredActionPhases);
 const updateHandVolume=createDayVisitorHandVolumeUpdate(model);
 const footwork=!firstPerson&&asset.authoredActionPhases?createVisitorFootwork(model,group):null;
 const local=new Vector3(),goal=new Vector3(),worldAxis=new Vector3(),pole=new Vector3();
 const rootRotation=new Quaternion(),inverse=new Quaternion(),wrist=new Quaternion(),turn=new Quaternion();
 let activeClip='',gaitClock=0,started=false,flight=0,bank=0,visibleAmount=0,showingBroomArms=false;

 function applyClips(options,pose,busy,dt){
  const [name,phase,seatBlend]=selectClip(options,pose,busy);
  // The mesh and its shaft must sample one authored pose throughout contact.
  // Hidden first-person hands have no evolving mixer history to blend from.
  const ridingClip=name==='broom'&&!!asset.authoredBroom;
  const gripLocked=ridingClip||options.broomTransition?.visible;
  const fade=started?1-Math.exp(-dt*26):1;
  const seatedFraction=seatBlend??1;
  const jump=name==='jump'?options.action:null;
  const movingJump=jump&&options.moving&&!firstPerson;
  const base=movingJump?(options.running?'run':'walk'):name;
  const jumpWeight=movingJump?movingDayVisitorJumpWeight(options.time,jump,options.grounded):1;
  const stride=options.running?VISITOR_RUN_STRIDE:VISITOR_WALK_STRIDE;
  const moving=base==='run'||base==='walk';
  const distance=options.moveDistance??dt*(options.running?8:3.8);
  if(moving)gaitClock+=distance/stride;
  if(movingJump&&jumpWeight>.998&&dt>0&&moving){
   // Synchronize the upcoming contact while most of the gait is still hidden
   // by the airborne pose, then keep the same gait clock after landing.
   const remaining=Math.max(0,jump.recoverAt-options.time)*distance/(dt*stride);
   gaitClock=Math.round((gaitClock+remaining)*2)/2-remaining;
  }
  gaitClock=MathUtils.euclideanModulo(gaitClock,1);
  for(const slot of slots.values()){
   let expected=slot.name===base?seatedFraction:seatBlend!=null&&slot.name==='idle'?1-seatedFraction:0;
   if(movingJump)expected=slot.name==='jump'?jumpWeight:slot.name===base?1-jumpWeight:0;
   if(gripLocked||movingJump&&(slot.name===base||slot.name==='jump'))slot.weight=expected;
   else slot.weight+=(expected-slot.weight)*fade;
   if(slot.weight<.0005){
    if(slot.started){slot.action.stop();slot.started=false;}
    continue;
   }
   if(!slot.started){
    slot.action.play();
    slot.action.paused=true;
    slot.started=true;
   }
   if(slot.name==='broom'&&ridingClip)slot.clock=MathUtils.euclideanModulo(options.time,slot.clip.duration);
   else if(slot.name==='jump'&&jump)slot.clock=Math.min(slot.clip.duration-.0001,
    dayVisitorJumpPhase(options.time,jump,asset.authoredActionPhases)*slot.clip.duration);
   else if(slot.name===name&&phase!=null)slot.clock=Math.min(slot.clip.duration-.0001,phase*slot.clip.duration);
   else if(slot.name==='walk'||slot.name==='run')slot.clock=gaitClock*slot.clip.duration;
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
  const broomTransition=actionBroom&&asset.authoredBroom?dayVisitorBroomTransition(asset.authoredBroom,action,time):null;
  const smoothing=1-Math.exp(-delta*20),riding=!!options.broom&&!options.seated&&!pose.ride;
  const swimming=options.mode==='swim'||options.mode==='dive';
  const viewJump=firstPerson&&busy&&action.kind==='jump'&&!riding&&!options.seated&&!swimming;
  // The full-body jump keeps its arm swing, but the camera-mounted copy needs
  // clearance in front of the lens. Keep explicit prop contacts aligned.
  const jumpFrame=viewJump&&!options.handTargets?.left&&!options.handTargets?.right
   ? MathUtils.smoothstep(time,action.startAt,action.effectAt)*(1-MathUtils.smoothstep(time,action.recoverAt,action.endAt))
   : 0;
  if(firstPerson){
   const visible=options.active&&(busy||riding||options.seated||swimming||options.handTargets);
   visibleAmount=options.active?visibleAmount+(Number(!!visible)-visibleAmount)*smoothing:0;
   group.visible=!!visible||!showingBroomArms&&visibleAmount>.015;
   if(!group.visible)return;
   showingBroomArms=!!broomViewArms&&(actionBroom||riding);
  }
  const casting=busy&&action.kind.startsWith('element-')&&!options.seated;
  // Three skips writing unchanged clip samples. Start each grip solve from the
  // animated pose even when a key is held across several rendered frames.
  for(const [side] of sides){
   const hand=hands[side];
   if(!hand.ikApplied)continue;
   hand.ikJoints.forEach((joint,i)=>joint.quaternion.copy(hand.ikBase[i]));
   hand.ikApplied=false;
  }
  castLayer.restore();
  footwork?.restore();
  applyClips({...options,action,time,broomTransition},pose,busy,delta);
  flight=options.seated||pose.ride?0:actionBroom?pose.mount:flight+(Number(riding)-flight)*smoothing;
  bank+=(MathUtils.clamp(options.flightBank??0,-1,1)*flight-bank)*smoothing;
  if(firstPerson){
   let framing=flight,contactLift=0;
   if(broomTransition){
    const profile=asset.authoredBroom,phase=broomTransition.phase;
    const gripView=broomTransition.name==='mount'
     ? MathUtils.smoothstep(phase,profile.mountVisiblePhase,profile.mountLiftPhase*.66)
     : 1-MathUtils.smoothstep(phase,profile.landDismountPhase,profile.landHiddenPhase);
    framing=Math.max(framing,gripView);
    if(broomTransition.name==='land')contactLift=.22*gripView*MathUtils.smoothstep(phase,profile.landContactPhase*.35,profile.landContactPhase);
   }
   body.position.x=broomMotion ? .19*framing : 0;
   body.position.y=-1.61+(broomMotion ? .395 : -.09)*framing+contactLift-.20*jumpFrame;
   body.position.z=-.19-(broomMotion ? .38 : .13)*framing-.18*jumpFrame;
  }
  if(broomMotion){
   const bob=Math.sin(time*2.3)*.013*flight;
   body.position.y=firstPerson?body.position.y+bob:bob;
   body.rotation.set(0,0,bank*.12);
   const parent=broomTransition?broomMotion:broomParent;
   if(broom.parent!==parent){
    parent.add(broom);
    if(broomTransition){broom.position.set(0,0,0);broom.quaternion.identity();}
    else{broom.position.copy(asset.authoredBroom.steadyPosition);broom.quaternion.copy(asset.authoredBroom.steadyRotation);}
   }
   broom.visible=broomTransition?broomTransition.visible:riding;
  }else if(broom){
   const amount=actionBroom&&action.kind==='broom-takeoff'?MathUtils.smoothstep(time,action.startAt,action.startAt+.45):actionBroom?pose.mount:1;
   broom.visible=(actionBroom||riding||flight>.015)&&amount>.003;
   broom.position.y=.884+Math.sin(time*2.3)*.013*flight;
   broom.rotation.z=bank*.12;
   body.rotation.z=broom.rotation.z;
   body.position.y=broom.position.y-.884;
   broom.scale.setScalar(Math.max(.001,amount));
  }
  if(showingBroomArms)broomViewArms.pose(body,broom);
  else broomViewArms?.reset();
  footwork?.update({action:busy?action:null,time,moving:!!options.moving,running:!!options.running,
   grounded:options.grounded??true,phase:gaitClock,groundPose:activeClip==='idle'||activeClip==='walk'||activeClip==='run'||activeClip==='jump'});
  if(riding&&casting)broomCastClearance?.capture();
  const castAnimating=casting&&castLayer.apply(action,time,pose.weight,delta,options.moving,riding);
  if(riding&&castAnimating)broomCastClearance?.apply();
  if(castAnimating&&!options.moving&&!riding&&!swimming)activeClip='cast';
  group.getWorldQuaternion(rootRotation);
  inverse.copy(rootRotation).invert();
  for(const [side] of sides){
   const hand=hands[side],explicit=options.handTargets?.[side];
   const castHand=castAnimating&&castUsesHand(action,side,riding);
   if(castHand||broomTransition||broomMotion&&riding){
    hand.weight=0;hand.hasAxis=false;
    hand.grip+=((castHand ? .75 : .9*flight)-hand.grip)*smoothing;
    continue;
   }
   const animatedJump=busy&&action.kind==='jump'&&(!firstPerson||asset.authoredActionPhases);
   const actionTarget=!casting&&!animatedJump&&pose[side]&&(!actionBroom||firstPerson);
   let weight=0,axis=null;
   if(explicit){
    local.set(explicit.x??explicit[0],explicit.y??explicit[1],explicit.z??explicit[2]);
    goal.copy(group.localToWorld(local));
    axis=options.gripAxis?.isVector3?options.gripAxis:options.gripAxis?.[side];
    weight=(options.handWeight??1)*(pose.ride?.handWeight??1);
   }else if(actionTarget&&!riding){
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
    group.worldToLocal(hand.releaseTarget.copy(goal));
    hand.hasAxis=!!axis?.isVector3&&axis.lengthSq()>1e-8;
    if(hand.hasAxis)hand.axis.copy(axis).applyQuaternion(inverse).normalize();
   }
   // Jump targets already ease in and out on the action clock. Discard the
   // previous prop's grip weight as soon as the hand is free to swing.
   if(viewJump&&!explicit)hand.weight=weight;
   else hand.weight+=(weight-hand.weight)*smoothing;
   const grip=typeof options.handGrip==='number'?options.handGrip:(options.handGrip?.[side]??(riding?.9:options.seated?.2:0));
   hand.grip+=(grip-hand.grip)*smoothing;
   if(hand.weight<.001)continue;
   // After releasing a prop the fading reach travels with the player. Keeping
   // the old world target pulls the wrist backwards during a run or camera turn.
   if(weight<=0)group.localToWorld(goal.copy(hand.releaseTarget));
   let endRotation;
   if(hand.hasAxis){
    hand.end.getWorldQuaternion(wrist);
    local.copy(acrossPalm).applyQuaternion(wrist);
    worldAxis.copy(hand.axis).applyQuaternion(rootRotation);
    if(local.dot(worldAxis)<0)worldAxis.negate();
    endRotation=wrist.premultiply(turn.setFromUnitVectors(local,worldAxis)).premultiply(inverse).normalize();
   }
   pole.set(hand.sign*.56,-.48,.57).applyQuaternion(rootRotation);
   hand.ikJoints.forEach((joint,i)=>hand.ikBase[i].copy(joint.quaternion));
   hand.ikApplied=true;
   hand.ik.solve({target:goal,pole,endRotation,followForearm:!riding&&!options.seated,weight:clamp(hand.weight)});
  }
  updateHandVolume?.();
  guestSkin?.update(options);
 }

 if(!firstPerson)update(0);
 else if(broomMotion)applyClips({time:0},getActionPose(null,0),false,0);
 return {
  group,update,guestSkin,authoredBroom:!!broomMotion,setFaceShape:guest?undefined:shape=>{for(const face of faceControls)face.set(shape);},
  getHandPosition(side='right',out=new Vector3()){return (guestSkin?.palm(side)??hands[side]?.palm)?.getWorldPosition(out)??null;},
  getHandQuaternion(side='right',out=new Quaternion()){return (guestSkin?.palm(side)??hands[side]?.palm)?.getWorldQuaternion(out)??null;},
  getHandGrip(side='right'){return hands[side]?.grip??0;},
  get activeClip(){return activeClip;},
  dispose(){
   mixer.stopAllAction();
   mixer.uncacheRoot(model);
   broomViewArms?.dispose();
   for(const face of faceControls)face.dispose();
   guestSkin?.dispose();
   for(const skeleton of skeletons)skeleton.dispose();
   group.removeFromParent();
  },
 };
}
