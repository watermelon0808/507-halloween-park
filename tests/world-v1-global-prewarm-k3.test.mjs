import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';

// Execute the actual final boot sequence with controlled asynchronous renderer
// boundaries. This tests startup ordering/failure handling, not GPU compilation
// or any FPS claim; the real WebGL check belongs to the native diagnostic.
const source=fs.readFileSync(new URL('../src/world-v1/client.js',import.meta.url),'utf8');
const start=source.indexOf('  lakeView=api.world.lakeLife?'),end=source.indexOf('  buildMap();',start);
assert.ok(start>=0&&end>start,'The final boot sequence changed; review this focused integration harness');
const AsyncFunction=Object.getPrototypeOf(async()=>{}).constructor;
const bootTail=new AsyncFunction('ctx',`const {api,stage,effects,npcActors,firstHands,playerArt,createLakeShowView,loadFishingView,$,self,now,buildMap,mainParkOnly=false}=ctx;let lakeView,fishingView,ready=false;\n${source.slice(start,end)+'  buildMap();'}\nreturn{ready,lakeView,fishingView};`);
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
function fixture(t,{character=true,lake=true,rejectPlayer=false}={}){
 const fish=deferred(),globalCompile=deferred(),enteredGlobal=deferred(),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),hidden=new THREE.Group();hidden.visible=false;
 const material=new THREE.MeshBasicMaterial(),geometry=new THREE.BoxGeometry(),ghost=new THREE.InstancedMesh(geometry,material,1);ghost.count=0;hidden.add(ghost);scene.add(hidden);
 t.after(()=>{geometry.dispose();material.dispose();});
 const fishingRoot=new THREE.Group(),actor=new THREE.Group(),player=new THREE.Group(),hands=new THREE.Group(),calls=[],order=[],elements=new Map([['.load-bar i',{style:{width:'92%'}}],['#load-text',{textContent:'Preparing'}],['#enter',{disabled:true,textContent:'Preparing'}],['#entry-customize',{disabled:true}]]);
 const ctx={api:{world:{lakeLife:lake?{}:null}},stage:{scene,camera,renderer:{compileAsync(){assert.fail('Boot must use the actual render-target compiler');}},compileAsync(...args){calls.push(args);order.push(args[0]===scene?'global-compile':args[0]===actor?'actor-compile':args[0]===player?'player-compile':'hands-compile');if(args[0]===player&&rejectPlayer)return Promise.reject(new Error('controlled player compile rejection'));if(args[0]===scene){enteredGlobal.resolve();return globalCompile.promise;}return Promise.resolve();},update(){throw Error('Warmup must not change world time or mode');},render(){throw Error('This gate must not introduce a render pass');}},effects:{async prewarm(compiler){assert.equal(compiler,ctx.stage);order.push('effects-prewarm');}},npcActors:new Map(character?[['actor',{avatar:{group:actor}}]]:[]),playerArt:{prototype:player},firstHands:{group:hands},createLakeShowView(){return{async prewarm(compiler){assert.equal(compiler,ctx.stage);order.push('lake-prewarm');}};},async loadFishingView({scene:target}){assert.equal(target,scene);await fish.promise;scene.add(fishingRoot);order.push('fishing-attached');return{root:fishingRoot};},$:key=>elements.get(key),self:{id:'qa'},now:()=>1234,buildMap(){order.push('map');}};
 return{ctx,fish,globalCompile,enteredGlobal,calls,order,elements,scene,camera,hidden,ghost,fishingRoot,actor,player,hands};
}

test('actual boot waits for fishing attachment and global shader preparation before opening entry',async t=>{
 const f=fixture(t),pending=bootTail(f.ctx);await Promise.resolve();await Promise.resolve();
 assert.ok(!f.calls.some(args=>args[0]===f.scene));assert.equal(f.elements.get('#enter').disabled,true);
 f.fish.resolve();await f.enteredGlobal.promise;
 assert.equal(f.scene.children.includes(f.fishingRoot),true);assert.equal(f.calls.at(-1)[0],f.scene);assert.equal(f.calls.at(-1)[1],f.camera);
 assert.equal(f.elements.get('#enter').disabled,true);assert.equal(f.elements.get('#entry-customize').disabled,true);assert.equal(f.order.includes('map'),false);
 assert.deepEqual(f.order,['lake-prewarm','effects-prewarm','actor-compile','player-compile','hands-compile','fishing-attached','global-compile']);
 f.globalCompile.resolve();const state=await pending;assert.equal(state.ready,true);assert.equal(f.elements.get('#enter').disabled,false);assert.equal(f.elements.get('#entry-customize').disabled,false);assert.equal(f.order.at(-1),'map');
 assert.equal(f.hidden.visible,false);assert.equal(f.ghost.count,0,'Prewarming must use the real hidden objects without exposing pooled instances');
});

test('a rejected global compile keeps entry closed and does not proceed to the map',async t=>{
 const f=fixture(t),pending=bootTail(f.ctx);f.fish.resolve();await f.enteredGlobal.promise;
 const rejected=assert.rejects(pending,/controlled compile rejection/);f.globalCompile.reject(new Error('controlled compile rejection'));await rejected;
 assert.equal(f.elements.get('#enter').disabled,true);assert.equal(f.elements.get('#entry-customize').disabled,true);assert.equal(f.order.includes('map'),false);assert.equal(f.hidden.visible,false);
});

test('the player and final scene compile still run when optional lake/NPC systems are absent',async t=>{
 const f=fixture(t,{character:false,lake:false});f.fish.resolve();f.globalCompile.resolve();const state=await bootTail(f.ctx);
 assert.deepEqual(f.calls.map(args=>args[0]),[f.player,f.hands,f.scene]);assert.equal(f.calls.filter(args=>args[0]===f.scene).length,1);assert.equal(state.ready,true);assert.equal(f.hidden.visible,false);assert.equal(f.ghost.count,0);
});

test('a failed required player compile keeps entry closed before hands and fishing are prepared',async t=>{
 const f=fixture(t,{rejectPlayer:true});await assert.rejects(bootTail(f.ctx),/controlled player compile rejection/);
 assert.equal(f.elements.get('#enter').disabled,true);assert.equal(f.order.includes('hands-compile'),false);assert.equal(f.order.includes('fishing-attached'),false);assert.equal(f.order.includes('map'),false);
});

test('main park entry opens after the player and greeter compile while distant activities are pending',async t=>{
 const f=fixture(t);f.ctx.mainParkOnly=true;
 const state=await bootTail(f.ctx);
 assert.equal(state.ready,true);assert.equal(f.elements.get('#enter').disabled,false);assert.equal(f.elements.get('#entry-customize').disabled,false);
 assert.deepEqual(f.order,['actor-compile','player-compile','hands-compile','map']);
});
