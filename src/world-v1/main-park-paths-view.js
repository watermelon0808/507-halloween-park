import * as THREE from 'three';

// The v5 path pack ships its "Channelled limestone" as a 96 px dark-brown grain.
// On the welcome walk at the gate and along the promenades that reads as wet
// earth next to the light street cobbles, so those paths look like holes in the
// ground. The geometry and walk surfaces are right; only the surface is wrong.
//
// The wall already loads a dressed-limestone set in the same scene, so reuse its
// maps on the path material (cloned, because the wall samples them at a world
// scale of one unit per 2 m while the path UVs are already in metres). The pack
// file is untouched, which keeps the fix reversible and the survey authoritative.
const DARK_LIMESTONE = 'Channelled limestone';
// Three appends .001 when the same material name already exists in the scene, so
// match the family rather than the exact string.
const WALL_STONE = /^Limestone dressed face(?:\.\d+)?$/;
const LIMESTONE = 0xb3ab9d;

export function retunePathMaterials(scene) {
  let source = null;
  scene.traverse(object => {
    if (source || !object.isMesh) return;
    for (const material of [object.material].flat()) {
      if (material && WALL_STONE.test(material.name) && material.map) source = material;
    }
  });
  let changed = 0;
  const seen = new Set();
  scene.traverse(object => {
    if (!object.isMesh) return;
    for (const material of [object.material].flat()) {
      if (!material || material.name !== DARK_LIMESTONE || seen.has(material)) continue;
      seen.add(material);
      // Path UVs run about one unit per metre; a 2 m stone tile is half a unit.
      const adopt = map => {
        if (!map) return null;
        const clone = map.clone();
        clone.wrapS = clone.wrapT = THREE.RepeatWrapping;
        clone.repeat.set(0.5, 0.5);
        clone.colorSpace = map.colorSpace;
        clone.needsUpdate = true;
        return clone;
      };
      material.map = adopt(source?.map);
      material.normalMap = adopt(source?.normalMap);
      material.roughnessMap = adopt(source?.roughnessMap);
      if (material.normalMap) material.normalScale = new THREE.Vector2(0.8, 0.8);
      material.color?.set(LIMESTONE);
      material.roughness = source ? 1 : 0.84;
      material.metalness = 0;
      material.needsUpdate = true;
      changed++;
    }
  });
  return changed;
}
