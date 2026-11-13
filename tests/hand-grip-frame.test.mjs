import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createSkeleton,createFirstPersonHands} from '../src/avatar.js';

test('held finger loops follow the actual rotating actor frame and the camera-local first-person targets',()=>{
  const actor=createSkeleton(),camera=new THREE.PerspectiveCamera(),fp=createFirstPersonHands(camera);
  const targets={left:{x:-.22,y:1.1,z:-.36},right:{x:.22,y:1.1,z:-.36}};
  for(const yaw of[0,1.3,-2.6]){
    actor.group.position.set(-500,-41.74,-10);actor.group.rotation.y=yaw;
    const axis=new THREE.Vector3(1,0,0).applyQuaternion(actor.group.quaternion);
    for(let i=0;i<60;i++)actor.update(1/60,{seated:true,handTargets:targets,handGrip:1,gripAxis:axis,time:10+i/60});
    camera.position.copy(actor.group.position).add(new THREE.Vector3(0,1.6,0));camera.rotation.set(.12,yaw+.4,0,'YXZ');camera.updateMatrixWorld();
    const cameraTargets={};
    for(const side of['left','right']){
      const desired=actor.group.localToWorld(new THREE.Vector3(...Object.values(targets[side]))),arm=actor.group.getObjectByName('skeleton-'+side+'-forearm');
      const center=arm.localToWorld(new THREE.Vector3(0,-.305,-.025));assert.ok(center.distanceTo(desired)<.035,'the finger loop must wrap the real point after a cart turn');
      cameraTargets[side]=camera.worldToLocal(desired.clone());
    }
    for(let i=0;i<60;i++)fp.update(1/60,{active:true,handTargets:cameraTargets,handGrip:1,gripAxis:axis,time:12+i/60});
    for(const side of['left','right']){
      const desired=actor.group.localToWorld(new THREE.Vector3(...Object.values(targets[side]))),arm=fp.group.getObjectByName('skeleton-'+side+'-forearm');
      const center=arm.localToWorld(new THREE.Vector3(0,-.305,-.025));assert.ok(center.distanceTo(desired)<.065,'FP uses the same world grip rather than a stale standing yaw');
    }
  }
  fp.dispose();actor.dispose();
});
