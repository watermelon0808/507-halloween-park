import * as THREE from 'three';

const MANIFEST_URL = '/assets/world-v1/main-park-construction/dressing/layout.json';
const REPLACED_PACKS = new Set(['seasonal', 'main-park-skyline']);
const NIGHT_THRESHOLD = .5;
const TAU = 2 * Math.PI;
const FOG_BLUE = new THREE.Color('#2e405f');
const EYES = {
  idle: new THREE.Color('#ffe0b0'),
  win: new THREE.Color('#ff9145'),
  loss: new THREE.Color('#ad73ff'),
};

export function hideLegacyConstructionDressing(root, assetId) {
  if (!root || !REPLACED_PACKS.has(assetId)) return [];
  root.visible = false;
  return [root.name || assetId];
}

function release(root) {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  root.traverse(node => {
    if (!node.isMesh) return;
    geometries.add(node.geometry);
    for (const material of [node.material].flat()) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value?.isTexture) textures.add(value);
      }
    }
    if (node.isInstancedMesh) node.dispose();
  });
  for (const texture of textures) texture.dispose();
  for (const material of materials) material.dispose();
  for (const geometry of geometries) geometry.dispose();
}

function configureSky(root) {
  const replacements = new Map();
  root.traverse(node => {
    if (!node.isMesh) return;
    node.castShadow = false;
    node.receiveShadow = false;
    node.userData.noCameraOcclusion = true;
    const isTripoRock = node.userData.tripo_layer === 'floating-island-shell';
    const unlit = source => {
      if (!replacements.has(source)) {
        const accent = /chain-lantern|dragon-eye/i.test(source.name);
        const tint = source.color.clone().lerp(FOG_BLUE, accent ? .16 : .59);
        const replacement = new THREE.MeshBasicMaterial({
          color: tint, side: source.side, map: isTripoRock ? source.map : null,
        });
        replacement.name = source.name;
        replacements.set(source, replacement);
      }
      return replacements.get(source);
    };
    node.material = Array.isArray(node.material) ? node.material.map(unlit) : unlit(node.material);
  });
  for (const source of replacements.keys()) source.dispose();
}

function collectMaterials(root, name) {
  const matches = new Set();
  root.traverse(node => {
    if (node.isMesh) {
      for (const material of [node.material].flat()) {
        if (material.name === name) matches.add(material);
      }
    }
  });
  return [...matches];
}

