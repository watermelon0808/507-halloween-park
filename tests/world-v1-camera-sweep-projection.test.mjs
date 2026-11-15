import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {BufferGeometry,BufferAttribute,Mesh,MeshBasicMaterial,DoubleSide,Vector3,Matrix4,Quaternion,Euler,InstancedMesh} from 'three';
import {createCameraSightSweep,createCameraRaycastAcceleration} from '../src/world-v1/camera-raycast.js';
import {freezeAuthoredMatrices} from '../src/world-v1/authored-transforms.js';

const fixture=JSON.parse(fs.readFileSync(new URL('./fixtures/world-v1-camera-sweep-coplanar-iron.json',import.meta.url)));
const points=values=>values.map(p=>new Vector3(...p));
function meshOf(vertices=points(fixture.triangle)){
 const geometry=new BufferGeometry().setAttribute('position',new BufferAttribute(new Float64Array(vertices.flatMap(p=>p.toArray())),3)).setIndex([0,1,2]);
 const mesh=new Mesh(geometry,new MeshBasicMaterial({side:DoubleSide}));freezeAuthoredMatrices(mesh);return mesh;
}
function begin(sweep,hull,input){if(input){sweep.begin(new Vector3(...input.from),new Vector3(...input.to),new Vector3(...input.translation),null,input.cameraMotion?new Vector3(...input.cameraMotion):null);return;}const[h0,c0,h1,c1]=hull,translation=h1.clone().sub(h0),cameraMotion=c1.clone().sub(c0).sub(translation);sweep.begin(h0,c0,translation,null,cameraMotion);}
function query(mesh,hull,options,input){const sweep=createCameraSightSweep(options);begin(sweep,hull,input);return{intersects:sweep.intersects(mesh),stats:sweep.stats()};}
function dispose(mesh){mesh.geometry.dispose();mesh.material.dispose();}
const centre=points(fixture.triangle).reduce((sum,p)=>sum.add(p),new Vector3()).multiplyScalar(1/3),u=new Vector3().subVectors(...points(fixture.triangle).slice(1).reverse()).normalize();
const trianglePoints=points(fixture.triangle),normal=trianglePoints[1].clone().sub(trianglePoints[0]).cross(trianglePoints[2].clone().sub(trianglePoints[0])).normalize(),v=normal.clone().cross(u).normalize();
function crossingHull(halfThickness=.04,tangentialTravel=0){
 const h0=centre.clone().addScaledVector(u,-.5).addScaledVector(v,-tangentialTravel/2).addScaledVector(normal,-halfThickness),c0=h0.clone().addScaledVector(u,1),delta=v.clone().multiplyScalar(tangentialTravel).addScaledVector(normal,2*halfThickness);
 return[h0,c0,h0.clone().add(delta),c0.clone().add(delta)];
}

test('real iron face outside a rounded coplanar sight hull is rejected with and without its exact index',async()=>{
 const hull=points(fixture.hull),mesh=meshOf(),manager=createCameraRaycastAcceleration({minTriangles:1,yieldTask:async()=>{}});
 const snapshot=()=>createHash('sha256').update(Buffer.from(mesh.geometry.attributes.position.array.buffer)).update(Buffer.from(mesh.geometry.index.array.buffer)).digest('hex'),before=snapshot();
 try{
  const direct=query(mesh,hull,undefined,fixture.input);await manager.prepare([mesh]);const indexed=query(mesh,hull,undefined,fixture.input);
  assert.deepEqual({direct:direct.intersects,indexed:indexed.intersects},{direct:false,indexed:false},'A triangle wholly0.069m outside the coplanar quad cannot be inside its tiny rounded volume');
  assert.equal(direct.stats.unknowns,0);assert.equal(indexed.stats.bvhQueries,1);assert.equal(snapshot(),before);
 }finally{manager.dispose();dispose(mesh);}
});

test('the actual separating witness remains disjoint after baked or object-space translations, rotations and mirrored scales',()=>{
 const transforms=[new Matrix4().makeTranslation(4000,-30,1700),new Matrix4().compose(new Vector3(-12,7,20),new Quaternion().setFromEuler(new Euler(.43,-.72,.29)),new Vector3(1,1,1)),new Matrix4().compose(new Vector3(110,9,-45),new Quaternion().setFromEuler(new Euler(-.3,.8,.27)),new Vector3(-1.3,.6,2.1))];
 for(const transform of transforms)for(const baked of[false,true]){
  const vertices=points(fixture.triangle),mesh=meshOf(baked?vertices.map(p=>p.applyMatrix4(transform)):vertices),hull=points(fixture.hull).map(p=>p.applyMatrix4(transform));
  if(!baked){mesh.matrix.copy(transform);mesh.matrixWorld.copy(transform);}assert.equal(query(mesh,hull).intersects,false,`separated source face, baked=${baked}`);dispose(mesh);
 }
});

