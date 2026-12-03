import {Box3, Color} from 'three';

// Ground hierarchy, per the art call: large slabs in the forecourt and the BOSS plaza,
// small setts on the main street and the paths, with a neutral warm-grey stone.
//   - large slabs: the entrance's Pave_* family, left exactly as authored
//   - small setts: E2 paving (canonical), expanded grey limestone, the path asset's
//     channelled limestone and the shore revetment, merged onto one material
// The plaza keeps its basalt; walls, roofs, kerbs, beds and water are untouched.
const LARGE_SLAB = Object.freeze([
  'Pave_Field', 'Pave_Joint', 'Pave_Trim', 'Pave_Curb', 'Pave_Transition',
]);

const SMALL_SETTS = Object.freeze([
  'E2_paving',
  'W1_E2_paving',
  'Expanded_Grey_Limestone',
  'Channelled limestone',
  'Shore revetment limestone',
  'Watered_walnut001',   // the path asset's wooden ring and boardwalk edges read as stone too
]);

const SETTS_CANON = 'E2_paving';
// The setts read faintly olive under daylight; pull them to a warm neutral grey.
const WARM_GREY = new Color('#cfc9bd');

function materialOf(mesh) {
  return Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
}

export function installMainParkPalette(scene) {
  const setts = new Set(SMALL_SETTS);
  const large = new Set(LARGE_SLAB);
  const box = new Box3();
  let canon = null;
  const inventory = new Map();

  scene.traverse(node => {
    if (!node.isMesh) return;
    const material = materialOf(node);
    const name = material?.name;
    if (!setts.has(name)) return;
    box.setFromObject(node);
    if (!isFinite(box.min.x)) return;
    const area = Math.max(0, box.max.x - box.min.x) * Math.max(0, box.max.z - box.min.z);
    const entry = inventory.get(name) || {count: 0, area: 0};
    entry.count++;
    entry.area += area;
    inventory.set(name, entry);
    if (!canon && name === SETTS_CANON) canon = material;
  });
  if (!canon) return {swaps: 0, reason: 'setts canon missing'};

  // One tint for the whole setts family keeps every street surface the same stone.
  canon.color.copy(WARM_GREY);

  let swaps = 0;
  let largeKept = 0;
  scene.traverse(node => {
    if (!node.isMesh) return;
    const material = materialOf(node);
    const name = material?.name;
    if (large.has(name)) { largeKept++; return; }
    if (!setts.has(name) || material === canon) return;
    node.material = canon;
    swaps++;
  });
  return {canon: SETTS_CANON, tint: WARM_GREY.getHexString(), swaps, largeSlabsKept: largeKept};
}
