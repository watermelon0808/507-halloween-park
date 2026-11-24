import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { planFastGitObjects } from '../deploy/aliyun/fast-git-objects.mjs';
import { parseStageArgs } from '../deploy/aliyun/stage-production.mjs';

test('ordinary staging and pushing include fast transport by default', () => {
  assert.equal(parseStageArgs(['candidate']).fastTransport, true);
  assert.equal(parseStageArgs(['candidate', '--push']).fastTransport, true);
  assert.deepEqual(parseStageArgs(['candidate', '--push', '--fast-transport']), parseStageArgs(['candidate', '--push']));
});

test('rollback and plain verification leave fast transport disabled', () => {
  assert.equal(parseStageArgs(['--rollback', '1234567', '--push']).fastTransport, false);
  assert.equal(parseStageArgs(['candidate', '--verify-only']).fastTransport, false);
  assert.equal(parseStageArgs(['candidate', '--verify-only', '--fast-transport']).fastTransport, true);
  assert.throws(() => parseStageArgs(['--rollback', '1234567', '--fast-transport']), /Usage/);
});

test('fast transport includes one verified ordinary gzip object per non-baseline payload', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'park-fast-transport-'));
  t.after(() => rm(directory, { force: true, recursive: true }));
  const input = Buffer.from('main park gameplay data'.repeat(80));
  const hash = createHash('sha256').update(input).digest('hex');
  const file = path.join(directory, 'scene.json');
  await writeFile(file, input);
  const plan = {
    files: [
      { file: 'src/scenery.js', bytes: input.length, sha256: hash },
      { file: 'src/another.js', bytes: input.length, sha256: hash },
      { file: 'src/base.js', bytes: 20, sha256: 'pinned-baseline' },
      { file: 'src/empty.js', bytes: 0, sha256: 'empty-file' },
      { file: 'assets/world-v1/huge.glb', bytes: 65 * 1024 * 1024, sha256: 'outside-budget' },
    ],
  };
  const sources = new Map([[hash, file]]);
  const base = new Map([['pinned-baseline', 20]]);
  const first = await planFastGitObjects(plan, sources, base);
  const second = await planFastGitObjects(plan, sources, base);
  assert.deepEqual(first, second);
  assert.deepEqual([...first.blobs.keys()], ['fast-transfer-v1/' + hash + '.gz']);
  const object = first.blobs.values().next().value;
  assert.deepEqual(gunzipSync(object), input);
  assert.equal(first.compressedBytes, object.length);
  await writeFile(file, Buffer.alloc(input.length));
  await assert.rejects(planFastGitObjects(plan, sources, base), /Payload changed/);
});
