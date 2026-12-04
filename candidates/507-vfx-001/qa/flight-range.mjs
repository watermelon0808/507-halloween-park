import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import * as THREE from 'three';
import {ParkFogPass} from '../overlay/src/world-v1/vfx-001-fog.js';
import {createVfxLayout} from '../../../.runtime/507-vfx-001-playable/src/world-v1/vfx-001-layout.js';
const {world}=await(await fetch('http://127.0.0.1:9031/api/world')).json();
const layout=createVfxLayout(world,new THREE.Scene());
const authoredLights=Object.values(world).flatMap(v=>[...(v?.lightMarkers??[]),...(Array.isArray(v?.lights)?v.lights:[])])
  .filter(l=>Array.isArray(l.game??l.position)).map(l=>({...l,position:new THREE.Vector3(...(l.game??l.position)),intensity:l.candela??25}));
layout.update({time:10,nightBlend:1,lights:[],washLights:[],authoredLights});
const camera=new THREE.PerspectiveCamera(55,16/9,.06,2400),pass=new ParkFogPass(camera);
const sites=[
 ['gate',[12,8,83],[-3,14,25],46],['street',[-3,6.4,-64],[0,8.5,-119],46],['lake',[-32,8,-228],[35,24,-399],56],
 ['capture06',[70,75,38],[-15,7,-140],55],
 ['side overview',[242,160,-146],[0,4,-146],66],
 ['south aerial',[46,153,133],[0,2,-170],60],
 ['edge height',[20,35,-46],[0,4,-115],62],
];
function classify(r){
 if(r.id.startsWith('moon-lake-')||r.id.startsWith('boardwalk-')||r.id==='queue-wheel'||r.id.startsWith('lake-performance-'))return 'lake';
 if(r.id.startsWith('queue-')||r.id.startsWith('exhibit:'))return 'rides';
 if(r.id.startsWith('forum-'))return 'forum';
 if(r.center[2]>=0)return 'entrance';
 return 'street';
}
const rows=[];
for(const [label,eye,target,fov] of sites){
 camera.position.fromArray(eye);camera.fov=fov;camera.updateProjectionMatrix();camera.lookAt(...target);camera.updateMatrixWorld(true);
 pass.frustum.setFromProjectionMatrix(pass.vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
 pass.update({time:10,nightBlend:1,quality:'medium',enabled:true,reducedMotion:true});
 const inspect=range=>{
   for(const state of Object.values(pass.selectionState))state.initialized=false;
   pass.select(layout.volumes,pass.volumeList,17,false,range);
   return pass.volumeList.map(({r,fade})=>({id:r.id,area:classify(r),fade:+fade.toFixed(6),distance:+camera.position.distanceTo(new THREE.Vector3(...r.center)).toFixed(1)}));
 };
 const old=inspect(270),current=inspect(pass.viewDistance());
 if(eye[1]<=35)assert.deepEqual(old,current,label);
 const distribution={};
 for(const r of current)if(r.fade>0){distribution[r.area]=(distribution[r.area]??0)+1;}
 rows.push({label,eye,target,fov,oldRange:270,newRange:+pass.viewDistance().toFixed(3),groundMatches:eye[1]<=35?true:null,distribution,old,current});
}
pass.dispose();
await writeFile(new URL('flight-range.json',import.meta.url),JSON.stringify({method:'9031 map and authored fixtures; actual 17-slot fog selection replay, frozen camera. The source-to-camera distance in this list is to the volume center; raymarching clips to near/far ends of its extent.',rows},null,2));
console.log(rows.map(({label,newRange,distribution})=>({label,newRange,distribution})));
