import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { REALM_DISCOVERIES, DISCOVERY_MODEL_PARTS, getDiscoveryTiming, resolveDiscoveryStep } from '../src/realm-discoveries-rules.js';
import { createDiscoveryProgress, applyDiscoveryCommand, discoverySnapshot } from '../src/realm-discoveries-state.js';
import { getZoneColliders, ZONES, ZONE_POOLS } from '../src/seven-zone-layout.js';
import { WORLD_ZONE_MISSIONS, MINECART_PATH, ZONE_TRAIN } from '../src/world-zone-rules.js';
import { createRealmDiscoveries } from '../src/realm-discoveries-client.js';
import { createAction } from '../src/action-rules.js';

const actor = d => ({ id: 'a', ...d.stand, mode: 'walk', seated: false, realmDiscoveries: createDiscoveryProgress() });
const execute = (p, id, action, now, value) => applyDiscoveryCommand(p, { zoneId: id, action, value }, now, `action-${now}`);

test('nine authored stations preserve old doors, NPCs, mission targets and transport corridors, with explicit real motion pivots', () => {
  assert.equal(Object.keys(REALM_DISCOVERIES).length, 9);
  const kinds = new Set();
  const distanceToSegment = (p, a, b) => { const dx = b.x - a.x, dz = b.z - a.z, q = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p.x - a.x - q * dx, p.z - a.z - q * dz); };
  for (const d of Object.values(REALM_DISCOVERIES)) {
    assert.equal(d.template, `discovery-${d.id}`); assert.equal(d.stages.length, 3); assert.equal(d.symbols.length, 3);
    d.stages.forEach(s => kinds.add(s.kind));
    assert.ok(Object.isFrozen(d.position) && Object.isFrozen(d.stages));
    const zone = ZONES[d.id] || ZONE_POOLS[d.id], b = d.bounds;
    assert.ok(Math.hypot(d.position.x - zone.spawn.x, d.position.z - zone.spawn.z) < 22);
    for (const p of [d.position, d.stand]) assert.ok(!getZoneColliders(d.id).some(c => p.x > c.minX - .4 && p.x < c.maxX + .4 && p.z > c.minZ - .4 && p.z < c.maxZ + .4 && p.y < c.maxY && p.y + 2.3 > c.minY), `${d.id} overlaps old solid`);
    for (const c of getZoneColliders(d.id)) assert.ok(!(b.minX - .4 < c.maxX && b.maxX + .4 > c.minX && b.minZ - .4 < c.maxZ && b.maxZ + .4 > c.minZ && b.minY + 2.3 > c.minY && b.minY < c.maxY), `${d.id} model volume overlaps old building`);
    for (const path of zone.paths) for (let i = 1; i < path.points.length; i++) assert.ok(distanceToSegment(d.position, path.points[i - 1], path.points[i]) > path.width / 2 + 1.2, `${d.id} obstructs ${path.id}`);
    assert.ok(WORLD_ZONE_MISSIONS[d.id].targets.every(t => Math.hypot(d.position.x - t.position.x, d.position.z - t.position.z) > 10));
    for (const path of [MINECART_PATH, ZONE_TRAIN.path]) for (let i = 1; i < path.length; i++) if (Math.abs(path[i].y - d.position.y) < 3) assert.ok(distanceToSegment(d.position, path[i - 1], path[i]) > 4, `${d.id} obstructs transport`);
    assert.equal(resolveDiscoveryStep(d.stand, d.stand).blocked, false);
  }
  assert.deepEqual([...kinds].sort(), ['choice', 'observe', 'sequence', 'timing']);
  assert.deepEqual(Object.keys(DISCOVERY_MODEL_PARTS), ['reveal', 'selector', 'trigger', 'needle', 'reward']);
});

