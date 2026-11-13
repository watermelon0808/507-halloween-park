import test from 'node:test';
import assert from 'node:assert/strict';
import { ZONE_NPCS, WORLD_ZONE_MISSIONS } from '../src/world-zone-rules.js';
import { createZoneProgress, startZoneMission, interactZoneTarget, learnZoneElement, retryZoneMission, tickZoneProgress, drainZoneEvents } from '../src/world-zone-state.js';

function fixture(id) {
  const p = { id: 'lifecycle', name: 'Student', mode: 'walk', seated: false, travelEpoch: 0, zoneProgress: createZoneProgress(), ...ZONE_NPCS.find(npc => npc.zoneId === id).position };
  return { p, m: startZoneMission(p, id, 100), definition: WORLD_ZONE_MISSIONS[id] };
}
function near(p, target) { Object.assign(p, target.position, { z: target.position.z + 3, mode: 'walk' }); }
function cast(p, target, element, time, onContact) { near(p, target); return learnZoneElement(p, element, { x: 0, y: .05, z: -1 }, time, null, onContact); }

test('checkpoint recovery and expired rounds cannot be bypassed by elemental hits, while legitimately damaged guards remain damaged', () => {
  const { p, m, definition } = fixture('anime'), [barrier, guard] = definition.targets;
  assert.equal(cast(p, barrier, 'water', 102), true);
  assert.equal(cast(p, guard, 'fire', 104), true); assert.equal(m.guards[guard.id].hp, 30);
  retryZoneMission(p, 105); drainZoneEvents(p);
  let contacts = 0;
  assert.equal(cast(p, guard, 'water', 106, () => contacts++), false);
  assert.equal(contacts, 0); assert.equal(m.guards[guard.id].hp, 30); assert.equal(m.guards[guard.id].hits, 1);
  assert.equal(drainZoneEvents(p).some(event => event.kind === 'hit'), false);
  assert.equal(cast(p, guard, 'water', 106.3), true); assert.equal(m.guards[guard.id].hp, 15);
  m.endsAt = 107; drainZoneEvents(p);
  assert.equal(cast(p, guard, 'lightning', 107, () => contacts++), false, 'an expired timer must close the spell path as well as E interactions');
  assert.equal(m.guards[guard.id].hp, 15); assert.equal(contacts, 0);
  const result = tickZoneProgress(p, 107); assert.equal(result.warp, true); assert.equal(m.phase, 1);
  assert.equal(m.guards[guard.id].hp, 15); assert.deepEqual(m.completed, [barrier.id]);
  assert.equal(cast(p, guard, 'lightning', 108.3), true); assert.equal(m.phase, 2);
});

test('retry restores exactly the saved clues and operation times, with no ghost completion or duplicate testimony from a discarded phase', () => {
  const { p, m, definition } = fixture('ancient'), [first, second, umbrella] = definition.targets;
  Object.assign(p, first.position); interactZoneTarget(p, first.id, 101);
  assert.equal(m.notes.length, 1); assert.equal(m.objectiveTimes[first.id], 101);
  retryZoneMission(p, 102);
  assert.deepEqual(m.completed, []); assert.deepEqual(m.notes, []); assert.deepEqual(m.objectiveTimes, {});
  Object.assign(p, first.position); interactZoneTarget(p, first.id, 104);
  Object.assign(p, second.position); interactZoneTarget(p, second.id, 105);
  assert.equal(m.phase, 1); assert.equal(m.notes.length, 2);
  assert.equal(cast(p, umbrella, 'water', 110), true); assert.equal(m.objectiveTimes[umbrella.id], 110);
  retryZoneMission(p, 111);
  assert.deepEqual(m.completed, [first.id, second.id]);
  assert.deepEqual(m.objectiveTimes, { [first.id]: 104, [second.id]: 105 });
  assert.deepEqual(m.notes, [first.text, second.text]);
  for (const [index, ghost] of definition.targets.slice(2).entries()) assert.equal(cast(p, ghost, ghost.element, 113 + index * 7), true);
  assert.equal(m.status, 'complete'); assert.equal(m.notes.length, 2); assert.equal(m.objectiveTimes[umbrella.id], 113);
  assert.deepEqual(p.zoneProgress.completed, ['ancient']);
});

test('leaving and returning cannot apply an expired invisible curse or strike; current damage/stages survive and enemies issue a fresh warning', () => {
  const ancient = fixture('ancient');
  for (const clue of ancient.definition.targets.slice(0, 2)) { Object.assign(ancient.p, clue.position); interactZoneTarget(ancient.p, clue.id, 101); }
  const ghost = ancient.definition.targets.at(-1); assert.equal(cast(ancient.p, ghost, 'fire', 102), false);
  assert.ok(ancient.m.encounter.attack.hitAt > 102);
  Object.assign(ancient.p, { x: -2.4, y: 0, z: 78 }); tickZoneProgress(ancient.p, 102.5);
  assert.equal(ancient.m.encounter, null);
  near(ancient.p, ghost); tickZoneProgress(ancient.p, 120);
  assert.equal(ancient.m.health, 100); assert.equal(ancient.m.phase, 1); assert.equal(ancient.m.completed.length, 2);

  const anime = fixture('anime'), [barrier, guard] = anime.definition.targets;
  cast(anime.p, barrier, 'water', 102); cast(anime.p, guard, 'fire', 104);
  tickZoneProgress(anime.p, 106); assert.ok(anime.m.encounter.attack);
  Object.assign(anime.p, { x: -2.4, y: 0, z: 78 }); tickZoneProgress(anime.p, 106.5);
  assert.equal(anime.m.encounter, null); assert.equal(anime.m.guards[guard.id].attack, null);
  near(anime.p, guard); tickZoneProgress(anime.p, 107);
  assert.equal(anime.m.health, 100); assert.equal(anime.m.guards[guard.id].hp, 30); assert.equal(anime.m.encounter.attack, null);
  const nextTell = anime.m.guards[guard.id].nextAttackAt + .01;
  tickZoneProgress(anime.p, nextTell);
  assert.ok(anime.m.encounter.attack.hitAt > nextTell); assert.equal(anime.m.health, 100);
});

