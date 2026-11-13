import test from'node:test';import assert from'node:assert/strict';import*as THREE from'three';
import{buildFireworkScore,fireworkDrawWindow,sampleFireworkParticle,createFireworkTrails,updateFireworkTrailWindow,FIREWORK_BUDGET}from'../src/world-v1/fireworks.js';
import{createWorldEffects}from'../src/world-v1/effects.js';
test('every requested show keeps distinct shape/theme stages and reserves real particles through the complete finale',()=>{
 for(const quality of Object.keys(FIREWORK_BUDGET))for(const duration of[12,38,65,120]){
  const score=buildFireworkScore({quality,duration,seed:'finale-survives',span:270});assert(score.count<=FIREWORK_BUDGET[quality]);assert.equal(score.count,score.shells.reduce((sum,s)=>sum+s.particleCount,0));
  assert.equal(new Set(score.shells.map(s=>s.type)).size,5);const finale=score.shells.filter(s=>s.finale);assert(finale.length>=3);assert(finale.every(s=>s.particleCount>s.budget*.65));assert(score.shells.at(-1).burstAt>duration-2);
  for(let i=1;i<score.shells.length;i++)assert.equal(score.shells[i].firstParticle,score.shells[i-1].firstParticle+score.shells[i-1].particleCount);
 }
});
test('each actual ascending comet reaches its actual shell center at a physical apex rather than an instant unrelated burst',()=>{
 const score=buildFireworkScore({seed:123,span:270,duration:65});
 for(const shell of score.shells){const p=sampleFireworkParticle(score,shell.firstParticle,shell.burstAt),t=shell.firstParticle*4,v=shell.firstParticle*3,vy=score.velocity[v+1]*Math.exp(-score.timing[t+2]*shell.flight)-score.timing[t+3]*shell.flight;assert(Math.abs(vy)<.0001);assert(Math.hypot(p.x-shell.center[0],p.y-shell.center[1],p.z-shell.center[2])<.0002);assert(shell.center[1]>97&&shell.center[1]<141);}
});
test('ring, palm, willow and double breaks have meaningful separate trajectories rather than recolored spheres',()=>{
 const s=buildFireworkScore({seed:77,quality:'high'}),ring=s.shells.find(x=>x.type==='ring'),palm=s.shells.find(x=>x.type==='palm'),double=s.shells.find(x=>x.type==='double-break');
 const stars=shell=>Array.from({length:shell.particleCount},(_,i)=>shell.firstParticle+i).filter(i=>s.shape[i*3+2]!==1&&s.shape[i*3+2]!==2);
 for(const i of stars(ring))assert(Math.abs(s.velocity[i*3+2]-.48/.85*s.velocity[i*3+1])<.00001);
 assert(stars(palm).every(i=>s.velocity[i*3+1]>0));const delayed=stars(double).filter(i=>s.timing[i*4]>double.burstAt+.8);assert(delayed.length>40);assert(new Set(delayed.map(i=>s.color.slice(i*3,i*3+3).join(','))).size>=4);
});
test('reusable instanced ribbon buffers change only when the live shell window changes and survive rewind/short-show replacement',()=>{
 const geometry=createFireworkTrails(36000),score=buildFireworkScore({seed:9,quality:'high'}),window={},buffers=Object.values(geometry.attributes).map(a=>a.array);
 for(const time of[8,17,40,3,0,20]){fireworkDrawWindow(score,time,window);updateFireworkTrailWindow(geometry,score,window);assert.equal(geometry.instanceCount,window.count);for(const[key,name]of Object.entries({position:'aOrigin',velocity:'aVelocity',color:'aColor',timing:'aTiming',shape:'aShape'})){const a=geometry.attributes[name],offset=window.start*a.itemSize;assert.deepEqual(a.array.subarray(0,window.count*a.itemSize),score[key].subarray(offset,offset+window.count*a.itemSize));}assert.equal(updateFireworkTrailWindow(geometry,score,window),false);}
 Object.values(geometry.attributes).forEach((a,i)=>assert.equal(a.array,buffers[i]));geometry.dispose();
});
test('the real effect pool submits cores and silk in two bounded draws and reset hides both without changing elemental pools',()=>{
 const scene=new THREE.Scene(),fx=createWorldEffects(scene,{quality:'medium'}),core=fx.root.getObjectByName('fireworks-3d-ballistics'),trail=fx.root.getObjectByName('fireworks-continuous-silken-trails');assert(core.isPoints&&trail.isMesh&&trail.geometry.isInstancedBufferGeometry);const children=fx.root.children.length;
 fx.fireworks({id:'silken',seed:3,startAt:100,duration:65,position:new THREE.Vector3(0,4,-190)});fx.update(110,{camera:new THREE.PerspectiveCamera(),viewportHeight:900,viewportWidth:1440});assert(core.visible&&trail.visible);assert.equal(trail.geometry.instanceCount,core.geometry.drawRange.count);fx.reset();assert(!core.visible&&!trail.visible);assert.equal(fx.root.children.length,children);assert.equal(fx.getStats().dynamicLights,0);fx.dispose();assert.equal(scene.children.length,0);
});
