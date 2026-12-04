import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {bootstrapAssetIds,mainParkBackgroundAssetIds,arrivalAssetIds,shouldStreamRegion} from './load-plan.js';
import {placeEntranceWardrobe} from './wardrobe-entrance-art.js';
import {placePlayableShop} from './playable-main-street.js';
import { Water } from 'three/addons/objects/Water.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createSky } from '../sky.js';
import { createParkRendering } from '../park-rendering.js';
import { WORLD_V1_DATA as TERRAIN } from './terrain-data.js';
import { getWaterVolume, isInDryCityAir } from './terrain-rules.js';
import {getWorldSurface} from './game-rules.js';
import {tuneNightMaterial,createNightLighting,REGION_NIGHT_STYLES} from './night-lighting.js';
import {createRefractionLOD} from './refraction-lod.js';
import {createParkStone} from './park-stone.js';
import {createMainParkSurfaces} from './main-park-surfaces.js';
import {PARK_NIGHT_LOOK,parkLakeFogBlend,parkPracticalColor,parkPracticalMaterialColor} from './park-night-look.js';
import {createParkHeightHaze} from './park-height-haze.js';
import {createParkNightMist} from './park-night-mist.js';
import {createPlayerContactShadow} from './contact-shadow.js';
import { createAuthoredAtmosphere } from './atmosphere.js';
import {createVfxLayout} from './vfx-001-layout.js';
import { createShadowGrid,updateFixedLightPool,calibratedEmission,calibrateOrdinaryLampMarker } from './render-stability.js';
import {createFrameReflectionUpdate,createViewRefresh,denseLakeMirrorWeight,DENSE_CROWD_PEERS,shouldSampleRidePose} from './render-work.js';
import {configureParkLakeWater,parkLakeMirrorWeight,PARK_LAKE_LOOK} from './lake-water-look.js';
import {rideDisplayPose} from './ride-display.js';
import {ridePlacementTransform} from './main-park-layout.js';
import {MAIN_COASTER_CARS,extendCoasterStation,removeOriginalCoasterTrack,sampleCoasterCarPose} from './coaster-playback.js';
import {createMainParkRideLighting,RIDE_LIGHT_FIXTURE_ASSET,usesRideLightFixture} from './main-park-ride-lights.js';
import {visitorRegion} from './region-location.js';
import {loadModelWithRetry} from './asset-retry.js';
import { partitionStaticInstances } from './spatial-instances.js';
import { cullSeasonal, SEASONAL_CULL } from './seasonal-cull.js';
import { mergeStaticFixtures } from './static-batches.js';
import {PHOTO_PROP_IDS,validatePhotoProps,placePhotoProp,nearbyPhotoPropIds,syncPhotoPropVisibility} from './photo-props.js';
import {createPhotoCameraProxy} from './photo-camera-proxy.js';
import {createSpiritSystem} from './spirit-system.js';
import {createTemplateTextureCache} from './template-textures-g1.js';
import {calibratedAuthoredMarker,calibrateAuthoredDiffuser} from './authored-lighting.js';
import {removeClosedSkyVisuals,removeLegacySkyVisualsH,scopedSkyAtmosphere,updateSkyVisibilityH} from './sky-world-view-h.js';
import {shareWorldMaterial} from './material-cache.js';
import {releasePreparedModelParser} from './model-lifetime.js';
import {freezeAuthoredMatrices} from './authored-transforms.js';
import {createCameraRaycastAcceleration} from './camera-raycast.js';
import {createMainParkConstruction} from './main-park-construction.js';
import {createMainParkEnvironment} from './main-park-environment.js';

const lerp=THREE.MathUtils.lerp;
const box=new THREE.Box3(),center=new THREE.Vector3(),size=new THREE.Vector3();
const qident=new THREE.Quaternion();
const hingeRotation=new THREE.Quaternion(),hingeAxis=new THREE.Vector3();

