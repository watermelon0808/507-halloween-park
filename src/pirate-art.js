import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const halfLength = 6.35;
const widthAt = x => 0.085 + 2.32 * Math.max(0, 1 - (x / halfLength) ** 2) ** 0.36;
const rimAt = x => 1.02 + 0.23 * Math.abs(x / halfLength) ** 2.5;
const keelAt = x => -1.07 + 1.62 * Math.abs(x / halfLength) ** 2.7;
function hullPoint(u, v, inset = 0) {
  const x = (u * 2 - 1) * halfLength, angle = v * Math.PI;
  return V(x, keelAt(x) + (rimAt(x) - keelAt(x)) * (1 - Math.sin(angle) ** 0.72) + inset * Math.sin(angle), (widthAt(x) - inset) * Math.cos(angle));
}

// This replaces only the rendered hull children. The original swinging parent,
// seat resolver and grip coordinates remain owned by world.js.
export function decoratePirateArt({ root, surfaces = {} }) {
  const hull = root.getObjectByName('pirate-hull');
  if (!hull) return { group: null, update() {}, dispose() {} };
  const previous = hull.children.map(object => ({ object, visible: object.visible }));
  for (const entry of previous) entry.object.visible = false;
  const group = new THREE.Group(); group.name = 'pirate-carved-art'; hull.add(group);
  const geometries = new Set(), materials = new Set(), buckets = new Map();
  const ownGeometry = geometry => (geometries.add(geometry), geometry);
  const ownMaterial = material => (materials.add(material), material);
  const standard = (color, extra = {}) => ownMaterial(new THREE.MeshStandardMaterial({ color, roughness: 0.83, ...extra }));
  const wood = surfaces.wood || standard('#79523a'), gold = surfaces.gold || standard('#aa8452', { metalness: 0.65, roughness: 0.4 });
  const iron = surfaces.iron || standard('#2d383b', { metalness: 0.5, roughness: 0.6 });
  const ivory = surfaces.plaster || standard('#d3c49e');
  const darkWood = standard('#3e2e2b'), red = standard('#5a3840'), seatMaterial = standard('#345954');
  const ropeMaterial = standard('#a89771');
  const clothMaterial = standard('#334651', { side: THREE.DoubleSide, roughness: 0.98 });
  const inkMaterial = standard('#d7c89e', { side: THREE.DoubleSide, roughness: 1 });
  const glassMaterial = standard('#49686b', { metalness: 0.2, roughness: 0.3, emissive: '#b77a3b', emissiveIntensity: 0.05 });
  const cube = ownGeometry(new THREE.BoxGeometry(1, 1, 1)), bead = ownGeometry(new THREE.SphereGeometry(1, 8, 6));
  const dummy = new THREE.Object3D(); let disposed = false;
  function add(name, geometry, material, position = V(0, 0, 0), scale = V(1, 1, 1), rotation = V(0, 0, 0)) {
    if (!buckets.has(name)) buckets.set(name, { material, parts: [] });
    dummy.position.copy(position); dummy.scale.copy(scale); dummy.rotation.set(rotation.x, rotation.y, rotation.z); dummy.updateMatrix();
    const part = geometry.index ? geometry.toNonIndexed() : geometry.clone(); part.applyMatrix4(dummy.matrix); buckets.get(name).parts.push(part);
  }
  function tube(name, material, points, radius, segments = 32, closed = false) {
    const geometry = ownGeometry(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed, 'centripetal'), segments, radius, 5, closed)); add(name, geometry, material);
  }
  function beam(name, material, a, b, radius = 0.05) {
    const geometry = ownGeometry(new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), 8));
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize())); geometry.translate(...a.clone().add(b).multiplyScalar(0.5).toArray()); add(name, geometry, material);
  }
  function patch(fn, nu, nv, flip = false) {
    const points = [], uv = [], indices = [];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { points.push(...fn(i / nu, j / nv).toArray()); uv.push(i / nu, j / nv); }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = i * (nv + 1) + j, b = a + nv + 1;
      if (flip) indices.push(a, b + 1, b, a, a + 1, b + 1); else indices.push(a, b, b + 1, a, b + 1, a + 1);
    }
    const geometry = ownGeometry(new THREE.BufferGeometry()); geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3)); geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geometry.setIndex(indices); geometry.computeVertexNormals(); return geometry;
  }

  // Clinker planks are separate curved bands with tiny seams, not painted boxes.
  for (let plank = 0; plank < 14; plank++) {
    const start = plank / 14 + 0.0011, span = 1 / 14 - 0.0022;
    add('pirate-lofted-planks', patch((u, v) => hullPoint(u, start + v * span), 64, 3, true), wood);
  }
  add('pirate-inner-hull', patch((u, v) => hullPoint(u, v, 0.13), 64, 22), darkWood);
  add('pirate-curved-deck', patch((u, v) => {
    const x = (u * 2 - 1) * 5.96;
    return V(x, 0.285 + 0.32 * Math.abs(x / 5.96) ** 7, (v * 2 - 1) * Math.max(0.04, widthAt(x) - 0.18));
  }, 56, 16, true), wood);
  const keelPoints = [];
  for (let i = 0; i <= 32; i++) { const x = (i / 32 * 2 - 1) * halfLength; keelPoints.push(V(x, keelAt(x) - 0.055, 0)); }
  tube('pirate-carved-timbers', darkWood, keelPoints, 0.1, 64);
  for (let rib = 0; rib < 15; rib++) {
    const u = 0.055 + rib / 14 * 0.89, points = [];
    for (let j = 0; j <= 22; j++) points.push(hullPoint(u, j / 22, -0.025));
    tube('pirate-carved-timbers', darkWood, points, 0.045, 32);
  }
  for (const side of [-1, 1]) {
    const rail = [], lower = [], seam = [];
    for (let i = 0; i <= 64; i++) {
      const x = (i / 64 * 2 - 1) * halfLength;
      rail.push(V(x, rimAt(x), side * widthAt(x))); lower.push(hullPoint(i / 64, side > 0 ? 0.10 : 0.90, -0.04));
      seam.push(V(x, 0.286 + 0.32 * Math.abs(x / 5.96) ** 7, side * Math.min(0.55, widthAt(x) - 0.02)));
    }
    tube('pirate-copper-trim', gold, rail, 0.065, 80); tube('pirate-copper-trim', gold, lower, 0.025, 80);
    for (let x = -4.8; x <= 4.9; x += 0.8) {
      const a = hullPoint((x / halfLength + 1) / 2, side > 0 ? 0.032 : 0.968, -0.03);
      add('pirate-copper-rivets', bead, gold, a, V(0.035, 0.035, 0.035));
    }
    // Portholes follow the curved side wall, with inset glazed discs and raised copper rings.
    for (const x of [-4.5, -3, -1.5, 0, 1.5, 3, 4.5]) {
      const u = (x / halfLength + 1) / 2, p = hullPoint(u, side > 0 ? 0.095 : 0.905, -0.045);
      const rotation = V(side * -0.38, 0, 0);
      add('pirate-copper-trim', ownGeometry(new THREE.TorusGeometry(0.18, 0.035, 6, 18)), gold, p, V(1, 1, 1), rotation);
      add('pirate-glazed-ports', ownGeometry(new THREE.CircleGeometry(0.15, 18)), glassMaterial, V(p.x, p.y - 0.005, p.z + side * 0.012), V(1, 1, 1), V(side > 0 ? -0.38 : Math.PI + 0.38, 0, 0));
    }
  }
  // Individual deck joints run with the deck, away from the passenger eye line.
  for (const z of [-1.8, -1.4, -1, -0.6, -0.2, 0.2, 0.6, 1, 1.4, 1.8]) {
    const points = [];
    for (let i = 0; i <= 40; i++) { const x = -5.65 + i / 40 * 11.3; if (Math.abs(z) < widthAt(x) - 0.2) points.push(V(x, 0.292 + 0.32 * Math.abs(x / 5.96) ** 7, z)); }
    if (points.length > 1) tube('pirate-carved-timbers', darkWood, points, 0.009, 40);
  }

  // Four full-width carved benches retain all eight original hip anchors and grip bars.
  for (let row = 0; row < 4; row++) {
    const x = -3.2 + row * 2.1;
    const seat = new THREE.Shape(); seat.moveTo(-0.8, 0.54); seat.quadraticCurveTo(-0.85, 0.79, -0.7, 0.79);
    seat.lineTo(0.7, 0.79); seat.quadraticCurveTo(0.85, 0.79, 0.8, 0.54); seat.closePath();
    const cushion = ownGeometry(new THREE.ExtrudeGeometry(seat, { depth: 3.82, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 2, curveSegments: 8 }));
    cushion.translate(x, 0, -1.91); add('pirate-sculpted-seat-cushions', cushion, ivory);
    for (const z of [-1.2, 1.2]) {
      const marker = new THREE.Object3D(); marker.name = `pirate-art-seat-${row * 2 + (z > 0 ? 1 : 0)}`; marker.position.set(x, 0.85, z); group.add(marker);
    }
    add('pirate-curved-seat-backs', patch((u, v) => V(x - 0.6 - Math.sin(v * Math.PI) * 0.045, 0.61 + v * 0.7, (u * 2 - 1) * 1.94), 16, 6, true), seatMaterial);
    add('pirate-curved-seat-backs', patch((u, v) => V(x - 0.74 - Math.sin(v * Math.PI) * 0.045, 0.61 + v * 0.7, (u * 2 - 1) * 1.94), 16, 6), seatMaterial);
    for (const side of [-1, 1]) add('pirate-curved-seat-backs', patch((u, v) => V(x - 0.74 + u * 0.14 - Math.sin(v * Math.PI) * 0.045, 0.61 + v * 0.7, side * 1.94), 2, 6, side < 0), seatMaterial);
    tube('pirate-copper-trim', gold, [V(x - 0.67, 1.31, -1.94), V(x - 0.67, 1.34, 0), V(x - 0.67, 1.31, 1.94)], 0.032, 20);
    for (const z of [-1.2, 1.2]) {
      // Small shell-shaped carved medallions sit well behind the seated spine.
      add('pirate-copper-rivets', bead, gold, V(x - 0.615, 1.05, z), V(0.025, 0.13, 0.16));
    }
    const barX = -2.45 + row * 2.1;
    beam('pirate-original-grip-bars', gold, V(barX, 1.25, -1.75), V(barX, 1.25, 1.75), 0.06);
    for (const z of [-1.7, 1.7]) beam('pirate-hand-bar-supports', iron, V(barX, 0.635, z), V(barX, 1.285, z), 0.05);
  }

  // A low sea-dragon figurehead curls beyond the bow without rising into forward sight.
  const dragon = new THREE.Shape(); dragon.moveTo(5.7, 0.55); dragon.bezierCurveTo(6.15, 0.65, 6.45, 0.95, 6.53, 1.12);
  dragon.lineTo(6.73, 1.03); dragon.lineTo(6.88, 1.08); dragon.lineTo(7.02, 0.94); dragon.lineTo(6.77, 0.77);
  dragon.bezierCurveTo(6.5, 0.78, 6.67, 0.5, 6.39, 0.37); dragon.bezierCurveTo(6.07, 0.16, 5.92, 0.32, 5.7, 0.28); dragon.closePath();
  const figurehead = ownGeometry(new THREE.ExtrudeGeometry(dragon, { depth: 0.26, bevelEnabled: true, bevelThickness: 0.045, bevelSize: 0.035, bevelSegments: 2, curveSegments: 12 }));
  figurehead.translate(0, 0, -0.13); add('pirate-copper-figurehead', figurehead, gold);
  for (const side of [-1, 1]) {
    add('pirate-iron-details', bead, iron, V(6.69, 0.94, side * 0.18), V(0.045, 0.035, 0.012));
    tube('pirate-copper-figurehead', gold, [V(5.7, 0.6, side * 0.19), V(6.05, 0.87, side * 0.2), V(6.3, 0.82, side * 0.19), V(6.17, 0.63, side * 0.2)], 0.026, 16);
  }
  for (const x of [-5.25, 5.25]) for (const side of [-1, 1]) {
    const z = side * (widthAt(x) - 0.2), y = 0.88;
    add('pirate-lantern-glass', bead, glassMaterial, V(x, y, z), V(0.13, 0.19, 0.13));
    for (const dz of [-0.1, 0.1]) for (const dx of [-0.1, 0.1]) beam('pirate-iron-details', iron, V(x + dx, y - 0.2, z + dz), V(x + dx, y + 0.2, z + dz), 0.016);
    add('pirate-copper-trim', ownGeometry(new THREE.ConeGeometry(0.2, 0.16, 6)), gold, V(x, y + 0.27, z));
  }

  // Mast and rigging are centred between the two seating lanes; all canvas is above y=3.
  beam('pirate-carved-timbers', darkWood, V(0, 0.3, 0), V(0, 6.94, 0), 0.1);
  beam('pirate-carved-timbers', darkWood, V(0, 6.55, -2.6), V(0, 6.55, 2.6), 0.075);
  for (const x of [-5.3, 5.3]) for (const side of [-1, 1]) tube('pirate-twisted-rigging', ropeMaterial, [V(0, 6.8, side * 0.05), V(x * 0.5, 3.8, side * 1.0), V(x, 1.15, side * 1.9)], 0.018, 24);
  function sailX(y, z, t) {
    const u = THREE.MathUtils.clamp((z + 2.18) / 4.36, 0, 1), v = THREE.MathUtils.clamp((y - 3.08) / 3.36, 0, 1);
    return 0.05 + Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * (0.56 + Math.sin(t * 0.7) * 0.045);
  }
  const sailGeometry = patch((u, v) => {
    const z = (u * 2 - 1) * 2.18, y = 3.08 + v * 3.36 + (1 - v) * (0.07 + 0.055 * Math.cos(u * TAU * 4));
    return V(sailX(y, z, 0), y, z);
  }, 32, 24);
  const sailMesh = new THREE.Mesh(sailGeometry, clothMaterial); sailMesh.name = 'pirate-billowed-skull-sail'; group.add(sailMesh);
  const emblemParts = [];
  const skull = new THREE.Shape(); skull.moveTo(-0.31, -0.3); skull.lineTo(0.31, -0.3); skull.lineTo(0.33, -0.12); skull.lineTo(0.45, -0.03);
  skull.bezierCurveTo(0.71, 0.64, -0.71, 0.64, -0.45, -0.03); skull.lineTo(-0.33, -0.12); skull.closePath();
  for (const side of [-1, 1]) {
    const shape = new THREE.ShapeGeometry(skull, 18), pos = shape.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getX(i), y = pos.getY(i) + 5.04; pos.setXYZ(i, sailX(y, z, 0) + side * 0.026, y, z);
    }
    shape.computeVertexNormals(); emblemParts.push(shape);
    for (const sign of [-1, 1]) {
      const a = V(0, 4.17, sign * -0.56), b = V(0, 4.64, sign * 0.56);
      const bone = new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 1, 0.05, 6, false), p = bone.attributes.position;
      for (let i = 0; i < p.count; i++) p.setX(i, sailX(p.getY(i), p.getZ(i), 0) + side * 0.028 + p.getX(i));
      emblemParts.push(bone);
    }
  }
  const emblemFlat = emblemParts.map(g => g.index ? g.toNonIndexed() : g);
  const emblemGeometry = ownGeometry(mergeGeometries(emblemFlat));
  for (const geometry of emblemFlat) if (!emblemParts.includes(geometry)) geometry.dispose();
  for (const geometry of emblemParts) geometry.dispose();
  const emblem = new THREE.Mesh(emblemGeometry, inkMaterial); emblem.name = 'pirate-raised-skull-emblem'; group.add(emblem);
  for (const side of [-1, 1]) {
    for (const z of [-0.19, 0.19]) {
      const p = V(sailX(5.14, z, 0) + side * 0.043, 5.14, z);
      add('pirate-skull-eye-insets', bead, clothMaterial, p, V(0.012, 0.105, 0.09));
    }
    for (const z of [-0.21, -0.07, 0.07, 0.21]) add('pirate-skull-eye-insets', cube, clothMaterial, V(sailX(4.79, z, 0) + side * 0.045, 4.79, z), V(0.018, 0.11, 0.025));
    const nose = new THREE.Shape(); nose.moveTo(-0.065, 0); nose.lineTo(0.065, 0); nose.lineTo(0, 0.13); nose.closePath();
    const noseGeometry = ownGeometry(new THREE.ShapeGeometry(nose)), position = noseGeometry.attributes.position;
    for (let i = 0; i < position.count; i++) { const z = position.getX(i), y = position.getY(i) + 4.89; position.setXYZ(i, sailX(y, z, 0) + side * 0.047, y, z); }
    noseGeometry.computeVertexNormals(); add('pirate-skull-eye-insets', noseGeometry, clothMaterial);
  }
  for (const side of [-1, 1]) {
    const edge = []; for (let i = 0; i <= 24; i++) { const y = 3.15 + i / 24 * 3.29, z = side * 2.18; edge.push(V(sailX(y, z, 0), y, z)); }
    tube('pirate-twisted-rigging', ropeMaterial, edge, 0.018, 24);
  }

  for (const [name, { parts, material }] of buckets) {
    const geometry = ownGeometry(mergeGeometries(parts)); for (const part of parts) part.dispose();
    const mesh = new THREE.Mesh(geometry, material); mesh.name = name; mesh.receiveShadow = true; group.add(mesh);
  }
  const animated = [sailGeometry, emblemGeometry, group.getObjectByName('pirate-skull-eye-insets').geometry].map(geometry => ({ geometry, original: geometry.attributes.position.array.slice() }));
  function update(t = 0, night = 0) {
    if (disposed) return;
    const time = Number.isFinite(t) ? t % 6283.185307 : 0;
    glassMaterial.emissiveIntensity = 0.05 + THREE.MathUtils.clamp(Number.isFinite(night) ? night : 0, 0, 1) * 0.6;
    // A slight breath in the canvas. The silhouette and all passenger furniture are static.
    for (const { geometry, original } of animated) {
      const attribute = geometry.attributes.position;
      for (let i = 0; i < attribute.count; i++) {
        const k = i * 3, y = original[k + 1], z = original[k + 2];
        attribute.setX(i, original[k] + sailX(y, z, time) - sailX(y, z, 0));
      }
      attribute.needsUpdate = true; geometry.computeVertexNormals(); geometry.computeBoundingSphere();
    }
  }
  update(0, 0);
  return {
    group, update,
    dispose() {
      if (disposed) return; disposed = true; group.removeFromParent();
      for (const entry of previous) entry.object.visible = entry.visible;
      for (const geometry of geometries) geometry.dispose(); for (const material of materials) material.dispose(); buckets.clear();
    },
  };
}
