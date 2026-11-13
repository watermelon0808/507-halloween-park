import test from 'node:test';
import assert from 'node:assert/strict';
import {getVisibleWorldZone} from '../src/world-zone-visibility.js';
import {getWorldZone,getWorldZoneFloor} from '../src/world-zone-rules.js';

test('a town remains visible when walking past its boundary and only leaves the view outside fog distance',()=>{
  const outside={x:-389.9,y:0,z:-440};
  assert.equal(getWorldZone(outside),null);assert.equal(getVisibleWorldZone(outside,'forest')?.id,'forest');
  assert.equal(getWorldZoneFloor(outside),null);
  assert.equal(getVisibleWorldZone({x:-100,y:0,z:-440},'forest')?.id,'sky');
});
test('an elevated island can be seen from below without teleporting the walker or exposing a buried town',()=>{
  const below={x:0,y:0,z:-410};assert.equal(getVisibleWorldZone(below)?.id,'sky');assert.equal(getWorldZone(below),null);assert.equal(getWorldZoneFloor(below),null);
  assert.equal(getVisibleWorldZone({x:-520,y:0,z:-30},'underground'),null);
  assert.equal(getVisibleWorldZone({x:-2.4,y:0,z:78},'sky'),null);
  assert.equal(getVisibleWorldZone({x:0,y:72,z:-410})?.id,'sky');
});
