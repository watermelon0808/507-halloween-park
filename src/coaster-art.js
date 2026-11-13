import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const UP = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;

// All additions stay below the original rails or on the existing cart parents.
// No collision, passenger anchor or curve is changed by this visual layer.
export function decorateCoasterArt({ root, surfaces, track }) {
  const geometries = new Set(), materials = new Set(), additions = [], legacy = [];
  const wheelSets = [];
  const ownGeometry = geometry => (geometries.add(geometry), geometry);
  const material = properties => { const value = new THREE.MeshStandardMaterial(properties); materials.add(value); return value; };
  const enamel = ['#315d63', '#763e48'].map(color => material({ color, roughness: 0.37, metalness: 0.3 }));
  const metal = material({ color: '#ffffff', vertexColors: true, roughness: 0.43, metalness: 0.76 });
  const interior = material({ color: '#ffffff', vertexColors: true, roughness: 0.84, metalness: 0.02 });
  const wheelMaterial = material({ color: '#ffffff', vertexColors: true, roughness: 0.62, metalness: 0.32 });
  const trussMaterial = material({ color: '#314b4b', roughness: 0.58, metalness: 0.6 });
  const cube = ownGeometry(new THREE.BoxGeometry(1, 1, 1));
  const cylinder = ownGeometry(new THREE.CylinderGeometry(1, 1, 1, 8));
  const orb = ownGeometry(new THREE.SphereGeometry(1, 12, 8));
  const rounded = ownGeometry(new RoundedBoxGeometry(1, 1, 1, 1, 0.12));
  const dummy = new THREE.Object3D();
  const copper = '#b99253', iron = '#29343b';
  let disposed = false;

  function piece(list, geometry, p = [0, 0, 0], s = [1, 1, 1], color = '#ffffff', r = [0, 0, 0]) {
    dummy.position.set(...p); dummy.rotation.set(...r); dummy.scale.set(...s); dummy.updateMatrix();
    list.push({ geometry, matrix: dummy.matrix.clone(), color });
  }
  function merged(list, colored = false) {
    const pieces = list.map(part => {
      let geometry = part.geometry.clone();
      if (geometry.index) { const flat = geometry.toNonIndexed(); geometry.dispose(); geometry = flat; }
      geometry.applyMatrix4(part.matrix);
      if (colored) {
        const color = new THREE.Color(part.color), data = new Float32Array(geometry.attributes.position.count * 3);
        for (let i = 0; i < data.length; i += 3) { data[i] = color.r; data[i + 1] = color.g; data[i + 2] = color.b; }
        geometry.setAttribute('color', new THREE.BufferAttribute(data, 3));
      }
      return geometry;
    });
    const result = mergeGeometries(pieces, false);
    pieces.forEach(geometry => geometry.dispose());
    result.computeBoundingSphere(); return ownGeometry(result);
  }
  function tube(points, radius = 0.03, segments = 40, closed = false) {
    return ownGeometry(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), segments, radius, 5, closed));
  }
  function mesh(parent, geometry, mat, name, castShadow = false) {
    const value = new THREE.Mesh(geometry, mat); value.name = name;
    value.castShadow = castShadow; value.receiveShadow = true; parent.add(value); return value;
  }
  function frameGroup(parent, name) {
    const group = new THREE.Group(); group.name = name; group.userData.decorative = true;
    parent.add(group); additions.push(group); return group;
  }
  function batch(parent, geometry, mat, matrices, name) {
    const value = new THREE.InstancedMesh(geometry, mat, matrices.length); value.name = name;
    matrices.forEach((matrix, index) => value.setMatrixAt(index, matrix));
    value.computeBoundingSphere(); value.receiveShadow = true; parent.add(value); return value;
  }
  function beamMatrix(a, b, radius) {
    const delta = b.clone().sub(a);
    return new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, delta.clone().normalize()), new THREE.Vector3(radius, delta.length(), radius));
  }

  const outline = (angle, width, length) => new THREE.Vector3(
    Math.sign(Math.cos(angle)) * Math.abs(Math.cos(angle)) ** 0.48 * width,
    0,
    Math.sign(Math.sin(angle)) * Math.abs(Math.sin(angle)) ** 0.48 * length,
  );
  const lip = [];
  function makeShell() {
    const vertices = [], uvs = [], indices = [], count = 64;
    for (let ring = 0; ring < 4; ring++) for (let i = 0; i <= count; i++) {
      const angle = i / count * TAU, point = outline(angle, ring < 2 ? 0.98 : 0.73, ring < 2 ? 1.36 : 0.91);
      const top = 0.54 + Math.max(0, -Math.sin(angle)) ** 5 * 0.18;
      if (ring === 0) { point.multiplyScalar(0.9); point.y = -0.19; }
      else if (ring === 1 || ring === 2) point.y = top;
      else point.y = -0.14;
      vertices.push(...point.toArray()); uvs.push(i / count, ring / 3);
      if (ring === 1 && i < count) lip.push(point.clone().add(new THREE.Vector3(0, 0.025, 0)));
    }
    for (let ring = 0; ring < 4; ring++) for (let i = 0; i < count; i++) {
      const a = ring * (count + 1) + i, b = ((ring + 1) % 4) * (count + 1) + i;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices); geometry.computeVertexNormals();
    return ownGeometry(geometry);
  }
  const shellParts = [];
  piece(shellParts, makeShell());
  for (const side of [-1, 1]) piece(shellParts, rounded, [side * 0.94, 0.2, 0.02], [0.13, 0.39, 1.92]);
  const shellGeometry = merged(shellParts);

  const metals = [];
  piece(metals, tube(lip, 0.027, 80, true), [0, 0, 0], [1, 1, 1], copper);
  for (const x of [-0.53, 0.53]) piece(metals, rounded, [x, -0.17, 0], [0.15, 0.19, 2.16], iron);
  for (const z of [-0.8, 0.8]) {
    piece(metals, cylinder, [0, -0.25, z], [0.045, 1.94, 0.045], iron, [0, 0, Math.PI / 2]);
    for (const x of [-0.82, 0.82]) {
      piece(metals, rounded, [x, -0.31, z], [0.2, 0.3, 0.42], iron);
      piece(metals, cube, [x, -0.57, z], [0.09, 0.36, 0.1], iron);
    }
  }
  for (const side of [-1, 1]) {
    piece(metals, tube([new THREE.Vector3(side * 0.994, 0.21, -1.01), new THREE.Vector3(side * 1.01, 0.29, 0), new THREE.Vector3(side * 0.994, 0.21, 1.01)], 0.025, 28), [0, 0, 0], [1, 1, 1], copper);
  }
  piece(metals, tube([new THREE.Vector3(-0.62, 0.49, -0.63), new THREE.Vector3(-0.62, 0.78, -0.63), new THREE.Vector3(0, 0.82, -0.63), new THREE.Vector3(0.62, 0.78, -0.63), new THREE.Vector3(0.62, 0.49, -0.63)], 0.035, 40), [0, 0, 0], [1, 1, 1], copper);
  for (const z of [-1.46, 1.44]) piece(metals, rounded, [0, -0.08, z], [0.42, 0.13, 0.3], iron);
  const metalGeometry = merged(metals, true);

  function makeInterior(ghost) {
    const parts = [];
    for (let i = 0; i < 7; i++) piece(parts, rounded, [(i - 3) * 0.195, 0.09, -0.03], [0.185, 0.08, 1.57], i % 2 ? '#755234' : '#89613d');
    piece(parts, rounded, [0, 0.28, -0.1], [1.38, 0.14, 1.12], '#513e32');
    piece(parts, rounded, [0, 0.395, -0.1], [1.34, 0.11, 1.08], '#362c3d');
    piece(parts, rounded, [0, 0.48, -0.1], [1.28, 0.06, 1.02], '#684252');
    piece(parts, rounded, [0, 0.8, 0.63], [1.38, 0.78, 0.19], '#3c3038');
    piece(parts, rounded, [0, 0.82, 0.514], [1.23, 0.66, 0.085], '#684252');
    for (const x of [-0.62, 0.62]) piece(parts, rounded, [x, 0.87, 0.59], [0.12, 0.6, 0.2], '#44323b');
    if (ghost) {
      const shape = new THREE.Shape(); shape.moveTo(-0.15, -0.09); shape.lineTo(-0.15, 0.035);
      shape.bezierCurveTo(-0.15, 0.22, 0.15, 0.22, 0.15, 0.035); shape.lineTo(0.15, -0.09);
      shape.lineTo(0.075, -0.055); shape.lineTo(0, -0.105); shape.lineTo(-0.075, -0.055); shape.closePath();
      const ghostGeometry = ownGeometry(new THREE.ExtrudeGeometry(shape, { depth: 0.025, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 1, curveSegments: 6 }));
      piece(parts, ghostGeometry, [0, 0.43, -1.37], [1, 1, 1], '#d8d8c7', [0, Math.PI, 0]);
    } else {
      for (const x of [-0.075, 0, 0.075]) piece(parts, orb, [x, 0.49, -1.378], [0.1, 0.155, 0.09], '#d58c3d');
      piece(parts, cylinder, [0, 0.666, -1.38], [0.025, 0.07, 0.025], '#53634b', [0, 0, -0.18]);
    }
    const faceZ = ghost ? -1.417 : -1.474;
    for (const x of [-0.055, 0.055]) piece(parts, orb, [x, 0.495, faceZ], [0.025, 0.037, 0.011], '#202a2e');
    piece(parts, rounded, [0, 0.42, faceZ - 0.001], [0.055, 0.026, 0.015], '#202a2e');
    return merged(parts, true);
  }
  const interiorGeometries = [makeInterior(false), makeInterior(true)];

  const wheelParts = [];
  piece(wheelParts, ownGeometry(new THREE.CylinderGeometry(0.23, 0.23, 0.16, 16)), [0, 0, 0], [1, 1, 1], '#141b20');
  const rim = ownGeometry(new THREE.TorusGeometry(0.153, 0.028, 4, 12));
  for (const y of [-0.087, 0.087]) {
    piece(wheelParts, rim, [0, y, 0], [1, 1, 1], '#a38d67', [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 4; i++) piece(wheelParts, cube, [0, y, 0], [0.255, 0.024, 0.025], '#6c7779', [0, i * Math.PI / 4, 0]);
  }
  piece(wheelParts, ownGeometry(new THREE.CylinderGeometry(0.075, 0.075, 0.2, 10)), [0, 0, 0], [1, 1, 1], '#a9926e');
  const wheelGeometry = merged(wheelParts, true);
  const wheelDefinitions = [];
  for (const x of [-0.85, 0.85]) for (const z of [-0.8, 0.8]) {
    wheelDefinitions.push({ position: new THREE.Vector3(x, -0.25, z), rotation: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)), scale: 1, kind: 'load' });
    wheelDefinitions.push({ position: new THREE.Vector3(Math.sign(x) * 0.75, -0.62, z), rotation: new THREE.Quaternion(), scale: 0.51, kind: 'guide' });
    wheelDefinitions.push({ position: new THREE.Vector3(Math.sign(x) * 0.67, -0.87, z), rotation: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)), scale: 0.45, kind: 'upstop' });
  }
  for (let i = 0; i < 4; i++) {
    const cart = root.getObjectByName(`coaster-cart-${i}`);
    if (!cart) continue;
    for (const child of cart.children) { legacy.push({ child, visible: child.visible }); child.visible = false; }
    const group = frameGroup(cart, `coaster-art-car-${i}`);
    group.userData.seat = { x: 0, y: 0.51, z: -0.1 };
    mesh(group, shellGeometry, enamel[i % 2], `coaster-art-shell-${i}`, true);
    mesh(group, metalGeometry, metal, `coaster-art-metal-${i}`);
    mesh(group, interiorGeometries[i % 2], interior, `coaster-art-interior-${i}`);
    const wheels = batch(group, wheelGeometry, wheelMaterial, wheelDefinitions.map(() => new THREE.Matrix4()), `coaster-art-wheels-${i}`);
    wheels.userData.wheels = wheelDefinitions.map(wheel => ({ kind: wheel.kind, position: wheel.position.toArray() }));
    wheelSets.push(wheels);
  }

  const supportGroup = frameGroup(root, 'coaster-art-track');
  const spinePoints = Array.from({ length: 241 }, (_, i) => track.getPointAt(i / 240).add(new THREE.Vector3(0, -0.83, 0)));
  const spine = ownGeometry(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spinePoints, true), 240, 0.14, 6, true));
  mesh(supportGroup, spine, trussMaterial, 'coaster-art-spine');
  const braceMatrices = [], baseMatrices = [], boltMatrices = [];
  function clearFoot(point) {
    return Math.hypot(point.x - 11, point.z + 3.5) > 4.5
      && Math.hypot(point.x - 11, point.z + 6) > 3
      && !(Math.abs(point.x - 17) < 3.3 && point.z > -54 && point.z < -24);
  }
  for (let i = 0; i < 80; i++) {
    const p = track.getPointAt(i / 80), next = track.getPointAt((i + 1) / 80);
    const tangent = track.getTangentAt(i / 80), side = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
    const low = p.clone().add(new THREE.Vector3(0, -0.83, 0));
    for (const sign of [-1, 1]) braceMatrices.push(beamMatrix(low, p.clone().addScaledVector(side, sign * 0.67).add(new THREE.Vector3(0, -0.16, 0)), 0.038));
    braceMatrices.push(beamMatrix(low, next.clone().addScaledVector(side, (i % 2 ? 1 : -1) * 0.67).add(new THREE.Vector3(0, -0.16, 0)), 0.035));
  }
  const feet = [];
  function foot(point) {
    if (!clearFoot(point)) return;
    feet.push({ x: point.x, y: 0, z: point.z });
    baseMatrices.push(new THREE.Matrix4().compose(new THREE.Vector3(point.x, 0.11, point.z), new THREE.Quaternion(), new THREE.Vector3(1.15, 0.22, 1.15)));
    for (const x of [-0.37, 0.37]) for (const z of [-0.37, 0.37]) boltMatrices.push(new THREE.Matrix4().compose(new THREE.Vector3(point.x + x, 0.26, point.z + z), new THREE.Quaternion(), new THREE.Vector3(0.055, 0.1, 0.055)));
  }
  for (let i = 0; i < 16; i++) {
    const p = track.getPointAt(i / 16);
    if (!clearFoot(p)) continue;
    foot(p);
    if (p.y < 6) continue;
    const tangent = track.getTangentAt(i / 16), side = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
    const ground = p.clone().addScaledVector(side, (i % 2 ? -1 : 1) * 2.1); ground.y = 0.28;
    if (!clearFoot(ground)) continue;
    foot(ground); braceMatrices.push(beamMatrix(ground, p.clone().add(new THREE.Vector3(0, -1.1, 0)), 0.07));
  }
  batch(supportGroup, cylinder, trussMaterial, braceMatrices, 'coaster-art-lattice');
  batch(supportGroup, cube, surfaces.stone, baseMatrices, 'coaster-art-foundations');
  batch(supportGroup, cylinder, surfaces.iron, boltMatrices, 'coaster-art-anchor-bolts');
  supportGroup.userData.feet = feet;
  supportGroup.userData.clearances = { ticket: { x: 11, z: -3.5, radius: 4.5 }, boarding: { x: 11, z: -6, radius: 3 }, northWalk: { x: 17, halfWidth: 3.3, minZ: -54, maxZ: -24 } };

  const spin = new THREE.Quaternion(), orientation = new THREE.Quaternion(), matrix = new THREE.Matrix4(), scale = new THREE.Vector3();
  const distancePerClock = track.getLength() * 0.014;
  function update(time, night = 0) {
    if (disposed) return;
    const t = Number.isFinite(time) ? time : 0;
    const blend = THREE.MathUtils.clamp(Number.isFinite(night) ? night : 0, 0, 1);
    for (const value of enamel) { value.emissive.copy(value.color); value.emissiveIntensity = 0.015 + blend * 0.025; }
    for (const wheels of wheelSets) {
      wheelDefinitions.forEach((wheel, index) => {
        spin.setFromAxisAngle(UP, -t * distancePerClock / (0.23 * wheel.scale));
        orientation.copy(wheel.rotation).multiply(spin); scale.setScalar(wheel.scale);
        matrix.compose(wheel.position, orientation, scale); wheels.setMatrixAt(index, matrix);
      });
      wheels.instanceMatrix.needsUpdate = true;
    }
  }
  update(0, 0);
  for (const wheels of wheelSets) wheels.computeBoundingSphere();
  return {
    update,
    dispose() {
      if (disposed) return;
      disposed = true; additions.forEach(group => group.removeFromParent());
      legacy.forEach(({ child, visible }) => { child.visible = visible; });
      geometries.forEach(geometry => geometry.dispose()); materials.forEach(value => value.dispose());
    },
  };
}
