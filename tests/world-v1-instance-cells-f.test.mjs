import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {mergeEquivalentInstanceCells,partitionStaticInstances} from '../src/world-v1/spatial-instances.js';

function source(name,geometry,material,x=0){const n=new THREE.InstancedMesh(geometry,material,2),m=new THREE.Matrix4();n.name=name;n.setMatrixAt(0,m.makeTranslation(x,0,0));n.setMatrixAt(1,m.makeTranslation(x+2,0,1));return n;}
function records(root){root.updateMatrixWorld(true);const out=[],m=new THREE.Matrix4();root.traverse(n=>{if(!n.isInstancedMesh)return;for(let i=0;i<n.count;i++){n.getMatrixAt(i,m);const world=new THREE.Matrix4().multiplyMatrices(n.matrixWorld,m);out.push({matrix:world.toArray(),color:n.instanceColor?Array.from(n.instanceColor.array.slice(i*3,i*3+3)):null,geometry:n.geometry,material:n.material});}});return out;}

test('content-equal cloned geometry merges within a cell without changing matrices, normalized instance colours or source buffers',()=>{
 const root=new THREE.Group(),g=new THREE.BoxGeometry(),material=new THREE.MeshStandardMaterial(),a=source('one',g,material,1),b=source('two',g.clone(),material,8);root.add(a,b);root.position.set(100,3,-200);root.rotation.y=.3;
 for(const [i,n]of [a,b].entries())n.instanceColor=new THREE.InstancedBufferAttribute(new Uint8Array([100+i,200,255,50,100,150]),3,true);
 const before=records(root),raw=Array.from(b.geometry.attributes.position.array),stats=mergeEquivalentInstanceCells(root);assert.equal(stats.crossSourceSavedDraws,1);assert.equal(stats.canonicalGeometries,1);const after=records(root);assert.equal(after.length,before.length);
 for(const r of before){const found=after.find(v=>v.matrix.every((x,i)=>Math.abs(x-r.matrix[i])<.00002));assert.ok(found);assert.deepEqual(found.color,r.color);assert.equal(found.material,r.material);}
 assert.deepEqual(Array.from(b.geometry.attributes.position.array),raw);assert.equal(root.getObjectByName('one').isGroup,true);assert.equal(root.getObjectByName('two').isGroup,true);
});

test('different UV/normal/index bytes never canonicalize even when geometry names match',()=>{
 const root=new THREE.Group(),material=new THREE.MeshStandardMaterial(),base=new THREE.BoxGeometry();for(let i=0;i<4;i++){const g=base.clone();g.name='same name';if(i===1)g.attributes.uv.setX(0,.123);if(i===2)g.attributes.normal.setZ(0,.25);if(i===3)g.index.setX(0,1);root.add(source('distinct'+i,g,material,i));}
 const stats=mergeEquivalentInstanceCells(root);assert.equal(stats.canonicalGeometries,4);assert.equal(stats.crossSourceSavedDraws,0);assert.equal(records(root).length,8);
});

test('visibility roots, animated ancestors, proxies and sheared matrices retain independent rendering',()=>{
 const root=new THREE.Group(),day=new THREE.Group(),night=new THREE.Group(),animated=new THREE.Group(),g=new THREE.BoxGeometry(),m=new THREE.MeshStandardMaterial();day.name='DAY';night.name='NIGHT';animated.name='ANIMATED';root.add(day,night,animated);
 for(const [scope,prefix]of [[day,'day'],[night,'night'],[animated,'moving']])scope.add(source(prefix+'1',g,m),source(prefix+'2',g.clone(),m,4));
 const proxy=source('proxy',g,m);proxy.layers.set(31);root.add(proxy);
 const stats=mergeEquivalentInstanceCells(root,{visibilityRoots:new Set(['DAY','NIGHT']),excludedNodes:new Set(['ANIMATED'])});assert.equal(stats.crossSourceSavedDraws,2);assert.equal(animated.children.filter(n=>n.isInstancedMesh).length,2);assert.equal(proxy.parent,root);
 assert.equal(day.children.filter(n=>n.isInstancedMesh).length,1);assert.equal(night.children.filter(n=>n.isInstancedMesh).length,1);night.visible=false;assert.equal(night.children.find(n=>n.isInstancedMesh).parent.visible,false);
 const skew=new THREE.Group();root.add(skew);skew.scale.set(2,1,1);skew.rotation.y=.4;const q=source('shear',g,m);q.rotation.y=.5;skew.add(q);assert.equal(mergeEquivalentInstanceCells(root,{visibilityRoots:new Set(['DAY','NIGHT']),excludedNodes:new Set(['ANIMATED'])}).crossSourceSavedDraws,0);
});

test('partition plus canonical merging preserves material differences and skips alpha sorting',()=>{
 const root=new THREE.Group(),g=new THREE.BoxGeometry(),a=new THREE.MeshStandardMaterial(),b=a.clone(),transparent=new THREE.MeshStandardMaterial({transparent:true});root.add(source('a',g,a),source('b',g.clone(),b),source('transparent1',g,transparent),source('transparent2',g,transparent));const stats=partitionStaticInstances(root,{mergeAcrossSources:true});assert.equal(stats.crossSourceSavedDraws,0);
});
