import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {createCameraRaycastAcceleration,markCameraRaycaster,withCameraRaycastAllHits,createCameraSightSweep,CAMERA_RAYCAST_TARGETS} from '../src/world-v1/camera-raycast.js';
import {freezeAuthoredMatrices} from '../src/world-v1/authored-transforms.js';

const hash=b=>createHash('sha256').update(b).digest('hex');
const snapshot=g=>[['index',g.index],...Object.entries(g.attributes)].map(([name,a])=>{const b=a.isInterleavedBufferAttribute?a.data.array:a.array;return{name,itemSize:a.itemSize,count:a.count,normalized:a.normalized,sha256:hash(new Uint8Array(b.buffer,b.byteOffset,b.byteLength))};});
function plane(){const mesh=new THREE.Mesh(new THREE.PlaneGeometry(12,16,16,16),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));freezeAuthoredMatrices(mesh);return mesh;}
function ray(){return new THREE.Raycaster(new THREE.Vector3(0,0,10),new THREE.Vector3(0,0,-1),0,20);}

function sweepBlocker(side=THREE.DoubleSide){const g=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute([2,.9,-1,2,1.1,-1,2,1,1],3)).setIndex([0,1,2]),mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial({side}));freezeAuthoredMatrices(mesh);return mesh;}
function startSightSweep(sweep,transform=new THREE.Matrix4(),cameraMotion=null){const from=new THREE.Vector3().applyMatrix4(transform),to=new THREE.Vector3(4,0,0).applyMatrix4(transform),delta=new THREE.Vector3(0,2,0).applyMatrix3(new THREE.Matrix3().setFromMatrix4(transform));sweep.begin(from,to,delta,null,cameraMotion);}

test('continuous camera sight sweep catches a thin blocker between clear endpoint rays, including the stationary-camera head fan',()=>{
 const mesh=sweepBlocker(),sweep=createCameraSightSweep(),r=new THREE.Raycaster();for(const y of[0,2]){r.set(new THREE.Vector3(0,y,0),new THREE.Vector3(1,0,0));r.far=4;assert.equal(r.intersectObject(mesh).length,0);}r.ray.origin.y=1;assert.ok(r.intersectObject(mesh).length>0);
 startSightSweep(sweep);assert.equal(sweep.intersects(mesh),true);assert.ok(sweep.stats().triangles>0);assert.equal(sweep.stats().unknowns,0);
 // The head-only path is a subset of the conservative four-point sweep.
 sweep.begin(new THREE.Vector3(),new THREE.Vector3(4,0,0),new THREE.Vector3(0,2,0),null,new THREE.Vector3(0,0,2));assert.equal(sweep.intersects(mesh),true);mesh.geometry.dispose();mesh.material.dispose();
});

test('sight sweep preserves all material sides, draw range, overlapping groups and source bytes with and without an index tree',async()=>{
 const mesh=sweepBlocker(),before=snapshot(mesh.geometry),manager=createCameraRaycastAcceleration({minTriangles:1,yieldTask:async()=>{}}),sweep=createCameraSightSweep();
 const check=()=>{for(const[side,expected]of[[THREE.FrontSide,false],[THREE.BackSide,true],[THREE.DoubleSide,true]]){mesh.material.side=side;startSightSweep(sweep);assert.equal(sweep.intersects(mesh),expected);}mesh.geometry.setDrawRange(3,0);startSightSweep(sweep);assert.equal(sweep.intersects(mesh),false);mesh.geometry.setDrawRange(0,Infinity);};
 check();await manager.prepare([mesh]);check();assert.deepEqual(snapshot(mesh.geometry),before);assert.equal(sweep.stats().bvhQueries,1);
 manager.dispose();const front=new THREE.MeshBasicMaterial({side:THREE.FrontSide}),back=new THREE.MeshBasicMaterial({side:THREE.BackSide});mesh.material=[front,back];mesh.geometry.clearGroups();mesh.geometry.addGroup(0,3,0);mesh.geometry.addGroup(0,3,1);startSightSweep(sweep);assert.equal(sweep.intersects(mesh),true,'A culled first group must not hide a visible overlapping group');await manager.prepare([mesh]);startSightSweep(sweep);assert.equal(sweep.intersects(mesh),true);manager.dispose();mesh.geometry.dispose();front.dispose();back.dispose();
});

