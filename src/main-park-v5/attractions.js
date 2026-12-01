const FLOOR = 4.064;
const TAU = Math.PI * 2;
const LOCAL = '/assets/world-v1/main-park-v5/attractions/';
const SOURCE = {
  ferris: LOCAL + 'ferris-v04.glb',
  carousel: LOCAL + 'carousel.glb',
  pirate: LOCAL + 'pirate.glb',
  drop: LOCAL + 'drop-tower.glb',
  coaster: LOCAL + 'coaster-v04.glb',
  flight: LOCAL + 'flight-ring-v02.glb',
  sky: LOCAL + 'sky-v01.glb',
};

// S13 survey points shared by finished facilities and reserved plots.
export const ATTRACTION_PLACEMENTS = Object.freeze({
  carousel: [-27, FLOOR, -19],
  pirate: [-84, FLOOR, -58],
  drop: [-108, FLOOR, -95],
  coaster: [-171, FLOOR, -183],
  ferris: [89, FLOOR, -460],
  pendulum: [-81, FLOOR, -144],
  carpet: [-28, FLOOR, -144],
  octopus: [28, FLOOR, -144],
  jets: [81, FLOOR, -144],
  tower: [-81, FLOOR, -196],
  balloon: [-28, FLOOR, -196],
  ghostcar: [28, FLOOR, -196],
  glider: [81, FLOOR, -196],
});

const TITLES = {
  carousel: '旋转木马',
  pirate: '海盗船',
  drop: '跳楼机',
  coaster: '过山车',
  ferris: '摩天轮',
  pendulum: '夜魇大摆锤',
  carpet: '星纹魔毯',
  octopus: '深海章鱼',
  jets: '幽灵喷气机',
  tower: '星雾观景塔',
  balloon: '月光热气球',
  ghostcar: '幽灵探险车',
  glider: '夜翼滑翔',
};

export const RESERVED_ATTRACTIONS = Object.freeze([
  'pendulum', 'carpet', 'octopus', 'jets', 'tower', 'balloon', 'ghostcar', 'glider',
]);

function animatedWorkshop(THREE, asset, clipNames) {
  const clips = asset.animations.filter(clip => clipNames(clip.name));
  if (!clips.length) throw new Error(`游乐设施缺少已校验的播放片段 ${asset.name}`);
  const mixer = new THREE.AnimationMixer(asset);
  for (const clip of clips) mixer.clipAction(clip).play();
  mixer.update(0);
  return mixer;
}

function skyScenery(THREE, sky) {
  const fog = new THREE.Color('#2e405f');
  const finishes = new Map();
  sky.name = 'S13 Tripo four-island skyline';
  sky.userData.noCameraOcclusion = true;
  sky.traverse(node => {
    if (!node.isMesh) return;
    node.castShadow = false;
    node.receiveShadow = false;
    node.userData.noCameraOcclusion = true;
    const rock = node.userData.tripo_layer === 'floating-island-shell';
    const convert = source => {
      if (!finishes.has(source)) {
        const pendant = /chain-lantern|dragon-eye|waterfall/i.test(source.name);
        const color = source.color.clone().lerp(fog, pendant ? .14 : .46);
        finishes.set(source, new THREE.MeshBasicMaterial({
          color, map: rock ? source.map : null, side: source.side, name: source.name,
        }));
      }
      return finishes.get(source);
    };
    node.material = Array.isArray(node.material) ? node.material.map(convert) : convert(node.material);
  });
  const dragon = sky.getObjectByName('DressingDragon');
  const left = sky.getObjectByName('DressingDragonWingL');
  const right = sky.getObjectByName('DressingDragonWingR');
  if (!dragon || !left || !right) throw new Error('天际线缺少已配平的龙和双翼');
  return elapsed => {
    const phase = elapsed * TAU / 90;
    dragon.position.set(203 * Math.cos(phase), 215 + 15 * Math.sin(phase * 2), -258 + 152 * Math.sin(phase));
    dragon.rotation.y = Math.atan2(-203 * Math.sin(phase), 152 * Math.cos(phase));
    left.rotation.z = .39 * Math.sin(TAU * .8 * elapsed);
    right.rotation.z = -left.rotation.z;
  };
}

