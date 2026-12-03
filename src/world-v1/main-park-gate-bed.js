import {Box3, Color, Mesh, MeshStandardMaterial, PlaneGeometry, RingGeometry, Vector3} from 'three';

// The double-ring bed sits on the gate axis and closes the sightline from the south
// approach. Per the art call it moves 4 m back (away from the gate) and gains a 1.5 m
// ring walkway so visitors walk around it instead of into it.
const BED = Object.freeze({centre: [0, 49], radius: 8.5, shiftZ: 4, walkInner: 6.4, walkOuter: 7.9});

const BED_RE = /planter|pumpkin|flower|sorrel|garden bed|living soil|loam|myrtle/i;

function materialOf(mesh) {
  return Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
}

export function installGateBedOffset(scene) {
  const box = new Box3();
  const moved = [];
  scene.traverse(node => {
    if (!node.isMesh) return;
    const material = materialOf(node);
    if (!BED_RE.test(material?.name || '') && !BED_RE.test(node.name || '')) return;
    box.setFromObject(node);
    if (!isFinite(box.min.x)) return;
    const centre = new Vector3();
    box.getCenter(centre);
    if (Math.hypot(centre.x - BED.centre[0], centre.z - BED.centre[1]) > BED.radius) return;
    if (centre.y < 3.6 || centre.y > 6.4) return;
    if (node.userData.__bedMoved) return;   // idempotent across sweeps
    node.position.z += BED.shiftZ;
    node.userData.__bedMoved = true;
    moved.push(node);
  });

  // Ring walkway in the same large-slab stone as the forecourt.
  let slabMaterial = null;
  scene.traverse(node => {
    if (slabMaterial || !node.isMesh) return;
    if (materialOf(node)?.name === 'Pave_Field') slabMaterial = node.material;
  });
  let walkway = null;
  if (slabMaterial && !scene.getObjectByName('gate-bed-walkway')) {
    // A plain stone ring: cloning the slab material would carry its texture into polar
    // UVs and render as a dark band.
    const geometry = new RingGeometry(BED.walkInner, BED.walkOuter, 72, 1);
    const material = new MeshStandardMaterial({color: new Color('#d6d1c7'), roughness: 0.95, metalness: 0});
    walkway = new Mesh(geometry, material);
    walkway.name = 'gate-bed-walkway';
    walkway.rotation.x = -Math.PI / 2;
    walkway.position.set(BED.centre[0], 4.02, BED.centre[1] + BED.shiftZ);
    walkway.receiveShadow = true;
    scene.add(walkway);
  }
  const existing = scene.getObjectByName('gate-bed-walkway');
  return {moved: moved.length, walkway: !!(walkway || existing), shiftZ: BED.shiftZ};
}

// Three-metre gravel shoulders either side of the gate, filling the bare strips the
// top-down view shows between the towers and the lawn.
// The bed's plinth is basalt and reads almost black under the gate light; lift it to a
// warm dark grey so it belongs to the same stone family as the paving.
export function warmGateBedPlinth(scene) {
  let tinted = 0;
  scene.traverse(node => {
    if (!node.isMesh) return;
    const material = materialOf(node);
    if (!/^basalt$/i.test(material?.name || '')) return;
    material.color = new Color('#7c756b');
    tinted++;
  });
  return {tinted};
}

export function installGateGravelShoulders(scene) {
  let gravel = null;
  scene.traverse(node => {
    if (gravel || !node.isMesh) return;
    if (materialOf(node)?.name === 'E2_paving') gravel = node.material;
  });
  if (!gravel) return {shoulders: 0};
  const material = gravel.clone();
  material.color = new Color('#c4bcae');
  const strips = [];
  for (const side of [-1, 1]) {
    const geometry = new PlaneGeometry(3, 20);
    const mesh = new Mesh(geometry, material);
    mesh.name = `gate-gravel-shoulder-${side < 0 ? 'west' : 'east'}`;
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(side * 15.5, 4.03, 34);
    mesh.receiveShadow = true;
    scene.add(mesh);
    strips.push(mesh);
  }
  return {shoulders: strips.length};
}
