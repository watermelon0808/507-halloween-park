import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {installMainParkRideGlow} from '../src/world-v1/main-park-service.js';

const plan = JSON.parse(readFileSync(new URL('../assets/world-v1/main-park-ride-glow/layout.json', import.meta.url), 'utf8'));

test('ride fill lights join the park pool as night candidates only', () => {
  const data = {world: {parkMarket: {lights: []}}, environment: {colliders: [], walkSurfaces: []}};
  installMainParkRideGlow(data, plan);
  assert.equal(data.world.mainParkRideGlow.lights, plan.lights.length);
  assert.equal(data.world.parkMarket.lights.length, plan.lights.length);
  assert.equal(data.environment.colliders.length, 0, 'lights never touch collision');
  for (const light of data.world.parkMarket.lights) {
    assert.equal(light.mode, 'night', 'no fill during the day');
    assert.ok(light.candela > 0 && light.candela <= 120, 'a fill light, not a searchlight');
    assert.ok(light.range >= 8 && light.range <= 20);
    assert.match(light.id, /^ride-glow:/);
    assert.equal(light.position.length, 3);
  }
});

test('both dark rides get lights and they sit where the ride is', () => {
  const byRide = id => plan.lights.filter(l => l.id.startsWith(`ride-glow:${id}-`));
  assert.equal(byRide('carousel').length, 4);
  assert.equal(byRide('pirate').length, 3);
  // Carousel centre is (-27, -19) and the pirate ship (-84, -58): every fill light
  // has to sit within 12 m of its ride, or it lights the path instead.
  const centres = {carousel: [-27, -19], pirate: [-84, -58]};
  for (const ride of Object.keys(centres)) {
    const [cx, cz] = centres[ride];
    for (const light of byRide(ride)) {
      const [x, y, z] = light.position;
      assert.ok(Math.hypot(x - cx, z - cz) < 12, `${light.id} sits on its ride`);
      assert.ok(y > 5 && y < 12, `${light.id} hangs under the canopy or over the hull`);
    }
  }
});
