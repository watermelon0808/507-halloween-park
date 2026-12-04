import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import * as THREE from 'three';
import { FogTiles } from '../overlay/src/world-v1/vfx-001-fog-tiles.js';
import { ParkFogPass } from '../overlay/src/world-v1/vfx-001-fog.js';
import { createVfxLayout } from '../../../.runtime/507-vfx-001-playable/src/world-v1/vfx-001-layout.js';

const origin='http://127.0.0.1:9031';
const {world}=await (await fetch(origin+'/api/world')).json();
const layout=createVfxLayout(world,new THREE.Scene());
const authoredLights=Object.values(world).flatMap(v=>[...(v?.lightMarkers??[]),...(Array.isArray(v?.lights)?v.lights:[])])
  .filter(l=>Array.isArray(l.game??l.position)).map(l=>({...l,position:new THREE.Vector3(...(l.game??l.position)),intensity:l.candela??25}));
layout.update({time:10,nightBlend:1,lights:[],washLights:[],authoredLights});
const camera=new THREE.PerspectiveCamera(46,16/9,.06,2400),pass=new ParkFogPass(camera);
const {tiles}=pass, pos=new THREE.Vector3(),offset=new THREE.Vector3(),clip=new THREE.Vector4(),axis=new THREE.Quaternion();
let seed=170511;function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
const samples=[];
const sites=[['entry',[12,8,83],[-3,14,25],46],['street',[-3,6.4,-64],[0,8.5,-119],46],['lake',[-32,8,-228],[35,24,-399],56],
  ['inside cloud',[0,4.35,-24],[0,4.35,-80],68],['above',[78,68,-100],[0,2,-80],62]];
for(const [name,eye,look,fov] of sites){
  camera.fov=fov;camera.updateProjectionMatrix();camera.position.fromArray(eye);camera.lookAt(...look);camera.updateMatrixWorld(true);
  pass.update({time:10,nightBlend:1,quality:'medium',enabled:true,reducedMotion:true});
  pass.frustum.setFromProjectionMatrix(pass.vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  pass.select(layout.volumes,pass.volumeList,17,false);
  tiles.reset();let checked=0;
  for(let i=0;i<pass.volumeList.length;i++){
    const {r,fade}=pass.volumeList[i];if(!fade)continue;
    const center=new THREE.Vector4(...r.center,r.density),radius=new THREE.Vector4(...r.radius,r.kind==='beam'?1:0);
    const direction=new THREE.Vector4(...(r.direction??[0,1,0]),0).normalize();
    tiles.add(i,center,radius,direction,pass.vp,.000001,720,405);
    axis.setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(direction.x,direction.y,direction.z));
    for(let j=0;j<1600;j++){
      // Include the support boundary as well as interior samples.
      offset.set(random()*2-1,random()*2-1,random()*2-1).normalize().multiplyScalar(j%2===0?1:random());
      offset.set(offset.x*radius.x,offset.y*radius.y,offset.z*radius.z);
      if(radius.w)offset.applyQuaternion(axis);
      pos.set(center.x,center.y,center.z).add(offset);
      clip.set(pos.x,pos.y,pos.z,1).applyMatrix4(pass.vp);
      if(clip.w<.00001)continue;
      const u=clip.x/clip.w*.5+.5,v=clip.y/clip.w*.5+.5;
      if(u<=0||u>=1||v<=0||v>=1)continue;
      for(const [du,dv] of [[0,0],[-.99/720,0],[.99/720,0],[0,-.99/405],[0,.99/405]]){
        const x=THREE.MathUtils.clamp(Math.floor((u+du)*32),0,31),y=THREE.MathUtils.clamp(Math.floor((v+dv)*18),0,17);
        assert.ok(tiles.bytes[(y*32+x)*4+(i>>3)] & (1<<(i&7)),name+' missing '+r.id);checked++;
      }
    }
  }
  let tests=0,empty=0;
  for(let idx=0;idx<tiles.bytes.length;idx+=4){
    let bits=0;
    for(let k=0;k<4;k++)for(let b=0;b<8;b++)bits+=(tiles.bytes[idx+k]>>b)&1;
    tests+=bits;if(bits===0)empty++;
  }
  samples.push({site:name,selected:pass.volumeList.length,meanCandidatesPerTile:Number((tests/576).toFixed(2)),
    emptyScreenFraction:Number((empty/576).toFixed(4)),verifiedFootprintPoints:checked});
}
pass.dispose();
const out={origin,method:'Live world marker set and exact production frustum/volume selection replay. Original vs tiled possible tests, 720x405 fog field. Checks random ellipsoid support plus a one-texel footprint; not a frame-rate measurement.',samples};
console.log(JSON.stringify(out,null,2));
await writeFile(new URL('tiles-test.json',import.meta.url),JSON.stringify(out,null,2));
