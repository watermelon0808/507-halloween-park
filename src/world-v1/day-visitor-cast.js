import {MathUtils, Quaternion, Vector3} from 'three';

const upperBody=/^(Spine|Chest|Neck|Head)$/;
const arm=/^(Shoulder|UpperArm|ForeArm|Hand|(?:Index|Middle|Ring|Pinky|Thumb)(?:Mid|Tip)?)_([LR])$/;
const progress=(time,begin,end)=>MathUtils.clamp((time-begin)/Math.max(.001,end-begin),0,1);
const angleDelta=(start,end)=>Math.atan2(Math.sin(end-start),Math.cos(end-start));
const eased=(time,begin,end)=>{const phase=progress(time,begin,end);return phase*phase*(3-2*phase);};
const twoHanded=action=>action.kind==='element-water'||action.kind==='element-ice';
// Durations are in seconds relative to the authoritative release. The same
// palm pose lands on the shot in either view, with a different body rhythm.
const deliveries={
 fire:{push:.12,contact:.055,catch:.19,returnToGait:.30,coil:.23},
 water:{push:.145,contact:.075,catch:.22,returnToGait:.32,coil:.10},
 lightning:{push:.082,contact:.045,catch:.16,returnToGait:.26,coil:.17},
 ice:{push:.13,contact:.10,catch:.25,returnToGait:.29,coil:.07},
 shadow:{push:.16,contact:.07,catch:.24,returnToGait:.34,coil:.28},
};

export function castUsesHand(action,side,riding=false){
 return side==='right'||(!riding&&twoHanded(action));
}

function animationPhase(action,time,{chamber,release,absorb},driveAt,contactAt,recoverAt,endAt){
 if(time<driveAt)return chamber*eased(time,action.startAt,driveAt);
 if(time<action.effectAt)return MathUtils.lerp(chamber,release,eased(time,driveAt,action.effectAt));
 if(time<contactAt)return MathUtils.lerp(release,absorb,eased(time,action.effectAt,contactAt));
 if(time<recoverAt)return MathUtils.lerp(absorb,.67,eased(time,contactAt,recoverAt));
 return MathUtils.lerp(.67,1,eased(time,recoverAt,endAt));
}

