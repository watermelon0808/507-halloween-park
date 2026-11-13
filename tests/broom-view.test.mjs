import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createBroomView } from '../src/broom-view.js';
import { createAction } from '../src/action-rules.js';

test('a takeoff or landing never exposes the first-person broom in a third-person camera',()=>{
  const camera=new THREE.PerspectiveCamera(65,16/9,.05,600),view=createBroomView(camera),root=camera.getObjectByName('broom-first-person');
  for(const kind of ['broom-takeoff','broom-land']){
    const action=createAction(kind,10);
    view.update(false,10.2,0,false,action);assert.equal(root.visible,false);
    view.update(true,10.2,0,false,action);assert.equal(root.visible,true);
    view.update(false,10.3,0,false,action);assert.equal(root.visible,false);
  }
  view.update(true,30);const shaft=root.getObjectByName('broom-wooden-shaft');camera.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(shaft);
  assert.ok(box.min.z < -1.3 && box.max.y<-.08 && box.max.x-box.min.x<.09,'the slender shaft stays below the eyes instead of becoming a near-camera tube');
  for(const grip of Object.values(view.getHandTargets())){
    const projected=grip.clone().project(camera);
    assert.ok(grip.z<-.5 && Math.abs(projected.x)<1 && Math.abs(projected.y)<.9,'both actual shaft grips stay inside the first-person view');
  }
  view.dispose();assert.equal(camera.getObjectByName('broom-first-person'),undefined);
});
