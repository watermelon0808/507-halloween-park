import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createParkWaterMaterial } from './park-water.js';

const loading = new WeakMap();

// New static pack, never the four moving ride assemblies or the offline sky/fog.
export function loadProductionScenery({ root, renderer, legacy, colliders = [], cameraOccluders = [], loader = new GLTFLoader() }) {
  if (loading.has(root)) return loading.get(root);
  const pending = (async () => {
    const gltf = await loader.loadAsync(new URL('../assets/park/production-scenery.glb', import.meta.url).href);
    const model = gltf.scene; model.name = 'production-main-scenery';
    const manifest = model.userData.productionManifest;
    if (!manifest || manifest.status !== 'integrated-under-review') throw new Error('Missing production scenery contract');
    const geometries = new Set(), materials = new Set(), textures = new Set(), glow = new Set(), water = [];
    const occluders = [], ownInstances = [], sourceMeshes = [];
    model.traverse(object => {
      if (!object.isMesh) return;
      let authored = object;
      while (!authored.userData.runtimeRole && authored.parent && authored.parent !== model) authored = authored.parent;
      object.userData.runtimeRole = authored.userData.runtimeRole;
      geometries.add(object.geometry); object.receiveShadow = true;
      object.castShadow = !!authored.userData.castShadow;
      if (object.userData.runtimeRole === 'fixture' && [object.material].flat().some(material => material.transparent || /Filament|Glass|pane/i.test(material.name))) object.castShadow = false;
      if (object.userData.runtimeRole === 'water' || [object.material].flat().some(material => material.name === 'Lake_water_preview')) {
        object.userData.runtimeRole = 'water';
        const waterMaterial = createParkWaterMaterial();
        object.material = waterMaterial; water.push(waterMaterial); object.renderOrder = 2;
      }
      for (const material of [object.material].flat()) {
        materials.add(material);
        if (material.emissive?.getHex() && material.emissiveIntensity > 0) glow.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) {
          textures.add(value); value.anisotropy = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() ?? 1);
        }
      }
      if (object.userData.runtimeRole === 'architecture') {
        if ([object.material].flat().some(m => /Stone|Limestone|Plaster|Slate|Walnut/.test(m.name))) occluders.push(object);
      } else if (object.userData.runtimeRole !== 'water') sourceMeshes.push(object);
    });
    // GLTFLoader can resolve despite texture decode errors. Do not call that a
    // successful replacement or discard the working legacy scene in that case.
    for (const material of materials) {
      const definition = gltf.parser?.json?.materials?.find(entry => entry.name === material.name);
      const expected = [['map', definition?.pbrMetallicRoughness?.baseColorTexture], ['normalMap', definition?.normalTexture], ['roughnessMap', definition?.pbrMetallicRoughness?.metallicRoughnessTexture], ['metalnessMap', definition?.pbrMetallicRoughness?.metallicRoughnessTexture]];
      for (const [property, required] of expected) if (required && !(material[property]?.image?.width > 0 && material[property]?.image?.height > 0)) {
        throw new Error(`Production texture did not decode: ${material.name}/${property}`);
      }
    }
    // Identical authored meshes retain shared buffers. No vertex/shape merging.
    model.updateMatrixWorld(true);
    const inverse = model.matrixWorld.clone().invert(), buckets = new Map();
    for (const object of sourceMeshes) {
      const material = [object.material].flat();
      if (material.some(m => m.transparent || m.transmission > 0)) continue;
      const p = new THREE.Vector3().setFromMatrixPosition(object.matrixWorld);
      const key = [object.geometry.uuid, ...material.map(m => m.uuid), object.castShadow, Math.floor(p.x / 64), Math.floor(p.z / 64)].join('|');
      if (!buckets.has(key)) buckets.set(key, []); buckets.get(key).push(object);
    }
    for (const objects of buckets.values()) {
      if (objects.length < 2) continue;
      const first = objects[0], batch = new THREE.InstancedMesh(first.geometry, first.material, objects.length);
      batch.name = 'production-authored-instances'; batch.castShadow = first.castShadow; batch.receiveShadow = true;
      objects.forEach((object, i) => { batch.setMatrixAt(i, inverse.clone().multiply(object.matrixWorld)); object.removeFromParent(); });
      batch.computeBoundingSphere(); model.add(batch); ownInstances.push(batch);
    }
    const oldColliders = legacy?.colliders ?? [], removedColliders = [];
    for (let i = colliders.length - 1; i >= 0; i--) if (oldColliders.includes(colliders[i])) removedColliders.unshift({ object: colliders.splice(i, 1)[0], index: i });
    const addedColliders = manifest.colliders.map(box => ({ ...box })); colliders.push(...addedColliders);
    const removedOccluders = [];
    for (let i = cameraOccluders.length - 1; i >= 0; i--) if (legacy?.owns?.(cameraOccluders[i])) removedOccluders.unshift({ object: cameraOccluders.splice(i, 1)[0], index: i });
    cameraOccluders.push(...occluders);
    root.add(model); legacy?.activate?.();
    let disposed = false;
    return {
      root: model, colliders: addedColliders, cameraOccluders: occluders, lightMarkers: manifest.lightMarkers, manifest,
      update(time, night = 0) {
        if (disposed) return;
        const n = THREE.MathUtils.clamp(Number.isFinite(night) ? night : 0, 0, 1);
        glow.forEach(material => { material.emissiveIntensity = .12 + n * (/Filament|amber/i.test(material.name) ? 1.15 : .95); });
        water.forEach(material => { material.uniforms.uNight.value = n; material.uniforms.uTime.value = ((time % (20 * Math.PI)) + 20 * Math.PI) % (20 * Math.PI); });
        legacy?.update?.();
      },
      dispose() {
        if (disposed) return; disposed = true;
        model.removeFromParent(); legacy?.restore?.();
        for (let i = colliders.length - 1; i >= 0; i--) if (addedColliders.includes(colliders[i])) colliders.splice(i, 1);
        removedColliders.forEach(({ object, index }) => colliders.splice(Math.min(index, colliders.length), 0, object));
        for (let i = cameraOccluders.length - 1; i >= 0; i--) if (occluders.includes(cameraOccluders[i])) cameraOccluders.splice(i, 1);
        removedOccluders.forEach(({ object, index }) => cameraOccluders.splice(Math.min(index, cameraOccluders.length), 0, object));
        ownInstances.forEach(object => object.dispose());
        geometries.forEach(value => value.dispose()); materials.forEach(value => value.dispose()); textures.forEach(value => value.dispose());
        model.clear(); loading.delete(root);
      },
    };
  })().catch(error => { loading.delete(root); throw error; });
  loading.set(root, pending); return pending;
}

