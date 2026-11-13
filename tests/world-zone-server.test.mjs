import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createParkServer } from '../server.mjs';
import { ZONES, ZONE_NPCS, ZONE_TRAIN, WORLD_ZONE_MISSIONS, ACADEMY_FIELD, getSnitchPosition } from '../src/world-zone-rules.js';
import { getTravelDestination } from '../src/travel-rules.js';
import { COMMON_COLLIDERS } from '../src/seven-zone-layout.js';

function connect(app, name) {
  const ws = new WebSocket(app.url.replace('http:', 'ws:') + '/ws?room=WORLD&name=' + name), queue = [], waits = [], events = [];
  ws.on('message', raw => { const m = JSON.parse(raw); events.push(m); const i = waits.findIndex(w => w.test(m)); if (i < 0) queue.push(m); else { const [w] = waits.splice(i, 1); clearTimeout(w.timer); w.resolve(m); } });
  return { events, send: m => ws.send(JSON.stringify(m)), next(test) { const i = queue.findIndex(test); if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]); return new Promise((resolve, reject) => { const w = { test, resolve, timer: setTimeout(() => { waits.splice(waits.indexOf(w), 1); reject(Error('World response timed out: ' + test)); }, 2000) }; waits.push(w); }); } };
}
async function fixture(t) {
  let now = Date.parse('2026-11-12T12:00:00+08:00'); const app = await createParkServer({ port: 0, now: () => now }); t.after(() => app.close());
  const a = connect(app, 'A'), wa = await a.next(m => m.type === 'welcome'), b = connect(app, 'B'), wb = await b.next(m => m.type === 'welcome'), room = app.rooms.get('WORLD');
  const flush = async c => { c.send({ type: 'ping' }); await c.next(m => m.type === 'pong' && m.time === now / 1000); };
  const advance = async time => { now = time * 1000; await flush(a); };
  const finish = async (client, kind = 'contact') => { const action = (await client.next(m => m.type === 'action' && m.id === (client === a ? wa.id : wb.id) && m.action?.kind === kind)).action; await advance(action.endAt); return action; };
  return { app, a, b, p: room.players.get(wa.id), q: room.players.get(wb.id), room, advance, finish, flush, time: () => now / 1000 };
}

test('zone missions delay near-NPC acceptance, isolate player progress and refuse remote or stale interactions', async t => {
  const f = await fixture(t), { a, b, p, q, room, finish, advance, time } = f;
  a.send({ type: 'zone', action: 'start', zoneId: 'forest', requestId: 1 }); const start = (await a.next(m => m.type === 'action' && m.action?.requestId === 1)).action;
  assert.equal(p.zoneProgress.mission, null); await advance(start.endAt); assert.equal((await a.next(m => m.type === 'error')).code, 'ZONE_NPC_TOO_FAR');
  Object.assign(p, ZONE_NPCS.find(n => n.zoneId === 'forest').position); a.send({ type: 'zone', action: 'start', zoneId: 'forest', requestId: 2 }); await finish(a);
  const mission = p.zoneProgress.mission; assert.equal(mission.id, 'forest'); assert.equal(q.zoneProgress.mission, null);
  const target = WORLD_ZONE_MISSIONS.forest.targets[0]; a.send({ type: 'zone', action: 'interact', target: target.id, requestId: 3 }); await finish(a); assert.equal((await a.next(m => m.type === 'error')).code, 'ZONE_TARGET_TOO_FAR');
  Object.assign(p, target.position); a.send({ type: 'zone', action: 'interact', target: target.id, requestId: 4 }); const contact = (await a.next(m => m.type === 'action' && m.action?.requestId === 4)).action;
  assert.deepEqual(mission.completed, []); await advance(contact.effectAt); assert.deepEqual(mission.completed, [target.id]); await advance(contact.endAt);
  const peer = await b.next(m => m.type === 'state' && m.time === time()); assert.equal(peer.worldZone.mission, null); assert.ok(peer.players.every(p => !('zoneProgress' in p)));
  assert.equal(room.players.size, 2);
});

