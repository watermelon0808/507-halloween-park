import test from'node:test';import assert from'node:assert/strict';import {closeSync,openSync,readFileSync,readSync} from 'node:fs';import * as THREE from'three';import{removeClosedSkyVisuals,removeLegacySkyVisualsH,scopedSkyAtmosphere,updateSkyVisibilityH}from'../src/world-v1/sky-world-view-h.js';
import {createAuthoredAtmosphere} from '../src/world-v1/atmosphere.js';
test('only exact obsolete sky nodes are removed before batching; other six district nodes retain parents',()=>{const scene=new THREE.Group(),sky=new THREE.Group(),other=new THREE.Group();sky.name='old-island';other.name='other-floor';scene.add(sky,other);const def={hideOldVisualNodes:[{assetId:'terrain-structures',nodes:['old-island']}]};assert.deepEqual(removeLegacySkyVisualsH({scene},'common',def),[]);assert.deepEqual(removeLegacySkyVisualsH({scene},'terrain-structures',def),['old-island']);assert.equal(sky.parent,null);assert.equal(other.parent,scene);});
test('near/far are exclusive; loading a partial district never hides the complete far silhouette',()=>{const definition={origin:[100,100,-820],lod:{switchDistance:430,farAsset:'far',hideNearAssets:['island','castle','course']},disableOldAssetIds:['old']},pack=()=>({scene:new THREE.Group()}),packs=new Map([['far',pack()],['island',pack()],['old',pack()]]),p={x:100,y:100,z:-820};let s=updateSkyVisibilityH(packs,definition,p);assert.equal(s.nearReady,false);assert.equal(packs.get('far').scene.visible,true);assert.equal(packs.get('island').scene.visible,false);assert.equal(packs.get('old').scene.visible,false);packs.set('castle',pack());packs.set('course',pack());s=updateSkyVisibilityH(packs,definition,p);assert.equal(s.near,true);assert.equal(packs.get('far').scene.visible,false);assert.ok(['island','castle','course'].every(id=>packs.get(id).scene.visible));s=updateSkyVisibilityH(packs,definition,{x:100,y:4,z:0});assert.equal(s.near,false);assert.equal(packs.get('far').scene.visible,true);assert.ok(['island','castle','course'].every(id=>!packs.get(id).scene.visible));});

test('scoped sky cleanup uses the delivered GLB hierarchy and preserves ground resources',()=>{
 const manifest=JSON.parse(readFileSync(new URL('../assets/world-v1/world.json',import.meta.url),'utf8'));
 const sanitize=THREE.PropertyBinding.sanitizeNodeName;
 function exportedScene(id){
  const asset=manifest.assets.find(a=>a.id===id),fd=openSync(new URL('..'+asset.url,import.meta.url),'r');
  let source;
  try{
   const header=Buffer.alloc(20);readSync(fd,header,0,header.length,0);
   const json=Buffer.alloc(header.readUInt32LE(12));readSync(fd,json,0,json.length,20);source=JSON.parse(json.toString('utf8'));
  }finally{closeSync(fd);}
  const scene=new THREE.Group(),nodes=source.nodes.map(d=>{const n=new THREE.Group();n.name=sanitize(d.name??'');n.userData=d.extras??{};return n;});
  source.nodes.forEach((d,i)=>{if(d.children?.length)nodes[i].add(...d.children.map(c=>nodes[c]));});
  scene.add(...source.scenes[source.scene??0].nodes.map(i=>nodes[i]));
  return {scene};
 }
 const structures=exportedScene('terrain-structures'),water=exportedScene('terrain-water'),seasonal=exportedScene('seasonal'),practicals=exportedScene('practicals'),ground=exportedScene('terrain-base');
 const removed=removeClosedSkyVisuals(structures,'terrain-structures');
 assert.equal(removed.length,11);
 assert.ok(removed.includes('sky-island-sculpted-rock-underside'));
 assert.ok(structures.scene.getObjectByName('moon-bridge-1-curved-solid-deck'));
 assert.ok(structures.scene.getObjectByName(sanitize('road:west-shore:north-shore')));
 assert.deepEqual(removeClosedSkyVisuals(water,'terrain-water'),['water-sky-garden']);
 assert.ok(water.scene.getObjectByName('water-moon'));
 assert.ok(water.scene.getObjectByName('water-entry-court'));
 const removedBindings=new Set();
 assert.ok(removeClosedSkyVisuals(seasonal,'seasonal',removedBindings).includes('ICON_SKY_ORBIT'));
 const layout=scopedSkyAtmosphere(manifest.seasonal,removedBindings,sanitize);
 assert.ok(removedBindings.has('FEST_GHOST_31'));
 assert.doesNotThrow(()=>createAuthoredAtmosphere(seasonal.scene,layout));
 assert.ok(!seasonal.scene.getObjectByName('Astrolabe_engraved_equatorial_ring'));
 assert.equal(removeClosedSkyVisuals(practicals,'practicals').length,2);
 assert.deepEqual(removeClosedSkyVisuals(ground,'terrain-base'),[]);
});
