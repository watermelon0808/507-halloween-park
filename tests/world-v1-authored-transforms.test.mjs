import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {freezeAuthoredMatrices} from '../src/world-v1/authored-transforms.js';

function fixture(){
 const scene=new THREE.Scene(),root=new THREE.Group();root.name='authored:fixture';root.position.set(20,4,-30);scene.add(root);
 const street=new THREE.Group();street.name='street';street.rotation.y=.7;street.scale.set(1.2,2,1.3);root.add(street);
 for(let i=0;i<12;i++){const mesh=new THREE.Mesh(new THREE.BoxGeometry(1,2,1),new THREE.MeshStandardMaterial());mesh.name='wall-'+i;mesh.position.set(i,2,-i*.4);street.add(mesh);}
 for(const [name,extra]of [['motion-pivot',{}],['bell',{lifeBellPivot:true}],['contact',{lifeContactPivot:true}],['unbatch',{runtime_no_batch:true}],['callback',{}]]){const pivot=new THREE.Group();pivot.name=name;pivot.userData=extra;pivot.position.set(2,1,4);if(name==='callback')pivot.onBeforeRender=()=>{};pivot.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial()));street.add(pivot);}
 scene.updateMatrixWorld(true);return{scene,root};
}
function matrices(root){const entries=[];root.traverse(n=>entries.push([n.name,n.matrixWorld.toArray()]));return entries;}

test('static world matrices stay exact while metadata, interaction and callback subtrees keep updating',()=>{
 const a=fixture(),b=fixture(),before=matrices(a.root),stats=freezeAuthoredMatrices(a.root,{excludedNodes:new Set(['motion-pivot'])});assert.deepEqual(matrices(a.root),before);assert.equal(stats.frozenNodes,14);assert.equal(stats.dynamicNodes,10);
 let composes=0;for(const x of[a.root,b.root])x.traverse(n=>{const compose=n.updateMatrix;n.updateMatrix=function(){composes++;return compose.call(this);};});
 for(let frame=0;frame<4;frame++){
  for(const f of[a,b])for(const name of['motion-pivot','bell','contact','unbatch','callback']){const n=f.root.getObjectByName(name);n.rotation.y=frame*.23;n.position.y=1+frame*.1;}
  a.scene.updateMatrixWorld(true);b.scene.updateMatrixWorld(true);assert.deepEqual(matrices(a.root),matrices(b.root),'Every named world matrix matches unoptimized hierarchy');
 }
 assert.ok(composes>0);let optimized=0,reference=0;
 for(const [f,increment]of[[a,()=>optimized++],[b,()=>reference++]])f.root.traverse(n=>{const compose=n.updateMatrix;n.updateMatrix=function(){increment();return compose.call(this);};});
 a.scene.updateMatrixWorld(true);b.scene.updateMatrixWorld(true);assert.equal(optimized,10);assert.equal(reference,24);assert.equal(a.root.getObjectByName('wall-0').matrixAutoUpdate,false);assert.equal(a.root.getObjectByName('bell').matrixAutoUpdate,true);
});

test('a live ride-bound pivot can be reparented without freezing its children or changing their world pose',()=>{
 const a=fixture(),b=fixture(),excludedNodes=new Set(['motion-pivot']);freezeAuthoredMatrices(a.root,{excludedNodes});
 for(const f of[a,b]){const ride=new THREE.Group();ride.name='ride';ride.position.set(40,10,-70);f.scene.add(ride);ride.add(f.root.getObjectByName('motion-pivot'));ride.rotation.z=.32;f.scene.updateMatrixWorld(true);}
 assert.deepEqual(matrices(a.scene.getObjectByName('ride')),matrices(b.scene.getObjectByName('ride')));assert.equal(a.scene.getObjectByName('motion-pivot').matrixWorldAutoUpdate,true);
});

test('real life-common Blender bell/contact pivots remain dynamic and exact rather than becoming frozen decorations',()=>{
 const bytes=fs.readFileSync('assets/production/world-v1/lived-in-park/staging/life-common.glb'),json=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12))),nodes=json.nodes.map(def=>{
  const n=new THREE.Group();n.name=THREE.PropertyBinding.sanitizeNodeName(def.name||'');n.userData={...def.extras};if(def.matrix)n.matrix.fromArray(def.matrix).decompose(n.position,n.quaternion,n.scale);else{if(def.translation)n.position.fromArray(def.translation);if(def.rotation)n.quaternion.fromArray(def.rotation);if(def.scale)n.scale.fromArray(def.scale);}return n;
 });for(const [i,def]of json.nodes.entries())for(const child of def.children||[])nodes[i].add(nodes[child]);const root=new THREE.Group();for(const index of json.scenes[json.scene||0].nodes)root.add(nodes[index]);root.updateMatrixWorld(true);const before=matrices(root),stats=freezeAuthoredMatrices(root);assert.deepEqual(matrices(root),before);
 const bells=nodes.filter(n=>n.userData.lifeBellPivot),contacts=nodes.filter(n=>n.userData.lifeContactPivot);assert.equal(bells.length,2);assert.equal(contacts.length,2);for(const n of[...bells,...contacts])assert.equal(n.matrixAutoUpdate,true);assert.ok(stats.frozenNodes>0);assert.equal(stats.frozenNodes+stats.dynamicNodes,before.length);
 const bell=bells[0],position=new THREE.Vector3();bell.getWorldPosition(position);bell.rotation.z+=.2;root.updateMatrixWorld(true);assert.notDeepEqual(bell.matrixWorld.toArray(),before.find(([name])=>name===bell.name)[1]);
});