test('sight sweep uses real nonuniform mirrored instance transforms and does not trust stale aggregate bounds',()=>{
 const template=sweepBlocker(THREE.BackSide),mesh=new THREE.InstancedMesh(template.geometry,template.material,2),transform=new THREE.Matrix4().makeRotationY(.37).scale(new THREE.Vector3(-2,.7,1.3)).setPosition(40,3,-20),sweep=createCameraSightSweep();mesh.setMatrixAt(0,new THREE.Matrix4().makeTranslation(500,0,0));mesh.setMatrixAt(1,new THREE.Matrix4().makeTranslation(500,0,0));mesh.updateMatrixWorld(true);mesh.computeBoundingSphere();
 mesh.setMatrixAt(1,transform);startSightSweep(sweep,transform);assert.equal(sweep.intersects(mesh),true);assert.equal(sweep.stats().unknowns,0);assert.equal(sweep.stats().instances,2);mesh.setMatrixAt(1,new THREE.Matrix4().makeTranslation(500,0,0));startSightSweep(sweep,transform);assert.equal(sweep.intersects(mesh),false);template.geometry.dispose();template.material.dispose();
});

test('sight sweep tracks current morph vertices and respects hidden ancestors and camera layers',()=>{
 const mesh=sweepBlocker(),g=mesh.geometry,target=g.attributes.position.clone();for(let i=0;i<target.count;i++)target.setX(i,target.getX(i)+20);g.morphAttributes.position=[target];mesh.updateMorphTargets();const parent=new THREE.Group();parent.add(mesh);parent.updateMatrixWorld(true);const sweep=createCameraSightSweep(),layers=new THREE.Layers();
 startSightSweep(sweep);assert.equal(sweep.intersects(mesh),true);mesh.morphTargetInfluences[0]=1;startSightSweep(sweep);assert.equal(sweep.intersects(mesh),false);mesh.morphTargetInfluences[0]=0;parent.visible=false;startSightSweep(sweep);assert.equal(sweep.intersects(mesh),false);parent.visible=true;mesh.layers.set(31);sweep.begin(new THREE.Vector3(),new THREE.Vector3(4,0,0),new THREE.Vector3(0,2,0),layers);assert.equal(sweep.intersects(mesh),false);layers.enable(31);sweep.begin(new THREE.Vector3(),new THREE.Vector3(4,0,0),new THREE.Vector3(0,2,0),layers);assert.equal(sweep.intersects(mesh),true);g.dispose();mesh.material.dispose();
});

test('sight sweep covers a source triangle wholly inside its forecast volume and degenerate line/coplanar hulls',()=>{
 const sweep=createCameraSightSweep(),small=new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute([2,.99,.49,2,1.01,.49,2,1,.51],3)),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));small.updateMatrixWorld(true);
 sweep.begin(new THREE.Vector3(),new THREE.Vector3(4,0,0),new THREE.Vector3(0,2,0),null,new THREE.Vector3(0,0,2));assert.equal(sweep.intersects(small),true,'No face crossing is required for a triangle wholly inside the convex forecast');
 const mesh=sweepBlocker();mesh.matrixWorld.makeTranslation(0,-1,0);sweep.begin(new THREE.Vector3(),new THREE.Vector3(4,0,0),new THREE.Vector3(2,0,0));assert.equal(sweep.intersects(mesh),true);sweep.begin(new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3(),null,new THREE.Vector3(4,0,0));assert.equal(sweep.intersects(mesh),true);
 sweep.begin(new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3(3,0,0));assert.equal(sweep.intersects(mesh),true,'Coincident paired endpoints must retain the head-only stationary-camera path');
 // C lies inside triangle A-B-D; checking only A-B-C and B-D-C misses this hull.
 mesh.matrixWorld.makeTranslation(-1,.3,0);sweep.begin(new THREE.Vector3(),new THREE.Vector3(4,0,0),new THREE.Vector3(1,.2,0),null,new THREE.Vector3(-5,1.8,0));assert.equal(sweep.intersects(mesh),true);for(const m of[small,mesh]){m.geometry.dispose();m.material.dispose();}
});

