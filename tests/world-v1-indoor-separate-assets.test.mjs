import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {loadIndoorGamesGView} from '../src/world-v1/indoor-games-g-view.js';

test('a rebuilt walk-in room can retain its regional neighbours while loading its own complete interior and interaction nodes',async()=>{
 const make=(id,roomId)=>{const scene=new THREE.Group();scene.name=id;for(const key of ['STATIC','STAIRS','ITEM_0','RESULT','CARRY_TEMPLATE']){const n=new THREE.Group();n.name='G_ROOM_'+roomId+'_'+key;scene.add(n);}return {scene};};
 const packs=new Map([['old-common',make('old-common','other-shop')],['new-bookshop',make('new-bookshop','books')],['sky-interior',make('sky-interior','sky-room')]]),requested=[];
 const stage={scene:new THREE.Scene(),packs:new Map(),load:async id=>{requested.push(id);assert.ok(packs.has(id),'must not reparent outdoor common by following assetId');return packs.get(id);}};
 const room=(id,regionId,extra={})=>({id,regionId,room:{x:0,y:4,z:0},width:14,depth:13,height:9,assetId:regionId,...extra});
 const world={indoorGamesG:{assetIds:{common:'old-common',sky:'sky-interior'},rooms:[room('other-shop','common'),room('books','common',{interiorAssetId:'new-bookshop'}),room('sky-room','sky')]}};
 const view=await loadIndoorGamesGView({stage,world,deferInitial:true});assert.deepEqual(requested,[]);
 await Promise.all([view.ensureRegion('common'),view.ensureRegion('common')]);assert.deepEqual(requested.sort(),['new-bookshop','old-common']);
 assert.ok(view.root.getObjectByName('G_ROOM_books_ITEM_0'));assert.equal(view.root.getObjectByName('G_ROOM_books_RESULT').visible,false);assert.ok(view.root.getObjectByName('G_ROOM_other-shop_STATIC'));
 await view.ensureRegion('sky');assert.equal(requested.filter(x=>x==='sky-interior').length,1);await view.ensureRegion('common');assert.equal(requested.length,3);view.dispose();
});
