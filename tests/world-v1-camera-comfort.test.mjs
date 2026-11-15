import test from 'node:test';import assert from 'node:assert/strict';
import {terrainSafeCameraEnd,cameraBodyOpacity,cameraSideAngles,createCameraComfortOrientation,createCameraSoftOcclusionFade}from'../src/world-v1/camera-comfort.js';
import {Vector3,Quaternion,MeshStandardMaterial,Mesh,BoxGeometry,ShaderLib} from 'three';
test('camera clears a rising bank without shrinking into the head',()=>{const target={x:0,y:5.65,z:0},desired={x:0,y:5.5,z:5.5},end=terrainSafeCameraEnd(target,desired,{sampleFloor:p=>4+p.z*.4});assert.ok(end.y>6.5);for(let i=1;i<=12;i++){const t=i/12;assert.ok(target.y+(end.y-target.y)*t>=4+5.5*t*.4+.38-1e-9);}assert.equal(end.z,5.5);});
test('same-layer underground camera does not jump to surface above cave',()=>{const end=terrainSafeCameraEnd({x:0,y:-48.3,z:0},{x:0,y:-47.8,z:5.5},{sampleFloor:()=>-50});assert.equal(end.y,-47.8);});
test('unavoidable narrow space fades only character presentation',()=>{assert.equal(cameraBodyOpacity(.7),0);assert.equal(cameraBodyOpacity(2.4),1);assert.equal(cameraBodyOpacity(1.5)<1,true);assert.equal(cameraBodyOpacity(7.2,3),1);assert.equal(cameraSideAngles(.32)[0],.32);});

test('a camera at the true head keeps the current heading and never turns ninety degrees toward its right shoulder',()=>{
 const orient=createCameraComfortOrientation(),head=new Vector3(0,1.65,0),shoulder=head.clone().add(new Vector3(.82,0,0)),direction=new Vector3(0,0,-1),q=new Quaternion();orient(new Vector3(0,1.65,5.5),shoulder,head,direction,{reset:true},q);
 for(let i=0;i<12;i++){const before=q.clone();orient(head,shoulder,head,direction,{dt:1/60,limited:true},q);assert.ok(q.angleTo(before)<=4/60+1e-6);}
 assert.ok(q.angleTo(new Quaternion())<1e-6);
 const turned=new Vector3(-1,0,0);for(let i=0;i<40;i++)orient(head,shoulder,head,turned,{dt:1/60,limited:true},q);assert.ok(new Vector3(0,0,-1).applyQuaternion(q).distanceTo(turned)<1e-6,'the close view follows actual new input, not a fixed global direction');
});

test('leaving a close obstruction finishes orientation recovery rather than snapping on the first unrestricted frame',()=>{
 const orient=createCameraComfortOrientation(),head=new Vector3(),shoulder=new Vector3(.82,0,0),q=new Quaternion(),forward=new Vector3(0,0,-1),turned=new Vector3(-1,0,0);orient(head,shoulder,head,forward,{reset:true},q);orient(head,shoulder,head,turned,{dt:1/60,limited:true},q);
 for(let i=0;i<40;i++){const before=q.clone();orient(new Vector3(5,0,0),head,head,turned,{dt:1/60},q);assert.ok(q.angleTo(before)<=4/60+1e-6);}
 assert.ok(new Vector3(0,0,-1).applyQuaternion(q).distanceTo(turned)<1e-6);
});

test('local canvas fade patches only the selected shared material and restores its callbacks without changing opacity or depth',()=>{
 const cloth=new MeshStandardMaterial(),stone=new MeshStandardMaterial();cloth.name='E2_cloth';stone.name='E2_stone';const before={transparent:cloth.transparent,opacity:cloth.opacity,depthWrite:cloth.depthWrite,side:cloth.side},originalCompile=cloth.onBeforeCompile,originalKey=cloth.customProgramCacheKey,geometry=new BoxGeometry(),mesh=new Mesh(geometry,cloth),fade=createCameraSoftOcclusionFade(),head=new Vector3(1,2,3);
 fade.update([mesh,new Mesh(geometry,stone)],head,1/60);assert.equal(fade.stats().registeredMaterials,1);assert.deepEqual({transparent:cloth.transparent,opacity:cloth.opacity,depthWrite:cloth.depthWrite,side:cloth.side},before);assert.equal(stone.onBeforeCompile,originalCompile);
 const shader={vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader,uniforms:{}};cloth.onBeforeCompile(shader,{});assert.ok(shader.vertexShader.includes('instanceMatrix*cameraSoftFadePosition'));assert.ok(shader.fragmentShader.includes('cameraSoftFadeAmount*cameraSoftFadeLocal'));assert.equal(shader.uniforms.cameraSoftFadeCenter.value.distanceTo(head),0);assert.ok(shader.uniforms.cameraSoftFadeAmount.value>0);assert.ok(shader.fragmentShader.includes('#include <alphatest_fragment>'));
 for(let i=0;i<90;i++)fade.update(null,head,1/60);assert.equal(fade.stats().activeMaterials,0);assert.equal(shader.uniforms.cameraSoftFadeAmount.value,0);fade.dispose();assert.equal(cloth.onBeforeCompile,originalCompile);assert.equal(cloth.customProgramCacheKey,originalKey);geometry.dispose();cloth.dispose();stone.dispose();
});

test('disposing a streamed material removes the fade cache reference',()=>{
 const fade=createCameraSoftOcclusionFade(),material=new MeshStandardMaterial();material.name='E2_cloth';fade.update([{material}],new Vector3(),1/60);assert.equal(fade.stats().registeredMaterials,1);material.dispose();assert.equal(fade.stats().registeredMaterials,0);fade.dispose();
});

test('preparing camera canvas before asset compile makes first real activation uniform-only',()=>{
 const fade=createCameraSoftOcclusionFade(),cloth=new MeshStandardMaterial(),stone=new MeshStandardMaterial();cloth.name='E2_cloth';stone.name='E2_stone';const meshes=[{material:cloth},{material:[cloth,stone]}];fade.prepare(meshes);
 assert.deepEqual({prepared:fade.stats().preparationRegistrations,late:fade.stats().lateRegistrations,active:fade.stats().activeMaterials},{prepared:1,late:0,active:0});
 const shader={vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader,uniforms:{}};cloth.onBeforeCompile(shader,{});const version=cloth.version,compileCount=fade.stats().shaderCompiles;
 fade.update(meshes,new Vector3(),1/60,1,new Vector3(0,0,5));assert.equal(cloth.version,version,'first nearby occlusion must not request another shader program');assert.equal(fade.stats().shaderCompiles,compileCount);assert.equal(fade.stats().lateRegistrations,0);assert.equal(fade.stats().activeMaterials,1);assert.equal(shader.uniforms.cameraSoftFadeEnd.value.z,1.5);
 fade.dispose();cloth.dispose();stone.dispose();
});
