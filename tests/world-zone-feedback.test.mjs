import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createAction } from '../src/action-rules.js';
import { WORLD_ZONE_MISSIONS, ZONE_NPCS } from '../src/world-zone-rules.js';
import { createWorldZoneClient } from '../src/world-zone-client.js';
import { createZonePresentation, missionPresentation, getMissionInteraction } from '../src/world-zone-presentation.js';

const mission = (id, extra = {}) => ({ id, status: 'active', attempt: 1, phase: 0, completed: [], objectiveTimes: {}, notes: [], health: 100, startedAt: 100, stageStartedAt: 100, recoveryUntil: 100, ...extra });
class Element {
  constructor(tag = 'div') { this.tagName = tag.toUpperCase(); this.children = []; this.dataset = {}; this.style = {}; this.attributes = {}; this.listeners = new Map(); this.hidden = false; this.open = false; this.writes = 0; }
  set textContent(value) { this.text = value; this.writes++; }
  get textContent() { return this.text || ''; }
  append(...nodes) { for (const node of nodes) { node.parentElement = this; this.children.push(node); } }
  replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(type, fn) { this.listeners.set(type, fn); }
  showModal() { this.open = true; }
  close() { this.open = false; }
  click() { if (!this.disabled) this.onclick?.(); }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(node => node !== this); }
  find(predicate) { return predicate(this) ? this : this.children.map(child => child.find(predicate)).find(Boolean); }
}
function fixture(t, id = 'sky') {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'document'), body = new Element(), head = new Element(), toolbar = new Element(); body.append(toolbar);
  const find = id => body.find(node => node.id === id) || head.find(node => node.id === id);
  globalThis.document = { body, head, createElement: tag => new Element(tag), getElementById: find, querySelector: () => toolbar };
  t.after(() => { if (before) Object.defineProperty(globalThis, 'document', before); else delete globalThis.document; });
  const host = ZONE_NPCS.find(npc => npc.zoneId === id), player = { position: new THREE.Vector3(...['x', 'y', 'z'].map(axis => host.position[axis])), mode: 'walk' };
  const s = { myId: 'p', player, selfState: {}, time: 100, yaw: 0, pitch: 0 }, sent = [], travel = [], feedback = [], result = [], toasts = [];
  let online = true;
  const client = createWorldZoneClient({ scene: new THREE.Scene(), getState: () => s, send: msg => { if (!online) return false; sent.push(msg); }, onTravel: key => travel.push(key), onFeedback: event => feedback.push(event), onComplete: item => result.push(item), toast: value => toasts.push(value) });
  client.handle({ type: 'welcome', id: 'p', worldZone: {} });
  t.after(() => client.dispose());
  const button = key => find('world-zone-dialog').find(node => node.dataset.zoneAction === key);
  return { client, s, sent, travel, feedback, result, find, button, toasts, setOnline: value => { online = value; } };
}

test('nine mission views expose real target names, progress and completion while E uses the same reach/mode/recovery constraints', () => {
  for (const [id, definition] of Object.entries(WORLD_ZONE_MISSIONS)) {
    const m = mission(id), first = definition.targets[0], player = { position: new THREE.Vector3(first.position.x, first.position.y, first.position.z), mode: first.requireMode || 'walk' };
    const view = missionPresentation(m, 101, player);
    assert.equal(view.target.id, first.id, id); assert.equal(view.total, definition.targets.length); assert.equal(view.completed, 0);
    const completed = missionPresentation({ ...m, status: 'complete', completed: definition.targets.map(target => target.id), completedAt: 130, reward: { title: `${id}纪念印章` } }, 131, player);
    assert.equal(completed.target, null); assert.equal(completed.interaction, null); assert.equal(completed.warning, ''); assert.match(completed.instruction, /纪念印章/);
  }
  const m = mission('ocean'), coral = WORLD_ZONE_MISSIONS.ocean.targets[1], player = { position: new THREE.Vector3(coral.position.x, coral.position.y, coral.position.z + 1), mode: 'walk' };
  assert.equal(getMissionInteraction(m, player, 101).target.id, coral.id, 'unordered samples select the nearby unfinished coral');
  assert.match(getMissionInteraction(m, player, 101).reason, /潜入海水/);
  player.mode = 'dive'; assert.equal(getMissionInteraction(m, player, 101).ready, true);
  player.action = createAction('contact', 101); assert.match(getMissionInteraction(m, player, 101.1).reason, /动作/);
  player.action = null; m.recoveryUntil = 102; assert.match(getMissionInteraction(m, player, 101.5).reason, /恢复/);
  player.position.set(0, 0, 78); assert.equal(getMissionInteraction(m, player, 103), null);
  assert.equal(missionPresentation(m, 103, player).state, 'outside');
});

