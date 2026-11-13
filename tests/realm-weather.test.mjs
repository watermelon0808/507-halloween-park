import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createRealmWeather} from '../src/realm-weather.js';

test('regional weather stays outside buildings and dry sea city, respects reduced motion and keeps a single bounded particle buffer',()=>{
  const scene=new THREE.Scene(),effect=createRealmWeather(scene),object=effect.object,buffer=object.geometry.attributes.position.array;
  const params={joined:true,zone:{id:'forest',floor:0,buildings:[]},position:{x:10,y:0,z:10},time:7001,night:1};
  effect.update(params);assert.ok(object.visible);assert.equal(buffer.length,512*3);assert.equal(scene.children.length,1);
  effect.update({...params,lowQuality:true,reducedMotion:true});assert.equal(object.geometry.drawRange.count,128);assert.equal(object.material.uniforms.uTime.value,0);assert.equal(object.geometry.attributes.position.array,buffer);
  effect.update({...params,zone:{...params.zone,buildings:[{position:{x:10,y:0,z:10},width:8,depth:8,height:5}]}});assert.equal(object.visible,false);
  effect.update({...params,zone:{id:'ocean',floor:-42,buildings:[]},position:{x:444,y:-46,z:-11},underwater:false});assert.equal(object.visible,false);
  effect.update({...params,zone:{id:'ocean',floor:-42,buildings:[]},position:{x:444,y:-46,z:-11},underwater:true});assert.equal(object.visible,true);
  effect.update({...params,relic:true});assert.equal(object.visible,false);
  let geometries=0,materials=0;object.geometry.addEventListener('dispose',()=>geometries++);object.material.addEventListener('dispose',()=>materials++);effect.dispose();effect.dispose();assert.equal(geometries,1);assert.equal(materials,1);assert.equal(scene.children.length,0);
});
