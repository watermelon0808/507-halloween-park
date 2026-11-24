import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';

// Run the actual scene render closure with a CPU stand-in for Three's render
// entry. WebGL and image decoding are deliberately outside this check.
const source=fs.readFileSync(new URL('../src/world-v1/scene.js',import.meta.url),'utf8');
const body=source.slice(source.indexOf(' function render(dt){'),source.indexOf(' function setQuality(value)'));
assert.match(body,/function render\(dt\)/);
const renderFor=new Function('scene','post','reflectionUpdate','world',
 'let auxiliaryFrame=0,viewRefreshTime=0;\n'+body+';return render;');

function fixture(){
 const scene=new THREE.Scene(),parent=new THREE.Group(),camera=new THREE.PerspectiveCamera();scene.add(parent,camera);
 const bone=new THREE.Bone(),tip=new THREE.Bone();bone.add(tip);tip.position.y=1;
 const geometry=new THREE.BoxGeometry();const count=geometry.attributes.position.count;
 geometry.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(new Uint16Array(count*4),4));
 const weights=new Float32Array(count*4);for(let i=0;i<count;i++)weights[i*4]=1;
 geometry.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
 const skinned=new THREE.SkinnedMesh(geometry,new THREE.MeshStandardMaterial());skinned.add(bone);parent.add(skinned);skinned.bind(new THREE.Skeleton([bone,tip]));
 const instances=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial(),2);parent.add(instances);
 let updates=0;const originalUpdate=scene.updateMatrixWorld;scene.updateMatrixWorld=function(...args){updates++;return originalUpdate.apply(this,args);};
 function pose(frame){parent.position.set(frame*3,2,-4);parent.rotation.y=frame*.2;bone.rotation.z=frame*.3;tip.position.x=frame*.4;camera.position.set(frame,6,8);instances.setMatrixAt(0,new THREE.Matrix4().makeTranslation(frame,0,0));instances.setMatrixAt(1,new THREE.Matrix4().makeTranslation(-frame,2,1));instances.instanceMatrix.needsUpdate=true;}
 function snapshot(){skinned.skeleton.update();const world=[];scene.traverse(n=>world.push(n.matrixWorld.toArray()));return {world,bones:Array.from(skinned.skeleton.boneMatrices),instances:Array.from(instances.instanceMatrix.array),count:instances.count};}
 const samples=[],post={render(dt,enabled){assert.equal(enabled,true);assert.equal(dt,1/60);for(let pass=0;pass<2;pass++){if(scene.matrixWorldAutoUpdate===true)scene.updateMatrixWorld();samples.push(snapshot());}}};
 return {scene,post,pose,samples,updates:()=>updates};
}

test('main and mirror share one current world traversal with equivalent moving parents, bones, camera and instances',()=>{
 const baseline=fixture(),optimized=fixture(),reflection={frames:0,beginFrame(){this.frames++;}},render=renderFor(optimized.scene,optimized.post,reflection);
 for(let frame=1;frame<=3;frame++){baseline.pose(frame);optimized.pose(frame);baseline.post.render(1/60,true);render(1/60);assert.equal(optimized.scene.matrixWorldAutoUpdate,true);}
 assert.deepEqual(optimized.samples,baseline.samples);assert.equal(baseline.updates(),6);assert.equal(optimized.updates(),3);assert.equal(reflection.frames,3);
});

test('render restores the caller flag after a failed pass and respects externally managed matrices',()=>{
 const scene=new THREE.Scene(),error=new Error('test render failure');
 const fail=renderFor(scene,{render(){assert.equal(scene.matrixWorldAutoUpdate,false);throw error;}},null);
 assert.throws(()=>fail(0),e=>e===error);assert.equal(scene.matrixWorldAutoUpdate,true);
 scene.matrixWorldAutoUpdate=false;scene.updateMatrixWorld=()=>assert.fail('caller owns matrix updates');
 const render=renderFor(scene,{render(){assert.equal(scene.matrixWorldAutoUpdate,false);}},null);render(0);assert.equal(scene.matrixWorldAutoUpdate,false);
});