test('unknown custom picking remains conservative and sweep queries never call or alter the live raycaster path',()=>{
 const mesh=sweepBlocker(),sweep=createCameraSightSweep(),original=mesh.raycast;let calls=0;mesh.position.set(100,100,100);mesh.updateMatrixWorld(true);mesh.raycast=()=>{calls++;};startSightSweep(sweep);assert.equal(sweep.intersects(mesh),true);assert.equal(sweep.stats().unknowns,1);assert.equal(calls,0);assert.notEqual(mesh.raycast,original);mesh.geometry.dispose();mesh.material.dispose();
});

test('single-sided forecast retains the head-only fan when both translated endpoint rays face the other way',()=>{
 const mesh=sweepBlocker(THREE.FrontSide),sweep=createCameraSightSweep();mesh.matrixWorld.makeTranslation(0,-1,0);sweep.begin(new THREE.Vector3(),new THREE.Vector3(1,0,0),new THREE.Vector3(3,0,0),null,new THREE.Vector3(3,0,0));assert.equal(sweep.intersects(mesh),true,'Head3 to stationary camera1 sees the front at2 even though both paired endpoint rays face+x');assert.equal(sweep.stats().unknowns,0);mesh.geometry.dispose();mesh.material.dispose();
});

test('forecast work limits return conservative early warning rather than declaring unqueried geometry clear',async()=>{
 const mesh=sweepBlocker();for(const options of[{maxTriangleTests:0},{maxMeshes:0}]){const sweep=createCameraSightSweep(options);startSightSweep(sweep);assert.equal(sweep.intersects(mesh),true);assert.equal(sweep.stats().budgetLimited,1);}
 const manager=createCameraRaycastAcceleration({minTriangles:1,yieldTask:async()=>{}});await manager.prepare([mesh]);const sweep=createCameraSightSweep({maxTriangleTests:0});startSightSweep(sweep);assert.equal(sweep.intersects(mesh),true);assert.equal(sweep.stats().budgetLimited,1);manager.dispose();mesh.geometry.dispose();mesh.material.dispose();
});

test('nearly coplanar small nonuniform mirrored sweeps retain intermediate thin geometry',()=>{
 const mesh=sweepBlocker(),transform=new THREE.Matrix4().makeRotationY(.37).scale(new THREE.Vector3(-.0001,.00017,.0002)).setPosition(1,2,3),sweep=createCameraSightSweep();mesh.matrixWorld.copy(transform);startSightSweep(sweep,transform,new THREE.Vector3(0,0,1e-12));assert.equal(sweep.intersects(mesh),true);assert.equal(sweep.stats().unknowns,0);mesh.geometry.dispose();mesh.material.dispose();
});

test('only marked camera rays accelerate; shared render geometry and ordinary picking retain every native hit',async()=>{
 const a=plane(),b=new THREE.Mesh(a.geometry,a.material),original=THREE.Mesh.prototype.raycast,before=snapshot(a.geometry),originalIndex=a.geometry.index,existingTree={externalOwner:true};a.geometry.boundsTree=existingTree;freezeAuthoredMatrices(b);
 const manager=createCameraRaycastAcceleration({minTriangles:1,yieldTask:()=>Promise.resolve()});await Promise.all([manager.prepare([a,b]),manager.prepare([a])]);
 assert.equal(manager.stats().builtGeometries,1);assert.equal(manager.stats().acceleratedMeshes,2);assert.equal(a.geometry.boundsTree,existingTree);assert.equal(THREE.Mesh.prototype.raycast,original);assert.equal(a.geometry.index,originalIndex);assert.deepEqual(snapshot(a.geometry),before);
 const ordinary=ray(),camera=markCameraRaycaster(ray()),expected=[];original.call(a,ordinary,expected);const actual=ordinary.intersectObject(a);assert.deepEqual(actual,expected.sort((a,b)=>a.distance-b.distance));assert.ok(actual.length>1,'Native shared-edge duplicate hits remain for ordinary picking');assert.equal(manager.stats().cameraQueries,0);
 assert.equal(camera.intersectObject(a).length,1);assert.equal(Object.hasOwn(camera,'firstHitOnly'),false);camera.firstHitOnly=false;assert.equal(camera.intersectObject(b).length,1);assert.equal(camera.firstHitOnly,false);assert.equal(manager.stats().cameraQueries,2);
 // Replacing a mesh's geometry must fall back until that geometry is indexed.
 const replacement=new THREE.BoxGeometry(1,1,1);a.geometry=replacement;assert.deepEqual(camera.intersectObject(a),ordinary.intersectObject(a));assert.equal(manager.stats().cameraQueries,2);
 let disposals=0;b.geometry.addEventListener('dispose',()=>disposals++);b.material.addEventListener('dispose',()=>disposals++);manager.dispose();manager.dispose();assert.equal(a.raycast,original);assert.equal(b.raycast,original);assert.equal(Object.hasOwn(a,'raycast'),false);assert.equal(b.geometry.boundsTree,existingTree);assert.equal(disposals,0);
});

