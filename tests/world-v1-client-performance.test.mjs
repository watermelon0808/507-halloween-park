import test from 'node:test';
import assert from 'node:assert/strict';
import {createClientProfiler} from '../src/world-v1/client-performance.js';

test('CPU diagnostics are opt-in, bounded, resettable and keep network replay separate from frames',()=>{
 let time=10;const off=createClientProfiler({clock:()=>{throw new Error('disabled profiler read clock');}});off.end('frame',off.start());assert.deepEqual(off.stats().timing,{});
 const cpu=createClientProfiler({enabled:true,clock:()=>time,capacity:3});for(const dt of [1,2,3,4]){const start=cpu.start();time+=dt;cpu.end('frame',start);}cpu.record('replay',.5);cpu.setCounts({npcPosed:2});const s=cpu.stats();assert.equal(s.timing.frame.samples,3);assert.equal(s.timing.frame.meanMs,3);assert.equal(s.timing.frame.maxMs,4);assert.equal(s.timing.replay.meanMs,.5);assert.equal(s.counts.npcPosed,2);cpu.reset();assert.deepEqual(cpu.stats().timing,{});
});
