import {MathUtils,Quaternion,Vector3} from 'three';
import {createTwoBoneIK} from './humanoid-ik.js';
import {VISITOR_RUN_SUPPORT,VISITOR_WALK_SUPPORT} from './day-visitor-gait.js';

// Retain a small patch of the actual skinned sole across heel, outside edge
// and toe. The lowest patch changes as the authored foot rolls onto its toe.
const solesByGeometry=new WeakMap();
function soleSamples(mesh){
 const cached=solesByGeometry.get(mesh.geometry);
 if(cached)return cached;
 const {skinIndex,position}=mesh.geometry.attributes,point=new Vector3(),samples={};
 for(const side of ['L','R']){
  const candidates=[];
  for(let i=0;i<position.count;i++){
   const driver=mesh.skeleton.bones[skinIndex.getX(i)]?.name;
   if(driver!=='Foot_'+side&&driver!=='Toe_'+side)continue;
   mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld);
   if(point.y<.085)candidates.push([i,point.x,point.y,point.z]);
  }
  const xs=candidates.map(p=>p[1]),zs=candidates.map(p=>p[3]);
  const x0=Math.min(...xs),z0=Math.min(...zs);
  const dx=Math.max(.001,Math.max(...xs)-x0),dz=Math.max(.001,Math.max(...zs)-z0);
  const bins=new Map();
  for(const p of candidates){
   const col=Math.min(2,Math.floor(3*(p[1]-x0)/dx));
   const row=Math.min(5,Math.floor(6*(p[3]-z0)/dz)),key=row*3+col;
   if(!bins.has(key)||p[2]<bins.get(key)[2])bins.set(key,p);
  }
  samples[side]=Array.from(bins.values(),p=>p[0]);
 }
 solesByGeometry.set(mesh.geometry,samples);return samples;
}