test('live, skinned, instanced, morph, unindexed and custom-picking meshes are never indexed',async()=>{
 const live=plane();live.matrixAutoUpdate=true;
 const custom=plane();custom.raycast=()=>{};
 const unindexed=plane();unindexed.geometry=unindexed.geometry.toNonIndexed();
 const morph=plane();morph.geometry.morphAttributes.position=[morph.geometry.attributes.position.clone()];
 const instanced=new THREE.InstancedMesh(plane().geometry,new THREE.MeshBasicMaterial(),1);freezeAuthoredMatrices(instanced);
 const skin=new THREE.SkinnedMesh(plane().geometry,new THREE.MeshBasicMaterial());freezeAuthoredMatrices(skin);
 const pivot=new THREE.Group(),child=new THREE.Mesh(new THREE.PlaneGeometry(12,16,16,16),new THREE.MeshBasicMaterial());pivot.userData.runtime_dynamic=true;pivot.add(child);freezeAuthoredMatrices(pivot); // Children of a live pivot stay live.
 const meshes=[live,custom,unindexed,morph,instanced,skin,child],originals=meshes.map(m=>m.raycast),manager=createCameraRaycastAcceleration({minTriangles:1,yieldTask:()=>assert.fail('No build should be scheduled')});await manager.prepare(meshes);assert.equal(manager.stats().builtGeometries,0);assert.deepEqual(meshes.map(m=>m.raycast),originals);manager.dispose();
});

test('all-hits mode is marked-ray-only, synchronous, nested and exception-safe while ordinary picking stays native',async()=>{
 const mesh=plane(),manager=createCameraRaycastAcceleration({minTriangles:1,yieldTask:()=>Promise.resolve()}),camera=markCameraRaycaster(ray()),other=markCameraRaycaster(ray()),ordinary=ray();
 await manager.prepare([mesh]);const native=[];THREE.Mesh.prototype.raycast.call(mesh,ordinary,native);assert.ok(native.length>1);const sentinel=new Error('intentional query failure');
 try{
  assert.equal(camera.intersectObject(mesh).length,1);assert.equal(Object.hasOwn(camera,'firstHitOnly'),false);
  const token=Symbol('return value');assert.equal(withCameraRaycastAllHits(camera,()=>{
   assert.equal(camera.intersectObject(mesh).length,native.length);assert.equal(other.intersectObject(mesh).length,1);assert.equal(Object.hasOwn(camera,'firstHitOnly'),false);
   withCameraRaycastAllHits(camera,()=>assert.equal(camera.intersectObject(mesh).length,native.length));
   assert.throws(()=>withCameraRaycastAllHits(camera,()=>{assert.equal(camera.intersectObject(mesh).length,native.length);throw sentinel;}),error=>error===sentinel);
   assert.equal(camera.intersectObject(mesh).length,native.length,'An inner failure must preserve the outer all-hits scope');return token;
  }),token);assert.equal(camera.intersectObject(mesh).length,1);
  camera.firstHitOnly=false;assert.throws(()=>withCameraRaycastAllHits(camera,()=>{assert.equal(camera.intersectObject(mesh).length,native.length);throw sentinel;}),error=>error===sentinel);assert.equal(camera.firstHitOnly,false);assert.equal(camera.intersectObject(mesh).length,1);
  ordinary.firstHitOnly=true;const queries=manager.stats().cameraQueries;withCameraRaycastAllHits(ordinary,()=>{assert.deepEqual(ordinary.intersectObject(mesh),native.sort((a,b)=>a.distance-b.distance));assert.equal(ordinary.firstHitOnly,true);});assert.equal(manager.stats().cameraQueries,queries);
  assert.throws(()=>withCameraRaycastAllHits(ordinary,()=>{throw sentinel;}),error=>error===sentinel);assert.equal(ordinary.firstHitOnly,true);
  // Exercise the wrapper's own finally, rather than only a callback throwing
  // after a successful query. A failing BVH material read must restore both
  // the ray property and the surrounding all-hit scope.
  const descriptor=Object.getOwnPropertyDescriptor(mesh,'material');Object.defineProperty(mesh,'material',{configurable:true,get(){throw sentinel;}});
  try{assert.throws(()=>withCameraRaycastAllHits(camera,()=>camera.intersectObject(mesh)),error=>error===sentinel);assert.equal(camera.firstHitOnly,false);}finally{Object.defineProperty(mesh,'material',descriptor);}
  assert.equal(camera.intersectObject(mesh).length,1);assert.equal(withCameraRaycastAllHits(camera,()=>camera.intersectObject(mesh)).length,native.length);assert.equal(camera.firstHitOnly,false);
 }finally{manager.dispose();}
});

