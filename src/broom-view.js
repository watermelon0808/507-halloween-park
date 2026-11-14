import * as THREE from 'three';
import { getActionState, isActionBusy } from './action-rules.js';
import { createBroomModel } from './broom-model.js';

export function createBroomView(camera){
  const root=new THREE.Group();root.name='broom-first-person';root.visible=false;camera.add(root);
  const model=createBroomModel();model.position.set(.12,-.48,-.72);root.add(model);
  // Real arms are provided by createFirstPersonHands, using the avatar geometry.
  return{root,getHandTargets(){const result={};for(const side of ['left','right']){const marker=model.getObjectByName('broom-grip-'+side);if(marker)result[side]=camera.worldToLocal(marker.getWorldPosition(new THREE.Vector3()));}return result;},getGripAxis(){return model.getWorldDirection(new THREE.Vector3());},update(active,time,bank=0,moving=false,action=null){
    const state=getActionState(action,time),transition=isActionBusy(action,time)&&action.kind.startsWith('broom-');
    root.visible=!!active;if(!root.visible)return;
    const scale=transition?(action.kind==='broom-takeoff'?THREE.MathUtils.smoothstep((time-action.startAt)/.45,0,1):state.mount):1;
    root.scale.setScalar(Math.max(.001,scale));
    root.position.y=Math.sin(time*2.8)*.012-(1-scale)*.28;root.rotation.z=bank*.035+(1-scale)*-.4;root.rotation.x=moving?-.025:0;
  },dispose(){root.removeFromParent();}};
}