test('sky and cavern arrivals retain their height, safe broom launch/landing and school magic is allowed by day only inside the academy', async t => {
  const { a, p, advance, finish, time } = await fixture(t);
  for (const id of ['sky', 'underground']) {
    Object.assign(p, ZONES[id].spawn, { mode: 'walk', flightType: null });
    a.send({ type: 'mode', mode: 'fly', flightType: 'broom' }); const launch = await finish(a, 'broom-takeoff'); assert.equal(p.y, ZONES[id].floor + 2.5);
    a.send({ type: 'mode', mode: 'walk' }); await finish(a, 'broom-land'); assert.equal(p.y, ZONES[id].floor); assert.equal(p.mode, 'walk');
    assert.ok(launch.effectAt > launch.startAt);
  }
  Object.assign(p, ZONE_NPCS.find(n => n.zoneId === 'academy').position); a.send({ type: 'zone', action: 'start', zoneId: 'academy', requestId: 1 }); await finish(a);
  for (const target of WORLD_ZONE_MISSIONS.academy.targets) {
    Object.assign(p, target.position, { z: target.position.z + 4 }); a.send({ type: 'element', element: target.element, direction: { x: 0, y: 0, z: -1 } });
    const action = await finish(a, `element-${target.element}`); assert.ok(p.zoneProgress.mission.completed.includes(target.id)); assert.ok(a.events.some(m => m.type === 'element' && m.actionId === action.id));
  }
  assert.equal(p.zoneProgress.mission.status, 'complete'); assert.deepEqual(p.zoneProgress.lessons, ['fire', 'water', 'lightning']);
  await advance(time() + 10); Object.assign(p, getTravelDestination('home:home').position); a.send({ type: 'element', element: 'fire', direction: { x: 0, y: 0, z: -1 } }); assert.equal((await a.next(m => m.type === 'error' && m.code === 'NIGHT_ONLY')).code, 'NIGHT_ONLY');
});

test('normal surface movement below the sky island and above the cavern stays at ground level on both clients', async t => {
  const { a, b, p, advance, flush, time } = await fixture(t);
  for (const id of ['sky', 'underground']) {
    const origin = ZONES[id].origin;
    Object.assign(p, { x: origin.x, y: 0, z: origin.z, mode: 'walk', flightType: null });
    await advance(time() + .1);
    const target = { x: origin.x + .2, y: 0, z: origin.z };
    const errorsBefore = a.events.filter(m => m.type === 'error').length;
    a.send({ type: 'move', ...target, yaw: 0, moving: true, mode: 'walk' }); await flush(a);
    assert.deepEqual({ x: p.x, y: p.y, z: p.z }, target, `${id} must not snap a surface player to its own floor`);
    assert.equal(p.mode, 'walk');
    assert.equal(a.events.filter(m => m.type === 'error').length, errorsBefore);
    const peer = await b.next(m => m.type === 'state' && m.players.some(player => player.id === p.id && player.x === target.x));
    assert.equal(peer.players.find(player => player.id === p.id).y, 0, 'the second client must see the same surface height');
  }
});

test('surface broom movement cannot lift the rider into the visible underside of the sky island', async t => {
  const { a, p, flush } = await fixture(t);
  Object.assign(p, ZONES.sky.origin, { y: 27, mode: 'fly', flightType: 'broom' });
  a.send({ type: 'move', x: p.x, y: 27.01, z: p.z, yaw: 0, moving: true, mode: 'fly' });
  assert.equal((await a.next(m => m.type === 'error')).code, 'BAD_MOVE');
  assert.equal(p.y, 27);
  a.send({ type: 'move', x: p.x, y: 26.9, z: p.z, yaw: 0, moving: true, mode: 'fly' }); await flush(a);
  assert.equal(p.y, 26.9); assert.equal(p.flightType, 'broom');
  Object.assign(p, { x: ZONES.sky.origin.x - 3.5, y: 28.4 });
  a.send({ type: 'move', x: ZONES.sky.origin.x + 3.5, y: 28.4, z: p.z, yaw: 0, moving: true, mode: 'fly' });
  assert.equal((await a.next(m => m.type === 'error')).code, 'BROOM_INDOORS');
  const correction = await a.next(m => m.type === 'mode' && m.reason === 'broom-blocked');
  assert.deepEqual(correction.position, { x: ZONES.sky.origin.x - 3.5, y: 28.4, z: ZONES.sky.origin.z });
});