function flightRingLight(flight) {
  const inlays = new Set();
  flight.traverse(node => {
    if (!node.isMesh) return;
    for (const material of [node.material].flat()) {
      if (material.emissive && material.name.startsWith('Aged brushed bronze')) inlays.add(material);
    }
  });
  for (const material of inlays) material.emissive.set('#ff9c3b');
  return isNight => {
    for (const material of inlays) material.emissiveIntensity = isNight ? .24 : 0;
  };
}

function ferrisLights(THREE, wheel, mounts) {
  const rotor = wheel.getObjectByName('rotor');
  if (!rotor || mounts.rimLights.length !== 336 || mounts.spokes.length !== 256) {
    throw new Error('摩天轮缺少已测量的实际灯具安装位');
  }
  const lightGroups = [];
  // A wheel lamp is sub-pixel from the western boardwalk. Give the physical
  // bulbs HDR radiance so the same lens bloom that hits the foreground lamps
  // also preserves their alternating gaps when seen across the lake.
  const bulb = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe3c0').multiplyScalar(6.8) });
  const threshold = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd2a0').multiplyScalar(4.6) });
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const sample = new THREE.Object3D();
  function install(parent, label, entries, size, finish) {
    const mesh = new THREE.InstancedMesh(unit, finish, entries.length);
    mesh.name = label;
    for (const [i, [x, y, z, angle, dimensions = size]] of entries.entries()) {
      sample.position.set(x, y, z);
      sample.rotation.set(0, 0, angle);
      sample.scale.fromArray(dimensions);
      sample.updateMatrix();
      mesh.setMatrixAt(i, sample.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.visible = false;
    parent.add(mesh);
    lightGroups.push(mesh);
  }
  install(rotor, 'Ferris warm rim lights fixed to the actual rim', mounts.rimLights, [1.42, .32, .23], bulb);
  install(rotor, 'Ferris radial light bars fixed to the actual spokes', mounts.spokes, [1.18, .23, .21], threshold);
  for (let i = 0; i < 8; i++) {
    const cabin = rotor.getObjectByName(`cabin_pivot-ferris-0${i}`);
    if (!cabin) continue;
    install(cabin, 'Ferris cabin and door lamps', [
      [0, -.32, -.14, 0, [1.34, .16, .18]],
      [.96, -1.05, -1.37, 0],
      [-.96, -1.05, 1.46, 0],
    ], [.17, .33, .13], bulb);
  }
  return {
    stats: { rimLights: mounts.rimLights.length, radialLights: mounts.spokes.length, cabins: lightGroups.length - 2 },
    update(isNight) {
      for (const lamps of lightGroups) lamps.visible = isNight;
    },
  };
}

function highlandQueueDecks(THREE) {
  const root = new THREE.Group();
  root.name = 'S13 new boarding decks and queue lanes';
  const sample = new THREE.Object3D();
  const template = [
    ['deck', [0, .13, 10.2], [10.1, .26, 3.5]],
    ['stone', [0, .065, 14.8], [10.1, .13, 5.7]],
    ['trim', [0, .263, 11.90], [9.9, .026, .14]],
    ['trim', [-3.42, .13, 18.15], [2.30, .16, 1.20], -.10],
  ];
  for (const [z, start, stop] of [[16.5, -4.72, 3.0], [14.66, -3.0, 4.72], [12.82, -4.72, 3.0]]) {
    for (const y of [.54, 1.01]) template.push(['iron', [(start + stop) / 2, y, z], [stop - start, .085, .075]]);
    for (let i = 0; i < 5; i++) {
      const x = start + (stop - start) * i / 4;
      template.push(['iron', [x, .53, z], [.092, .88, .092]]);
      template.push(['trim', [x, 1.03, z], [.135, .091, .135]]);
    }
  }
  const box = new THREE.BoxGeometry(1, 1, 1);
  const colors = { deck: '#4b5258', stone: '#7b7e81', iron: '#343e48', trim: '#b4935d' };
  for (const [kind, color] of Object.entries(colors)) {
    const matches = template.filter(row => row[0] === kind);
    const finish = new THREE.MeshStandardMaterial({ color, roughness: kind === 'iron' ? .48 : .81 });
    const part = new THREE.InstancedMesh(box, finish, RESERVED_ATTRACTIONS.length * matches.length);
    part.name = `Highland boarding ${kind}`;
    let i = 0;
    for (const id of RESERVED_ATTRACTIONS) {
      const [x, y, z] = ATTRACTION_PLACEMENTS[id];
      for (const [, local, size, angle = 0] of matches) {
        sample.position.set(local[0] + x, local[1] + y, local[2] + z);
        sample.scale.fromArray(size);
        sample.rotation.set(angle, 0, 0);
        sample.updateMatrix();
        part.setMatrixAt(i++, sample.matrix);
      }
    }
    part.instanceMatrix.needsUpdate = true;
    part.computeBoundingSphere();
    part.receiveShadow = true;
    root.add(part);
  }
  return root;
}

export async function createAttractions({ THREE, scene, load, registerUpdate, fetchImpl = globalThis.fetch }) {
  const [entries, lightMounts] = await Promise.all([
    Promise.all(Object.entries(SOURCE).map(async ([id, url]) => [id, await load(url)])),
    fetchImpl(LOCAL + 'ferris-light-mounts.json').then(response => {
      if (!response.ok) throw new Error('摩天轮灯具坐标无法加载');
      return response.json();
    }),
  ]);
  const models = Object.fromEntries(entries);
  const root = new THREE.Group();
  root.name = 'S13 new attractions and skyline';
  const mixers = [];
  const selection = {
    ferris: name => name === 'Observation lap',
    carousel: name => name.startsWith('Original motion'),
    pirate: name => name === 'Scene',
    drop: name => name.startsWith('Drop tower'),
    coaster: () => true,
  };
  for (const [id, filter] of Object.entries(selection)) {
    const asset = models[id];
    asset.name = `attraction-${id}`;
    asset.userData.attractionId = id;
    asset.userData.title = TITLES[id];
    asset.position.fromArray(ATTRACTION_PLACEMENTS[id]);
    asset.traverse(node => {
      if (node.isMesh) node.receiveShadow = true;
    });
    root.add(asset);
    mixers.push(animatedWorkshop(THREE, asset, filter));
  }
  const wheelLights = ferrisLights(THREE, models.ferris, lightMounts);
  const coasterAmber = new Set();
  models.coaster.traverse(mesh => {
    if (!mesh.isMesh) return;
    for (const mat of [mesh.material].flat()) {
      if (mat.userData.night_emissive_strength > 0) coasterAmber.add(mat);
    }
  });
  for (const mat of coasterAmber) mat.emissiveIntensity = 0;
  const reserved = new THREE.Group();
  reserved.name = 'S13 reserved plots';
  for (const id of RESERVED_ATTRACTIONS) {
    const plot = new THREE.Object3D();
    plot.name = `attraction-${id}`;
    plot.position.fromArray(ATTRACTION_PLACEMENTS[id]);
    plot.userData = { attractionId: id, title: TITLES[id], reserved: true };
    reserved.add(plot);
  }
  const updateSky = skyScenery(THREE, models.sky);
  const updateFlight = flightRingLight(models.flight);
  models.flight.name = 'S07 Tripo flight ring';
  root.add(reserved, highlandQueueDecks(THREE), models.flight, models.sky);
  scene.add(root);

  updateSky(0);
  updateFlight(false);
  registerUpdate((elapsed, isNight, dt) => {
    for (const mixer of mixers) mixer.update(dt);
    wheelLights.update(isNight);
    for (const mat of coasterAmber) mat.emissiveIntensity = isNight ? mat.userData.night_emissive_strength : 0;
    updateSky(elapsed);
    updateFlight(isNight);
  });

  return { root, placements: ATTRACTION_PLACEMENTS, reserved: RESERVED_ATTRACTIONS, wheelLights: wheelLights.stats };
}
