import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import * as THREE from 'three';

const fixture=JSON.parse(await fs.readFile(new URL('./fixtures/world-v1-camera-ticket-corner.json',import.meta.url),'utf8'));
const sourceURL=new URL('../src/world-v1/chase-camera.js',import.meta.url),source=await fs.readFile(sourceURL,'utf8');
// Seed only the private history from a real preceding frame. The production
// sample(), collision queries and exact geometry remain the code under test.
assert.ok(source.includes('return{sample,stats:()=>({...counts})};'));
const seeded=source.replace('return{sample,stats:()=>({...counts})};','return{sample,stats:()=>({...counts}),seed:(camera,head,shoulder)=>{previousPosition.copy(camera);previousAnchor.copy(head);previousShoulder.copy(shoulder);following=true;}};').replace(/from 'three'/g,`from '${import.meta.resolve('three')}'`).replace(/from '(\.\/[^']+)'/g,(_,relative)=>`from '${new URL(relative,sourceURL).href}'`);
const {createChaseCameraProbe}=await import('data:text/javascript;base64,'+Buffer.from(seeded).toString('base64'));

for(const kind of ['source-mesh','instanced-source','mirrored-source'])test(`actual ticket-wall edge retains a continuous safe route for ${kind}`,()=>{
 const geometry=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(fixture.triangles.flatMap(t=>t.vertices.flat()),3)),material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),transform=new THREE.Matrix4();
 if(kind==='instanced-source')transform.makeRotationY(.37).setPosition(40,0,10);
 if(kind==='mirrored-source')transform.makeRotationY(.37).scale(new THREE.Vector3(-1,1,1)).setPosition(-30,0,4);
 const mesh=kind==='instanced-source'?new THREE.InstancedMesh(geometry,material,1):new THREE.Mesh(geometry,material);
 if(mesh.isInstancedMesh)mesh.setMatrixAt(0,transform);else{mesh.matrixAutoUpdate=false;mesh.matrix.copy(transform);}mesh.updateMatrixWorld(true);
 const map=p=>new THREE.Vector3(...p).applyMatrix4(transform),head=map(fixture.seed.p).add(new THREE.Vector3(0,1.65,0)),shoulder=new THREE.Vector3(Math.cos(fixture.yaw)*.82,0,-Math.sin(fixture.yaw)*.82).applyMatrix3(new THREE.Matrix3().setFromMatrix4(transform)),direction=new THREE.Vector3(0,0,-1).applyEuler(new THREE.Euler(fixture.pitch,fixture.yaw,0,'YXZ')).transformDirection(transform),ray=new THREE.Raycaster(),probe=createChaseCameraProbe();
 let previousCamera=map(fixture.seed.camera),previousHead=head.clone(),at=fixture.seed.at,side=fixture.initialSide*Math.sign(transform.determinant()),escapes=0;const initialArm=previousCamera.distanceTo(head);
 function clear(from,to){const delta=to.clone().sub(from),length=delta.length();if(length<1e-7)return;ray.set(from,delta.divideScalar(length));ray.near=0;ray.far=length-1e-7;assert.equal(ray.intersectObject(mesh,false).length,0,'Neither the head sight line nor the actual camera motion may cross the wall');}
 probe.seed(previousCamera,head,shoulder);
 try{
  for(const f of fixture.frames){
   head.copy(map(f.p)).y+=1.65;const dt=(f.at-at)/1000,result=probe.sample({target:head.clone().add(shoulder),anchor:head,direction,distance:5.5,lift:.55,scale:1,side,dt,continuous:true,sampleFloor:()=>4.059999942779541,occluders:[mesh]}),current=result.position.clone(),bodyStep=head.distanceTo(previousHead),relative=current.clone().sub(head).sub(previousCamera.clone().sub(previousHead)).length();
   assert.equal(probe.stats().safetyClamped,false,`No radial teleport at${f.at}`);assert.ok(relative<=12*Math.min(.05,dt)+bodyStep+1e-6,`Unbounded camera movement at${f.at}`);assert.ok(current.distanceTo(head)<=initialArm+.2,'The camera must keep following along the edge rather than remaining parked far behind the player');clear(head,current);clear(previousCamera,current);escapes+=probe.stats().trajectoryEscapes;previousCamera=current;previousHead.copy(head);side=result.angle;at=f.at;
  }
  assert.ok(escapes>0||Math.abs(side)<.01,`The camera must escape the wall or return to a clear central boom (side ${side})`);assert.ok(previousCamera.distanceTo(head)<6,'The boom must finish recovering after the corner');
 }finally{geometry.dispose();material.dispose();}
});
