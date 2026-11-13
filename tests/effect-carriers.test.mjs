import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

test('authored effect GLB preserves axial +Z, outward finite normals, UV seams and open dense surfaces',async()=>{
  const bytes=await fs.readFile(new URL('../assets/park/effect-carriers.glb',import.meta.url));
  const report=JSON.parse(await fs.readFile(new URL('../assets/production/effect-carriers-v1/report.json',import.meta.url),'utf8'));
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),report.glbSha256);
  globalThis.ProgressEvent??=class{constructor(type,values){Object.assign(this,{type},values);}};
  const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  gltf.scene.updateMatrixWorld(true);assert.equal(gltf.scene.children.length,3);
  for(const[name,quads]of[['EFFECT_FIRE_VOLUME',256],['EFFECT_WATER_VOLUME',384]]){
    const mesh=gltf.scene.getObjectByName(name);assert.ok(mesh?.isMesh,name);assert.equal(mesh.position.length(),0);assert.ok(mesh.quaternion.angleTo(new THREE.Quaternion())<1e-7);
    const g=mesh.geometry,p=g.attributes.position,n=g.attributes.normal,uv=g.attributes.uv,b=new THREE.Box3().setFromObject(mesh);
    assert.equal(g.index.count/3,quads*2);assert.ok(Math.abs(b.min.z)<1e-6&&Math.abs(b.max.z-1)<1e-6,'emitter root is local Z0, tip local Z1');
    for(let i=0;i<p.count;i++){
      for(const value of[p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i),uv.getX(i),uv.getY(i)])assert.ok(Number.isFinite(value));
      assert.ok(Math.abs(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))-1)<1e-5);
      assert.ok(uv.getX(i)>=0&&uv.getX(i)<=1&&Math.abs(uv.getY(i)-p.getZ(i))<1e-6,'UV depth stays on authored axial depth');
      assert.ok(p.getX(i)*n.getX(i)+p.getY(i)*n.getY(i)>0,'smooth normals face outwards');
    }
    for(let i=0;i<g.index.count;i+=3){const z=[0,1,2].map(j=>p.getZ(g.index.getX(i+j)));assert.ok(Math.max(...z)-Math.min(...z)>1e-4,'no unintended end caps');}
    const rootRadius=name==='EFFECT_FIRE_VOLUME'?.03:.68;
    for(let i=0;i<p.count;i++)if(Math.abs(p.getZ(i))<1e-6)assert.ok(Math.abs(Math.hypot(p.getX(i),p.getY(i))-rootRadius)<1e-5);
  }
  const fog=gltf.scene.getObjectByName('FOG_RIBBON'),box=new THREE.Box3().setFromObject(fog);assert.ok(Math.abs(box.max.x-box.min.x-2)<1e-6&&Math.abs(box.max.y-box.min.y-1)<1e-6);assert.equal(fog.geometry.index.count/3,256);
});
