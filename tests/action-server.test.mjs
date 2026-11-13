import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createParkServer } from '../server.mjs';
import { SITES, DIVE_SPAWN } from '../src/adventure-rules.js';
import { RELIC, RELIC_CLUES } from '../src/relic-rules.js';

function connect(app, name) {
  const ws = new WebSocket(app.url.replace('http:', 'ws:') + '/ws?room=ACTIONS&name=' + name), queue = [], waits = [], events = [];
  ws.on('message', raw => {
    const msg = JSON.parse(raw); events.push(msg);
    const index = waits.findIndex(w => w.predicate(msg));
    if (index < 0) queue.push(msg); else { const [w] = waits.splice(index, 1); clearTimeout(w.timer); w.resolve(msg); }
  });
  return { events, send: msg => ws.send(JSON.stringify(msg)), next(predicate) {
    const index = queue.findIndex(predicate); if (index >= 0) return Promise.resolve(queue.splice(index, 1)[0]);
    return new Promise((resolve, reject) => { const w = { predicate, resolve, timer: setTimeout(() => { waits.splice(waits.indexOf(w), 1); reject(Error('Timed action response timeout')); }, 2000) }; waits.push(w); });
  }, close: () => new Promise(resolve => { if (ws.readyState === WebSocket.CLOSED) return resolve(); ws.once('close', resolve); ws.close(); }) };
}
async function fixture(t) {
  let now = Date.parse('2026-11-12T21:00:00+08:00');
  const app = await createParkServer({ port: 0, now: () => now }); t.after(() => app.close());
  const a = connect(app, 'Actor'), wa = await a.next(m => m.type === 'welcome');
  const b = connect(app, 'Peer'), wb = await b.next(m => m.type === 'welcome');
  const room = app.rooms.get('ACTIONS'), p = room.players.get(wa.id), q = room.players.get(wb.id);
  const flush = async client => { client.send({ type: 'ping' }); await client.next(m => m.type === 'pong' && m.time === now / 1000); };
  return { a, b, p, q, room, app, advance: async seconds => { now = seconds * 1000; await flush(a); }, time: () => now / 1000, flush };
}

test('element and giant effects are delayed, peers share one clock, mutual locks and teleport cancellation are authoritative', async t => {
  const { a, b, p, advance, time, flush } = await fixture(t);
  a.send({ type: 'element', element: 'fire', direction: { x: 0, y: 0, z: -1 } });
  const action = (await a.next(m => m.type === 'action' && m.action?.kind === 'element-fire')).action;
  assert.deepEqual((await b.next(m => m.type === 'action' && m.id === p.id && m.action?.id === action.id)).action, action);
  assert.equal(b.events.some(m => m.type === 'element'), false);
  a.send({ type: 'ability', ability: 'giant' }); assert.equal((await a.next(m => m.type === 'error')).code, 'ACTION_BUSY');
  const initial = { x: p.x, y: p.y, z: p.z };
  a.send({ type: 'move', x: p.x + 5, y: p.y, z: p.z, yaw: 0, mode: 'walk' }); await flush(a);
  assert.ok(p.x>initial.x,'element anticipation keeps validated movement active');
  await advance(action.effectAt - .001); assert.equal(b.events.some(m => m.type === 'element'), false);
  await advance(action.effectAt); const effect = await b.next(m => m.type === 'element'); assert.equal(effect.startAt, action.effectAt);
  await advance(action.endAt);
  a.send({ type: 'ability', ability: 'giant' }); const giant = (await a.next(m => m.type === 'action' && m.action?.kind === 'giant')).action;
  assert.equal(p.giantUntil, 0); await advance(giant.effectAt); assert.equal(p.giantUntil, giant.effectAt + 10);
  assert.equal((await b.next(m => m.type === 'ability')).until, giant.effectAt + 10);
  await advance(giant.endAt);
  a.send({ type: 'element', element: 'water', direction: { x: 0, y: 0, z: -1 } });
  const water = (await a.next(m => m.type === 'action' && m.action?.kind === 'element-water')).action;
  a.send({ type: 'teleport', destination: 'home:home', requestId: 1 }); await a.next(m => m.type === 'teleport');
  await advance(water.endAt); assert.equal(b.events.some(m => m.type === 'element' && m.actionId === water.id), false);
  assert.equal(p.action, null); assert.equal(p.z, 78); assert.ok(time() >= water.endAt);
});

