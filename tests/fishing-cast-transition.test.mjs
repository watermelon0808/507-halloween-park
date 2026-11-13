import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { WebSocket } from 'ws';
import { createAdventureClient, createElementFocus, bindElementButtonInterceptors } from '../src/adventure-client.js';
import { createAction } from '../src/action-rules.js';
import { getLookDirection } from '../src/element-aim.js';
import { SITES } from '../src/adventure-rules.js';
import { createParkServer } from '../server.mjs';

class Element {
  constructor() { this.listeners = []; this.children = []; this.style = {}; this.disabled = false; this.open = false; this.classList = { toggle() {} }; }
  addEventListener(type, listener, capture) { this.listeners.push({ type, listener, capture }); }
  click() { if (this.disabled) return; let stopped = false; const event = { stopImmediatePropagation() { stopped = true; } }; for (const entry of this.listeners.filter(entry => entry.type === 'click' && entry.capture)) { entry.listener(event); if (stopped) return; } this.onclick?.(event); }
  close() { this.open = false; }
  removeAttribute(name) { delete this[name]; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren() { this.children = []; }
}
function clientFixture(t) {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const nodes = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => [id, new Element()]));
  const doc = { getElementById: id => nodes.get(id), createElement: () => new Element(), pointerLockElement: null };
  globalThis.document = doc;
  const state = { myId: 'p', player: { position: new THREE.Vector3(SITES.fishing.x, 0, SITES.fishing.z), mode: 'walk' }, selfState: { action: null, fishing: { id: 'rod', castAt: 99, releaseAt: 99.5, biteAt: 105, escapeAt: 106 }, elementReadyAt: {} }, dayMode: 'night', time: 100, yaw: 0, pitch: 0 };
  const sent = [], toasts = [], focused = [], held = new Set(['KeyW']);
  const canvas = { focus: options => { focused.push(options); doc.activeElement = canvas; }, requestPointerLock() { doc.pointerLockElement = canvas; return Promise.resolve(); } };
  const focusAim = createElementFocus(canvas, doc);
  const scene=new THREE.Scene(),client = createAdventureClient({ scene, getState: () => state, send: message => sent.push(message), toast: message => toasts.push(message), onAimRequested: focusAim });
  let disposed = false;
  const cleanup = () => { if (disposed) return; disposed = true; globalThis.document = doc; client.dispose(); if (before) Object.defineProperty(globalThis, 'document', before); else delete globalThis.document; };
  t.after(cleanup);
  const frame = time => { state.time = time; client.afterPose(1 / 60, time); };
  return { client, scene, state, sent, nodes, canvas, doc, focusAim, focused, held, frame, toasts, cleanup };
}

test('walking into water and ordinary collision corrections retain a live stream, while true relocations still cancel it',t=>{
  for(const mode of [{mode:'swim'},{mode:'walk',reason:'zone-blocked'},{mode:'fly',reason:'broom-blocked'}]){
    const f=clientFixture(t);f.state.selfState.fishing=null;f.state.selfState.travelEpoch=2;
    const action=createAction('element-lightning',100,{id:'live',aimSeq:0,direction:{x:0,y:0,z:-1}});f.state.selfState.action=action;
    f.client.handle({type:'element',id:'p',actionId:action.id,element:'lightning',position:{x:0,y:1,z:0},direction:action.direction,startAt:action.effectAt,until:action.recoverAt});
    f.frame(action.effectAt+.1);const stream=f.scene.getObjectByName('element-effect');assert.equal(stream.visible,true);
    f.client.handle({type:'mode',travelEpoch:2,...mode});f.frame(action.effectAt+.2);assert.equal(stream.visible,true,mode.mode+' retains ongoing effect');
    f.client.handle({type:'mode',mode:'walk',reason:'zone-checkpoint',travelEpoch:3});f.frame(action.effectAt+.3);assert.equal(stream.visible,false,'checkpoint relocation cancels');f.cleanup();
  }
});

test('waiting anglers request one real stow, can change the queued element, and cast with the latest aim only after the complete stow recovery', t => {
  const f = clientFixture(t);
  f.client.command('KeyZ');
  assert.deepEqual(f.sent, [{ type: 'fishing', action: 'cancel' }]); assert.equal(f.doc.activeElement, f.canvas);
  for (let i = 1; i <= 6; i++) f.frame(100 + i / 60);
  f.client.command('KeyX'); f.nodes.get('element-lightning').click();
  assert.equal(f.sent.length, 1, 'repeated inputs update intent without restarting the rod animation');
  const stow = createAction('fishing-stow', 100.2, { id: 'stow' });
  f.state.selfState.fishing = null; f.state.selfState.action = stow;
  f.state.time = 100.3; f.client.update(.016, 100.3, {});
  assert.equal(f.nodes.get('element-water').disabled, false, 'a button can still change the queued element during stowing');
  f.nodes.get('element-water').click(); const focuses = f.focused.length;
  f.state.yaw = .7; f.state.pitch = .3;
  f.frame(stow.effectAt); f.frame(stow.endAt - .001);
  assert.equal(f.sent.length, 1, 'the release and recovery of stowing cannot be skipped');
  f.frame(stow.endAt);
  assert.deepEqual(f.sent[1], { type: 'element', element: 'water', direction: getLookDirection(.7, .3) });
  assert.equal(f.focused.length, focuses, 'the asynchronous release does not request a fresh pointer lock');
  f.frame(stow.endAt + .01); assert.equal(f.sent.length, 2); assert.deepEqual([...f.held], ['KeyW']);
});

