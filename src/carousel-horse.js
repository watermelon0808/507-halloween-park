import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

let shared;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function horseGeometry() {
  const buckets = { coat: [], mane: [], saddle: [], gold: [], dark: [] }, bases = new Set();
  const base = geometry => (bases.add(geometry), geometry);
  const sphere = base(new THREE.SphereGeometry(1, 12, 8));
  const dummy = new THREE.Object3D();
  function add(bucket, geometry, position = V(0, 0, 0), scale = V(1, 1, 1), rotation = V(0, 0, 0)) {
    dummy.position.copy(position); dummy.scale.copy(scale); dummy.rotation.set(rotation.x, rotation.y, rotation.z); dummy.updateMatrix();
    const copy = geometry.index ? geometry.toNonIndexed() : geometry.clone(); copy.applyMatrix4(dummy.matrix); buckets[bucket].push(copy);
  }
  function ellipsoid(bucket, position, scale, rotation) { add(bucket, sphere, V(...position), V(...scale), rotation ? V(...rotation) : undefined); }
  function beam(bucket, a, b, radius) {
    const from = V(...a), to = V(...b), delta = to.clone().sub(from);
    const canonical = base(new THREE.CylinderGeometry(radius, radius, from.distanceTo(to), 8));
    canonical.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), delta.normalize())); canonical.translate(...from.add(to).multiplyScalar(0.5).toArray());
    add(bucket, canonical);
  }
  function curve(bucket, points, radius, segments = 18) {
    add(bucket, base(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => V(...p))), segments, radius, 5, false)));
  }
  function profile(bucket, shape, depth, bevel = 0.025, x = 0) {
    const geometry = base(new THREE.ExtrudeGeometry(shape, { depth, steps: 1, curveSegments: 10, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2 }));
    geometry.rotateY(-Math.PI / 2); geometry.translate(depth / 2 + x, 0, 0); add(bucket, geometry);
  }
  ellipsoid('coat', [0, 0.015, 0.02], [0.4, 0.42, 0.83]);
  ellipsoid('coat', [0, -0.02, -0.48], [0.35, 0.43, 0.34]);
  ellipsoid('coat', [0, -0.03, 0.48], [0.395, 0.43, 0.36]);
  const neck = new THREE.Shape(); neck.moveTo(-0.45, -0.2);
  neck.bezierCurveTo(-0.79, -0.1, -0.91, 0.22, -0.97, 0.52);
  neck.bezierCurveTo(-1.03, 0.55, -1.16, 0.55, -1.27, 0.6);
  neck.bezierCurveTo(-1.42, 0.64, -1.54, 0.77, -1.48, 0.89);
  neck.lineTo(-1.23, 1.05); neck.bezierCurveTo(-1.12, 1.13, -1.14, 1.26, -0.98, 1.23);
  neck.bezierCurveTo(-0.82, 1.23, -0.77, 1.05, -0.72, 0.86);
  neck.bezierCurveTo(-0.6, 0.58, -0.42, 0.4, -0.22, 0.29); neck.closePath();
  profile('coat', neck, 0.23, 0.065);
  for (const x of [-0.135, 0.135]) {
    ellipsoid('coat', [x, 1.3, -0.98], [0.065, 0.135, 0.055], [-0.18, 0, x < 0 ? 0.12 : -0.12]);
    ellipsoid('mane', [x, 1.315, -1.025], [0.032, 0.082, 0.013], [-0.18, 0, 0]);
  }
  const mane = new THREE.Shape(); mane.moveTo(-1.0, 1.24);
  mane.bezierCurveTo(-0.82, 1.37, -0.72, 1.1, -0.62, 0.87);
  mane.lineTo(-0.48, 0.75); mane.lineTo(-0.51, 0.64); mane.lineTo(-0.34, 0.55); mane.lineTo(-0.4, 0.44);
  mane.lineTo(-0.21, 0.33); mane.lineTo(-0.35, 0.22); mane.bezierCurveTo(-0.65, 0.51, -0.74, 0.9, -0.91, 1.19); mane.closePath();
  profile('mane', mane, 0.12, 0.016);
  curve('mane', [[0, 0.17, 0.76], [0.05, 0.18, 1.02], [0.12, -0.08, 1.24], [0.03, -0.5, 1.19], [-0.04, -0.69, 1.0]], 0.105);
  ellipsoid('mane', [-0.04, -0.68, 1.01], [0.11, 0.14, 0.14]);
  // Alternating raised foreleg and reaching hind legs give the traditional galloping silhouette.
  const legs = [
    [[-0.28, -0.21, -0.47], [-0.3, -0.6, -0.7], [-0.3, -0.98, -0.96]],
    [[0.28, -0.21, -0.47], [0.31, -0.54, -0.7], [0.31, -0.65, -0.38]],
    [[-0.28, -0.22, 0.46], [-0.3, -0.56, 0.69], [-0.3, -1.0, 0.55]],
    [[0.28, -0.22, 0.46], [0.31, -0.51, 0.69], [0.31, -0.88, 0.91]],
  ];
  for (const [shoulder, knee, foot] of legs) {
    beam('coat', shoulder, knee, 0.103); beam('coat', knee, foot, 0.065);
    ellipsoid('coat', shoulder, [0.13, 0.22, 0.16]); ellipsoid('coat', knee, [0.09, 0.1, 0.1]);
    ellipsoid('dark', [foot[0], foot[1] - 0.045, foot[2] - 0.035], [0.11, 0.095, 0.16]);
    ellipsoid('gold', [foot[0], foot[1] + 0.045, foot[2]], [0.077, 0.035, 0.09]);
  }
  const pad = new THREE.Shape(); pad.moveTo(-0.48, 0.36); pad.quadraticCurveTo(-0.45, 0.57, -0.3, 0.56);
  pad.quadraticCurveTo(0, 0.49, 0.35, 0.56); pad.lineTo(0.48, 0.37); pad.quadraticCurveTo(0, 0.19, -0.48, 0.36);
  profile('saddle', pad, 0.66, 0.02);
  const seat = new THREE.Shape(); seat.moveTo(-0.36, 0.51); seat.quadraticCurveTo(0, 0.49, 0.36, 0.51);
  seat.lineTo(0.34, 0.56); seat.quadraticCurveTo(0, 0.51, -0.34, 0.56); seat.closePath(); profile('mane', seat, 0.47, 0.015);
  for (const side of [-1, 1]) {
    curve('gold', [[side * 0.35, 0.4, -0.43], [side * 0.35, 0.31, 0], [side * 0.35, 0.4, 0.43]], 0.018, 12);
    const stirrup = base(new THREE.TorusGeometry(0.1, 0.018, 5, 14));
    add('gold', stirrup, V(side * 0.405, 0.025, 0.08), V(1, 1.3, 1), V(0, Math.PI / 2, 0));
    curve('gold', [[side * 0.22, 1.1, -1.16], [side * 0.23, 0.9, -1.28], [side * 0.19, 0.76, -1.45]], 0.018, 12);
    ellipsoid('dark', [side * 0.21, 1.055, -1.16], [0.035, 0.045, 0.04]);
    ellipsoid('dark', [side * 0.1, 0.825, -1.495], [0.028, 0.032, 0.014]);
    // These three handle/rein segments retain the original grip coordinates.
    beam('mane', [side * 0.2, 0.73, -1.1], [side * 0.2, 0.78, -0.24], 0.025);
  }
  beam('gold', [-0.24, 0.78, -0.24], [0.24, 0.78, -0.24], 0.04);
  curve('gold', [[-0.19, 0.8, -1.45], [0, 0.82, -1.51], [0.19, 0.8, -1.45]], 0.018, 10);
  curve('dark', [[-0.13, 0.69, -1.4], [0, 0.67, -1.43], [0.13, 0.69, -1.4]], 0.009, 10);
  const result = {};
  for (const [name, parts] of Object.entries(buckets)) {
    result[name] = mergeGeometries(parts);
    // The seated eye is local y=1.25. Bow the neck while preserving the seat
    // and the original hand bar (z=-0.24, y=0.78) exactly.
    if (name !== 'saddle') {
      const positions = result[name].attributes.position, normals = result[name].attributes.normal, normal = V(0, 0, 0);
      for (let i = 0; i < positions.count; i++) {
        const y = positions.getY(i), z = positions.getZ(i);
        const forward = THREE.MathUtils.smoothstep(-z, 0.4, 0.85);
        const upper = THREE.MathUtils.smoothstep(y, 0.6, 1.4);
        positions.setY(i, y - 0.38 * forward * upper);
        const ty = THREE.MathUtils.clamp((y - 0.6) / 0.8, 0, 1), tz = THREE.MathUtils.clamp((-z - 0.4) / 0.45, 0, 1);
        const ny = normals.getY(i) / (1 - 0.38 * forward * 6 * ty * (1 - ty) / 0.8);
        normal.set(normals.getX(i), ny, normals.getZ(i) - 0.38 * upper * 6 * tz * (1 - tz) / 0.45 * ny).normalize();
        normals.setXYZ(i, normal.x, normal.y, normal.z);
      }
    }
    result[name].computeBoundingBox(); result[name].computeBoundingSphere();
    for (const part of parts) part.dispose();
  }
  for (const geometry of bases) geometry.dispose();
  return result;
}

// Local -Z is the horse's forward direction. Shared baked meshes keep eight horses to 40 draws.
export function createCarouselHorse({ coat, mane, saddle, gold, dark }) {
  shared ||= horseGeometry();
  const group = new THREE.Group(); group.name = 'carved-carousel-horse';
  for (const [part, material] of Object.entries({ coat, mane, saddle, gold, dark })) {
    const mesh = new THREE.Mesh(shared[part], material); mesh.name = `carousel-horse-${part}`; mesh.receiveShadow = true; group.add(mesh);
  }
  return group;
}