test('broom takeoff mounts before lift, descends gradually before stowing, and refuses unsafe water landing', async t => {
  const { a, p, advance, flush } = await fixture(t);
  a.send({ type: 'mode', mode: 'fly', flightType: 'broom' });
  const takeoff = (await a.next(m => m.type === 'action' && m.action?.kind === 'broom-takeoff')).action;
  assert.equal(p.mode, 'walk'); assert.equal(p.y, 0);
  await advance(takeoff.effectAt - .01); assert.equal(p.mode, 'walk'); assert.equal(p.y, 0);
  await advance(takeoff.effectAt + .4); assert.equal(p.mode, 'fly'); assert.ok(p.y > 0 && p.y < 2.5);
  await advance(takeoff.endAt); assert.equal(p.y, 2.5); assert.equal(p.flightType, 'broom');
  Object.assign(p, { x: 0, z: 7, y: 20 });
  a.send({ type: 'mode', mode: 'walk' }); assert.equal((await a.next(m => m.type === 'error')).code, 'BROOM_LANDING');
  Object.assign(p, { x: 4, z: 78 }); a.send({ type: 'mode', mode: 'walk' });
  const land = (await a.next(m => m.type === 'action' && m.action?.kind === 'broom-land')).action;
  assert.equal(p.y, 20); assert.equal(p.mode, 'fly'); assert.ok(land.effectAt - land.startAt >= 5);
  await advance((land.startAt + land.effectAt) / 2); assert.equal(p.y, 10); assert.equal(p.mode, 'fly');
  a.send({ type: 'move', x: p.x, y: 0, z: p.z, yaw: 0, mode: 'walk' }); await flush(a); assert.equal(p.y, 10);
  await advance(land.effectAt); assert.equal(p.y, 0); assert.equal(p.mode, 'walk'); assert.ok(p.action, 'stowing continues after touchdown');
  await advance(land.endAt); assert.equal(p.action, null); assert.equal(p.flightType, null);
});

test('cast origin is fixed, reel judges receipt window and stores the fish after its visible emergence', async t => {
  const { a, b, p, q, advance, flush } = await fixture(t);
  Object.assign(p, SITES.fishing); Object.assign(q, SITES.fishing);
  a.send({ type: 'fishing', action: 'cast' });
  const cast = (await a.next(m => m.type === 'action' && m.action?.kind === 'fishing-cast')).action;
  const session = (await a.next(m => m.type === 'fishing' && m.fishing)).fishing;
  assert.equal(session.releaseAt - session.castAt, .5); assert.ok(Math.abs(session.biteAt - session.releaseAt - 3.55) < 1e-6);
  assert.deepEqual(session.origin, { x: SITES.fishing.x, y: 0, z: SITES.fishing.z }); assert.equal(p.fishBag.perch, undefined);
  await advance(session.escapeAt - .01); a.send({ type: 'fishing', action: 'reel' });
  const reel = (await a.next(m => m.type === 'action' && m.action?.kind === 'fishing-reel')).action;
  assert.equal(Object.values(p.fishBag).length, 0);
  await advance(reel.effectAt); const emerging = await b.next(m => m.type === 'catch' && m.phase === 'emerge');
  assert.equal(emerging.startAt, reel.effectAt); assert.equal(Object.values(p.fishBag).length, 0);
  await advance(reel.endAt); const stored = await a.next(m => m.type === 'catch' && m.phase === 'stored');
  assert.equal(stored.total, 1); assert.equal(p.fishBag[stored.fish.id], 1); assert.ok(reel.effectAt > session.escapeAt, 'successful verdict survives the windup crossing escapeAt');
  await flush(b); assert.equal(b.events.some(m => m.type === 'catch' && m.phase === 'stored'), false);
});

