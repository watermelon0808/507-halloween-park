import test from 'node:test';
import assert from 'node:assert/strict';
import {Group, PerspectiveCamera} from 'three';
import {paradeFocusDistance, renderParadePhoto} from '../src/world-v1/parade-photo-focus.js';

test('the entire visible group is inside the focus band when the camera turns', () => {
  const camera = new PerspectiveCamera(40, 1, .06, 2400);
  camera.position.set(7, 2, 3);
  camera.lookAt(-30, 2, 3);
  camera.updateWorldMatrix(true, false);
  const subjects = [1, -3, -100, 10].map(x => {
    const visitor = new Group();
    visitor.position.set(x, 1, 3);
    return visitor;
  });
  subjects[2].visible = false;
  assert.ok(Math.abs(paradeFocusDistance(camera, subjects) - 11.25) < 1e-8);
  assert.equal(paradeFocusDistance(camera, [subjects[3]]), null);
});

test('a high-resolution shutter beyond its transient budget renders the normal photo once', () => {
  let frames = 0;
  const renderer = {getContext: () => ({isContextLost: () => false})};
  const composer = {readBuffer: {width: 3840, height: 2160, samples: 4}};
  const result = renderParadePhoto(renderer, composer, null, 12, () => frames++);
  assert.equal(result, null);
  assert.equal(frames, 1);
});
