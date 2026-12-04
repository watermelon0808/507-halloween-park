import {Float32BufferAttribute,MathUtils,Quaternion,Vector3} from 'three';

const forearmAttribute='visitorBroomForearm';
const wristInfluence=/^(ForeArm_|Hand_|WristSupport|Knu_|Index|Middle|Ring|Pinky|Thumb)/;

export function createDayVisitorBroomViewArms(mesh,root,hands){
 const source=mesh.material,geometry=mesh.geometry;
 if(!geometry.getAttribute(forearmAttribute)){
  const joints=geometry.getAttribute('skinIndex'),weights=geometry.getAttribute('skinWeight');
  const influence=mesh.skeleton.bones.map(bone=>wristInfluence.test(bone.name) ? 1 : bone.name.startsWith('ElbowSupport') ? .28 : 0);
  const coverage=new Float32Array(weights.count);
  for(let vertex=0;vertex<weights.count;vertex++){
   const distal=weights.getX(vertex)*influence[joints.getX(vertex)]+weights.getY(vertex)*influence[joints.getY(vertex)]+
    weights.getZ(vertex)*influence[joints.getZ(vertex)]+weights.getW(vertex)*influence[joints.getW(vertex)];
   coverage[vertex]=MathUtils.smoothstep(distal,.2,.84);
  }
  geometry.setAttribute(forearmAttribute,new Float32BufferAttribute(coverage,1));
 }
 const masked=source.clone();
 masked.alphaHash=true;
 masked.onBeforeCompile=(shader,renderer)=>{
  source.onBeforeCompile(shader,renderer);
  shader.vertexShader='attribute float visitorBroomForearm;\nvarying float vVisitorBroomForearm;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvVisitorBroomForearm=visitorBroomForearm;');
  shader.fragmentShader='varying float vVisitorBroomForearm;\n'+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <alphahash_fragment>','diffuseColor.a*=vVisitorBroomForearm;\n#include <alphahash_fragment>');
 };
 masked.customProgramCacheKey=()=> source.customProgramCacheKey()+'|day-visitor-broom-view-forearms';
 const shoulders=Object.values(hands).map(hand=>hand.upper);
 const pivot=new Vector3(),axis=new Vector3(),position=new Vector3();
 const rotation=new Quaternion(),inverse=new Quaternion();
 return {
  pose(body,broom){
   // Frame the grip from the camera side around the shaft. A single rigid
   // transform preserves the forearm, wrist support and fingers as one pose.
   inverse.copy(root.getWorldQuaternion(rotation)).invert();
   broom.getWorldDirection(axis).applyQuaternion(inverse);
   root.worldToLocal(broom.getWorldPosition(pivot));
   pivot.addScaledVector(axis,-.41);
   rotation.setFromAxisAngle(axis,Math.PI*.94);
   body.position.sub(pivot).applyQuaternion(rotation).add(pivot);
   body.quaternion.premultiply(rotation);
   mesh.material=shoulders.some(shoulder=>{
    root.worldToLocal(shoulder.getWorldPosition(position));
    return position.z<-.025&&position.y>position.z*.84;
   })?masked:source;
  },
  reset(){mesh.material=source;},
  dispose(){mesh.material=source;masked.dispose();},
 };
}
