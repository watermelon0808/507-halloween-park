import test from'node:test';import assert from'node:assert/strict';import fs from'node:fs';import{bootstrapAssetIds,mainParkBackgroundAssetIds,arrivalAssetIds,shouldStreamRegion,entranceStaff}from'../src/world-v1/load-plan.js';
const world=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/world.json',import.meta.url)));
test('first-entry plan preserves entrance scenery and complete distant sky but defers near island and named activities',()=>{const ids=bootstrapAssetIds(world);for(const id of['common','terrain-base','terrain-water','arrival-landmarks','sky-district-lod-H-08'])assert.ok(ids.includes(id));for(const id of['sky-island-H-08','npc-noface','npc-nyanko','npc-hagrid','forest-adventure','adventure-academy'])assert.ok(!ids.includes(id));});
test('main park loads usable scenery first and retains all decoration and ride packs in the background queue',()=>{
 const main={...world,parkScope:{id:'main'}};
 const entry=bootstrapAssetIds(main),background=mainParkBackgroundAssetIds(main);
 for(const id of ['common','terrain-base','terrain-structures','terrain-water','arrival-landmarks'])assert.ok(entry.includes(id));
 assert.deepEqual(background,['seasonal','ride-carousel','life-common','spirits','ambient-spirits-f']);
 assert.ok(background.every(id=>!entry.includes(id)));
 assert.deepEqual(new Set([...entry,...background]),new Set(bootstrapAssetIds(world)));
});
test('a sky arrival requests all mutually exclusive near assets before letting the visitor enter',()=>{const ids=arrivalAssetIds(world,'sky');for(const id of['sky','sky-island-H-08','sky-landmark-H-08'])assert.ok(ids.includes(id));});
test('surface streaming defers invisible below-ground districts while entry into them still requests full scenery',()=>{for(const r of['ocean','underground']){assert.equal(shouldStreamRegion(r,150,'common',{y:4}),false);assert.equal(shouldStreamRegion(r,150,r,{y:4}),true);assert.equal(shouldStreamRegion(r,150,'common',{y:-8}),true);}assert.equal(shouldStreamRegion('ancient',300,'common',{y:4}),true);assert.equal(shouldStreamRegion('ancient',500,'common',{y:4}),false);});
test('entrance loads a real nearby greeter without making invisible points, distant staff or named guests gate entry',()=>{const n=(id,z,extra={})=>({id,position:{x:0,y:4,z},regionId:'common',visibleNPC:true,role:'service',...extra}),npcs=[n('distant',-100),n('guest',67,{role:'named-character'}),n('hidden',68,{visibleNPC:false}),n('other',68,{regionId:'academy'}),n('greeter',40)];assert.deepEqual(entranceStaff(npcs).map(n=>n.id),['greeter']);assert.deepEqual(entranceStaff([]),[]);});
