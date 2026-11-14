import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {loadIndoorGamesGView} from '../src/world-v1/indoor-games-g-view.js';

globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:512,height:512,close(){}});
const layout=JSON.parse(fs.readFileSync('assets/production/world-v1/interiors-g/layout.json'));
const room=layout.rooms.find(r=>r.id==='main-street-books');
function setup(){
 const scene=new THREE.Scene(),packs=new Map(),requested=[];let release;
 const gate=new Promise(resolve=>{release=resolve;});
 const stage={scene,packs,async load(id){requested.push(id);await gate;const file=layout.packs.find(p=>p.id===id).runtime,b=fs.readFileSync(file),pack=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');packs.set(id,pack);return pack;}};
 return{stage,requested,release};
}
const context={player:{id:'approaching',position:{...room.room},yaw:0},indoorGamesG:{games:[]}};

test('deferred G controller and ready resolve without requesting a resource, including distant updates',async()=>{
 const fixture=setup(),view=await loadIndoorGamesGView({stage:fixture.stage,world:{indoorGamesG:layout},deferInitial:true});
 try{
  assert.equal(await view.ready,true);assert.deepEqual(fixture.requested,[]);assert.equal(view.root.children.length,0);
  for(let i=0;i<20;i++)view.update(.016,1+i*.016,{player:{id:'outside',position:{x:5000,y:5000,z:5000}},indoorGamesG:{games:[]}});
  assert.deepEqual(fixture.requested,[]);assert.equal(view.root.children.length,0);
 }finally{view.dispose();}
});

test('approaching an authored room starts exactly one regional load despite repeated updates and ensures; real GLB nodes attach on completion',async()=>{
 const fixture=setup(),view=await loadIndoorGamesGView({stage:fixture.stage,world:{indoorGamesG:layout},deferInitial:true});
 try{
  for(let i=0;i<30;i++)view.update(.016,1+i*.016,context);
  const first=view.ensureRegion('common'),second=view.ensureRegion('common');
  assert.deepEqual(fixture.requested,[layout.assetIds.common]);assert.equal(view.root.children.length,0,'pending common pack must not be presented as loaded');
  fixture.release();assert.deepEqual(await Promise.all([first,second]),[true,true]);
  const authored=view.root.getObjectByName('G_ROOM_'+room.id+'_STATIC');assert.ok(authored?.children.length,'actual Blender room nodes registered after load');
  for(let i=0;i<30;i++)view.update(.016,2+i*.016,context);
  assert.equal(await view.ensureRegion('common'),true);assert.deepEqual(fixture.requested,[layout.assetIds.common]);
  assert.equal(authored.visible,true);
 }finally{view.dispose();}
});

test('omitting deferInitial preserves eager common loading and waits for its actual GLB before returning a controller',async()=>{
 const fixture=setup();let settled=false,view;
 const pending=loadIndoorGamesGView({stage:fixture.stage,world:{indoorGamesG:layout}}).then(v=>{settled=true;return v;});
 assert.deepEqual(fixture.requested,[layout.assetIds.common]);await new Promise(resolve=>setImmediate(resolve));assert.equal(settled,false);
 fixture.release();view=await pending;
 try{assert.equal(await view.ready,true);assert.equal(settled,true);assert.deepEqual(fixture.requested,[layout.assetIds.common]);assert.ok(view.root.getObjectByName('G_ROOM_'+room.id+'_STATIC')?.children.length);}
 finally{view.dispose();}
});
