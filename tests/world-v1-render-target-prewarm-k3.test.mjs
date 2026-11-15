import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {WebGLPrograms} from 'three/src/renderers/webgl/WebGLPrograms.js';
import {createParkRendering} from '../src/park-rendering.js';

// Real composer resources, RenderPass target selection and Three's actual
// shader-parameter/cache-key code; no WebGL context, shader or GPU assertion.
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
function fixture(t){
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),saved=new THREE.WebGLCubeRenderTarget(8),environment=new THREE.Texture();scene.environment=environment;
 let target=saved,face=3,mip=2,renderCalls=0;
 const renderer={toneMapping:THREE.ACESFilmicToneMapping,outputColorSpace:THREE.SRGBColorSpace,toneMappingExposure:1.07,autoClear:true,
  info:{programs:[]},
  capabilities:{maxSamples:4,precision:'highp',logarithmicDepthBuffer:false,getMaxPrecision:p=>p},shadowMap:{enabled:true,type:THREE.PCFShadowMap},state:{buffers:{depth:{getReversed:()=>false}}},
  getSize:v=>v.set(320,180),getPixelRatio:()=>1,getRenderTarget:()=>target,getActiveCubeFace:()=>face,getActiveMipmapLevel:()=>mip,
  setRenderTarget(next,cube=0,level=0){target=next;face=cube;mip=level;},compileAsync(){return Promise.resolve();},clear(){},render(){renderCalls++;},
 };
 const pipeline=createParkRendering({renderer,scene,camera,profile:{antialiasSamples:2}});
 t.after(()=>{pipeline.dispose();saved.dispose();environment.dispose();});
 return{scene,camera,renderer,pipeline,saved,environment,renderCalls:()=>renderCalls,context:()=>[target,face,mip]};
}
function parameterReader(renderer){
 const programs=WebGLPrograms(renderer,{get:()=>null},{has:()=>false},renderer.capabilities,{}, {numPlanes:0,numIntersection:0});
 const lights=Object.fromEntries(['sun','directional','point','spot','spotLightMap','rectArea','hemi','sunShadowMap','directionalShadowMap','pointShadowMap','spotShadowMap'].map(k=>[k,[]]));Object.assign(lights,{numSpotLightShadowsWithMaps:0,numLightProbes:0});
 return(object,scene)=>{const p=programs.getParameters(object.material,lights,[],scene,object,[]);return{key:programs.getProgramCacheKey(p),outputColorSpace:p.outputColorSpace,toneMapping:p.toneMapping};};
}

test('warmup uses the actual HDR RenderPass target and Three produces its real linear/no-tone-mapping variants',async t=>{
 const f=fixture(t),read=parameterReader(f.renderer),geometry=new THREE.BoxGeometry(),lit=new THREE.Mesh(geometry,new THREE.MeshPhongMaterial()),ghost=new THREE.Mesh(geometry,new THREE.ShaderMaterial({toneMapped:false}));f.scene.add(lit,ghost);
 t.after(()=>{geometry.dispose();lit.material.dispose();ghost.material.dispose();});
 f.renderer.setRenderTarget(null);const wrong=[lit,ghost].map(o=>read(o,f.scene));f.renderer.setRenderTarget(f.saved,3,2);
 let actualTarget,compiled;
 f.renderer.compileAsync=(root,camera,scene)=>{assert.equal(root,f.scene);assert.equal(camera,f.camera);assert.equal(scene,f.scene);actualTarget=f.renderer.getRenderTarget();compiled=[lit,ghost].map(o=>read(o,scene));return Promise.resolve(root);};
 await f.pipeline.compileAsync();
 assert.equal(actualTarget.isWebGLRenderTarget,true);assert.equal(actualTarget.texture.type,THREE.HalfFloatType);assert.equal(actualTarget.samples,2);
 assert.deepEqual(f.context(),[f.saved,3,2]);assert.equal(f.scene.environment,f.environment);assert.equal(f.renderCalls(),0,'Preparing programs must not introduce a render or PMREM draw');
 let rendered;
 f.renderer.render=(scene,camera)=>{assert.equal(scene,f.scene);assert.equal(camera,f.camera);rendered=[lit,ghost].map(o=>read(o,scene));};
 new RenderPass(f.scene,f.camera).render(f.renderer,null,actualTarget);
 assert.deepEqual(compiled,rendered,'The real RenderPass selects the same program keys');
 assert.ok(compiled.every(p=>p.outputColorSpace===THREE.ColorManagement.workingColorSpace&&p.toneMapping===THREE.NoToneMapping));
 assert.equal(wrong[0].outputColorSpace,THREE.SRGBColorSpace);assert.equal(wrong[0].toneMapping,THREE.ACESFilmicToneMapping);
 assert.notEqual(wrong[0].key,compiled[0].key);assert.notEqual(wrong[1].key,compiled[1].key);
 assert.equal(f.renderer.toneMapping,THREE.ACESFilmicToneMapping);assert.equal(f.renderer.outputColorSpace,THREE.SRGBColorSpace);
});

