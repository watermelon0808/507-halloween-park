import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createParkServer } from '../server.mjs';
import { ACTION_DEFS } from '../src/action-rules.js';
import { WORLD_ZONE_MISSIONS, ZONE_NPCS } from '../src/world-zone-rules.js';

function connect(app, room, name) {
  const ws = new WebSocket(app.url.replace('http:', 'ws:') + `/ws?room=${room}&name=${name}`), queue = [], waits = [];
  ws.on('message', raw => {
    const m = JSON.parse(raw), i = waits.findIndex(w => w.test(m));
    if (i < 0) queue.push(m); else { const [w] = waits.splice(i, 1); clearTimeout(w.timer); w.resolve(m); }
  });
  return { send: m => ws.send(JSON.stringify(m)), next(test) {
    const i = queue.findIndex(test); if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
    return new Promise((resolve, reject) => { const w = { test, resolve, timer: setTimeout(() => { waits.splice(waits.indexOf(w), 1); reject(Error('Pool response timeout: ' + test)); }, 2000) }; waits.push(w); });
  } };
}

for (const id of ['trial', 'expedition']) test(`${id} runs all physical stages over WebSocket, keeps delay/distance authority and private progress, and exits without granting permanent daytime magic`, async t => {
  let now = Date.parse('2026-11-12T12:00:00+08:00'), requestId = 0;
  const roomId = `POOL-${id.toUpperCase()}`, app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const a = connect(app, roomId, 'Actor'), wa = await a.next(m => m.type === 'welcome'), b = connect(app, roomId, 'Peer'); await b.next(m => m.type === 'welcome');
  const room = app.rooms.get(roomId), p = room.players.get(wa.id), definition = WORLD_ZONE_MISSIONS[id];
  const time = () => now / 1000;
  const advance = async next => { now = next * 1000; a.send({ type: 'ping' }); await a.next(m => m.type === 'pong' && m.time === now / 1000); };
  const beginCommand = async data => {
    const request = ++requestId; a.send({ type: 'zone', ...data, requestId: request });
    return (await a.next(m => m.type === 'action' && m.id === p.id && m.action?.requestId === request)).action;
  };
  const interact = async target => {
    Object.assign(p, target.position, { mode: 'walk' });
    const action = await beginCommand({ action: 'interact', target: target.id }), before = p.zoneProgress.mission.completed.length;
    await advance(action.effectAt - .001); assert.equal(p.zoneProgress.mission.completed.length, before);
    await advance(action.endAt); return action;
  };
  Object.assign(p, ZONE_NPCS.find(npc => npc.zoneId === id).position);
  const accept = await beginCommand({ action: 'start', zoneId: id });
  assert.equal(p.zoneProgress.mission, null); await advance(accept.effectAt - .001); assert.equal(p.zoneProgress.mission, null);
  await advance(accept.endAt); const mission = p.zoneProgress.mission;
  assert.equal(mission.id, id); assert.equal(mission.status, 'active'); assert.equal(room.dayMode, 'day');
  const first = definition.targets[0], remote = await beginCommand({ action: 'interact', target: first.id });
  await advance(remote.endAt); assert.equal((await a.next(m => m.type === 'error')).code, 'ZONE_TARGET_TOO_FAR'); assert.equal(mission.completed.length, 0);
  await interact(first); assert.equal(mission.phase, 1); assert.equal(mission.notes.length, 1);

  const spellTargets = definition.targets.filter(target => target.kind === 'element');
  if (!definition.ordered) spellTargets.reverse();
  for (const target of spellTargets) {
    Object.assign(p, target.position, { z: target.position.z + 3, mode: 'walk' });
    const wrong = target.element === 'fire' ? 'water' : 'fire';
    for (const element of [wrong, target.element]) {
      await advance(Math.max(time(), p.elementReadyAt[element] || 0) + .01);
      const before = mission.completed.length;
      a.send({ type: 'element', element, direction: { x: 0, y: .05, z: -1 } });
      const action = (await a.next(m => m.type === 'action' && m.id === p.id && m.action?.kind === `element-${element}`)).action;
      await advance(action.effectAt - .001); assert.equal(mission.completed.length, before);
      await advance(action.endAt); assert.equal(mission.completed.length, before + Number(element === target.element));
    }
  }
  const wheel = definition.targets.find(target => target.kind === 'timing');
  Object.assign(p, wheel.position, { mode: 'walk' });
  const alignEffect = async progress => {
    const base = mission.stageStartedAt + (Math.ceil((time() + ACTION_DEFS.contact.windup - mission.stageStartedAt) / wheel.period) + 1) * wheel.period;
    await advance(base + wheel.period * progress - ACTION_DEFS.contact.windup);
  };
  await alignEffect(.1); const missed = await beginCommand({ action: 'interact', target: wheel.id });
  await advance(missed.endAt); assert.equal((await a.next(m => m.type === 'error')).code, 'ZONE_TIMING'); assert.equal(mission.completed.includes(wheel.id), false);
  await alignEffect(.6); await interact(wheel); assert.equal(mission.completed.includes(wheel.id), true);
  if (definition.targets.at(-1).kind === 'contact') await interact(definition.targets.at(-1));
  assert.equal(mission.status, 'complete'); assert.equal(mission.completed.length, 4); assert.ok(mission.reward.score > 0);
  const peer = await b.next(m => m.type === 'state' && m.time >= time() && m.players.some(other => other.id === p.id));
  assert.equal(peer.worldZone.mission, null); assert.deepEqual(peer.worldZone.completed, []);
  a.send({ type: 'zone', action: 'leave', requestId: ++requestId }); await a.next(m => m.type === 'world-result' && m.action === 'leave');
  assert.equal(p.zoneProgress.mission, null); assert.deepEqual(p.zoneProgress.completed, [id]);
  a.send({ type: 'element', element: 'water', direction: { x: 0, y: 0, z: -1 } });
  assert.equal((await a.next(m => m.type === 'error')).code, 'NIGHT_ONLY');
});
