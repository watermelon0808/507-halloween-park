import {Box3, Color, Group, Mesh, MeshStandardMaterial, PlaneGeometry, RingGeometry, Vector3} from 'three';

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
    // 10 cm joint lines at both edges: without them the walkway reads as a white ring
    // butted against the dark base.
    for (const radius of [BED.walkInner + 0.05, BED.walkOuter - 0.05]) {
      const joint = new Mesh(new RingGeometry(radius - 0.05, radius + 0.05, 72, 1),
        new MeshStandardMaterial({color: new Color('#8a8378'), roughness: 0.95, metalness: 0}));
      joint.name = 'gate-bed-walkway-joint';
      joint.rotation.x = -Math.PI / 2;
      joint.position.set(BED.centre[0], 4.03, BED.centre[1] + BED.shiftZ);
      joint.receiveShadow = true;
      scene.add(joint);
    }
  }
  const existing = scene.getObjectByName('gate-bed-walkway');
  return {moved: moved.length, walkway: !!(walkway || existing), shiftZ: BED.shiftZ};
}

// Three-metre gravel shoulders either side of the gate, filling the bare strips the
// top-down view shows between the towers and the lawn.
// The bed's plinth is basalt and reads almost black under the gate light; lift it to a
// warm dark grey so it belongs to the same stone family as the paving.
const BED_BASE_TINT = '#8a8378';   // never more than one shade under the paving

export function warmGateBedPlinth(scene) {
  const box = new Box3();
  const centre = new Vector3();
  const tinted = new Set();
  scene.traverse(node => {
    if (!node.isMesh) return;
    const material = materialOf(node);
    const name = material?.name || '';
    // The ring the visitor sees is the planter's living soil (an untextured #3b322d
    // disc), not the basalt footing this pass was first written for.
    const isBase = /^basalt$/i.test(name) || /^(soil|planter loam)$/i.test(name);
    if (!isBase) return;
    box.setFromObject(node);
    if (!isFinite(box.min.x)) return;
    box.getCenter(centre);
    if (Math.hypot(centre.x - BED.centre[0], centre.z - (BED.centre[1] + BED.shiftZ)) > 16) return;
    if (tinted.has(material)) return;
    material.color = new Color(BED_BASE_TINT);
    tinted.add(material);
  });
  return {tinted: tinted.size, tint: BED_BASE_TINT};
}

// REVIEW-096: the forecourt's field stone came in as pure white metal (metalness 1,
// no map) with near-black joint strips, so the paving read as a flat sheet crossed by
// short black ticks. Give it a matte warm stone and lift the joints to grout grey, so
// nothing is more than one shade under the slabs.
const FORECOURT_STONE = '#e7e2d8';
const FORECOURT_JOINT = '#ada598';

export function calmForecourtStone(scene) {
  let stone = 0;
  let joints = 0;
  const seen = new Set();
  scene.traverse(node => {
    if (!node.isMesh) return;
    const material = materialOf(node);
    const name = material?.name || '';
    if (!/^Pave_/.test(name) || seen.has(material)) return;
    seen.add(material);
    if (/joint/i.test(name)) {
      material.color = new Color(FORECOURT_JOINT);
      material.roughness = 0.95;
      material.metalness = 0;
      joints++;
      return;
    }
    material.color = new Color(FORECOURT_STONE);
    material.roughness = 0.92;
    material.metalness = 0;
    stone++;
  });
  return {stone, joints, stoneTint: FORECOURT_STONE, jointTint: FORECOURT_JOINT};
}

// P0-B: the forecourt's large slabs meet the street's small setts under the arch with no
// transition. A 30 cm gravel band faces the visitor and a 15 cm soldier course closes it
// on the street side, so the change of scale reads as a threshold rather than a seam.
export function installGateJunction(scene) {
  if (scene.getObjectByName('gate-junction')) return {built: false, reason: 'already built'};
  const group = new Group();
  group.name = 'gate-junction';
  const gravel = new Mesh(new PlaneGeometry(14, 0.3),
    new MeshStandardMaterial({color: new Color('#b3ab9e'), roughness: 1, metalness: 0}));
  gravel.name = 'gate-junction-gravel';
  gravel.rotation.x = -Math.PI / 2;
  gravel.position.set(0, 4.05, 25.35);
  const soldier = new Mesh(new PlaneGeometry(14, 0.15),
    new MeshStandardMaterial({color: new Color('#857e74'), roughness: 0.95, metalness: 0}));
  soldier.name = 'gate-junction-soldier';
  soldier.rotation.x = -Math.PI / 2;
  soldier.position.set(0, 4.06, 25.08);
  for (const mesh of [gravel, soldier]) { mesh.receiveShadow = true; group.add(mesh); }
  scene.add(group);
  return {built: true, gravel: '30 cm', soldier: '15 cm'};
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
