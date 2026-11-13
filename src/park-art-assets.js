import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loads = new WeakMap();

export function loadParkArtAssets({ root, renderer, cameraOccluders = [] }) {
  if (loads.has(root)) return loads.get(root);
  const pending = (async () => {
    const gltf = await new GLTFLoader().loadAsync(new URL('../assets/park/crafted-entrance.glb', import.meta.url).href);
    const model = gltf.scene; model.name = 'crafted-park-entrance';
    const legacy = root.getObjectByName('storybook-park-entrance'), wasVisible = legacy?.visible;
    const legacyTree = new Set(); legacy?.traverse(object => legacyTree.add(object));
    const oldOccluders = cameraOccluders.flatMap((object, index) => legacyTree.has(object) ? [{ object, index }] : []);
    const geometry = new Set(), materials = new Set(), textures = new Set(), glowing = [];
    model.traverse(object => {
      if (!object.isMesh) return;
      object.castShadow = object.receiveShadow = true; geometry.add(object.geometry);
      for (const material of [object.material].flat()) {
        materials.add(material);
        if (material.name.startsWith('Gate_Glow_') && !glowing.includes(material)) glowing.push(material);
        for (const value of Object.values(material)) if (value?.isTexture) {
          textures.add(value);
          value.anisotropy = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() ?? 1);
        }
      }
    });
    const lights = [-11, 11].map(x => {
      const light = new THREE.PointLight(0xffbc78, 0, 16, 2);
      light.position.set(x, 5.5, 54.6); light.castShadow = false; model.add(light); return light;
    });
    root.add(model);
    if (legacy) legacy.visible = false;
    for (let i = cameraOccluders.length - 1; i >= 0; i--) if (legacyTree.has(cameraOccluders[i])) cameraOccluders.splice(i, 1);
    cameraOccluders.push(model);
    let disposed = false;
    const result = {
      update(time, night = 0) {
        if (disposed) return;
        const n = THREE.MathUtils.clamp(Number.isFinite(night) ? night : 0, 0, 1);
        glowing.forEach(material => { material.emissiveIntensity = 0.15 + n * (material.name.endsWith('Mint') ? 1.65 : 2.35); });
        lights.forEach(light => { light.intensity = n * 200; });
      },
      dispose() {
        if (disposed) return; disposed = true; model.removeFromParent();
        geometry.forEach(value => value.dispose()); materials.forEach(value => value.dispose()); textures.forEach(value => value.dispose());
        if (legacy) legacy.visible = wasVisible;
        for (let i = cameraOccluders.length - 1; i >= 0; i--) if (cameraOccluders[i] === model) cameraOccluders.splice(i, 1);
        oldOccluders.forEach(({ object, index }) => { if (!cameraOccluders.includes(object)) cameraOccluders.splice(Math.min(index, cameraOccluders.length), 0, object); });
        model.clear(); loads.delete(root);
      },
    };
    result.update(0, 0);
    return result;
  })().catch(error => { loads.delete(root); throw error; });
  loads.set(root, pending);
  return pending;
}
