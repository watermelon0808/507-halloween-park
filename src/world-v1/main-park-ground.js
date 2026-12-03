import {Box3, Vector3} from 'three';

// The v5 ground ships as three overlapping sheets: meadow turf, a warm stone path border
// and bare soil. Walked at eye level they read as patches of brown, green and pale stone
// meeting on hard edges, and most of that soil is nowhere near a bed - it is just the
// ground of the outer field. Keep soil only where the entrance beds are, and let the
// lawn show everywhere else, so the ground reads as grass plus paving.
const BEDS = Object.freeze({minZ: 18, maxZ: 58, minAbsX: 16, maxAbsX: 29});

function inBedBand(box) {
  const centre = new Vector3();
  box.getCenter(centre);
  const absX = Math.abs(centre.x);
  return centre.z >= BEDS.minZ && centre.z <= BEDS.maxZ && absX >= BEDS.minAbsX && absX <= BEDS.maxAbsX;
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
    // Keep only the beds themselves: a soil sheet that also reaches far outside the
    // towers is the outer field, which reads as a brown patch under the wall.
    const insideTowers = box.min.x > -32 && box.max.x < 32;
    if (inBedBand(box) && insideTowers) continue;
    node.material = meadow;
    retinted++;
  }
  return {retinted, kept: soil.length - retinted};
}

export function hideLegacyEntranceDressing(scene) {
  let hidden = 0;
  scene.traverse(node => {
    if (!node.isMesh) return;
    // The retired "入园变装展厅" room, whose props were left standing on the lawn
    // outside the perimeter wall when the wardrobe moved to the east shop.
    if (!/^G_ROOM_entrance-costume-atelier/.test(node.name || '')) return;
    node.visible = false;
    hidden++;
  });
  return hidden;
}

export const MAIN_PARK_GROUND_BEDS = BEDS;
