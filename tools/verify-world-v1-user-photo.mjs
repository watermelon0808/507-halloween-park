import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { Box3, Matrix4, Quaternion, Triangle, Vector3 } from 'three';

const read = path => JSON.parse(fs.readFileSync(path, 'utf8'));
const sha = path => crypto.createHash('sha256').update(fs.readFileSync(path)).digest('hex');
const sourceFolder = 'assets/production/world-v1/user-photo/';
const manifest = read(sourceFolder + 'manifest.json'), layout = read(sourceFolder + 'layout.json');
assert.equal(sha(sourceFolder + 'layout.json'), sha('assets/world-v1/user-photo/layout.json'));
function matrix(node) {
  return node.matrix ? new Matrix4().fromArray(node.matrix) : new Matrix4().compose(new Vector3(...(node.translation || [0, 0, 0])), new Quaternion(...(node.rotation || [0, 0, 0, 1])), new Vector3(...(node.scale || [1, 1, 1])));
}
const models = [];
for (const model of manifest.models) {
  for (const path of [model.providedOriginal, model.source, model.runtime]) assert.equal(sha(path), model.sha256, 'Original/source/runtime must remain byte-identical');
  const bytes = fs.readFileSync(model.runtime), length = bytes.readUInt32LE(12);
  const document = JSON.parse(bytes.subarray(20, 20 + length)), binaryStart = 20 + length + 8;
  assert.equal(document.asset.generator, 'Tripo', 'Source attribution must remain intact');
  assert.equal(document.animations?.length || 0, 0); assert.equal(document.skins?.length || 0, 0);
  const placement = layout.placements.find(p => p.id === 'user-photo-' + model.id), root = new Matrix4().makeTranslation(...placement.positionGame).multiply(new Matrix4().makeRotationY(placement.rotationY)).scale(new Vector3().setScalar(placement.uniformScale));
  const box = new Box3(), sources = [];
  function visit(index, parent) {
    const node = document.nodes[index], local = parent.clone().multiply(matrix(node));
    if (node.mesh !== undefined) for (const primitive of document.meshes[node.mesh].primitives) {
      assert(primitive.attributes.NORMAL !== undefined && primitive.attributes.TEXCOORD_0 !== undefined);
      const p = document.accessors[primitive.attributes.POSITION];
      box.union(new Box3(new Vector3(...p.min), new Vector3(...p.max)).applyMatrix4(root.clone().multiply(local)));
      sources.push({ primitive, local });
    }
    for (const child of node.children || []) visit(child, local);
  }
  for (const index of document.scenes[document.scene || 0].nodes) visit(index, new Matrix4());
  const expected = placement.boundsGame, error = Math.max(...box.min.toArray().map((v, i) => Math.abs(v - [expected.minX, expected.minY, expected.minZ][i])), ...box.max.toArray().map((v, i) => Math.abs(v - [expected.maxX, expected.maxY, expected.maxZ][i])));
  assert(error < .00001, 'Actual GLB placement bounds differ from layout');
  function values(index, row) {
    const accessor = document.accessors[index], view = document.bufferViews[accessor.bufferView], width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[accessor.type];
    const [size, getter] = { 5123: [2, 'readUInt16LE'], 5125: [4, 'readUInt32LE'], 5126: [4, 'readFloatLE'] }[accessor.componentType];
    const offset = binaryStart + (view.byteOffset || 0) + (accessor.byteOffset || 0) + row * (view.byteStride || size * width);
    return Array.from({ length: width }, (_, i) => bytes[getter](offset + i * size));
  }
  const geometry = sources[0];
  const point = index => new Vector3(...values(geometry.primitive.attributes.POSITION, index)).applyMatrix4(geometry.local);
  const anchor = model.id === 'figure' ? layout.contact.figureUndersideSource : layout.contact.sofaLeftCushionSource;
  const indexAt = row => geometry.primitive.indices === undefined ? row : values(geometry.primitive.indices, row)[0];
  const triangle = new Triangle(...[0, 1, 2].map(i => point(indexAt(anchor.face * 3 + i))));
  const anchorError = triangle.closestPointToPoint(new Vector3(...anchor.game), new Vector3()).distanceTo(new Vector3(...anchor.game));
  assert(anchorError < .0001, 'Measured contact must be on original GLB triangle: ' + model.id + ' error=' + anchorError);
  const soleErrors = model.id === 'figure' ? layout.contact.figureFootSolesSource.map(sole => point(sole.vertex).distanceTo(new Vector3(...sole.game))) : [];
  assert(soleErrors.every(error => error < .0001), 'Shoe anchors must be original source vertices');
  assert(box.min.y >= layout.groundY, 'No model may pass below the stated ground plane');
  models.push({ id: model.id, sha256: model.sha256, originalAttributionPreserved: document.asset, boundsErrorMetres: error, sourceContactSurfaceErrorMetres: anchorError, sourceSoleVertexErrorsMetres: soleErrors, boundsGame: placement.boundsGame, dimensionsMetres: placement.dimensionsMetres, triangleCount: model.triangles });
}
const figure = layout.placements.find(p => p.id === 'user-photo-figure'), sofa = layout.placements.find(p => p.id === 'user-photo-sofa');
const world = (point, placement) => new Vector3(...point).multiplyScalar(placement.uniformScale).add(new Vector3(...placement.positionGame));
const hip = world(layout.contact.figureUndersideSource.game, figure), seat = world(layout.contact.sofaLeftCushionSource.game, sofa);
assert(hip.distanceTo(seat) < .00001);
for (const collider of layout.colliders) {
  const b = collider.gameBounds, [x, y, z] = layout.arrivalGame;
  assert(!(x > b.minX - .5 && x < b.maxX + .5 && z > b.minZ - .5 && z < b.maxZ + .5 && y + 1.8 > b.minY && y < b.maxY), 'Arrival must remain outside the props');
  assert(b.maxX < -9, 'Photo props must clear the main street x +/-9');
}
const preview = read(sourceFolder + 'assembly-preview-report.json');
assert.equal(preview.layoutSha256, sha(sourceFolder + 'layout.json'));
assert.equal(preview.renders.length, 2);
for (const render of preview.renders) { assert.equal(sha(render.path), render.sha256); assert.equal(render.device, 'CPU'); }
const spawnDistance = Math.hypot(sofa.positionGame[0], sofa.positionGame[2] + 60);
assert(spawnDistance > layout.streaming.releaseDistanceMetres);
const result = { checkedAt: new Date().toISOString(), passed: true, scope: 'Byte-identical original/source/runtime; real GLB transforms, UVs, exact source triangle/sole anchors, proposed contact, two CPU preview hashes and arrival/main-street clearance. Game terrain and seven-zone GPU performance are separate root checks.', models, layoutSha256: preview.layoutSha256, hipCushionContactErrorMetres: hip.distanceTo(seat), minimumFigureSoleClearanceMetres: figure.boundsGame.minY - layout.groundY, arrival: layout.arrivalGame, spawnDistanceMetres: spawnDistance, gpuUsed: false, geometryModified: false, metadataRemoved: false, userArtApproved: false, groundValidationPending: layout.groundValidationPending };
fs.writeFileSync('output/world-v1-user-photo-verification.json', JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ passed: true, models: models.map(m => ({ id: m.id, height: m.dimensionsMetres[1], sourceContactSurfaceErrorMetres: m.sourceContactSurfaceErrorMetres })), hipCushionContactErrorMetres: result.hipCushionContactErrorMetres, minimumFigureSoleClearanceMetres: result.minimumFigureSoleClearanceMetres, spawnDistanceMetres: spawnDistance }));
