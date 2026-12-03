import {AnimationMixer, MathUtils, Matrix4, Quaternion, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createRigFit} from './rig-fit.js';
export {createRigFit} from './rig-fit.js';
import {createHumanoidPoseBridge,captureHumanoidDriverRest} from '../src/world-v1/humanoid-pose.js';

export const motionNames=Object.freeze(['neutral','idle','walk','run','jump','turn','crouch','wave','hold','broom','ride','cast','hit']);
const sides=[['L','l'],['R','r']];
const mapping={
  Hips:'pelvis',Spine:'spine_01',Chest:'spine_03',Neck:'neck_01',Head:'head',
};
const segments=[
  ['Hips','Spine'],['Spine','Chest'],['Chest','Neck'],['Neck','Head'],
];
for(const [source,target] of sides){
  Object.assign(mapping,{
    ['Shoulder_'+source]:'clavicle_'+target,['UpperArm_'+source]:'upperarm_'+target,
    ['ForeArm_'+source]:'lowerarm_'+target,['Hand_'+source]:'hand_'+target,
    ['Thigh_'+source]:'thigh_'+target,['Shin_'+source]:'calf_'+target,
    ['Foot_'+source]:'foot_'+target,['Toe_'+source]:'ball_'+target,
  });
  for(const [first,second] of [['UpperArm','ForeArm'],['ForeArm','Hand'],['Hand','Middle'],
    ['Thigh','Shin'],['Shin','Foot'],['Foot','Toe']])segments.push([first+'_'+source,second+'_'+source]);
  for(const name of ['Index','Middle','Ring','Pinky','Thumb']){
    const key=name.toLowerCase()+'_';
    mapping[name+'_'+source]=key+'01_'+target;
    mapping[name+'Mid_'+source]=key+'02_'+target;
    mapping[name+'Tip_'+source]=key+'03_'+target;
    segments.push([name+'_'+source,name+'Mid_'+source],[name+'Mid_'+source,name+'Tip_'+source]);
  }
}
export const engineBoneMap=Object.freeze(mapping);

const radians=MathUtils.degToRad;
const clamp=MathUtils.clamp;
const xAxis=new Vector3(1,0,0),yAxis=new Vector3(0,1,0),zAxis=new Vector3(0,0,1);
const GAZE_YAW=radians(12),GAZE_PITCH=radians(7);
let driverPromise;
export function loadCharacterMotion(loader=new GLTFLoader()){
  driverPromise??=loader.loadAsync(new URL('./character-motion-driver.glb',import.meta.url).href)
    .catch(error=>{driverPromise=undefined;throw error;});
  return driverPromise;
}

// Capture neutral skeletal directions before receiving the older animation.
// Bone roll and rest limb angle both differ between the two authored rigs.
function calibrateDirections(target,driver,sourceNodes,targetNodes){
  const origin=new Vector3(),from=new Vector3(),to=new Vector3();
  const correction=new Quaternion(),inverse=new Quaternion(),rootBasis=new Quaternion(),sourceBasis=new Quaternion();
  target.getWorldQuaternion(rootBasis);
  driver.getWorldQuaternion(sourceBasis).invert();
  for(const [a,b] of segments){
    const joint=targetNodes[a],child=targetNodes[b];
    child.getWorldPosition(from).sub(joint.getWorldPosition(origin)).normalize();
    sourceNodes[b].getWorldPosition(to).sub(sourceNodes[a].getWorldPosition(origin)).normalize()
      .applyQuaternion(sourceBasis).applyQuaternion(rootBasis);
    correction.setFromUnitVectors(from,to);
    joint.parent.getWorldQuaternion(inverse).invert();
    correction.premultiply(inverse).multiply(inverse.invert());
    joint.quaternion.premultiply(correction).normalize();
    joint.updateWorldMatrix(true,true);
  }
}

