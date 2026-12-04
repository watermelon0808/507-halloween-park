import * as THREE from 'three';
import { loadModelWithRetry } from './asset-retry.js';
import { releasePreparedModelParser } from './model-lifetime.js';
import { ENTRANCE_EXHIBIT_DIR, EXHIBIT_BASE_HEIGHT, entranceStandPosition } from './entrance-exhibit-layout.js';

const ACCESS_RADIUS = 3.1;

// glTF exporters use different origins and units. Fit the authored scene in a
// separate parent so its skeleton, node transforms and animation tracks survive.
export function fitExhibit(scene, item, accessory) {
  const facing = new THREE.Group();
  facing.rotation.y = item.yaw ?? 0;
  facing.add(scene);
  facing.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(facing);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  if (!Number.isFinite(size.y) || bounds.isEmpty() || size.lengthSq() === 0) {
    throw new Error('展品没有可显示的几何体');
  }
  const span = Math.max(size.x, size.y, size.z);
  const scale = accessory ? THREE.MathUtils.clamp(item.height ?? .75, .38, 1.25) / span
    : Math.min((item.height ?? 1.8) / Math.max(.001, size.y), 2.75 / Math.max(.001, size.x, size.z));
  facing.scale.setScalar(scale);
  facing.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
  const mount = new THREE.Group();
  mount.add(facing);
  const idle = item.animations?.find(clip => /(?:idle|standby|待机)/i.test(clip.name));
  // An authored idle is safe for an anchored display. Walk/root-motion clips
  // belong to locomotion and can take a character off their pedestal.
  if (idle && !accessory) {
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(idle).play();
    mount.userData.mixer = mixer;
  }
  return mount;
}

export function disposeModel(root) {
  if (!root) return;
  root.removeFromParent();
  const mixer = root.userData.mixer;
  if (mixer) { mixer.stopAllAction(); mixer.uncacheRoot(mixer.getRoot()); }
  const resources = new Set(), bitmaps = new Set();
  root.traverse(node => {
    if (!node.isMesh) return;
    resources.add(node.geometry);
    if (node.skeleton) resources.add(node.skeleton);
    for (const material of [].concat(node.material ?? [])) {
      resources.add(material);
      for (const texture of Object.values(material)) if (texture?.isTexture) {
        resources.add(texture);
        if (texture.image?.close) bitmaps.add(texture.image);
      }
    }
  });
  for (const resource of resources) resource?.dispose();
  // The exhibit GLBs own their embedded images. Texture.dispose releases the
  // GPU allocation; ImageBitmap.close also releases the browser's decoded copy.
  for (const bitmap of bitmaps) bitmap.close();
}