export function createMainParkConstructionDressing({ scene, loader, flightPreview, fetchImpl = globalThis.fetch }) {
  const root = new THREE.Group();
  root.name = 'main-park-construction-dressing';
  let inFlight;
  let ready;
  let disposed = false;
  let night = false;
  let dayGroup, nightGroup, hoopNight, dragon, leftWing, rightWing, flightParticles, cape;
  let orbit;
  let activeFlightRing;
  let eyes = [];
  let emblem = [];
  let mood = 'idle';

  function setNight(value) {
    night = Boolean(value);
    if (dayGroup) dayGroup.visible = !night;
    if (nightGroup) nightGroup.visible = night;
    if (hoopNight) hoopNight.visible = night;
  }

  function setBossOutcome(value) {
    const next = Object.hasOwn(EYES, value) ? value : 'idle';
    if (mood === next) return;
    mood = next;
    for (const material of eyes) material.emissive.copy(EYES[mood]);
  }

  async function fetchAssets(url) {
    const response = await fetchImpl(url);
    if (!response.ok) throw new Error(`暮光乐园布置清单 HTTP ${response.status}`);
    const layout = await response.json();
    const roleNames = ['dressing', 'background', 'flight', 'boss'];
    if (layout.schemaVersion !== 1 || !roleNames.every(role => layout.assets[role]?.url)) {
      throw new Error('暮光乐园布置清单缺少模型');
    }
    const urls = roleNames.map(role => layout.assets[role].url);
    if (flightPreview) urls.push(flightPreview.asset.url);
    const loaded = await Promise.allSettled(urls.map(url => loader.loadAsync(url)));
    if (disposed || loaded.some(item => item.status === 'rejected')) {
      for (const item of loaded) if (item.status === 'fulfilled') release(item.value.scene);
      if (disposed) return null;
      throw loaded.find(item => item.status === 'rejected').reason;
    }
    const [props, sky, flight, boss, tripo] = loaded.map(item => item.value.scene);
    dayGroup = props.getObjectByName('DressingDay');
    nightGroup = props.getObjectByName('DressingNight');
    hoopNight = flight.getObjectByName('FlightNight');
    flightParticles = flight.getObjectByName('FlightParticles');
    dragon = sky.getObjectByName('DressingDragon');
    leftWing = sky.getObjectByName('DressingDragonWingL');
    rightWing = sky.getObjectByName('DressingDragonWingR');
    cape = boss.getObjectByName('BossCape');
    orbit = layout.sky.orbit;
    if (!dayGroup || !nightGroup || !dragon || !leftWing || !rightWing || !hoopNight || !cape) {
      for (const item of loaded) release(item.value.scene);
      throw new Error('暮光乐园布置模型缺少昼夜、翼骨或披风节点');
    }

    props.name = 'main-park-v5-festive-props';
    sky.name = 'main-park-v5-background';
    sky.userData.noCameraOcclusion = true;
    boss.name = 'main-park-v5-boss';
    boss.position.fromArray(layout.boss.anchor);
    boss.rotation.y = layout.boss.yaw || 0;
    for (const pack of [props, flight, boss]) {
      pack.traverse(node => {
        if (!node.isMesh) return;
        node.castShadow = node.userData.noCastShadow !== true;
        node.receiveShadow = true;
      });
    }
    if (tripo) {
      const retired = flight.children.find(node => node.userData.mode === 'both');
      const rim = hoopNight.children.find(node => node.isMesh && node.name.replaceAll(' ', '_') === 'Night_amber_rim');
      const structure = tripo.children.find(node => node.userData.construction_role === 'flight-ring');
      let hasStoneMaps = false;
      structure?.traverse(node => {
        if (!node.isMesh) return;
        node.castShadow = false;
        node.receiveShadow = true;
        hasStoneMaps ||= Boolean(node.material.map && node.material.normalMap);
      });
      if (!retired || !rim || !flightParticles || !structure || !hasStoneMaps ||
          flightParticles.position.distanceTo(new THREE.Vector3(...flightPreview.center)) > .001) {
        for (const item of loaded) release(item.value.scene);
        throw new Error('V02 飞行环实体、石材或粒子落位校验失败');
      }
      retired.removeFromParent();
      rim.removeFromParent();
      flight.name = 'MainParkFlightEffects';
      tripo.name = 'MainParkTripoFlightRingV02';
      flight.add(tripo);
      activeFlightRing = flightPreview.asset.id;
    }
    configureSky(sky);
    eyes = collectMaterials(boss, 'eyes');
    emblem = collectMaterials(boss, 'emblem');
    for (const light of eyes) light.emissive.copy(EYES[mood]);
    root.add(props, sky, flight, boss);
    setNight(night);
    scene.add(root);
    ready = { root, layout, lightMarkers: layout.lightMarkers ?? [] };
    return ready;
  }

  function load({ url = MANIFEST_URL } = {}) {
    if (disposed) return Promise.resolve(null);
    if (ready) return Promise.resolve(ready);
    inFlight ??= fetchAssets(url).finally(() => { inFlight = null; });
    return inFlight;
  }

  function update({ time = 0, nightBlend = night ? 1 : 0, reducedMotion = false, bossOutcome } = {}) {
    setNight(nightBlend >= NIGHT_THRESHOLD);
    if (bossOutcome !== undefined) setBossOutcome(bossOutcome);
    if (!ready) return;
    const motionTime = reducedMotion ? 0 : time;
    const phase = motionTime * TAU / orbit.periodSeconds;
    const [ox, oy, oz] = orbit.center;
    const [rx, rz] = orbit.radii;
    dragon.position.set(ox + rx * Math.cos(phase), oy + 15 * Math.sin(phase * 2), oz + rz * Math.sin(phase));
    dragon.rotation.y = Math.atan2(-rx * Math.sin(phase), rz * Math.cos(phase));
    const flap = .39 * Math.sin(TAU * orbit.flapHz * motionTime);
    leftWing.rotation.z = flap;
    rightWing.rotation.z = -flap;
    if (cape.morphTargetInfluences?.length) {
      cape.morphTargetInfluences[0] = reducedMotion ? 0 : .5 + .5 * Math.sin(TAU * .5 * motionTime);
    }
    for (const material of emblem) {
      material.emissiveIntensity = reducedMotion ? 1 : 1 + .2 * Math.sin(TAU * .36 * motionTime);
    }
    if (flightParticles) flightParticles.rotation.z = motionTime * .51;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    root.removeFromParent();
    release(root);
    root.clear();
    ready = null;
  }

  function stats() {
    return {ready:!!ready, ...(activeFlightRing && {flightRing:{assetId:activeFlightRing,
      particlesVisible:hoopNight.visible&&flightParticles.visible}})};
  }

  return { load, update, setNight, setBossOutcome, dispose, stats, root };
}
