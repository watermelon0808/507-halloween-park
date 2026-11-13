import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loading = new WeakMap();
const PARTS = [
  'ferris-static', 'ferris-wheel', 'ferris-cabin-template',
  'carousel-static', 'carousel-rotor', 'carousel-horse-template',
  'pirate-static', 'pirate-swing', 'pirate-hull',
  'coaster-static', 'coaster-cart-template',
];

function resources(scene) {
  const geometries = new Set(), materials = new Set(), textures = new Set();
  scene.traverse(object => {
    if (!object.isMesh) return;
    geometries.add(object.geometry);
    for (const material of [object.material].flat()) {
      materials.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    }
  });
  return () => {
    geometries.forEach(value => value.dispose());
    materials.forEach(value => value.dispose());
    textures.forEach(value => value.dispose());
  };
}

// Public separately for deterministic geometry/rig tests without a browser or GPU.
// Ownership of asset.scene transfers here; caller-owned legacy resources survive.
export function attachProductionRides({ root, hooks, asset, cameraOccluders = [], renderer }) {
  const scene = asset?.scene;
  if (!root?.isObject3D || !scene?.isObject3D) throw new Error('Production rides require a world root and GLTF scene');
  const disposeResources = resources(scene);
  const glow = new Set();
  scene.traverse(object => {
    if (object.isMesh) for (const material of [object.material].flat()) if (material.name.startsWith('Small_amber_fairground_glass')) glow.add(material);
  });
  const templates = new Map(PARTS.map(key => [key, scene.getObjectByName(`production-${key}`)]));
  const validArray = (items, count) => Array.isArray(items) && items.length === count && items.every(item => item?.isObject3D);
  if (!hooks?.wheel?.isObject3D || !hooks?.carousel?.isObject3D || !hooks?.swing?.isObject3D || !hooks?.hull?.isObject3D ||
      !validArray(hooks.cabins, 8) || !validArray(hooks.horses, 8) || !validArray(hooks.carts, 4) ||
      ['ferris', 'carousel', 'pirate', 'coaster'].some(id => !hooks.legacyStatic?.[id]?.isObject3D) ||
      [...templates.values()].some(value => !value || !value.children.length)) {
    disposeResources();
    throw new Error('Production ride parts or original rig hooks are incomplete; legacy visuals retained');
  }
  // Old decorators restore their own fallback meshes on dispose. Stop them first,
  // then capture and hide those fallbacks, otherwise they can reappear underneath.
  hooks.stopLegacyArt?.();
  const saved = [], hiddenTree = new Set(), attached = [], addedOccluders = [];
  const hide = object => {
    saved.push({ object, visible: object.visible }); object.visible = false;
    object.traverse(child => hiddenTree.add(child));
  };
  const hideChildren = (parent, keep = []) => {
    for (const child of [...parent.children]) if (!keep.includes(child)) hide(child);
  };
  Object.values(hooks.legacyStatic).forEach(hide);
  hideChildren(hooks.wheel);
  hooks.cabins.forEach(cabin => hideChildren(cabin));
  hideChildren(hooks.carousel, hooks.horses);
  hooks.horses.forEach(horse => hideChildren(horse));
  hideChildren(hooks.swing, [hooks.hull]);
  hideChildren(hooks.hull);
  hooks.carts.forEach(cart => hideChildren(cart));
  const oldOccluders = cameraOccluders.flatMap((object, index) => hiddenTree.has(object) ? [{ object, index }] : []);
  for (let i = cameraOccluders.length - 1; i >= 0; i--) if (hiddenTree.has(cameraOccluders[i])) cameraOccluders.splice(i, 1);
  const attach = (part, parent, suffix = '') => {
    const clone = templates.get(part).clone(true);
    clone.name = `production-${part}${suffix}`;
    clone.traverse(object => {
      if (!object.isMesh) return;
      object.castShadow = object.receiveShadow = true;
      for (const material of [object.material].flat()) {
        material.envMapIntensity = 0.8;
        for (const value of Object.values(material)) if (value?.isTexture) value.anisotropy = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() ?? 1);
      }
    });
    parent.add(clone); attached.push(clone);
    addedOccluders.push(clone); cameraOccluders.push(clone);
  };
  for (const id of ['ferris', 'carousel', 'pirate', 'coaster']) attach(`${id}-static`, root);
  attach('ferris-wheel', hooks.wheel);
  hooks.cabins.forEach((cabin, i) => attach('ferris-cabin-template', cabin, `-${i}`));
  attach('carousel-rotor', hooks.carousel);
  hooks.horses.forEach((horse, i) => attach('carousel-horse-template', horse, `-${i}`));
  attach('pirate-swing', hooks.swing); attach('pirate-hull', hooks.hull);
  hooks.carts.forEach((cart, i) => attach('coaster-cart-template', cart, `-${i}`));
  root.updateMatrixWorld(true);
  let disposed = false;
  return {
    // Existing world rig owns every pose. No imported animation advances a second clock.
    update(time, night = 0) {
      if (disposed) return;
      const n = Number.isFinite(night) ? Math.max(0, Math.min(1, night)) : 0;
      glow.forEach(material => { material.emissiveIntensity = .08 + 1.65 * n; });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      attached.forEach(object => object.removeFromParent());
      saved.forEach(({ object, visible }) => { object.visible = visible; });
      for (let i = cameraOccluders.length - 1; i >= 0; i--) if (addedOccluders.includes(cameraOccluders[i])) cameraOccluders.splice(i, 1);
      oldOccluders.forEach(({ object, index }) => {
        if (!cameraOccluders.includes(object)) cameraOccluders.splice(Math.min(index, cameraOccluders.length), 0, object);
      });
      disposeResources(); scene.clear(); loading.delete(root);
    },
  };
}

export function loadProductionRides(options) {
  const { root } = options;
  if (loading.has(root)) return loading.get(root);
  const pending = new GLTFLoader().loadAsync(new URL('../assets/park/production-rides.glb', import.meta.url).href)
    .then(asset => {
      // GLTFLoader can resolve after a texture error with null maps. A bare
      // untextured model must not count as a successful production replacement.
      const pbr = new Set();
      asset.scene.traverse(object => {
        if (object.isMesh) for (const material of [object.material].flat()) if (material.name.startsWith('Ride_')) pbr.add(material);
      });
      if (pbr.size !== 6 || [...pbr].some(material => ['map', 'normalMap', 'metalnessMap', 'roughnessMap'].some(key => !material[key]?.image?.width))) {
        resources(asset.scene)();
        throw new Error('Production ride PBR textures did not load; legacy visuals retained');
      }
      return attachProductionRides({ ...options, asset });
    })
    .catch(error => { loading.delete(root); throw error; });
  loading.set(root, pending);
  return pending;
}
