import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {installMainParkShopDressing} from '../src/world-v1/main-park-service.js';

const asset = name => new URL(`../assets/world-v1/main-park-street/${name}`, import.meta.url);
const plan = JSON.parse(readFileSync(asset('shop-dressing.json'), 'utf8'));
const qa = JSON.parse(readFileSync(asset('shop-dressing-qa.json'), 'utf8'));

test('shop dressing is drawn, never collided with', () => {
  const data = {world: {}, environment: {colliders: [], walkSurfaces: []}};
  installMainParkShopDressing(data, plan);
  assert.equal(data.world.mainParkShopDressing.url, '/assets/world-v1/main-park-street/shop-dressing.glb');
  assert.equal(data.world.mainParkShopDressing.shops, 6);
  assert.equal(data.environment.colliders.length, 0, 'the plinth and cornice are wall decoration');
  assert.equal(data.environment.walkSurfaces.length, 0);
});

test('every shop carries a plinth and a shopfront cornice, and nothing across the windows', () => {
  assert.equal(plan.shops.length, 6);
  for (const shop of plan.shops) {
    const kinds = shop.bands.map(b => b.kind).sort();
    assert.deepEqual(kinds, ['plinth', 'shopfront-cornice'], 'no course above the shopfront: the windows are baked into the wall');
    const plinth = shop.bands.find(b => b.kind === 'plinth');
    assert.ok(Math.abs(plinth.y0 - 4.06) < 0.01, 'the plinth starts at the pavement');
    assert.ok(plinth.y1 - plinth.y0 > 0.6 && plinth.y1 - plinth.y0 < 1.2);
    const cornice = shop.bands.find(b => b.kind === 'shopfront-cornice');
    assert.ok(cornice.y0 > 7.5 && cornice.y0 < 8.2, 'the cornice caps the shopfront above the signage');
    assert.ok(cornice.thickness > plinth.thickness, 'the cornice projects further than the plinth');
    assert.ok(shop.pilaster.top > cornice.y1, 'pilasters carry the upper floors');
    assert.ok(shop.pilaster.top <= shop.heightTop, 'and stop below the roof line');
    assert.ok(Math.abs(shop.faceX) >= 5.0 && Math.abs(shop.faceX) <= 5.6, 'sits on the street-facing plane');
    assert.equal(shop.side, shop.faceX > 0 ? -1 : 1, 'side matches which way the shop faces');
  }
  assert.equal(qa.shops, plan.shops.length);
  assert.ok(qa.triangles > 200);
});