test('builds yield one at a time and disposal cancels queued work without leaving raycast overrides',async()=>{
 const a=plane(),b=plane(),gates=[],manager=createCameraRaycastAcceleration({minTriangles:1,yieldTask:()=>new Promise(resolve=>gates.push(resolve))});
 const pending=manager.prepare([a,b]);await Promise.resolve();assert.equal(gates.length,1);assert.equal(manager.stats().builtGeometries,0);gates.shift()();await new Promise(resolve=>setImmediate(resolve));assert.equal(manager.stats().builtGeometries,1);assert.equal(gates.length,1);assert.equal(a.raycast===THREE.Mesh.prototype.raycast,false);manager.dispose();gates.shift()();await pending;assert.equal(a.raycast,THREE.Mesh.prototype.raycast);assert.equal(b.raycast,THREE.Mesh.prototype.raycast);assert.equal(manager.stats().builtGeometries,1);
});

test('real asset preparation awaits yielded indexes for unlisted static meshes at the default threshold',async()=>{
 // Execute the production preparation tail with its real static-freezing and
 // indexing helpers. No WebGL renderer is needed to verify the ready boundary.
 const source=(await fs.readFile('src/world-v1/scene.js','utf8')).replace(/\r\n/g,'\n'),start=source.indexOf('  if(!gltf.animations.length&&id!==world.indoorGames?.assetId'),end=source.indexOf('\n }\n async function load',start);
 assert.ok(start>0&&end>start);const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
 const root=new THREE.Group(),shared=new THREE.Mesh(new THREE.PlaneGeometry(12,16,64,64),new THREE.MeshBasicMaterial()),hidden=shared.clone(),small=new THREE.Mesh(new THREE.PlaneGeometry(12,16,64,63),shared.material),dynamicRoot=new THREE.Group(),dynamic=shared.clone();
 hidden.geometry=shared.geometry.clone();hidden.visible=false;dynamicRoot.name='moving-door';dynamicRoot.userData.runtime_dynamic=true;dynamicRoot.add(dynamic);root.add(shared,hidden,small,dynamicRoot);
 const gltf={scene:root,animations:[]},cameraMaterialMeshes=[shared,hidden,small,dynamic],gates=[],loaded=[],manager=createCameraRaycastAcceleration({yieldTask:()=>new Promise(resolve=>gates.push(resolve))}),transforms=new Map(),id='new-region-outside-historical-targets';
 // cameraMaterialMeshes is lexical in production, so retain it in this
 // extracted tail's closure rather than substituting an indexing stub.
 const boundTail=new AsyncFunction('cameraMaterialMeshes','gltf','id','world','staticTransforms','freezeAuthoredMatrices','dynamicRoots','cameraRaycasts','mapEvents','CustomEvent',source.slice(start,end));
 let settled=false;
 try{
  const pending=boundTail(cameraMaterialMeshes,gltf,id,{},transforms,freezeAuthoredMatrices,new Set([dynamicRoot.name]),manager,{dispatchEvent:event=>loaded.push(event.detail)},CustomEvent).then(value=>{settled=true;return value;});
  await Promise.resolve();assert.equal(gates.length,1);assert.equal(settled,false);assert.deepEqual(loaded,[]);assert.equal(manager.stats().builtGeometries,0);
  gates.shift()();await new Promise(resolve=>setImmediate(resolve));assert.equal(manager.stats().builtGeometries,1);assert.equal(gates.length,1);assert.equal(settled,false);assert.deepEqual(loaded,[]);
  gates.shift()();assert.equal(await pending,gltf);assert.equal(settled,true);assert.deepEqual(loaded,[id]);assert.equal(manager.stats().builtGeometries,2);assert.equal(manager.stats().acceleratedMeshes,2);assert.ok(manager.stats().entries.every(entry=>entry.assetId===id));
  assert.notEqual(shared.raycast,THREE.Mesh.prototype.raycast);assert.notEqual(hidden.raycast,THREE.Mesh.prototype.raycast);assert.equal(small.raycast,THREE.Mesh.prototype.raycast);assert.equal(dynamic.raycast,THREE.Mesh.prototype.raycast);assert.equal(transforms.has(id),true);
 }finally{manager.dispose();}
});

