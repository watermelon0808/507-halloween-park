import * as THREE from 'three';

const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const GHOST_TAIL_MORPHS=Object.freeze(['RushTail','TurnLeft','TurnRight','BrakeBounce','BreathAndHands']);

// Only five scalar weights are updated. The authored position/normal deltas
// stay immutable and run through Three's native instanced morph texture.
export function updateGhostTailMorph(state,pose,position,time,{reducedMotion=false,yaw:actorYaw}={}){
 const dt=state.time===undefined?0:clamp(time-state.time,0,.1),previous=state.position;
 const velocity=pose.refinedVelocity??pose.velocity??(previous&&dt>0?{x:(position.x-previous.x)/dt,y:(position.y-previous.y)/dt,z:(position.z-previous.z)/dt}:{x:0,y:0,z:0});
 const priorVelocity=state.velocity,acceleration=pose.refinedAcceleration??pose.acceleration??(priorVelocity&&dt>0?{x:(velocity.x-priorVelocity.x)/dt,y:(velocity.y-priorVelocity.y)/dt,z:(velocity.z-priorVelocity.z)/dt}:{x:0,y:0,z:0});
 state.position??={x:0,y:0,z:0};state.velocity??={x:0,y:0,z:0};Object.assign(state.position,position);Object.assign(state.velocity,velocity);state.time=time;
 if(reducedMotion&&state.weights)return state.weights;
 const speed=Math.hypot(velocity.x,velocity.y,velocity.z),horizontal=Math.hypot(velocity.x,velocity.z),yaw=actorYaw??pose.routeYaw??pose.yaw??0;
 const localAccelerationX=Math.cos(yaw)*acceleration.x-Math.sin(yaw)*acceleration.z;
 const turn=(velocity.z*acceleration.x-velocity.x*acceleration.z)/(horizontal*horizontal+.1),lateral=horizontal>.05?.45*Math.tanh(-localAccelerationX*.025-turn*.12):0;
 const braking=Math.max(0,-(velocity.x*acceleration.x+velocity.y*acceleration.y+velocity.z*acceleration.z)/Math.max(.1,speed));
 const targets=state.targets??={};Object.assign(targets,{RushTail:.88*Math.tanh(speed/14),TurnLeft:Math.max(0,-lateral),TurnRight:Math.max(0,lateral),BrakeBounce:.45*Math.tanh(braking/20),BreathAndHands:.06+.06*clamp(pose.breath??.5)});
 if(!state.weights){state.weights={...targets};state.rushVelocity=0;state.turnSigned=lateral;return state.weights;}
 if(dt===0)return state.weights;
 // Exact critically damped step for a constant target; stable across frame
 // rates and pauses. The separate brake shape curls the tail forward on release.
 const w=14,y=state.weights.RushTail-targets.RushTail,j=state.rushVelocity+w*y,decay=Math.exp(-w*dt);
 state.weights.RushTail=clamp(targets.RushTail+(y+j*dt)*decay);state.rushVelocity=(state.rushVelocity-w*j*dt)*decay;
 state.turnSigned+=(lateral-state.turnSigned)*(1-Math.exp(-dt/.18));state.weights.TurnLeft=Math.max(0,-state.turnSigned);state.weights.TurnRight=Math.max(0,state.turnSigned);
 for(let i=3;i<GHOST_TAIL_MORPHS.length;i++){const name=GHOST_TAIL_MORPHS[i],tau=name==='BrakeBounce'?(targets[name]>state.weights[name]?.08:.25):.25;state.weights[name]+=(targets[name]-state.weights[name])*(1-Math.exp(-dt/tau));}
 return state.weights;
}

export function transformAuthoredMorphs(geometry,matrix){
 const linear=new THREE.Matrix3().setFromMatrix4(matrix),normalMatrix=new THREE.Matrix3().getNormalMatrix(matrix);
 for(const attribute of geometry.morphAttributes.position||[]){if(geometry.morphTargetsRelative)attribute.applyMatrix3(linear);else attribute.applyMatrix4(matrix);}
 for(const attribute of geometry.morphAttributes.normal||[]){if(geometry.morphTargetsRelative)attribute.applyMatrix3(normalMatrix);else attribute.applyNormalMatrix(normalMatrix);}
}

export function prepareInstancedGhostMorph(mesh,node){
 const names=node.morphTargetDictionary||{},scratch={morphTargetInfluences:new Array((mesh.geometry.morphAttributes.position||[]).length).fill(0)};
 // r186 allocates rows using mesh.count. Preallocate while count=CAPACITY;
 // allocating after count=0 creates an empty texture and setMorphAt overruns it.
 if(scratch.morphTargetInfluences.length){mesh.setMorphAt(0,scratch);mesh.morphTexture.needsUpdate=true;}
 return{morphNames:names,morphObject:scratch};
}

export function makeRefinedGhostMaterial(source,{face=false}={}){
 if(!source.isMeshBasicMaterial)throw new Error('Refined ghost must export native KHR_materials_unlit');
 const material=source.clone();material.transparent=true;material.alphaHash=false;material.depthWrite=false;material.side=THREE.FrontSide;material.opacity=Math.min(face?.84:.48,source.opacity);material.toneMapped=false;material.fog=true;
 material.onBeforeCompile=shader=>{
  shader.uniforms.kGhostFace={value:face?1:0};
  shader.vertexShader='attribute float spiritAlpha; varying float vGhostAlpha; varying vec3 vGhostViewNormal; varying vec3 vGhostViewDirection; varying float vGhostFront;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <morphtarget_vertex>',`#include <morphtarget_vertex>
   vec3 kGhostNormal=normal;
   #ifdef USE_MORPHNORMALS
    kGhostNormal*=morphTargetBaseInfluence;
    for(int i=0;i<MORPHTARGETS_COUNT;i++) kGhostNormal+=getMorph(gl_VertexID,i,1).xyz*morphTargetInfluences[i];
   #endif
   vec3 kGhostForward=vec3(0.0,0.0,-1.0);
   #ifdef USE_INSTANCING
    kGhostNormal=mat3(instanceMatrix)*kGhostNormal;
    kGhostForward=mat3(instanceMatrix)*kGhostForward;
   #endif
   vGhostViewNormal=normalize(normalMatrix*kGhostNormal); vGhostAlpha=spiritAlpha;`);
  shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
   vGhostViewDirection=normalize(-mvPosition.xyz);
   vGhostFront=dot(normalize(mat3(modelViewMatrix)*kGhostForward),vGhostViewDirection);`);
  shader.fragmentShader='uniform float kGhostFace; varying float vGhostAlpha; varying vec3 vGhostViewNormal; varying vec3 vGhostViewDirection; varying float vGhostFront;\n'+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   float kFacing=clamp(abs(dot(normalize(vGhostViewNormal),normalize(vGhostViewDirection))),0.0,1.0);
   float kSoftVolume=pow(kFacing,0.38);
   float kFrontFace=smoothstep(-0.05,0.25,vGhostFront);
   diffuseColor.a*=vGhostAlpha*mix(kSoftVolume,kFrontFace,kGhostFace);
   diffuseColor.rgb*=mix(0.82+0.18*kFacing,1.0,kGhostFace);`);
 };
 material.customProgramCacheKey=()=> 'ghost-k-native-unlit-soft-volume-v1';
 return material;
}
