import test from 'node:test';
import assert from 'node:assert/strict';
import { RELIC, RELIC_CLUES, RELIC_RUNES, RELIC_RUNE_SEQUENCE, RELIC_PADS, RELIC_GUARD, RELIC_TREASURE, getRelicBeamState, relicBeamHits, resolveRelicStep } from '../src/relic-rules.js';
import { createRelicParty, addRelicMember, removeRelicMember, startRelicParty, interactRelic, tickRelicParty, moveRelicMember, hitRelicGuard, relicSnapshot } from '../src/relic-state.js';

const player = id => ({ id, name: id, ...RELIC.entrance, mode: 'walk', yaw: 0, giantUntil: 0, flightType: null });

test('relic rooms, gates, water, pillars and the living guard enforce the shared movement contract', () => {
  const start = RELIC.spawn;
  assert.equal(resolveRelicStep(start, { x: 530, y: -90, z: -44 }, 0).blocked, true);
  assert.equal(resolveRelicStep({ x: 530, y: -90, z: -40 }, { x: 530, y: -90, z: -42 }, 1, 'dive').mode, 'walk');
  assert.equal(resolveRelicStep({ x: 530, y: -90, z: -13.9 }, { x: 530, y: -90, z: -14.1 }, 0).mode, 'dive');
  assert.equal(resolveRelicStep({ x: 530, y: -94, z: -40 }, { x: 530, y: -94, z: -40.2 }, 1, 'dive').position.y, -90);
  assert.equal(resolveRelicStep({ x: 522, y: -94, z: -20 }, { x: 522, y: -94, z: -24 }, 0, 'dive').blocked, true);
  assert.equal(resolveRelicStep({ x: 530, y: -90, z: -97 }, { x: 530, y: -90, z: -103 }, 4).blocked, true);
  assert.equal(resolveRelicStep({ x: 530, y: -90, z: -97 }, { x: 530, y: -90, z: -103 }, 5).blocked, false);
  assert.equal(resolveRelicStep(start, { x: 550, y: -90, z: 6 }, 5).blocked, true);
  assert.equal(resolveRelicStep(start, { x: 530, y: NaN, z: 6 }, 0).blocked, true);
  const left = getRelicBeamState(0, 0), right = getRelicBeamState(4, 0);
  assert.equal(left.safeSide, 'left'); assert.equal(right.safeSide, 'right');
  assert.equal(relicBeamHits({ x: 522, y: -90, z: -67 }, { x: 522, y: -90, z: -69 }, 0), false);
  assert.equal(relicBeamHits({ x: 530, y: -90, z: -67 }, { x: 530, y: -90, z: -69 }, 0), true);
  assert.equal(relicBeamHits({ x: 530, y: -90, z: -67 }, { x: 530, y: -90, z: -69 }, 2.7), false);
});

