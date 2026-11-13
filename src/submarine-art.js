import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loading = new WeakMap();
const ids = ['oceanOut', 'oceanBack'];
function resources(scene) {
  const geometry = new Set(), materials = new Set(), textures = new Set();
  scene.traverse(node => {
    if (!node.isMesh) return;
    geometry.add(node.geometry);
    for (const material of [node.material].flat()) {
      materials.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    }
  });
  return { materials, dispose() {
    geometry.forEach(value => value.dispose()); materials.forEach(value => value.dispose()); textures.forEach(value => value.dispose());
  } };
}

// Only rendered surfaces are replaced. Existing ship/propeller transforms and
// all sixteen hip anchors continue to belong to the original transport rig.
export function attachSubmarineArt({ root, hooks, asset, renderer, cameraOccluders = [] }) {
  const owned = resources(asset.scene);
  const boats = ids.map(id => Array.isArray(hooks) ? hooks.find(boat => boat.id === id) : hooks?.[id]);
  const body = asset.scene.getObjectByName('submarine-body'), screw = asset.scene.getObjectByName('submarine-propeller');
  if (!root?.isObject3D || boats.some(boat => !boat?.group?.isObject3D || !boat?.propeller?.isMesh || boat.seats?.length !== 8) || !body?.children.length || !screw?.children.length) {
    owned.dispose(); throw new Error('Submarine authored parts or eight-seat hooks incomplete; original vehicles retained');
  }
  const hidden = new Map(), geometries = new Map(), attached = [], addedOccluders = [], oldTree = new Set();
  const empty = new THREE.BufferGeometry(); empty.setAttribute('position', new THREE.Float32BufferAttribute([], 3)); empty.setDrawRange(0, 0);
  for (const boat of boats) {
    boat.group.traverse(node => {
      if (!node.isMesh && !node.isLine && !node.isPoints) return;
      oldTree.add(node);
      if (node === boat.propeller) { geometries.set(node, node.geometry); node.geometry = empty; }
      else { hidden.set(node, node.visible); node.visible = false; }
    });
  }
  const previousOccluders = cameraOccluders.flatMap((node, index) => oldTree.has(node) ? [{ node, index }] : []);
  for (let i = cameraOccluders.length - 1; i >= 0; i--) if (oldTree.has(cameraOccluders[i])) cameraOccluders.splice(i, 1);
  for (const boat of boats) for (const [template, parent, key] of [[body, boat.group, 'body'], [screw, boat.propeller, 'propeller']]) {
    const clone = template.clone(true); clone.name = `authored-submarine-${boat.id}-${key}`;
    clone.traverse(node => {
      if (!node.isMesh) return;
      node.castShadow = node.receiveShadow = true;
      for (const material of [node.material].flat()) {
        material.envMapIntensity = .75;
        if (material.name === 'Submarine_Clear_Glass') {
          material.transparent = true; material.opacity = .045; material.depthWrite = false;
          material.side = THREE.DoubleSide; material.forceSinglePass = true;
          material.transmission = 0; node.castShadow = false; node.renderOrder = 2;
        } else material.side = THREE.FrontSide;
        for (const value of Object.values(material)) if (value?.isTexture) value.anisotropy = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() ?? 1);
      }
      if (![node.material].flat().some(material => material.transparent)) { cameraOccluders.push(node); addedOccluders.push(node); }
    });
    parent.add(clone); attached.push(clone);
  }
  const lights = [...owned.materials].filter(material => material.name === 'Submarine_Controlled_Seafoam');
  let disposed = false;
  return {
    update(time, night = 0) {
      if (!disposed) lights.forEach(material => { material.emissiveIntensity = .55 + .35 * THREE.MathUtils.clamp(Number.isFinite(night) ? night : 0, 0, 1); });
    },
    dispose() {
      if (disposed) return; disposed = true;
      attached.forEach(node => node.removeFromParent()); hidden.forEach((visible, node) => { node.visible = visible; });
      geometries.forEach((geometry, node) => { node.geometry = geometry; });
      for (let i = cameraOccluders.length - 1; i >= 0; i--) if (addedOccluders.includes(cameraOccluders[i])) cameraOccluders.splice(i, 1);
      previousOccluders.forEach(({ node, index }) => cameraOccluders.splice(Math.min(index, cameraOccluders.length), 0, node));
      empty.dispose(); owned.dispose(); asset.scene.clear(); loading.delete(root);
    },
  };
}

export function loadSubmarineArt(options) {
  if (loading.has(options.root)) return loading.get(options.root);
  const promise = new GLTFLoader().loadAsync(new URL('../assets/park/production-submarine.glb', import.meta.url).href).then(asset => {
    const owned = resources(asset.scene), mapped = [...owned.materials].filter(material => material.map);
    if (mapped.length < 5 || mapped.some(material => ['map', 'normalMap', 'metalnessMap', 'roughnessMap'].some(key => !material[key]?.image?.width))) {
      owned.dispose(); throw new Error('Submarine PBR textures did not decode; original vehicles retained');
    }
    return attachSubmarineArt({ ...options, asset });
  }).catch(error => { loading.delete(options.root); throw error; });
  loading.set(options.root, promise); return promise;
}
