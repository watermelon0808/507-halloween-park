import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD_DETAIL_COLLIDERS, WORLD_DETAIL_LIGHTS } from './world-details-layout.js';

const loading = new WeakMap();
export function attachWorldDetails({ world, lakeLife, asset, renderer }) {
  const ocean = world.oceanScenery?.artHooks, lake = lakeLife.artHooks;
  if (!ocean || !lake) throw new Error('World detail animation hooks missing');
  const templates = new Map(asset.scene.children.map(node => [node.name, node]));
  const required = ['ocean-environment','ocean-dome-carrier','ocean-water-carrier','fish','shark-body','shark-tail','jelly','ghost-air','ghost-land','ghost-water','background-ghost-body','background-ghost-face','lake-environment','district-gate','photo-set','cemetery','kelp'];
  if (required.some(key => !templates.get(key)?.children.length)) throw new Error('Authored world detail templates incomplete');
  const geometries = new Set(), materials = new Set(), textures = new Set(), attached = [], hidden = new Map(), swaps = new Map(), ghostFade = [], jellies = [];
  asset.scene.traverse(node => { if (node.isMesh) { geometries.add(node.geometry); for (const m of [node.material].flat()) { materials.add(m); for (const value of Object.values(m)) if (value?.isTexture) textures.add(value); } } });
  const hide = node => { if (!hidden.has(node)) { hidden.set(node, node.visible); node.visible = false; } };
  const originalOccluders = [...ocean.cameraOccluders], addedColliders = [];
  function clone(key, parent, fading = false) {
    const copy = templates.get(key).clone(true); copy.name = `authored-world-detail-${key}`; const own = new Map();
    copy.traverse(node => {
      if (!node.isMesh) return; node.castShadow = node.receiveShadow = true;
      node.material = [node.material].flat().map(material => {
        if (fading) { if (!own.has(material)) { const m = material.clone(); own.set(material, m); materials.add(m); ghostFade.push({ material: m, opacity: material.opacity }); } material = own.get(material); material.transparent = true; material.depthWrite = false; }
        material.envMapIntensity = .65;
        if (material.transparent) { material.depthWrite = false; material.forceSinglePass = true; node.castShadow = false; }
        for (const value of Object.values(material)) if (value?.isTexture) value.anisotropy = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() ?? 1);
        return material;
      }); if (node.material.length === 1) node.material = node.material[0];
    }); parent.add(copy); attached.push(copy); return copy;
  }
  function merged(key, scale = 1) {
    const root = templates.get(key); root.updateMatrixWorld(true); const inverse = root.matrixWorld.clone().invert(), parts = [], mats = [];
    root.traverse(node => { if (!node.isMesh) return; const g = node.geometry.clone(); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, node.matrixWorld)); g.scale(scale, scale, scale); parts.push(g); mats.push(node.material); });
    const geometry = mergeGeometries(parts, true); parts.forEach(g => g.dispose()); geometry.computeBoundingBox(); geometry.computeBoundingSphere(); geometries.add(geometry); return { geometry, material: mats };
  }
  function swap(node, part) { swaps.set(node, { geometry: node.geometry, material: node.material }); node.geometry = part.geometry; node.material = part.material; node.computeBoundingSphere?.(); }
  ocean.staticLegacy.forEach(hide); const replacement = clone('ocean-environment', ocean.root);
  // Fixture lenses share their own copy. Creature luminescence stays independent.
  const fixtureMaterials=new Map();
  function isolateFixtures(group){group.traverse(node=>{if(!node.isMesh)return;const list=[node.material].flat().map(m=>{if(m.name!=='WorldDetail_Restrained_Seafoam')return m;if(!fixtureMaterials.has(m)){const copy=m.clone();materials.add(copy);fixtureMaterials.set(m,{material:copy,base:m.emissiveIntensity});}return fixtureMaterials.get(m).material;});node.material=list.length===1?list[0]:list;});}
  isolateFixtures(replacement);
  for (let i = ocean.cameraOccluders.length - 1; i >= 0; i--) if (hidden.has(ocean.cameraOccluders[i])) ocean.cameraOccluders.splice(i, 1);
  ocean.cameraOccluders.push(replacement);
  // The new carrier contains world-space vertices. Reuse the existing shader
  // and its uniform clock, resetting only the former ellipsoid transform.
  const domePart = merged('ocean-dome-carrier'), dome = ocean.dome, domeTransform = { position: dome.position.clone(), quaternion: dome.quaternion.clone(), scale: dome.scale.clone() };
  swap(dome, { geometry: domePart.geometry, material: dome.material }); dome.position.set(0, 0, 0); dome.quaternion.identity(); dome.scale.set(1, 1, 1);
  const water=ocean.water,waterTransform={position:water.position.clone(),quaternion:water.quaternion.clone(),scale:water.scale.clone()};
  swap(water,{geometry:merged('ocean-water-carrier').geometry,material:water.material});water.position.set(0,0,0);water.quaternion.identity();water.scale.set(1,1,1);
  const fishTime = { value: 0 }, fishMaterials = new Map();
  function fishPart(scale) {
    const p = merged('fish', scale);
    p.material = p.material.map(original => {
      if (!fishMaterials.has(original)) {
        const m = original.clone(); materials.add(m); m.onBeforeCompile = shader => {
          shader.uniforms.uFishTime = fishTime;
          shader.vertexShader = 'uniform float uFishTime;\n' + shader.vertexShader;
          shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat fishPhase=uFishTime*5.0;\n#ifdef USE_INSTANCING\nfishPhase+=instanceMatrix[3].x*.3;\n#endif\ntransformed.x+=sin(fishPhase+position.z*8.0)*.065*smoothstep(.05,.65,position.z);');
        }; m.customProgramCacheKey = () => 'authored-fish-tail-v1'; fishMaterials.set(original, m);
      } return fishMaterials.get(original);
    }); return p;
  }
  swap(ocean.fish, fishPart(1)); swap(lake.fish, fishPart(.6));
  for (const { group, tail } of lake.sharks) { group.traverse(node => { if (node.isMesh) hide(node); }); clone('shark-body', group); clone('shark-tail', tail); }
  for (const group of ocean.jellies) { group.traverse(node => { if (node.isMesh) hide(node); }); jellies.push(clone('jelly', group)); }
  const dynamic = new Set([lake.fish, lake.seaGrass, lake.bubbles]);
  [...lake.sharks.map(s => s.group), lake.ghostRoot].forEach(group => group.traverse(node => dynamic.add(node)));
  lake.root.traverse(node => { if (node.isMesh && !dynamic.has(node)) hide(node); }); clone('lake-environment', lake.root);
  lake.ghosts.forEach(({ group, interactable }) => { group.traverse(node => { if (node.isMesh) hide(node); }); clone('ghost-' + interactable.medium, group, true); });
  for (const [node, key] of [[lake.backgroundGhosts, 'background-ghost-body'], [lake.backgroundFaces, 'background-ghost-face']]) {
    const p = merged(key); p.material = p.material.map(original => { const m = original.clone(); m.transparent = true; m.depthWrite = false; materials.add(m); ghostFade.push({ material: m, opacity: m.opacity }); return m; }); swap(node, p);
  }
  swap(lake.seaGrass, merged('kelp'));
  // District roots retain their exact rotation/marker/collider positions.
  const park = ocean.root.parent;
  for (const gate of park.children.filter(node => node.name.startsWith('district-gate-'))) {
    gate.traverse(node => { if (node.isMesh && !(node.material?.isMeshBasicMaterial && node.material.map?.isCanvasTexture)) hide(node); }); isolateFixtures(clone('district-gate', gate));

  }
  if (world.worldDetailHooks?.photo) {
    world.worldDetailHooks.photo.forEach(hide); const photo = clone('photo-set', park); photo.position.set(0, 0, 30);photo.scale.x=1.15;
  }
  if (world.worldDetailHooks?.graves) {
    world.worldDetailHooks.graves.forEach(hide);
    for (const x of [-25.2, 25.2]) { const cemetery = clone('cemetery', park); cemetery.position.set(x, 0, -43.5); }
  }
  addedColliders.push(...WORLD_DETAIL_COLLIDERS);world.colliders.push(...addedColliders);
  let disposed = false;
  return {
    lightMarkers:WORLD_DETAIL_LIGHTS,
    getTemplate(name) {
      if(disposed||name!=='ghost-water')return null;
      const copy=templates.get(name).clone(true);copy.name='authored-escort-ghost-water';copy.visible=true;
      copy.userData.authoring='Blender';copy.userData.sharedGeometry=true;
      return copy;
    },
    update(time, night = 0) { if (disposed) return; const t = Number.isFinite(time) ? time : 0; fishTime.value = ((t % (20*Math.PI)) + 20*Math.PI) % (20*Math.PI); const n = THREE.MathUtils.clamp(night || 0, 0, 1); fixtureMaterials.forEach(({material,base})=>{material.emissiveIntensity=base*(.05+.95*n);});ghostFade.forEach(({ material, opacity }) => { material.opacity = opacity * n; }); jellies.forEach((node, i) => { node.scale.y = .96 + Math.sin(t * 1.8 + i) * .04; }); },
    dispose() {
      if (disposed) return; disposed = true; attached.forEach(node => node.removeFromParent()); hidden.forEach((visible, node) => { node.visible = visible; }); swaps.forEach((old, node) => { node.geometry = old.geometry; node.material = old.material; node.computeBoundingSphere?.(); });
      dome.position.copy(domeTransform.position); dome.quaternion.copy(domeTransform.quaternion); dome.scale.copy(domeTransform.scale); ocean.cameraOccluders.splice(0, ocean.cameraOccluders.length, ...originalOccluders);
      water.position.copy(waterTransform.position);water.quaternion.copy(waterTransform.quaternion);water.scale.copy(waterTransform.scale);
      for(let i=world.colliders.length-1;i>=0;i--)if(addedColliders.includes(world.colliders[i]))world.colliders.splice(i,1);
      geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); textures.forEach(t => t.dispose()); asset.scene.clear(); loading.delete(lake.root);
    },
  };
}
export function loadWorldDetails(options) {
  const key = options.lakeLife.artHooks.root;
  if (loading.has(key)) return loading.get(key);
  const promise = new GLTFLoader().loadAsync(new URL('../assets/park/world-details.glb', import.meta.url).href).then(asset => {
    const mapped = new Set(); asset.scene.traverse(node => { if (node.isMesh) for (const m of [node.material].flat()) if (m.map) mapped.add(m); });
    if (mapped.size < 5 || [...mapped].some(m => ['map','normalMap','roughnessMap','metalnessMap'].some(k => !m[k]?.image?.width))) throw new Error('World detail PBR textures failed to decode');
    return attachWorldDetails({ ...options, asset });
  }).catch(error => { loading.delete(key); throw error; }); loading.set(key, promise); return promise;
}
