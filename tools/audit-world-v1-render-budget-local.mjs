import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {partitionStaticInstances} from '../src/world-v1/spatial-instances.js';
import {mergeStaticFixtures} from '../src/world-v1/static-batches.js';
import {bootstrapAssetIds} from '../src/world-v1/load-plan.js';
import {removeLegacySkyVisualsH} from '../src/world-v1/sky-world-view-h.js';
import {createRefractionLOD} from '../src/world-v1/refraction-lod.js';
import {createAuthoredAtmosphere} from '../src/world-v1/atmosphere.js';
import {createShadowGrid} from '../src/world-v1/render-stability.js';

// CPU submission estimates only. The exact selected GLBs are decoded by the
// project's pinned Meshopt decoder; image pixels and all WebGL work are absent.
globalThis.ProgressEvent ||= class ProgressEvent {constructor(type,values={}){this.type=type;Object.assign(this,values);}};
const flags=Object.fromEntries(process.argv.slice(2).map(value=>{const p=value.indexOf('=');return p<0?[value,true]:[value.slice(0,p),value.slice(p+1)];}));
const world=JSON.parse(fs.readFileSync(flags['--world']||'assets/world-v1/world.json'));
const baseline=flags['--baseline']?JSON.parse(fs.readFileSync(flags['--baseline'],'utf8').split(/\r?\n/).find(line=>line.startsWith('{'))).initial:null;
const bootstrap=new Set(bootstrapAssetIds(world)),fixtureLimit=Number(flags['--fixture-limit']??4096),cellSize=Number(flags['--cell-size']??64);
const requested=flags['--ids']?.split(',')||baseline?.loaded;
const template=id=>id.startsWith('npc-')||id.startsWith('parade-cast-')||world.templateAssetIds?.includes(id)||['spirits','ambient-spirits-f','vfx','forest-adventure','adventure-academy','element-projectiles','quidditch-f','indoor-games-f'].includes(id);
const assets=world.assets.filter(a=>!template(a.id)&&(requested?requested.includes(a.id):!['user-photo-sofa','user-photo-figure'].includes(a.id)&&!a.id.endsWith('-interiors-g')&&a.id!=='common-interiors-g'&&!['sky-landmark-lod-g','sky-landmark-lod-g-02','landmark-sky'].includes(a.id)));
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
loader.register(parser=>({name:'CPU_ONLY_TEXTURE_STUB',loadTexture(index){const texture=new THREE.Texture();texture.name=parser.json.textures[index]?.name||'cpu-texture-'+index;return Promise.resolve(texture);}}));
const definitions=flags['--cameras']?JSON.parse(fs.readFileSync(flags['--cameras'])):baseline?[{name:'actual-frozen-H1-entry',...baseline.camera}]:[
 {name:'entry-looking-in',position:[0,6.4,82],target:[0,9,-30]},
 {name:'entry-preview',position:[0,16.015,93],target:[0,19,18]},
 {name:'lake-to-entry',position:[-25,9,-249],target:[0,13,-110]},
 {name:'forest-frontage',position:[-273,11,-338],target:[-290,10,-360]},
 {name:'academy-court',position:[-122,14,-660],target:[-131,13,-703]},
];
function frustum(camera){return new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));}
function mirrorOf(camera){
 const mirror=camera.clone(),normal=new THREE.Vector3(0,1,0),rotation=new THREE.Matrix4().extractRotation(camera.matrixWorld),target=new THREE.Vector3(0,0,-1).applyMatrix4(rotation).add(camera.position);
 mirror.position.copy(camera.position).reflect(normal);mirror.up.set(0,1,0).applyMatrix4(rotation).reflect(normal);mirror.lookAt(target.reflect(normal));mirror.updateMatrixWorld();mirror.projectionMatrix.copy(camera.projectionMatrix);
 const plane=new THREE.Plane(normal,0).applyMatrix4(mirror.matrixWorldInverse),clip=new THREE.Vector4(...plane.normal.toArray(),plane.constant),p=mirror.projectionMatrix.elements,q=new THREE.Vector4((Math.sign(clip.x)+p[8])/p[0],(Math.sign(clip.y)+p[9])/p[5],-1,(1+p[10])/p[14]);clip.multiplyScalar(2/clip.dot(q));p[2]=clip.x;p[6]=clip.y;p[10]=clip.z+1;p[14]=clip.w;return mirror;
}
const cameras=definitions.map(d=>{
 const camera=new THREE.PerspectiveCamera(62,d.aspect||16/9,.06,d.far||2400);camera.position.fromArray(d.position);if(d.quaternion)camera.quaternion.fromArray(d.quaternion);else camera.lookAt(new THREE.Vector3(...d.target));camera.updateMatrixWorld();
 const light=new THREE.DirectionalLight(),offset=new THREE.Vector3(-180,344,120),anchor=camera.position.clone();anchor.y-=4;createShadowGrid(offset,170,170,2048,2048).snap(anchor,light.target.position);light.position.copy(light.target.position).add(offset);Object.assign(light.shadow.camera,{left:-85,right:85,top:85,bottom:-85,near:1,far:640});light.shadow.camera.updateProjectionMatrix();light.updateMatrixWorld();light.target.updateMatrixWorld();light.shadow.updateMatrices(light);
 return {definition:d,camera,main:frustum(camera),mirror:frustum(mirrorOf(camera)),shadow:light.shadow.getFrustum()};
});
const totals=()=>({draws:0,triangles:0,meshes:0,opaqueDraws:0,opaqueTriangles:0,transmissionDraws:0,transparentDoubleSidedDraws:0,instanceFrustumTriangles:0,instanceFrustumDraws:0});
function estimate(root,view,shadow=false){
 const result=totals(),top=[],materials=new Map();
 root.traverseVisible(n=>{
  if(!n.isMesh||!(n.layers.mask&1)||shadow&&!n.castShadow||n.frustumCulled&&!view.intersectsObject(n))return;
  const g=n.geometry,drawCount=Math.min(g.index?.count??g.attributes.position.count,g.drawRange.count),groups=Array.isArray(n.material)?g.groups:[{start:0,count:drawCount,materialIndex:0}],instances=n.isInstancedMesh?n.count:1;let draws=0,triangles=0;
  for(const group of groups){const m=Array.isArray(n.material)?n.material[group.materialIndex]:n.material;if(!m?.visible)continue;const start=Math.max(group.start,g.drawRange.start),end=Math.min(group.start+group.count,g.drawRange.start+g.drawRange.count,g.index?.count??g.attributes.position.count),tris=Math.max(0,end-start)/3*instances,multiplier=!shadow&&m.transparent&&m.side===THREE.DoubleSide&&!m.forceSinglePass?2:1;
   if(!tris)continue;draws+=multiplier;triangles+=tris*multiplier;const material=materials.get(m.name)||{name:m.name,draws:0,triangles:0};material.draws+=multiplier;material.triangles+=tris*multiplier;materials.set(m.name,material);
   if(!m.transparent&&!(m.transmission>0)){result.opaqueDraws++;result.opaqueTriangles+=tris;}if(m.transmission>0)result.transmissionDraws++;if(multiplier===2)result.transparentDoubleSidedDraws++;
  }
  if(!draws)return;let visibleInstances=instances;if(n.isInstancedMesh){visibleInstances=0;if(!g.boundingSphere)g.computeBoundingSphere();const matrix=new THREE.Matrix4(),world=new THREE.Matrix4(),sphere=new THREE.Sphere();for(let i=0;i<n.count;i++){n.getMatrixAt(i,matrix);world.multiplyMatrices(n.matrixWorld,matrix);sphere.copy(g.boundingSphere).applyMatrix4(world);if(view.intersectsSphere(sphere))visibleInstances++;}}result.instanceFrustumTriangles+=triangles/instances*visibleInstances;result.instanceFrustumDraws+=visibleInstances?draws:0;result.draws+=draws;result.triangles+=triangles;result.meshes++;const sphere=n.boundingSphere||g.boundingSphere;top.push({name:n.name,triangles,draws,instances,visibleInstances,material:[n.material].flat().map(m=>m.name),radius:sphere?.radius,sourceNames:n.userData.sourceNames});
 });
 return {...result,materials:[...materials.values()].sort((a,b)=>b.triangles-a.triangles).slice(0,12),top:top.sort((a,b)=>b.triangles-a.triangles).slice(0,12)};
}
const report={createdAt:new Date().toISOString(),build:world.build,scope:'CPU-only exact selected GLB submission estimate. Includes geometry, instance matrices, visibility, frustum tests, material groups and transparent double-sided passes. Excludes image decode, GPU work, transient engine effects, live actors, and renderer-internal postprocessing. Reflection uses the installed Water oblique camera and shadow uses the installed sun grid. Transmission repeat is reported separately. No asset or frozen service was changed.',runtime:process.version,fixtureLimit,cellSize,cameras:definitions,bootstrap:[...bootstrap],baseline:baseline&&{path:flags['--baseline'],calls:baseline.calls,triangles:baseline.triangles,fps:baseline.fps,loaded:baseline.loaded,excludedTemplates:baseline.loaded.filter(template)},night:Number(flags['--night']||0),assets:[]};
for(const asset of assets){
 const bytes=fs.readFileSync(path.join(flags['--asset-root']||'.',asset.url.replace(/^\//,''))),sha256=createHash('sha256').update(bytes).digest('hex');assert.equal(sha256,asset.sha256,'Selected asset hash '+asset.id);const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
 removeLegacySkyVisualsH(gltf,asset.id,world.skyWorld,{sanitize:THREE.PropertyBinding.sanitizeNodeName});const root=gltf.scene,layout=world[asset.id]||{},excludedNodes=new Set([...(layout.animations||[]).flatMap(a=>[a.node,...(a.wingNodes||[]).map(w=>w.node)]),...(layout.bindings||[]).map(b=>b.rootNode)].filter(Boolean).map(THREE.PropertyBinding.sanitizeNodeName)),visibilityRoots=new Set([...(layout.dayNodes||[]),...(layout.nightNodes||[])].map(THREE.PropertyBinding.sanitizeNodeName));
 let partition=null,merged=null,atmosphere=null;root.updateMatrixWorld(true);
 if(!gltf.animations.length&&!asset.id.startsWith('ride-'))partition=partitionStaticInstances(root,{excludedNodes,visibilityRoots,cellSize:asset.id==='landscape'?Number(flags['--landscape-cell']??96):Number(flags['--instance-cell']??64),minCount:Number(flags['--min-count']??12),minSpan:Number(flags['--min-span']??96),mergeAcrossSources:!!flags['--merge-all']||asset.id==='landscape'});
 const refractions=createRefractionLOD();root.traverse(n=>{if(!n.isMesh)return;n.castShadow=!['terrain-base','landscape'].includes(asset.id)&&n.userData.runtime_cast_shadow!==false;n.receiveShadow=true;n.frustumCulled=true;if(!n.userData.role&&n.userData.w1_role)n.userData.role=n.userData.w1_role;n.userData.refractionNearDistance=asset.id.startsWith('ride-')?12:6;refractions.register(n);if(asset.id==='terrain-water'){n.castShadow=false;n.visible=!(n.userData.waterLevel===0&&!n.userData.variableWaterLevel);}});
 if(fixtureLimit&&!gltf.animations.length&&!asset.id.startsWith('ride-')&&!['terrain-base','terrain-water','terrain-structures','landscape'].includes(asset.id))merged=mergeStaticFixtures(root,{excludedNodes,visibilityRoots,maxTriangles:fixtureLimit,cellSize});
 if(['festival','icons','seasonal',...(world.park?.components||[]),...(world.life?.components||[]),...(world.streets?.components||[]),...(world.skyWorld?.bootstrapAssets||[]),...(world.skyWorld?.nearAssets||[])].includes(asset.id)&&layout)atmosphere=createAuthoredAtmosphere(root,layout,{hiddenAnimationTypes:world.spirits?['ghost']:[]});
 const row={id:asset.id,url:asset.url,bootstrap:bootstrap.has(asset.id),bytes:bytes.length,sha256,partition,merged:merged?.stats,views:[]};
 if(flags['--matrix-work']){let nodes=0,localAutoUpdate=0;root.traverse(n=>{nodes++;if(n.matrixAutoUpdate)localAutoUpdate++;});const samples=[];for(let i=0;i<100;i++){const start=performance.now();root.updateMatrixWorld();if(i>=20)samples.push(performance.now()-start);}samples.sort((a,b)=>a-b);row.matrixWork={nodes,localAutoUpdate,oneTraversalMedianMs:samples[40],oneTraversalP95Ms:samples[76],iterations:samples.length,note:'CPU microbenchmark of an already-decoded subtree, no renderer/animation/GPU. Hidden nodes are traversed too.'};}
 for(const c of cameras){root.visible=true;refractions.update(c.camera);atmosphere?.update(0,Number(flags['--night']||0),c.camera.position);root.updateMatrixWorld(true);const main=estimate(root,c.main),mirror=estimate(root,c.mirror),shadow=estimate(root,c.shadow,true);for(const pass of [main,mirror,shadow])assert.ok(pass.instanceFrustumTriangles<=pass.triangles+1e-6);row.views.push({name:c.definition.name,main,mirror,shadow});}
 report.assets.push(row);console.log(JSON.stringify({id:row.id,bootstrap:row.bootstrap,entry:row.views[0]&&{main:row.views[0].main.triangles,draws:row.views[0].main.draws,mirror:row.views[0].mirror.triangles,shadow:row.views[0].shadow.triangles},partition,merged:merged?.stats}));
 atmosphere?.dispose();refractions.dispose();merged?.dispose();const disposed=new Set();root.traverse(n=>{if(n.geometry&&!disposed.has(n.geometry)){disposed.add(n.geometry);n.geometry.dispose();}});
}
report.summary=cameras.map(c=>({name:c.definition.name,assets:report.assets.map(a=>({id:a.id,bootstrap:a.bootstrap,...Object.fromEntries(['main','mirror','shadow'].map(pass=>{const v=a.views.find(v=>v.name===c.definition.name)[pass];return[pass,{draws:v.draws,triangles:v.triangles,opaqueDraws:v.opaqueDraws,opaqueTriangles:v.opaqueTriangles,transmissionDraws:v.transmissionDraws}];}))})).sort((a,b)=>(b.main.triangles+b.mirror.triangles+b.shadow.triangles)-(a.main.triangles+a.mirror.triangles+a.shadow.triangles))}));
for(const summary of report.summary){summary.totals={};for(const pass of ['main','mirror','shadow']){const sum={draws:0,triangles:0};for(const asset of summary.assets){sum.draws+=asset[pass].draws;sum.triangles+=asset[pass].triangles;}summary.totals[pass]=sum;}summary.combined={draws:Object.values(summary.totals).reduce((n,v)=>n+v.draws,0),triangles:Object.values(summary.totals).reduce((n,v)=>n+v.triangles,0)};}
const output=flags['--output']||'output/world-v1-local-render-budget.json';fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({output,assets:report.assets.length,scope:report.scope}));