function soleSamples(model){
  const points=[];
  const scratch=new Vector3(),inverse=new Matrix4();
  model.updateWorldMatrix(true,true);
  inverse.copy(model.matrixWorld).invert();
  model.traverse(mesh=>{
    if(!mesh.isSkinnedMesh||!/shoe/i.test(mesh.name))return;
    const rows=[];
    for(let i=0;i<mesh.geometry.attributes.position.count;i++){
      mesh.getVertexPosition(i,scratch).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);
      rows.push({i,x:scratch.x,y:scratch.y,z:scratch.z});
    }
    const floor=Math.min(...rows.map(row=>row.y)),areas=new Map();
    for(const row of rows){
      if(row.y>floor+.026)continue;
      const key=Math.floor(row.x/.033)+':'+Math.floor(row.z/.028);
      if(!areas.has(key)||row.y<areas.get(key).y)areas.set(key,row);
    }
    for(const row of areas.values())points.push([mesh,row.i]);
  });
  return points;
}
function collectExpressions(model){
  const names={blinkLeft:'expr_blink_l',blinkRight:'expr_blink_r',smile:'expr_smile',brow:'expr_brow_raise',jaw:'expr_jaw_open'};
  const links={};
  for(const [key,name] of Object.entries(names)){
    const values=[];
    model.traverse(node=>{
      const index=node.morphTargetDictionary?.[name];
      if(index!==undefined)values.push([node.morphTargetInfluences,index]);
    });
    if(values.length)links[key]=values;
  }
  return links;
}

function blink(t){
  const phase=MathUtils.euclideanModulo(t+1.1,4.6);
  return Math.max(0,1-Math.abs(phase-4.37)/.094);
}

/**
 * The imported H candidate uses the project's authored motion curves through
 * a transfer into the native skeleton. Turn, crouch and prop hold are locally
 * authored rehearsal poses. No motion pushes the character's world group.
 */