export function createEntranceExhibits(scene, loader) {
  const stands = new Map();
  const gallery = new THREE.Group();
  gallery.name = 'entrance-exhibits';
  const geometry = new THREE.CylinderGeometry(.93, 1.02, EXHIBIT_BASE_HEIGHT, 24);
  const stone = new THREE.MeshStandardMaterial({color:0x43444a, metalness:.18, roughness:.58});
  const assetUrl = file => '/' + ENTRANCE_EXHIBIT_DIR + encodeURIComponent(file);
  let platforms, pending = 0, disposed = false;

  function install(layout) {
    if (!layout?.stands?.length || stands.size) return;
    scene.add(gallery);
    platforms = new THREE.InstancedMesh(geometry, stone, layout.stands.length);
    platforms.name = 'entrance-exhibit-bases';
    platforms.receiveShadow = true;
    const transform = new THREE.Matrix4();
    layout.stands.forEach((def, i) => {
      const pos = entranceStandPosition(i);
      const root = new THREE.Group();
      root.name = 'entrance-exhibit:' + def.id;
      root.position.set(pos.x, pos.y + EXHIBIT_BASE_HEIGHT, pos.z);
      root.rotation.y = -Math.sign(pos.x) * Math.PI / 5;
      gallery.add(root);
      platforms.setMatrixAt(i, transform.makeTranslation(pos.x, pos.y + EXHIBIT_BASE_HEIGHT / 2, pos.z));
      stands.set(def.id, {def, position:pos, root, variant:-1, accessory:-1, variantPending:null,
        accessoryPending:null, variantToken:0, accessoryToken:0, character:null, prop:null, error:null,
        attempted:false, detail:null, variantFile:null});
    });
    gallery.add(platforms);
  }

  async function select(id, type, index, detail = 'near') {
    const stand = stands.get(id);
    if (!stand || disposed || !['variant', 'accessory'].includes(type)) return false;
    const accessory = type === 'accessory';
    const entries = accessory ? stand.def.accessories : stand.def.variants;
    const key = accessory ? 'prop' : 'character';
    const entry = entries?.[index];
    if (!entry && !(accessory && index === -1)) return false;
    const file = !accessory && detail === 'far' && entry?.lodFile ? entry.lodFile : entry?.file ?? '';
    if (stand[type + 'Pending'] === file) return true;
    const tokenKey = type + 'Token';
    const token = ++stand[tokenKey];
    if (stand[type] === index && (accessory || stand.variantFile === file)) {
      stand[type + 'Pending'] = null;
      return true;
    }
    stand[type + 'Pending'] = file;
    stand.error = null;
    if (!entry) {
      disposeModel(stand[key]); stand[key] = null;
      stand[type] = -1; stand[type + 'Pending'] = null;
      return true;
    }
    if (!accessory) stand.attempted = true;
    pending++;
    let next;
    try {
      const gltf = await loadModelWithRetry(loader, assetUrl(file));
      next = gltf.scene;
      releasePreparedModelParser(gltf);
      if (disposed || token !== stand[tokenKey]) return true;
      next = fitExhibit(next, {...entry, animations:gltf.animations}, accessory);
      next.name = (accessory ? 'exhibit-accessory:' : 'exhibit-character:') + id;
      if (accessory) next.position.set(0, .88, 1.03);
      next.traverse(node => {
        if (node.isMesh) node.receiveShadow = true;
      });
      stand.root.add(next);
      disposeModel(stand[key]);
      stand[key] = next;
      stand[type] = index;
      if (!accessory) {
        stand.variantFile = file;
        stand.detail = file === entry.file ? 'near' : 'far';
      }
      next = null;
      return true;
    } catch (error) {
      if (token === stand[tokenKey]) stand.error = String(error.message ?? error);
      console.warn('Entrance exhibit load failed', id, file, error);
      return false;
    } finally {
      disposeModel(next);
      if (token === stand[tokenKey]) stand[type + 'Pending'] = null;
      pending--;
    }
  }

  function update(dt, position, reducedMotion = false) {
    if (!stands.size || disposed) return;
    const distanceFromEntrance = position.x ** 2 + (position.z - 52) ** 2 + (position.y - 4) ** 2;
    gallery.visible = distanceFromEntrance < 105 ** 2;
    if (distanceFromEntrance > 75 ** 2) return;
    let closest, nextIndex, nextDetail, priority = Infinity;
    for (const stand of stands.values()) {
      const p = stand.position;
      const d2 = (p.x-position.x)**2 + (p.y-position.y)**2 + (p.z-position.z)**2;
      if (!reducedMotion && d2 < 17**2) stand.character?.userData.mixer?.update(dt);
      if (stand.variantPending !== null || stand.error || pending >= 2) continue;
      const index = Math.max(stand.variant,0);
      const entry = stand.def.variants[index];
      const detail = entry.lodFile && d2 > (stand.detail === 'near' ? 16 : 11) ** 2 ? 'far' : 'near';
      if (stand.attempted && detail === stand.detail) continue;
      const rank = (stand.detail === 'near' && detail === 'far' ? 10000 : 0) + d2;
      if (rank < priority) { closest = stand; nextIndex = index; nextDetail = detail; priority = rank; }
    }
    // One new transfer per frame; cap how many decoders compete with scene startup.
    if (closest) void select(closest.def.id, 'variant', nextIndex, nextDetail);
  }

  function nearest(point) {
    let nearestStand, best = ACCESS_RADIUS * ACCESS_RADIUS;
    for (const stand of stands.values()) {
      const p = stand.position;
      const d2 = (p.x-point.x)**2 + (p.y-point.y)**2 + (p.z-point.z)**2;
      if (d2 < best) { nearestStand = stand; best = d2; }
    }
    if (!nearestStand) return null;
    const {def,position} = nearestStand;
    return { id:'entrance-exhibit:' + def.id, exhibit:nearestStand, name:def.name,
      position, interactionRadius:ACCESS_RADIUS, prompt:'查看' + def.name };
  }

  function stats() {
    const list = [...stands.values()].map(s=>({id:s.def.id, name:s.def.name, position:s.position,
      loaded:!!s.character, variant:s.variant, accessory:s.accessory, detail:s.detail, error:s.error}));
    return { total:stands.size, loaded:list.filter(s=>s.loaded).length, loading:pending, stands:list };
  }

  function dispose() {
    disposed = true;
    for (const stand of stands.values()) { disposeModel(stand.character); disposeModel(stand.prop); }
    stands.clear();
    platforms?.dispose();
    geometry.dispose(); stone.dispose(); gallery.removeFromParent();
  }
  return { install, update, select, nearest, stats, dispose };
}
