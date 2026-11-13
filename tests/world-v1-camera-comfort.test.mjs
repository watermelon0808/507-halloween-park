import test from 'node:test';import assert from 'node:assert/strict';
import {terrainSafeCameraEnd,cameraBodyOpacity,cameraSideAngles}from'../src/world-v1/camera-comfort.js';
test('camera clears a rising bank without shrinking into the head',()=>{const target={x:0,y:5.65,z:0},desired={x:0,y:5.5,z:5.5},end=terrainSafeCameraEnd(target,desired,{sampleFloor:p=>4+p.z*.4});assert.ok(end.y>6.5);for(let i=1;i<=12;i++){const t=i/12;assert.ok(target.y+(end.y-target.y)*t>=4+5.5*t*.4+.38-1e-9);}assert.equal(end.z,5.5);});
test('same-layer underground camera does not jump to surface above cave',()=>{const end=terrainSafeCameraEnd({x:0,y:-48.3,z:0},{x:0,y:-47.8,z:5.5},{sampleFloor:()=>-50});assert.equal(end.y,-47.8);});
test('unavoidable narrow space fades only character presentation',()=>{assert.equal(cameraBodyOpacity(.7),0);assert.equal(cameraBodyOpacity(2.4),1);assert.equal(cameraBodyOpacity(1.5)<1,true);assert.equal(cameraBodyOpacity(7.2,3),1);assert.equal(cameraSideAngles(.32)[0],.32);});
