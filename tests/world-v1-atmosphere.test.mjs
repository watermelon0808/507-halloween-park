import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createAuthoredAtmosphere} from '../src/world-v1/atmosphere.js';

function fixture(){
 const root=new THREE.Group(),material=new THREE.MeshStandardMaterial({color:'#bfcbd4'}),ghost=new THREE.Group();ghost.name='ghost';ghost.position.set(5,3,-12);root.add(ghost);
 const cloth=new THREE.Mesh(new THREE.SphereGeometry(.5,8,4),material);ghost.add(cloth);
 const pumpkin=new THREE.Mesh(cloth.geometry,material);pumpkin.name='pumpkin';root.add(pumpkin);
 const wing=new THREE.Group();wing.name='wing';ghost.add(wing);
 const layout={nightNodes:['ghost'],animations:[{node:'ghost',type:'ghost',nightOnly:true,amplitude:.7,speed:.8,phase:2,wingNodes:[{node:'wing',side:1,axis:'x'}]}]};
 return{root,material,ghost,cloth,pumpkin,wing,layout};
}

test('night scenery fades independently of day props and samples late absolute time without accumulating offsets',()=>{
 const a=fixture(),b=fixture(),one=createAuthoredAtmosphere(a.root,a.layout),two=createAuthoredAtmosphere(b.root,b.layout);
 assert.equal(a.ghost.visible,false);assert.equal(a.cloth.material.opacity,0);assert.equal(a.pumpkin.material,a.material);assert.equal(a.material.transparent,false);
 one.update(1790000000,.5);assert.equal(a.ghost.visible,true);assert.equal(a.cloth.material.opacity,.5);assert.equal(a.material.opacity,1);
 one.update(1790000000.6,1);one.update(1790000000,1);two.update(1790000000,1);
 assert.ok(a.ghost.position.distanceTo(b.ghost.position)<1e-10);assert.ok(a.ghost.quaternion.angleTo(b.ghost.quaternion)<1e-7);assert.ok(a.wing.quaternion.angleTo(b.wing.quaternion)<1e-7);
 assert.ok(a.ghost.position.distanceTo(new THREE.Vector3(5,3,-12))<=.7);assert.deepEqual(one.stats(),{animatedNodes:1,nightNodes:1,visibleNightNodes:1,dayNodes:0,visibleDayNodes:0});
 one.update(1790000001,1,new THREE.Vector3(1000,3,1000));assert.equal(a.ghost.visible,false);
 one.update(1790000002,0);assert.equal(a.ghost.visible,false);assert.equal(a.cloth.material.opacity,0);one.dispose();two.dispose();
});

test('whole-world seasonal roots swap all day/night props at far regions while shared materials and actor pivots stay intact',()=>{
 const root=new THREE.Group(),day=new THREE.Group(),night=new THREE.Group();day.name='DAY';night.name='NIGHT';root.add(day,night);
 const shared=new THREE.MeshStandardMaterial({color:'#d08030'}),geometry=new THREE.BoxGeometry();
 const flower=new THREE.Mesh(geometry,shared),pumpkin=new THREE.Mesh(geometry,shared),bench=new THREE.Mesh(geometry,shared);flower.position.set(700,1,-650);pumpkin.position.copy(flower.position);day.add(flower);night.add(pumpkin);root.add(bench);
 const ghost=new THREE.Group();ghost.name='far-ghost';ghost.position.set(702,4,-650);night.add(ghost);
 const controller=createAuthoredAtmosphere(root,{dayNodes:['DAY'],nightNodes:['NIGHT'],animations:[{node:'far-ghost',type:'ghost',nightOnly:true,speed:1}]});
 controller.update(10,0,new THREE.Vector3(700,2,-650));assert.equal(day.visible,true);assert.equal(night.visible,false);assert.equal(flower.material.opacity,1);assert.equal(pumpkin.material.opacity,0);assert.equal(bench.material,shared);
 assert.notEqual(flower.material,pumpkin.material);assert.equal(flower.material.transparent,false);assert.equal(flower.material.alphaHash,true);assert.equal(flower.material.depthWrite,true);
 controller.update(11,1,new THREE.Vector3(700,2,-650));assert.equal(day.visible,false);assert.equal(night.visible,true);assert.equal(ghost.visible,true);assert.equal(flower.material.opacity,0);assert.equal(pumpkin.material.opacity,1);assert.equal(shared.opacity,1);
 controller.update(12,.5,new THREE.Vector3(700,2,-650));assert.equal(flower.material.opacity,.5);assert.equal(pumpkin.material.opacity,.5);
 controller.update(13,0,new THREE.Vector3(700,2,-650));assert.equal(night.visible,false);assert.equal(ghost.visible,false);controller.dispose();
});

test('missing authored pivots fail explicitly and reduced motion freezes continuous decorative movement',()=>{
 const a=fixture();assert.throws(()=>createAuthoredAtmosphere(a.root,{animations:[{node:'missing'}]}),/missing/);
 const controller=createAuthoredAtmosphere(a.root,a.layout,{reducedMotion:true});controller.update(10,1);const p=a.ghost.position.clone(),q=a.wing.quaternion.toArray();controller.update(1000,1);assert.deepEqual(a.ghost.position,p);assert.deepEqual(a.wing.quaternion.toArray(),q);
 controller.setReducedMotion(false);controller.update(1001,1);assert.ok(a.ghost.position.distanceTo(p)>.01);
 const pausedPosition=a.ghost.position.clone(),pausedWing=a.wing.quaternion.toArray();controller.setReducedMotion(true);controller.update(2000,1);assert.deepEqual(a.ghost.position,pausedPosition);assert.deepEqual(a.wing.quaternion.toArray(),pausedWing);controller.dispose();
});
