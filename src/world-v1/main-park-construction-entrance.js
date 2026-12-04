import {adjustEntranceLayout, retireEntranceAssets, gateR1Colliders} from './entrance-004-site.js';
const layoutUrl = '/assets/world-v1/main-park-construction/entrance/layout.json';
const legacyStreet = 'street-common';
const legacyArrival = /^(?:w1:arrival-landmarks:)?(?:Grand gate|Gate |West gate|East gate|Central gate|Wardrobe |Atelier |Arrival evergreen|Arrival bench|Arrival refuse|Arrival visitor|Low forecourt|Outer forecourt|Visitor map)/i;
const replacesCollider = ({ id = '' }) => legacyArrival.test(id) || /^w1:(?:wardrobe-entrance|street-common):/.test(id);
const excludedArrivalGroups = new Set(['arrival-gate', 'arrival-wardrobe', 'arrival-forecourt']);
const replacedGateCollider = /^v5:entrance:(?:West tower$|East tower$|portal wall |vault-arc-clearance-|portal overhead clearance$|eclipse overhang$)/;
const replacedGateGroups = new Set(['Gate_Both', 'Gate_Day', 'Gate_Night']);
const point = ([x, y, z]) => ({ x, y, z });
const native = ([x, y, z]) => [x, -z, y];

// Keep the new portal, door clearance, spawn, walls and host in one site record.
export function siteConstructionEntrance(data, layout, gate = null, {gameEntrance = false} = {}) {
  if (!layout?.asset || !layout.wardrobe) return data;
  if (gameEntrance) {
    layout = adjustEntranceLayout(layout);
    retireEntranceAssets(data);
  }
  const { world } = data;
  const { wardrobe, asset } = layout;
  world.constructionEntrance = { assetId: asset.id, layoutUrl, ...(gameEntrance && {gameEntrance}) };
  if (gate) world.constructionEntrance.gate = { asset: gate.asset, collision: gate.collision, lightMarkers: gate.lightMarkers };
  world.park.wardrobe = { ...world.park.wardrobe, ...wardrobe, customizationReady: true };
  const stop = world.park.destinations.find(destination => destination.id === 'wardrobe');
  if (stop) Object.assign(stop, {
    name: '月影换装室',
    position: wardrobe.landing,
    yaw: wardrobe.yaw,
    brief: wardrobe.directions,
  });

  for (const npc of data.npcs) {
    if (npc.id === 'park-wardrobe-host') npc.position = point(wardrobe.position);
  }

  const arrival = world['arrival-landmarks'];
  if (arrival) {
    arrival.colliders = (arrival.colliders ?? []).filter(collider => !replacesCollider(collider));
    arrival.walkSurfaces = (arrival.walkSurfaces ?? []).filter(surface => !replacesCollider(surface));
    arrival.lightMarkers = (arrival.lightMarkers ?? []).filter(marker => marker.id.startsWith('arrival-lake-'));
    arrival.markers = (arrival.markers ?? []).map(marker => {
      const position = marker.id === 'wardrobe-npc' ? wardrobe.position :
        marker.id === 'wardrobe-door' ? wardrobe.door : null;
      return position ? { ...marker, game: position, native: native(position) } : marker;
    });
  }
  if (world.streets?.components) world.streets.components = world.streets.components.filter(id => id !== legacyStreet);
  if (Array.isArray(data.assets)) data.assets = data.assets.filter(record => record.id !== legacyStreet);
  if (Array.isArray(world.assets)) world.assets = world.assets.filter(record => record.id !== legacyStreet);
  if (world[legacyStreet]) delete world[legacyStreet];

  const pairs = [
    ['colliders', 'worldColliders'],
    ['walkSurfaces', 'walkSurfaces'],
    ['dayColliders'],
    ['nightColliders'],
    ['dayWalkSurfaces'],
    ['nightWalkSurfaces'],
  ];
  for (const [key, publicKey] of pairs) {
    const records = (data.environment[key] ?? []).filter(record =>
      !replacesCollider(record) && !(gameEntrance && /^(?:garden-(?:tree|planter)-arrival-(?:east|west)-|g-room:entrance-costume-atelier:)/.test(record.id)));
    const authored = layout[key] ?? [];
    if (gameEntrance && key === 'colliders') {
      records.push(...authored.filter(record => !replacedGateCollider.test(record.id)), ...gateR1Colliders());
    } else if (gate && key === 'colliders') {
      records.push(...authored.filter(record => !replacedGateCollider.test(record.id)), ...gate.colliders);
    } else {
      records.push(...authored);
    }
    data.environment[key] = records;
    if (publicKey) data[publicKey] = records;
  }
  return data;
}

export function hideLegacyConstructionEntrance(root, id, gameEntrance = false) {
  if (gameEntrance && id === 'interiors-g-common') {
    const retired = [];
    root.traverse(node => { if (node.name.includes('entrance-costume-atelier')) retired.push(node); });
    for(const node of retired) node.removeFromParent();
    return;
  }
  if (gameEntrance && id === 'main-park-gardens') {
    const retired = [];
    root.traverse(node => {
      if (/^arrival-(?:east|west)/.test(node.name)) retired.push(node);
    });
    for(const node of retired) node.removeFromParent();
    return;
  }
  if (id !== 'arrival-landmarks') return;
  const retired = [];
  root.traverse(node => {
    if (excludedArrivalGroups.has(node.userData.arrivalGroup)) retired.push(node);
  });
  for (const node of retired) node.removeFromParent();
}

