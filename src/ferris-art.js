import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loading = new WeakMap();

export function loadFerrisArt({ root, renderer, cameraOccluders = [] }) {
  if (loading.has(root)) return loading.get(root);
  const pending = (async () => {
    const cabins = Array.from({ length: 8 }, (_, index) => root.getObjectByName(`ferris-cabin-${index}`));
    if (cabins.some(cabin => !cabin)) throw new Error('The eight ferris cabin parents are required');
    const gltf = await new GLTFLoader().loadAsync(new URL('../assets/park/ferris-cabinet.glb', import.meta.url).href);
    const template = gltf.scene.getObjectByName('cabinet');
    if (!template) throw new Error('Ferris asset is missing its cabinet template');
    const geometries = new Set(), materials = new Set(), textures = new Set(), glow = [];
    template.traverse(object => {
      if (!object.isMesh) return;
      object.castShadow = object.receiveShadow = true; geometries.add(object.geometry);
      for (const material of [object.material].flat()) {
        materials.add(material);
        if (material.name.startsWith('Ferris_Glow') && !glow.includes(material)) glow.push(material);
        for (const value of Object.values(material)) if (value?.isTexture) {
          textures.add(value); value.anisotropy = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() ?? 1);
        }
      }
    });
    const oldTree = new Set(cabins), saved = [], clones = [];
    cabins.forEach(cabin => {
      const children = [...cabin.children];
      children.forEach(child => { saved.push({ child, visible: child.visible }); child.traverse(object => oldTree.add(object)); });
    });
    const oldOccluders = cameraOccluders.flatMap((object, index) => oldTree.has(object) ? [{ object, index }] : []);
    saved.forEach(({ child }) => { child.visible = false; });
    cabins.forEach((cabin, index) => {
      const clone = template.clone(true); clone.name = `ferris-art-cabinet-${index}`;
      cabin.add(clone); clones.push(clone);
    });
    for (let i = cameraOccluders.length - 1; i >= 0; i--) if (oldTree.has(cameraOccluders[i])) cameraOccluders.splice(i, 1);
    cameraOccluders.push(...clones);
    let disposed = false;
    const result = {
      update(time, night = 0) {
        if (disposed) return;
        const n = Math.max(0, Math.min(1, Number.isFinite(night) ? night : 0));
        glow.forEach(material => { material.emissiveIntensity = 0.12 + n * 2.1; });
      },
      dispose() {
        if (disposed) return; disposed = true;
        clones.forEach(clone => { clone.removeFromParent(); clone.clear(); });
        saved.forEach(({ child, visible }) => { child.visible = visible; });
        for (let i = cameraOccluders.length - 1; i >= 0; i--) if (clones.includes(cameraOccluders[i])) cameraOccluders.splice(i, 1);
        oldOccluders.forEach(({ object, index }) => { if (!cameraOccluders.includes(object)) cameraOccluders.splice(Math.min(index, cameraOccluders.length), 0, object); });
        geometries.forEach(value => value.dispose()); materials.forEach(value => value.dispose()); textures.forEach(value => value.dispose());
        gltf.scene.clear(); loading.delete(root);
      },
    };
    result.update(0, 0); return result;
  })().catch(error => { loading.delete(root); throw error; });
  loading.set(root, pending); return pending;
}
