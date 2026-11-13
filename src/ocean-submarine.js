import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { OCEAN_TRANSPORTS, getOceanSubPose } from './ocean-rules.js';

const TAU = Math.PI * 2;

function merge(parts) {
  const normalized = parts.map(geometry => geometry.index ? geometry.toNonIndexed() : geometry);
  const geometry = mergeGeometries(normalized);
  geometry.computeBoundingSphere();
  for (const part of new Set([...parts, ...normalized])) part.dispose();
  return geometry;
}

function box(width, height, depth, x, y, z, yaw = 0) {
  return new THREE.BoxGeometry(width, height, depth).rotateY(yaw).translate(x, y, z);
}

function beam(a, b, radius) {
  const delta = b.clone().sub(a);
  const geometry = new THREE.CylinderGeometry(radius, radius, delta.length(), 7);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()));
  return geometry.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

function triangle(vertices) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
  geometry.computeVertexNormals();
  return geometry;
}

function stoneTexture() {
  const size = 32, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const vein = Math.abs(Math.sin(x * 0.47 + Math.sin(y * 0.38) * 1.8));
    const grain = ((x * 31 + y * 73) % 17) / 17;
    const shade = Math.round(192 + vein * 39 + grain * 18);
    const index = (y * size + x) * 4;
    data[index] = shade; data[index + 1] = shade; data[index + 2] = shade - 6; data[index + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.repeat.set(5, 2); texture.needsUpdate = true;
  return texture;
}

function templates(mat) {
  const hull = merge([
    new THREE.SphereGeometry(1, 24, 8, 0, TAU, Math.PI / 2, Math.PI / 2).scale(1.62, 1.05, 4.15).translate(0, -0.25, 0),
    new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2).scale(1.56, 1, 4.05).translate(0, -0.27, 0),
  ]);
  const brassParts = [];
  for (const z of [-3.45, -1.7, 0, 1.7, 3.45]) {
    const section = Math.sqrt(1 - (z / 4.2) ** 2);
    brassParts.push(new THREE.TorusGeometry(1, 0.035, 4, 24, Math.PI).scale(1.66 * section, 2.0 * section, 1).translate(0, -0.2, z));
  }
  for (const side of [-1, 1]) {
    brassParts.push(beam(new THREE.Vector3(side * 1.6, -0.15, -3.2), new THREE.Vector3(side * 1.6, -0.15, 3.2), 0.055));
    for (const z of [-2.8, -1.1, 1.1, 2.8]) brassParts.push(new THREE.SphereGeometry(0.055, 6, 4).translate(side * 1.63, -0.13, z));
    brassParts.push(triangle([side * 1.1, -0.55, 2.45, side * 2.2, -0.55, 3.65, side * 0.95, -0.55, 3.85]));
  }
  brassParts.push(triangle([0, -0.3, 3.3, 0, 0.62, 4.1, 0, -0.3, 4.45]));
  brassParts.push(new THREE.CylinderGeometry(0.31, 0.42, 0.7, 12, 1, true).rotateX(Math.PI / 2).translate(0, -0.55, 4.05));
  brassParts.push(new THREE.TorusGeometry(0.48, 0.055, 5, 20).translate(0, -0.55, 4.57));

  const cushions = [], lights = [];
  const seats = Array.from({ length: 8 }, (_, index) => {
    const side = index % 2 ? 1 : -1, x = side * 0.6, z = -2.55 + Math.floor(index / 2) * 1.7;
    const yaw = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    cushions.push(box(0.62, 0.16, 0.63, x, 0.15, z, yaw));
    cushions.push(box(0.62, 0.55, 0.12, x + Math.sin(yaw) * 0.28, 0.48, z + Math.cos(yaw) * 0.28, yaw));
    brassParts.push(box(0.48, 0.36, 0.49, x, -0.1, z, yaw));
    return { x, y: 0.23, z, yaw };
  });
  for (const side of [-1, 1]) {
    lights.push(box(0.04, 0.07, 6.2, side * 1.64, 0.13, 0));
    lights.push(new THREE.SphereGeometry(0.13, 8, 5).translate(side * 0.57, 0.05, -3.9));
  }
  const bladeParts = [];
  for (let index = 0; index < 3; index++) bladeParts.push(box(0.16, 0.68, 0.07, 0, 0.24, 0).rotateZ(index / 3 * TAU));
  return {
    seats,
    hull, brass: merge(brassParts), cushions: merge(cushions), lights: merge(lights), propeller: merge(bladeParts),
    canopy: new THREE.SphereGeometry(1, 24, 10, 0, TAU, 0, Math.PI / 2).scale(1.67, 2.0, 4.2).translate(0, -0.2, 0),
    stoneMaterial: mat('#8ea69b', { map: stoneTexture(), roughness: 0.83, metalness: 0.08 }),
    brassMaterial: mat('#bda16b', { metalness: 0.62, roughness: 0.44, side: THREE.DoubleSide }),
    cushionMaterial: mat('#2f7370', { roughness: 0.82, emissive: '#153c3b', emissiveIntensity: 0.2 }),
    lightMaterial: mat('#b3ffe1', { emissive: '#83e6cd', emissiveIntensity: 1.2, toneMapped: false }),
    glassMaterial: mat('#93d0d1', { transparent: true, opacity: 0.075, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, roughness: 0.14 }),
  };
}