export function createMainParkConstructionEntrance({ scene, loader, entrance }) {
  let root, layout, loading, disposed = false, night, gateRoot;
  let crescent, verge;
  const gatePhase = {value:0};
  const day = [], dark = [], lights = new Map();

  function update(frame) {
    const {nightBlend} = frame;
    gatePhase.value = nightBlend;
    if (verge && frame.camera) verge.update(frame,root);
    const isNight = nightBlend >= 0.48;
    if (isNight !== night) {
      night = isNight;
      for (const node of day) node.visible = !night;
      for (const node of dark) node.visible = night;
    }
    for (const [material, strength] of lights) material.emissiveIntensity = strength * nightBlend;
  }

  async function build() {
    const response = await fetch(entrance?.layoutUrl ?? layoutUrl);
    if (!response.ok) throw new Error('入口施工布局加载失败 ' + response.status);
    layout = await response.json();
    const {scene:source} = await loader.loadAsync(layout.asset.url);
    const gate = entrance?.gate;
    if (entrance?.gameEntrance) {
      layout = adjustEntranceLayout(layout);
      const [{scene:model}, {gateLighting}, {createEntranceVerge}, {stripDisplayShops}] = await Promise.all([
        loader.loadAsync('/assets/world-v1/entrance-004/eclipse-gate-r1.glb'),
        import('./entrance-004-finishes.js'), import('./entrance-004-verge.js'), import('./playable-main-street.js'),
      ]);
      const placeholders = source.children.filter(node => replacedGateGroups.has(node.name.replaceAll(' ', '_')));
      if (placeholders.length !== 3) throw new Error('缺少原入口门楼组，无法替换');
      for (const node of placeholders) { node.removeFromParent(); }
      stripDisplayShops(source);
      model.name = '507-ART-001-R1';
      const finishes = new Set();
      for(const group of model.children) {
        const solid = /^(01_Portal|06_(?:East|West)_tower|09_(?:East|West)_tower)/.test(group.name);
        group.traverse(node => {
          if(!node.isMesh)return;
          node.userData.runtime_camera_occluder = solid;
          node.userData.cast_shadow = true;
          for(const material of [node.material].flat()) {
            if(finishes.has(material))continue;
            finishes.add(material);
            gateLighting(material, gatePhase);
            if(material.userData.night_glow && material.emissive){
              const peak = Math.max(material.emissive.r,material.emissive.g,material.emissive.b);
              if(peak>0)material.emissive.multiplyScalar(1/peak);
            }
          }
        });
      }
      source.add(model);
      verge = createEntranceVerge({scene,loader});
    } else if (gate) {
      try {
        const {scene:preview} = await loader.loadAsync(gate.asset.url);
        const retired = source.children.filter(node => replacedGateGroups.has(node.name.replaceAll(' ', '_')));
        let structure;
        preview.traverse(node => {
          if (node.isMesh && node.userData.tripo_processed === true) structure = node;
          const material = node.material;
          if (node.userData.season === 'night' && material?.userData.night_glow &&
              material.userData.night_emissive_strength > 0) crescent = material;
        });
        if (retired.length !== replacedGateGroups.size || !structure?.geometry.index ||
            !structure.material.map || !structure.material.normalMap || !structure.material.roughnessMap || !crescent) {
          release(preview);
          throw new Error('V03 网格、PBR 材质、月牙或旧门楼定位不完整');
        }
        for (const node of retired) node.removeFromParent();
        preview.name = 'MainParkTripoGateV03';
        source.add(preview);
        gateRoot = preview;
        layout.lightMarkers = (layout.lightMarkers ?? []).filter(marker => !marker.id.startsWith('gate-')).concat(gate.lightMarkers);
      } catch (error) {
        release(source);
        throw new Error('V03 月蚀门楼预览加载失败：' + error.message, {cause: error});
      }
    }
    root = source;
    root.name = 'MainParkConstructionEntrance';
    root.traverse(node => {
      if (node.userData.season === 'day') day.push(node);
      if (node.userData.season === 'night') dark.push(node);
      if (!node.isMesh) return;
      node.castShadow = node.userData.cast_shadow === true;
      node.receiveShadow = true;
      if (entrance?.gameEntrance && /^Wardrobe.*illuminated core$/i.test(node.name.replaceAll('_',' ')) && !Array.isArray(node.material)) {
        const glass=node.material.clone();
        node.material=glass;
        lights.set(glass,Math.min(.85,glass.userData.night_emissive_strength??glass.emissiveIntensity));
      }
      for (const material of [node.material].flat()) {
        if (!material.userData.night_glow || lights.has(material)) continue;
        lights.set(material, material.userData.night_emissive_strength ?? material.emissiveIntensity);
      }
    });
    if (disposed) release(root);
    else scene.add(root);
    return { root, layout, gateRoot };
  }

  return {
    get root() { return root; },
    get layout() { return layout; },
    load() { return loading ??= build(); },
    update(frame) { if (root && !disposed) update(frame); },
    stats() {
      return {ready: !!root && !disposed, night, dayNodes: day.length, nightNodes: dark.length,
        ...(verge && {visualGate: '507-ART-001-R1', vegetation: verge.stats()}),
        ...(gateRoot && {gate: {assetId: entrance.gate.asset.id, collisionCount: entrance.gate.collision.count,
          crescentIntensity: crescent.emissiveIntensity}})};
    },
    dispose() {
      disposed = true;
      if (root) release(root);
      verge?.dispose();
      day.length = dark.length = 0;
      lights.clear();
    },
  };
}

function release(root) {
  root.removeFromParent();
  const geometries = new Set(), materials = new Set(), textures = new Set();
  root.traverse(node => {
    if (!node.isMesh) return;
    geometries.add(node.geometry);
    for (const material of [node.material].flat()) {
      materials.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    }
  });
  for (const resource of [...geometries, ...materials, ...textures]) resource.dispose();
}
