import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createParkServer} from '../server.mjs';

test('crafted entrance is a bounded real GLB, keeps the walking passage open and serves without exposing editable source',async t=>{
  const bytes=await readFile(new URL('../assets/park/crafted-entrance.glb',import.meta.url));
  const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  const model=gltf.scene;model.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(model);assert.ok(bounds.max.y<=14.6&&bounds.min.y>=-.15);
  let triangles=0,draws=0;model.traverse(object=>{if(object.isMesh){draws++;triangles+=(object.geometry.index?.count??object.geometry.attributes.position.count)/3;}});
  assert.ok(draws<=30&&triangles<65000);assert.ok(bytes.length<3*1024*1024);
  for(const x of [-8,-4,0,4,8]){
    const ray=new THREE.Raycaster(new THREE.Vector3(x,1.6,52),new THREE.Vector3(0,0,1),0,8);
    assert.equal(ray.intersectObject(model,true).length,0,'entrance passage remains clear at standing height');
  }
  const app=await createParkServer({port:0,host:'127.0.0.1'});t.after(()=>app.close());
  const response=await fetch(`${app.url}/assets/park/crafted-entrance.glb`);assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'model/gltf-binary');
  assert.equal((await response.arrayBuffer()).byteLength,bytes.length);
  assert.equal((await fetch(`${app.url}/assets/park/crafted-entrance.blend`)).status,404);
  assert.equal((await fetch(`${app.url}/assets/park/../server.mjs`)).status,404);
});
