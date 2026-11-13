import test from 'node:test';
import assert from 'node:assert/strict';
import {worldTargetBearing} from '../src/world-zone-client.js';

test('world objectives describe direction relative to the camera and retain three-dimensional distance',()=>{
  const p={x:570,y:10,z:-560};
  assert.equal(worldTargetBearing(p,0,{x:570,y:10,z:-580}),'↑ 前方 · 20米');
  assert.equal(worldTargetBearing(p,0,{x:550,y:10,z:-560}),'← 左侧 · 20米');
  assert.equal(worldTargetBearing(p,Math.PI/2,{x:550,y:10,z:-560}),'↑ 前方 · 20米');
  assert.equal(worldTargetBearing(p,0,{x:580,y:16,z:-560}),'→ 右侧 · 12米 · 上升6米');
  assert.equal(worldTargetBearing(p,0,{x:570,y:4,z:-540}),'↓ 后方 · 21米 · 下降6米');
});