test('vendored upstream bytes and complete runtime MIT notice match the reviewed official distribution',async()=>{
 const base='src/world-v1/vendor/three-mesh-bvh-0.9.18/';assert.equal(hash(await fs.readFile(base+'index.module.js')),'bdfb3f6f69fd1a33a6c02e4ea3e24977c402335d9aba86d1b8f2853fafa7df1f');
 const license=await fs.readFile(base+'LICENSE','utf8');assert.equal(hash(license),'b106ef6198a9862ed2b5b873e944ecf3583c631a84a7462d400ecc1910ce7fee');assert.equal(JSON.parse(await fs.readFile(base+'license.json','utf8')).text,license);assert.match(license,/Copyright \(c\) 2018 Garrett Johnson/);assert.match(license,/THE SOFTWARE IS PROVIDED "AS IS"/);
});

test('five actual Blender blockers preserve native closest/all hits, all material sides, clip limits and source bytes',async t=>{
 // Real GLTFLoader/Meshopt geometry. Only image decoding is stubbed to its
 // actual dimensions; this CPU regression makes no visual or GPU claim.
 const nativeFetch=globalThis.fetch,oldSelf=globalThis.self,oldBitmap=globalThis.createImageBitmap,oldProgress=globalThis.ProgressEvent,base=path.resolve('.');globalThis.self=globalThis;
 globalThis.ProgressEvent=class{constructor(type,values){this.type=type;Object.assign(this,values);}};
 globalThis.fetch=async input=>{const url=typeof input==='string'?input:input.url;if(url.startsWith('blob:'))return nativeFetch(input);const file=fileURLToPath(url);assert.ok(path.resolve(file).startsWith(base+path.sep));const bytes=await fs.readFile(file);return new Response(bytes,{headers:{'Content-Length':String(bytes.length)}});};
 globalThis.createImageBitmap=async blob=>{const b=Buffer.from(await blob.arrayBuffer());let width,height;if(b[0]===137){width=b.readUInt32BE(16);height=b.readUInt32BE(20);}else if(b.readUInt16BE(0)===0xffd8)for(let at=2;at<b.length;){if(b[at++]!==255)continue;const marker=b[at++];if(marker===0xd8||marker===0xd9)continue;const length=b.readUInt16BE(at);if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){height=b.readUInt16BE(at+3);width=b.readUInt16BE(at+5);break;}at+=length;}assert.ok(width>0&&height>0);return{width,height,close(){}};};
 const manager=createCameraRaycastAcceleration({yieldTask:()=>Promise.resolve()});
 try{
  const world=JSON.parse(await fs.readFile('assets/world-v1/world.json','utf8')),sources=new Map(),sourceHashes={},pinnedHashes={'arrival-landmarks':'5bc5432969646b96c2f35419890b980e12d2ff11940492f7cd10b3184c8d7de7',common:'2d06e9ca39f26f8fd2c738cda6b1db0262085aaa51e5c57d00d69a0a07e8271d'};
  for(const[id,expected]of Object.entries(pinnedHashes)){
   const info=world.assets.find(a=>a.id===id),file=path.resolve(info.url.slice(1)),bytes=await fs.readFile(file);assert.equal(info.sha256,expected);assert.equal(hash(bytes),expected,'Actual source GLB matches the pinned world hash');
   const loaded=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),pathToFileURL(path.dirname(file)+path.sep).href);freezeAuthoredMatrices(loaded.scene);sources.set(id,loaded);sourceHashes[id]=hash(bytes);
  }
  const gltf=sources.get('arrival-landmarks');
  const meshes=['ARRIVAL_arrival-gate_shared_1','ARRIVAL_arrival-gate_shared_11'].map(name=>gltf.scene.getObjectByName(name));assert.ok(meshes.every(Boolean));const before=meshes.map(m=>({index:m.geometry.index,state:snapshot(m.geometry),material:m.material,side:m.material.side}));await manager.prepare(meshes,{assetId:'arrival-landmarks'});assert.equal(manager.stats().builtGeometries,2);
  const camera=new THREE.Vector3(26.536752982148137,5.55658272639654,27.09411359058907),q=new THREE.Quaternion(.00865086745189529,-.4903116361213509,.004867087119337039,.8714906617051651),target=camera.clone().addScaledVector(new THREE.Vector3(0,0,-1).applyQuaternion(q),5.461523701853),head=new THREE.Vector3(30.77803707756957,5.664999866485596,23.558523669136505);
  const probes=[{origin:head,direction:target.clone().sub(head).normalize(),far:head.distanceTo(target)},{origin:target,direction:camera.clone().sub(target).normalize(),far:5.461523701853}];for(const x of[-24,-18,-12,-6,0,6,12,18,24])for(const y of[5.6,12,22])probes.push({origin:new THREE.Vector3(x,y,50),direction:new THREE.Vector3(0,0,-1),far:100});
  const raycaster=markCameraRaycaster(new THREE.Raycaster());let comparisons=0,allHitComparisons=0,additionalClosestComparisons=0,additionalHitCases=0;
  function compareAllHits(mesh,expected){
   const actual=[];withCameraRaycastAllHits(raycaster,()=>mesh.raycast(raycaster,actual));const byFace=(a,b)=>a.faceIndex-b.faceIndex||(a.face?.materialIndex??0)-(b.face?.materialIndex??0)||a.distance-b.distance,ordered=[...expected].sort(byFace);actual.sort(byFace);assert.equal(actual.length,ordered.length);
   for(let i=0;i<actual.length;i++){assert.equal(actual[i].faceIndex,ordered[i].faceIndex);assert.equal(actual[i].face?.materialIndex,ordered[i].face?.materialIndex);assert.ok(Math.abs(actual[i].distance-ordered[i].distance)<1e-6);assert.ok(actual[i].point.distanceTo(ordered[i].point)<1e-6);}
   assert.equal(Object.hasOwn(raycaster,'firstHitOnly'),false);allHitComparisons++;
  }
  for(const [i,mesh]of meshes.entries()){
   function compare(probe,side,near=0,far=probe.far){mesh.material.side=side;raycaster.set(probe.origin,probe.direction);raycaster.near=near;raycaster.far=far;const expected=[],actual=[];THREE.Mesh.prototype.raycast.call(mesh,raycaster,expected);mesh.raycast(raycaster,actual);expected.sort((a,b)=>a.distance-b.distance);assert.equal(actual.length,expected.length?1:0);if(expected.length){assert.ok(Math.abs(expected[0].distance-actual[0].distance)<1e-6);assert.ok(expected[0].point.distanceTo(actual[0].point)<1e-6);assert.equal(expected[0].faceIndex,actual[0].faceIndex);}compareAllHits(mesh,expected);comparisons++;return expected[0]?.distance;}
   for(const side of[THREE.FrontSide,THREE.BackSide,THREE.DoubleSide])for(const probe of probes){const distance=compare(probe,side);if(distance!==undefined){compare(probe,side,distance+.0001);compare(probe,side,0,Math.max(0,distance-.0001));}}
   mesh.material.side=before[i].side;assert.equal(mesh.material,before[i].material);assert.equal(mesh.geometry.index,before[i].index);assert.deepEqual(snapshot(mesh.geometry),before[i].state);assert.equal(Object.hasOwn(mesh.geometry,'boundsTree'),false);
  }
  assert.equal(comparisons,210,'Retain the original two-gate regression comparisons');assert.equal(manager.stats().packedBytes,1_698_280);
  const extraNames={'arrival-landmarks':['ARRIVAL_arrival-gate_shared_9'],common:['G_SHELL_common_SHARED_E2_bronze_0_-1','G_SHELL_common_SHARED_E2_wood_dark_0_-1']},extraResults=[];
  for(const[id,names]of Object.entries(extraNames))for(const name of names){
   assert.ok(CAMERA_RAYCAST_TARGETS[id].includes(name));const mesh=sources.get(id).scene.getObjectByName(name);assert.ok(mesh,name);const geometry=mesh.geometry,originalIndex=geometry.index,attributes=snapshot(geometry),material=mesh.material,materials=[material].flat(),sides=materials.map(m=>m.side),originalTree=Object.getOwnPropertyDescriptor(geometry,'boundsTree'),startQueries=additionalClosestComparisons,startHitCases=additionalHitCases;await manager.prepare([mesh],{assetId:id});
   const ownProbes=[...probes],positions=geometry.attributes.position,normalMatrix=new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld),a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),centroid=new THREE.Vector3(),normal=new THREE.Vector3(),triangleCount=geometry.index.count/3;
   // Add rays through actual triangle interiors so the two common-street
   // meshes receive positive-hit and clipped-hit coverage, not only misses
   // from the distant arrival gate. Both sides of each sampled face are used.
   for(let i=0;i<8;i++){
    const face=Math.min(triangleCount-1,Math.floor((i+.37)*triangleCount/8)),at=face*3;a.fromBufferAttribute(positions,geometry.index.getX(at));b.fromBufferAttribute(positions,geometry.index.getX(at+1));c.fromBufferAttribute(positions,geometry.index.getX(at+2));THREE.Triangle.getNormal(a,b,c,normal);if(normal.lengthSq()<1e-12)continue;normal.applyNormalMatrix(normalMatrix);centroid.copy(a).add(b).add(c).multiplyScalar(1/3).applyMatrix4(mesh.matrixWorld);
    for(const sign of[-1,1])ownProbes.push({origin:centroid.clone().addScaledVector(normal,sign*2.73),direction:normal.clone().multiplyScalar(-sign),far:5.46});
   }
   function compareExtra(probe,side,near=0,far=probe.far){
    for(const m of materials)m.side=side;raycaster.set(probe.origin,probe.direction);raycaster.near=near;raycaster.far=far;const expected=[],actual=[];THREE.Mesh.prototype.raycast.call(mesh,raycaster,expected);mesh.raycast(raycaster,actual);expected.sort((a,b)=>a.distance-b.distance);assert.equal(actual.length,expected.length?1:0);
    if(expected.length){assert.ok(Math.abs(expected[0].distance-actual[0].distance)<1e-6);assert.ok(expected[0].point.distanceTo(actual[0].point)<1e-6);const ties=expected.filter(h=>Math.abs(h.distance-expected[0].distance)<1e-6&&h.point.distanceTo(actual[0].point)<1e-6);assert.ok(ties.some(h=>h.faceIndex===actual[0].faceIndex&&h.face?.materialIndex===actual[0].face?.materialIndex),'Closest face must match a native nearest-face tie');additionalHitCases++;}
    compareAllHits(mesh,expected);additionalClosestComparisons++;return expected[0]?.distance;
   }
   try{for(const side of[THREE.FrontSide,THREE.BackSide,THREE.DoubleSide])for(const probe of ownProbes){const distance=compareExtra(probe,side);if(distance!==undefined){compareExtra(probe,side,distance+.0001);compareExtra(probe,side,0,Math.max(0,distance-.0001));}}}
   finally{for(const[i,m]of materials.entries())m.side=sides[i];}
   assert.equal(mesh.material,material);assert.equal(geometry.index,originalIndex);assert.deepEqual(snapshot(geometry),attributes);assert.deepEqual(Object.getOwnPropertyDescriptor(geometry,'boundsTree'),originalTree);assert.ok(additionalHitCases>startHitCases,'Each new actual mesh must have positive hits');extraResults.push({assetId:id,name,triangles:triangleCount,closestComparisons:additionalClosestComparisons-startQueries,positiveHitCases:additionalHitCases-startHitCases,sourceIndexAndAttributeBytesUnchanged:true});
  }
  assert.equal(manager.stats().builtGeometries,5);assert.equal(manager.stats().packedBytes,2_157_984);assert.equal(allHitComparisons,comparisons+additionalClosestComparisons);t.diagnostic(JSON.stringify({sourceHashes,originalClosestComparisons:comparisons,additionalClosestComparisons,allHitComparisons,totalComparisons:comparisons+additionalClosestComparisons+allHitComparisons,extraResults,...manager.stats()}));
 }finally{manager.dispose();globalThis.fetch=nativeFetch;globalThis.self=oldSelf;globalThis.createImageBitmap=oldBitmap;globalThis.ProgressEvent=oldProgress;}
});
