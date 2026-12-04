import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {createWorldV1Server} from '../world-v1-server.mjs';
import {readWorldCatalog} from './world-v1-api-fixture.mjs';

const root = new URL('../', import.meta.url);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function readMesh(bytes) {
  const jsonEnd = 20 + bytes.readUInt32LE(12);
  const document = JSON.parse(bytes.subarray(20, jsonEnd).toString());
  const binary = bytes.subarray(jsonEnd + 8);
  const primitive = document.meshes[0].primitives[0];
  const images = document.images.map(image => {
    const {byteOffset = 0, byteLength} = document.bufferViews[image.bufferView];
    return hash(binary.subarray(byteOffset, byteOffset + byteLength));
  });
  return {
    bounds: document.accessors[primitive.attributes.POSITION],
    triangles: document.accessors[primitive.indices].count / 3,
    images, materials: document.materials,
  };
}

test('archived photo booth derivatives retain their budget and full-world placement', async t => {
  const server = await createWorldV1Server({host: '127.0.0.1', port: 0, parkScope: 'full'});
  t.after(() => server.close());
  const {world, assets} = await readWorldCatalog(server.port);
  const layout = JSON.parse(await readFile(new URL('assets/production/world-v1/user-photo/layout.json', root)));

  for (const placement of layout.placements) {
    const asset = assets.find(row => row.id === placement.id);
    const model = world.photoProps.models.find(row => row.id === placement.id);
    assert.equal(asset.url, model.url);
    assert.deepEqual(model.position, placement.positionGame);
    assert.equal(model.rotationY, placement.rotationY);
    assert.equal(model.scale, placement.uniformScale);
    const variant = placement.id.slice('user-photo-'.length);
    const archive = new URL(`assets/world-v1/photo-props-main/${variant}.json`, root);
    const {asset: reduced} = JSON.parse(await readFile(archive));
    assert.equal(reduced.id, placement.id);
    const payload = await readFile(new URL(reduced.url.slice(1), root));
    assert.equal(payload.length, reduced.bytes);
    assert.equal(hash(payload), reduced.sha256);
    const original = await readFile(new URL(placement.runtime, root));
    assert.equal(hash(original), placement.sha256);
    assert.equal(asset.sha256, placement.sha256);
    const game = readMesh(payload);
    const source = readMesh(original);
    assert.ok(game.triangles <= 140000 && game.triangles < source.triangles * .08);
    assert.ok(payload.length < original.length * .25);
    assert.deepEqual(game.images, source.images);
    assert.deepEqual(game.materials, source.materials);
    for (const bound of ['min', 'max']) {
      source.bounds[bound].forEach((value, axis) => {
        assert.ok(Math.abs(game.bounds[bound][axis] - value) * model.scale < .0005);
      });
    }
  }
});