export function createWorldScene(canvas,{quality='medium',instanceCellSize=96,fixtureBatchLimit=4096,fixtureCellSize=64,refractionLOD=true,seasonalCull=true,mirrorRefreshHz=28,prepareCameraMaterials=()=>{},onProgress=()=>{},onError=()=>{}}={}) {
 const renderer=new THREE.WebGLRenderer({canvas,antialias:quality!=='low',powerPreference:'high-performance'});
 renderer.setPixelRatio(Math.min(devicePixelRatio,quality==='high'?1.5:quality==='low'?1:1.25));
 renderer.setSize(innerWidth,innerHeight);renderer.outputColorSpace=THREE.SRGBColorSpace;
 renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1;
 renderer.shadowMap.enabled=quality!=='low';renderer.shadowMap.type=THREE.PCFShadowMap;
 const scene=new THREE.Scene();scene.fog=new THREE.FogExp2('#9db3c3',.001);scene.background=scene.fog.color.clone();
 const spirits=createSpiritSystem(scene);
 const camera=new THREE.PerspectiveCamera(62,innerWidth/innerHeight,.06,2400);scene.add(camera);
 const post=createParkRendering({renderer,scene,camera,profile:{cinematicLook:true,localParkFog:true,nightBloom:PARK_NIGHT_LOOK.bloom,bloomThreshold:1.37,bloomStrength:.21,bloomRadius:.21,antialiasSamples:quality==='high'?4:quality==='low'?0:2}});post.setQuality(quality==='low');
 const localFog=post.fogPass;
 let fogLayout=null,legacyFogBaseline=false;
 window.parkVfx001={
   set:values=>localFog.set(values),
   reset:()=>{legacyFogBaseline=false;return localFog.reset();},
   baseline:enabled=>(legacyFogBaseline=enabled===true),
   stats:()=>({...localFog.stats(),legacyFogBaseline}),
 };
 const contactShadow=createPlayerContactShadow(scene);
 const sky=createSky(scene,{parkNightSky:PARK_NIGHT_LOOK.sky}),ambient=new THREE.HemisphereLight('#d5e1ec','#4c4941',2.2);
 const sun=new THREE.DirectionalLight('#ffe0b6',3.4);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
 Object.assign(sun.shadow.camera,{left:-85,right:85,top:85,bottom:-85,near:1,far:640});sun.shadow.bias=-.00015;sun.shadow.normalBias=.04;
 scene.add(ambient,sun,sun.target);
 const sunOffset=new THREE.Vector3(-236,230,106),shadowInput=new THREE.Vector3(),shadowGrid=createShadowGrid(sunOffset,170,170,sun.shadow.mapSize.x,sun.shadow.mapSize.y);
 const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),packs=new Map(),pending=new Map(),ridePacks=new Map(),emissives=new Map();
 const rideLighting=createMainParkRideLighting();
 const mainParkSurfaces=createMainParkSurfaces();
 let construction=null,outdoorEnvironment=null;
 const occluders=[],lights=[],waterFallbacks=[],mapEvents=new EventTarget();let world=null,nightBlend=0,clock=0,water=null,disposed=false;
 const modeOccluders={day:[],night:[]};let cameraOccluderCache=[],cameraOccluderKey='';
 let initialized=false,streamClock=0,lastStreamPoint=new THREE.Vector3(Infinity,Infinity,Infinity),currentRegion='common';
 let viewRefreshTime=0,auxiliaryFrame=0,shadowNeedsRefresh=true;
 // Mirror cadence: 28 Hz by default. Loosening it trades reflection freshness for
 // frame time; the value is an option so it can be measured without a rebuild.
 const mirrorHz=Math.max(2,Math.min(60,Number(mirrorRefreshHz)||28));
 const refreshMirror=createViewRefresh({seconds:1/mirrorHz,move:.65,turn:.045});
 const refreshCrowdMirror=createViewRefresh({seconds:1/10,move:3.5,turn:.25});
 const refreshShadows=createViewRefresh({seconds:1/33,move:1.3,turn:.12});
 const refreshCrowdShadows=createViewRefresh({seconds:1/14,move:3.2,turn:.23});
 const moonLake=TERRAIN.waters.find(body=>body.id==='moon');
 const lampPool=Array.from({length:12},()=>{const p=new THREE.PointLight('#e6ab65',0,20,2);scene.add(p);return p;});
 const spellLight={position:new THREE.Vector3(),range:8,day:0,intensity:0,color:'#ffaa62'};
 const impactLight={position:new THREE.Vector3(),at:-Infinity};
 const spellColors={fire:'#ff8335',water:'#7ee9ff',ice:'#a1deff',shadow:'#af61f6',lightning:'#a9c4ff'};
 let lightPoolStats=updateFixedLightPool(lampPool,[],quality==='high'?10:quality==='low'?2:6,0,false);
 const ordinaryLampMaterials=new Set();
 const refractions=createRefractionLOD({enabled:refractionLOD});
 const streetLight=createNightLighting(scene,{surfaceAt:p=>getWorldSurface(p,world?.runtimeEnvironment??{}),maxSpills:128});
 const washLights=Array.from({length:2},()=>{const light=new THREE.SpotLight('#b98a70',0,90,1.15,1,2);light.castShadow=false;scene.add(light,light.target);return light;});
 // The floating district is backlit from the lake. A broad upward bounce
 // reveals its existing sculpted underside without brightening the sky dome.
 const skyBounce=new THREE.SpotLight('#aaa1c5',0,360,.95,1,2);skyBounce.castShadow=false;
 skyBounce.position.set(TERRAIN.sky.center.x,30,TERRAIN.sky.center.z+150);skyBounce.target.position.set(TERRAIN.sky.center.x,88,TERRAIN.sky.center.z);
 scene.add(skyBounce,skyBounce.target);
 const parkStone=createParkStone();
 const heightHaze=createParkHeightHaze();
 const parkMist=createParkNightMist({scene});
 const washAnchors=[new THREE.Vector3(0,4,16),new THREE.Vector3(0,4,-105),new THREE.Vector3(-48,4,-215)];
 const regionWashOrigin=new THREE.Vector3(),bossWashOrigin=new THREE.Vector3();
 const cache=new Map(),boundFixtures=new Map(),atmospheres=new Map();let reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const warmedTextures=new WeakSet();
 const templateTextures=createTemplateTextureCache();
 const modelMemory={preparedModels:0,detachedParsers:0,sourceBytesReleased:0};
 const cameraRaycasts=createCameraRaycastAcceleration();
 const spatialInstances=new Map(),staticBatches=new Map(),staticTransforms=new Map(),photoCameraProxies=new Map(),photoVisibility={near:false,ready:false,visible:false};let photoPlayerPosition=null,reflectionUpdate=null,ridePoseSamples=0,ridePoseSkips=0;
 function nodeNamed(root,name){return root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));}
 function occluderMode(mesh,layout=world?.seasonal){
  let mode='shared';
  for(let n=mesh;n;n=n.parent){if(n.userData.runtime_camera_occluder===false||n.userData.w1_occluder===false)return null;if(layout?.dayNodes?.includes(n.name))mode='day';if(layout?.nightNodes?.includes(n.name))mode='night';}
  return mode;
 }
 function getCameraOccluders(){
  const mode=nightBlend>=.5?'night':'day',key=[mode,occluders.length,modeOccluders.day.length,modeOccluders.night.length].join(':');
  if(key!==cameraOccluderKey){cameraOccluderCache=occluders.concat(modeOccluders[mode]);cameraOccluderKey=key;}
  return cameraOccluderCache;
 }
 function attachPracticals(){
  for(const id of ['practicals','corrections']){const pack=packs.get(id);if(!pack)continue;
   for(const b of world[id]?.bindings||[]){const key=id+':'+b.rootNode;if(boundFixtures.has(key))continue;const ride=ridePacks.get(b.ride),target=ride&&nodeNamed(ride.gltf.scene,b.node),root=nodeNamed(pack.scene,b.rootNode);if(!root||!target)continue;target.add(root);root.matrix.fromArray(b.localMatrixGameColumnMajor);root.matrix.decompose(root.position,root.quaternion,root.scale);boundFixtures.set(key,root);}
  }
 }
 function shareMaterial(m,assetId){
  return shareWorldMaterial(cache,m,assetId,{maxAnisotropy:renderer.capabilities.getMaxAnisotropy(),lightingCalibration:world?.[assetId]?.lightingCalibration});
 }
 async function prewarmTextures(root){let start=performance.now();const textures=new Set();root.traverse(n=>{if(!n.isMesh)return;for(const m of[n.material].flat())for(const value of Object.values(m))if(value?.isTexture)textures.add(value);});for(const t of textures){if(warmedTextures.has(t))continue;renderer.initTexture(t);warmedTextures.add(t);if(performance.now()-start>4){await new Promise(resolve=>setTimeout(resolve,0));start=performance.now();}}}
 async function prepare(gltf,id){
  const detached=new Set();
  const scenicSky=world.mainParkSkyline?.assetId===id;
  if(scenicSky){
   gltf.scene.position.fromArray(world.mainParkSkyline.offset);
   const runes=[];gltf.scene.traverse(node=>{if(node.name.includes('__WILD_blue_rune_'))runes.push(node);});
   for(const node of runes)node.removeFromParent();
  }
  const isNewCoaster=id==='ride-coaster'&&world.rides?.coaster?.coasterRoute;
  if(isNewCoaster)removeOriginalCoasterTrack(gltf.scene);
  if(id===world.rides?.coaster?.trackAssetId)extendCoasterStation(gltf.scene);
  for(const [rideId,offset]of Object.entries(world?.parkScope?.rideOffsets??{})){
   const {scale,x,y,z}=ridePlacementTransform(offset);
   const shift=(node,dy=0)=>{
    const position=node.position;
    position.set(position.x*scale+x,(position.y+dy)*scale+y,position.z*scale+z);
    node.scale.multiplyScalar(scale);
   };
   if(id==='ride-'+rideId&&!isNewCoaster)shift(gltf.scene);
   if(id==='corrections'){
    const queue=nodeNamed(gltf.scene,`R4 ${rideId} grounded queue finished paving`);
    if(queue)shift(queue);
   }
   if(id==='practicals')gltf.scene.traverse(node=>{
    if(node.name.startsWith(`W1_PRACTICAL_${rideId}-`))shift(node,world.parkScope.lanternLifts?.[node.name.slice('W1_PRACTICAL_'.length)]??0);
   });
  }
  if(world?.parkScope?.id==='main')removeClosedSkyVisuals(gltf,id,detached);
  else removeLegacySkyVisualsH(gltf,id,world?.skyWorld,{sanitize:THREE.PropertyBinding.sanitizeNodeName});
  gltf.scene.traverse(n=>{for(const m of[n.material].flat())if(m)for(const t of Object.values(m))if(t?.isTexture)t.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),8);});await templateTextures.share(gltf);
  if(id===RIDE_LIGHT_FIXTURE_ASSET){gltf.scene.visible=false;await prewarmTextures(gltf.scene);packs.set(id,gltf);return gltf;}
  if(id.startsWith('npc-')||['forest-adventure','adventure-academy','element-projectiles','quidditch-f'].includes(id)||id.startsWith('parade-cast-')||world?.templateAssetIds?.includes(id)){gltf.scene.visible=false;await prewarmTextures(gltf.scene);await post.compileAsync(gltf.scene,camera,scene);packs.set(id,gltf);return gltf;}
  if(id==='spirits'){
   gltf.scene.traverse(n=>{if(n.isMesh)n.material=shareMaterial(n.material,id);});
   spirits.install(gltf,world.spirits);packs.set(id,gltf);mapEvents.dispatchEvent(new CustomEvent('loaded',{detail:id}));return gltf;
  }
  if(id==='ambient-spirits-f'){spirits.installAmbient(gltf,world[id]);packs.set(id,gltf);mapEvents.dispatchEvent(new CustomEvent('loaded',{detail:id}));return gltf;}
  placePhotoProp(gltf.scene,id,world);
  placePlayableShop(gltf.scene,id,world);
  placeEntranceWardrobe(gltf.scene,id,world);
  construction?.hideLegacy(gltf.scene,id);
  if(PHOTO_PROP_IDS.has(id))gltf.scene.visible=false;
  gltf.scene.name='authored:'+id;gltf.scene.traverse(n=>{if(!n.userData.role&&typeof n.userData.w1_role==='string')n.userData.role=n.userData.w1_role;});gltf.scene.updateMatrixWorld(true);let meshes=0,mapped=0;const cameraMaterialMeshes=[];
  const dynamicRoots=new Set([...(world[id]?.bindings||[]).map(b=>b.rootNode),...(world[id]?.animations||[]).flatMap(a=>[a.node,...(a.wingNodes||[]).map(w=>w.node)])].filter(Boolean).map(THREE.PropertyBinding.sanitizeNodeName));
  gltf.scene.traverse(n=>{if(n.userData.lifeBellPivot||n.userData.lifeContactPivot)dynamicRoots.add(n.name);});
  if(PHOTO_PROP_IDS.has(id))photoCameraProxies.set(id,createPhotoCameraProxy(gltf.scene));
  // Metadata-driven motion and ride bindings keep their exact hierarchy. Only
  // static instance groups are repartitioned; their named wrapper stays put.
  if(!gltf.animations.length&&!id.startsWith('ride-')){
   const excludedNodes=dynamicRoots;
   const visibilityRoots=new Set([...(world[id]?.dayNodes||[]),...(world[id]?.nightNodes||[])].map(THREE.PropertyBinding.sanitizeNodeName));
   spatialInstances.set(id,partitionStaticInstances(gltf.scene,{excludedNodes,visibilityRoots,cellSize:['landscape','seasonal'].includes(id)?instanceCellSize:64,mergeAcrossSources:id==='landscape'}));
  }
  gltf.scene.traverse(n=>{
   if(!n.isMesh)return;meshes++;n.castShadow=true;n.receiveShadow=true;n.frustumCulled=true;
   if(!n.geometry.boundingSphere)n.geometry.computeBoundingSphere();if(!n.geometry.boundingBox)n.geometry.computeBoundingBox();
   const dome=n.userData.role==='dome-shell';const mats=[n.material].flat().map(m=>shareMaterial(dome?m.clone():m,dome?id+':dome':id));n.material=Array.isArray(n.material)?mats:mats[0];
   if(!dome)n.userData.refractionNearDistance=scenicSky?0:id.startsWith('ride-')?12:6;
   // The closed skyline is always the distant model. Its thin glass should
   // use the same tinted fallback as distant street windows, even when flying.
   if(!scenicSky||(!dome&&mats.some(m=>m.name==='E2_glass')))refractions.register(n);
   if(n.userData.runtime_cast_shadow===false)n.castShadow=false;
   if(n.userData.runtime_photo_camera_proxy)n.receiveShadow=false;
   for(const m of mats){
    if(world.parkScope?.id==='main'){
     if(!scenicSky)parkStone.install(m);
     mainParkSurfaces.install(m,id,n);
     if(!dome&&m.fog)heightHaze.install(m);
    }
    // Reuse the rock or stone map for a faint moonlit fill. A distant
    // silhouette should keep its strata after the main park lights fade.
    if(scenicSky&&m.map&&m.emissive&&!m.emissive.getHex()&&/^(H_rock|W1_cloud_stone|H_retained_(?:stone|slate)|E2_(?:slate|stone))/.test(m.name)){
     m.emissiveMap=m.map;m.emissive.set('#acbfdd');m.emissiveIntensity=.55;
    }
    if(['map','normalMap','roughnessMap','metalnessMap','emissiveMap'].some(channel=>m[channel]))mapped++;if(m.emissive?.getHex()&&!emissives.has(m))emissives.set(m,m.emissiveIntensity||1);
    const tuned=tuneNightMaterial(m);if(tuned){emissives.set(m,tuned.baseEmission);if(tuned.ordinaryLamp)ordinaryLampMaterials.add(m);}
    const diffuser=calibrateAuthoredDiffuser(m,world[id]?.lightingCalibration);if(diffuser){emissives.set(m,diffuser.baseEmission);ordinaryLampMaterials.add(m);}
    if(m.alphaTest>0)m.alphaToCoverage=true;
    if(m.name==='E2_paving'&&m.normalMap&&m.roughnessMap)m.normalScale.set(1.1,1.1);
    // Exact authored physical-diffuser contracts, plus the common street's
    // festoon-bulb material. Spell carriers, ghosts and icon inlays are separate.
    if(id==='common'&&m.name==='E2_LIGHT_glow'||['practicals','corrections'].includes(id)&&world[id]?.diffuserPolicy?.materialNames?.includes(m.name))ordinaryLampMaterials.add(m);
    if(world.parkScope?.id==='main'&&id!=='ride-ferris'&&m.emissive?.getHex()){
     const color=parkPracticalMaterialColor(m.name,ordinaryLampMaterials.has(m));
     if(color)m.emissive.set(color);
    }
   }
   const shadowDetail=world.parkScope?.id==='main'&&(
    id==='common'&&n.name.includes('licensed-periwinkle_plant')||
    id==='seasonal'&&n.name.startsWith('Pumpkin_hand-shaped_ten-lobed_rind')
   );
   if(id==='terrain-base'||id==='landscape'||scenicSky||shadowDetail)n.castShadow=false;
   if(scenicSky)n.receiveShadow=false;
   // The flattened dome must not occlude the third-person camera ray.
   const role=n.userData.role||'',mode=scenicSky?null:occluderMode(n,world[id]||world.seasonal);if(role!=='dome-shell'&&mode&&!(mats.some(m=>m.transmission>.3||m.transparent))&&!['terrain-water','landscape','festival'].includes(id)){cameraMaterialMeshes.push(n);if(mode==='shared')occluders.push(n);else modeOccluders[mode].push(n);}
  });
  if(!meshes)throw new Error('场景模型为空：'+id);
  if(!['terrain-water','entrance-paving',world.mainParkLandscape?.assetId].includes(id)&&!mapped)throw new Error('场景缺少实贴材质：'+id);
  if(world?.parkScope?.id==='main')lights.push(...rideLighting.install(id,gltf.scene,packs.get(RIDE_LIGHT_FIXTURE_ASSET)?.scene));
  if(!gltf.animations.length&&!PHOTO_PROP_IDS.has(id)&&!id.startsWith('ride-')&&!['terrain-base','terrain-water','terrain-structures','landscape'].includes(id)){
   const excludedNodes=dynamicRoots;
   const visibilityRoots=new Set([...(world[id]?.dayNodes||[]),...(world[id]?.nightNodes||[])].map(THREE.PropertyBinding.sanitizeNodeName));
   staticBatches.set(id,mergeStaticFixtures(gltf.scene,{excludedNodes,visibilityRoots,maxTriangles:fixtureBatchLimit,cellSize:fixtureCellSize}));
  }
  const sourceVisibility=gltf.scene.visible;gltf.scene.visible=false;gltf.scene.userData.authoredSource=true;scene.add(gltf.scene);packs.set(id,gltf);
  if(PHOTO_PROP_IDS.has(id))syncPhotoPropVisibility(packs,world,photoPlayerPosition,photoVisibility);
  if(world[id]&&(scenicSky||['festival','icons','seasonal'].includes(id)||world.park?.components?.includes(id)||world.life?.components?.includes(id)||world.streets?.components?.includes(id)||world.skyWorld?.bootstrapAssets?.includes(id)||world.skyWorld?.nearAssets?.includes(id))){
   const layout=scopedSkyAtmosphere(world[id],detached,THREE.PropertyBinding.sanitizeNodeName);
   if(world.spirits)spirits.registerAmbient(gltf.scene,layout);
   atmospheres.set(id,createAuthoredAtmosphere(gltf.scene,layout,{reducedMotion,hiddenAnimationTypes:world.spirits?['ghost']:[],nightEmissionMultiplier:world.park?.components?.includes(id)?1:2.1}));
  }
  if(isNewCoaster){
   const cars=MAIN_COASTER_CARS.map(name=>nodeNamed(gltf.scene,name));
   if(cars.some(car=>!car))throw new Error('过山车缺少原始车体');
   ridePacks.set('coaster',{gltf,cars});
  }else if(gltf.animations.length){const mixer=new THREE.AnimationMixer(gltf.scene);const actions=gltf.animations.map(c=>mixer.clipAction(c).play());ridePacks.set(id.replace('ride-',''),{gltf,mixer,actions});}
  // Register only camera-relevant canvas before the existing awaited shader
  // warmup. Uniform-only fades must not compile a new program on a jump.
  await prepareCameraMaterials(cameraMaterialMeshes,{assetId:id});
  gltf.scene.visible=false;await prewarmTextures(gltf.scene);
  if(!scenicSky){refractions.setPhysical(true,gltf.scene);await post.compileAsync(gltf.scene,camera,scene);}
  refractions.setPhysical(false,gltf.scene);await post.compileAsync(gltf.scene,camera,scene);gltf.scene.visible=sourceVisibility;if(PHOTO_PROP_IDS.has(id))syncPhotoPropVisibility(packs,world,photoPlayerPosition,photoVisibility);attachPracticals();
  if(!gltf.animations.length&&id!==world.indoorGames?.assetId&&id!=='indoor-games-f')staticTransforms.set(id,freezeAuthoredMatrices(gltf.scene,{excludedNodes:dynamicRoots}));
  // Index eligible static camera meshes per asset before reporting ready.
  // The helper retains exact source triangles and yields between local trees.
  await cameraRaycasts.prepare(cameraMaterialMeshes,{assetId:id});
  mapEvents.dispatchEvent(new CustomEvent('loaded',{detail:id}));return gltf;
 }
 async function load(id){
  if(pending.has(id))return pending.get(id);if(packs.has(id))return packs.get(id);
  const info=world.assets.find(a=>a.id===id);if(!info)throw new Error('未登记的场景：'+id);
  const track=id==='ride-coaster'&&world.rides?.coaster?.coasterRoute?world.rides.coaster.trackAssetId:null;
  const assets=track?[load(track)]:[];
  if(world.parkScope?.id==='main'&&usesRideLightFixture(id)&&world.assets.some(a=>a.id===RIDE_LIGHT_FIXTURE_ASSET))assets.push(load(RIDE_LIGHT_FIXTURE_ASSET));
  onProgress(id,0,info.bytes,'fetch');const task=Promise.all([loadModelWithRetry(loader,info.url,e=>onProgress(id,e.loaded,info.bytes,'fetch')),...assets]).then(([g])=>{onProgress(id,info.bytes,info.bytes,'prepare');return prepare(g,id);}).then(g=>{const released=releasePreparedModelParser(g);modelMemory.preparedModels++;modelMemory.detachedParsers+=released.detachedParsers;modelMemory.sourceBytesReleased+=released.sourceBytesReleased;onProgress(id,info.bytes,info.bytes,'ready');return g;}).catch(e=>{onError(id,e);throw e;}).finally(()=>pending.delete(id));pending.set(id,task);return task;
 }
 function normalTexture(){
  // Water normals are engine waves, not a substitute for authored visible art.
  const n=128,data=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const u=x/n*Math.PI*2,v=y/n*Math.PI*2,i=(y*n+x)*4;
   let dx=0,dy=0;for(let k=1;k<=12;k++){const a=(k*7)%17-8,b=(k*11)%19-9,f=Math.cos(u*a+v*b+k*2.399963);dx+=a*f*.002;dy+=b*f*.002;}
   const r=1/Math.hypot(dx,dy,1);data.set([Math.round((dx*r*.5+.5)*255),Math.round((dy*r*.5+.5)*255),Math.round((r*.5+.5)*255),255],i);
  }
  const t=new THREE.DataTexture(data,n,n);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return t;
 }
 function installWater(gltf){
  const parts=[];gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(n=>{if(!n.isMesh)return;
   if(n.userData.waterLevel===0&&!n.userData.variableWaterLevel){const g=n.geometry.clone().applyMatrix4(n.matrixWorld);for(const k of Object.keys(g.attributes))if(!['position','normal','uv'].includes(k))g.deleteAttribute(k);parts.push(g.index?g.toNonIndexed():g);n.visible=false;n.castShadow=false;waterFallbacks.push(n);for(const m of [n.material].flat()){m.transparent=true;m.opacity=.78;m.roughness=.16;m.metalness=.25;m.depthWrite=false;m.side=THREE.DoubleSide;}}
   else{for(const m of [n.material].flat()){m.transparent=true;m.opacity=.78;m.roughness=.15;m.metalness=.25;m.depthWrite=false;m.side=THREE.DoubleSide;}n.castShadow=false;}
  });
  if(parts.length){const geometry=mergeGeometries(parts);for(const g of parts)g.dispose();if(!geometry)throw new Error('水系合并失败');geometry.rotateX(Math.PI/2);
   const mainPark=world.parkScope?.id==='main',mirrorSize=mainPark?PARK_LAKE_LOOK.mirrorSize:quality==='high'?1024:512;
   water=new Water(geometry,{textureWidth:mirrorSize,textureHeight:mirrorSize,waterNormals:normalTexture(),sunDirection:new THREE.Vector3(.4,.8,.3),sunColor:0xffdfb0,waterColor:0x17343a,distortionScale:1.6,alpha:.92,fog:true});water.rotation.x=-Math.PI/2;water.name='shared-reflection-connected-H0-waters';water.material.uniforms.size.value=4;scene.add(water);
   if(mainPark)configureParkLakeWater(water.material);
   reflectionUpdate=createFrameReflectionUpdate(water.onBeforeRender);
   water.onBeforeRender=function(renderer,worldScene,view,geometry,material,group){
    this.material.uniforms.eye.value.setFromMatrixPosition(view.matrixWorld);
    return reflectionUpdate.render.call(this,renderer,worldScene,view,geometry,material,group);
   };
  }
 }
 async function init(data){world=data;const mainParkOnly=world.parkScope?.id==='main';if(mainParkOnly){scene.remove(skyBounce,skyBounce.target);renderer.shadowMap.autoUpdate=false;
   fogLayout=createVfxLayout(world,scene);localFog.setLayout(fogLayout);
   if(world.constructionPreview||world.constructionEntrance){
    outdoorEnvironment=createMainParkEnvironment(renderer);
    outdoorEnvironment.update(scene,nightBlend);
    construction=await createMainParkConstruction({world,scene,renderer,loader,lights,occluders,prepareCameraMaterials,cameraRaycasts,parkStone,
     compile:root=>post.compileAsync(root,camera,scene)});
   }
  }templateTextures.registerExternal(world.externalTextures);validatePhotoProps(world);const waterPromise=load('terrain-water');
  // Landmark preview lights were authored for Cycles. Their converted WebGL
  // fill must preserve the stone/metal below the emissive inlays, not clip it.
  const styleLights=world.seasonal?(world.seasonal.lightMarkers||[]):[...(world.festival?.lightMarkers||[]),...(world.icons?.lightMarkers||[])];
  const lightLayouts=[...new Set([...(world.park?.components||[]),...(world.life?.components||[]),...(world.streets?.components||[])])].map(id=>world[id]).filter(Boolean).map(layout=>({...layout,lightMarkers:(layout.lightMarkers||[]).map(marker=>calibratedAuthoredMarker(marker,layout.lightingCalibration))}));
  const architectureLights=lightLayouts.flatMap(layout=>layout.lightMarkers);
  const registerSpills=layout=>streetLight.registerLayout(layout,mainParkOnly?parkPracticalColor:undefined);
  for(const layout of lightLayouts)registerSpills(layout);
  if(world.mainParkLandscape)registerSpills(world.mainParkLandscape);
  const sportsWashes=(world.quidditch?.art?.authoredWashes||[]).map(m=>({...m,position:m.game,mode:'night',candela:m.runtimeCandela,dayCandela:0,range:m.runtimeRange,landmark:true}));
  const candidates=[...(world.corrections?.lightMarkers||world.practicals?.lightMarkers||world.regions.flatMap(r=>r.lightMarkers||[])),...styleLights.map(l=>l.id?.startsWith('icon-')?{...l,landmark:true,candela:Math.min(220,l.candela*.05),dayCandela:l.dayCandela*.05}:l),...architectureLights,...sportsWashes,...(world.parkMarket?.lights||[]),...(world.mainParkPaths?.lights??[]),...(world.mainParkLandscape?.lightMarkers??[])];
  for(const candidate of candidates){if(mainParkOnly&&(candidate.region==='sky'||candidate.id?.startsWith('icon-sky-')))continue;const l=calibrateOrdinaryLampMarker(candidate),p=l.game||l.position,mode=l.mode||'shared';lights.push({id:l.id,position:Array.isArray(p)?new THREE.Vector3(...p):new THREE.Vector3(p.x,p.y,p.z),color:(mainParkOnly?parkPracticalColor(l):l.color)||'#e6ab65',intensity:mode==='day'?0:l.candela??140,day:mode==='night'?0:l.dayCandela??0,range:l.range||20,binding:l.binding,landmark:!!l.landmark,mode,ordinaryLamp:!!l.ordinaryLamp});}
  await Promise.all(bootstrapAssetIds(world).filter(id=>id!=='terrain-water').map(load));installWater(await waterPromise);
  if(mainParkOnly&&water)await post.compileAsync(water,camera,scene);
  if(mainParkOnly)await post.compileAsync(scene.getObjectByName('ParkNightMist'),camera,scene);
  await construction?.load();
  spirits.setReducedMotion(reducedMotion);initialized=true;
  // A distant floating landmass needs its skyline as well as its underside.
  // These are Blender-derived LODs; nearby architecture keeps the full model.
  await Promise.all((world.distantLandmarks||[]).map(d=>load(d.assetId)));
 }
 async function loadBackgroundDetails(){
  for(const id of mainParkBackgroundAssetIds(world)){
   if(disposed)return;
   try{await load(id);}catch(error){console.warn('Background model could not be prepared',id,error);}
   // Give the browser a paint opportunity between background preparations.
   await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
  }
 }
 async function loadArrival(region,extra=[]){await Promise.all(arrivalAssetIds(world,region,extra).map(load));}
 function getRegion(position){
  return world?.parkScope?.id==='main'?'common':visitorRegion(position);
 }
 async function stream(position,force=false){
  if(!world||!initialized)return;streamClock++;if(!force&&streamClock%50)return;
  await Promise.all(nearbyPhotoPropIds(world,position).filter(id=>!packs.has(id)&&!pending.has(id)).map(load));
  if(!force&&position.distanceToSquared(lastStreamPoint)<1600)return;lastStreamPoint.copy(position);currentRegion=getRegion(position);
  const skyOrigin=world.skyWorld?.lod?.position;
  if(world.skyWorld&&(force||skyOrigin&&position.distanceTo(new THREE.Vector3(...skyOrigin))<world.skyWorld.lod.switchDistance+70))await Promise.all(arrivalAssetIds(world,'sky').map(load));
  const wanted=world.regions.map(r=>({id:r.id,d:position.distanceTo(new THREE.Vector3(r.nativeOrigin[0],r.nativeOrigin[2],-r.nativeOrigin[1]))})).filter(r=>force||shouldStreamRegion(r.id,r.d,currentRegion,position)).sort((a,b)=>a.d-b.d);
  for(const r of wanted)if(!packs.has(r.id)&&!pending.has(r.id)){await load(r.id);}
  for(const id of world.life?.components||[])if(force||id==='life-'+currentRegion)await load(id);
  for(const id of world.streets?.components||[])if(force||id==='street-'+currentRegion)await load(id);
  for(const landmark of world.park?.landmarks||[])if(force||landmark.regionId===currentRegion||position.distanceTo(new THREE.Vector3(...landmark.position))<(world.distantLandmarks?.some(d=>d.nearAssetId===landmark.assetId)?450:340))await load(landmark.assetId);
  const rides={carousel:[-50,4,-170],ferris:[100,4,-220],pirate:[270,4,-225],coaster:[-180,5,-250]};
  for(const [id,p]of Object.entries(rides)){
   const offset=world.parkScope?.rideOffsets?.[id];
   const center=new THREE.Vector3(p[0]+(offset?.x??0),p[1]+(offset?.y??0),p[2]+(offset?.z??0));
   const streamDistance=world.parkScope?.id==='main'&&id==='ferris'?480:290;
   if(force||position.distanceTo(center)<streamDistance)await load('ride-'+id);
  }
  const drop=world?.rides?.drop?.position;
  if(drop&&(force||position.distanceTo(new THREE.Vector3(drop.x,drop.y,drop.z))<155))await load('ride-drop');
 }
 let rideSampleTime=null,rideSampleState=null;
 function sampleRides(time,rideStates={}){
  if(rideSampleTime===time&&rideSampleState===rideStates)return;rideSampleTime=time;rideSampleState=rideStates;
  for(const [id,p]of ridePacks){const r=rideStates[id],def=world?.rides?.[id],pose=rideDisplayPose(def,r,time),open=pose.gateOpen;
   if(!shouldSampleRidePose(p,pose.clipTime,open)){ridePoseSkips++;continue;}ridePoseSamples++;
   if(p.cars)p.cars.forEach((car,index)=>sampleCoasterCarPose(pose.clipTime,index,car.position,car.quaternion));
   else p.mixer.setTime(pose.clipTime);
   for(const [index,h]of(def?.hinges||def?.animation?.hinges||[]).entries()){
    const n=nodeNamed(p.gltf.scene,h.name);if(!n)continue;const amount=(id==='ferris'||id==='coaster'&&!p.cars)&&index!==(pose.doorIndex??0)?0:open;
    n.quaternion.fromArray(h.closedRotation).multiply(hingeRotation.setFromAxisAngle(hingeAxis.fromArray(h.axis),h.openAngle*amount));
   }
   p.gltf.scene.updateMatrixWorld(true);
  }
 }
 // Seasonal distance cull: the festival packs are collected once (their chunk bounds
 // are already tight from the instance partition) and their visibility then follows
 // the camera with hysteresis, so nothing flaps at the boundary.
 let seasonalChunks=null, seasonalCullClock=-1e9;
 const seasonalHidden=new Set(), seasonalLastCamera=new THREE.Vector3(1e9,1e9,1e9);
 function ensureSeasonalChunks(){
  if(seasonalChunks)return seasonalChunks;
  const pack=packs.get('seasonal');if(!pack?.scene)return null;
  const chunks=[];pack.scene.updateMatrixWorld(true);
  pack.scene.traverse(o=>{
   if(!o.isMesh)return;
   o.geometry.computeBoundingSphere?.();
   const sphere=o.geometry.boundingSphere;if(!sphere)return;
   chunks.push({object:o,center:sphere.center.clone().applyMatrix4(o.matrixWorld)});
  });
  seasonalChunks=chunks;
  return chunks;
 }
 function update(dt,time,dayMode,player,rideStates={},parade=null){
  clock=time;const night=dayMode==='night'?1:0;nightBlend=lerp(nightBlend,night,1-Math.exp(-dt*1.6));
  // Festival decorations fade out past 130 m and back in under 110 m: at that range
  // a pumpkin is a few pixels, and the cull measured +29% at the forum camera.
  if(seasonalCull&&(time-seasonalCullClock>0.4||camera.position.distanceToSquared(seasonalLastCamera)>4)){
   seasonalCullClock=time;seasonalLastCamera.copy(camera.position);
   const chunks=ensureSeasonalChunks();
   if(chunks)cullSeasonal(chunks,camera.position,seasonalHidden);
  }
  for(const d of world?.distantLandmarks||[]){const far=packs.get(d.assetId);if(far){if(d.parts?.length){let any=false;for(const p of d.parts){const n=nodeNamed(far.scene,p.node);if(n){n.visible=!packs.has(p.nearAssetId);any||=n.visible;}}far.scene.visible=any;}else far.scene.visible=!packs.has(d.nearAssetId);}}
  updateSkyVisibilityH(packs,world?.skyWorld,camera.position);
  photoPlayerPosition=player.position;if(world?.photoProps)syncPhotoPropVisibility(packs,world,photoPlayerPosition,photoVisibility);
  const city=isInDryCityAir(camera.position),wet=!!getWaterVolume(camera.position)&&!city,underground=camera.position.y< -15&&camera.position.x<50;
  const mainPark=world?.parkScope?.id==='main';
  const lakeFog=mainPark?parkLakeFogBlend(camera.position,moonLake):0;
  shadowInput.copy(camera.position);shadowInput.y-=4;shadowGrid.snap(shadowInput,sun.target.position);sun.position.copy(sun.target.position).add(sunOffset);
  sun.intensity=(mainPark?lerp(3.60,1.35,nightBlend):lerp(3.25,.99,nightBlend))*(underground?.05:1);
  sun.color.set(lerpColor(mainPark?'#ffe9cd':'#fff0dc',mainPark?'#bfcef0':'#b8c8f2',nightBlend));
  const avenueFill=mainPark&&!wet&&!city&&!underground
    ? .13*(1-THREE.MathUtils.smoothstep(Math.abs(camera.position.x),6,13))
      *THREE.MathUtils.smoothstep(camera.position.z,-178,-156)
      *(1-THREE.MathUtils.smoothstep(camera.position.z,-52,-35))
      *(1-THREE.MathUtils.smoothstep(camera.position.y,8,26)) : 0;
  ambient.intensity=(mainPark?lerp(1.24,.89+avenueFill,nightBlend):lerp(1.46,.92,nightBlend))*(underground?.3:wet?.55:city?.65:1);
  ambient.color.set(wet||city?'#5598ae':lerpColor('#d7e7f5',mainPark?PARK_NIGHT_LOOK.sky:'#a4b4d6',nightBlend));
  ambient.groundColor.set(lerpColor(mainPark?'#746950':'#686151',mainPark?'#735b57':'#625566',nightBlend));
  skyBounce.intensity=!wet&&!city&&!underground&&camera.position.y<100&&camera.position.distanceToSquared(skyBounce.target.position)<1000**2?nightBlend*34000:0;
  renderer.toneMappingExposure=mainPark?lerp(1.055,PARK_NIGHT_LOOK.exposure,nightBlend):1.05;
  const focus=player.ride?35:Math.max(24,Math.min(170,(camera.position.y-6)*3.1));
  post.setLook(mainPark?nightBlend:0,mainPark&&quality==='high'&&!city&&!wet&&!reducedMotion,focus);
  contactShadow.update(player.visualPosition??player.position,mainPark&&player.active&&player.grounded&&player.mode==='walk'&&!player.ride,player.giant,nightBlend,dt);
  scene.fog.color.set(wet?'#0b4151':city?'#143844':underground?'#15141b':lerpColor('#9db3c3',mainPark?PARK_NIGHT_LOOK.fog:'#192238',nightBlend));
  scene.fog.density=wet?.013:city?.003:underground?.004:mainPark?lerp(.001,lerp(PARK_NIGHT_LOOK.streetFog,PARK_NIGHT_LOOK.lakeFog,lakeFog),nightBlend):.0007+nightBlend*.0019;
  const allowLocalAtmosphere=mainPark&&!wet&&!city&&!underground;
  localFog.update({nightBlend,time,quality,enabled:allowLocalAtmosphere&&!legacyFogBaseline,reducedMotion});
  const oldFogShare=legacyFogBaseline?1:1-THREE.MathUtils.smoothstep(nightBlend,0,.18);
  heightHaze.update(allowLocalAtmosphere?oldFogShare*lerp(lerp(.00055,.00135,lakeFog),lerp(.00115,.00495,lakeFog),nightBlend):0);
  parkMist.update({nightBlend,time,camera,quality,reducedMotion,enabled:allowLocalAtmosphere&&oldFogShare>0,opacityScale:oldFogShare});
  const far=Math.min(2400,4/scene.fog.density);if(Math.abs(camera.far-far)>.1){camera.far=far;camera.updateProjectionMatrix();}
  refractions.update(camera,{wet,city});
  scene.background.copy(scene.fog.color);scene.environmentIntensity=(city||wet)?0.035:outdoorEnvironment?lerp(.32,.23,nightBlend):0.16;
  sky.update(camera,nightBlend,time,wet||underground||city,mainPark?scene.fog.color:null);
  for(const [m,base]of emissives){
   const ordinary=ordinaryLampMaterials.has(m);
   m.emissiveIntensity=calibratedEmission(base,nightBlend,ordinary)*(mainPark&&ordinary?.72:1);
  }
  mainParkSurfaces.update(nightBlend);
  if(mainPark)outdoorEnvironment?.update(scene,nightBlend);
  rideLighting.update(nightBlend);
  parkStone.update(nightBlend);
  const washRegion=getRegion(camera.position),focalLandmark=world?.park?.landmarks?.find(l=>l.regionId===washRegion),regional=world?.regions?.find(r=>r.id===washRegion),raw=focalLandmark?.position||regional?.gameOrigin;
  const statueSocket=world?.parkMarket?.court?.statueSocket;
  const bossNearby=mainPark&&statueSocket&&bossWashOrigin.copy(statueSocket).distanceToSquared(camera.position)<62**2;
  const origin=washRegion==='common'?washAnchors.reduce((a,b)=>a.distanceToSquared(camera.position)<=b.distanceToSquared(camera.position)?a:b):raw?regionWashOrigin.fromArray(raw):null;
  washLights.forEach((light,index)=>{const visible=origin&&camera.position.distanceToSquared(origin)<180**2&&nightBlend>.01;light.visible=true;if(!visible){light.intensity=0;return;}
   if(bossNearby){
    light.position.copy(bossWashOrigin);light.position.x+=index?-8:8;light.position.y+=index?6:3;light.position.z+=index?-4:9;
    light.target.position.copy(bossWashOrigin);light.target.position.y+=7;
    light.angle=.78;light.penumbra=.9;light.color.set(index?PARK_NIGHT_LOOK.sky:PARK_NIGHT_LOOK.window);light.intensity=nightBlend*(index?280:540);
    return;
   }
   if(mainPark&&origin.z===16){
    // The two low bronze uplights at the gate look into the columns and vault.
    const side=index?-1:1;light.position.set(side*16,4.6,32);light.target.position.set(side*6.5,12.1,23.8);
    light.angle=.42;light.penumbra=.45;light.color.set(PARK_NIGHT_LOOK.window);light.intensity=nightBlend*90;
   }else{
    light.angle=1.15;light.penumbra=1;light.color.set(mainPark?PARK_NIGHT_LOOK.lantern:REGION_NIGHT_STYLES[washRegion]?.wash||'#d48d48');
    light.position.set(origin.x+(index?-12:12),origin.y+9,origin.z+18);light.target.position.set(origin.x+(index?-38:38),origin.y+9,origin.z-8);light.intensity=nightBlend*420;
   }
  });
  for(const controller of atmospheres.values())controller.update(time,nightBlend,camera.position);
  construction?.update({time,nightBlend,reducedMotion,camera});
  spirits.update(time,nightBlend,camera.position,parade,mainPark?(player.parkPickups??[]):null);
  streetLight.update(nightBlend,camera.position);
  for(const n of waterFallbacks)n.visible=wet||quality==='low';
  if(water){water.visible=!wet&&quality!=='low';water.material.uniforms.time.value=((time%10000)+10000)%10000*.38;
   // Three's Water takes its base colour from sunColor rather than waterColor, and the
   // day sun here is warm (#ffe9cd) - which is why the lake read muddy brown over the
   // shallow basin. Feed it a cool sky tint instead, and keep a teal body colour.
   water.material.uniforms.sunColor.value.set(lerpColor('#9dc4e6','#41608c',nightBlend)).multiplyScalar(lerp(1,.95,nightBlend));
   water.material.uniforms.waterColor.value.set(lerpColor('#22525e','#25465c',nightBlend));}
  sampleRides(time,rideStates);
  for(const l of lights)if(l.binding){const pack=ridePacks.get(l.binding.ride);l.node||=pack&&nodeNamed(pack.gltf.scene,l.binding.node);if(l.node){const p=l.binding.localPosition;l.position.set(p.x,p.y,p.z);l.node.localToWorld(l.position);}}
  const distance=l=>l.position.distanceToSquared(camera.position),byDistance=(a,b)=>distance(a)-distance(b);
  // A visible landmark can be 50m away while its light is only 2m from its own
  // surface. Reserve part of the same pool instead of switching it off at 40m.
  const modeVisible=l=>l.mode==='night'?nightBlend>.001:l.mode==='day'?nightBlend<.999:true;
  const focal=lights.filter(l=>modeVisible(l)&&l.landmark&&distance(l)<260*260).sort(byDistance).slice(0,quality==='low'?1:2);
  const near=[...focal,...lights.filter(l=>modeVisible(l)&&!l.landmark&&distance(l)<1600).sort(byDistance)];
  const lightingBudget=quality==='high'?10:quality==='low'?2:6;
  if(mainPark&&nightBlend>.2){
   const impactAge=time-impactLight.at;
   const hotImpact=impactAge>=0&&impactAge<.43&&camera.position.distanceToSquared(impactLight.position)<38**2;
   const {projectiles,flashes}=player.combat??{};
   const bolt=flashes?.find(f=>time>=f.startAt&&time<f.endAt&&camera.position.distanceToSquared(f.position)<38**2);
   const orb=projectiles?.find(p=>time>=p.startAt&&time<p.endAt&&camera.position.distanceToSquared(p.position)<25**2);
   const spell=bolt??orb;
   if(hotImpact){
    const gain=THREE.MathUtils.smoothstep(impactAge,-.018,.08)*(1-THREE.MathUtils.smoothstep(impactAge,.08,.43));
    spellLight.position.copy(impactLight.position);
    spellLight.position.y+=.62;
    spellLight.color='#ff954b';spellLight.range=10.5;
    spellLight.intensity=260*gain*(reducedMotion?.5:1);
    near.splice(Math.min(1,near.length),0,spellLight);
   }else if(spell&&quality!=='low'&&(!reducedMotion||spell.element==='fire')){
    const age=time-spell.startAt;
    spellLight.position.copy(spell.position);spellLight.color=spellColors[spell.element];
    spellLight.intensity=bolt?280*Math.exp(-age*9):spell.element==='fire'?92*(reducedMotion?.5:1):44;
    spellLight.range=bolt?15:8;
    near.splice(Math.min(2,near.length),0,spellLight);
   }
  }
  lightPoolStats=updateFixedLightPool(lampPool,near,lightingBudget,nightBlend,nightBlend>.02||underground||wet||city);
  if(allowLocalAtmosphere&&!legacyFogBaseline&&localFog.settings.enabled)fogLayout?.update?.({time,nightBlend,camera,scene,lights:lampPool,washLights,authoredLights:lights,player});
  if(player.active!==false)stream(player.position).catch(e=>onError('stream',e));
 }
 function render(dt,photoSubjects=null,nearbyPeers=0,playerShadow=null){
  const paced=world?.parkScope?.id==='main';
  const dense=paced&&quality==='medium'&&nearbyPeers>=DENSE_CROWD_PEERS&&!photoSubjects?.length;
  const shadowTurn=(auxiliaryFrame++%2)===0;
  viewRefreshTime+=dt;
  let mirrorStrength=1;
  if(paced&&water){
   const view=camera.position;
   if(!photoSubjects?.length){
    mirrorStrength=parkLakeMirrorWeight(view,moonLake);
    if(dense)mirrorStrength*=denseLakeMirrorWeight(view,moonLake);
   }
   water.material.uniforms.parkMirrorStrength.value=mirrorStrength;
   water.material.uniforms.parkWaterHorizon.value.copy(scene.fog.color).multiplyScalar(.77);
  }
  reflectionUpdate?.beginFrame(!paced||mirrorStrength>.001&&(!shadowTurn||quality==='high')&&(dense?refreshCrowdMirror:refreshMirror)(viewRefreshTime,camera));
  if(paced&&renderer.shadowMap.enabled&&(shadowNeedsRefresh||(quality==='high'||shadowTurn)&&(dense?refreshCrowdShadows:refreshShadows)(viewRefreshTime,camera))){
   renderer.shadowMap.needsUpdate=true;
   shadowNeedsRefresh=false;
  }
  const autoUpdate=scene.matrixWorldAutoUpdate;
  if(autoUpdate===true)scene.updateMatrixWorld();
  if(playerShadow&&renderer.shadowMap.enabled)playerShadow.update(renderer.shadowMap.autoUpdate||renderer.shadowMap.needsUpdate);
  // Main, transmission and water-mirror passes sample the same world pose.
  // Camera-specific model-view matrices and skeleton uploads still run in Three.
  scene.matrixWorldAutoUpdate=false;
  try{return post.render(dt,true,photoSubjects);}finally{scene.matrixWorldAutoUpdate=autoUpdate;}
 }
 function setQuality(value){quality=value;post.setQuality(value==='low');post.setAntialiasSamples(value==='high'?4:value==='low'?0:2);renderer.shadowMap.enabled=value!=='low';renderer.setPixelRatio(Math.min(devicePixelRatio,value==='high'?1.5:value==='low'?1:1.25));resize();}
 function setReducedMotion(value){reducedMotion=!!value;for(const c of atmospheres.values())c.setReducedMotion(reducedMotion);spirits.setReducedMotion(reducedMotion);}
 function resize(){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);post.resize(innerWidth,innerHeight);shadowNeedsRefresh=true;}
 function stats(){return {construction:construction?.stats(),postprocessing:post.stats(),refraction:refractions.stats(),streetLighting:streetLight.stats(),activeWashLights:washLights.filter(l=>l.visible&&l.intensity>0).length,spirits:spirits.stats(),calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures,loaded:[...packs.keys()],loading:[...pending.keys()],resourceMemory:{...modelMemory,textureSharing:templateTextures.stats(),scope:'Source BIN references detached after preparation; not measured process RSS or GPU memory freed.'},practicalsBound:boundFixtures.size,lightCandidates:lights.length,ordinaryLampLightCandidates:lights.filter(l=>l.ordinaryLamp).length,nightBlend,visibleLightSlots:lightPoolStats.slots,activePointLights:lightPoolStats.active,activeLandmarkLights:lightPoolStats.landmarks,ordinaryLampMaterials:ordinaryLampMaterials.size,shadowAnchorGame:sun.target.position.toArray(),shadowTexelMetres:[shadowGrid.texelX,shadowGrid.texelY],renderWork:{cameraRaycast:cameraRaycasts.stats(),reflection:reflectionUpdate?.stats(),ridePoseSamples,ridePoseSkips,spatialInstances:Object.fromEntries(spatialInstances),staticBatches:Object.fromEntries([...staticBatches].map(([id,b])=>[id,b.stats])),staticTransforms:Object.fromEntries(staticTransforms)},photoProps:{...photoVisibility,cameraProxies:Object.fromEntries([...photoCameraProxies].map(([id,p])=>[id,p.stats]))},atmosphere:Object.fromEntries([...atmospheres].map(([id,c])=>[id,c.stats()]))};}
 function lerpColor(a,b,t){return new THREE.Color(a).lerp(new THREE.Color(b),t);}
 function dispose(){if(disposed)return;disposed=true;construction?.dispose();outdoorEnvironment?.dispose();contactShadow.dispose();cameraRaycasts.dispose();spirits.dispose();streetLight.dispose();rideLighting.dispose();refractions.dispose();parkStone.dispose();parkMist.dispose();for(const c of atmospheres.values())c.dispose();for(const b of staticBatches.values())b.dispose();for(const p of photoCameraProxies.values())p.dispose();water?.material.dispose();post.dispose();sky.dispose();renderer.dispose();}
 // The court plaque floats at chest height in front of the colossus; drop it to a low marker.
 (function lowerCourtPlaque(){
  let tries=0;
  const id=setInterval(()=>{
   tries++;
   const a=scene.getObjectByName('LUNAR_BOSS_COURT_·_Entrance_plaque_midnight_enamel');
   const b2=scene.getObjectByName('LUNAR_BOSS_COURT_·_Entrance_plaque_enamel_gold_lettering');
   if(a&&b2){
    for(const m of [a,b2]){m.position.y-=2.35;m.position.z+=1.4;}
    clearInterval(id);console.info('court plaque lowered');
   } else if(tries>80)clearInterval(id);
  },1500);
 })();
 // A cool front fill for the 12 m colossus so the chest emblem reads at night.
 (function bossFrontFill(){
  const spot=new THREE.SpotLight('#bcd2ff',0,40,.38,.65,2);
  spot.position.set(0,10,-186);spot.target.position.set(0,8,-197);spot.castShadow=false;
  scene.add(spot,spot.target);
  const tick=()=>{const near=scene.getObjectByName('main-park-boss-hero');if(!near)return;spot.intensity=nightBlend*14;};
  setInterval(tick,500);
 })();
 // Plaza floor stack: four overlapping 15 m basalt discs at y=4.30; keep the centred one.
 (function flattenPlazaFloor(){
  const keep='LUNAR_BOSS_COURT_·_Blasted_basalt_tone_3';
  let tries=0;
  const id=setInterval(()=>{
   tries++;
   const names=['LUNAR_BOSS_COURT_·_Blasted_basalt_tone_1','LUNAR_BOSS_COURT_·_Blasted_basalt_tone_2','LUNAR_BOSS_COURT_·_Blasted_basalt_tone_4'];
   let found=0;
   for(const n of names){const m=scene.getObjectByName(n);if(m){m.visible=false;found++;}}
   if(found===names.length){clearInterval(id);console.info('plaza floor stack flattened');}
   else if(tries>80)clearInterval(id);
  },1500);
 })();
 // The wardrobe's timber plaque is unlit at night; give it a readable painted face.
 (function paintWardrobeSign(){
  const loader=new THREE.TextureLoader();
  let tries=0;
  const id=setInterval(()=>{
   tries++;
   const plaque=scene.getObjectByName('Wardrobe__Front_timber_doorway_plaque');
   if(plaque){
    const tex=loader.load('/assets/world-v1/lead-delivery/textures/wardrobe_sign.png?v='+Date.now());
    tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;
    plaque.material=new THREE.MeshStandardMaterial({map:tex,roughness:0.55,metalness:0.12,emissive:'#4a3518',emissiveIntensity:0.55});
    clearInterval(id);console.info('wardrobe sign painted');
   } else if(tries>80)clearInterval(id);
  },1500);
 })();
 // The lake fireworks deck has an authored board standing in the sight line; hide it once.
 (function clearFireworksSightline(){
  let tries=0;
  const id=setInterval(()=>{
   tries++;
   const a=scene.getObjectByName('LAKE_G_77_E2_wood');
   const b2=scene.getObjectByName('LAKE_G_78_E2_ivory');
   if(a)a.visible=false;
   if(b2)b2.visible=false;
   if(a&&b2){clearInterval(id);console.info('fireworks sightline cleared');}
   else if(tries>80)clearInterval(id);
  },1500);
 })();
 // Lead-delivery material overrides: apply the delivered PBR set by material name.
 (function applyLeadMaterialOverrides(){
  let doc=null;const seen=new WeakSet();const texCache=new Map();let tries=0;
  const base='/assets/world-v1/lead-delivery/textures/';
  const loader=new THREE.TextureLoader();
  function tex(file,srgb,repeat){
   const key=file+'|'+repeat;
   if(texCache.has(key))return texCache.get(key).clone();
   const t=loader.load(base+file);
   t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;
   t.anisotropy=4;t.repeat.set(repeat,repeat);texCache.set(key,t);return t.clone();
  }
  function tick(){
   tries++;
   if(!doc||tries>90)return;
   scene.traverse(o=>{
    if(!o.isMesh||!o.material)return;
    const list=Array.isArray(o.material)?o.material:[o.material];
    for(const m of list){
     if(!m||seen.has(m))continue;
     const rec=doc.byName.get(m.name||'');
     if(!rec)continue;
     const set=rec.set?doc.sets[rec.set]:null;
     if(!set&&!rec.color)continue;
     seen.add(m);
     if(rec.albedo&&!set){m.map=tex(rec.albedo,true,rec.repeat||1);}
     if(rec.noMap&&m.map){m.map=null;}
     if(rec.color&&m.color)m.color.set(rec.color);
     if(typeof rec.metalness==='number')m.metalness=rec.metalness;
     if(typeof rec.roughness==='number')m.roughness=rec.roughness;
     if(set&&!(m.map&&m.normalMap&&m.roughnessMap)){
      m.map=tex(set.albedo,true,rec.repeat);
      m.roughnessMap=tex(set.roughness,false,rec.repeat);
      m.normalMap=tex(set.normal,false,rec.repeat);
      m.normalScale=new THREE.Vector2(set.normalScale,set.normalScale);
     }
     m.needsUpdate=true;
    }
   });
  }
  fetch('/assets/world-v1/lead-delivery/material-overrides.json').then(r=>r.ok?r.json():null).then(d=>{
   if(!d)return;
   doc={sets:d.sets,byName:new Map(d.materials.map(m=>[m.material,m]))};
   tick();const id=setInterval(tick,800);setTimeout(()=>clearInterval(id),60000);
  }).catch(()=>{});
 })();
 return{sharedLightPool:true,get nightBlend(){return nightBlend;},setFireHeat:(p,s,r)=>post.setFireHeat(p,s,r,reducedMotion),
  flashFireImpact(p,at){if(at<impactLight.at)return;impactLight.position.copy(p);impactLight.at=at;},
  resetFireImpact(){impactLight.at=-Infinity;},ghostHunt:spirits.hunt,renderer,compileAsync:post.compileAsync,scene,camera,init,load,loadArrival,loadBackgroundDetails,stream,update,sampleRides,render,resize,setQuality,setReducedMotion,stats,dispose,getRegion,getCameraOccluders,events:mapEvents,occluders,packs,ridePacks,registerParadeLeader:spirits.registerLeader,setGuideTarget:spirits.setGuideTarget};
}
