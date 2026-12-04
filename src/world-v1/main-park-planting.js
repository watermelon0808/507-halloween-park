import {InstancedMesh, Matrix4, Quaternion, Raycaster, Vector3} from 'three';

// The entrance beds are paved, turfed and bare-soil strips that meet on hard edges, and
// the soil strips carry nothing at all - from the door they read as empty dirt. This
// plants them with the world's own fern/shrub meshes, instanced so the whole pass costs
// one draw call per source, and only where the ground underneath is actually planting
// ground (soil or turf), never on paving or cobbles.
const GROUND_NO_PLANT = /pave|cobble|kerb|granite|slate|chalk|brass|water|marble|chalk|trim|step|sill|rim/i;
const PLANTABLE = /soil|meadow|turf/i;   // the bed strips are lawn after the ground pass

// The bare ground outside the gate is one big soil sheet (measured from the served
// scene: z 88..100 across the full width, plus the strips beside the forecourt). This
// walks a grid over the entrance area and plants every soil sample, so beds stop
// reading as empty dirt, while paving and the lawns are left alone.
function candidatePositions() {
  const points = [];
  // Only the two planted strips beside the towers: soil patches also occur scattered
  // across the paving apron, and planting those reads as weeds growing out of stone.
  for (let z = 18; z <= 58; z += 1.5) {
    for (const side of [-1, 1]) {
      for (let offset = 20; offset <= 30; offset += 1.5) points.push([side * offset, z]);
    }
  }
  return points;
}

export function installMainParkPlanting(scene, wardrobeBounds) {
  const raycaster = new Raycaster();
  const down = new Vector3(0, -1, 0);

  // A source plant: the smallest fern/grass in the landscape set keeps the silhouette
  // believable at bed scale.
  let source = null;
  scene.traverse(node => {
    if (source || !node.isMesh) return;
    const material = Array.isArray(node.material) ? node.material[0] : node.material;
    const name = material?.name || '';
    if (!/fern|grass|shrub|periwinkle/i.test(name)) return;
    const box = node.geometry?.boundingBox;
    if (!box) node.geometry?.computeBoundingBox?.();
    const size = box ? Math.max(box.max.x - box.min.x, box.max.z - box.min.z, box.max.y - box.min.y) : 0;
    if (size < 0.25 || size > 2.2) return;
    source = node;
  });
  if (!source) return {placed: 0, reason: 'no source plant'};

  const meshes = [];
  scene.traverse(node => { if (node.isMesh) meshes.push(node); });

  const placements = [];
  for (const [nominalX, nominalZ] of candidatePositions()) {
    // Jitter first and test the jittered point: testing the nominal point let a plant
    // land on the paving beside a bed when the offset crossed the edge.
    const seed = Math.sin(nominalX * 12.9898 + nominalZ * 78.233) * 43758.5453;
    const rand = seed - Math.floor(seed);
    const rand2 = (rand * 9301 + 49297) % 233280 / 233280;
    const x = nominalX + (rand - 0.5) * 0.5;
    const z = nominalZ + (rand2 - 0.5) * 0.5;
    if (wardrobeBounds && x >= wardrobeBounds.minX - .25 && x <= wardrobeBounds.maxX + .25 &&
        z >= wardrobeBounds.minZ - .25 && z <= wardrobeBounds.maxZ + .25) continue;
    raycaster.set(new Vector3(x, 14, z), down);
    const hit = raycaster.intersectObjects(meshes, false)[0];
    if (!hit) continue;
    const material = Array.isArray(hit.object.material) ? hit.object.material[0] : hit.object.material;
    const name = material?.name || '';
    if (GROUND_NO_PLANT.test(name) || !PLANTABLE.test(name)) continue;
    if (hit.point.y < 3.2 || hit.point.y > 4.6) continue;
    // Second opinion from just above: beds have stone rims, so a rim overhead is fine,
    // but a walkable surface overhead means the sample is really out on the paving.
    raycaster.set(new Vector3(x, hit.point.y + 1.2, z), down);
    const above = raycaster.intersectObjects(meshes, false)[0];
    const aboveMat = above ? (Array.isArray(above.object.material) ? above.object.material[0] : above.object.material) : null;
    if (above && above.distance < 1.1 && /pave|cobble|kerb/i.test(aboveMat?.name || '')) continue;
    placements.push({x, z, y: hit.point.y, rand, rand2});
  }
  if (!placements.length) return {placed: 0, reason: 'no plantable ground'};

  const geometry = source.geometry.clone();
  const material = Array.isArray(source.material) ? source.material[0].clone() : source.material.clone();
  // Colour the planting a shade darker than the lawn so beds read as beds, not grass.
  if (material.color) material.color.multiplyScalar(0.86);
  const mesh = new InstancedMesh(geometry, material, placements.length);
  mesh.name = 'main-park-planting';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const matrix = new Matrix4();
  const quaternion = new Quaternion();
  const scale = new Vector3();
  const position = new Vector3();
  placements.forEach((placement, index) => {
    const {rand, rand2} = placement;
    const size = 0.55 + rand * 0.55;
    quaternion.setFromAxisAngle(new Vector3(0, 1, 0), rand2 * Math.PI * 2);
    scale.set(size, size * (0.85 + rand2 * 0.4), size);
    position.set(placement.x, placement.y + 0.01, placement.z);
    matrix.compose(position, quaternion, scale);
    mesh.setMatrixAt(index, matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  scene.add(mesh);
  return {placed: placements.length, source: source.material?.name || ''};
}

export const MAIN_PARK_PLANTING = Object.freeze({candidateStrips: 'forecourt soil and lawn pockets'});