test('the new open station permits a normal broom launch but authoritatively rejects a sweep through its real roof', async t => {
  const { a, p, finish } = await fixture(t), platform = getTravelDestination('train:academy-express').position;
  Object.assign(p, platform);
  a.send({ type: 'mode', mode: 'fly', flightType: 'broom' }); await finish(a, 'broom-takeoff');
  assert.equal(p.y, 2.5); assert.equal(p.flightType, 'broom');
  const roofs = COMMON_COLLIDERS.filter(box => box.minY > 2 && p.x >= box.minX - .45 && p.x <= box.maxX + .45 && p.z >= box.minZ - .45 && p.z <= box.maxZ + .45);
  assert.ok(roofs.length, 'the station roof must be represented by actual shared geometry');
  a.send({ type: 'move', x: p.x, y: Math.max(...roofs.map(box => box.maxY)) + .05, z: p.z, yaw: 0, moving: true, mode: 'fly' });
  assert.equal((await a.next(m => m.type === 'error')).code, 'BROOM_INDOORS');
  const correction = await a.next(m => m.type === 'mode' && m.reason === 'broom-blocked');
  assert.deepEqual(correction.position, { ...platform, y: 2.5 }); assert.equal(p.y, 2.5);
});

test('two classmates board one timed physical train, travel shares the clock, and one teleport does not cancel the other passenger', async t => {
  const { a, b, p, q, room, advance, finish } = await fixture(t), platform = getTravelDestination('train:academy-express').position; Object.assign(p, platform); Object.assign(q, platform);
  a.send({ type: 'zone', action: 'train', requestId: 1 }); b.send({ type: 'zone', action: 'train', requestId: 1 });
  const enter = (await a.next(m => m.type === 'action' && m.id === p.id && m.action?.kind === 'contact')).action; await advance(enter.effectAt);
  const first = (await a.next(m => m.type === 'action' && m.id === p.id && m.action?.kind === 'zone-transit')).action;
  const second = (await b.next(m => m.type === 'action' && m.id === q.id && m.action?.kind === 'zone-transit')).action;
  assert.equal(first.effectAt, second.effectAt); assert.notEqual(first.trainSeat, second.trainSeat); assert.equal(room.zoneTrain.passengers.length, 2);
  await advance(first.effectAt + 12); assert.ok(p.x > 100 && p.x < 350); assert.equal(p.x, q.x); assert.equal(p.seated, false);
  a.send({ type: 'teleport', destination: 'home:home', requestId: 1 }); await a.next(m => m.type === 'teleport'); assert.equal(room.zoneTrain.passengers.length, 1);
  await advance(second.endAt); const arrival = await b.next(m => m.type === 'zone-warp'); assert.deepEqual(arrival.position, ZONES.academy.spawn); assert.equal(q.mode, 'walk'); assert.equal(p.z, 78);
});

