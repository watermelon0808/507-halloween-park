import {Color, Group, Mesh, MeshStandardMaterial, PlaneGeometry} from 'three';

function materialOf(mesh) {
  return Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
}

export function finishGateCourt(paving, planter) {
  // The baked stone meshes already carry the seams and the stepped collar.
  const seen = new Set();
  paving.traverse(node => {
    if (!node.isMesh) return;
    for (const material of [node.material].flat()) {
      if (!material.name.startsWith('Pave_') || seen.has(material)) continue;
      seen.add(material);
      const joint = material.name === 'Pave_Joint';
      material.color.set(joint ? '#ada598' : '#e7e2d8');
      material.roughness = joint ? .95 : .92;
      material.metalness = 0;
    }
  });
  planter.traverse(node => {
    if (node.isMesh && node.name.startsWith('Planter__Basalt_planter_footing')) {
      const material = materialOf(node).clone();
      material.color.set('#8a8378');
      node.material = material;
    }
  });
}

// The entrance's slabs meet the street setts across a gravel band and a soldier course.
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
