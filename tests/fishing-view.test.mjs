import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { getFishingPose } from '../src/fishing-view.js';

test('fishing cast winds up before its float flies to water, and both hands grip the same moving rod',()=>{
  const action={kind:'fishing-cast',startAt:10,effectAt:10.5,endAt:10.85};
  const state={x:-11,y:.29,z:26,yaw:0,action,fishing:{castAt:10,releaseAt:10.5,biteAt:13.5,escapeAt:16.5}};
  const before=getFishingPose(state,10.3),release=getFishingPose(state,10.5),flight=getFishingPose(state,10.75),land=getFishingPose(state,11.1);
  assert.ok(before.bob.distanceTo(before.tip)<.11);
  assert.ok(release.bob.distanceTo(release.tip)<1e-8);
  assert.ok(flight.bob.distanceTo(release.bob)>1);
  assert.ok(Math.abs(land.bob.x+5.8)<1e-8&&Math.abs(land.bob.z-18.5)<1e-8);
  const rotation=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),flight.facing);
  assert.ok(flight.handTargets.right.clone().applyQuaternion(rotation).add(flight.origin).distanceTo(flight.grip)<1e-8);
  assert.ok(Math.abs(flight.handTargets.left.clone().sub(flight.handTargets.right).length()-.2)<1e-8);
  assert.ok(getFishingPose(state,10.5-1e-5).bob.distanceTo(release.bob)<.001);
});