test('single-player Quidditch assigns five NPCs, enforces captain and roles, scores real catches and fills a departed human slot', async t => {
  const { a, b, p, q, room, finish, advance, time } = await fixture(t), referee = ZONE_NPCS.find(n => n.zoneId === 'quidditch'); Object.assign(p, referee.position); Object.assign(q, referee.position);
  a.send({ type: 'quidditch', action: 'join', team: 'amber', role: 'seeker', requestId: 1 }); await finish(a);
  assert.equal(room.quidditch.slots.filter(s => s.npc).length, 5);
  b.send({ type: 'quidditch', action: 'join', team: 'violet', role: 'chaser', requestId: 1 }); await finish(b);
  b.send({ type: 'quidditch', action: 'start', requestId: 2 }); await finish(b); assert.equal((await b.next(m => m.type === 'error')).code, 'QUIDDITCH_CAPTAIN');
  a.send({ type: 'quidditch', action: 'start', requestId: 2 }); await finish(a); const match = room.quidditch;
  await advance(match.startAt + 26);
  const actionAt = time(), snitchAtEffect = getSnitchPosition(actionAt + .28 - match.startAt); Object.assign(p, snitchAtEffect, { mode: 'fly', flightType: 'broom' });
  a.send({ type: 'quidditch', action: 'catch', requestId: 3 }); const action = (await a.next(m => m.type === 'action' && m.id === p.id && m.action?.requestId === 3)).action;
  // Align the live target with the shared deterministic flight at the exact contact time.
  await advance(action.effectAt); assert.equal(match.scores.amber, 50); assert.equal(match.status, 'complete');
  a.send({ type: 'quidditch', action: 'leave', requestId: 4 }); await a.next(m => m.type === 'world-result'); assert.equal(match.slots.filter(s => s.npc).length, 5);
});

test('daytime adventure combat waits for the cast effect, validates direction and weak elements, shares hit IDs and preserves cooldowns', async t => {
  const { a, b, p, finish, advance, time } = await fixture(t), definition = WORLD_ZONE_MISSIONS.anime;
  Object.assign(p, ZONE_NPCS.find(n => n.zoneId === 'anime').position); a.send({ type: 'zone', action: 'start', zoneId: 'anime', requestId: 1 }); await finish(a);
  const barrier = definition.targets[0]; Object.assign(p, barrier.position, { z: barrier.position.z + 3 });
  a.send({ type: 'element', element: 'water', direction: { x: 0, y: 0, z: 1 } }); await finish(a, 'element-water'); assert.equal(p.zoneProgress.mission.phase, 0);
  await advance(time() + 5); a.send({ type: 'element', element: 'water', direction: { x: 0, y: 0, z: -1 } });
  const water = (await a.next(m => m.type === 'action' && m.id === p.id && m.action?.kind === 'element-water')).action;
  await advance(water.effectAt - .01); assert.equal(p.zoneProgress.mission.phase, 0);
  await advance(water.effectAt); assert.equal(p.zoneProgress.mission.phase, 1);
  const hit = await a.next(m => m.type === 'world-feedback' && m.actionId === water.id && m.kind === 'hit'); assert.equal(hit.element, 'water'); assert.equal(hit.playerId, p.id);
  assert.equal((await b.next(m => m.type === 'world-feedback' && m.actionId === water.id)).id, hit.id);
  await advance(water.endAt + 5); const enemy = definition.targets[1]; Object.assign(p, enemy.position, { z: enemy.position.z + 4 });
  a.send({ type: 'element', element: 'water', direction: { x: 0, y: 0, z: -1 } }); await finish(a, 'element-water'); assert.equal(p.zoneProgress.mission.guards[enemy.id].hp, enemy.health);
  a.send({ type: 'element', element: 'fire', direction: { x: 0, y: 0, z: -1 } }); const fire = (await a.next(m => m.type === 'action' && m.id === p.id && m.action?.kind === 'element-fire')).action;
  await advance(fire.effectAt - .01); assert.equal(p.zoneProgress.mission.guards[enemy.id].hp, enemy.health);
  await advance(fire.effectAt); assert.equal(p.zoneProgress.mission.guards[enemy.id].hp, enemy.health - 15);
  assert.equal((await a.next(m => m.type === 'world-feedback' && m.actionId === fire.id && m.kind === 'hit')).title, '弱点命中 · 15');
  await advance(fire.endAt); a.send({ type: 'element', element: 'fire', direction: { x: 0, y: 0, z: -1 } }); assert.equal((await a.next(m => m.type === 'error')).code, 'ELEMENT_COOLDOWN');
  const peer = await b.next(m => m.type === 'state' && m.worldZone.mission === null); assert.equal(peer.worldZone.mission, null);
});

