import test from'node:test';import assert from'node:assert/strict';import * as T from'three';import{createRefractionLOD}from'../src/world-v1/refraction-lod.js';
const make=(name)=>{const m=new T.MeshPhysicalMaterial({transmission:1,roughness:.01,opacity:1,color:0x779aa3});m.name=name;const n=new T.Mesh(new T.BoxGeometry(2,3,.05),m);n.updateMatrixWorld();return n;};
test('scenic glass stays tinted in flight while a separate cabin pane restores physical refraction',()=>{
 const distant=make('E2_glass'),cabin=make('E2_glass'),cam=new T.PerspectiveCamera(),lod=createRefractionLOD();
 const tint=distant.material.color.clone(),roughness=distant.material.roughness,geometry=distant.geometry;
 distant.userData.refractionNearDistance=0;
 lod.register(distant);lod.register(cabin);
 for(const distance of [150,0]){
  cam.position.z=distance;lod.update(cam);
  assert.equal(distant.material.transmission,0);assert.equal(distant.material.opacity,.18);
  assert.equal(distant.material.roughness,roughness);assert.ok(distant.material.color.equals(tint));
  assert.equal(distant.geometry,geometry);assert.ok(distant.visible);
  assert.equal(cabin.material.transmission,distance===0?1:0);
 }
 lod.dispose();
});
test('distant thin window retains original geometry and tint; nearby view restores exact physical transparency',()=>{const n=make('E2_glass'),g=n.geometry,col=n.material.color.clone(),sys=createRefractionLOD(),camera=new T.PerspectiveCamera();sys.register(n);camera.position.set(0,2,80);sys.update(camera);assert.equal(n.material.transmission,0);assert.equal(n.material.transparent,true);assert.equal(n.material.opacity,.18);assert.equal(n.geometry,g);assert.ok(n.material.color.equals(col));camera.position.set(0,2,3);sys.update(camera);assert.equal(n.material.transmission,1);assert.equal(n.material.opacity,1);assert.equal(n.material.transparent,false);sys.dispose();assert.equal(n.material.transmission,1);});
test('ocean dome remains physically refractive underwater and dry-city, while earth occludes it from above',()=>{const n=make('E2_glass');n.userData.role='dome-shell';const sys=createRefractionLOD(),camera=new T.PerspectiveCamera();sys.register(n);camera.position.set(0,5,20);sys.update(camera);assert.equal(n.visible,false);sys.update(camera,{wet:true});assert.equal(n.visible,true);assert.equal(n.material.transmission,1);sys.update(camera,{city:true});assert.equal(n.visible,true);sys.dispose();assert.equal(n.visible,true);});
test('known auxiliary pools restore their original material; other physical surfaces and disabled reference preserve source',()=>{const water=make('W1_physical_fresh_and_salt_water'),other=make('other-glass'),sys=createRefractionLOD(),camera=new T.PerspectiveCamera();water.material.transmission=.7;sys.register(water);sys.register(other);sys.update(camera);assert.equal(water.material.transmission,0);assert.equal(other.material.transmission,1);sys.dispose();assert.equal(water.material.transmission,.7);assert.equal(water.material.transparent,false);const thin=make('E2_glass'),off=createRefractionLOD({enabled:false});off.register(thin);camera.position.z=200;off.update(camera);assert.equal(thin.material.transmission,1);assert.equal(thin.material.transparent,false);off.dispose();});
