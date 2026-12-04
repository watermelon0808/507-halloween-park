import {MathUtils,Quaternion,Vector3} from 'three';

export const VISITOR_BROOM_MOTION_NODE='VisitorBroomMotion';

export function loadDayVisitorBroomMotion(scene,clips){
 const prop=scene.getObjectByName(VISITOR_BROOM_MOTION_NODE);
 const {mountVisiblePhase,mountLiftPhase,mountFlightPhase=mountLiftPhase,
  landContactPhase,landDismountPhase=landContactPhase,landHiddenPhase}=prop?.userData??{};
 const markers=[mountVisiblePhase,mountLiftPhase,mountFlightPhase,landContactPhase,landDismountPhase,landHiddenPhase];
 if(markers.some(value=>!Number.isFinite(value)||value<0||value>1)||mountVisiblePhase>=mountLiftPhase||
  mountLiftPhase>mountFlightPhase||landContactPhase>landDismountPhase||landDismountPhase>=landHiddenPhase)
  throw new Error('日间游客扫帚动作缺少有效的阶段标记');
 function propTrack(name,property){
  const track=clips.get(name).tracks.find(track=>track.name===VISITOR_BROOM_MOTION_NODE+'.'+property);
  if(!track?.times.length||!track.values.every(Number.isFinite))throw new Error('日间游客扫帚动作缺少 '+name+' '+property);
  return track.createInterpolant();
 }
 const mountEnd=clips.get('mount').duration;
 const steadyPosition=new Vector3().fromArray(propTrack('mount','position').evaluate(mountEnd));
 const steadyRotation=new Quaternion().fromArray(propTrack('mount','quaternion').evaluate(mountEnd)).normalize();
 const landStart=new Vector3().fromArray(propTrack('land','position').evaluate(0));
 const landRotation=new Quaternion().fromArray(propTrack('land','quaternion').evaluate(0)).normalize();
 if(steadyPosition.distanceTo(landStart)>.025||steadyRotation.angleTo(landRotation)>.06)
  throw new Error('日间游客扫帚的起飞与降落姿势不连续');
 return {mountVisiblePhase,mountLiftPhase,mountFlightPhase,landContactPhase,landDismountPhase,landHiddenPhase,steadyPosition,steadyRotation};
}

const fraction=(time,start,end)=>MathUtils.clamp((time-start)/Math.max(.001,end-start),0,1);

export function dayVisitorBroomTransition(profile,action,time){
 const mount=action.kind==='broom-takeoff';
 const contact=mount?profile.mountLiftPhase:profile.landContactPhase;
 const settle=mount?profile.mountFlightPhase:profile.landDismountPhase;
 const twoStage=contact===settle||action.recoverAt<=action.effectAt;
 let phase;
 if(time<action.effectAt)phase=contact*fraction(time,action.startAt,action.effectAt);
 else if(twoStage)phase=MathUtils.lerp(contact,1,fraction(time,action.effectAt,action.endAt));
 else if(time<action.recoverAt)phase=MathUtils.lerp(contact,settle,fraction(time,action.effectAt,action.recoverAt));
 else phase=MathUtils.lerp(settle,1,fraction(time,action.recoverAt,action.endAt));
 return {name:mount?'mount':'land',phase,visible:mount?phase>=profile.mountVisiblePhase:phase<profile.landHiddenPhase};
}

// Open the thumb across the top of the shaft as the casting hand departs;
// close it last on the return. The four fingers pass beneath the shaft.
export function createBroomCastClearance(hand,broom){
 const thumb=hand.end.getObjectByName('Thumb_R');
 if(!thumb)return null;
 const lowerFingers=['Index_R','Middle_R','Ring_R','Pinky_R'].map(name=>hand.end.getObjectByName(name)).filter(Boolean);
 const held=new Vector3(),palm=new Vector3(),axis=new Vector3();
 const world=new Quaternion(),parent=new Quaternion(),turn=new Quaternion();
 function open(joint,x,z,angle){
  joint.parent.getWorldQuaternion(parent);
  axis.set(x,0,z).applyQuaternion(world).applyQuaternion(parent.invert());
  joint.quaternion.premultiply(turn.setFromAxisAngle(axis,angle)).normalize();
 }
 return {
  capture(){hand.palm.getWorldPosition(held);},
  apply(){
   hand.palm.getWorldPosition(palm);
   const scale=broom.getWorldScale(axis).x,travel=held.distanceTo(palm)/scale;
   const release=1-MathUtils.smoothstep(travel,.085,.20);
   if(travel<.000001||release<=0)return;
   broom.getWorldQuaternion(world);
   open(thumb,1,0,Math.min(.315,travel*10)*release);
   const spread=.22*Math.min(1,travel/.030)*release;
   for(const finger of lowerFingers)open(finger,0,1,spread);
  }
 };
}