test('minecart acceptance has a mount windup, follows the actual path, finishes only at the platform and never enters the academy train branch', async t => {
  const { a, b, p, room, finish, advance, time } = await fixture(t), definition = WORLD_ZONE_MISSIONS.underground;
  Object.assign(p, ZONE_NPCS.find(n => n.zoneId === 'underground').position); a.send({ type: 'zone', action: 'start', zoneId: 'underground', requestId: 1 }); await finish(a);
  const [brake, cooler, ore, cart] = definition.targets;
  Object.assign(p, brake.position); a.send({ type: 'zone', action: 'interact', target: brake.id, requestId: 2 }); await finish(a);
  Object.assign(p, cooler.position, { z: cooler.position.z + 3 }); a.send({ type: 'element', element: 'water', direction: { x: 0, y: 0, z: -1 } }); await finish(a, 'element-water');
  assert.equal(p.zoneProgress.mission.phase, 2);
  const mission = p.zoneProgress.mission, quiet = mission.startedAt + Math.ceil((time() - mission.startedAt) / 6) * 6 + 4;
  await advance(quiet); Object.assign(p, ore.position); a.send({ type: 'zone', action: 'interact', target: ore.id, requestId: 3 }); await finish(a); assert.equal(mission.phase, 3);
  Object.assign(p, cart.position); a.send({ type: 'zone', action: 'interact', target: cart.id, requestId: 4 }); await finish(a);
  const action = (await a.next(m => m.type === 'action' && m.id === p.id && m.action?.kind === 'minecart-ride')).action;
  assert.ok(Math.abs(action.effectAt - action.startAt - 1.2) < 1e-6); assert.ok(Math.abs(action.recoverAt - action.effectAt - 12) < 1e-6);
  assert.equal(room.zoneTrain ?? null, null); assert.equal(p.seated, false); assert.equal(mission.status, 'active');
  await advance(action.effectAt + 6); assert.notEqual(p.x, cart.position.x); assert.equal(mission.status, 'active');
  await advance(action.recoverAt); await a.next(m => m.type === 'state' && m.worldZone.mission?.status === 'complete');
  await advance(action.endAt); const arrival = await a.next(m => m.type === 'zone-warp'); assert.equal(arrival.zoneId, 'underground'); assert.deepEqual(arrival.position, definition.minecart.path.at(-1));
  assert.equal(p.action, null); assert.equal(mission.status, 'complete');
  assert.equal((await b.next(m => m.type === 'state' && m.worldZone.mission === null)).worldZone.mission, null);
});

