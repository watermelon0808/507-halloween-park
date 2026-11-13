import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loading = new WeakMap();
const originalBasin = object => /^Shaped_lake_basin/.test(object.name) || /^Shaped_lake_basin/.test(object.userData.source_name || '');

// The Blender revision changes only lake-bed depth. Water, colliders and every
// other scenery object remain owned by production-scenery.js.
export function loadLakeBasinArt({ root, renderer, loader = new GLTFLoader() }) {
  if (loading.has(root)) return loading.get(root);
  const pending = (async () => {
    const previous = new Map();
    root.traverse(object => { if (originalBasin(object)) previous.set(object, object.visible); });
    if (!previous.size) throw new Error('Original authored lake basin is missing');
    const asset = await loader.loadAsync(new URL('../assets/park/lake-basin-v2.glb', import.meta.url).href);
    const model = asset.scene, geometries = new Set(), materials = new Set(), textures = new Set();
    let meshes = 0;
    model.traverse(object => {
      if (!object.isMesh) return;
      meshes++; object.castShadow = false; object.receiveShadow = true;
      geometries.add(object.geometry);
      for (const material of [object.material].flat()) {
        materials.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) {
          textures.add(value); value.anisotropy = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() ?? 1);
        }
      }
    });
    if (meshes !== 1 || !model.getObjectByName('Lake_basin_v2')) throw new Error('Lake basin Blender revision is incomplete');
    model.name = 'production-lake-basin-v2';
    previous.forEach((_, object) => { object.visible = false; });
    root.add(model);
    let disposed = false;
    return {
      root: model,
      update() { if (!disposed) previous.forEach((_, object) => { object.visible = false; }); },
      dispose() {
        if (disposed) return; disposed = true;
        model.removeFromParent(); previous.forEach((visible, object) => { object.visible = visible; });
        geometries.forEach(value => value.dispose()); materials.forEach(value => value.dispose()); textures.forEach(value => value.dispose());
        model.clear(); loading.delete(root);
      },
    };
  })().catch(error => { loading.delete(root); throw error; });
  loading.set(root, pending);
  return pending;
}
