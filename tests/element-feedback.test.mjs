import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createAction} from '../src/action-rules.js';
import {createAdventureEffects} from '../src/adventure-effects.js';

test('charge follows the actual palm, stops at release, and impacts expire independently',()=>{
  const scene=new THREE.Scene(),fx=createAdventureEffects(scene),action=createAction('element-water',10,{id:'charge',element:'water'});
  fx.charge([{id:'p',action,position:new THREE.Vector3(1,2,3)}],10.4);
  const charge=scene.getObjectByName('element-charge');assert.equal(charge.visible,true);assert.deepEqual(charge.position.toArray(),[1,2,3]);
  fx.charge([{id:'p',action,position:new THREE.Vector3(2,4,6)}],10.5);assert.deepEqual(charge.position.toArray(),[2,4,6]);
  fx.charge([{id:'p',action,position:new THREE.Vector3(2,4,6)}],action.effectAt);assert.equal(charge.visible,false);
  const event={id:'hit',position:{x:4,y:5,z:6},element:'water',startAt:11};
  assert.equal(fx.impact(event),true);assert.equal(fx.impact(event),false);
  fx.update(1/60,11.2);const burst=scene.getObjectByName('element-impact');assert.equal(burst.visible,true);
  assert.ok([...burst.children[0].geometry.attributes.position.array].every(Number.isFinite));
  fx.update(.8,12);assert.equal(burst.visible,false);fx.dispose();assert.equal(scene.children.length,0);
});

test('a channel stays attached to a moving palm and uses translucent shader volumes',()=>{
  const scene=new THREE.Scene(),fx=createAdventureEffects(scene);let palm={x:1,y:2,z:3};
  fx.cast({id:'stream',element:'fire',position:palm,direction:{x:0,y:0,z:-1},startAt:1,until:3,getOrigin:()=>palm});
  fx.update(.1,1.2);const stream=scene.getObjectByName('element-effect');
  assert.equal(stream.children[0].material.isShaderMaterial,true);assert.equal(stream.children[0].material.depthWrite,false);
  palm={x:4,y:5,z:6};fx.update(.1,1.3);assert.deepEqual(stream.position.toArray(),[4,5,6]);
  fx.dispose();
});

test('forced travel cancels only that actor while disconnect reset also clears frozen charges and fireworks',()=>{
  const scene=new THREE.Scene(),fx=createAdventureEffects(scene);
  for(const actorId of ['a','b'])fx.cast({id:actorId,actorId,element:'fire',position:{x:0,y:1,z:0},direction:{x:0,y:0,z:-1},startAt:10,until:12});
  const charging=createAction('element-water',10,{id:'charging'});
  fx.charge([{id:'a',action:charging,position:{x:0,y:1,z:0}}],10.2);
  fx.update(.1,10.2,{id:'fireworks',startAt:10,duration:18});fx.cancelActor('a');
  const casts=scene.getObjectByName('adventure-effects').children.filter(n=>n.name==='element-effect');
  assert.equal(casts[0].visible,false);assert.equal(casts[1].visible,true);
  fx.update(.1,10.3);assert.equal(casts[0].visible,false,'a canceled channel cannot follow a relocated palm next frame');
  assert.equal(scene.getObjectByName('element-charge').visible,false);
  fx.charge([{id:'a',action:charging,position:{x:530,y:-40,z:-10}}],10.4);
  assert.equal(scene.getObjectByName('element-charge').visible,false,'a delayed old snapshot cannot recreate a canceled charge after travel');
  fx.reset();assert.ok(scene.getObjectByName('adventure-effects').children.every(n=>!n.visible));fx.dispose();
});
