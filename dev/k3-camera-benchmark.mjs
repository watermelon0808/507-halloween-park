import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {Group,Mesh,MeshBasicMaterial,SphereGeometry,BoxGeometry,Vector3,Raycaster} from 'three';
import {createChaseCameraProbe} from '../src/world-v1/chase-camera.js';
import {isCameraObstacle} from '../src/world-v1/ride-camera.js';

const root=new Group(),hidden=new Group(),material=new MeshBasicMaterial(),geometry=new SphereGeometry(.8,48,32),objects=[];root.add(hidden);hidden.visible=false;
for(let i=0;i<180;i++){const mesh=new Mesh(geometry,material);mesh.position.set((i%3-1)*.05,1.8,1+(i%30)*.08);hidden.add(mesh);objects.push(mesh);}
const wall=new Mesh(new BoxGeometry(5,5,.2),material);wall.position.set(0,2,4);root.add(wall);objects.push(wall);root.updateMatrixWorld(true);
const target=new Vector3(0,1.65,0),direction=new Vector3(0,0,-1),rayDirection=new Vector3(0,.55,5.5).normalize(),oldRay=new Raycaster(target,rayDirection,0,Math.hypot(.55,5.5)),next=createChaseCameraProbe();
function before(){const hit=oldRay.intersectObjects(objects,false).find(h=>h.distance>.05&&isCameraObstacle(h.object));return hit?Math.max(.35,hit.distance-.25):oldRay.far;}
function after(){return next.sample({target,direction,distance:5.5,lift:.55,sampleFloor:()=>0,occluders:objects,seated:true}).allowed;}
assert.ok(Math.abs(before()-after())<1e-9);
for(let i=0;i<30;i++){before();after();}
function measure(fn,n=250){const values=[];for(let i=0;i<n;i++){const t=performance.now();fn();values.push(performance.now()-t);}values.sort((a,b)=>a-b);return{samples:n,meanMs:values.reduce((a,b)=>a+b,0)/n,p95Ms:values[Math.floor(n*.95)],maxMs:values.at(-1)};}
const result={checkedAt:new Date().toISOString(),passed:true,node:process.version,fixture:{hiddenLoadedSphereMeshes:180,visibleWallMeshes:1,sphereTriangles:geometry.index.count/3},before:measure(before),after:measure(after),counts:next.stats(),nearestVisibleHitExact:true,sourceSha256:createHash('sha256').update(await fs.readFile('src/world-v1/chase-camera.js')).digest('hex'),scope:'Synthetic Node CPU raycast benchmark isolates hidden loaded geometry. Before raycasts every mesh then filters the hit; after prefilters and executes the production camera probe including twelve floor calls. This is not the real game scene, browser/GPU, network or a frame-rate claim.'};
await fs.writeFile('output/K3-camera-query-benchmark-verification.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));geometry.dispose();wall.geometry.dispose();material.dispose();
