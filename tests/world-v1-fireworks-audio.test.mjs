import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createFireworksAudio} from '../src/world-v1/fireworks-audio.js';
import {createWorldEffects} from '../src/world-v1/effects.js';

class Parameter {
 setValueAtTime(){} setTargetAtTime(){} linearRampToValueAtTime(){} exponentialRampToValueAtTime(){}
}
class AudioNode {
 constructor(){this.gain=new Parameter();this.frequency=new Parameter();this.Q=new Parameter();}
 connect(){return this;} disconnect(){} start(){} stop(){} setPosition(){}
}
class AudioDevice {
 constructor(){this.state='running';this.sampleRate=100;this.currentTime=0;this.destination={};this.listener={setPosition(){},setOrientation(){}};}
 createGain(){return new AudioNode();} createPanner(){return new AudioNode();} createBiquadFilter(){return new AudioNode();} createBufferSource(){return new AudioNode();} createOscillator(){return new AudioNode();}
 createBuffer(channels,length){return {getChannelData:()=>new Float32Array(length)};}
 async resume(){} async close(){this.state='closed';}
}

test('firework cues use actual deterministic shell break times and world-space centers',()=>{
 const scene=new THREE.Scene(),fx=createWorldEffects(scene,{quality:'low'});
 assert.deepEqual(fx.getFireworkCues(),[]);
 assert(fx.fireworks({id:'audio-show',seed:8,startAt:100,duration:65,position:{x:20,y:4,z:-190}}));
 const cues=fx.getFireworkCues();
 assert.equal(cues.length,42);assert.equal(new Set(cues.map(c=>c.id)).size,cues.length);
 assert(cues.every(c=>c.at>100&&c.at<165&&c.position.y>100&&c.position.z<-170));
 assert(cues.some(c=>c.finale));assert.equal(new Set(cues.map(c=>c.type)).size,5);
 fx.dispose();
});

test('sound propagation waits for world-space distance, never replays a late join, and muted arrivals stay consumed',async()=>{
 const original=globalThis.AudioContext;globalThis.AudioContext=AudioDevice;
 const audio=createFireworksAudio();
 try{
  assert(await audio.unlock());
  const camera=new THREE.PerspectiveCamera();camera.position.set(0,0,0);camera.matrixWorld.makeTranslation(343,0,0);
  assert(audio.setShow({id:'one'},[{id:'old',at:1,position:{x:0,y:0,z:0}},{id:'future',at:10,position:{x:0,y:0,z:0}},{id:'muted',at:13,position:{x:0,y:0,z:0}}]));
  audio.update(10.5,camera);assert.equal(audio.stats().played,1);assert.equal(audio.stats().active,0);
  audio.update(10.95,camera);assert.equal(audio.stats().played,1);
  audio.update(11.02,camera);assert.equal(audio.stats().played,2);assert.equal(audio.stats().active,1);
  audio.update(11.08,camera);assert.equal(audio.stats().active,1);
  audio.setMuted(true);audio.update(14.02,camera);assert.equal(audio.stats().played,3);assert.equal(audio.stats().active,1);
  audio.setMuted(false);audio.update(14.05,camera);assert.equal(audio.stats().active,1);
  audio.dispose();assert.equal(audio.stats().active,0);
 }finally{audio.dispose();if(original===undefined)delete globalThis.AudioContext;else globalThis.AudioContext=original;}
});

test('unavailable audio and invalid inputs leave the graphics caller operational',async()=>{
 const original=globalThis.AudioContext,webkit=globalThis.webkitAudioContext;delete globalThis.AudioContext;delete globalThis.webkitAudioContext;
 try{const audio=createFireworksAudio();assert.equal(await audio.unlock(),false);assert.equal(audio.setShow(null,[]),false);assert.equal(audio.setShow({id:'silent'},[{at:NaN,position:{x:0,y:0,z:0}}]),true);assert.doesNotThrow(()=>audio.update(5,{x:0,y:0,z:0}));assert.equal(audio.stats().cues,0);audio.dispose();}
 finally{if(original!==undefined)globalThis.AudioContext=original;if(webkit!==undefined)globalThis.webkitAudioContext=webkit;}
});
