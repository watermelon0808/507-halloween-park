import test from 'node:test';
import assert from 'node:assert/strict';
import { circleHit, crossedRim, createMemoryGame, isMemoryPair, MAZE_LAYOUT, mazeMove, memoryDeck, nearestRhythmNote, projectilePoint } from '../src/arcade.js';

test('a descending pumpkin can enter the rim, while upward and wide crossings cannot', () => {
  const origin = { x: 91, y: 326 }, rim = { x: 594, y: 172 };
  function simulate(speed, angle) {
    let previous = origin;
    let baskets = 0;
    for (let i = 1; i <= 180; i++) {
      const point = projectilePoint(origin, speed, angle, i / 60);
      if (crossedRim(previous, point, rim, 18)) baskets++;
      previous = point;
    }
    return baskets;
  }
  assert.equal(simulate(580, 48), 1);
  assert.equal(simulate(320, 48), 0);
  assert.equal(crossedRim({ x: 594, y: 180 }, { x: 594, y: 160 }, rim, 18), false);
  assert.equal(crossedRim({ x: 540, y: 166 }, { x: 550, y: 181 }, rim, 18), false);
});

test('memory decks preserve six distinct pairs and a card cannot match itself', () => {
  const cards = memoryDeck(() => 0.19);
  assert.equal(cards.length, 12);
  assert.equal(new Set(cards).size, 6);
  for (let index = 0; index < cards.length; index++) {
    const matching = cards.map((_, other) => other).filter(other => isMemoryPair(cards, index, other));
    assert.equal(matching.length, 1);
    assert.notEqual(matching[0], index);
  }
  assert.equal(isMemoryPair(cards, 0, -1), false);
  assert.equal(isMemoryPair(cards, 14, 15), false);
});

function memoryFrame(game, time) {
  const scales = [], text = [];
  const ctx = { save() {}, restore() {}, translate() {}, scale(x) { scales.push(x); }, fillRect() {}, strokeRect() {}, beginPath() {}, arc() {}, fill() {}, moveTo() {}, lineTo() {}, stroke() {}, fillText(value) { text.push(value); } };
  game.draw(ctx, time); return { scales, text };
}
const clickMemory = (game, index, time) => game.click(46 + index % 6 * 107 + 40, 51 + Math.floor(index / 6) * 149 + 50, time);

test('actual memory cards turn edge-on in .15s and wrong faces remain for .72s before turning back', () => {
  const random = () => .19, cards = memoryDeck(random), game = createMemoryGame({ random });
  const wrong = cards.findIndex(card => card !== cards[0]);
  clickMemory(game, 0, 0);
  const back = memoryFrame(game, .03), edge = memoryFrame(game, .075), front = memoryFrame(game, .15);
  assert.ok(back.scales[0] > .5); assert.ok(edge.scales[0] <= .026); assert.ok(front.scales[0] > .99);
  assert.equal(back.text.length, 0); assert.equal(front.text.length, 1);
  clickMemory(game, wrong, .3); game.step(.05, .45);
  assert.equal(memoryFrame(game, 1.16).text.length, 2, '.72s of complete face-up time is retained');
  game.step(.05, 1.171); const closing = memoryFrame(game, 1.246);
  assert.ok(closing.scales[0] <= .026); assert.ok(memoryFrame(game, 1.322).scales[0] > .99);
  assert.equal(memoryFrame(game, 1.322).text.length, 0);
  assert.match(game.stats(), /尝试 1 次/); assert.match(game.stats(), /已配对 0\/6/);
  console.log('MEMORY_FLIP_TIME_EVIDENCE', JSON.stringify({ opening: [back.scales[0], edge.scales[0], front.scales[0]], closing: closing.scales[0], completeFaceDwellSeconds: .72 }));
});

test('matching pairs stay visible for feedback and last pair settles before completion', () => {
  const random = () => .19, cards = memoryDeck(random), game = createMemoryGame({ random });
  let time = 0;
  for (let value = 0; value < 6; value++) {
    const pair = cards.flatMap((card, index) => card === value ? [index] : []);
    clickMemory(game, pair[0], time); clickMemory(game, pair[1], time + .05);
    assert.match(game.stats(), new RegExp(`尝试 ${value} 次`), 'input during first card turn is ignored');
    clickMemory(game, pair[1], time + .2); game.step(.05, time + .36);
    assert.match(game.stats(), new RegExp(`已配对 ${value + 1}\\/6`));
    assert.equal(game.done, false, 'matching feedback is shown before final settlement');
    game.step(.05, time + .6); time += 1;
  }
  assert.equal(game.done, true); assert.match(game.result().summary, /配对 6 组，尝试 6 次/);
});

test('target hits and rolling pumpkin collisions respect the circle edges', () => {
  const target = { x: 100, y: 80, radius: 20 };
  assert.ok(circleHit({ x: 112, y: 96 }, target));
  assert.ok(!circleHit({ x: 120, y: 100 }, target));
  assert.ok(circleHit({ x: 130, y: 80 }, target, 11));
  assert.ok(!circleHit({ x: 132, y: 80 }, target, 11));
});

test('rhythm keys match the nearest unplayed note only inside its own lane and timing window', () => {
  const notes = [{ lane: 0, at: 2 }, { lane: 1, at: 2.1 }, { lane: 0, at: 2.25 }];
  assert.equal(nearestRhythmNote(notes, 0, 2.14), 2);
  assert.equal(nearestRhythmNote(notes, 1, 2.14), 1);
  assert.equal(nearestRhythmNote(notes, 2, 2.14), -1);
  assert.equal(nearestRhythmNote(notes, 0, 1.8), -1);
  notes[2].checked = true;
  assert.equal(nearestRhythmNote(notes, 0, 2.2), -1);
});

test('the actual maze permits a route through all three runes to the exit', () => {
  const runes = MAZE_LAYOUT.flatMap((row, y) => [...row].flatMap((cell, x) => cell === 'R' ? [`${x},${y}`] : []));
  assert.equal(runes.length, 3);
  const start = { x: 1, y: 1 };
  assert.equal(MAZE_LAYOUT[start.y][start.x], 'S');
  assert.equal(mazeMove(MAZE_LAYOUT, start, -1, 0), null);
  assert.equal(mazeMove(MAZE_LAYOUT, start, 1, 1), null);
  const queue = [{ ...start, mask: 0 }], visited = new Set(['1,1,0']);
  let solved = false;
  for (let i = 0; i < queue.length && !solved; i++) {
    const current = queue[i];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = mazeMove(MAZE_LAYOUT, current, dx, dy);
      if (!next) continue;
      const rune = runes.indexOf(`${next.x},${next.y}`);
      const mask = rune >= 0 ? current.mask | (1 << rune) : current.mask;
      const key = `${next.x},${next.y},${mask}`;
      if (visited.has(key)) continue;
      visited.add(key);
      if (next.tile === 'E' && mask === 0b111) solved = true;
      queue.push({ ...next, mask });
    }
  }
  assert.ok(solved, 'collecting all runes and reaching the door must be possible in one run');
});