test('the actual source triangle still intersects a continuous crossing, a thin crossing and an almost parallel crossing',async()=>{
 const mesh=meshOf(),manager=createCameraRaycastAcceleration({minTriangles:1,yieldTask:async()=>{}}),cases=[crossingHull(),crossingHull(1e-5),crossingHull(1e-8,.12)];
 for(const indexed of[false,true]){if(indexed)await manager.prepare([mesh]);for(const hull of cases){const result=query(mesh,hull);assert.equal(result.intersects,true,`real crossing retained, indexed=${indexed}`);assert.equal(result.stats.unknowns,0);assert.equal(result.stats.budgetLimited,0);}}
 manager.dispose();dispose(mesh);
});

test('a wholly contained real face and degenerate line/paired-endpoint crossings retain their warnings',()=>{
 const mesh=meshOf(),origin=centre.clone().add(new Vector3(-1,-1,-1)),hull=[origin,origin.clone().add(new Vector3(4,0,0)),origin.clone().add(new Vector3(0,4,0)),origin.clone().add(new Vector3(0,0,4))];
 assert.equal(query(mesh,hull).intersects,true,'The necessary projection test must not remove a face inside a real tetrahedral volume');
 const a=centre.clone().addScaledVector(normal,-.1),b=centre.clone().addScaledVector(normal,.1);
 assert.equal(query(mesh,[a,b,a.clone(),b.clone()]).intersects,true,'Degenerate line crosses the actual source triangle');
 assert.equal(query(mesh,[a,a.clone(),a.clone(),b]).intersects,true,'Coincident head/camera endpoints retain the swept line');dispose(mesh);
});

test('true almost coplanar crossings survive translation, rotation and mirrored nonuniform source transforms',()=>{
 const transform=new Matrix4().compose(new Vector3(3000,-40,-1900),new Quaternion().setFromEuler(new Euler(.2,-.7,.51)),new Vector3(-1.4,.7,1.8));
 for(const baked of[false,true]){
  const vertices=points(fixture.triangle),mesh=meshOf(baked?vertices.map(p=>p.applyMatrix4(transform)):vertices),hull=crossingHull(1e-7,.08).map(p=>p.applyMatrix4(transform));
  if(!baked){mesh.matrix.copy(transform);mesh.matrixWorld.copy(transform);}assert.equal(query(mesh,hull).intersects,true);dispose(mesh);
 }
});

test('the new exclusion never turns an exhausted triangle, mesh, node or instance budget into a clear result',async()=>{
 const mesh=meshOf(),hull=points(fixture.hull),manager=createCameraRaycastAcceleration({minTriangles:1,yieldTask:async()=>{}});
 for(const options of[{maxTriangleTests:0},{maxMeshes:0}]){const result=query(mesh,hull,options);assert.equal(result.intersects,true);assert.equal(result.stats.budgetLimited,1);}
 await manager.prepare([mesh]);const indexed=query(mesh,hull,{maxTriangleTests:0});assert.equal(indexed.intersects,true);assert.equal(indexed.stats.budgetLimited,1);manager.dispose();
 // A single leaf has no child-bound visits. Use spatially separated copies of
 // the actual face so the node limit is genuinely reached, rather than assumed.
 const vertices=[],indices=[];for(let i=0;i<32;i++)for(const p of points(fixture.triangle)){indices.push(indices.length);vertices.push(...p.add(new Vector3(i*2,0,0)).toArray());}
 const branched=new Mesh(new BufferGeometry().setAttribute('position',new BufferAttribute(new Float64Array(vertices),3)).setIndex(indices),new MeshBasicMaterial({side:DoubleSide}));freezeAuthoredMatrices(branched);
 const tree=createCameraRaycastAcceleration({minTriangles:1,yieldTask:async()=>{}});await tree.prepare([branched]);const nodeLimited=query(branched,hull,{maxBvhNodes:0});assert.equal(nodeLimited.intersects,true);assert.equal(nodeLimited.stats.bvhQueries,1);assert.equal(nodeLimited.stats.bvhNodes,1);assert.equal(nodeLimited.stats.budgetLimited,1);tree.dispose();dispose(branched);
 const instance=new InstancedMesh(mesh.geometry,mesh.material,1);instance.setMatrixAt(0,new Matrix4());instance.updateMatrixWorld(true);const result=query(instance,hull,{maxInstances:0});assert.equal(result.intersects,true);assert.equal(result.stats.budgetLimited,1);dispose(mesh);
});