test('the queue cannot escape a missing stow acknowledgement, forced travel, cancellation, modal, expiry or disconnect reset', t => {
  for (const stop of ['teleport', 'cancel', 'modal', 'expired', 'reset']) {
    const f = clientFixture(t); f.client.command('KeyZ');
    for (let i = 1; i <= 5; i++) f.frame(100 + i * .05);
    assert.equal(f.sent.length, 1, 'waiting for the server never resends fishing cancel');
    if (stop === 'teleport') f.client.handle({ type: 'teleport' });
    if (stop === 'cancel') f.client.handle({ type: 'action', id: 'p', action: null, actionId: 'stow', reason: 'teleport' });
    if (stop === 'modal') { f.state.inputBlocked = true; f.frame(100.3); f.state.inputBlocked = false; }
    if (stop === 'expired') f.frame(109);
    if (stop === 'reset') f.client.reset();
    f.state.selfState.fishing = null; f.state.selfState.action = null; f.frame(110);
    assert.equal(f.sent.filter(message => message.type === 'element').length, 0, stop);
    f.cleanup();
  }
});

test('altar button interception and ordinary button casting share real focus behavior without consuming held movement or double casting', t => {
  const f = clientFixture(t); f.state.selfState.fishing = null;
  const questKeys = [];
  bindElementButtonInterceptors({ getButton: id => f.nodes.get('element-' + id), command: key => { questKeys.push(key); return key === 'KeyZ'; }, focusAim: f.focusAim });
  f.nodes.get('element-fire').click(); assert.equal(f.sent.length, 0, 'handled altar action does not also dispatch the ordinary spell');
  assert.equal(f.focused.length, 1); assert.equal(f.doc.activeElement, f.canvas);
  f.nodes.get('element-water').click(); assert.deepEqual(questKeys, ['KeyZ', 'KeyX']);
  assert.equal(f.focused.length, 2); assert.equal(f.sent.length, 1); assert.equal(f.sent[0].element, 'water');
  assert.deepEqual([...f.held], ['KeyW']);
  f.doc.pointerLockElement = null; f.canvas.requestPointerLock = () => { throw Error('not permitted'); };
  assert.doesNotThrow(() => f.nodes.get('element-lightning').click()); assert.equal(f.sent.at(-1).element, 'lightning', 'pointer-lock failure does not cancel a valid spell');
});

function connect(app) {
  const ws = new WebSocket(app.url.replace('http:', 'ws:') + '/ws?room=RODCAST&name=Angler'), queue = [], waits = [], events = [];
  ws.on('message', raw => { const message = JSON.parse(raw); events.push(message); const index = waits.findIndex(wait => wait.test(message)); if (index < 0) queue.push(message); else { const [wait] = waits.splice(index, 1); clearTimeout(wait.timer); wait.resolve(message); } });
  return { events, send: message => ws.send(JSON.stringify(message)), next(test) { const index = queue.findIndex(test); if (index >= 0) return Promise.resolve(queue.splice(index, 1)[0]); return new Promise((resolve, reject) => { const wait = { test, resolve, timer: setTimeout(() => { waits.splice(waits.indexOf(wait), 1); reject(Error('Rod/cast response timeout')); }, 2000) }; waits.push(wait); }); } };
}
test('authority rejects a spell while holding a rod and throughout stowing, then starts a fresh visible spell after recovery', async t => {
  let now = Date.parse('2026-11-12T21:00:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const peer = connect(app), welcome = await peer.next(message => message.type === 'welcome'), p = app.rooms.get('RODCAST').players.get(welcome.id);
  Object.assign(p, SITES.fishing);
  const advance = async time => { now = time * 1000; peer.send({ type: 'ping' }); await peer.next(message => message.type === 'pong' && message.time === now / 1000); };
  peer.send({ type: 'fishing', action: 'cast' }); const cast = (await peer.next(message => message.type === 'action' && message.action?.kind === 'fishing-cast')).action;
  await advance(cast.endAt); assert.ok(p.fishing); const ready = p.elementReadyAt.fire;
  peer.send({ type: 'element', element: 'fire', direction: { x: 0, y: 0, z: -1 } });
  assert.equal((await peer.next(message => message.type === 'error')).code, 'FISHING_ACTIVE'); assert.equal(p.action, null); assert.equal(p.elementReadyAt.fire, ready);
  peer.send({ type: 'fishing', action: 'cancel' }); const stow = (await peer.next(message => message.type === 'action' && message.action?.kind === 'fishing-stow')).action;
  assert.equal(p.fishing, null); assert.ok(Math.abs(stow.endAt - stow.startAt - .65) < 1e-6);
  await advance(stow.endAt - .001); peer.send({ type: 'element', element: 'fire', direction: { x: 0, y: 0, z: -1 } });
  assert.equal((await peer.next(message => message.type === 'error')).code, 'ACTION_BUSY');
  await advance(stow.endAt); peer.send({ type: 'element', element: 'fire', direction: { x: 1, y: 0, z: 0 } });
  const spell = (await peer.next(message => message.type === 'action' && message.action?.kind === 'element-fire')).action;
  assert.ok(spell.startAt >= stow.endAt); assert.ok(spell.effectAt > spell.startAt);
  assert.equal(peer.events.some(message => message.type === 'element'), false, 'casting still requires its own preparation');
  await advance(spell.effectAt); assert.equal((await peer.next(message => message.type === 'element')).actionId, spell.id);
});
