import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createProductionLighting} from '../src/production-lighting.js';

test('authored indoor fixtures remain on by day while the fixed light pool retains exterior night operation',()=>{
  const scene=new THREE.Scene(),lighting=createProductionLighting({scene,markers:[{id:'hall-interior',position:{x:0,y:4,z:0},intensity:110},{id:'street',position:{x:4,y:3,z:0},intensity:100}]}),camera={position:new THREE.Vector3(0,2,0)};
  lighting.update(1,0,camera);const lights=scene.children[0].children;assert.equal(lights.length,8);assert.ok(lights[0].intensity>50);assert.equal(lights[0].distance,32);assert.equal(lights[1].intensity,2.5);
  lighting.update(2,1,camera);assert.ok(lights[0].intensity>70);assert.equal(lights[1].intensity,40);assert.ok(lights.every(l=>!l.castShadow));
  lighting.dispose();assert.equal(scene.children.length,0);
});
