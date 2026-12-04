// Verify the precise Tripo hoop loads only in the local construction preview.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {LoadingManager, Raycaster, Scene, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {createWorldV1Server} from '../world-v1-server.mjs';
import {createMainParkConstructionDressing} from '../src/world-v1/main-park-construction-dressing.js';

const manifestUrl='/assets/world-v1/main-park-construction/dressing/tripo-flight-ring-preview-v02.json';
const testOptions={port:0,host:'127.0.0.1',parkScope:'main',walletDb:':memory:'};
const active=[];
let work;
try{
  const preview=await createWorldV1Server({...testOptions,constructionPreview:true});
  active.push(preview);
  const normal=await createWorldV1Server(testOptions);
  active.push(normal);
  const origin='http://127.0.0.1:'+preview.port,baseline='http://127.0.0.1:'+normal.port;
  const api=await fetch(origin+'/api/world').then(response=>response.json());
  const legacy=await fetch(baseline+'/api/world').then(response=>response.json());
  const record=api.world.constructionFlightRing;
  assert.ok(api.world.constructionDressing&&record?.retainNightParticles);
  assert.equal(legacy.world.constructionFlightRing,undefined);
  assert.deepEqual(record,await fetch(origin+manifestUrl).then(response=>response.json()));
  const asset=await fetch(origin+record.asset.url);
  assert.equal(asset.status,200);
  const data=new Uint8Array(await asset.arrayBuffer());
  assert.equal(data.length,record.asset.bytes);
  assert.equal(crypto.createHash('sha256').update(data).digest('hex'),record.asset.sha256);
  for(const url of [record.asset.url,manifestUrl]){
    assert.equal((await fetch(baseline+url,{method:'HEAD'})).status,404);
  }
  const source=fs.readFileSync(new URL('../'+record.asset.source,import.meta.url));
  assert.equal(crypto.createHash('sha256').update(source).digest('hex'),record.asset.sourceSha256);
  assert.equal(api.worldColliders.some(item=>item.id.includes('tripo-flight-ring-v02')),false);

  // Node does not supply a Canvas bitmap decoder. Engine geometry/GLTF parsing is real.
  globalThis.self=globalThis;
  globalThis.createImageBitmap=async()=>({width:2,height:2,close(){}});
  globalThis.ProgressEvent=class ProgressEvent extends Event{
    constructor(type,init){super(type);Object.assign(this,init);}
  };
  const manager=new LoadingManager().setURLModifier(url=>url.startsWith('/')?origin+url:url);
  const loader=new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder),scene=new Scene();
  work=createMainParkConstructionDressing({scene,loader,flightPreview:record,fetchImpl:path=>fetch(origin+path)});
  await work.load();
  const stage=scene.getObjectByName('MainParkFlightEffects');
  const solid=stage.getObjectByName('MainParkTripoFlightRingV02');
  const night=stage.getObjectByName('FlightNight'),points=stage.getObjectByName('FlightParticles');
  assert.ok(solid&&night&&points);
  assert.ok(!stage.children.some(node=>node.userData.mode==='both'));
  assert.ok(!night.children.some(node=>node.name.replaceAll(' ','_')==='Night_amber_rim'));
  scene.updateMatrixWorld(true);
  const meshes=[];
  solid.traverse(node=>{if(node.isMesh)meshes.push(node);});
  assert.equal(meshes.reduce((sum,mesh)=>sum+mesh.geometry.index.count/3,0),44000);
  assert.ok(meshes.some(mesh=>mesh.material.map&&mesh.material.normalMap));
  assert.ok(points.getWorldPosition(new Vector3()).distanceTo(new Vector3(...record.center))<.0001);
  const [cx,cy,cz]=record.center;
  const ray=new Raycaster();
  for(const direction of [-1,1]){
    for(let i=0;i<48;i++){
      const angle=i*Math.PI/24;
      ray.set(new Vector3(cx+4.6*Math.cos(angle),cy+4.6*Math.sin(angle),cz-20*direction),new Vector3(0,0,direction));
      assert.equal(ray.intersectObjects(meshes,false).length,0);
    }
    ray.set(new Vector3(cx,cy+4.79,cz-20*direction),new Vector3(0,0,direction));
    assert.ok(ray.intersectObjects(meshes,false).length>0);
  }
  const phaseChecks=[];
  for(const [nightBlend,reducedMotion,visible,rotation] of [
    [0,false,false,5.1], [1,false,true,5.1], [1,true,true,0], [0,true,false,0],
  ]){
    work.update({time:10,nightBlend,reducedMotion});
    assert.equal(night.visible,visible);
    assert.ok(Math.abs(points.rotation.z-rotation)<.0001);
    phaseChecks.push({nightBlend,reducedMotion,particlesVisible:visible,zRotation:points.rotation.z});
  }
  const report={
    passed:true,bytes:data.length,hash:record.asset.sha256,blenderHash:record.asset.sourceSha256,
    actualTripoAsset:work.stats().flightRing.assetId,preciseBoreRaysPassed:96,ringWallRaysPassed:2,
    triangleCount:44000,center:record.center,defaultPreviewAssetHidden:true,oldStructureHidden:true,oldRimHidden:true,
    newGameplayColliders:0,phaseChecks,nodePhysicsAndGlTFOnly:true,
  };
  const reportFile=new URL('../output/main-park-v5/asset-generation/flight-ring/blender-refined-v02-precise/flight-preview-integration-audit.json',import.meta.url);
  fs.writeFileSync(reportFile,JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
}finally{
  work?.dispose();
  for(const server of active.reverse())await server.close();
}