test('jump waits for its crouch and dive entry interpolates instead of moving at request time', async t => {
  const { a, p, advance } = await fixture(t);
  a.send({ type: 'action', kind: 'jump' }); const jump = (await a.next(m => m.type === 'action' && m.action?.kind === 'jump')).action;
  assert.ok(Math.abs(jump.effectAt - jump.startAt - .12) < 1e-6);
  await advance(jump.effectAt); assert.equal((await a.next(m => m.type === 'action-effect')).kind, 'jump');
  await advance(jump.endAt); Object.assign(p, { ...SITES.diving, mode: 'walk' });
  a.send({ type: 'mode', mode: 'dive' }); const dive = (await a.next(m => m.type === 'action' && m.action?.kind === 'dive-enter')).action;
  assert.deepEqual({ x: p.x, y: p.y, z: p.z }, { x: SITES.diving.x, y: 0, z: SITES.diving.z });
  await advance(dive.endAt); assert.equal(p.mode, 'dive'); assert.deepEqual({ x: p.x, y: p.y, z: p.z }, DIVE_SPAWN);
});

test('waiting anglers must stow before jumping, and a late reel has a visible failed recovery without a reward', async t => {
  const { a, p, advance } = await fixture(t); Object.assign(p, SITES.fishing);
  a.send({ type: 'fishing', action: 'cast' });
  const cast = (await a.next(m => m.type === 'action' && m.action?.kind === 'fishing-cast')).action;
  const session = (await a.next(m => m.type === 'fishing' && m.fishing)).fishing;
  await advance(cast.endAt);
  a.send({ type: 'action', kind: 'jump' }); assert.equal((await a.next(m => m.type === 'error')).code, 'FISHING_ACTIVE');
  await advance(session.escapeAt + .01); a.send({ type: 'fishing', action: 'reel' });
  const reel = (await a.next(m => m.type === 'action' && m.action?.kind === 'fishing-reel')).action;
  assert.equal(p.fishing, null); assert.equal(a.events.some(m => m.type === 'error' && m.code === 'FISH_ESCAPED'), false);
  await advance(reel.endAt); assert.equal((await a.next(m => m.type === 'error')).code, 'FISH_ESCAPED'); assert.deepEqual(p.fishBag, {});
  a.send({ type: 'fishing', action: 'cast' }); const nextCast = (await a.next(m => m.type === 'action' && m.action?.kind === 'fishing-cast')).action;
  a.send({ type: 'fishing', action: 'cancel' }); const stow = (await a.next(m => m.type === 'action' && m.action?.kind === 'fishing-stow')).action;
  assert.equal(p.fishing, null); assert.ok(Math.abs(stow.endAt - stow.startAt - .65) < 1e-6);
  await advance(stow.endAt); assert.equal(p.action, null); assert.deepEqual(p.fishBag, {});
  assert.equal(a.events.some(m => m.type === 'catch' && m.actionId === nextCast.id), false);
});

