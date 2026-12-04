import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createParkStone} from '../src/world-v1/park-stone.js';

function mapped(name){
 const m=new THREE.MeshStandardMaterial();
 m.name=name;
 m.map=new THREE.Texture();m.normalMap=new THREE.Texture();m.roughnessMap=new THREE.Texture();
 return m;
}
function compile(m){
 const {vertexShader,fragmentShader}=THREE.ShaderLib.standard;
 const shader={vertexShader,fragmentShader,uniforms:{}};
 m.onBeforeCompile(shader);
 return shader;
}

test('both types of park paving share a night uniform and a single reflected gate-window mask',()=>{
 const stone=createParkStone(),a=mapped('E2_paving'),b=mapped('W1_E2_paving');
 stone.install(a);stone.install(b);
 const aa=compile(a),bb=compile(b);
 assert.equal(aa.uniforms.parkWindowMask.value,bb.uniforms.parkWindowMask.value);
 assert.equal(aa.uniforms.parkNight.value,0);stone.update(.75);
 assert.equal(bb.uniforms.parkNight.value,.75);
 assert.equal(aa.uniforms.parkNight.value,.75);
 const {image}=aa.uniforms.parkWindowMask.value;
 const pixel=(x,y)=>image.data[Math.floor((y-4)/32*image.height)*image.width+Math.floor((x+32)/64*image.width)];
 assert.ok(pixel(11.2,7)>150);
 assert.equal(pixel(0,8),0);
 assert.equal(pixel(-30,16),0);
 stone.dispose();
});

test('mapped masonry uses weathering without lamp reflections or material substitution',()=>{
 const stone=createParkStone(),wall=mapped('E2_stone_dark'),skin=mapped('Skin');
 const albedo=wall.map,normal=wall.normalMap,roughness=wall.roughnessMap,untouched=skin.onBeforeCompile;
 stone.install(wall);const wrapped=wall.onBeforeCompile;stone.install(wall);stone.install(skin);
 assert.equal(wall.onBeforeCompile,wrapped);assert.equal(skin.onBeforeCompile,untouched);
 assert.equal(wall.map,albedo);assert.equal(wall.normalMap,normal);assert.equal(wall.roughnessMap,roughness);
 const shader=compile(wall);assert.ok(shader.uniforms.parkNight);assert.equal(shader.uniforms.parkWindowMask,undefined);
 stone.dispose();
});
