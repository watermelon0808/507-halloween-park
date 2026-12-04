import {MathUtils,Quaternion} from 'three';

// The shoulders are already driven by the crouch. In this clip the first
// three forearm keys whip both hands behind the ribs and through the shirt.
// Join the resting pose to the lifted pose as one coherent arm swing. The
// forearm and wrist support bones take the same path as their skin drivers.
const swingBone=/^(?:UpperArm|ForeArm|Hand|ElbowSupport[12]|WristSupport[12])_[LR]\.quaternion$/;
const lift=4/24;

export function correctDayVisitorJumpArms(clip){
 const start=new Quaternion(),end=new Quaternion(),q=new Quaternion();
 for(const track of clip.tracks){
  if(!swingBone.test(track.name)||track.times.length<3)continue;
  start.fromArray(track.values);
  end.fromArray(track.createInterpolant().evaluate(lift));
  // GLTFLoader can share an accessor's typed array across animation clips.
  track.values=track.values.slice();
  for(let i=1;i<track.times.length&&track.times[i]<lift-1e-6;i++){
   const t=track.times[i]/lift;
   q.slerpQuaternions(start,end,t*t*(3-2*t)).toArray(track.values,4*i);
  }
 }
}

// In third person both wrists used to rise to the face at the same time.
// Keep the timing and direction of the original swing, with one arm leading
// slightly. Retain the landing keys so both soles take weight together.
export function createVisitorWorldJump(source,authored) {
 const clip=source.clone(),neutral=new Quaternion(),rotation=new Quaternion();
 const armSwing=authored?{L:.48,R:.38}:{L:.88,R:.76};
 const arm=/^(?:Shoulder|UpperArm|ForeArm|Hand|ElbowSupport[12]|WristSupport[12]|(?:Knu_)?(?:Index|Middle|Ring|Pinky|Thumb)(?:Mid|Tip)?)_([LR])\.quaternion$/;
 const trailingLeg=/^(?:Thigh|Shin|Foot|Toe)_R\.quaternion$/;
 for(const track of clip.tracks){
  const side=arm.exec(track.name)?.[1],trailing=trailingLeg.test(track.name);
  if(!side&&!trailing)continue;
  neutral.fromArray(track.values);
  for(let i=1;i<track.times.length;i++){
   const phase=track.times[i]/clip.duration;
   const tuck=MathUtils.smoothstep(phase,.15,.37)*(1-MathUtils.smoothstep(phase,.62,.81));
   const gain=trailing?1-.36*tuck:armSwing[side];
   rotation.fromArray(track.values,4*i).slerp(neutral,1-gain).normalize().toArray(track.values,4*i);
  }
 }
 return clip;
}