export function createDayVisitorCastLayer(model,frame,clip,authoredPhases){
 const landmarks=authoredPhases?{chamber:.26,release:.42,absorb:.51}:{chamber:.32,release:.52,absorb:.58};
 const tracks=[];
 for(const track of clip.tracks){
  if(track.ValueTypeName!=='quaternion'||!track.name.endsWith('.quaternion'))continue;
  const name=track.name.slice(0,-'.quaternion'.length),armBinding=arm.exec(name),torso=upperBody.test(name);
  if(!armBinding&&!torso)continue;
  const bone=model.getObjectByName(name);
  if(!bone?.isBone)continue;
  const side=torso?null:armBinding[2]==='R'?'right':'left';
  const palm=name.startsWith('UpperArm_')?model.getObjectByName('day-visitor-palm-'+side):null;
  tracks.push({bone,side,palm,sample:track.createInterpolant(),base:new Quaternion(),applied:false});
 }
 const chest=tracks.find(track=>track.bone.name==='Chest');
 const castingArms=tracks.filter(track=>track.palm);
 const up=new Vector3(0,1,0),reach=new Vector3(),shoulder=new Vector3(),shot=new Vector3();
 const sampled=new Quaternion(),aimQ=new Quaternion(),frameQ=new Quaternion(),frameInverse=new Quaternion();
 const worldAim=new Quaternion(),parentQ=new Quaternion(),parentAim=new Quaternion();
 function turnFromFrame(bone,rotation){
  worldAim.copy(frameQ).multiply(rotation).multiply(frameInverse);
  bone.parent.getWorldQuaternion(parentQ);
  parentAim.copy(parentQ).invert().multiply(worldAim).multiply(parentQ);
  bone.quaternion.premultiply(parentAim);
 }
 let actionKey=null,yaw=0,pitch=0;

 return {
  restore(){
   // Three's mixer may skip reusing an unchanged base sample. Undo our local
   // rotations before it samples to prevent frame-by-frame aim accumulation.
   for(const track of tracks)if(track.applied){track.bone.quaternion.copy(track.base);track.applied=false;}
  },
  apply(action,time,weight,dt,moving,riding=false){
   // Every shot releases once. The arms absorb the push and return while the orb is still in flight.
   const motion=deliveries[action.element??action.kind.slice(8)]??deliveries.fire;
   const windup=action.effectAt-action.startAt;
   const driveAt=action.effectAt-Math.min(windup*.47,motion.push);
   const recoverAt=Math.min(action.recoverAt,action.effectAt+motion.catch);
   const contactAt=Math.min(recoverAt,action.effectAt+motion.contact);
   const endAt=Math.min(action.endAt,recoverAt+motion.returnToGait);
   weight=Math.min(weight,1-eased(time,recoverAt,endAt));
   if(weight<=0)return false;
   const sampleAt=clip.duration*animationPhase(action,time,landmarks,driveAt,contactAt,recoverAt,endAt);
   const wantedYaw=MathUtils.clamp(action.aimYawOffset??0,-1.82,1.82);
   const wantedPitch=MathUtils.clamp(action.aimPitch??0,-Math.PI/2,Math.PI/2);
   const key=action.id??action.startAt;
   if(key!==actionKey){actionKey=key;yaw=wantedYaw;pitch=wantedPitch;}
   const tracking=1-Math.exp(-dt*34);
   yaw+=angleDelta(yaw,wantedYaw)*tracking;
   pitch+=(wantedPitch-pitch)*tracking;
   // Use the eased preview only while gathering. The hand and the projectile
   // must agree on the release frame, including a turn during the wind-up.
   const commit=MathUtils.smoothstep(time,Math.max(action.startAt,action.effectAt-.11),action.effectAt);
   const shownYaw=yaw+angleDelta(yaw,wantedYaw)*commit;
   const shownPitch=MathUtils.lerp(pitch,wantedPitch,commit);
   const drive=eased(time,driveAt,action.effectAt)*(1-eased(time,contactAt,recoverAt));
   const torsoWeight=(moving ? .40 : .64)+.20*drive;
   for(const track of tracks){
    // In the saddle the support hand stays attached to the shaft. Its
    // parent chain, including the chest, must keep the exact flight pose.
    if(!track.side&&riding||track.side&&!castUsesHand(action,track.side,riding))continue;
    track.base.copy(track.bone.quaternion);track.applied=true;
    sampled.fromArray(track.sample.evaluate(sampleAt));
    track.bone.quaternion.slerp(sampled,weight*(track.side?1:torsoWeight));
   }
   // Turn the hand toward the shot before the push so the last part of the
   // extension travels along the aim instead of sweeping across the body.
   const aimReady=MathUtils.lerp(driveAt,action.effectAt,.28);
   const approach=eased(time,action.startAt+windup*.32,aimReady);
   // Once a projectile leaves, relax aim before blending back to the running
   // arm swing. Its backward swing must not be interpreted as a new aim turn.
   const aimFollowThrough=1-eased(time,contactAt,recoverAt+.075);
   const shift=weight*approach*aimFollowThrough;
   frame.getWorldQuaternion(frameQ);
   frameInverse.copy(frameQ).invert();
   if(chest&&!riding){
    // The ribcage loads the throwing shoulder, leads the elbow into the
    // push and settles over the hips. Keep elbow/wrist/fingers articulated.
    const load=eased(time,action.startAt,driveAt)*(1-eased(time,driveAt,action.effectAt));
    const twist=motion.coil*(load-.48*drive)*weight*(moving?.72:1);
    const trackingTurn=MathUtils.clamp(shownYaw*.42,-.60,.60)*shift;
    turnFromFrame(chest.bone,aimQ.setFromAxisAngle(up,trackingTurn+twist));
   }
   if(shift<=0)return true;
   const horizontal=Math.cos(shownPitch);
   for(const track of castingArms)if(track.applied){
    track.palm.getWorldPosition(reach).sub(track.bone.getWorldPosition(shoulder)).applyQuaternion(frameInverse).normalize();
    // Both hands keep their authored spacing for the two-handed cast. Aim the lead hand along the shot.
    const handYaw=shownYaw+(track.side==='left'?.18:0);
    shot.set(-Math.sin(handYaw)*horizontal,Math.sin(shownPitch),-Math.cos(handYaw)*horizontal);
    aimQ.identity().slerp(sampled.setFromUnitVectors(reach,shot),shift);
    // Reorient the authored arm as a chain. Elbow, wrist and finger rotations
    // stay in their own parent spaces while the shoulder changes the bearing.
    turnFromFrame(track.bone,aimQ);
   }
   return true;
  },
 };
}
