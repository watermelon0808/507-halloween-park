import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone as cloneSkeleton} from 'three/addons/utils/SkeletonUtils.js';
import {releasePreparedModelParser} from '../src/world-v1/model-lifetime.js';
import {loadModelWithRetry} from '../src/world-v1/asset-retry.js';

globalThis.self=globalThis;
const bitmaps=[];
// CPU test keeps real image/texture identities and samplers. Only decoded
// dimensions are stubbed; this makes no pixel, GPU or measured-RSS claim.
globalThis.createImageBitmap=async blob=>{
 const bytes=Buffer.from(await blob.arrayBuffer());let width,height;
 if(bytes[0]===137){width=bytes.readUInt32BE(16);height=bytes.readUInt32BE(20);}
 else if(bytes.readUInt16BE(0)===0xffd8){for(let at=2;at<bytes.length;){if(bytes[at++]!==255)continue;const marker=bytes[at++];if(marker===0xd8||marker===0xd9)continue;const size=bytes.readUInt16BE(at);if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){height=bytes.readUInt16BE(at+3);width=bytes.readUInt16BE(at+5);break;}at+=size;}}
 assert.ok(width>0&&height>0);const bitmap={width,height,closeCalls:0,close(){this.closeCalls++;}};bitmaps.push(bitmap);return bitmap;
};
const hash=b=>createHash('sha256').update(b).digest('hex');
async function load(file){const bytes=fs.readFileSync(file);return new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');}
function buffers(gltf){const set=new Set();gltf.scene.traverse(n=>{if(n.geometry){for(const a of[n.geometry.index,...Object.values(n.geometry.attributes)].filter(Boolean))set.add((a.isInterleavedBufferAttribute?a.data.array:a.array).buffer);}});return set;}
function state(gltf){
 const entries=[];gltf.scene.traverse(n=>{if(!n.isMesh)return;entries.push({node:n,geometry:n.geometry,material:n.material,parent:n.parent,attributes:JSON.stringify(Object.entries(n.geometry.attributes).map(([key,a])=>[key,hash(new Uint8Array((a.isInterleavedBufferAttribute?a.data.array:a.array).buffer))])),textures:[n.material].flat().flatMap(m=>Object.values(m).filter(t=>t?.isTexture).map(t=>({texture:t,source:t.source,image:t.image,state:[t.colorSpace,t.wrapS,t.wrapT,t.magFilter,t.minFilter,t.anisotropy,t.flipY,t.generateMipmaps,t.offset.toArray(),t.repeat.toArray()]})))});});return entries;
}
function transforms(root){root.updateMatrixWorld(true);const rows=[];root.traverse(n=>rows.push(n.matrixWorld.toArray()));return rows;}

test('real animated ride releases its parser BIN reference while geometry, materials, textures and animation remain identical',async()=>{
 const gltf=await load('assets/world-v1/rides/ferris.glb'),body=gltf.parser.extensions.KHR_binary_glTF.body,expectedBytes=body.byteLength,before=state(gltf),animations=gltf.animations,scenes=gltf.scenes;assert.ok(expectedBytes>1_000_000);assert.ok(animations.length>0);assert.ok(!buffers(gltf).has(body),'GLTFLoader bufferViews already own their slices');
 let disposals=0;for(const e of before){e.geometry.addEventListener('dispose',()=>disposals++);for(const m of[e.material].flat())m.addEventListener('dispose',()=>disposals++);for(const t of e.textures)t.texture.addEventListener('dispose',()=>disposals++);}
 const mixer=new THREE.AnimationMixer(gltf.scene);for(const clip of animations)mixer.clipAction(clip).play();mixer.setTime(1.27);const posed=transforms(gltf.scene);
 assert.deepEqual(releasePreparedModelParser(gltf),{detachedParsers:1,sourceBytesReleased:expectedBytes});assert.equal(Object.hasOwn(gltf,'parser'),false);assert.equal(gltf.animations,animations);assert.equal(gltf.scenes,scenes);assert.deepEqual(state(gltf),before);
 mixer.setTime(1.27);assert.deepEqual(transforms(gltf.scene),posed);const copy=gltf.scene.clone(true);assert.equal(copy.children.length,gltf.scene.children.length);assert.deepEqual(releasePreparedModelParser(gltf),{detachedParsers:0,sourceBytesReleased:0});assert.equal(disposals,0);assert.ok(bitmaps.every(b=>b.closeCalls===0));
});

test('real named-character template still skeleton-clones and animates after parser release without closing shared images',async()=>{
 const gltf=await load('assets/world-v1/npc-hagrid.glb'),before=state(gltf),animations=gltf.animations;assert.ok(animations.length>0);const clones=[cloneSkeleton(gltf.scene),cloneSkeleton(gltf.scene)],mixers=clones.map(root=>new THREE.AnimationMixer(root));for(const [i,mixer]of mixers.entries())for(const clip of animations)mixer.clipAction(clip).play();mixers[0].setTime(.42);mixers[1].setTime(.9);const posed=clones.map(transforms);
 const result=releasePreparedModelParser(gltf);assert.equal(result.detachedParsers,1);assert.ok(result.sourceBytesReleased>0);assert.deepEqual(state(gltf),before);mixers[0].setTime(.42);mixers[1].setTime(.9);assert.deepEqual(clones.map(transforms),posed);assert.ok(bitmaps.every(b=>b.closeCalls===0));
});

test('actual scene load releases only after all parser-backed preparation and coalesces concurrent/repeated loads',async()=>{
 const gltf=await load('assets/world-v1/npc-hagrid.glb'),source=fs.readFileSync('src/world-v1/scene.js','utf8'),begin=source.indexOf(' async function load(id)'),end=source.indexOf(' function normalTexture()',begin),expectedBytes=gltf.parser.extensions.KHR_binary_glTF.body.byteLength;assert.ok(begin>0&&end>begin);
 let fetched=0,prepared=0,shared=false;const pending=new Map(),packs=new Map(),modelMemory={preparedModels:0,detachedParsers:0,sourceBytesReleased:0};const context={world:{assets:[{id:'fixture',url:'/test.glb',bytes:expectedBytes}]},loader:{async loadAsync(){fetched++;return gltf;}},loadModelWithRetry,pending,packs,modelMemory,releasePreparedModelParser,onProgress(id,loaded,total,phase){if(phase==='ready'){assert.equal(shared,true);assert.equal(gltf.parser,undefined);}},onError(){assert.fail('Unexpected loader error');},async prepare(g,id){prepared++;assert.ok(g.parser);await new Promise(resolve=>setTimeout(resolve,0));shared=true;packs.set(id,g);return g;}};vm.createContext(context);vm.runInContext(source.slice(begin,end),context);
 const [a,b]=await Promise.all([context.load('fixture'),context.load('fixture')]);assert.equal(a,gltf);assert.equal(b,gltf);assert.equal(await context.load('fixture'),gltf);assert.equal(fetched,1);assert.equal(prepared,1);assert.equal(pending.size,0);assert.deepEqual(modelMemory,{preparedModels:1,detachedParsers:1,sourceBytesReleased:expectedBytes});
});
