import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const pending = new WeakMap();
const ids = ['hoops', 'memory', 'targets', 'rhythm', 'maze', 'dash'];
export function loadArcadeBooths({ root, renderer, cameraOccluders = [], loader = new GLTFLoader() }) {
  if (pending.has(root)) return pending.get(root);
  const promise = (async () => {
    const gltf = await loader.loadAsync(new URL('../assets/park/arcade-booths.glb', import.meta.url).href);
    const model = gltf.scene; model.name = 'authored-six-arcade-booths';
    const geometry = new Set(), materials = new Set(), textures = new Set(), glow = new Set();
    const release = () => { geometry.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); textures.forEach(t => t.dispose()); };
    model.traverse(object => {
      if (!object.isMesh) return;
      geometry.add(object.geometry); object.castShadow = true; object.receiveShadow = true;
      for (const material of [object.material].flat()) {
        materials.add(material);
        if (material.emissive?.getHex()) glow.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) { textures.add(value); value.anisotropy = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() || 1); }
      }
      object.updateMatrix(); object.matrixAutoUpdate = false;
    });
    try {
      for (const material of materials) {
        const source = gltf.parser?.json?.materials?.find(m => m.name === material.name);
        for (const [slot, expected] of [['map', source?.pbrMetallicRoughness?.baseColorTexture], ['normalMap', source?.normalTexture], ['roughnessMap', source?.pbrMetallicRoughness?.metallicRoughnessTexture]]) if (expected && !(material[slot]?.image?.width > 0 && material[slot]?.image?.height > 0)) throw new Error(`Arcade PBR texture did not decode: ${material.name}/${slot}`);
      }
    } catch (error) { release(); throw error; }
    const old = ids.map(id => root.getObjectByName(`arcade-stall-${id}`)).filter(Boolean), visibility = old.map(object => object.visible), removed = [];
    const owns = object => { for (let p = object; p && p !== root; p = p.parent) if (old.includes(p)) return true; return false; };
    for (let i = cameraOccluders.length - 1; i >= 0; i--) if (owns(cameraOccluders[i])) removed.unshift({ object: cameraOccluders.splice(i, 1)[0], index: i });
    old.forEach(object => { object.visible = false; }); root.add(model); cameraOccluders.push(model);
    let disposed = false;
    return { root: model,
      update(time, night = 0) { if (!disposed) glow.forEach(material => { material.emissiveIntensity = .15 + Math.max(0, Math.min(1, night)) * 1.85; }); },
      dispose() {
        if (disposed) return; disposed = true; model.removeFromParent(); old.forEach((object, i) => { object.visible = visibility[i]; });
        const index = cameraOccluders.indexOf(model); if (index >= 0) cameraOccluders.splice(index, 1);
        removed.forEach(entry => cameraOccluders.splice(Math.min(entry.index, cameraOccluders.length), 0, entry.object)); release(); model.clear(); pending.delete(root);
      },
    };
  })().catch(error => { pending.delete(root); throw error; });
  pending.set(root, promise); return promise;
}
