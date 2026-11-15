import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const root = path.resolve(import.meta.dirname, '..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const [reportFile, output] = process.argv.slice(2);
if (!reportFile || !output) throw Error('Use: node verify-player-art-delivery-k.mjs REPORT OUTPUT');
function inside(file, prefix) {
  const resolved = path.resolve(root, file), allowed = path.resolve(root, prefix) + path.sep;
  assert.ok(resolved.startsWith(allowed), 'Path outside allowed player-art workspace');
  return resolved;
}
function parse(bytes) {
  assert.equal(bytes.readUInt32LE(0), 0x46546c67); assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  const n = bytes.readUInt32LE(12);
  assert.equal(bytes.readUInt32LE(16), 0x4e4f534a);
  assert.equal(bytes.readUInt32LE(24 + n), 0x004e4942);
  assert.equal(28 + n + bytes.readUInt32LE(20 + n), bytes.length);
  return { json: JSON.parse(bytes.subarray(20, 20 + n)), bin: bytes.subarray(28 + n) };
}
function raw(document, index) {
  const view = document.json.bufferViews[index];
  assert.equal(view.buffer ?? 0, 0);
  const start = view.byteOffset ?? 0, body = document.bin.subarray(start, start + view.byteLength);
  assert.equal(body.length, view.byteLength);
  return body;
}
function pngAncillary(bytes) {
  if (!bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return [];
  const result = [];
  for (let offset = 8; offset < bytes.length;) {
    const size = bytes.readUInt32BE(offset), end = offset + 12 + size;
    assert.ok(end <= bytes.length, 'complete source PNG chunk');
    const name = bytes.toString('ascii', offset + 4, offset + 8);
    if (bytes[offset + 4] & 32) result.push({ name, bytes: bytes.subarray(offset, end) });
    offset = end;
  }
  return result;
}
function checkWebpContainer(bytes) {
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
  assert.equal(bytes.readUInt32LE(4) + 8, bytes.length);
  for (let offset = 12; offset < bytes.length;) {
    const name = bytes.toString('ascii', offset, offset + 4), size = bytes.readUInt32LE(offset + 4);
    assert.ok(!['ICCP', 'EXIF', 'XMP ', 'ANIM', 'ANMF'].includes(name), 'no discouraged metadata/animation in delivery WebP');
    offset += 8 + size + (size % 2);
    assert.ok(offset <= bytes.length, 'complete WebP chunk');
  }
}
const reportBytes = await fs.readFile(inside(reportFile, 'assets/park/player-harry-nimbus-k'));
const report = JSON.parse(reportBytes);
const sourceBytes = await fs.readFile(inside(report.source, 'assets/production/player-harry-nimbus-k'));
const targetBytes = await fs.readFile(inside(report.file, 'assets/park/player-harry-nimbus-k'));
assert.equal(hash(sourceBytes), report.sourceSha256); assert.equal(sourceBytes.length, report.sourceBytes);
assert.equal(hash(targetBytes), report.sha256); assert.equal(targetBytes.length, report.bytes);
const source = parse(sourceBytes), target = parse(targetBytes), covered = new Set();
await MeshoptDecoder.ready;
for (const row of report.compressedViews) {
  const view = target.json.bufferViews[row.view], extension = view.extensions.EXT_meshopt_compression;
  assert.equal(extension.filter, 'NONE'); assert.equal(view.byteLength, row.bytes);
  const decoded = new Uint8Array(extension.count * extension.byteStride);
  const encoded = target.bin.subarray(extension.byteOffset, extension.byteOffset + extension.byteLength);
  assert.equal(encoded.byteLength, row.encodedBytes);
  MeshoptDecoder.decodeGltfBuffer(decoded, extension.count, extension.byteStride, encoded, extension.mode, extension.filter);
  assert.equal(hash(decoded), hash(raw(source, row.view)), `decoded geometry/animation view ${row.view}`);
  assert.equal(hash(decoded), row.sha256); covered.add(row.view);
}
for (const row of report.unchangedViews) {
  assert.deepEqual(raw(target, row.view), raw(source, row.view));
  assert.equal(hash(raw(target, row.view)), row.sha256); covered.add(row.view);
}
for (const row of report.images) {
  assert.equal(hash(raw(source, row.view)), row.sourceEncodedSha256);
  assert.equal(hash(raw(target, row.view)), row.encodedSha256);
  assert.equal(raw(target, row.view).length, row.bytes);
  assert.equal(row.decodedPixelBytesEqual, true);
  assert.equal(target.json.images[row.image].bufferView, source.json.images[row.image].bufferView);
  assert.equal(target.json.images[row.image].mimeType, row.webpSelected ? 'image/webp' : source.json.images[row.image].mimeType);
  const expected = structuredClone(source.json.images[row.image]);
  if (row.webpSelected) {
    expected.mimeType = 'image/webp';
    if (row.sourceImageMetadata) {
      (expected.extras ??= {}).sourceImageMetadata = row.sourceImageMetadata;
      const saved = row.sourceImageMetadata.pngAncillaryChunks;
      const actual = pngAncillary(raw(source, row.view));
      assert.equal(saved.length, actual.length, 'all original ancillary chunks preserved');
      for (let index = 0; index < actual.length; index++) {
        const record = saved[index], bytes = Buffer.from(record.base64, 'base64');
        assert.equal(record.name, actual[index].name);
        assert.equal(record.bytes, bytes.length); assert.equal(record.sha256, hash(bytes));
        assert.ok(bytes.equals(actual[index].bytes), 'metadata bytes match original PNG');
      }
      for (const record of row.sourceImageMetadata.byteFields) {
        const bytes = Buffer.from(record.base64, 'base64');
        assert.equal(record.bytes, bytes.length); assert.equal(record.sha256, hash(bytes));
        if (record.name === 'exif' && actual.some(chunk => chunk.name === 'eXIf')) {
          const tiff = actual.find(chunk => chunk.name === 'eXIf').bytes.subarray(8, -4);
          // Pillow's EXIF value includes the JPEG-style Exif\0\0 prefix;
          // PNG eXIf stores the TIFF payload directly. Require this exact
          // documented wrapper and identical payload, not a loose suffix match.
          assert.ok(bytes.equals(tiff) || bytes.equals(Buffer.concat([Buffer.from('457869660000', 'hex'), tiff])), 'EXIF TIFF bytes match original PNG');
        }
      }
      checkWebpContainer(raw(target, row.view));
    } else if (Object.keys(row.sourceTextMetadata).length) (expected.extras ??= {}).sourcePngTextMetadata = row.sourceTextMetadata;
  }
  assert.deepEqual(target.json.images[row.image], expected, 'image metadata, identity and dimensions');
  covered.add(row.view);
}
assert.equal(covered.size, source.json.bufferViews.length, 'all source buffer views covered');
assert.equal(target.json.bufferViews.length, source.json.bufferViews.length);
for (const key of ['nodes', 'meshes', 'accessors', 'materials', 'samplers', 'scenes', 'scene', 'skins', 'animations', 'asset'])
  assert.deepEqual(target.json[key], source.json[key], `authored ${key} unchanged`);
const converted = new Set(report.images.filter(row => row.webpSelected).map(row => row.image));
const expectedTextures = structuredClone(source.json.textures ?? []);
for (const texture of expectedTextures) if (converted.has(texture.source)) {
  (texture.extensions ??= {}).EXT_texture_webp = { source: texture.source }; delete texture.source;
}
assert.deepEqual(target.json.textures ?? [], expectedTextures);
const result = { checkedAt: new Date().toISOString(), report: reportFile, reportSha256: hash(reportBytes),
  sourceSha256: report.sourceSha256, targetSha256: report.sha256,
  sourceBytes: sourceBytes.length, bytes: targetBytes.length,
  decodedViews: report.compressedViews.length, unchangedViews: report.unchangedViews.length,
  imageCount: report.images.length, convertedWebpImages: converted.size,
  allSourceBufferViewsCovered: true, geometrySkinWeightsInverseBindsAndAnimationByteEquivalent: true,
  sceneHierarchyMaterialsAndSamplersUnchanged: true,
  imageDecoderScope: 'Pillow performed decoded RGBA equality; this independent verifier checks the actual packed image payload hashes. Native browser color/appearance comparison remains pending.',
  sourceUnchanged: true, nativeAccepted: false, worldOrPublicChanged: false };
await fs.writeFile(inside(output, 'output'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(result));
