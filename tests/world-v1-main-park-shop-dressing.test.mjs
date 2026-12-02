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

test('every shop gets the same plinth, cornice and pilaster numbers', () => {
  assert.equal(plan.shops.length, 6);
  const {plinth, cornice, pilaster} = plan.design;
  assert.ok(plinth.height > 0.6 && plinth.height < 1.2, 'a plinth you can see, not a wall');
  assert.ok(cornice.bottom > 7.5 && cornice.bottom < 8.2, 'the cornice caps the shopfront above the signage');
  assert.ok(cornice.thickness > plinth.thickness, 'the cornice projects further than the plinth');
  assert.ok(pilaster.top === cornice.top, 'pilasters land on the cornice');
  for (const shop of plan.shops) {
    assert.ok(Math.abs(shop.faceX) >= 5.0 && Math.abs(shop.faceX) <= 5.6, 'sits on the street-facing plane');
    assert.ok(shop.zTo > shop.zFrom);
    assert.equal(shop.side, shop.faceX > 0 ? -1 : 1, 'side matches which way the shop faces');
  }
  assert.equal(qa.shops, plan.shops.length);
  assert.ok(qa.triangles > 200);
});
