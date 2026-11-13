import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loading = new WeakMap();
function resources(scene) {
  const geometries = new Set(), materials = new Set(), textures = new Set();
  scene.traverse(node => { if (!node.isMesh) return; geometries.add(node.geometry); for (const material of [node.material].flat()) { materials.add(material); for (const value of Object.values(material)) if (value?.isTexture) textures.add(value); } });
  return { materials, dispose() { geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); textures.forEach(t => t.dispose()); } };
}

export function attachLegacyAdventureArt({ quests, relicWorld, asset, renderer }) {
  const q = quests?.artHooks, r = relicWorld?.artHooks, owned = resources(asset.scene);
  if (!q?.root || !r?.root) { owned.dispose(); throw new Error('Legacy adventure animation hooks are missing'); }
  const bindings = [], meshSwaps = [];
  const add = (node, key, tint = false, guardian = false) => bindings.push({ node, key, tint, guardian });
  q.rings.forEach(n => add(n, 'quest-ring', true)); q.ghosts.forEach(n => add(n, 'quest-ghost'));
  q.pads.forEach(n => add(n, 'quest-pad', true)); q.lanterns.forEach(n => add(n, 'quest-lantern'));
  q.rocks.forEach(n => add(n, 'quest-rock')); q.mazeRunes.forEach(n => add(n, 'quest-maze-rune'));
  add(q.altar, 'quest-altar-core', true); add(q.altarRing, 'quest-altar-ring');
  add(q.entrance, 'quest-portal', true); add(q.exit, 'quest-portal', true); add(q.arrow, 'quest-arrow');
  meshSwaps.push([q.walls, 'quest-maze-wall'], [q.debris, 'quest-debris']);
  r.gates.forEach(gate => gate.parts.forEach(node => add(node, node.name.includes('sigil') ? 'relic-gate-sigil' : 'relic-gate')));
  r.clues.forEach((clue, i) => { add(clue.base, `relic-clue-${['water', 'lightning', 'fire'][i]}`, true); add(clue.halo, 'relic-halo', true); });
  r.runes.forEach(rune => add(rune.gem, `relic-rune-${rune.def.element}`, true));
  r.glyphs.forEach(node => add(node, `relic-glyph-${node.userData.element}`, true));
  r.pads.forEach(pad => { add(pad.rim, 'relic-pad-rim', true); add(pad.center, 'relic-pad-charge', true); });
  add(r.guard, 'relic-guard-body', false, true); r.arms.forEach((node, i) => add(node, `relic-guard-arm-${i ? 'right' : 'left'}`, false, true));
  r.tail.forEach(node => add(node, 'relic-guard-tail', false, true)); add(r.weakCore, 'relic-guard-core', true, true);
  add(r.chest, 'relic-chest'); add(r.lid, 'relic-chest-lid'); r.coins.children.forEach(node => add(node, 'relic-coin'));
  const keys = new Set(['quest-static', 'relic-static', ...bindings.map(b => b.key), ...meshSwaps.map(([, key]) => key)]);
  const parts = new Map([...keys].map(key => [key, asset.scene.getObjectByName(`adventure-${key}`)]));
  if (bindings.some(b => !b.node?.isObject3D) || [...parts.values()].some(node => !node?.children.length) || meshSwaps.some(([, key]) => parts.get(key)?.children.length !== 1)) {
    owned.dispose(); throw new Error('Legacy adventure authored components incomplete; former visuals retained');
  }
  const targets = new Set(bindings.map(b => b.node)), hidden = new Map(), replaced = new Map(), instances = new Map(), attached = [], newMaterials = new Set(), tinted = [], guardianMaterials = new Set();
  const empty = new THREE.BufferGeometry(); empty.setAttribute('position', new THREE.Float32BufferAttribute([], 3)); empty.setDrawRange(0, 0);
  const hide = node => { if (!hidden.has(node)) { hidden.set(node, node.visible); node.visible = false; } };
  for (const node of targets) if (node.isMesh || node.isLine) { replaced.set(node, node.geometry); node.geometry = empty; }
  const keepQuest = new Set([q.debris, q.walls]);
  q.root.traverse(node => { if ((node.isMesh || node.isLine) && !targets.has(node) && !keepQuest.has(node)) hide(node); });
  // UI surfaces, procedural water and attack/beam VFX remain engine work. All
  // masonry and physical props underneath them are replaced by Blender art.
  const keepRelic = /room-label|pad-status|pad-required|guardian-health|guardian-attack|wet-room-water|airlock-waterfall|treasure-aura|safe-gap|^relic-beam-\d-[12-]/;
  r.root.traverse(node => { if ((node.isMesh || node.isLine) && !targets.has(node) && !keepRelic.test(node.name)) hide(node); });
  const oldOccluders = [...relicWorld.cameraOccluders];
  relicWorld.cameraOccluders.splice(0, relicWorld.cameraOccluders.length, ...oldOccluders.filter(node => targets.has(node)));
  const guardianCache = new Map();
  function clonePart(key, node, tint = false, guardian = false) {
    const clone = parts.get(key).clone(true); clone.name = `authored-${key}`;
    const localMaterials = new Map(), colors = [];
    clone.traverse(object => {
      if (!object.isMesh) return; object.castShadow = object.receiveShadow = true;
      object.material = [object.material].flat().map(original => {
        const inlay = original.name === 'Adventure_Lit_Inlay'; let material = original;
        if (guardian || tint && inlay) {
          const cache = guardian ? guardianCache : localMaterials;
          if (!cache.has(original)) { cache.set(original, original.clone()); newMaterials.add(cache.get(original)); }
          material = cache.get(original);
          if (guardian) { material.transparent = true; guardianMaterials.add(material); }
          if (tint && inlay) colors.push(material);
        }
        material.envMapIntensity = .7;
        for (const value of Object.values(material)) if (value?.isTexture) value.anisotropy = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() ?? 1);
        return material;
      });
      if (object.material.length === 1) object.material = object.material[0];
    });
    node.add(clone); attached.push(clone); if (colors.length) tinted.push({ source: node, materials: [...new Set(colors)] }); return clone;
  }
  clonePart('quest-static', q.root); const masonry = clonePart('relic-static', r.root); relicWorld.cameraOccluders.push(masonry);
  bindings.forEach(({ node, key, tint, guardian }) => clonePart(key, node, tint, guardian));
  for (const [node, key] of meshSwaps) {
    const source = parts.get(key).children[0]; instances.set(node, { geometry: node.geometry, material: node.material }); node.geometry = source.geometry; node.material = source.material;
    node.computeBoundingSphere?.();
  }
  let disposed = false;
  return {
    update(time, night = 0) {
      if (disposed) return;
      const n = THREE.MathUtils.clamp(Number.isFinite(night) ? night : 0, 0, 1);
      for (const { source, materials } of tinted) for (const material of materials) {
        const original = Array.isArray(source.material) ? source.material[0] : source.material;
        if (original?.color) { material.color.copy(original.color); material.emissive.copy(original.color); }
        material.emissiveIntensity = .28 + .35 * n;
      }
      const fade = r.guardMaterials.values().next().value?.opacity ?? 1;
      for (const material of guardianMaterials) { material.opacity = fade; material.depthWrite = fade > .99; }
      const glow = guardianCache.get([...guardianCache.keys()].find(m => m.name === 'Adventure_Lit_Inlay'));
      if (glow && r.weakCore.material.color) { glow.color.copy(r.weakCore.material.color); glow.emissive.copy(glow.color); glow.emissiveIntensity = .5; }
    },
    dispose() {
      if (disposed) return; disposed = true; attached.forEach(node => node.removeFromParent());
      hidden.forEach((visible, node) => { node.visible = visible; }); replaced.forEach((geometry, node) => { node.geometry = geometry; });
      instances.forEach((original, node) => { node.geometry = original.geometry; node.material = original.material; node.computeBoundingSphere?.(); });
      relicWorld.cameraOccluders.splice(0, relicWorld.cameraOccluders.length, ...oldOccluders);
      empty.dispose(); newMaterials.forEach(material => material.dispose()); owned.dispose(); asset.scene.clear(); loading.delete(q.root);
    },
  };
}

export function loadLegacyAdventureArt(options) {
  const root = options.quests?.artHooks?.root;
  if (loading.has(root)) return loading.get(root);
  const promise = new GLTFLoader().loadAsync(new URL('../assets/park/legacy-adventures.glb', import.meta.url).href).then(asset => {
    const owned = resources(asset.scene), mapped = [...owned.materials].filter(material => material.map);
    if (mapped.length !== 5 || mapped.some(material => ['map', 'normalMap', 'metalnessMap', 'roughnessMap'].some(key => !material[key]?.image?.width))) { owned.dispose(); throw new Error('Legacy adventure PBR textures failed to decode'); }
    return attachLegacyAdventureArt({ ...options, asset });
  }).catch(error => { loading.delete(root); throw error; });
  if (root) loading.set(root, promise); return promise;
}