const smooth=MathUtils.smoothstep;
export function createVisitorFootwork(model,group){
 const hips=model.getObjectByName('Hips'),mesh=model.getObjectByName('VisitorBody');
 group.updateWorldMatrix(true,true);
 const sole=soleSamples(mesh);
 const legs=['L','R'].map((side,index)=>{
  const [upper,lower,foot]=['Thigh','Shin','Foot'].map(name=>model.getObjectByName(name+'_'+side));
  return {index,upper,lower,foot,samples:sole[side],ik:createTwoBoneIK({root:group,upper,lower,end:foot,effector:foot}),
   saved:[new Quaternion(),new Quaternion(),new Quaternion()],ankle:new Vector3(),anchor:new Vector3(),anchorYaw:0,locked:false};
 });
 const savedHips=new Vector3(),up=new Vector3(),point=new Vector3(),diff=new Vector3();
 const inverse=new Quaternion(),footRotation=new Quaternion(),turn=new Quaternion(),forward=new Vector3(),vertical=new Vector3(0,1,0);
 let changed=false,lead=0,airId=null,previousPlant=null;
 function restore(){
  if(!changed)return;
  hips.position.copy(savedHips);
  for(const l of legs){l.upper.quaternion.copy(l.saved[0]);l.lower.quaternion.copy(l.saved[1]);l.foot.quaternion.copy(l.saved[2]);}
  changed=false;
 }
 function update({action,time,moving,running,grounded,phase,groundPose}){
  const jump=action?.kind==='jump'?action:null;
  const plantedCast=!moving&&(action?.kind?.startsWith('element-')||action?.kind==='giant');
  if(!groundPose||(!moving&&!plantedCast)||(!grounded&&!jump)){
   for(const l of legs)l.locked=false;
   previousPlant=null;airId=null;return;
  }
  if(previousPlant!==plantedCast)for(const leg of legs)leg.locked=false;
  previousPlant=plantedCast;
  savedHips.copy(hips.position);changed=true;
  group.getWorldQuaternion(inverse);forward.set(0,0,-1).applyQuaternion(inverse);inverse.invert();
  const yaw=Math.atan2(-forward.x,-forward.z);
  group.getWorldScale(up);const scale=up.y,groundY=group.getWorldPosition(up).y;
  for(const l of legs){
   l.saved[0].copy(l.upper.quaternion);l.saved[1].copy(l.lower.quaternion);l.saved[2].copy(l.foot.quaternion);
   l.foot.getWorldPosition(l.ankle);
  }
  const support=running?VISITOR_RUN_SUPPORT:VISITOR_WALK_SUPPORT;
  const halfPhase=phase%.5,load=Math.sin(Math.PI*Math.min(1,halfPhase/support))**2;
  let compression=moving&&grounded?(running?.018:.005)*load:0;
  if(plantedCast){
   const drive=Math.max(action.startAt,action.effectAt-.13);
   const coil=smooth(time,action.startAt,drive)*(1-smooth(time,drive,action.effectAt+.025));
   const catchPush=smooth(time,action.effectAt+.025,action.effectAt+.12)*(1-smooth(time,action.effectAt+.12,action.effectAt+.37));
   compression+=(action.kind==='giant'?.066:.043)*coil+.016*catchPush;
  }
  let airborneSplit=0;
  if(jump&&moving){
   if(airId!==jump.startAt){airId=jump.startAt;lead=phase<.5?1:0;}
   compression+=.026*smooth(time,jump.startAt,jump.effectAt-.04)*(1-smooth(time,jump.effectAt-.04,jump.effectAt));
   compression+=.027*smooth(time,jump.recoverAt,jump.recoverAt+.045)*(1-smooth(time,jump.recoverAt+.045,jump.endAt));
   if(!grounded)airborneSplit=smooth(time,jump.effectAt,jump.effectAt+.11)*(1-smooth(time,jump.recoverAt-.17,jump.recoverAt));
  }else airId=null;
  // Hips' parent in the GLB carries the armature conversion, so express a
  // world-vertical compression in that parent's local coordinates.
  if(compression>1e-6){
   up.set(0,-compression*scale,0);hips.parent.getWorldQuaternion(footRotation);up.applyQuaternion(footRotation.invert());
   hips.parent.getWorldScale(point);hips.position.add(up.divide(point));
  }
  for(const l of legs){
   const p=(phase+l.index*.5)%1;
   const stance=grounded&&(plantedCast||p<support);
   if(stance&&!l.locked){l.anchor.copy(l.ankle);l.anchorYaw=yaw;}
   l.locked=stance;
   const target=l.ankle,foot=l.foot;
   let plantedTurn=0;
   if(stance){
    diff.copy(l.anchor).sub(target);diff.y=0;
    // Release the plant if this is a teleport or another discontinuity.
    if(diff.lengthSq()>(.48*scale)**2){l.anchor.copy(target);l.anchorYaw=yaw;}
    else{
     const weight=plantedCast?1:1-smooth(p,support*.86,support);
     target.add(diff.clampLength(0,.09*scale).multiplyScalar(weight));
     if(!plantedCast){
      const delta=l.anchorYaw-yaw;
      plantedTurn=weight*MathUtils.clamp(Math.atan2(Math.sin(delta),Math.cos(delta)),-.32,.32);
     }
    }
   }
   if(grounded){
    foot.updateWorldMatrix(true,true);
    let low=Infinity;
    for(const i of l.samples)low=Math.min(low,mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld).y);
    const room=groundY+.0015*scale-low;
    if(!stance)target.y-=compression*scale;
    target.y+=Math.max(0,room-(stance?compression*scale:0));
   }else if(airborneSplit){
    const leading=l.index===lead;
    target.addScaledVector(forward,airborneSplit*scale*(leading?.12:-.105));
    target.y+=airborneSplit*scale*(leading?.045:.015);
   }
   foot.getWorldPosition(diff);
   if(diff.distanceToSquared(target)<1e-9*scale*scale&&Math.abs(plantedTurn)<1e-5)continue;
   foot.getWorldQuaternion(footRotation);
   if(plantedTurn)footRotation.premultiply(turn.setFromAxisAngle(vertical,plantedTurn));
   footRotation.premultiply(inverse);
   l.ik.solve({target,endRotation:footRotation});
  }
 }
 return {restore,update};
}
