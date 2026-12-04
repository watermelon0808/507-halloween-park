// Local preview integration check: real HTTP, glTF/Meshopt decode, camera BVH, and authoritative movement.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {once} from 'node:events';
import {Camera, LoadingManager, Mesh, Raycaster, Scene, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {WebSocket} from 'ws';
import {createWorldV1Server} from '../world-v1-server.mjs';
import {createMainParkConstruction} from '../src/world-v1/main-park-construction.js';
import {createCameraRaycastAcceleration, markCameraRaycaster} from '../src/world-v1/camera-raycast.js';

const previewFile = '/assets/world-v1/main-park-construction/entrance/tripo-gate-preview-v03.json';
const report = {scope:'Local V03 gate preview integration', noWebGLDrawsInNode:true};
const nativeFetch = globalThis.fetch;
const testNow = {value: Date.now() / 1000};
const callbacks = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const appOptions = {host:'127.0.0.1',port:0,parkScope:'main',walletDb:':memory:',now:()=>testNow.value};

try {
  const standard = await createWorldV1Server(appOptions);
  callbacks.push(() => standard.close());
  const preview = await createWorldV1Server({...appOptions, constructionPreview:true});
  callbacks.push(() => preview.close());
  const standardOrigin = 'http://127.0.0.1:' + standard.port, previewOrigin = 'http://127.0.0.1:' + preview.port;
  const getJSON = (origin,path) => nativeFetch(origin + path).then(async response => {
    assert.equal(response.status, 200, path);
    return response.json();
  });
  const [ordinary, candidate, previewMetadata] = await Promise.all([
    getJSON(standardOrigin,'/api/world'), getJSON(previewOrigin,'/api/world'), getJSON(previewOrigin,previewFile),
  ]);
  const gate = candidate.world.constructionEntrance.gate;
  assert.deepEqual(gate, previewMetadata);
  assert.equal(ordinary.world.constructionEntrance, undefined);
  const tripoGate = record => record.id.startsWith('v5:tripo-gate-v03:');
  const oldGate = record => /^v5:entrance:(?:West tower$|East tower$|portal wall |vault-arc-clearance-|portal overhead clearance$|eclipse overhang$)/.test(record.id);
  const physicsRows = candidate.worldColliders.filter(tripoGate);
  assert.equal(physicsRows.length, gate.collision.count);
  assert.equal(candidate.worldColliders.filter(oldGate).length, 0);
  assert.equal(ordinary.worldColliders.filter(tripoGate).length, 0);
  for (const path of [previewFile,gate.asset.url,gate.collision.url]) {
    const response = await nativeFetch(standardOrigin + path, {method:'HEAD'});
    assert.equal(response.status, 404, path);
  }
  const assetResponse = await nativeFetch(previewOrigin + gate.asset.url);
  assert.equal(assetResponse.status, 200);
  assert.equal(assetResponse.headers.get('content-type'),'model/gltf-binary');
  const served = new Uint8Array(await assetResponse.arrayBuffer());
  assert.equal(served.length,gate.asset.bytes);
  assert.equal(crypto.createHash('sha256').update(served).digest('hex'),gate.asset.sha256);
  const collisionResponse = await nativeFetch(previewOrigin + gate.collision.url);
  const collisionBytes = Buffer.from(await collisionResponse.arrayBuffer());
  assert.equal(crypto.createHash('sha256').update(collisionBytes).digest('hex'),gate.collision.sha256);
  assert.deepEqual(physicsRows, JSON.parse(collisionBytes).colliders);
  report.catalog = {previewAsset:gate.asset.id, servedBytes:served.length, collisionCount:physicsRows.length,
    noLegacyGateColliders:true, ordinaryPreviewEndpointsDenied:true, sourceHashesMatch:true};

  // Browser image decoding is simulated here; GLB parsing, quantized meshopt geometry,
  // material assignment and camera BVH are the same pinned engine code used by the game.
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({width:2,height:2,close(){}});
  globalThis.ProgressEvent = class ProgressEvent extends Event {
    constructor(type, init) {super(type); Object.assign(this,init);}
  };
  globalThis.fetch = (request, options) => nativeFetch(typeof request === 'string' && request.startsWith('/')
    ? previewOrigin + request : request, options);
  const resourceManager = new LoadingManager().setURLModifier(url=>url.startsWith('/')?previewOrigin+url:url);
  const loader = new GLTFLoader(resourceManager).setMeshoptDecoder(MeshoptDecoder);
  const scene = new Scene(), lights = [], occluders = [], camera = new Camera();
  const acceleration = createCameraRaycastAcceleration({yieldTask:()=>Promise.resolve()});
  callbacks.push(()=>acceleration.dispose());
  const world = {...candidate.world,constructionDressing:false};
  const work = await createMainParkConstruction({world,scene,loader,lights,occluders,cameraRaycasts:acceleration,
    renderer:{capabilities:{getMaxAnisotropy:()=>8}},compile:async()=>{},prepareCameraMaterials:async()=>{}});
  callbacks.push(()=>work.dispose());
  await work.load();
  camera.position.set(0,5.714,75);
  work.update({time:15,nightBlend:0,reducedMotion:false,camera});
  const stage = scene.getObjectByName('MainParkConstructionEntrance');
  assert.ok(stage);
  assert.equal(stage.children.filter(node=>/^Gate_(Both|Day|Night)$/.test(node.name)).length, 0);
  const tripo = stage.getObjectByName('MainParkTripoGateV03');
  assert.ok(tripo);
  const shell = tripo.children.find(node=>node.userData.tripo_processed === true);
  const crescent = tripo.children.find(node=>node.userData.season === 'night');
  assert.ok(shell?.material.map && shell.material.normalMap && shell.material.roughnessMap);
  assert.equal(crescent.material.emissiveIntensity,0);
  assert.equal(crescent.visible,false);
  assert.equal(occluders.filter(node=>node===shell).length,1);
  assert.notEqual(shell.raycast,Mesh.prototype.raycast);
  assert.equal(lights.filter(marker=>marker.landmark && marker.position.z>26 && marker.position.z<29).length,3);
  work.update({time:20,nightBlend:1,reducedMotion:false,camera});
  assert.equal(crescent.material.emissiveIntensity,6);
  assert.equal(crescent.visible,true);
  work.update({time:25,nightBlend:0,reducedMotion:false,camera});
  assert.equal(crescent.material.emissiveIntensity,0);
  const aimed = markCameraRaycaster(new Raycaster(new Vector3(10,5.714,31),new Vector3(0,0,-1),0,25));
  assert.ok(aimed.intersectObject(shell,false).length);
  aimed.ray.origin.x=0;
  assert.equal(aimed.intersectObject(shell,false).length,0);
  report.entrance = {meshTriangles:shell.geometry.index.count/3, oldGateNodes:0, runtimePhase:[0,6,0],
    wallAndOpeningTested:true, raycast:acceleration.stats().entries.find(entry=>entry.assetId===gate.asset.id),
    candidateLights:gate.lightMarkers.length, cameraQueries:acceleration.stats().cameraQueries};

  // Disconnecting the authenticated candidate from the isolated asset server must
  // fail before the legacy construction root is mounted.
  const badScene = new Scene();
  const failing = await createMainParkConstruction({
    world:{...world,constructionEntrance:{...world.constructionEntrance,gate:{...gate,asset:{...gate.asset,url:gate.asset.url+'-absent'}}}},
    scene:badScene,loader,lights:[],occluders:[],cameraRaycasts:acceleration,renderer:{capabilities:{getMaxAnisotropy:()=>8}},
    compile:async()=>{},prepareCameraMaterials:async()=>{},
  });
  await assert.rejects(()=>failing.load(),/V03 月蚀门楼预览加载失败/);
  assert.equal(badScene.getObjectByName('MainParkConstructionEntrance'),undefined);
  failing.dispose();
  report.missingVisualFailsAtomically = true;

  const playerName = 'Gate-check';
  const ws = new WebSocket('ws://127.0.0.1:' + preview.port + '/ws');
  callbacks.push(()=>ws.terminate());
  await once(ws,'open');
  const welcome = new Promise(resolve=>ws.on('message', bytes=>{
    const message = JSON.parse(bytes);
    if (message.type==='welcome')resolve(message);
  }));
  ws.send(JSON.stringify({type:'join',room:'GATECHECK',name:playerName,aoi:1}));
  const joined = await Promise.race([welcome,sleep(3500).then(()=>{throw new Error('Join timed out');})]);
  const room = preview.rooms.get('GATECHECK');
  assert.equal(room.players.get(joined.id).name,playerName);
  let inputSequence = 0;
  async function run(x) {
    const player = room.players.get(joined.id);
    player.position = {x,y:4.064,z:30};
    player.mode = 'walk';
    player.grounded = true;
    player.velocity = {x:0,y:0,z:0};
    for (let frame=0;frame<138;frame++) {
      if (frame%3===0) {
        ws.send(JSON.stringify({type:'input',seq:++inputSequence,forward:1,strafe:0,lift:0,yaw:0,pitch:0,sprint:false}));
        await sleep(2);
      }
      testNow.value += .05;
      preview.tick();
    }
    return {...room.players.get(joined.id).position};
  }
  const through = await run(0);
  const blocked = await run(10);
  assert.ok(through.z<12,JSON.stringify(through));
  assert.ok(blocked.z>24.5,JSON.stringify(blocked));
  report.serverMovement = {realSocket:true, through, blockedByWall:blocked};
  report.passed = true;
  const out = new URL('../output/main-park-v5/asset-generation/gate/crown-light-v03/gate-preview-integration-audit.json',import.meta.url);
  fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
} finally {
  globalThis.fetch = nativeFetch;
  for (const cleanup of callbacks.reverse()) await cleanup();
}
