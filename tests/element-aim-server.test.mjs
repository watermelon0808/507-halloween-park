import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createParkServer } from '../server.mjs';
import { startZoneMission } from '../src/world-zone-state.js';
import { WORLD_ZONE_MISSIONS, ZONE_NPCS } from '../src/world-zone-rules.js';
import { RELIC, RELIC_GUARD } from '../src/relic-rules.js';

function connect(app, name) {
  const ws = new WebSocket(app.url.replace('http:', 'ws:') + '/ws?room=AIM&name=' + name), queue = [], waits = [], events = [];
  ws.on('message', raw => {
    const message = JSON.parse(raw); events.push(message);
    const i = waits.findIndex(w => w.test(message));
    if (i < 0) queue.push(message);
    else { const [w] = waits.splice(i, 1); clearTimeout(w.timer); w.resolve(message); }
  });
  return { events, send: data => ws.send(JSON.stringify(data)), next(test) {
    const i = queue.findIndex(test); if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
    return new Promise((resolve, reject) => { const w = { test, resolve, timer: setTimeout(() => { waits.splice(waits.indexOf(w), 1); reject(Error('Aim response timeout: ' + test)); }, 2000) }; waits.push(w); });
  } };
}

async function fixture(t) {
  let now = Date.parse('2026-11-12T21:00:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const a = connect(app, 'Caster'), wa = await a.next(m => m.type === 'welcome');
  const b = connect(app, 'Peer'), wb = await b.next(m => m.type === 'welcome');
  const room = app.rooms.get('AIM'), p = room.players.get(wa.id), q = room.players.get(wb.id);
  const flush = async (client = a) => { client.send({ type: 'ping' }); await client.next(m => m.type === 'pong' && m.time === now / 1000); };
  const advance = async seconds => { now = seconds * 1000; await flush(); };
  const cast = async (element, direction = { x: 0, y: 0, z: 1 }) => {
    a.send({ type: 'element', element, direction });
    return (await a.next(m => m.type === 'action' && m.id === p.id && m.action?.kind === `element-${element}`)).action;
  };
  const aim = async (action, seq, direction, at) => {
    if (at !== undefined) await advance(at);
    a.send({ type: 'aim', actionId: action.id, seq, direction }); await flush();
  };
  return { app, a, b, p, q, room, cast, aim, advance, flush, time: () => now / 1000 };
}

const towards = (p, target) => ({ x: target.x - p.x, y: target.y - p.y - 1.35, z: target.z - p.z });

test('fire, water and lightning accept bounded sequenced yaw/pitch aim during anticipation and release, synchronize peers, and retain original timings/cooldowns', async t => {
  const f = await fixture(t), { a, b, p, cast, aim, advance, flush } = f;
  for (const element of ['fire', 'water', 'lightning']) {
    const action = await cast(element), readyAt = p.elementReadyAt[element], initial = { x: p.x, y: p.y, z: p.z };
    await aim(action, 1, { x: 3, y: 4, z: 0 }, action.startAt + .1);
    const update = await b.next(m => m.type === 'aim' && m.actionId === action.id && m.seq === 1);
    assert.deepEqual(update.direction, { x: .6, y: .8, z: 0 });
    assert.deepEqual(p.action.direction, update.direction);
    assert.equal(b.events.some(m => m.type === 'element' && m.actionId === action.id), false, 'aim does not skip the gesture windup');
    assert.equal(p.elementReadyAt[element], readyAt);
    assert.deepEqual({ x: p.x, y: p.y, z: p.z }, initial, 'aim does not move the caster');
    await advance(action.effectAt);
    const release = await b.next(m => m.type === 'element' && m.actionId === action.id);
    assert.deepEqual(release.direction, update.direction); assert.equal(release.aimSeq, 1);
    assert.equal(release.startAt, action.effectAt); assert.equal(release.until, action.recoverAt);
    await aim(action, 2, { x: -2, y: -1, z: -2 }, action.effectAt + .1);
    const activeAim = await b.next(m => m.type === 'aim' && m.actionId === action.id && m.seq === 2);
    assert.deepEqual(activeAim.direction, { x: -2 / 3, y: -1 / 3, z: -2 / 3 });
    const snapshot = await b.next(m => m.type === 'state' && m.players.some(other => other.id === p.id && other.action?.id === action.id && other.action.aimSeq === 2));
    assert.deepEqual(snapshot.players.find(other => other.id === p.id).action.direction, activeAim.direction);
    assert.equal(p.action.endAt, action.endAt); assert.equal(p.elementReadyAt[element], readyAt);
    await advance(action.recoverAt); await aim(action, 3, { x: 1, y: 0, z: 0 });
    assert.equal(p.action.aimSeq, 2, 'recovery cannot steer or reopen the active window');
    await advance(action.endAt); await flush(b);
    assert.equal(p.action, null);
    assert.equal(b.events.filter(m => m.type === 'element' && m.actionId === action.id).length, 1, 'aim never releases another effect');
  }
  assert.equal(a.events.some(m => m.type === 'error'), false);
});

test('aim validates ownership/direction/sequence, caps updates at 20Hz, ignores stale packets and cannot steer the next cast or a teleport', async t => {
  const { a, b, p, cast, aim, advance, flush } = await fixture(t);
  const action = await cast('fire');
  await aim(action, 1, { x: 1, y: 0, z: 0 }, action.startAt + .1);
  await b.next(m => m.type === 'aim' && m.actionId === action.id && m.seq === 1);
  b.send({ type: 'aim', actionId: action.id, seq: 10, direction: { x: 0, y: 1, z: 0 } }); await flush(b);
  assert.equal(p.action.aimSeq, 1, 'peer cannot steer another player');
  await aim(action, 99, { x: 0, y: 1, z: 0 }, action.startAt + .11);
  assert.equal(p.action.aimSeq, 1, 'sub-50ms update ignored without consuming its seq');
  await aim(action, 2, { x: 0, y: 1, z: 0 }, action.startAt + .16);
  assert.equal(p.action.aimSeq, 2);
  await aim(action, 1, { x: 0, y: 0, z: -1 }, action.startAt + .23);
  assert.equal(p.action.aimSeq, 2, 'older seq ignored even after throttle interval');
  for (const seq of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    await aim(action, seq, { x: 1, y: 0, z: 0 }); assert.equal((await a.next(m => m.type === 'error')).code, 'BAD_AIM');
  }
  for (const direction of [null, { x: 0, y: 0, z: 0 }, { x: '1', y: 0, z: 0 }, { x: 1001, y: 0, z: 0 }, { x: null, y: 0, z: 1 }]) {
    await aim(action, 3, direction); assert.equal((await a.next(m => m.type === 'error')).code, 'BAD_DIRECTION');
  }
  assert.equal(p.action.aimSeq, 2);
  a.send({ type: 'teleport', destination: 'home:home', requestId: 1 }); await a.next(m => m.type === 'teleport');
  await aim(action, 4, { x: 0, y: 1, z: 0 }); assert.equal(p.action, null);
  const next = await cast('water'); await advance(next.startAt + .1);
  await aim(action, 5, { x: 0, y: 1, z: 0 }); assert.equal(p.action.id, next.id); assert.equal(p.action.aimSeq, 0);
  a.send({ type: 'element', element: 'lightning', direction: { x: 0, y: 0, z: -1 } }); assert.equal((await a.next(m => m.type === 'error')).code, 'ACTION_BUSY');
  await flush(b);
  assert.equal(b.events.filter(m => m.type === 'aim' && m.actionId === action.id).length, 2);
  assert.equal(b.events.some(m => m.type === 'element' && m.actionId === action.id), false, 'teleport cancels the pending release');
});

test('a missed stream can aim onto a target during its active window, but the same cast cannot sweep into a second target or repeat guard damage', async t => {
  const { a, b, p, cast, aim, advance, time, flush } = await fixture(t), definition = WORLD_ZONE_MISSIONS.anime;
  Object.assign(p, ZONE_NPCS.find(n => n.zoneId === 'anime').position); startZoneMission(p, 'anime', time());
  const barrier = definition.targets[0], enemy = definition.targets[1];
  Object.assign(p, barrier.position, { z: barrier.position.z + 4 });
  const water = await cast('water'); await advance(water.effectAt);
  assert.equal(p.zoneProgress.mission.phase, 0, 'release aimed away misses');
  await aim(water, 1, towards(p, { ...barrier.position, y: barrier.position.y + 1.5 }), water.effectAt + .1);
  assert.equal(p.zoneProgress.mission.phase, 1, 'active correction lands a real ray hit');
  const hit = await b.next(m => m.type === 'world-feedback' && m.actionId === water.id && m.kind === 'hit');
  assert.ok(hit.startAt > water.effectAt); assert.equal(hit.title, '法术命中机关');
  await aim(water, 2, towards(p, { ...enemy.position, y: enemy.position.y + 2 }), water.effectAt + .2);
  await advance(water.recoverAt - .01);
  assert.equal(p.zoneProgress.mission.guards[enemy.id]?.hp ?? enemy.health, enemy.health, 'same cast cannot resolve the newly opened stage');
  await flush(b); assert.equal(b.events.filter(m => m.type === 'world-feedback' && m.kind === 'hit' && m.actionId === water.id).length, 1);
  await advance(water.endAt + 1); Object.assign(p, enemy.position, { z: enemy.position.z + 4 });
  const fire = await cast('fire', { x: 0, y: .15, z: -1 }); await advance(fire.effectAt);
  const guard = p.zoneProgress.mission.guards[enemy.id]; assert.equal(guard.hp, enemy.health - 15);
  await b.next(m => m.type === 'world-feedback' && m.kind === 'hit' && m.actionId === fire.id);
  for (let i = 1; i <= 8; i++) await aim(fire, i, { x: 0, y: .15, z: -1 }, fire.effectAt + i * .1);
  assert.equal(guard.hp, enemy.health - 15); assert.equal(guard.hits, 1);
  await flush(b); assert.equal(b.events.filter(m => m.type === 'world-feedback' && m.kind === 'hit' && m.actionId === fire.id).length, 1);
  await advance(fire.endAt);
  a.send({ type: 'element', element: 'fire', direction: { x: 0, y: .15, z: -1 } }); assert.equal((await a.next(m => m.type === 'error')).code, 'ELEMENT_COOLDOWN');
  const lightning = await cast('lightning', { x: 0, y: .15, z: -1 }); await advance(lightning.effectAt);
  assert.equal(guard.hp, enemy.health - 15, 'wrong element still does no damage');
  await b.next(m => m.type === 'world-feedback' && m.actionId === lightning.id && m.title === '护甲弹开了法术');
  for (let i = 1; i <= 4; i++) await aim(lightning, i, { x: 0, y: .15, z: -1 }, lightning.effectAt + i * .1);
  await flush(b); assert.equal(b.events.filter(m => m.type === 'world-feedback' && m.actionId === lightning.id && m.title === '护甲弹开了法术').length, 1, 'wrong-element contact feedback is not spammed every tick');
});

test('relic streams retain distance/cover checks, can hit after turning off cover, are scoped to the party and consume only one guard hit', async t => {
  const { app, a, b, p, q, room, cast, aim, advance, time, flush } = await fixture(t);
  const outsider = connect(app, 'Outside'); await outsider.next(m => m.type === 'welcome');
  Object.assign(p, RELIC.entrance); Object.assign(q, RELIC.entrance);
  a.send({ type: 'relic', action: 'create' }); const lobby = await a.next(m => m.type === 'state' && m.relic?.status === 'lobby');
  b.send({ type: 'relic', action: 'join', partyId: lobby.relic.id }); await b.next(m => m.type === 'state' && m.relic?.members.length === 2);
  a.send({ type: 'relic', action: 'start' }); await a.next(m => m.type === 'state' && m.relic?.status === 'active');
  const party = room.relicParties.get(lobby.relic.id); party.phase = 4; party.nextAttackAt = time() + 100;
  Object.assign(p, { x: 521, y: -90, z: -100 });
  const hp = party.guard.hp, fire = await cast('fire', towards(p, RELIC_GUARD.target));
  await advance(fire.effectAt); assert.equal(party.guard.hp, hp, 'stone cover blocks even a direction aimed exactly at the weakpoint');
  await aim(fire, 1, towards(p, RELIC_GUARD.target), fire.effectAt + .1); assert.equal(party.guard.hp, hp);
  Object.assign(p, { x: 530, y: -90, z: -93 });
  await aim(fire, 2, towards(p, RELIC_GUARD.target), fire.effectAt + .2);
  assert.equal(party.guard.hp, hp - RELIC_GUARD.damage);
  const hit = await b.next(m => m.type === 'world-feedback' && m.actionId === fire.id && m.kind === 'hit'); assert.equal(hit.startAt, fire.effectAt + .2);
  for (let i = 3; i <= 7; i++) await aim(fire, i, towards(p, RELIC_GUARD.target), fire.effectAt + i * .1);
  assert.equal(party.guard.hp, hp - RELIC_GUARD.damage);
  await flush(b); await flush(outsider);
  assert.equal(b.events.filter(m => m.type === 'world-feedback' && m.actionId === fire.id).length, 1);
  assert.equal(outsider.events.some(m => ['aim', 'element', 'world-feedback'].includes(m.type) && m.actionId === fire.id), false, 'private instance aiming does not leak outside the party');
  await advance(fire.endAt + 1); Object.assign(p, { x: 530, y: -90, z: -80 });
  const water = await cast('water', towards(p, RELIC_GUARD.target)); await advance(water.effectAt);
  await aim(water, 1, towards(p, RELIC_GUARD.target), water.effectAt + .1);
  assert.equal(party.guard.hp, hp - RELIC_GUARD.damage, 'outside the guard chamber/range cannot damage it');
});
