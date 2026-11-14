import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {loadIndoorGamesGView} from '../src/world-v1/indoor-games-g-view.js';

globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:512,height:512,close(){}});
const layout=JSON.parse(fs.readFileSync('assets/production/world-v1/interiors-g/layout.json'));
const toGame=p=>({x:p[0],y:p[2],z:-p[1]});
async function setup(definition=layout){
 const packs=new Map(),requested=[],scene=new THREE.Scene();
 const stage={scene,packs,async load(id){requested.push(id);const b=fs.readFileSync(layout.packs.find(p=>p.id===id).runtime),pack=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');packs.set(id,pack);return pack;}};
 const view=await loadIndoorGamesGView({stage,world:{indoorGamesG:definition}});
 return{view,scene,packs,requested};
}

test('actual eight G GLBs keep all six high-storey routes visible and preserve the 261 native transforms',async()=>{
 let routeReads=0;
 const rooms=layout.rooms.map(r=>({...r,get stairsRoutes(){routeReads++;return r.stairsRoutes;}}));
 const {view,scene}=await setup({...layout,rooms});
 try{
  await Promise.all(Object.keys(layout.assetIds).map(region=>view.ensureRegion(region)));scene.updateMatrixWorld(true);
  const native=layout.animations.map(({node})=>{const n=scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(node));assert.ok(n,node);return{n,parent:n.parent,position:n.position.clone(),quaternion:n.quaternion.clone(),scale:n.scale.clone(),matrix:n.matrixWorld.clone()};});
  assert.equal(native.length,261);
  const cases=layout.rooms.filter(r=>['anime-street-house-3','anime-street-house-4'].includes(r.id)).flatMap(r=>(r.stairsRoutes??[]).map(route=>({r,position:toGame(route.at(-1))})).filter(({position:p})=>Math.hypot(p.x-r.room.x,p.y-r.room.y,p.z-r.room.z)>Math.max(45,r.width*1.5)));
  assert.equal(cases.length,6,'the frozen source has six real upper landings beyond the old center radius');
  const readsAfterSetup=routeReads;let time=1;
  for(const {r,position}of cases){
   view.update(.016,time++,{player:{id:'upper-floor',position,yaw:0},indoorGamesG:{games:[]}});
   for(const suffix of['STATIC','STAIRS']){
    const node=scene.getObjectByName('G_ROOM_'+r.id+'_'+suffix);assert.ok(node.children.length,'real authored group');assert.equal(node.visible,true,r.id+' '+suffix+' at '+position.y);for(let p=node;p;p=p.parent)assert.equal(p.visible,true,'visible through its actual parent hierarchy');
   }
  }
  view.update(.016,time,{player:{id:'far-away',position:{x:5000,y:5000,z:5000}},indoorGamesG:{games:[]}});
  for(const {r}of cases)for(const suffix of['STATIC','STAIRS'])assert.equal(scene.getObjectByName('G_ROOM_'+r.id+'_'+suffix).visible,false,'genuinely distant buildings still hide');
  assert.equal(routeReads,readsAfterSetup,'frame updates must not rescan stair routes');
  scene.updateMatrixWorld(true);
  for(const old of native){assert.equal(scene.getObjectByName(old.n.name),old.n);assert.equal(old.n.parent,old.parent);assert.ok(old.n.position.equals(old.position));assert.ok(old.n.quaternion.equals(old.quaternion));assert.ok(old.n.scale.equals(old.scale));assert.ok(old.n.matrixWorld.equals(old.matrix));}
 }finally{view.dispose();}
});

test('a high approach loads the regional template using the building volume',async()=>{
 const {view,requested}=await setup();
 try{
  const r=layout.rooms.find(r=>r.id==='anime-street-house-4'),position=toGame(r.stairsRoutes.at(-1).at(-1));position.y+=30;
  assert.ok(Math.hypot(position.x-r.room.x,position.y-r.room.y,position.z-r.room.z)>Math.max(75,r.width*2),'outside the old regional-load center sphere');
  assert.ok(!requested.includes(layout.assetIds.anime));
  view.update(.016,1,{player:{id:'approaching-by-broom',position,yaw:0},indoorGamesG:{games:[]}});
  assert.ok(requested.includes(layout.assetIds.anime),'regional loading starts while approaching the tall building');
  await view.ensureRegion('anime');
 }finally{view.dispose();}
});
