import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CAST_PERSONALITIES_F, CAST_PERSONALITY_SCOPE_F, getCastPersonalityF } from '../src/world-v1/cast-personality-f.js';

test('new greetings cover exactly the remaining 97 real roster identities without replacing the existing named NPCs', () => {
  const roster = JSON.parse(fs.readFileSync(new URL('../assets/production/world-v1/parade-cast-f/roster.json', import.meta.url)));
  const existing = new Set(['noface', 'nyanko', 'hagrid']);
  assert.deepEqual(Object.keys(CAST_PERSONALITIES_F).sort(), roster.characters.filter(r => !existing.has(r.id)).map(r => r.id).sort());
  assert.equal(Object.keys(CAST_PERSONALITIES_F).length, 97);
  assert.equal(CAST_PERSONALITY_SCOPE_F.independentQuestsImplemented, false);
  const responses = new Set();
  for (const row of Object.values(CAST_PERSONALITIES_F)) {
    assert.ok(['speech', 'gesture'].includes(row.mode));
    for (const text of [row.response, row.parkTip]) {
      assert.equal(text, text.trim()); assert.ok(text.length > 10 && text.length < 100);
      assert.ok(!/[<>]|https?:/u.test(text), 'only reader text, no HTML or invented external links');
    }
    assert.notEqual(row.response, row.parkTip);
    responses.add(row.response);
    assert.equal(row.action, 'greet');
  }
  assert.equal(responses.size, 97, 'do not give every identity the same menu greeting');
});

test('silent and animal-form performers respond with narrated gestures, while actual speaking identities retain speech', () => {
  for (const id of ['haku', 'oshira', 'river-spirit', 'totoro', 'catbus', 'kodama', 'forest-spirit', 'yakul', 'turnip-head', 'totoro-small', 'dementor', 'hedwig', 'buckbeak', 'fawkes', 'mandrake', 'zero', 'dante', 'pepita', 'nezuko', 'hanami', 'dagon', 'rika', 'ittan-momen', 'nurikabe']) {
    const row = getCastPersonalityF(id); assert.equal(row.mode, 'gesture', id);
    assert.ok(!/[“”「」]/u.test(row.response + row.parkTip), 'do not fabricate spoken lines for gesture performers');
    assert.ok(/^[它她]/u.test(row.parkTip), 'the park hint is narrated as an action as well');
  }
  for (const id of ['yubaba', 'jiji', 'calcifer', 'harry', 'peeves', 'coraline-cat', 'medama-oyaji', 'snape', 'gojo']) assert.equal(getCastPersonalityF(id).mode, 'speech');
});

test('lookup cannot expose prototype properties or let one room mutate shared greetings', () => {
  for (const id of ['__proto__', 'constructor', 'toString', 'unknown', '', null, 1]) assert.equal(getCastPersonalityF(id), null);
  const row = getCastPersonalityF('chihiro'); assert.ok(Object.isFrozen(row)); assert.ok(Object.isFrozen(CAST_PERSONALITIES_F));
  assert.throws(() => { row.response = 'changed'; }, TypeError);
});