test('a solo explorer can finish all six phases and checkpoint failures preserve solved mechanisms and guard damage', () => {
  const a = player('a'), players = new Map([[a.id, a]]), party = createRelicParty('solo', a, 0);
  startRelicParty(party, players, 0);
  assert.deepEqual(relicSnapshot(party, a).self.position, RELIC.spawn);
  for (const clue of RELIC_CLUES) { Object.assign(a, clue.position); interactRelic(party, a, clue.id, 3); }
  assert.equal(party.phase, 1); assert.equal(party.collected.size, 3);
  Object.assign(a, RELIC_RUNES[0].position); interactRelic(party, a, RELIC_RUNES[0].id, 4); assert.equal(party.runeProgress, 0);
  for (const id of RELIC_RUNE_SEQUENCE) { Object.assign(a, RELIC_RUNES.find(rune => rune.id === id).position); interactRelic(party, a, id, 5); }
  assert.equal(party.phase, 2);
  Object.assign(a, RELIC_PADS[0].position); tickRelicParty(party, players, 10); tickRelicParty(party, players, 12);
  assert.equal(party.phase, 3); assert.equal(party.padCharge, 2);
  Object.assign(a, { x: 530, y: -90, z: -67 }); const warp = party.members.get(a.id).warp;
  assert.equal(moveRelicMember(party, a, { x: 530, y: -90, z: -69 }, 'walk', 12), false);
  assert.deepEqual({ x: a.x, y: a.y, z: a.z }, party.checkpoint);
  assert.ok(party.members.get(a.id).warp > warp); assert.equal(party.runeProgress, 3); assert.equal(party.collected.size, 3);
  Object.assign(a, { x: 538, y: -90, z: -84.4 }); tickRelicParty(party, players, 16);
  assert.equal(party.phase, 4);
  Object.assign(a, { x: 519, y: -90, z: -100 });
  assert.equal(hitRelicGuard(party, a, 'fire', { x: 11, y: 0.65, z: 0 }, 20), false, 'cover pillars block guardian hits');
  Object.assign(a, { x: 543, y: -90, z: -114 });
  assert.equal(hitRelicGuard(party, a, 'fire', { x: -13, y: 0.65, z: 14 }, 20), false, 'casts outside the guard range cannot hit');
  Object.assign(a, { x: 530, y: -90, z: -93 });
  const direction = { x: 0, y: 0.65, z: -7 };
  assert.equal(hitRelicGuard(party, a, 'water', direction, 20), false);
  assert.equal(hitRelicGuard(party, a, 'fire', { x: 0, y: 0, z: 1 }, 20), false);
  assert.equal(hitRelicGuard(party, a, 'fire', direction, 20), true);
  assert.equal(party.guard.hp, 150); assert.equal(party.guard.weakElement, 'water');
  tickRelicParty(party, players, 20);
  let attack = party.guard.attack; assert.equal(attack.hitAt, 21);
  a.x = attack.x + 4; tickRelicParty(party, players, attack.hitAt);
  assert.equal(party.members.get(a.id).health, 100);
  tickRelicParty(party, players, attack.endsAt + 0.01);
  for (let hit = 0; hit < 3; hit++) {
    tickRelicParty(party, players, party.nextAttackAt);
    attack = party.guard.attack; a.x = attack.x; a.z = attack.z;
    tickRelicParty(party, players, attack.hitAt); tickRelicParty(party, players, attack.endsAt + 0.01);
  }
  assert.equal(party.members.get(a.id).health, 100);
  assert.deepEqual({ x: a.x, y: a.y, z: a.z }, party.checkpoint);
  assert.equal(party.guard.hp, 150); assert.equal(party.phase, 4);
  Object.assign(a, { x: 530, y: -90, z: -93 });
  while (party.phase === 4) assert.equal(hitRelicGuard(party, a, party.guard.weakElement, direction, 40), true);
  assert.equal(party.phase, 5); assert.equal(party.guard.hp, 0);
  Object.assign(a, RELIC_TREASURE.position); interactRelic(party, a, 'treasure', 50);
  assert.equal(party.status, 'complete'); assert.equal(party.completedAt, 50);
});

test('late joins and departures resize the guard without healing damage and distinct pads adapt to remaining members', () => {
  const a = player('a'), b = player('b'), c = player('c'), d = player('d'), e = player('e');
  const players = new Map([a, b, c, d, e].map(p => [p.id, p])), party = createRelicParty('team', a, 0);
  addRelicMember(party, b, 0); startRelicParty(party, players, 0);
  party.phase = 4; party.guard.hp -= 80; party.checkpoint = { x: 530, y: -90, z: -88 };
  addRelicMember(party, c, 2);
  assert.equal(party.guard.maxHp, 340); assert.equal(party.guard.hp, 260);
  assert.deepEqual(relicSnapshot(party, c).self.position, party.checkpoint);
  addRelicMember(party, d, 2); assert.throws(() => addRelicMember(party, e, 2), { code: 'RELIC_FULL' });
  removeRelicMember(party, d.id); removeRelicMember(party, b.id);
  assert.equal(party.guard.maxHp, 260); assert.equal(party.guard.hp, 180);
  party.phase = 2;
  Object.assign(a, RELIC_PADS[0].position); Object.assign(c, RELIC_PADS[0].position);
  tickRelicParty(party, players, 10); tickRelicParty(party, players, 13); assert.equal(party.padCharge, 0);
  removeRelicMember(party, a.id); assert.equal(party.leaderId, c.id);
  tickRelicParty(party, players, 14); tickRelicParty(party, players, 16);
  assert.equal(party.phase, 3); assert.equal(relicSnapshot(party, c).requiredPads, 1);
  assert.equal(RELIC_GUARD.baseHp, 180);
});
