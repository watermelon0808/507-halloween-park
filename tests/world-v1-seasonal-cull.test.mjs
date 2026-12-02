import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldHide, cullSeasonal, SEASONAL_CULL } from '../src/world-v1/seasonal-cull.js';

test('a chunk hides past the far threshold and comes back under the near one', () => {
  assert.equal(shouldHide(200, false), true);
  assert.equal(shouldHide(80, true), false);
  assert.equal(SEASONAL_CULL.hideAt > SEASONAL_CULL.showAt, true, 'hysteresis: a gap between the two');
});

test('between the thresholds a chunk keeps whatever it was', () => {
  const middle = (SEASONAL_CULL.hideAt + SEASONAL_CULL.showAt) / 2;
  assert.equal(shouldHide(middle, true), true, 'stays hidden walking in');
  assert.equal(shouldHide(middle, false), false, 'stays visible walking out');
});

test('culling flips visibility only when the decision changes', () => {
  const far = {object: {visible: true}, center: {x: 500, y: 4, z: 0}};
  const near = {object: {visible: true}, center: {x: 10, y: 4, z: 0}};
  const hidden = new Set();
  const camera = {x: 0, y: 4, z: 0};
  assert.equal(cullSeasonal([far, near], camera, hidden), 1, 'only the far one changes');
  assert.equal(far.object.visible, false);
  assert.equal(near.object.visible, true);
  assert.equal(cullSeasonal([far, near], camera, hidden), 0, 'a second pass changes nothing');
  const close = {x: 495, y: 4, z: 0};
  assert.equal(cullSeasonal([far], close, hidden), 1, 'walking up brings it back');
  assert.equal(far.object.visible, true);
});
