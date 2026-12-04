import {MathUtils,Vector3} from 'three';
import {castUsesHand} from '../../../src/world-v1/day-visitor-cast.js';

// The scan joins each paw, its hanging sleeve and the jacket. Its stylised
// cast is a small two-beat push. Twisting a human wrist through the inside
// of that continuous surface turns its embroidered cuff into a long strap.
export function createWardrobeBearPose({model,mount,bones,firstPerson}){
 const rest=new Map(Object.entries(bones).map(([key,bone])=>[key,bone.quaternion.clone()]));
 const neutral={},elbows={},shoulders={},point=new Vector3(),start=new Vector3(),aim=new Vector3();
 for(const side of ['left','right']){
  const palm=model.getObjectByName('wardrobe-palm-'+side);
  neutral[side]=model.worldToLocal(palm.getWorldPosition(new Vector3()));
  const suffix=side==='left'?'L':'R';
  const elbow=bones['ForeArm_'+suffix];
  const upper=bones['UpperArm_'+suffix];
  shoulders[side]=upper;
  // Express the true bend in the torso frame, so leaning or turning carries
  // the elbow with the jacket, including during the first frame of a grip.
  elbows[side]=bones.Chest.worldToLocal(elbow.getWorldPosition(new Vector3()));
 }
 let lift,lastTime;
 return {
  update(options){
   const time=options.time??0,dt=MathUtils.clamp(time-(lastTime??time),0,.1);lastTime=time;
   for(const [key,rotation] of rest){
    let fraction=.86;
    if(key.startsWith('Thigh_')||key.startsWith('Shin_')||key.startsWith('Foot_'))fraction=.79;
    else if(key.startsWith('Hand_')||key.startsWith('ForeArm_'))fraction=.90;
    bones[key].quaternion.slerp(rotation,fraction);
   }
   const holding=options.broom||options.seated||options.handTargets||/^(broom-|ride-)/.test(options.action?.kind??'');
   const wanted=holding?.13:firstPerson?.62:0;
   lift=lift==null?wanted:MathUtils.damp(lift,wanted,24,dt);
   mount.position.y=lift;mount.position.z=firstPerson?-.08:0;
  },
  elbowPole(side,out){
   const shoulder=shoulders[side].getWorldPosition(start);
   out.copy(elbows[side]);bones.Chest.localToWorld(out);out.sub(shoulder).normalize();
  },
  handTarget(side,options,palm,goal){
   const action=options.action;
   if(!action?.kind?.startsWith('element-'))return true;
   if(!castUsesHand(action,side,options.broom))return !!options.broom;
   const time=options.time??0,release=action.effectAt,windup=Math.max(.02,release-action.startAt);
   const blend=MathUtils.smoothstep(time,action.startAt,action.startAt+windup*.67)
     *(1-MathUtils.smoothstep(time,release+.055,Math.min(action.endAt,release+.33)));
   if(blend<=0)return false;
   const forward=MathUtils.smoothstep(time,release-Math.min(.14,windup*.49),release)
     *(1-MathUtils.smoothstep(time,release+.05,release+.27));
   const yaw=MathUtils.clamp(action.aimYawOffset??0,-1.8,1.8),pitch=MathUtils.clamp(action.aimPitch??0,-1.15,1.15);
   const flat=Math.cos(pitch);aim.set(flat*Math.sin(yaw),Math.sin(pitch),flat*Math.cos(yaw));
   point.copy(neutral[side]);point.y+=firstPerson?.09:.016;
   point.addScaledVector(aim,.115*forward-.025*(1-forward));
   model.localToWorld(point);
   palm.getWorldPosition(start);goal.copy(start).lerp(point,blend);
   return true;
  }
 };
}
