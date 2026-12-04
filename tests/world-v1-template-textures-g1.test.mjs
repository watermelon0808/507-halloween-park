import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createTemplateTextureCache,templatePayloadSha256,templatePayloadSha256Fallback} from '../src/world-v1/template-textures-g1.js';
import {RIDE_LIGHT_FIXTURE_ASSET} from '../src/world-v1/main-park-ride-lights.js';
import {removeLegacySkyVisualsH} from '../src/world-v1/sky-world-view-h.js';

const layout=JSON.parse(fs.readFileSync('assets/production/world-v1/interiors-g/layout.json'));
globalThis.self=globalThis;const bitmaps=[];
function dimensions(bytes){
 if(bytes[0]===137&&bytes.toString('ascii',1,4)==='PNG')return{width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)};
 if(bytes.readUInt16BE(0)===0xffd8)for(let at=2;at<bytes.length;){if(bytes[at++]!==255)continue;const marker=bytes[at++];if(marker===0xd8||marker===0xd9)continue;const n=bytes.readUInt16BE(at);if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker))return{height:bytes.readUInt16BE(at+3),width:bytes.readUInt16BE(at+5)};at+=n;}
 throw Error('CPU fixture only decodes dimensions of real PNG/JPEG headers');
}
// No GPU/pixel decoder is used. Real encoded bytes determine dimensions, while
// actual GLTFLoader textures/materials/associations and geometry are retained.
globalThis.createImageBitmap=async blob=>{const image={...dimensions(Buffer.from(await blob.arrayBuffer())),closeCalls:0,close(){this.closeCalls++;}};bitmaps.push(image);return image;};
async function load(file){const b=fs.readFileSync(file);return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');}
function materials(gltf){const set=new Set();gltf.scene.traverse(n=>{for(const m of[n.material].flat())if(m)set.add(m);});return[...set];}
function textureSet(gltf){return new Set(materials(gltf).flatMap(m=>Object.values(m).filter(v=>v?.isTexture)));}
function materialState(m){return{color:m.color?.toArray(),emissive:m.emissive?.toArray(),normalScale:m.normalScale?.toArray(),roughness:m.roughness,metalness:m.metalness,opacity:m.opacity,transparent:m.transparent,depthWrite:m.depthWrite,side:m.side,emissiveIntensity:m.emissiveIntensity};}
const textureState=t=>JSON.stringify([t.colorSpace,t.channel,t.wrapS,t.wrapT,t.magFilter,t.minFilter,t.anisotropy,t.flipY,t.generateMipmaps,t.premultiplyAlpha,t.format,t.type,t.offset.toArray(),t.repeat.toArray(),t.center.toArray(),t.rotation,t.matrixAutoUpdate,t.matrixAutoUpdate?null:t.matrix.toArray()]);
async function originalBinding(gltf,m,channel){
 const t=m[channel],index=gltf.parser.associations.get(t)?.textures,image=gltf.parser.json.images[gltf.parser.json.textures[index].source],bytes=await gltf.parser.getDependency('bufferView',image.bufferView);
 return{m,channel,texture:t,key:createHash('sha256').update(new Uint8Array(bytes)).digest('hex')+'|'+textureState(t)};
}
test('SHA-256 secure-context and LAN fallback match node crypto for real image payloads and block boundaries',async()=>{
 const vectors=[Buffer.alloc(0),Buffer.from('abc'),Buffer.alloc(55,0x42),Buffer.alloc(56,0x42),Buffer.alloc(64,0x42),Buffer.alloc(129,0x42)];
 const gltf=await load(layout.packs[0].runtime),json=gltf.parser.json;for(const image of json.images.slice(0,3))vectors.push(new Uint8Array(await gltf.parser.getDependency('bufferView',image.bufferView)));
 for(const bytes of vectors){const expected=createHash('sha256').update(bytes).digest('hex');assert.equal(templatePayloadSha256Fallback(bytes),expected);assert.equal(await templatePayloadSha256(bytes),expected);}
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'crypto');try{Object.defineProperty(globalThis,'crypto',{value:{},configurable:true});assert.equal(await templatePayloadSha256(vectors.at(-1)),createHash('sha256').update(vectors.at(-1)).digest('hex'));}finally{Object.defineProperty(globalThis,'crypto',descriptor);}
});
test('all eight real interior GLBs share exact embedded payload/sampler textures without changing materials, native nodes or bitmap ownership',async t=>{
 const cache=createTemplateTextureCache(),packs=[],bindings=[],states=new Map(),nodes=[];let images=0;
 for(const pack of layout.packs){
  const gltf=await load(pack.runtime);packs.push(gltf);images+=gltf.parser.json.images.length;
  gltf.scene.traverse(n=>nodes.push({node:n,parent:n.parent,geometry:n.geometry,name:n.name}));
  for(const m of materials(gltf)){states.set(m,materialState(m));for(const [channel,v]of Object.entries(m))if(v?.isTexture)bindings.push(await originalBinding(gltf,m,channel));}
  await cache.share(gltf);
 }
 const byKey=new Map();for(const b of bindings){const texture=b.m[b.channel],known=byKey.get(b.key);if(known)assert.equal(texture,known,'Identical encoded payload + sampler/transform must be the same Texture');else byKey.set(b.key,texture);}
 for(const[m,state]of states)assert.deepEqual(materialState(m),state,'Tint, normal scale, opacity and all sampled material controls remain independent');
 for(const n of nodes){assert.equal(n.node.parent,n.parent);assert.equal(n.node.geometry,n.geometry);assert.equal(n.node.name,n.name);}
 const after=new Set(packs.flatMap(p=>[...textureSet(p)])),stats=cache.stats();assert.equal(images,154);assert.equal(stats.inputImages,154);assert.equal(stats.inputTextures,159);assert.equal(stats.uniquePayloads,33);assert.equal(stats.uniqueTextures,33);assert.equal(after.size,33);assert.equal(stats.skippedTextures,0);assert.ok(stats.rgba8BytesAfter<stats.rgba8ImageBytesBefore*.26);
 const dynamic=materials(packs[0]).find(m=>m.map&&m.normalMap),clone=dynamic.clone(),original=materialState(dynamic);clone.color.set('#8f3bc6');clone.normalScale.set(2.3,.4);clone.emissiveIntensity=2.5;assert.notEqual(clone,dynamic);assert.equal(clone.map,dynamic.map);assert.deepEqual(materialState(dynamic),original,'A runtime material clone can change tint/normal strength without changing its shared texture owner');
 assert.ok(bitmaps.every(b=>b.closeCalls===0),'No decoded bitmap is prematurely closed');
 const report={checkedAt:new Date().toISOString(),sourceScope:'Actual eight GLBs and GLTFParser associations/bufferView bytes. CPU-only dimensions from encoded image headers; no GPU/VRAM/FPS or visual-quality measurement.',embeddedImages:images,referencedTexturesBefore:159,referencedTexturesAfter:after.size,...stats,rgba8ImageMiBBefore:stats.rgba8ImageBytesBefore/1048576,rgba8MiBAfter:stats.rgba8BytesAfter/1048576,independentMaterialCount:states.size,materialStateAndNativeNodesPreserved:true,imageBitmapCloseCalls:bitmaps.reduce((n,b)=>n+b.closeCalls,0)};
 fs.mkdirSync('output',{recursive:true});fs.writeFileSync('output/template-texture-sharing-verification.json',JSON.stringify(report,null,2)+'\n');t.diagnostic(JSON.stringify(report));
});
test('real payload identity never merges color-space/sampler/UV variants or different named pixels; tints stay independent material values',async()=>{
 const gltf=await load(layout.packs[0].runtime),cache=createTemplateTextureCache(),mesh=(()=>{let found;gltf.scene.traverse(n=>{if(!found&&n.isMesh&&n.material?.map&&n.material.normalMap)found=n;});return found;})();assert.ok(mesh);
 const source=mesh.material.map,association=gltf.parser.associations.get(source),variants=[];
 function add(change,tint){const m=mesh.material.clone(),tex=source.clone();gltf.parser.associations.set(tex,association);change?.(tex);m.map=tex;if(tint)m.color.set(tint);const node=mesh.clone();node.material=m;gltf.scene.add(node);variants.push({m,tex});return m;}
 const same=add(),tint=add(null,'#ae3584'),linear=add(t=>t.colorSpace=THREE.NoColorSpace),wrap=add(t=>t.wrapS=THREE.ClampToEdgeWrapping),filter=add(t=>t.magFilter=THREE.NearestFilter),channel=add(t=>t.channel=1),transform=add(t=>{t.offset.x=.25;t.repeat.y=2;t.rotation=.3;}),manual=add(t=>{t.matrixAutoUpdate=false;t.matrix.elements[6]=.125;});
 const different=mesh.material.normalMap.clone();different.colorSpace=source.colorSpace;different.name=source.name;gltf.parser.associations.set(different,gltf.parser.associations.get(mesh.material.normalMap));const differentMaterial=mesh.material.clone();differentMaterial.map=different;const node=mesh.clone();node.material=differentMaterial;gltf.scene.add(node);
 await cache.share(gltf);assert.equal(same.map,mesh.material.map);assert.equal(tint.map,mesh.material.map);assert.notEqual(tint,mesh.material);assert.notDeepEqual(tint.color.toArray(),mesh.material.color.toArray());
 for(const m of[linear,wrap,filter,channel,transform,manual,differentMaterial])assert.notEqual(m.map,mesh.material.map,'Distinct texture interpretation must not alias');
 assert.equal(linear.map.colorSpace,THREE.NoColorSpace);assert.equal(transform.map.offset.x,.25);assert.equal(transform.map.repeat.y,2);assert.equal(manual.map.matrix.elements[6],.125);assert.ok(bitmaps.every(b=>b.closeCalls===0));
});
test('actual scene template branch keeps nodes/material clones and prewarms shared textures before native compile',async()=>{
 const source=fs.readFileSync('src/world-v1/scene.js','utf8'),begin=source.indexOf(' async function prewarmTextures('),end=source.indexOf(' async function load(',begin),calls=[],initialized=[],packs=new Map(),cache=createTemplateTextureCache();assert.ok(begin>0&&end>begin);
 const context={world:{templateAssetIds:layout.packs.map(p=>p.id)},THREE,removeLegacySkyVisualsH,RIDE_LIGHT_FIXTURE_ASSET,templateTextures:cache,warmedTextures:new WeakSet(),performance,setTimeout,packs,scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),post:{async compileAsync(node){assert.equal(node.visible,false);calls.push('compile');}},renderer:{capabilities:{getMaxAnisotropy:()=>16},initTexture(t){calls.push('init');initialized.push(t);},compileAsync(){assert.fail('Asset warmup must use the actual render-target compiler');}}};vm.createContext(context);vm.runInContext(source.slice(begin,end),context);
 for(const asset of layout.packs.slice(0,2)){const gltf=await load(asset.runtime),parents=[];gltf.scene.traverse(n=>parents.push([n,n.parent,n.material]));const originalAnimations=gltf.animations;await context.prepare(gltf,asset.id);assert.equal(packs.get(asset.id),gltf);assert.equal(gltf.animations,originalAnimations);for(const[n,p,m]of parents){assert.equal(n.parent,p);assert.equal(n.material,m);}assert.equal(calls.at(-1),'compile');}
 assert.equal(calls.filter(c=>c==='compile').length,2);assert.equal(initialized.length,new Set(initialized).size,'Prewarm must not upload an already shared Texture twice');assert.equal(initialized.length,cache.stats().uniqueTextures);assert.ok(cache.stats().replacedTextures>0);
 const before=cache.stats(),legacy=await load(layout.packs[0].runtime),uploads=initialized.length;await context.prepare(legacy,'npc-legacy-fixture');assert.ok(cache.stats().replacedTextures>before.replacedTextures,'Actor templates now share only verified exact payload and UV/sampler interpretations too');assert.equal(initialized.length,uploads,'A second copy of the actual identical template reuses uploaded textures');assert.equal(calls.at(-1),'compile');assert.ok(bitmaps.every(b=>b.closeCalls===0));
});
