import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createParkGuide } from '../src/park-guide.js';
import { TRAVEL_DESTINATIONS } from '../src/travel-rules.js';

class Element {
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase(); this.children = []; this.style = {}; this.dataset = {}; this.attributes = {};
    this.hidden = false; this.disabled = false; this.open = false; this.value = ''; this.textContent = ''; this.listeners = new Map();
    const classes = new Set(); this.classList = { toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); }, contains: name => classes.has(name) };
  }
  append(...nodes) { this.children.push(...nodes); }
  setAttribute(name, value) { this.attributes[name] = value; }
  querySelectorAll(tag) { return this.children.flatMap(child => [...(child.tagName === tag.toUpperCase() ? [child] : []), ...child.querySelectorAll(tag)]); }
  addEventListener(type, handler) { this.listeners.set(type, handler); }
  emit(type, event = {}) { return this.listeners.get(type)?.(event); }
  click() { if (!this.disabled) this.onclick?.(); }
  showModal() { this.open = true; }
  close() { this.open = false; }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.width, height: this.height }; }
}
function setup(t, callback) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const elements = new Map([...html.matchAll(/<([\w-]+)[^>]*\bid="([^"]+)"/g)].map(([, tag, id]) => [id, new Element(tag)]));
  const ctx = { canvas: elements.get('guide-map'), calls: [] };
  for (const name of ['clearRect', 'fillRect', 'strokeRect', 'fillText', 'beginPath', 'ellipse', 'fill', 'stroke', 'moveTo', 'lineTo', 'setLineDash', 'arc', 'closePath']) ctx[name] = (...args) => {
    for (const value of args) if (typeof value === 'number') assert.ok(Number.isFinite(value), `${name} must receive finite coordinates`);
    ctx.calls.push([name, ...args]);
  };
  elements.get('guide-map').width = 680; elements.get('guide-map').height = 560; elements.get('guide-map').getContext = () => ctx;
  elements.get('guide-area').value = 'all';
  globalThis.document = { getElementById: id => elements.get(id), createElement: tag => new Element(tag) };
  t.after(() => { if (previous) Object.defineProperty(globalThis, 'document', previous); else delete globalThis.document; });
  const player = { position: { x: 0, y: 0, z: 45 }, yaw: 0, seated: false }, sent = []; let released = 0;
  const guide = createParkGuide({ getPlayer: () => player, release: () => released++, onTravel: key => { sent.push(key); return callback?.(key); } });
  const row = key => elements.get('guide-list').querySelectorAll('button').find(button => button.dataset.destination === key);
  const filter = value => { const select = elements.get('guide-area'); select.value = value; select.onchange(); };
  return { guide, elements, player, sent, row, filter, ctx, get released() { return released; } };
}

test('all shared destinations are keyboard-accessible buttons and selecting alone never starts travel or a route', t => {
  const { guide, elements, row, sent } = setup(t);
  assert.equal(elements.get('guide-list').querySelectorAll('button').length, TRAVEL_DESTINATIONS.length);
  assert.equal(elements.get('guide-travel').disabled, true);
  assert.equal(elements.get('guide-mark').disabled, true);
  guide.open(); row('ride:ferris').click();
  assert.equal(guide.choice.key, 'ride:ferris'); assert.equal(guide.selected, null);
  assert.equal(row('ride:ferris').attributes['aria-pressed'], 'true');
  assert.equal(row('ride:ferris').type, 'button');
  assert.equal(elements.get('guide-travel').disabled, false);
  assert.deepEqual(sent, []);
  assert.match(elements.get('guide-selection').textContent, /入口后.*E/);
});

test('only the explicit route action commits a walking waypoint, and clearing keeps the destination candidate', t => {
  const { guide, elements, row, ctx, player, sent } = setup(t);
  guide.open(); row('ride:carousel').click(); elements.get('guide-mark').click();
  assert.equal(guide.active, false); assert.equal(guide.selected.key, 'ride:carousel');
  guide.update(ctx, player, [], 0);
  assert.equal(elements.get('waypoint-status').hidden, false);
  assert.match(elements.get('waypoint-text').textContent, /木马.*米/);
  elements.get('waypoint-clear').click();
  assert.equal(guide.selected, null); assert.equal(guide.choice.key, 'ride:carousel');
  assert.equal(elements.get('waypoint-status').hidden, true);
  assert.deepEqual(sent, []);
});