export function addOceanSubmarines({ root, mat, attraction, animated }) {
  const parts = templates(mat);
  const transports = [];
  for (const [id, definition] of Object.entries(OCEAN_TRANSPORTS)) {
    const ship = new THREE.Group(); ship.name = `ocean-submarine-${id}`; root.add(ship);
    function part(name, geometry, material) {
      const object = new THREE.Mesh(geometry, material); object.name = `${name}-${id}`;
      ship.add(object); return object;
    }
    part('submarine-hull', parts.hull, parts.stoneMaterial);
    part('submarine-brass', parts.brass, parts.brassMaterial);
    part('submarine-seats', parts.cushions, parts.cushionMaterial);
    part('submarine-lights', parts.lights, parts.lightMaterial);
    const canopy = part('submarine-canopy', parts.canopy, parts.glassMaterial); canopy.renderOrder = 2;
    const propeller = part('submarine-propeller', parts.propeller, parts.brassMaterial); propeller.position.set(0, -0.55, 4.57);
    const seats = parts.seats.map((position, index) => {
      const anchor = new THREE.Object3D(); anchor.name = `ride-seat-${id}-${index}`;
      anchor.position.set(position.x, position.y, position.z); anchor.rotation.y = position.yaw; ship.add(anchor); return anchor;
    });
    let cachedProgress = NaN, cachedFrame;
    function frame(progress) {
      const t = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
      if (cachedProgress === t) return cachedFrame;
      const pose = getOceanSubPose(t, definition.direction);
      const position = new THREE.Vector3(pose.position.x, pose.position.y, pose.position.z);
      const target = new THREE.Vector3(pose.target.x, pose.target.y, pose.target.z);
      const up = new THREE.Vector3(pose.up.x, pose.up.y, pose.up.z);
      const quaternion = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(position, target, up));
      cachedProgress = t; cachedFrame = { position, quaternion }; return cachedFrame;
    }
    function update(progress) {
      const current = frame(progress);
      ship.position.copy(current.position); ship.quaternion.copy(current.quaternion);
      propeller.rotation.z = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0)) * TAU * 38;
    }
    function getSeatPose(index, progress) {
      const anchor = seats[index];
      if (!anchor) throw new RangeError('Submarine seat index is out of range');
      const current = frame(progress);
      const position = anchor.position.clone().applyQuaternion(current.quaternion).add(current.position);
      const rotation = current.quaternion.clone().multiply(anchor.quaternion);
      return {
        position,
        target: new THREE.Vector3(0, 0, -9).applyQuaternion(rotation).add(position),
        up: new THREE.Vector3(0, 1, 0).applyQuaternion(rotation),
      };
    }
    const start = getOceanSubPose(0, definition.direction).position, boarding = definition.boarding;
    const registered = attraction(id, definition.name, 'transport', start.x, start.z, [boarding.x, boarding.y, boarding.z], definition.seats, getSeatPose, definition.period);
    if (registered) {
      registered.position.y = start.y;
      registered.transport = true; registered.direction = definition.direction; registered.destination = definition.destination;
    }
    animated.push({ id, update });
    update(0);
    transports.push({ id, group: ship, propeller, seats, getSeatPose, update });
  }
  return transports;
}