// Explicit world-owned legacy tags determine replacement; this never guesses at
// moving ride children. Mixed global instance pools mask only main-park members.
export function createProductionLegacy({ root, ground, colliders, makeGroundGeometry, region }) {
  const targets = [], instancePools = [], saved = new Map(), masked = [];
  const box = new THREE.Box3(), matrix = new THREE.Matrix4(), point = new THREE.Vector3();
  const inside = (x, z) => x > region.minX && x < region.maxX && z > region.minZ && z < region.maxZ;
  root.updateMatrixWorld(true);
  root.traverse(object => {
    if (object === ground || object.userData.productionRide || object.name.startsWith('legacy-static-ride-')) return;
    let ancestor = object;
    while (ancestor && ancestor !== root) { if (ancestor.name.startsWith('district-gate-')) return; ancestor = ancestor.parent; }
    const tagged = object.userData.legacyMainScenery || object.userData.legacyMainMixed;
    let parent = object.parent;
    let mixed = tagged;
    while (parent && parent !== root) { if (parent.userData.legacyMainMixed) mixed = true; parent = parent.parent; }
    if (!tagged && !mixed) return;
    if (object.isInstancedMesh) { instancePools.push(object); return; }
    if (object.isMesh || object.isLine || object.isPoints || object.isLight || object.userData.legacyMainScenery) {
      box.setFromObject(object);
      if (object.isLight || (!box.isEmpty() && box.min.x >= region.minX && box.max.x <= region.maxX && box.min.z >= region.minZ && box.max.z <= region.maxZ)) {
        targets.push(object);
        if (!object.name) object.name = `legacy-main-scenery-${targets.length}`;
      }
    }
  });
  const originalGround = ground.geometry;
  let replacementGround, active = false;
  const owns = object => {
    let current = object;
    while (current && current !== root) { if (targets.includes(current)) return true; current = current.parent; }
    return false;
  };
  return {
    colliders: colliders.filter(bounds => bounds.productionLegacy === 'main-scenery'), targets, owns,
    activate() {
      if (active) return; active = true;
      targets.forEach(object => { saved.set(object, object.visible); object.visible = false; });
      for (const object of instancePools) {
        let count = 0;
        for (let i = 0; i < object.count; i++) {
          object.getMatrixAt(i, matrix); point.setFromMatrixPosition(matrix).applyMatrix4(object.matrixWorld);
          if (inside(point.x, point.z)) { masked.push({ object, index: i, matrix: matrix.clone() }); count++; }
        }
        if (count === object.count && !saved.has(object)) { saved.set(object, object.visible); targets.push(object); object.visible = false; }
      }
      replacementGround = makeGroundGeometry(); ground.geometry = replacementGround;
      this.update();
    },
    update() {
      if (!active) return;
      targets.forEach(object => { object.visible = false; });
      for (const { object, index } of masked) { matrix.makeScale(0, 0, 0); object.setMatrixAt(index, matrix); object.instanceMatrix.needsUpdate = true; }
    },
    restore() {
      if (!active) return; active = false;
      saved.forEach((visible, object) => { object.visible = visible; }); saved.clear();
      masked.forEach(({ object, index, matrix }) => { object.setMatrixAt(index, matrix); object.instanceMatrix.needsUpdate = true; }); masked.length = 0;
      ground.geometry = originalGround; replacementGround?.dispose(); replacementGround = null;
    },
  };
}