test('pending travel prevents repeated requests; failure retains the map and destination, success clears and closes', t => {
  const { guide, elements, row, sent } = setup(t);
  guide.open(); row('ride:pirate').click(); elements.get('guide-travel').click();
  assert.deepEqual(sent, ['ride:pirate']); assert.equal(guide.travelPending, true);
  assert.equal(elements.get('guide-travel').disabled, true);
  assert.equal(elements.get('guide-home').disabled, true); assert.equal(elements.get('return-home').disabled, true);
  elements.get('guide-travel').click(); guide.travelHome(); row('ride:ferris').click();
  assert.deepEqual(sent, ['ride:pirate']); assert.equal(guide.choice.key, 'ride:pirate');
  guide.failTravel('连接暂时中断，请重试。');
  assert.equal(guide.active, true); assert.equal(guide.travelPending, false);
  assert.equal(elements.get('guide-travel-error').hidden, false);
  assert.equal(elements.get('guide-travel-error').textContent, '连接暂时中断，请重试。');
  assert.equal(elements.get('guide-travel').disabled, false);
  elements.get('guide-travel').click(); assert.equal(sent.length, 2);
  guide.finishTravel();
  assert.equal(guide.active, false); assert.equal(guide.travelPending, false); assert.equal(guide.choice, null); assert.equal(guide.selected, null);
  assert.equal(elements.get('return-home').disabled, false);
});

test('original park, harbour and city filters hide rows and hidden city map points cannot be picked', t => {
  const { guide, elements, row, filter, sent } = setup(t);
  guide.open(); filter('ocean');
  for (const item of TRAVEL_DESTINATIONS) assert.equal(row(item.key).hidden, item.area !== 'ocean', item.key);
  const city = TRAVEL_DESTINATIONS.find(item => item.id === 'city-temple');
  const clientX = 22 + (city.position.x - 250) / 550 * 636, clientY = 22 + (city.position.z + 222) / 422 * 516;
  elements.get('guide-map').emit('click', { clientX, clientY });
  assert.equal(guide.choice, null, 'hidden city markers must not receive map clicks');
  filter('city'); row(city.key).click(); assert.equal(guide.choice.key, city.key);
  filter('park'); assert.equal(guide.choice, null); assert.equal(elements.get('guide-travel').disabled, true);
  for (const item of TRAVEL_DESTINATIONS) assert.equal(row(item.key).hidden, item.area !== 'park', item.key);
  // A visible park marker still supports pointer selection at its projected position.
  const ferris = TRAVEL_DESTINATIONS.find(item => item.key === 'ride:ferris');
  // Park bounds span x[-155,170], z[-222,104], including the new home at z78.
  elements.get('guide-map').emit('click', { clientX: 22 + (ferris.position.x + 155) / 325 * 636, clientY: 22 + (ferris.position.z + 222) / 326 * 516 });
  assert.equal(guide.choice.key, ferris.key);
  elements.get('guide-travel').click();
  assert.deepEqual(sent, ['ride:ferris']);
  assert.equal(guide.travelPending, true);
});

test('home works without a selected destination or open map and failed dispatch never changes local coordinates', t => {
  const { guide, elements, sent, player } = setup(t, () => { throw new Error('offline'); });
  player.position = { x: 530, y: -90, z: -100 };
  assert.equal(guide.travelHome(), true);
  assert.deepEqual(sent, ['home:home']); assert.equal(guide.travelPending, false);
  assert.equal(elements.get('guide-travel-error').hidden, false);
  assert.match(elements.get('guide-travel-error').textContent, /连接/);
  assert.deepEqual(player.position, { x: 530, y: -90, z: -100 });
  assert.equal(guide.active, false);
});

test('map keys stay inside the modal and M closes without sending any travel request', t => {
  const { guide, elements, sent } = setup(t); let stopped = false, prevented = false;
  guide.open();
  elements.get('guide-dialog').emit('keydown', { code: 'KeyM', target: { tagName: 'BUTTON' }, stopPropagation() { stopped = true; }, preventDefault() { prevented = true; } });
  assert.equal(stopped, true); assert.equal(prevented, true); assert.equal(guide.active, false); assert.deepEqual(sent, []);
});
