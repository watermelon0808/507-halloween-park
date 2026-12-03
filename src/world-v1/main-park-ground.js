import {Box3, Vector3} from 'three';

// The v5 ground ships as three overlapping sheets: meadow turf, a warm stone path border
// and bare soil. Walked at eye level they read as patches of brown, green and pale stone
// meeting on hard edges, and most of that soil is nowhere near a bed - it is just the
// ground of the outer field. Keep soil only where the entrance beds are, and let the
// lawn show everywhere else, so the ground reads as grass plus paving.
const BEDS = Object.freeze({minZ: 18, maxZ: 58, minAbsX: 16});

function inBedBand(box) {
  const centre = new Vector3();
  box.getCenter(centre);
  return centre.z >= BEDS.minZ && centre.z <= BEDS.maxZ && Math.abs(centre.x) >= BEDS.minAbsX;
}

export function installMainParkGround(scene) {
  let meadow = null;
  scene.traverse(node => {
    if (meadow || !node.isMesh) return;
    const material = Array.isArray(node.material) ? node.material[0] : node.material;
    if (material && /damp_meadow|meadow_turf/i.test(material.name || '')) meadow = material;
  });
  if (!meadow) return {retinted: 0, reason: 'no meadow material'};

  const soil = [];
  scene.traverse(node => {
    if (!node.isMesh) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    if (!materials.some(material => material && /soil/i.test(material.name || ''))) return;
    soil.push(node);
  });

  let retinted = 0;
  const box = new Box3();
  for (const node of soil) {
    box.setFromObject(node);
    if (!isFinite(box.min.x)) continue;
    if (inBedBand(box)) continue;      // the gate beds keep their soil
    node.material = meadow;
    retinted++;
  }
  return {retinted, kept: soil.length - retinted};
}

export const MAIN_PARK_GROUND_BEDS = BEDS;
