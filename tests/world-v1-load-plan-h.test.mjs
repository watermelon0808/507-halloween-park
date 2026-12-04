import test from'node:test';import assert from'node:assert/strict';import fs from'node:fs';import{bootstrapAssetIds,mainParkBackgroundAssetIds,arrivalAssetIds,shouldStreamRegion,entranceStaff}from'../src/world-v1/load-plan.js';
import {applyMainParkScope} from '../src/world-v1/main-park-scope.js';
import {resolveWorldStep} from '../src/world-v1/game-rules.js';
const world=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/world.json',import.meta.url)));
test('first-entry plan preserves entrance scenery and complete distant sky but defers near island and named activities',()=>{const ids=bootstrapAssetIds(world);for(const id of['common','terrain-base','terrain-water','arrival-landmarks','sky-district-lod-H-08'])assert.ok(ids.includes(id));for(const id of['sky-island-H-08','npc-noface','npc-nyanko','npc-hagrid','forest-adventure','adventure-academy'])assert.ok(!ids.includes(id));});
test('main park loads usable scenery first and retains all decoration and ride packs in the background queue',()=>{
 const main={...world,parkScope:{id:'main'}};
 const entry=bootstrapAssetIds(main),background=mainParkBackgroundAssetIds(main);
 for(const id of ['common','terrain-base','terrain-structures','terrain-water','arrival-landmarks'])assert.ok(entry.includes(id));
 assert.deepEqual(background,['ride-ferris','seasonal','ride-carousel','life-common','spirits','ambient-spirits-f']);
 assert.ok(background.every(id=>!entry.includes(id)));
 assert.deepEqual(new Set([...entry,...background]),new Set([...bootstrapAssetIds(world),'ride-ferris']));
});
test('main park loads only the decorative sky skyline after entry and leaves the district closed',()=>{
 const scoped=applyMainParkScope({world,assets:world.assets,rideDefs:{},npcs:[],layouts:{},environment:{}});
 const id=scoped.world.mainParkSkyline.assetId;
 assert.equal(id,'sky-district-lod-H-08');
 assert.ok(!bootstrapAssetIds(scoped.world).includes(id));
 assert.equal(mainParkBackgroundAssetIds(scoped.world)[0],id);
 assert.deepEqual(arrivalAssetIds(scoped.world,'sky'),[]);
 assert.ok(!scoped.world.regions.some(region=>region.id==='sky'));
 assert.ok(!scoped.world.park.destinations.some(place=>place.regionId==='sky'));
 assert.ok(scoped.world.parkScope.closedRegionIds.includes('sky'));
 assert.ok(scoped.assets.some(asset=>asset.id===id));
 for(const name of world.skyWorld.lod.nearAssetIds)assert.ok(!scoped.assets.some(asset=>asset.id===name));
 const border={x:50,y:112,z:-478};
 const step=resolveWorldStep(border,{...border,z:-488},{mode:'fly',colliders:scoped.worldColliders});
 assert.equal(step.blocked,true);
 assert.equal(step.reason,'main-park-boundary:north');
});
test('the long lakeside walks load after the entrance and before map arrivals that need them',()=>{
 const main={...world,parkScope:{id:'main'},assets:[...world.assets,{id:'lake-promenade'}]};
 assert.ok(!bootstrapAssetIds(main).includes('lake-promenade'));
 assert.ok(mainParkBackgroundAssetIds(main).includes('lake-promenade'));
 assert.ok(arrivalAssetIds(main,'common').includes('lake-promenade'));
});
test('a sky arrival requests all near island assets when available and skips excluded assets in a main-only package',()=>{
 const required=['sky','sky-island-H-08','sky-landmark-H-08'];
 const full={...world,assets:required.map(id=>({id})),skyWorld:{nearAssets:required.slice(1)}};
 assert.deepEqual(new Set(arrivalAssetIds(full,'sky')),new Set(required));
 const available=new Set(world.assets.map(asset=>asset.id)),shipped=arrivalAssetIds(world,'sky');
 for(const id of required)assert.equal(shipped.includes(id),available.has(id),id);
});
test('surface streaming defers invisible below-ground districts while entry into them still requests full scenery',()=>{for(const r of['ocean','underground']){assert.equal(shouldStreamRegion(r,150,'common',{y:4}),false);assert.equal(shouldStreamRegion(r,150,r,{y:4}),true);assert.equal(shouldStreamRegion(r,150,'common',{y:-8}),true);}assert.equal(shouldStreamRegion('ancient',300,'common',{y:4}),true);assert.equal(shouldStreamRegion('ancient',500,'common',{y:4}),false);});
test('entrance loads a real nearby greeter without making invisible points, distant staff or named guests gate entry',()=>{const n=(id,z,extra={})=>({id,position:{x:0,y:4,z},regionId:'common',visibleNPC:true,role:'service',...extra}),npcs=[n('distant',-100),n('guest',67,{role:'named-character'}),n('hidden',68,{visibleNPC:false}),n('other',68,{regionId:'academy'}),n('greeter',40)];assert.deepEqual(entranceStaff(npcs).map(n=>n.id),['greeter']);assert.deepEqual(entranceStaff([]),[]);});