export function characterMotion(model,asset){
  if(!asset?.scene||!asset.animations?.length)throw new TypeError('Load the motion driver before creating the character controller');
  const source=asset.scene.clone(true),sourceNodes={},targetNodes={};
  for(const [from,to] of Object.entries(engineBoneMap)){
    sourceNodes[from]=source.getObjectByName(from);
    targetNodes[from]=model.getObjectByName(to);
    if(!sourceNodes[from]||!targetNodes[from]?.isBone)throw new Error('Character motion requires '+from+' / '+to);
  }
  const poseBones=Object.values(targetNodes);
  const eyes=[model.getObjectByName('eye_l'),model.getObjectByName('eye_r')].filter(node=>node?.isBone);
  const rest=new Map([...poseBones,...eyes].map(bone=>[bone,{position:bone.position.clone(),quaternion:bone.quaternion.clone()}]));
  const expressions=collectExpressions(model);
  const soles=soleSamples(model);
  const applyOffsets=createRigFit(model);
  const sourceRest=captureHumanoidDriverRest(source,Object.values(sourceNodes));
  const position=new Vector3(),other=new Vector3();
  const legLength=(nodes)=>nodes.Thigh_L.getWorldPosition(position).distanceTo(nodes.Shin_L.getWorldPosition(other))
    +nodes.Shin_L.getWorldPosition(position).distanceTo(nodes.Foot_L.getWorldPosition(other));
  const sourceLeg=legLength(sourceNodes);
  const bindings=Object.keys(sourceNodes).map(name=>({source:sourceNodes[name],bone:targetNodes[name],translate:name==='Hips'}));
  let bridge,length;
  function rebind(offsets){
    applyOffsets(offsets);
    for(const [bone,state] of rest){
      state.position.copy(bone.position);state.quaternion.copy(bone.quaternion);
    }
    length=legLength(targetNodes);
    calibrateDirections(model,source,sourceNodes,targetNodes);
    bridge=createHumanoidPoseBridge({
      root:model,driverRoot:source,driverRest:sourceRest,bindings,translationScale:length/sourceLeg
    });
  }
  rebind();

  const mixer=new AnimationMixer(source),clips=new Map(asset.animations.map(clip=>[clip.name,clip]));
  const temporary=new Quaternion(),basis=new Quaternion(),rotate=new Quaternion();
  const vector=new Vector3(),modelInverse=new Matrix4();
  const blendFrom=poseBones.map(()=>({position:new Vector3(),quaternion:new Quaternion()}));
  let activeClip,elapsed=0,currentMode='',transition=1,lastFace={},offsetSignature='';

  // Rotate around the model's reference axes at the posed bone pivot.
  function rotatePivot(bone,axis,angle,frame=model){
    frame.getWorldQuaternion(basis);
    bone.parent.getWorldQuaternion(temporary).invert();
    vector.copy(axis).applyQuaternion(basis).applyQuaternion(temporary);
    rotate.setFromAxisAngle(vector,angle);
    bone.quaternion.premultiply(rotate).normalize();
    bone.updateWorldMatrix(true,true);
  }
  function translatePelvis(x,y,z){
    model.updateWorldMatrix(true,false);
    const bone=targetNodes.Hips;
    bone.parent.updateWorldMatrix(true,false);
    modelInverse.copy(bone.parent.matrixWorld).invert().multiply(model.matrixWorld);
    vector.set(x,y,z).applyMatrix4(modelInverse);
    other.set(0,0,0).applyMatrix4(modelInverse);
    bone.position.add(vector.sub(other));
  }
  function groundPose(name,t,sign){
    if(name==='hit'){
      const recoil=MathUtils.smoothstep(t,0,.070)*(1-MathUtils.smoothstep(t,.08,.57));
      translatePelvis(.026*recoil*sign,-.033*recoil,-.039*recoil);
      rotatePivot(targetNodes.Hips,xAxis,radians(-4)*recoil);
      rotatePivot(targetNodes.Chest,xAxis,radians(-12)*recoil);
      rotatePivot(targetNodes.Chest,yAxis,radians(-14)*recoil*sign);
      rotatePivot(targetNodes.Head,xAxis,radians(17)*recoil);
      rotatePivot(targetNodes.Head,zAxis,radians(6)*recoil*sign);
      for(const [side] of sides){
        rotatePivot(targetNodes['UpperArm_'+side],xAxis,radians(-11)*recoil);
        rotatePivot(targetNodes['ForeArm_'+side],xAxis,radians(-24)*recoil);
        rotatePivot(targetNodes['Thigh_'+side],xAxis,radians(-7)*recoil);
        rotatePivot(targetNodes['Shin_'+side],xAxis,radians(10)*recoil);
      }
      return;
    }
    if(name==='turn'){
      const cue=Math.sin(Math.PI*clamp(t/.75,0,1))**2*sign;
      rotatePivot(targetNodes.Hips,yAxis,radians(12)*cue);
      rotatePivot(targetNodes.Chest,yAxis,radians(17)*cue);
      rotatePivot(targetNodes.Head,yAxis,radians(15)*cue);
      rotatePivot(targetNodes.Shoulder_L,zAxis,radians(3)*cue);
      rotatePivot(targetNodes.Shoulder_R,zAxis,radians(3)*cue);
      return;
    }
    if(name==='crouch'){
      const amount=MathUtils.smoothstep(t,0,.46);
      translatePelvis(0,-length*.289*amount,-length*.118*amount);
      rotatePivot(targetNodes.Hips,xAxis,radians(10)*amount);
      rotatePivot(targetNodes.Chest,xAxis,radians(19)*amount);
      rotatePivot(targetNodes.Head,xAxis,radians(-12)*amount);
      for(const [side] of sides){
        rotatePivot(targetNodes['Thigh_'+side],xAxis,radians(-53)*amount);
        rotatePivot(targetNodes['Shin_'+side],xAxis,radians(70)*amount);
        rotatePivot(targetNodes['Foot_'+side],xAxis,radians(-26)*amount);
        rotatePivot(targetNodes['UpperArm_'+side],xAxis,radians(-13)*amount);
        rotatePivot(targetNodes['ForeArm_'+side],xAxis,radians(-21)*amount);
      }
      if(soles.length){
        model.updateWorldMatrix(true,true);
        modelInverse.copy(model.matrixWorld).invert();
        let floor=Infinity;
        for(const [mesh,index] of soles){
          mesh.getVertexPosition(index,vector).applyMatrix4(mesh.matrixWorld).applyMatrix4(modelInverse);
          floor=Math.min(floor,vector.y);
        }
        translatePelvis(0,-clamp(floor,-.08,.08)*Math.min(1,amount*4),0);
      }
      return;
    }
    if(name==='hold'){
      const amount=MathUtils.smoothstep(t,0,.48);
      rotatePivot(targetNodes.Shoulder_R,yAxis,radians(-2)*amount);
      rotatePivot(targetNodes.UpperArm_R,zAxis,radians(-8)*amount);
      rotatePivot(targetNodes.UpperArm_R,xAxis,radians(-22)*amount);
      rotatePivot(targetNodes.ForeArm_R,xAxis,radians(-50)*amount);
      rotatePivot(targetNodes.Hand_R,zAxis,radians(11)*amount);
      // Same local pitch keeps adjacent joints curling rather than spreading.
      for(const finger of ['Index','Middle','Ring','Pinky']){
        for(const part of ['', 'Mid','Tip']){
          const bone=targetNodes[finger+part+'_R'];
          rotatePivot(bone,zAxis,radians(-17)*amount,bone);
        }
      }
    }
  }

  function facePose(face,t){
    const defaultBlink=face.autoBlink===false?0:blink(t);
    const left=face.blinkLeft??face.blink??defaultBlink,right=face.blinkRight??face.blink??defaultBlink;
    const values={blinkLeft:left,blinkRight:right,smile:face.smile,brow:face.brow,jaw:face.jaw};
    for(const [name,links] of Object.entries(expressions)){
      const value=clamp(Number.isFinite(values[name])?values[name]:0,0,1);
      for(const [weights,index] of links)weights[index]=value;
    }
    for(const eye of eyes){
      eye.quaternion.copy(rest.get(eye).quaternion);
      const gazeX=Number.isFinite(face.gazeX)?clamp(face.gazeX,-1,1):0;
      const gazeY=Number.isFinite(face.gazeY)?clamp(face.gazeY,-1,1):0;
      eye.parent.updateWorldMatrix(true,false);
      rotatePivot(eye,yAxis,GAZE_YAW*gazeX,eye.parent);
      rotatePivot(eye,xAxis,-GAZE_PITCH*gazeY,eye.parent);
    }
  }
  function apply(name,t,face){
    lastFace=face;
    if(name==='neutral'){
      for(const bone of poseBones){
        bone.position.copy(rest.get(bone).position);
        bone.quaternion.copy(rest.get(bone).quaternion);
      }
    }else{
      const clipName=name==='ride'?'sit':clips.has(name)?name:'idle';
      const clip=clips.get(clipName);
      if(activeClip?.getClip()!==clip){
        activeClip?.stop();
        activeClip=mixer.clipAction(clip).play();
        activeClip.paused=true;
      }
      activeClip.time=clipName==='jump'||clipName==='sit'||clipName==='cast'
        ?clamp(t,0,clip.duration-.0001):MathUtils.euclideanModulo(t,clip.duration);
      mixer.update(0);
      bridge.update();
      groundPose(name,t,face.turnDirection<0?-1:1);
    }
    facePose(face,t);
    model.updateWorldMatrix(true,true);
  }

  function pose(name='idle',seconds=0,face={}){
    const motion=motionNames.includes(name)?name:'idle';
    elapsed=Math.max(0,Number.isFinite(seconds)?seconds:0);
    currentMode=motion;
    transition=1;
    apply(motion,elapsed,face);
  }
  function step(delta,name='idle',face={}){
    const motion=motionNames.includes(name)?name:'idle';
    const dt=clamp(Number.isFinite(delta)?delta:0,0,.10);
    if(motion!==currentMode){
      for(const [i,bone] of poseBones.entries()){
        blendFrom[i].position.copy(bone.position);
        blendFrom[i].quaternion.copy(bone.quaternion);
      }
      elapsed=0;
      transition=0;
      currentMode=motion;
    }
    elapsed+=dt;
    apply(motion,elapsed,face);
    transition=clamp(transition+dt/.18,0,1);
    if(transition<1){
      const old=1-MathUtils.smoothstep(transition,0,1);
      for(const [i,bone] of poseBones.entries()){
        bone.position.lerp(blendFrom[i].position,old);
        bone.quaternion.slerp(blendFrom[i].quaternion,old);
      }
      model.updateWorldMatrix(true,true);
    }
  }

  pose('idle');
  function setRigOffsets(offsets={}){
    const signature=JSON.stringify(offsets);
    if(signature===offsetSignature)return;
    offsetSignature=signature;
    // Calibration uses the original driver rest rather than an active clip.
    activeClip?.stop();
    activeClip=undefined;
    rebind(offsets);
    apply(currentMode||'idle',elapsed,lastFace);
  }
  return {pose,step,setRigOffsets,reset:()=>pose('neutral',0,{autoBlink:false}),
    duration:name=>clips.get(name==='ride'?'sit':name)?.duration??(name==='hit'?.57:.75),
    features:{mappedBones:poseBones.length,eyeBones:eyes.map(eye=>eye.name),expressions:Object.keys(expressions)},
    dispose(){mixer.stopAllAction();mixer.uncacheRoot(source);}};
}
