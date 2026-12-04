/** Bake lamps onto the actual V04 Ferris mesh before loading the game. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';
import { Raycaster, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const folder = 'assets/world-v1/main-park-v5/attractions';
const file = folder + '/ferris-v04.glb';
const out = folder + '/ferris-light-mounts.json';
const source = await readFile(file);
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });
const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  .parseAsync(source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength), '');
const rotor = scene.getObjectByName('rotor');
const rim = rotor?.getObjectByName('Tripo_metal_ring_and_eight_lattice_spans');
if (!rim) throw new Error('Ferris workshop rim not found');
scene.updateMatrixWorld(true);
const ray = new Raycaster();
const origin = new Vector3();
const direction = new Vector3();
const tau = Math.PI * 2;
const rimLights = [];
const spokes = [];
const precision = value => +value.toFixed(5);

function mount(radius, angle, side) {
  origin.set(radius * Math.cos(angle), radius * Math.sin(angle), 14 * side);
  rotor.localToWorld(origin);
  direction.set(0, 0, -side).transformDirection(rotor.matrixWorld);
  ray.set(origin, direction);
  const hit = ray.intersectObject(rim, true)[0];
  if (!hit) return null;
  const point = rotor.worldToLocal(hit.point);
  point.z += .12 * side;
  return point.toArray().map(precision);
}

for (const side of [-1, 1]) {
  for (let i = 0; i < 168; i++) {
    const angle = i * tau / 168;
    for (const radius of [43.08, 42.87, 43.31, 42.63]) {
      const hit = mount(radius, angle, side);
      if (!hit) continue;
      rimLights.push([...hit, precision(angle + Math.PI / 2)]);
      break;
    }
  }
  for (let i = 0; i < 8; i++) {
    const angle = i * tau / 8;
    for (let radius = 7; radius < 40; radius += 2.15) {
      for (const offset of [0, .017, -.017, .04, -.04]) {
        const hit = mount(radius, angle + offset, side);
        if (!hit) continue;
        spokes.push([...hit, precision(angle)]);
        break;
      }
    }
  }
}
if (rimLights.length !== 336 || spokes.length !== 256) throw new Error('Workshop lighting measurement changed');
await mkdir(dirname(out), { recursive: true });
const document = {
  modelSha256: createHash('sha256').update(source).digest('hex'),
  coordinates: 'rotor-local Three.js XYZ metres, final column is rotation around local Z in radians',
  rimLights, spokes,
};
await writeFile(out, JSON.stringify(document) + '\n', 'utf8');
console.log(`Baked ${rimLights.length} rim fixtures and ${spokes.length} spoke fixtures into ${out}`);