test('all nine different stories can actually complete, while the original mission and 42-stamp progress remain untouched', () => {
  const p = actor(REALM_DISCOVERIES.sky); p.zoneProgress = { mission: { id: 'original-preserved' }, completed: ['academy'] };
  let now = 1000;
  for (const d of Object.values(REALM_DISCOVERIES)) {
    Object.assign(p, d.stand); execute(p, d.id, 'start', now);
    for (const stage of d.stages) {
      const e = p.realmDiscoveries.entries[d.id];
      if (stage.kind === 'observe') execute(p, d.id, 'interact', now += 1);
      if (stage.kind === 'choice') execute(p, d.id, 'select', now += 1, stage.answer);
      if (stage.kind === 'sequence') for (const value of stage.order) execute(p, d.id, 'select', now += 1, value);
      if (stage.kind === 'timing') for (let i = 0; i < stage.hits; i++) { now = e.stageStartedAt + (i + 1 + stage.target) * stage.period; execute(p, d.id, 'pulse', now); }
    }
    assert.equal(p.realmDiscoveries.entries[d.id].status, 'complete'); now += 20;
  }
  assert.equal(p.realmDiscoveries.completed.length, 9);
  assert.deepEqual(p.zoneProgress, { mission: { id: 'original-preserved' }, completed: ['academy'] });
});

test('wrong sequence, observed clues, pause/resume and timing retries are independent per person and per story', () => {
  const d = REALM_DISCOVERIES.sky, p = actor(d), other = actor(d);
  execute(p, d.id, 'start', 100); execute(p, d.id, 'interact', 101);
  execute(p, d.id, 'select', 102, 2);
  let e = p.realmDiscoveries.entries[d.id];
  assert.equal(e.stage, 1); assert.equal(e.sequenceIndex, 0); assert.ok(e.clue.includes('羽')); assert.equal(e.mistakes, 1);
  execute(p, d.id, 'select', 103, 1); const before = e.startedAt;
  Object.assign(p, { x: 0, y: 0, z: 78 }); assert.throws(() => execute(p, d.id, 'select', 104, 3), { code: 'DISCOVERY_TOO_FAR' });
  Object.assign(p, d.stand); execute(p, d.id, 'start', 105); assert.equal(e.sequenceIndex, 1); assert.equal(e.startedAt, before);
  execute(p, d.id, 'select', 106, 3); execute(p, d.id, 'select', 107, 2);
  e = p.realmDiscoveries.entries[d.id]; const stage = d.stages[2], center = e.stageStartedAt + stage.period * stage.target;
  execute(p, d.id, 'pulse', center); assert.equal(e.timingHits, 1);
  execute(p, d.id, 'pulse', center + .1); assert.equal(e.timingHits, 1, 'same cycle cannot score twice');
  execute(p, d.id, 'pulse', center + stage.period * 1.5); assert.equal(e.timingHits, 0); assert.equal(e.stage, 2);
  execute(p, d.id, 'pulse', center + stage.period * 3); execute(p, d.id, 'pulse', center + stage.period * 4); assert.equal(e.status, 'complete');
  assert.equal(other.realmDiscoveries.completed.length, 0);
  const snapshot = discoverySnapshot(p); snapshot.completed.push('fake'); snapshot.entries.sky.clue = 'mutated';
  assert.equal(p.realmDiscoveries.completed.length, 1); assert.notEqual(e.clue, 'mutated');
});

test('timing uses precise short phases at epoch seconds and solids reject a complete through-device sweep without blocking above it', () => {
  const stage = REALM_DISCOVERIES.sky.stages[2], start = 1_794_500_000;
  assert.equal(getDiscoveryTiming(stage, start, start + stage.target * stage.period).open, true);
  assert.equal(getDiscoveryTiming(stage, start, start + .1).open, false);
  const d = REALM_DISCOVERIES.sky, b = d.bounds;
  const a = { x: d.position.x, y: d.position.y, z: b.maxZ + 3 }, next = { ...a, z: b.minZ - 3 };
  assert.equal(resolveDiscoveryStep(a, next).blocked, true);
  assert.equal(resolveDiscoveryStep({ ...a, y: b.maxY + .05 }, { ...next, y: b.maxY + .05 }, 'fly').blocked, false);
});

