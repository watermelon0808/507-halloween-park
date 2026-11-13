import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {makeParkSurfaceData,createParkSurfaces} from '../src/park-surfaces.js';

test('locally generated paving is repeatable and contains distinct grout, normals and wetness',()=>{
  const first=makeParkSurfaceData('paving',32),second=makeParkSurfaceData('paving',32);
  assert.deepEqual(first,second);
  for(const channel of ['color','normal','roughness'])assert.equal(first[channel].length,32*32*4);
  const heights=new Set(),roughness=new Set();
  for(let i=0;i<first.color.length;i+=4){
    heights.add(first.color[i]);roughness.add(first.roughness[i]);
    assert.equal(first.normal[i+3],255);assert.ok(first.normal[i+2]>=127);
  }
  assert.ok(heights.size>60);assert.ok(roughness.size>40);
  assert.notDeepEqual(first.color,makeParkSurfaceData('wood',32).color);
});

test('surface resource ownership disposes shared maps once and keeps color maps in sRGB',()=>{
  const surfaces=createParkSurfaces({size:16}),resources=new Set();
  for(const material of Object.values(surfaces).filter(value=>value?.isMaterial)){
    resources.add(material);
    if(!material.map)continue;
    assert.equal(material.map.colorSpace,THREE.SRGBColorSpace);
    assert.equal(material.normalMap.colorSpace,THREE.NoColorSpace);
    for(const texture of [material.map,material.normalMap,material.roughnessMap]){
      assert.equal(texture.wrapS,THREE.RepeatWrapping);resources.add(texture);
    }
  }
  let disposed=0;for(const resource of resources)resource.addEventListener('dispose',()=>disposed++);
  surfaces.dispose();surfaces.dispose();assert.equal(disposed,resources.size);
});
