import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createParkServer } from '../server.mjs';
import { canUseBroomAt, resolveBroomStep } from '../src/broom-rules.js';

function connect(app, name) {
  const ws = new WebSocket(app.url.replace('http:', 'ws:') + '/ws?room=BROOM-MOTION&name=' + name), queue = [], waits = [], events = [];
  ws.on('message', raw => {
    const m = JSON.parse(raw); events.push(m); const i = waits.findIndex(w => w.test(m));
    if (i < 0) queue.push(m); else { const [w] = waits.splice(i, 1); clearTimeout(w.timer); w.resolve(m); }
  });
  return { events, send: data => ws.send(JSON.stringify(data)), next(test) {
    const i = queue.findIndex(test); if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
    return new Promise((resolve, reject) => { const w = { test, resolve, timer: setTimeout(() => { waits.splice(waits.indexOf(w), 1); reject(Error('Broom transition response timeout: ' + test)); }, 2000) }; waits.push(w); });
  } };
}

async function fixture(t) {
  let now = Date.parse('2026-11-12T12:00:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const a = connect(app, 'Rider'), wa = await a.next(m => m.type === 'welcome'), b = connect(app, 'Peer'); await b.next(m => m.type === 'welcome');
  const room = app.rooms.get('BROOM-MOTION'), p = room.players.get(wa.id);
  const flush = async (client = a) => { client.send({ type: 'ping' }); await client.next(m => m.type === 'pong' && m.time === now / 1000); };
  const advance = async seconds => { now = seconds * 1000; await flush(); };
  const move = async (x, y, z = p.z) => { a.send({ type: 'move', mode: 'fly', x, y, z, yaw: .3, moving: true }); await flush(); };
  const begin = async mode => { a.send({ type: 'mode', mode, ...(mode === 'fly' ? { flightType: 'broom' } : {}) }); const reply = await a.next(m => m.type === 'error' || m.type === 'action' && m.id === p.id && m.action?.kind === (mode === 'fly' ? 'broom-takeoff' : 'broom-land')); assert.equal(reply.type, 'action', JSON.stringify(reply)); return reply.action; };
  return { a, b, p, begin, advance, move, flush, time: () => now / 1000 };
}

test('takeoff keeps its mounting windup, permits real XZ movement during lift, then preserves manual Y/XZ through recovery and completion', async t => {
  const { a, b, p, begin, advance, move } = await fixture(t);
  const origin = { x: p.x, y: p.y, z: p.z }, action = await begin('fly');
  await advance(action.effectAt - .1); await move(origin.x + 1, 25);
  assert.equal(p.x, origin.x); assert.equal(p.y, origin.y); assert.equal(p.mode, 'walk');
  await advance(action.effectAt + .4); const liftY = p.y, previousMoveAt = p.lastMove;
  assert.ok(liftY > 0 && liftY < 2.5); assert.equal(p.mode, 'fly');
  assert.equal(previousMoveAt, action.startAt * 1000, 'automatic ticks do not reset the horizontal speed clock');
  await move(origin.x + 1, 25);
  assert.equal(p.x, origin.x + 1); assert.equal(p.y, liftY, 'client cannot overwrite scripted lift height');
  await advance(action.effectAt + .6); assert.equal(p.x, origin.x + 1); assert.ok(p.y > liftY);
  await advance(action.recoverAt); assert.equal(p.y, 2.5);
  await advance(action.recoverAt + .09); await move(origin.x + 1.6, 3.1);
  assert.equal(p.x, origin.x + 1.6); assert.equal(p.y, 3.1, 'manual vertical control resumes after automatic lift');
  await advance(action.endAt + .05);
  assert.equal(p.x, origin.x + 1.6); assert.equal(p.y, 3.1); assert.equal(p.action, null);
  assert.equal(p.flightType, 'broom'); assert.equal(p.mode, 'fly');
  const complete = await a.next(m => m.type === 'mode' && m.reason === 'broom-takeoff-complete');
  assert.equal(complete.position.x, origin.x + 1.6); assert.equal(complete.position.y, 3.1);
  const peer = await b.next(m => m.type === 'state' && m.players.some(v => v.id === p.id && v.action === null && Math.abs(v.y - 3.1) < 1e-6));
  assert.equal(peer.players.find(v => v.id === p.id).x, origin.x + 1.6);
});

test('landing accepts a safe slow XZ correction during its Y descent, locks ground stowing and never snaps back to departure XZ', async t => {
  const { a, p, begin, advance, move } = await fixture(t);
  Object.assign(p, { x: 4, y: 12, z: 78, mode: 'fly', flightType: 'broom' }); p.modeHistory.current = 'fly';
  const action = await begin('walk'); assert.equal(action.effectAt - action.startAt, 3);
  await advance(action.startAt + .5); const descentY = p.y;
  await move(4.6, 0); assert.equal(p.x, 4.6); assert.equal(p.y, descentY); assert.equal(p.mode, 'fly');
  await advance(action.startAt + 1); assert.equal(p.x, 4.6); assert.ok(p.y < descentY && p.y > 0);
  await advance(action.effectAt); assert.equal(p.x, 4.6); assert.equal(p.y, 0); assert.equal(p.mode, 'walk');
  await move(6, 0); assert.equal(p.x, 4.6, 'touchdown/stowing is locked instead of restarting flight');
  await advance(action.endAt); assert.equal(p.x, 4.6); assert.equal(p.y, 0); assert.equal(p.action, null); assert.equal(p.flightType, null);
  const complete = await a.next(m => m.type === 'mode' && m.reason === 'broom-land-complete'); assert.equal(complete.position.x, 4.6);
});

test('descent corrections reject lake water and covered landing paths; both endpoints being outdoors does not authorize crossing a roof', async t => {
  const { a, p, begin, advance, move, flush, time } = await fixture(t);
  Object.assign(p, { x: 13.6, y: 10, z: 7, mode: 'fly', flightType: 'broom' }); p.modeHistory.current = 'fly';
  const lakeLanding = await begin('walk'); await advance(lakeLanding.startAt + .4);
  const beforeLake = { x: p.x, y: p.y, z: p.z };
  await move(12.9, 0); assert.equal((await a.next(m => m.type === 'error')).code, 'BROOM_LANDING');
  assert.deepEqual({ x: p.x, y: p.y, z: p.z }, beforeLake, 'water correction changes neither XZ nor the scheduled height');
  await advance(lakeLanding.endAt); assert.equal(p.x, 13.6); assert.equal(p.y, 0);
  Object.assign(p, { x: 3, y: 10, z: -117.2, mode: 'fly', flightType: 'broom' }); p.modeHistory.current = 'fly';
  const ground = { x: 3, y: 0, z: -117.2 };
  assert.equal(canUseBroomAt(p), true); assert.equal(canUseBroomAt(ground), true);
  assert.equal(resolveBroomStep(p, ground).blocked, true, 'thin station roof lies between the valid endpoints');
  a.send({ type: 'mode', mode: 'walk' }); assert.equal((await a.next(m => m.type === 'error')).code, 'BROOM_INDOORS'); assert.equal(p.y, 10); assert.equal(p.action, null);
  Object.assign(p, { x: -9, y: 10, z: -115.8 });
  const roofLanding = await begin('walk'); await advance(roofLanding.startAt + .4);
  const beforeRoof = { x: p.x, y: p.y, z: p.z };
  await move(-9, 0, -116.7); assert.equal((await a.next(m => m.type === 'error')).code, 'BROOM_LANDING');
  assert.deepEqual({ x: p.x, y: p.y, z: p.z }, beforeRoof, 'horizontal correction cannot select a roof-obstructed future descent');
  await advance(roofLanding.endAt); assert.equal(p.z, -115.8); assert.equal(p.y, 0);
  // Ordinary flight still keeps the existing 14 m/s combined speed ceiling.
  Object.assign(p, { x: 4, y: 5, z: 78, mode: 'fly', flightType: 'broom', lastMove: time() * 1000 });
  await advance(time() + .1); await move(5, 6);
  assert.ok(Math.hypot(p.x - 4, p.y - 5) <= 1.40001); assert.ok(p.x > 4.9 && p.y > 5.9);
  await flush(); assert.equal(p.action, null);
});