test('timing feedback predicts the actual contact time instead of asking players to press on the current pointer', () => {
  const wheel = WORLD_ZONE_MISSIONS.ocean.targets.at(-1), m = mission('ocean', { phase: 1 });
  const time = m.stageStartedAt + wheel.period * .5 - .15;
  const player = { position: new THREE.Vector3(wheel.position.x, wheel.position.y, wheel.position.z), mode: 'walk' };
  const before = missionPresentation(m, time, player);
  assert.equal(before.timingOpen, false); assert.equal(before.timingContactOpen, true); assert.match(before.warning, /金色触碰/);
  player.action = createAction('contact', time - .2);
  const touching = missionPresentation(m, time, player);
  assert.ok(touching.timingContact < before.timingContact, 'an action already in progress uses its own remaining windup');
  assert.equal(touching.timingContactOpen, false); assert.equal(touching.interaction.ready, false);
});

test('the task dialog separates continue from restart, requires the actual NPC, and keeps return paths available during pending work', t => {
  const f = fixture(t); f.client.site('sky');
  assert.equal(f.button('start').disabled, false); f.button('start').click();
  assert.equal(f.sent[0].action, 'start'); assert.equal(f.button('start').disabled, true);
  f.button('home').click(); assert.deepEqual(f.travel, ['home:home']);
  f.client.handle({ type: 'world-result', requestId: f.sent[0].requestId, worldZone: { mission: mission('sky') } });
  f.client.site('sky'); assert.ok(f.button('continue')); assert.equal(f.button('start'), undefined);
  f.button('continue').click(); assert.equal(f.client.modal, false); assert.equal(f.sent.length, 1, 'continue never resets the authoritative mission');
  f.client.site('academy'); assert.equal(f.button('start').disabled, true, 'a new task cannot silently replace an active one');
  f.client.handle({ type: 'state', worldZone: { mission: null } }); f.client.site('academy');
  assert.equal(f.button('start').disabled, true, 'a remote task cannot be accepted without its NPC');
  f.client.site('sky'); f.button('start').click(); f.s.time = 113; f.client.update(.016, 113);
  assert.match(f.find('world-zone-request').textContent, /超时/); assert.equal(f.button('start').disabled, false);
  f.setOnline(false); f.button('start').click(); assert.match(f.find('world-zone-request').textContent, /连接/); assert.equal(f.button('start').disabled, false);
  let stopped = false, prevented = false;
  f.find('world-zone-dialog').listeners.get('keydown')({ code: 'Escape', stopPropagation() { stopped = true; }, preventDefault() { prevented = true; } });
  assert.ok(stopped && prevented); assert.equal(f.client.modal, false);
});

test('HUD progress and live feedback follow authoritative snapshots without replaying announcements or retaining a previous task error', t => {
  const f = fixture(t, 'ocean'), m = mission('ocean');
  const sample = WORLD_ZONE_MISSIONS.ocean.targets[0]; f.s.player.position.set(sample.position.x, sample.position.y, sample.position.z); f.s.player.mode = 'dive';
  const feedback = { id: 'sampled', playerId: 'p', kind: 'success', title: '目标完成', message: sample.name, startAt: 101 };
  m.completed.push(sample.id); m.feedback = feedback;
  f.client.handle({ type: 'state', worldZone: { mission: m } }); f.client.update(.016, 101);
  const notice = f.find('world-zone-feedback'), writes = notice.writes;
  assert.equal(f.find('world-zone-progress').value, 25, 'health at 100 is not mission progress');
  assert.match(f.find('world-zone-target').textContent, /珊瑚/);
  for (let i = 0; i < 5; i++) { f.client.handle({ type: 'state', worldZone: { mission: m } }); f.client.update(.016, 101 + i * .1); }
  assert.equal(notice.writes, writes); assert.equal(f.feedback.length, 1, 'aria status changes only for a new feedback event');
  f.client.handle({ type: 'state', worldZone: { mission: mission('sky', { attempt: 2 }) } }); f.client.update(.016, 102);
  assert.equal(notice.textContent, ''); assert.equal(f.find('world-zone-hud').dataset.state, 'outside');
  f.find('world-zone-return').click(); assert.equal(f.travel.at(-1), 'zone:sky');
  f.find('world-zone-home').click(); assert.equal(f.travel.at(-1), 'home:home');
});