test('contact and strike use correlated delayed releases, reject overlap and replay, and disappear safely on travel', async t => {
  const { a, b, p, advance } = await fixture(t);
  a.send({ type: 'action', kind: 'contact', requestId: 1, direction: { x: 3, y: 0, z: 4 } });
  const contact = (await a.next(m => m.type === 'action' && m.action?.requestId === 1)).action;
  assert.equal(contact.kind, 'contact'); assert.deepEqual(contact.direction, { x: .6, y: 0, z: .8 });
  assert.equal(b.events.some(m => m.type === 'action-effect' && m.requestId === 1), false);
  a.send({ type: 'action', kind: 'strike', requestId: 2 }); const busy = await a.next(m => m.type === 'error'); assert.equal(busy.code, 'ACTION_BUSY'); assert.equal(busy.requestId, 2);
  await advance(contact.effectAt - .001); assert.equal(b.events.some(m => m.type === 'action-effect' && m.requestId === 1), false);
  await advance(contact.effectAt); const released = await b.next(m => m.type === 'action-effect' && m.requestId === 1); assert.equal(released.time, contact.effectAt);
  await advance(contact.endAt); a.send({ type: 'action', kind: 'contact', requestId: 1 }); assert.equal((await a.next(m => m.type === 'error')).code, 'BAD_ACTION_REQUEST');
  p.mode = 'swim'; a.send({ type: 'action', kind: 'contact', requestId: 2 }); const wet = await a.next(m => m.type === 'error'); assert.equal(wet.code, 'CONTACT_GROUND'); assert.equal(wet.requestId, 2);
  p.mode = 'walk'; p.y = 1; a.send({ type: 'action', kind: 'strike', requestId: 3 }); assert.equal((await a.next(m => m.type === 'error')).code, 'CONTACT_GROUND');
  p.y = 0; a.send({ type: 'action', kind: 'strike', requestId: 4 }); const strike = (await a.next(m => m.type === 'action' && m.action?.requestId === 4)).action;
  a.send({ type: 'teleport', destination: 'home:home', requestId: 1 }); await a.next(m => m.type === 'teleport');
  await advance(strike.endAt); assert.equal(b.events.some(m => m.type === 'action-effect' && m.requestId === 4), false); assert.equal(p.action, null);
});

test('relic E reaches only at contact time, exposes the real collector, and leaving cancels a pending pickup without changing teammates progress', async t => {
  const { a, b, p, q, room, advance } = await fixture(t);
  Object.assign(p, RELIC.entrance); Object.assign(q, RELIC.entrance);
  a.send({ type: 'relic', action: 'create' }); const lobby = await a.next(m => m.type === 'state' && m.relic?.status === 'lobby'), party = room.relicParties.get(lobby.relic.id);
  b.send({ type: 'relic', action: 'join', partyId: party.id }); await b.next(m => m.type === 'state' && m.relic?.members.length === 2);
  a.send({ type: 'relic', action: 'start' }); await a.next(m => m.type === 'state' && m.relic?.status === 'active');
  Object.assign(p, RELIC_CLUES[0].position, { mode: 'dive' });
  a.send({ type: 'relic', action: 'interact', target: RELIC_CLUES[0].id });
  const touch = (await a.next(m => m.type === 'action' && m.action?.interactionTarget === RELIC_CLUES[0].id)).action;
  assert.equal(party.collected.size, 0); await advance(touch.effectAt - .001); assert.equal(party.collected.size, 0);
  await advance(touch.effectAt); assert.equal(party.collected.has(RELIC_CLUES[0].id), true);
  const state = await b.next(m => m.type === 'state' && m.relic?.lastInteraction?.target === RELIC_CLUES[0].id);
  assert.deepEqual(state.relic.lastInteraction, { target: RELIC_CLUES[0].id, actorId: p.id, position: RELIC_CLUES[0].position, at: touch.effectAt });
  await advance(touch.endAt); Object.assign(p, RELIC_CLUES[1].position);
  a.send({ type: 'relic', action: 'interact', target: RELIC_CLUES[1].id }); const cancelled = (await a.next(m => m.type === 'action' && m.action?.interactionTarget === RELIC_CLUES[1].id)).action;
  a.send({ type: 'relic', action: 'leave' }); await a.next(m => m.type === 'mode' && m.reason === 'relic-exit');
  await advance(cancelled.endAt); assert.equal(party.collected.size, 1); assert.equal(party.members.size, 1); assert.equal(party.members.has(q.id), true);
});