test('target, cube face and mip restore before a pending promise yields and do not overwrite a later loading frame',async t=>{
 const f=fixture(t),pending=deferred(),nextTarget=new THREE.WebGLRenderTarget(4,4);t.after(()=>nextTarget.dispose());
 f.renderer.compileAsync=()=>{assert.notEqual(f.renderer.getRenderTarget(),f.saved);return pending.promise;};
 const result=f.pipeline.compileAsync();assert.ok(result instanceof Promise);assert.deepEqual(f.context(),[f.saved,3,2]);
 f.renderer.setRenderTarget(nextTarget,1,4);const error=Error('controlled rejection'),rejected=assert.rejects(result,e=>e===error);pending.reject(error);await rejected;
 assert.deepEqual(f.context(),[nextTarget,1,4]);assert.equal(f.renderCalls(),0);assert.equal(f.scene.environment,f.environment);
});

test('a synchronous compilation error also restores all render-target state',t=>{
 const f=fixture(t);f.renderer.compileAsync=()=>{throw Error('controlled synchronous error');};
 assert.throws(()=>f.pipeline.compileAsync(),/controlled synchronous error/);assert.deepEqual(f.context(),[f.saved,3,2]);
});

test('completed live programs initialize first-use caches after target restoration and before warmup resolves',async t=>{
 const f=fixture(t),pending=deferred(),nextTarget=new THREE.WebGLRenderTarget(4,4);t.after(()=>nextTarget.dispose());
 let calls=0;const program={program:{},isReady:()=>true,getUniforms(){calls++;assert.deepEqual(f.context(),[nextTarget,1,4]);},getAttributes(){assert.fail('getUniforms already initializes both caches in Three 0.186.1');}};
 f.renderer.compileAsync=()=>{f.renderer.info.programs.push(program);return pending.promise;};
 const result=f.pipeline.compileAsync();assert.equal(calls,0);assert.deepEqual(f.context(),[f.saved,3,2]);
 f.renderer.setRenderTarget(nextTarget,1,4);const resolved={compiled:f.scene};pending.resolve(resolved);
 assert.equal(await result,resolved);assert.equal(calls,1);assert.equal(f.renderCalls(),0);assert.deepEqual(f.context(),[nextTarget,1,4]);
});

test('pending, removed, destroyed and later-added programs are not prefetched',async t=>{
 const f=fixture(t),pending=deferred(),calls=[];
 const make=(name,ready=true)=>({name,program:{},isReady:()=>ready,getUniforms(){calls.push(name);}});
 const live=make('live'),unready=make('unready',false),removed=make('removed'),destroyed=make('destroyed'),later=make('later');
 f.renderer.info.programs.push(live,unready,removed,destroyed);f.renderer.compileAsync=()=>pending.promise;
 const result=f.pipeline.compileAsync();f.renderer.info.programs.splice(2,1);destroyed.program=undefined;f.renderer.info.programs.push(later);
 removed.isReady=destroyed.isReady=()=>assert.fail('A released program must not be queried');
 pending.resolve(f.scene);assert.equal(await result,f.scene);assert.deepEqual(calls,['live']);
});