test('authored rings distinguish the ordered current goal, consumed clues leave their furniture, and new hinges animate only after an authoritative completion', () => {
  const scene = new THREE.Scene(), geometry = new THREE.BoxGeometry(.2, .2, .2), source = new THREE.MeshStandardMaterial({ color: 0x555555, emissive: 0x846544, emissiveIntensity: 1 });
  let disposed = 0; source.addEventListener('dispose', () => disposed++);
  const getTemplate = () => { const group = new THREE.Group(); group.add(new THREE.Mesh(geometry, source)); for (const part of ['calibration-needle', 'reward-lid', 'focus-ring']) { const node = new THREE.Object3D(); node.userData.mission_part = part; node.matrixAutoUpdate = false; group.add(node); } return group; };
  const view = createZonePresentation({ scene, getTemplate }), sky = mission('sky');
  view.update(sky, 100, WORLD_ZONE_MISSIONS.sky.targets[0].position);
  const ring0 = scene.getObjectByName('zone-objective-sky-ring-0'), ring1 = scene.getObjectByName('zone-objective-sky-ring-1');
  assert.equal(ring0.userData.objectiveState, 'available'); assert.equal(ring1.userData.objectiveState, 'locked'); assert.ok(ring0.children[0].material.emissiveIntensity > ring1.children[0].material.emissiveIntensity * 3);
  sky.completed.push('sky-ring-0'); sky.objectiveTimes['sky-ring-0'] = 101; view.update(sky, 101.3, WORLD_ZONE_MISSIONS.sky.targets[1].position);
  assert.equal(ring1.userData.objectiveState, 'available');
  const ocean = mission('ocean', { phase: 1, completed: WORLD_ZONE_MISSIONS.ocean.targets.slice(0, 3).map(t => t.id) });
  const wheel = WORLD_ZONE_MISSIONS.ocean.targets.at(-1); view.update(ocean, 101, wheel.position);
  const object = scene.getObjectByName('zone-objective-ocean-tide-wheel'), needle = object.children[1], lid = object.children[2], focus = object.children[3];
  assert.ok(needle.quaternion.angleTo(new THREE.Quaternion()) > .1); assert.ok(Math.abs(lid.rotation.x) < 1e-9); assert.ok(Math.abs(focus.rotation.z) < 1e-9);
  ocean.completed.push(wheel.id); ocean.objectiveTimes[wheel.id] = 102;
  view.update(ocean, 102, wheel.position); assert.ok(Math.abs(lid.rotation.x) < 1e-9);
  view.update(ocean, 102.3, wheel.position); assert.ok(lid.rotation.x < 0 && lid.rotation.x > -1.1); assert.ok(focus.rotation.z > 0 && focus.rotation.z < Math.PI / 2);
  const stopped = needle.quaternion.toArray(); view.update(ocean, 103, wheel.position); assert.deepEqual(needle.quaternion.toArray(), stopped); assert.ok(Math.abs(lid.rotation.x + 1.1) < 1e-9);
  ocean.completed.pop(); delete ocean.objectiveTimes[wheel.id]; ocean.phase = 0; view.update(ocean, 104, wheel.position);
  assert.ok(Math.abs(lid.rotation.x) < 1e-9); assert.ok(Math.abs(needle.rotation.z) < 1e-9, 'checkpoint rollback restores locked machinery to its authored base');
  const ancient = mission('ancient', { completed: ['ancient-witness-0'], objectiveTimes: { 'ancient-witness-0': 100 } }); view.update(ancient, 105, WORLD_ZONE_MISSIONS.ancient.targets[1].position);
  const desk = scene.getObjectByName('zone-objective-ancient-witness-0'); assert.equal(desk.visible, true); assert.equal(desk.scale.x, 1, 'recording paper must not erase a whole witness desk');
  view.dispose(); assert.equal(scene.children.length, 0); assert.equal(disposed, 0, 'only private material clones are released'); geometry.dispose(); source.dispose();
});
