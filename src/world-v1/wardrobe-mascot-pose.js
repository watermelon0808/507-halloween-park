import {MathUtils,Vector3} from 'three';
import {castUsesHand} from './day-visitor-cast.js';

const shoulderPosition=new Vector3();

export function wardrobeMascotScale(id,model){
 if(id.startsWith('noface'))return 1;
 if(id.startsWith('minion'))return .86/model.getObjectByName('LeftUpperArm').getWorldPosition(shoulderPosition).y;
 return null;
}

// Both models were drawn with their arms already bent. The short gloves
// almost touch the goggles under the full-sized visitor's running swing.
// Preserve the source neutral pose as the centre of their own motion.
export function createWardrobeMascotPose(id,{model,mount,bones,firstPerson}){
 const spirit=id.startsWith('noface');
 if(!spirit&&!id.startsWith('minion'))return null;
 const rest=new Map();
 for(const name of ['Hips','Spine','Chest','Neck','Head','Shoulder_L','Shoulder_R',
  'UpperArm_L','UpperArm_R','ForeArm_L','ForeArm_R','Hand_L','Hand_R']){
  rest.set(name,bones[name].quaternion.clone());
 }
 const goalLocal=new Vector3(),neutral=new Vector3(),lead=new Vector3();
 const chest=new Vector3(),forward=new Vector3();
 const bodyY=mount.position.y,bodyZ=mount.position.z;
 let lastTime,viewLift,travel=0,phase=0;
 function soften(name,amount){
  bones[name].quaternion.slerp(rest.get(name),amount);
 }
 return {
  update(options){
   const time=options.time??0,dt=MathUtils.clamp(time-(lastTime??time),0,.1);lastTime=time;
   const moving=options.moving&&!options.broom&&!options.seated&&options.grounded!==false;
   travel=MathUtils.damp(travel,moving?1:0,13,dt);
   phase+=dt*(spirit?3.9:options.running?14:8);
   const contact=options.handTargets||options.broom||/^(broom-|ride-|contact)/.test(options.action?.kind??'');
   const cast=options.action?.kind?.startsWith('element-');
   // The hood carries the mask. The capsule carries the eyes, mouth and bib.
   // Smooth the body motion as one piece before the arm IK is solved.
   for(const name of ['Spine','Chest','Neck','Head'])soften(name,spirit?.67:.78);
   for(const suffix of ['L','R']){
    soften('Shoulder_'+suffix,.68);
    soften('UpperArm_'+suffix,contact?.23:spirit?.69:.83);
    soften('ForeArm_'+suffix,contact?.23:spirit?.65:.77);
    soften('Hand_'+suffix,contact?.36:.90);
   }
   const bob=spirit?.024*Math.sin(phase):.016*(1-Math.cos(phase*2));
   // First-person arms share the human camera's fixed eyeline. Bring only
   // their camera-space costume to the corresponding shoulder height.
   const wantedLift=firstPerson&&!spirit&&!contact?.44:0;
   viewLift=viewLift==null?wantedLift:MathUtils.damp(viewLift,wantedLift,24,dt);
   mount.position.y=bodyY+viewLift+(contact||cast?0:bob*travel);
   mount.position.z=bodyZ-(firstPerson?.09:0);
   if(!contact&&!firstPerson&&!spirit)bones.Hips.rotateZ(.035*travel*Math.sin(phase));
  },
  handTarget(side,options,palm,goal){
   const action=options.action;
   if(!action?.kind?.startsWith('element-'))return true;
   if(!castUsesHand(action,side,options.broom))return !!options.broom;
   const t=options.time??0,release=action.effectAt;
   const windup=Math.max(.02,release-action.startAt);
   const thrust=MathUtils.smoothstep(t,release-Math.min(.16,windup*.60),release)
    *(1-MathUtils.smoothstep(t,release+.06,release+.32));
   const blend=MathUtils.smoothstep(t,action.startAt,action.startAt+windup*.62)
    *(1-MathUtils.smoothstep(t,release+.09,Math.min(action.endAt,release+.36)));
   if(!blend)return false;
   const sign=side==='left'?1:-1;
   bones.Chest.getWorldPosition(chest);model.worldToLocal(chest);
   const yaw=MathUtils.clamp(action.aimYawOffset??0,-1.8,1.8);
   const pitch=MathUtils.clamp(action.aimPitch??0,-1.2,1.2),horizontal=Math.cos(pitch);
   forward.set(Math.sin(yaw)*horizontal,Math.sin(pitch),Math.cos(yaw)*horizontal);
   // Start outside the silhouette, then let the palm travel along the shot.
   // Both the short capsule and the hood have a face well above this socket.
   neutral.set(sign*(spirit?.28:.42),chest.y+(spirit?.04:.01),spirit?.29:.30);
   if(firstPerson)neutral.y+=spirit?.30:.16;
   lead.copy(neutral).addScaledVector(forward,(spirit?.26:.17)*thrust);
   const clearance=spirit?.29:.38;
   if(lead.z<clearance)lead.x=sign*Math.max(sign*lead.x,spirit?.25:.41);
   model.localToWorld(lead);
   palm.getWorldPosition(goalLocal);goal.copy(goalLocal).lerp(lead,blend);
   return true;
  },
 };
}
