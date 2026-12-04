import * as THREE from 'three';
import { WORLD_V1_DATA } from './terrain-data.js';
import { getGroundSurface } from './terrain-rules.js';
import { PARK_NIGHT_LOOK } from './park-night-look.js';

const MOON_LAKE = WORLD_V1_DATA.waters.find(water => water.id === 'moon');
const ROLL_HZ = .02;
const TAU = 2 * Math.PI;
const { smoothstep } = THREE.MathUtils;
const DAY_MIST = new THREE.Color('#a5b9ca');
const NIGHT_MIST = new THREE.Color('#718bb4');

// The lake offsets are fractions of the runtime lake's horizontal radii.
// A patch is [x, z, width, thickness, phase, minimumQuality].
const LAKE_LAYERS = [
  { height: .3, opacity: .25, daylight: .076, patches: [
    [-.28, .60, 74, 1.24, .3, 0], [.28, .55, 80, 1.15, 2.7, 0],
    [-.43, -.35, 78, 1.36, 4.1, 0], [.41, -.50, 82, 1.18, 5.4, 0],
  ] },
  { height: 1.2, opacity: .24, daylight: .049, patches: [
    [.23, .70, 72, 2.08, 1.5, 0], [-.45, .25, 82, 1.85, 4.1, 0],
    [.45, -.10, 80, 2.2, 2.4, 1], [-.37, -.53, 82, 2.0, 5.9, 1],
  ] },
  { height: 2.4, opacity: .18, daylight: .028, patches: [
    [-.28, .68, 76, 2.55, 2.5, 0], [.44, .16, 82, 2.3, 5.6, 0],
    [-.43, -.27, 81, 2.66, 4.4, 1], [.27, -.48, 82, 2.4, .8, 2],
  ] },
];

const STREET_PATCHES = [
  [-11, 10, 16, .76, .4, 0], [11, -16, 18, .74, 1.8, 0],
  [-12, 32, 18, .68, 4, 0], [14, 42, 19, .79, 3.2, 1],
  [-4.2, -91, 11, .92, 5.8, 0], [4.2, -113, 13, .86, 4.8, 0],
  [-4.0, -139, 11, .96, 2.1, 0], [4.1, -158, 15, .92, .1, 1],
  [13, -188, 18, .76, 3.7, 0], [-13, -203, 17, .68, 2.7, 0],
  [15, -210, 16, .70, 5.5, 1], [-15, -185, 16, .77, 1.2, 2],
];

function makeMistMap() {
  const width = 128;
  const height = 64;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1);
      const v = y / (height - 1) * 2 - 1;
      const ends = smoothstep(u, 0, .25) * (1 - smoothstep(u, .75, 1));
      const flow = .19 * Math.sin(u * 23) + .11 * Math.cos(u * 43 + v * 2.4);
      const thickness = .76 + .17 * Math.sin(u * 20 + .8);
      const density = Math.exp(-4.5 * ((v - flow) / thickness)**2)
        * (1 - smoothstep(Math.abs(v), .65, 1));
      const puffs = .67 + .21 * Math.sin(u * 29 + v * 3 + .9)
        + .12 * Math.sin(u * 49 - v * 11);
      const pixel = (y * width + x) * 4;
      data[pixel] = data[pixel + 1] = data[pixel + 2] = 255;
      data[pixel + 3] = Math.round(255 * ends * density * puffs);
    }
  }
  const map = new THREE.DataTexture(data, width, height);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function createParkNightMist({ scene }) {
  const group = new THREE.Group();
  group.name = 'ParkNightMist';
  group.visible = false;
  const geometry = new THREE.PlaneGeometry(1, 1);
  const map = makeMistMap();
  const transform = new THREE.Object3D();
  const color = new THREE.Color();
  const patches = LAKE_LAYERS.map(({ height, opacity, daylight, patches: placements }) => ({
    name: `ParkLakeMist-${height}m`,
    opacity, daylight,
    range: 285,
    drift: 3.1,
    placements: placements.map(([x, z, ...shape]) => [
      MOON_LAKE.center.x + x * MOON_LAKE.radii.x,
      MOON_LAKE.center.z + z * MOON_LAKE.radii.z,
      MOON_LAKE.surface + height, ...shape,
    ]),
  }));
  patches.push({
    name: 'ParkGroundMist-0.5m',
    opacity: .16,
    daylight: 0,
    range: 83,
    drift: .85,
    placements: STREET_PATCHES.map(([x, z, ...shape]) => [
      x, z, (getGroundSurface({ x, y: 5.3, z }, { layer: 'ground' })?.height ?? 4) + .5,
      ...shape,
    ]),
  });
  const layers = patches.map(layer => {
    const material = new THREE.MeshBasicMaterial({
      map, color: PARK_NIGHT_LOOK.fog, transparent: true, depthWrite: false, alphaTest: .008,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, layer.placements.length);
    mesh.name = layer.name;
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    return { ...layer, material, mesh };
  });
  scene.add(group);

  function update({ nightBlend, time, camera, quality = 'medium', reducedMotion = false, enabled = true, opacityScale = 1 }) {
    const strength = smoothstep(nightBlend, .12, .95);
    group.visible = enabled && camera.position.y < 70;
    if (!group.visible) return;

    const level = quality === 'high' ? 2 : quality === 'low' ? 0 : 1;
    const turn = reducedMotion ? 0 : time * ROLL_HZ * TAU;
    const cameraPosition = camera.position;
    color.copy(DAY_MIST).lerp(NIGHT_MIST, strength);
    for (const { opacity, daylight, range, drift, placements, material, mesh } of layers) {
      material.opacity = THREE.MathUtils.lerp(daylight, opacity, strength) * (level === 0 ? .75 : 1) * opacityScale;
      material.color.copy(color);
      if (material.opacity < .01) { mesh.visible = false; mesh.count = 0; continue; }
      let count = 0;
      for (const [baseX, baseZ, baseY, width, thickness, phase, minimumQuality] of placements) {
        if (minimumQuality > level) continue;
        const motion = turn + phase;
        const x = baseX + drift * Math.sin(motion);
        const z = baseZ + drift * .37 * Math.cos(motion);
        const dx = cameraPosition.x - x;
        const dz = cameraPosition.z - z;
        const distance = Math.hypot(dx, dz);
        const near = smoothstep(distance, 8, 27);
        const far = 1 - smoothstep(distance, range - 44, range);
        const size = near * far;
        if (size < .03) continue;
        transform.position.set(x, baseY + .09 * Math.sin(motion * .5), z);
        transform.rotation.y = Math.atan2(dx, dz) + .35 * Math.sin(phase);
        transform.scale.set(width * size, thickness * size, 1);
        transform.updateMatrix();
        mesh.setMatrixAt(count++, transform.matrix);
      }
      mesh.count = count;
      mesh.visible = count > 0;
      if (count) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  function dispose() {
    group.removeFromParent();
    for (const { material, mesh } of layers) {
      mesh.dispose();
      material.dispose();
    }
    geometry.dispose();
    map.dispose();
  }

  return { update, dispose };
}