for (const phase of ['mounting', 'travelling']) test(`abandoning the minecart while ${phase} cancels the real action and safely returns to its authoritative checkpoint`, async t => {
  const { a, b, p, q, room, finish, advance, flush, time } = await fixture(t), definition = WORLD_ZONE_MISSIONS.underground;
  // Arrange server-side fixture locations only; every objective and vehicle
  // transition below still passes through the real WebSocket action handler.
  Object.assign(p, ZONE_NPCS.find(n => n.zoneId === 'underground').position);
  a.send({ type: 'zone', action: 'start', zoneId: 'underground', requestId: 1 }); await finish(a);
  const [brake, cooler, ore, cart] = definition.targets;
  Object.assign(p, brake.position); a.send({ type: 'zone', action: 'interact', target: brake.id, requestId: 2 }); await finish(a);
  Object.assign(p, cooler.position, { z: cooler.position.z + 3 });
  a.send({ type: 'element', element: 'water', direction: { x: 0, y: 0, z: -1 } }); await finish(a, 'element-water');
  const mission = p.zoneProgress.mission;
  await advance(mission.startedAt + Math.ceil((time() - mission.startedAt) / 6) * 6 + 4);
  Object.assign(p, ore.position); a.send({ type: 'zone', action: 'interact', target: ore.id, requestId: 3 }); await finish(a);
  const checkpoint = { x: mission.checkpoint.x, y: mission.checkpoint.y, z: mission.checkpoint.z }, solved = [...mission.completed], oldEpoch = p.travelEpoch;
  assert.equal(mission.phase, 3); assert.equal(solved.length, 3);
  Object.assign(p, cart.position); a.send({ type: 'zone', action: 'interact', target: cart.id, requestId: 4 }); await finish(a);
  const action = (await a.next(m => m.type === 'action' && m.id === p.id && m.action?.kind === 'minecart-ride')).action;
  await advance(phase === 'mounting' ? action.startAt + .5 : action.effectAt + 6);
  const inCart = { x: p.x, y: p.y, z: p.z };
  for (const [i, command] of ['start', 'retry'].entries()) {
    a.send({ type: 'zone', action: command, zoneId: 'underground', requestId: 10 + i });
    assert.equal((await a.next(m => m.type === 'error' && m.requestId === 10 + i)).code, 'ACTION_BUSY');
    assert.equal(p.action.id, action.id); assert.equal(p.zoneProgress.mission, mission);
    assert.deepEqual({ x: p.x, y: p.y, z: p.z }, inCart);
  }
  a.send({ type: 'zone', action: 'leave', requestId: 20 });
  const cancelled = await a.next(m => m.type === 'action' && m.action === null && m.actionId === action.id);
  assert.equal(cancelled.reason, 'world-leave');
  const warp = await a.next(m => m.type === 'zone-warp' && m.zoneId === 'underground');
  assert.deepEqual(warp.position, checkpoint); assert.equal(warp.mode, 'walk'); assert.equal(warp.flightType, null);
  assert.equal(warp.travelEpoch, oldEpoch + 1);
  assert.equal((await a.next(m => m.type === 'world-result' && m.requestId === 20)).ok, true);
  assert.equal(p.action, null); assert.equal(p.zoneProgress.mission, null); assert.equal(mission.vehicle, null);
  assert.deepEqual(mission.completed, solved, 'abandoning must not erase or replay previously solved stages');
  assert.equal(mission.mistakes, 0, 'a voluntary exit is not a failed checkpoint retry');
  const warpCount = a.events.filter(m => m.type === 'zone-warp').length;
  await advance(action.endAt + 3);
  assert.deepEqual({ x: p.x, y: p.y, z: p.z }, checkpoint, 'the cancelled path must never later move the player to its terminus');
  assert.equal(mission.status, 'active'); assert.deepEqual(mission.completed, solved);
  assert.equal(p.zoneProgress.completed.includes('underground'), false);
  assert.equal(a.events.filter(m => m.type === 'zone-warp').length, warpCount);
  assert.equal(q.zoneProgress.mission, null); assert.equal(room.zoneTrain ?? null, null);
  const peer = await b.next(m => m.type === 'state' && m.time === time());
  const publicPlayer = peer.players.find(value => value.id === p.id);
  assert.deepEqual({ x: publicPlayer.x, y: publicPlayer.y, z: publicPlayer.z }, checkpoint); assert.equal(publicPlayer.action, null);
  a.send({ type: 'move', ...checkpoint, x: checkpoint.x + .1, yaw: 0, moving: true, mode: 'walk', travelEpoch: oldEpoch }); await flush(a);
  assert.equal(p.x, checkpoint.x, 'stale pre-exit movement must be ignored');
  await advance(time() + .1);
  a.send({ type: 'move', ...checkpoint, x: checkpoint.x + .1, yaw: 0, moving: true, mode: 'walk', travelEpoch: warp.travelEpoch }); await flush(a);
  assert.equal(p.x, checkpoint.x + .1, 'normal checked walking resumes immediately');
});
