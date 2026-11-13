import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createWorldEffects,buildFireworkScore,sampleFireworkParticle,VFX_QUALITY,ELEMENT_TIMINGS} from '../src/world-v1/effects.js';

test('firework score is deterministic, three-dimensional, bounded and spans a full long show',()=>{
  for(const quality of Object.keys(VFX_QUALITY)){
    const a=buildFireworkScore({seed:42,quality,duration:120,span:300}),b=buildFireworkScore({seed:42,quality,duration:120,span:300});
    assert.deepEqual(a.velocity,b.velocity);assert.deepEqual(a.timing,b.timing);assert.ok(a.count<=VFX_QUALITY[quality].fireworks);
    assert.ok(a.shells.at(-1).burstAt>110);assert.ok(a.shells.some(s=>s.type==='willow'));assert.ok(a.shells.some(s=>s.type==='double-break'));
    const z=new Set(Array.from(a.velocity.subarray(0,a.count*3)).filter((_,i)=>i%3===2).map(n=>n.toFixed(1)));assert.ok(z.size>30);
    let sawFall=false;for(let i=0;i<a.count;i+=17){const birth=a.timing[i*4],p=sampleFireworkParticle(a,i,birth+3),q=sampleFireworkParticle(a,i,birth+3.1);if(q.y<p.y)sawFall=true;assert.ok(Number.isFinite(p.x+p.y+p.z));}assert.ok(sawFall);
  }
});
test('all elements use contract phases, late sampling, steering, moving origins, and no frame allocations of scene objects',()=>{
  const scene=new THREE.Scene(),fx=createWorldEffects(scene,{quality:'medium'}),origin=new THREE.Vector3(1,2,3),direction=new THREE.Vector3(0,0,-1),initial=fx.root.children.length;
  for(const[element,timing]of Object.entries(ELEMENT_TIMINGS)){
    fx.reset();assert.equal(fx.cast({id:element,actorId:1,element,startAt:100,effectAt:100+timing.windup,recoverAt:100+timing.windup+timing.active,endAt:100+timing.windup+timing.active+timing.recovery,position:origin,direction,getOrigin:()=>origin,getDirection:()=>direction}),true);
    for(const [at,phase]of[[100.1,'windup'],[100+timing.windup+.2,'active'],[100+timing.windup+timing.active+.1,'recovery']]){
      origin.x+=1;direction.fromArray({windup:[1,.1,-.2],active:[-1,.3,-.6],recovery:[.4,-.2,-1]}[phase]).normalize();fx.update(at);const g=fx.root.children.find(o=>o.userData.actionId===element);assert.equal(g.userData.phase,phase);assert.equal(g.position.x,origin.x);
      assert.ok(new THREE.Vector3(0,0,1).applyQuaternion(g.quaternion).distanceTo(direction)<1e-6);
    }
    assert.equal(fx.root.children.length,initial);fx.cancelActor(1);assert.equal(fx.getStats().activeCasts,0);
  }
  fx.dispose();assert.equal(scene.children.length,0);
});
test('invalid and duplicate events cannot create instant actions, NaNs or extra pools',()=>{
  const fx=createWorldEffects(new THREE.Scene(),{quality:'low'}),e={id:'a',actorId:1,element:'fire',startAt:0,effectAt:0,recoverAt:1,endAt:2,position:{x:0,y:0,z:0},direction:{x:0,y:0,z:-1}};
  assert.equal(fx.cast(e),false);e.effectAt=.5;assert.equal(fx.cast(e),true);assert.equal(fx.cast(e),false);
  assert.equal(fx.cast({...e,id:'bad',element:'toString'}),false);assert.equal(fx.cast({...e,id:'bad',range:NaN}),false);
  assert.equal(fx.aim({actionId:'a',direction:{x:Infinity,y:0,z:0}}),false);
  assert.equal(fx.aim({actionId:'a',seq:2,direction:{x:1,y:0,z:0}}),true);assert.equal(fx.aim({actionId:'a',seq:1,direction:{x:0,y:0,z:1}}),false);
  assert.equal(fx.fireworks({id:'show',startAt:0,seed:1,position:{x:0,y:0,z:0}}),true);assert.equal(fx.fireworks({id:'show',startAt:0,position:{x:0,y:0,z:0}}),false);
  fx.update(10);assert.equal(fx.getStats().dynamicLights,0);fx.dispose();
});