test('trial is an ordered clue, aimed-water, timed mechanism and final chest loop; timeout keeps completed stages and allows a real retry', () => {
  const { p, m, definition } = fixture('trial'), [clue, water, wheel, chest] = definition.targets;
  assert.equal(definition.stages.length, 4); assert.equal(definition.duration, 90);
  assert.deepEqual(definition.targets.map(target => target.kind), ['clue', 'element', 'timing', 'contact']);
  Object.assign(p, chest.position); assert.throws(() => interactZoneTarget(p, chest.id, 101), error => error.code === 'ZONE_SEQUENCE');
  Object.assign(p, clue.position); assert.equal(interactZoneTarget(p, clue.id, 102), true);
  assert.equal(m.notes.length, 1); assert.equal(m.phase, 1);
  assert.equal(cast(p, water, 'fire', 104), false); assert.equal(m.phase, 1);
  assert.equal(cast(p, water, 'water', 105), true); assert.equal(m.phase, 2);
  Object.assign(p, wheel.position, { mode: 'walk' });
  assert.throws(() => interactZoneTarget(p, wheel.id, m.stageStartedAt + .1), error => error.code === 'ZONE_TIMING');
  const retained = [...m.completed], expiresAt = m.endsAt;
  assert.equal(tickZoneProgress(p, expiresAt).warp, true); assert.deepEqual(m.completed, retained); assert.equal(m.phase, 2);
  assert.equal(m.notes.length, 1); assert.equal(m.endsAt, expiresAt + 90);
  Object.assign(p, wheel.position, { mode: 'walk' });
  const aligned = m.stageStartedAt + wheel.period * .6;
  assert.ok(aligned >= m.recoveryUntil); assert.equal(interactZoneTarget(p, wheel.id, aligned), true);
  assert.equal(m.phase, 3); assert.equal(m.status, 'active');
  Object.assign(p, chest.position); assert.equal(interactZoneTarget(p, chest.id, aligned + 1), true);
  assert.equal(m.status, 'complete'); assert.equal(m.completed.length, 4); assert.equal(m.mistakes, 2);
  assert.deepEqual(p.zoneProgress.completed, ['trial']); assert.ok(m.reward.score > 0);
});

test('expedition requires a clue and both differently aligned seals in either order before its timed final chest, without losing a completed stage on failure', () => {
  const { p, m, definition } = fixture('expedition'), [clue, fire, lightning, chest] = definition.targets;
  assert.equal(definition.stages.length, 3); assert.equal(definition.duration, 180); assert.equal(definition.ordered, false);
  assert.deepEqual(definition.targets.map(target => target.kind), ['clue', 'element', 'element', 'timing']);
  assert.equal(cast(p, lightning, 'lightning', 101), false, 'far-stage spells cannot bypass the observation stage');
  Object.assign(p, clue.position); interactZoneTarget(p, clue.id, 102);
  assert.equal(m.phase, 1); assert.match(m.notes[0], /火|雷/);
  assert.equal(cast(p, lightning, 'fire', 103), false); assert.equal(m.completed.length, 1);
  assert.equal(cast(p, lightning, 'lightning', 104), true); assert.equal(m.phase, 1, 'one of two seals is not the whole stage');
  Object.assign(p, chest.position); assert.throws(() => interactZoneTarget(p, chest.id, 105), error => error.code === 'ZONE_SEQUENCE');
  assert.equal(cast(p, fire, 'fire', 106), true); assert.equal(m.phase, 2);
  const retained = [...m.completed]; Object.assign(p, chest.position);
  assert.throws(() => interactZoneTarget(p, chest.id, m.stageStartedAt + .1), error => error.code === 'ZONE_TIMING');
  assert.equal(tickZoneProgress(p, m.endsAt).warp, true); assert.deepEqual(m.completed, retained); assert.equal(m.phase, 2);
  Object.assign(p, chest.position, { mode: 'walk' });
  assert.equal(interactZoneTarget(p, chest.id, m.stageStartedAt + chest.period * .6), true);
  assert.equal(m.status, 'complete'); assert.equal(m.completed.length, 4); assert.deepEqual(p.zoneProgress.completed, ['expedition']);
  assert.equal(learnZoneElement(p, 'fire', { x: 0, y: 0, z: -1 }, m.completedAt + 1), false, 'completed missions no longer accept new hits');
});