test('disposing during compilation rejects instead of enabling ready and never queries old programs',async t=>{
 const f=fixture(t),pending=deferred();let calls=0;
 f.renderer.info.programs.push({program:{},isReady:()=>true,getUniforms(){calls++;}});f.renderer.compileAsync=()=>pending.promise;
 const result=f.pipeline.compileAsync(),rejected=assert.rejects(result,/disposed during shader warmup/);f.pipeline.dispose();pending.resolve(f.scene);await rejected;
 assert.equal(calls,0);assert.deepEqual(f.context(),[f.saved,3,2]);
 f.renderer.compileAsync=()=>assert.fail('A disposed pipeline must not start another compile');
 assert.throws(()=>f.pipeline.compileAsync(),/disposed during shader warmup/);
});

test('replacing the renderer program registry rejects rather than using a stale context',async t=>{
 const f=fixture(t),pending=deferred();f.renderer.info.programs.push({program:{},isReady:()=>assert.fail('Old-context program queried')});
 f.renderer.compileAsync=()=>pending.promise;const result=f.pipeline.compileAsync(),rejected=assert.rejects(result,/WebGL context changed/);
 f.renderer.info.programs=[];pending.resolve(f.scene);await rejected;assert.deepEqual(f.context(),[f.saved,3,2]);
});

test('first-use shader diagnostics prevent success and preserve the original diagnostic object',async t=>{
 const f=fixture(t),diagnostics={runnable:false,programLog:'controlled bad link'};
 const program={name:'controlled-shader',program:{},isReady:()=>true,getUniforms(){this.diagnostics=diagnostics;}};f.renderer.info.programs.push(program);
 await assert.rejects(f.pipeline.compileAsync(),/Shader warmup failed: controlled-shader/);assert.equal(program.diagnostics,diagnostics);assert.equal(f.renderCalls(),0);
});

test('exceptions from first-use shader error callbacks propagate unchanged',async t=>{
 const f=fixture(t),error=Error('controlled onShaderError exception');
 f.renderer.info.programs.push({program:{},isReady:()=>true,getUniforms(){throw error;}});
 await assert.rejects(f.pipeline.compileAsync(),e=>e===error);assert.deepEqual(f.context(),[f.saved,3,2]);
});

test('low-quality direct rendering compiles the default framebuffer, and medium reuses the actual composer buffer',async t=>{
 const f=fixture(t),targets=[];f.renderer.compileAsync=()=>{targets.push(f.renderer.getRenderTarget());return Promise.resolve();};
 f.pipeline.setQuality(true);await f.pipeline.compileAsync();assert.equal(targets[0],null);assert.deepEqual(f.context(),[f.saved,3,2]);
 f.pipeline.setQuality(false);await f.pipeline.compileAsync();const hdr=targets[1];assert.ok(hdr.isWebGLRenderTarget);
 f.pipeline.setQuality(true);await f.pipeline.compileAsync();assert.equal(targets[2],null);
 f.pipeline.setQuality(false);await f.pipeline.compileAsync();assert.equal(targets[3],hdr);assert.equal(f.renderCalls(),0);
});

test('all current world scene, refraction, boot and Quidditch warmups route through the stage target compiler',()=>{
 const read=p=>fs.readFileSync(new URL('../src/'+p,import.meta.url),'utf8'),scene=read('world-v1/scene.js'),client=read('world-v1/client.js'),quidditch=read('world-v1/quidditch-view-f.js');
 assert.doesNotMatch(scene,/await renderer\.compileAsync/);assert.match(scene,/compileAsync:post\.compileAsync/);
 assert.equal((scene.match(/await post\.compileAsync\(gltf\.scene,camera,scene\)/g)??[]).length,3);
 assert.match(client,/lakeView\?\.prewarm\(stage,stage\.camera,stage\.scene\)/);assert.match(client,/effects\.prewarm\(stage,stage\.camera\)/);assert.doesNotMatch(client,/stage\.renderer\.compileAsync/);
 assert.match(quidditch,/if\(disposed\|\|!stage\.compileAsync\)return false/);assert.match(quidditch,/const compiling=stage\.compileAsync\(group,stage\.camera,stage\.scene\)/);assert.doesNotMatch(quidditch,/stage\.renderer\??\.compileAsync/);
});
