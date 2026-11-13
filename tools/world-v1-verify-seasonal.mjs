import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { Box3, Matrix4, Vector3, Quaternion } from 'three';

const read = path => JSON.parse(fs.readFileSync(path, 'utf8'));
const sha = path => crypto.createHash('sha256').update(fs.readFileSync(path)).digest('hex');
const layout = read('assets/world-v1/seasonal/layout.json');
const classification = read('assets/production/world-v1/seasonal/classification.json');
assert.equal(sha(layout.source), layout.sourceSha256);
assert.equal(sha(layout.runtime), layout.runtimeSha256);
for (const [path, hash] of Object.entries(layout.sourceInputs)) assert.equal(sha(path), hash);
const bytes = fs.readFileSync(layout.runtime);
const jsonLength = bytes.readUInt32LE(12);
const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength));
const binaryStart = 20 + jsonLength + 8;
const legacyPivots = new Map();
for (const path of ['assets/world-v1/festival.glb', 'assets/world-v1/icons.glb']) {
  const original = fs.readFileSync(path);
  const document = JSON.parse(original.subarray(20, 20 + original.readUInt32LE(12)));
  for (const node of document.nodes) if (/^(?:FEST_GHOST_|FEST_BAT_|ICON_)/.test(node.name || '')) legacyPivots.set(node.name, node);
}
const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function accessor(index) {
  const a = gltf.accessors[index], v = gltf.bufferViews[a.bufferView];
  assert.equal(a.componentType, 5126, 'Instance transforms must be float');
  const w = width[a.type], result = [];
  for (let i = 0; i < a.count; i++) result.push(Array.from({ length: w }, (_, j) => bytes.readFloatLE(binaryStart + (v.byteOffset || 0) + (a.byteOffset || 0) + i * (v.byteStride || w * 4) + j * 4)));
  return result;
}
const roots = gltf.scenes[gltf.scene || 0].nodes;
assert.deepEqual(roots.map(i => gltf.nodes[i].name).sort(), layout.modeRoots.slice().sort());
const names = new Map(), boxes = { day: new Box3(), night: new Box3(), shared: new Box3() };
const totals = { day: { meshNodes: 0, gpuGroups: 0, instanceOccurrences: 0 }, night: { meshNodes: 0, gpuGroups: 0, instanceOccurrences: 0 }, shared: { meshNodes: 0, gpuGroups: 0, instanceOccurrences: 0 } };
const templateCounts = {}, materials = { day: new Set(), night: new Set(), shared: new Set() };
const originalIconBoxes = new Map();
function localMatrix(n) {
  if (n.matrix) return new Matrix4().fromArray(n.matrix);
  return new Matrix4().compose(new Vector3(...(n.translation || [0, 0, 0])), new Quaternion(...(n.rotation || [0, 0, 0, 1])), new Vector3(...(n.scale || [1, 1, 1])));
}
function visit(index, parent, mode) {
  const n = gltf.nodes[index];
  names.set(n.name, n);
  mode ||= n.extras?.seasonalMode;
  assert(['shared', 'day', 'night'].includes(mode));
  assert.equal(n.extras?.seasonalMode, mode, `${n.name}: mode root mismatch`);
  const world = parent.clone().multiply(localMatrix(n));
  if (n.mesh !== undefined) {
    totals[mode].meshNodes++;
    const attributes = n.extensions?.EXT_mesh_gpu_instancing?.attributes;
    const count = attributes ? gltf.accessors[Object.values(attributes)[0]].count : 1;
    if (attributes) {
      totals[mode].gpuGroups++;
      assert.equal(n.extras.runtime_camera_occluder, false, 'Small GPU dressing must not enter camera blocker list');
    }
    totals[mode].instanceOccurrences += count;
    const template = n.extras?.template;
    if (template) templateCounts[mode + ':' + template] = (templateCounts[mode + ':' + template] || 0) + count;
    if (mode !== 'night') assert(!/^pumpkin-|^ghost-|^bat-|^skull-mask$|^witch-hat$/.test(template || ''), `${n.name}: horror dressing leaked into ${mode}`);
    const transforms = [];
    const translations = attributes?.TRANSLATION === undefined ? undefined : accessor(attributes.TRANSLATION);
    const rotations = attributes?.ROTATION === undefined ? undefined : accessor(attributes.ROTATION);
    const scales = attributes?.SCALE === undefined ? undefined : accessor(attributes.SCALE);
    for (let i = 0; i < count; i++) transforms.push(attributes ? world.clone().multiply(new Matrix4().compose(new Vector3(...(translations?.[i] || [0, 0, 0])), new Quaternion(...(rotations?.[i] || [0, 0, 0, 1])), new Vector3(...(scales?.[i] || [1, 1, 1])))) : world);
    for (const p of gltf.meshes[n.mesh].primitives) {
      assert.notEqual(p.attributes.TEXCOORD_0, undefined, `${n.name}: missing authored UVs`);
      const a = gltf.accessors[p.attributes.POSITION];
      assert(a.min && a.max);
      const material = gltf.materials[p.material]?.name || '';
      materials[mode].add(material);
      if (mode !== 'night') assert(!/FESTIVAL_ribbed_pumpkin_skin|FESTIVAL_pumpkin_wick_glow|FESTIVAL_ghost_shroud/.test(material), `${n.name}: nighttime material in ${mode}`);
      for (const m of transforms) {
        const actual = new Box3(new Vector3(...a.min), new Vector3(...a.max)).applyMatrix4(m);
        boxes[mode].union(actual);
        if (mode !== 'day' && n.extras?.runtime_camera_occluder === true) {
          const region = n.extras.w1_icon_region || n.extras.w1_region;
          assert(region, 'Icon mesh must retain source region ownership');
          const all = originalIconBoxes.get(region) || new Box3();
          all.union(actual); originalIconBoxes.set(region, all);
        }
      }
    }
  }
  for (const child of n.children || []) visit(child, world, mode);
}
for (const i of roots) visit(i, new Matrix4(), undefined);
const pumpkins = classification.objects.filter(o => /^pumpkin-[012]$/.test(o.template));
assert.equal(pumpkins.length, 408);
assert(pumpkins.every(o => o.mode === 'night'));
assert.equal(Object.entries(templateCounts).filter(([key]) => /^night:pumpkin-/.test(key)).reduce((sum, [, count]) => sum + count, 0), 408);
for (const a of layout.animations) {
  assert(names.has(a.node), 'Missing animation pivot ' + a.node);
  const pivot = names.get(a.node);
  if (a.nightOnly) assert.equal(pivot.extras.seasonalMode, 'night');
  assert(pivot.translation?.length === 3 && pivot.translation.every(Number.isFinite), 'Invalid authored pivot position: ' + a.node);
  const original = legacyPivots.get(a.node);
  assert(original, 'Missing original pivot reference: ' + a.node);
  const before = localMatrix(original), after = localMatrix(pivot);
  assert(Math.max(...before.elements.map((v, i) => Math.abs(v - after.elements[i]))) < .0001, 'Authored pivot changed from frozen original GLB: ' + a.node);
  for (const childIndex of pivot.children || []) {
    const child = gltf.nodes[childIndex];
    if (child.mesh === undefined) continue;
    for (const p of gltf.meshes[child.mesh].primitives) {
      const box = gltf.accessors[p.attributes.POSITION];
      const localBox = new Box3(new Vector3(...box.min), new Vector3(...box.max)).applyMatrix4(localMatrix(child));
      assert(Math.max(...localBox.min.toArray().map(Math.abs), ...localBox.max.toArray().map(Math.abs)) < 40, 'Animated child geometry must remain local to its authored pivot: ' + child.name);
    }
  }
  for (const wing of a.wingNodes || []) assert(names.has(wing.node), 'Missing bat wing ' + wing.node);
}
assert.equal(layout.animations.filter(a => a.nightOnly).length, 53);
assert.equal(layout.animations.length, 56);
// Original icon collision IDs name the actual Blender source component.
// Tube proxies append a segment index; Blender duplicates append .001 etc.
// Check source ownership rather than assuming every proxy is neutral.
const sourceNames = new Map();
for (const o of classification.objects) {
  const canonical = o.object.replace(/\.\d{3}$/, '');
  if (!sourceNames.has(canonical)) sourceNames.set(canonical, []);
  sourceNames.get(canonical).push(o);
}
const originalIcons = read('assets/production/world-v1/icons/layout.json');
const originalIconBounds = originalIcons.landmarks.map(l => {
  const actual = originalIconBoxes.get(l.region), b = l.bounds;
  assert(actual, 'Missing landmark geometry: ' + l.region);
  const expected = new Box3(new Vector3(b.minX, b.minH, -b.maxN), new Vector3(b.maxX, b.maxH, -b.minN));
  const maxError = Math.max(...actual.min.toArray().map((v, i) => Math.abs(v - expected.min.getComponent(i))), ...actual.max.toArray().map((v, i) => Math.abs(v - expected.max.getComponent(i))));
  assert(maxError < .1, 'Landmark moved relative to frozen source: ' + l.region + ', error=' + maxError);
  return { region: l.region, maxSourceExportBoundsError: maxError, actualGameBounds: { min: actual.min.toArray(), max: actual.max.toArray() } };
});
const originalFestival = read('assets/production/world-v1/festival/layout.json');
const originalsPreserved = [originalFestival, originalIcons].map(original => {
  assert.equal(sha(original.source), original.sourceSha256);
  assert.equal(sha(original.runtime), original.runtimeSha256);
  return { id: original.id, source: original.source, sourceSha256: original.sourceSha256, runtime: original.runtime, runtimeSha256: original.runtimeSha256, unchanged: true };
});
const iconProxyAudit = originalIcons.colliders.map(c => {
  const sourceName = c.id.replace(/^w1:icons:/, '').replace(/:\d+$/, '');
  const matches = sourceNames.get(sourceName) || sourceNames.get(sourceName.replace(/-\d+$/, ''));
  assert(matches?.length, 'Icon proxy has no classified source component: ' + c.id);
  const modes = [...new Set(matches.map(o => o.mode))];
  assert.equal(modes.length, 1, 'Ambiguous source proxy mode: ' + c.id);
  assert(layout[modes[0] === 'shared' ? 'colliders' : modes[0] + 'Colliders'].some(proxy => proxy.id === c.id), 'Icon proxy mode differs from its source mesh: ' + c.id);
  return { id: c.id, sourceComponent: sourceName, mode: modes[0] };
});
for (const key of ['colliders', 'dayColliders', 'nightColliders']) {
  assert(layout[key].every(c => {
    const b = c.gameBounds;
    return Object.values(b).every(Number.isFinite) && b.maxX > b.minX && b.maxY > b.minY && b.maxZ > b.minZ;
  }), key + ': invalid collision bounds');
}
assert.equal(layout.colliders.filter(c => c.id.includes('road-edge-pumpkin')).length, 0, 'Pumpkin body boxes must not remain shared');
assert.equal(layout.nightColliders.filter(c => c.id.includes('road-edge-pumpkin')).length, 89);
assert.equal(layout.dayColliders.filter(c => c.id.startsWith('seasonal:day-basket:')).length, 89);
const reference = read('assets/production/world-v1/regions/ground-reference.json');
const roadHits = [], checked = { day: 0, night: 0 };
for (const mode of ['day', 'night']) {
  const colliders = [...layout.colliders, ...layout[mode + 'Colliders']];
  for (const road of reference.sampledRoads) for (const [index, p] of road.points.entries()) {
    const before = road.points[Math.max(0, index - 1)], after = road.points[Math.min(road.points.length - 1, index + 1)];
    const dx = after.x - before.x, dz = after.z - before.z, length = Math.hypot(dx, dz) || 1;
    for (const side of [-1, -.5, 0, .5, 1]) {
      checked[mode]++;
      const x = p.x - dz / length * side * road.width / 2, z = p.z + dx / length * side * road.width / 2;
      for (const c of colliders) {
        const b = c.gameBounds;
        if (p.y + 1.8 > b.minY && p.y + .1 < b.maxY && x > b.minX - .5 && x < b.maxX + .5 && z > b.minZ - .5 && z < b.maxZ + .5) roadHits.push({ mode, road: road.id, collider: c.id, point: { x, y: p.y, z } });
      }
    }
  }
}
assert.equal(roadHits.length, 0, 'Seasonal proxies must preserve through-road clearance: ' + JSON.stringify(roadHits.slice(0, 3)));
const report = {
  checkedAt: new Date().toISOString(), passed: true,
  scope: 'Frozen source hashes; actual exported GLB roots, UV maps, mode ownership, GPU instances, actor names and per-mode collision/road clearance. Actual Blender render review recorded separately; not user approval.',
  sourceSha256: layout.sourceSha256, runtimeSha256: layout.runtimeSha256,
  originalsPreserved,
  modes: Object.fromEntries(Object.keys(totals).map(mode => [mode, { ...totals[mode], bounds: { min: boxes[mode].min.toArray(), max: boxes[mode].max.toArray() }, materials: [...materials[mode]] }])),
  sourceModes: layout.modeCounts, sourcePumpkins: pumpkins.length, nighttimeAnimations: 53, animationPivots: 56,
  templateCounts, colliders: Object.fromEntries(['colliders', 'dayColliders', 'nightColliders'].map(k => [k, layout[k].length])),
  originalIconProxySourceAudit: iconProxyAudit,
  originalLandmarkBounds: originalIconBounds,
  roadSamples: checked, roadHits, userApproved: false
};
fs.mkdirSync('output', { recursive: true });
fs.writeFileSync('output/world-v1-seasonal-verification.json', JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ passed: true, sourceModes: layout.modeCounts, roots: layout.modeRoots, pumpkinSites: pumpkins.length, animationPivots: 56, colliders: report.colliders, roadSamples: checked }));