test('client animates authored mesh pivots and delayed hands, never creates substitute visible geometry', () => {
  const scene = new THREE.Scene(), d = REALM_DISCOVERIES.sky, state = { myId: 'a', time: 100, player: { position: new THREE.Vector3(d.stand.x, d.stand.y, d.stand.z) }, selfState: {} };
  const templates = new Map();
  const template = new THREE.Group(); template.name = d.template;
  for (const kind of Object.keys(DISCOVERY_MODEL_PARTS)) { const n = new THREE.Object3D(), def = DISCOVERY_MODEL_PARTS[kind]; n.userData.modelPart = kind; n.position.set(def.pivot.x, def.pivot.y, def.pivot.z); n.matrixAutoUpdate = false; n.updateMatrix(); template.add(n); }
  const client = createRealmDiscoveries({ scene, getState: () => state, getTemplate: name => { if (name === d.template) { const t = template.clone(true); templates.set(name, t); return t; } return null; }, send: () => true });
  const p = actor(d); execute(p, d.id, 'start', 100); execute(p, d.id, 'interact', 101);
  client.handle({ type: 'welcome', id: 'a', discoveries: discoverySnapshot(p) }); client.update(.016, 101.5);
  const reveal = templates.get(d.template).children.find(n => n.userData.modelPart === 'reveal');
  assert.ok(Math.abs(reveal.rotation.x) > 1); assert.equal(reveal.matrixAutoUpdate, true);
  let meshes = 0; scene.traverse(o => { if (o.isMesh) meshes++; }); assert.equal(meshes, 0, 'no missing-art fallback boxes');
  const a = { discoveryId: 'sky', interactionPoint: d.control, startAt: 200, effectAt: 200.28, recoverAt: 200.44, endAt: 200.64 };
  const s = { ...d.stand, yaw: 0, action: a };
  assert.ok(client.getHandTargets(s, 200).right.distanceTo(new THREE.Vector3(.255, .84, -.005)) < 1e-9);
  assert.ok(client.getHandTargets(s, 200.28).right.distanceTo(new THREE.Vector3(.22, 1.2, -.5)) < 1e-6);
  client.dispose(); assert.equal(scene.children.length, 0);
});

test('nearby active discoveries never consume movement/action keys while flying, swimming, seated, modal-blocked or performing another action', () => {
  const d = REALM_DISCOVERIES.sky, p = actor(d), sent = [];
  execute(p, d.id, 'start', 90); const observeState = discoverySnapshot(p);
  execute(p, d.id, 'interact', 91); const sequenceState = discoverySnapshot(p);
  for (const [i, value] of [1, 3, 2].entries()) execute(p, d.id, 'select', 92 + i, value);
  const timingState = discoverySnapshot(p);
  const s = { myId: 'a', joined: true, time: 100, player: { position: new THREE.Vector3(d.stand.x, d.stand.y, d.stand.z), mode: 'walk', seated: false }, selfState: {} };
  const client = createRealmDiscoveries({ getState: () => s, send: message => { sent.push(message); return true; } });
  client.handle({ type: 'welcome', id: 'a', discoveries: discoverySnapshot(p) });
  for (const [snapshot, key] of [[observeState, 'KeyE'], [sequenceState, 'Digit1'], [timingState, 'Space']]) {
    client.handle({ discoveries: snapshot });
    for (const mode of ['fly', 'dive', 'swim']) { s.player.mode = mode; assert.equal(client.command(key), false, `${mode}:${key}`); }
    s.player.mode = 'walk'; s.player.seated = true; assert.equal(client.command(key), false);
    s.player.seated = false; s.selfState.action = createAction('element-fire', 100); assert.equal(client.command(key), false);
    s.selfState.action = null; s.inputBlocked = true; for (const k of [key, 'KeyI']) assert.equal(client.command(k), false);
    s.inputBlocked = false;
    s.selfState.giantUntil=120;assert.equal(client.command(key),false,'a giant cannot reach a normal-height control with a fictitious hand pose');s.selfState.giantUntil=0;
  }
  assert.equal(sent.length, 0);
  assert.equal(client.command('Space'), true); assert.equal(sent[0].type, 'discovery'); assert.equal(sent[0].action, 'pulse');
  const giant=actor(d);giant.giantUntil=120;assert.throws(()=>execute(giant,d.id,'start',110),{code:'DISCOVERY_SIZE'});execute(giant,d.id,'start',121);assert.equal(giant.realmDiscoveries.entries[d.id].status,'active');
  client.dispose();
});
