import {Box3} from 'three';

// Sampling the ground from above shows the park is 67% one meadow turf, but its hard
// surfaces are split across five stone sets - E2 paving, expanded grey limestone, the
// path asset's channelled limestone, the entrance's Pave_Field family and the shore
// revetment. That is the four-or-five-colour ground a visitor notices. This collapses
// exactly those onto one paving material and leaves everything else (walls, roofs,
// beds, water) untouched.
const PAVING_FAMILY = Object.freeze([
  'E2_paving',
  'Pave_Field',
  'Pave_Joint',
  'Pave_Trim',
  'Pave_Curb',
  'Pave_Transition',
  'Expanded_Grey_Limestone',
  'W1_E2_paving',
  'Channelled limestone',
  'Shore revetment limestone',
]);

const PAVING_CANON = 'E2_paving';

function materialOf(mesh) {
  return Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
}

export function installMainParkPalette(scene) {
  const family = new Set(PAVING_FAMILY);
  let canon = null;
  const inventory = new Map();

  const box = new Box3();
  scene.traverse(node => {
    if (!node.isMesh) return;
    const material = materialOf(node);
    const name = material?.name;
    if (!family.has(name)) return;
    box.setFromObject(node);
    if (!isFinite(box.min.x)) return;
    const area = Math.max(0, box.max.x - box.min.x) * Math.max(0, box.max.z - box.min.z);
    const entry = inventory.get(name) || {count: 0, area: 0};
    entry.count++;
    entry.area += area;
    inventory.set(name, entry);
    if (!canon && name === PAVING_CANON) canon = material;
  });
  if (!canon) return {swaps: 0, reason: 'paving canon missing', inventory: Object.fromEntries(inventory)};

  let swaps = 0;
  scene.traverse(node => {
    if (!node.isMesh) return;
    const material = materialOf(node);
    if (!family.has(material?.name) || material === canon) return;
    node.material = canon;
    swaps++;
  });
  return {canon: PAVING_CANON, swaps, inventory: Object.fromEntries(inventory)};
}
