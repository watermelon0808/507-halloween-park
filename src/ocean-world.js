import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { OCEAN, OCEAN_CITY as CITY, OCEAN_GATE as GATE, OCEAN_SITES as SITES, OCEAN_TRANSPORTS } from './ocean-rules.js';
import { PARK_BOUNDS } from './expansion-rules.js';

export function addOceanWorld({ root, materials, mat, box, cylinder, sphere, beam, ring, sign, collider, colliders, instances, cameraOccluders, V }) {
  const ocean = new THREE.Group(); ocean.name = 'lost-ocean-kingdom'; root.add(ocean);
  const TAU = Math.PI * 2;
  const masonryCanvas = document.createElement('canvas'); masonryCanvas.width = masonryCanvas.height = 256;
  const masonry = masonryCanvas.getContext('2d');
  masonry.fillStyle = '#405554'; masonry.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) for (let col = -1; col < 9; col++) {
    const shade = 131 + ((row * 13 + col * 7 + 70) % 7) * 6;
    masonry.fillStyle = `rgb(${shade - 8},${shade + 4},${shade})`;
    masonry.fillRect(col * 32 + row % 2 * 16 + 1, row * 32 + 1, 30, 30);
  }
  const masonryMap = new THREE.CanvasTexture(masonryCanvas);
  masonryMap.colorSpace = THREE.SRGBColorSpace; masonryMap.wrapS = masonryMap.wrapT = THREE.RepeatWrapping;
  const pavingMap = masonryMap.clone(); pavingMap.repeat.set(9, 9);
  const stone = mat('#476e6b', { map: masonryMap, emissive: '#163638', emissiveIntensity: 0.12 });
  const paleStone = mat('#6e9891', { map: masonryMap, emissive: '#234346', emissiveIntensity: 0.1 });
  const paving = mat('#607e78', { map: pavingMap, roughness: 0.98 });
  const darkStone = mat('#344e58', { roughness: 0.96 });
  const gold = mat('#b7a06a', { metalness: 0.36, roughness: 0.55 });
  const turquoise = new THREE.MeshBasicMaterial({ color: '#55cec9', toneMapped: false });
  const pearl = new THREE.MeshBasicMaterial({ color: '#a8ead8', toneMapped: false });
  const amethyst = new THREE.MeshBasicMaterial({ color: '#ad83d5', toneMapped: false });
  const floorY = CITY.floor;
  function named(mesh, name) { mesh.name = name; return mesh; }
  function batch(geometry, material, transforms, name) {
    const mesh = instances(geometry, material, transforms); mesh.name = name; ocean.add(mesh); return mesh;
  }
  function wall(name, width, height, depth, x, bottom, z, material = stone) {
    const mesh = named(box(width, height, depth, material, x, bottom + height / 2, z, ocean), name);
    collider(x, z, width, depth, bottom, bottom + height);
    cameraOccluders.push(mesh);
    return mesh;
  }
  function pathBetween(name, start, end, width, material = materials.path, y = 0.055) {
    const dx = end.x - start.x, dz = end.z - start.z;
    const mesh = box(width, 0.1, Math.hypot(dx, dz), material, (start.x + end.x) / 2, y, (start.z + end.z) / 2, ocean);
    mesh.rotation.y = Math.atan2(dx, dz); mesh.name = name;
    return mesh;
  }

  // Warm coastal stone replaces the grass beyond the park, with the same ocean opening.
  const coastShape = new THREE.Shape();
  coastShape.moveTo(180, -PARK_BOUNDS.maxZ - 14);
  coastShape.lineTo(PARK_BOUNDS.maxX + 14, -PARK_BOUNDS.maxZ - 14);
  coastShape.lineTo(PARK_BOUNDS.maxX + 14, -PARK_BOUNDS.minZ + 14);
  coastShape.lineTo(180, -PARK_BOUNDS.minZ + 14); coastShape.closePath();
  const coastHole = new THREE.Path();
  coastHole.absellipse(OCEAN.x, -OCEAN.z, OCEAN.radiusX, OCEAN.radiusZ, 0, TAU, true);
  coastShape.holes.push(coastHole);
  const coast = new THREE.Mesh(new THREE.ShapeGeometry(coastShape, 128), mat('#b1ad8a'));
  coast.name = 'ocean-coast-ground'; coast.position.y = -0.04; coast.rotation.x = -Math.PI / 2; coast.receiveShadow = true; ocean.add(coast);
  pathBetween('ocean-park-connector', { x: 108, z: 25 }, { x: 172, z: 25 }, 8);
  pathBetween('ocean-coastal-promenade', { x: 172, z: 25 }, SITES.harbor, 8, paleStone);
  const harbor = named(cylinder(11.5, 11.5, 0.18, paleStone, SITES.harbor.x, 0, SITES.harbor.z, ocean, 48), 'ocean-harbor-plaza');
  harbor.receiveShadow = true;
  named(box(32, 0.28, 6, materials.wood, 306, 0.15, 42, ocean), 'ocean-harbor-pier');
  named(box(6, 0.28, 10, materials.wood, 312, 0.15, 47, ocean), 'ocean-diving-pier');
  for (const z of [39.15, 44.85]) {
    if (z < 42) box(29, 0.09, 0.09, gold, 305.5, 1.08, z, ocean);
    else {
      box(18, 0.09, 0.09, gold, 300, 1.08, z, ocean);
      box(5, 0.09, 0.09, gold, 317.5, 1.08, z, ocean);
    }
    for (const x of [293, 301, 309, 317]) box(0.1, 1.02, 0.1, materials.iron, x, 0.65, z, ocean);
  }
  // The south side is open at the branch so swimmers can reach the diving ladder.
  box(7, 0.12, 0.3, materials.wood, 312, 0.35, 52, ocean);
  for (const z of [49.5, 50.5]) beam(V(315.2, -3.1, z), V(315.2, 0.85, z), 0.055, gold, ocean);
  for (let y = -2.9; y <= 0.6; y += 0.42) beam(V(315.2, y, 49.5), V(315.2, y, 50.5), 0.045, materials.iron, ocean);
  sign('失落海底王国 · 观光潜艇 / 自由潜水', 11, 290, 4.3, 49, ocean);
  sign('自由潜水入口', 4, 312, 2.6, 51.8, ocean);

  const coastRocks = [], coastPosts = [], coastLanterns = [];
  for (let i = 0; i < 26; i++) {
    const t = i / 25, x = 170 + t * 115, z = 25 + t * 17;
    const side = i % 2 ? -1 : 1;
    coastRocks.push({ x, y: 0.65 + i % 3 * 0.3, z: z + side * (11 + i % 4), sx: 1.4 + i % 3, sy: 1.4 + i % 4 * 0.4, sz: 1.2 + i % 2, rotation: i * 1.7 });
    if (i % 3 === 0) {
      coastPosts.push({ x, y: 1.7, z: z + 5.5 });
      coastLanterns.push({ x, y: 3.35, z: z + 5.5 });
    }
  }
  batch(new THREE.IcosahedronGeometry(1, 0), stone, coastRocks, 'ocean-coastal-rocks');
  batch(new THREE.CylinderGeometry(0.09, 0.12, 3.4, 7), materials.iron, coastPosts, 'ocean-coastal-lamp-posts');
  batch(new THREE.SphereGeometry(0.22, 10, 6), pearl, coastLanterns, 'ocean-coastal-lanterns');
  const harborLegacy = [...ocean.children].filter(node => node !== coast && node.name !== 'ocean-park-connector' && !(node.material?.isMeshBasicMaterial && node.material.map?.isCanvasTexture));

  const unitCircle = new THREE.CircleGeometry(1, 128);
  const bed = new THREE.Mesh(unitCircle, mat('#466c70', { roughness: 0.98 }));
  bed.name = 'ocean-seabed'; bed.rotation.x = -Math.PI / 2; bed.scale.set(OCEAN.radiusX, OCEAN.radiusZ, 1);
  bed.position.set(OCEAN.x, OCEAN.bottom, OCEAN.z); bed.receiveShadow = true; ocean.add(bed);
  const shore = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 57.96, 128, 8, true), mat('#6d8179', { side: THREE.DoubleSide }));
  shore.name = 'ocean-shore-slope'; shore.scale.set(OCEAN.radiusX, 1, OCEAN.radiusZ); shore.position.set(OCEAN.x, -29.02, OCEAN.z); ocean.add(shore);
  const waterMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uNight: { value: 0 } },
    vertexShader: `varying vec2 vUv;varying vec3 vWorld;uniform float uTime;
      void main(){vUv=uv;vec4 p=modelMatrix*vec4(position,1.0);float edge=1.0-smoothstep(.88,1.0,length((uv-.5)*2.0));
      p.y+=(sin(p.x*.12+uTime*.6)+cos(p.z*.14-uTime*.8))*.075*edge;vWorld=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader: `varying vec2 vUv;varying vec3 vWorld;uniform float uTime;uniform float uNight;
      void main(){float wave=sin(vWorld.x*.19+uTime*.6)*cos(vWorld.z*.17-uTime*.8);
      vec3 n=normalize(vec3(-cos(vWorld.x*.12+uTime*.6)*.11,1.0,sin(vWorld.z*.14-uTime*.8)*.09));
      float f=pow(1.0-abs(dot(normalize(cameraPosition-vWorld),n)),3.0);
      vec3 deep=mix(vec3(.018,.22,.27),vec3(.012,.075,.14),uNight);vec3 sky=mix(vec3(.40,.66,.70),vec3(.06,.18,.29),uNight);
      float foam=smoothstep(.975,1.0,length((vUv-.5)*2.0));vec3 color=mix(deep,sky,f*.85)+foam*vec3(.21,.27,.19)+pow(max(wave,0.0),15.0)*.08;
      gl_FragColor=vec4(color,.59+f*.25+foam*.1);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  });
  const water = new THREE.Mesh(unitCircle, waterMaterial);
  water.name = 'ocean-water-surface'; water.rotation.x = -Math.PI / 2; water.scale.set(OCEAN.radiusX, OCEAN.radiusZ, 1);
  water.position.set(OCEAN.x, OCEAN.surface, OCEAN.z); water.renderOrder = 2; ocean.add(water);

  // The kingdom sits on an ancient stone drum rising out of the seabed.
  cylinder(70, 83, 14.8, darkStone, CITY.x, -50.6, CITY.z, ocean, 96);
  const cityFloor = named(cylinder(CITY.radius, CITY.radius, 1.2, paving, CITY.x, floorY - 0.6, CITY.z, ocean, 96), 'ocean-city-floor');
  cityFloor.receiveShadow = true;
  const plaza = named(cylinder(23, 23, 0.04, paving, CITY.x, floorY + 0.04, CITY.z, ocean, 64), 'ocean-city-plaza');
  plaza.receiveShadow = true;
  const avenue = mat('#557f7c', { map: pavingMap, roughness: 0.94 });
  box(137, 0.04, 9, avenue, CITY.x, floorY + 0.015, CITY.z, ocean);
  box(8, 0.04, 121, avenue, CITY.x, floorY + 0.015, CITY.z, ocean);
  const ringStreet = new THREE.Mesh(new THREE.RingGeometry(47, 53, 96), avenue);
  ringStreet.name = 'ocean-city-ring-street'; ringStreet.position.set(CITY.x, floorY + 0.055, CITY.z); ringStreet.rotation.x = -Math.PI / 2; ocean.add(ringStreet);
  const inlayPoints = [];
  for (const radius of [5, 10, 15, 21]) for (let i = 0; i < 96; i++) {
    for (const a of [i / 96 * TAU, (i + 1) / 96 * TAU]) inlayPoints.push(CITY.x + Math.cos(a) * radius, floorY + 0.075, CITY.z + Math.sin(a) * radius);
  }
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU;
    inlayPoints.push(CITY.x + Math.cos(a) * 5, floorY + 0.075, CITY.z + Math.sin(a) * 5,
      CITY.x + Math.cos(a) * 21, floorY + 0.075, CITY.z + Math.sin(a) * 21);
  }
  const inlay = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(inlayPoints, 3)), new THREE.LineBasicMaterial({ color: '#244f50', transparent: true, opacity: 0.65, depthWrite: false }));
  inlay.name = 'ocean-plaza-stone-inlay'; ocean.add(inlay);
  const outline = ring(69.7, 0.11, turquoise, CITY.x, floorY + 0.12, CITY.z, ocean, true);
  outline.name = 'ocean-city-rim-light';
  const columns = [], lanterns = [];
  for (let i = 0; i < 28; i++) {
    const a = i / 28 * TAU;
    if (Math.cos(a) < -0.95) continue;
    const x = CITY.x + Math.cos(a) * 67.5, z = CITY.z + Math.sin(a) * 67.5;
    columns.push({ x, y: floorY + 1.9, z }); lanterns.push({ x, y: floorY + 4, z });
  }
  batch(new THREE.CylinderGeometry(0.38, 0.6, 3.8, 8), paleStone, columns, 'ocean-city-rim-columns');
  batch(new THREE.OctahedronGeometry(0.32), pearl, lanterns, 'ocean-city-rim-beacons');

  // Glass triangles are cut away at the west airlock, leaving a real doorway.
  const domeGeometry = new THREE.SphereGeometry(1, 128, 32, 0, TAU, 0, Math.PI / 2);
  const domeVertices = domeGeometry.attributes.position, indices = domeGeometry.index.array, openIndices = [];
  for (let i = 0; i < indices.length; i += 3) {
    let x = 0, y = 0, z = 0;
    for (let j = 0; j < 3; j++) { const index = indices[i + j]; x += domeVertices.getX(index); y += domeVertices.getY(index); z += domeVertices.getZ(index); }
    x = CITY.x + x / 3 * CITY.radius; y = floorY + y / 3 * CITY.height; z = CITY.z + z / 3 * CITY.radius;
    if (x < GATE.x + 8 && Math.abs(z - GATE.z) < GATE.halfWidth + 1 && y < GATE.maxY + 0.2) continue;
    openIndices.push(indices[i], indices[i + 1], indices[i + 2]);
  }
  domeGeometry.setIndex(openIndices);
  const domeMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uNight: { value: 0 } },
    vertexShader: 'varying vec3 vNormal;varying vec3 vView;varying vec2 vUv;void main(){vUv=uv;vec4 p=modelViewMatrix*vec4(position,1.0);vNormal=normalMatrix*normal;vView=-p.xyz;gl_Position=projectionMatrix*p;}',
    fragmentShader: `varying vec3 vNormal;varying vec3 vView;varying vec2 vUv;uniform float uNight;
      void main(){float f=pow(1.0-abs(dot(normalize(vNormal),normalize(vView))),2.4);
      float seam=pow(abs(sin(vUv.x*3.14159265*24.0)),48.0)*.022;
      gl_FragColor=vec4(mix(vec3(.22,.62,.66),vec3(.13,.48,.65),uNight),.035+f*.17+seam);
      #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(domeGeometry, domeMaterial);
  dome.name = 'ocean-city-glass-dome'; dome.position.set(CITY.x, floorY, CITY.z); dome.scale.set(CITY.radius, CITY.height, CITY.radius);
  ocean.add(dome); cameraOccluders.push(dome);
  const ribPositions = [];
  function domePoint(a, theta) { return V(CITY.x + Math.cos(a) * Math.sin(theta) * CITY.radius, floorY + Math.cos(theta) * CITY.height, CITY.z + Math.sin(a) * Math.sin(theta) * CITY.radius); }
  function ribSegment(a, b) {
    if ((a.x < GATE.x + 8 || b.x < GATE.x + 8) && Math.abs((a.z + b.z) / 2 - GATE.z) < 6 && (a.y + b.y) / 2 < GATE.maxY) return;
    ribPositions.push(...a.toArray(), ...b.toArray());
  }
  for (let meridian = 0; meridian < 16; meridian++) for (let i = 0; i < 24; i++) {
    const a = meridian / 16 * TAU; ribSegment(domePoint(a, i / 24 * Math.PI / 2), domePoint(a, (i + 1) / 24 * Math.PI / 2));
  }
  for (const theta of [Math.PI / 6, Math.PI / 3, Math.PI / 2]) for (let i = 0; i < 96; i++) ribSegment(domePoint(i / 96 * TAU, theta), domePoint((i + 1) / 96 * TAU, theta));
  const ribs = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(ribPositions, 3)), new THREE.LineBasicMaterial({ color: '#70b7ba', transparent: true, opacity: 0.5 }));
  ribs.name = 'ocean-dome-ribs'; ocean.add(ribs);
  const beforeAirlock = new Set(ocean.children);

  const airlockGlass = new THREE.MeshBasicMaterial({ color: '#7cbec1', transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide });
  named(box(21, 0.2, 10, paleStone, 458.5, floorY - 0.07, GATE.z, ocean), 'ocean-west-gate-floor');
  for (const z of [GATE.z - 5.25, GATE.z + 5.25]) {
    const pane = box(21, 9, 0.16, airlockGlass, 458.5, -37.5, z, ocean); cameraOccluders.push(pane);
    beam(V(448, -33, z), V(469, -33, z), 0.12, gold, ocean);
  }
  const gateCeiling = box(21, 0.13, 10.6, airlockGlass, 458.5, -32.95, GATE.z, ocean); cameraOccluders.push(gateCeiling);
  for (const x of [449, GATE.x, 468]) {
    for (const z of [GATE.z - 5.25, GATE.z + 5.25]) cylinder(0.22, 0.28, 9, gold, x, -37.5, z, ocean, 8);
    beam(V(x, -33, GATE.z - 5.25), V(x, -33, GATE.z + 5.25), 0.15, gold, ocean);
  }
  sign('西气闸 · 穹顶内步行 / 门外自由游泳', 8.5, 459, -33.5, GATE.z + 5.4, ocean);
  named(box(10, 0.08, 8, paleStone, SITES.returnDock.x, floorY + 0.01, SITES.returnDock.z, ocean), 'ocean-return-dock');
  const arrival = OCEAN_TRANSPORTS.oceanOut.destination;
  named(box(8, 0.06, 8, paleStone, arrival.x, floorY + 0.02, arrival.z, ocean), 'ocean-arrival-square');

  // The temple has segmented front walls and a broad entrance into a real hall.
  const airlockLegacy = [...ocean.children].filter(node => !beforeAirlock.has(node) && !(node.material?.isMeshBasicMaterial && node.material.map?.isCanvasTexture));
  const legacyCityStart=new Set(ocean.children),legacyColliderStart=colliders?.length??0,legacyCameraStart=cameraOccluders.length;
  const templeZ = CITY.z - 21, templeHeight = 11.5;
  wall('ocean-temple-back-wall', 26, templeHeight, 0.8, CITY.x, floorY, templeZ - 10.6);
  for (const side of [-1, 1]) {
    wall(`ocean-temple-side-${side}`, 0.8, templeHeight, 21.2, CITY.x + side * 12.6, floorY, templeZ);
    wall(`ocean-temple-front-${side}`, 9, templeHeight, 0.8, CITY.x + side * 8.5, floorY, templeZ + 10.6);
  }
  const templeRoof = named(box(29, 0.9, 25, paleStone, CITY.x, floorY + templeHeight + 0.45, templeZ, ocean), 'ocean-temple-roof');
  templeRoof.castShadow = true; cameraOccluders.push(templeRoof);
  const pediment = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 4), stone);
  pediment.position.set(CITY.x, floorY + 13.8, templeZ); pediment.rotation.y = Math.PI / 4; pediment.scale.set(20, 4, 16); ocean.add(pediment);
  for (const x of [-10.5, -6.5, 6.5, 10.5]) {
    cylinder(0.43, 0.61, 9.8, paleStone, CITY.x + x, floorY + 4.9, templeZ + 12.2, ocean, 10);
    cylinder(0.72, 0.72, 0.3, gold, CITY.x + x, floorY + 9.8, templeZ + 12.2, ocean, 10);
    collider(CITY.x + x, templeZ + 12.2, 1.1, 1.1, floorY, floorY + 10);
  }
  box(27, 0.3, 2.8, gold, CITY.x, floorY + 10.1, templeZ + 12.2, ocean);
  sign('潮汐古石殿', 8, CITY.x, floorY + 8.5, templeZ + 12.4, ocean);
  const altarZ = templeZ - 5.8;
  wall('ocean-temple-altar', 3.8, 1.7, 2.4, CITY.x, floorY, altarZ, gold);
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(1.3), turquoise);
  crystal.position.set(CITY.x, floorY + 3.4, altarZ); crystal.scale.y = 1.5; ocean.add(crystal);
  for (const side of [-1, 1]) {
    cylinder(0.65, 0.95, 3.7, stone, CITY.x + side * 8, floorY + 1.85, templeZ - 4, ocean, 8);
    sphere(0.65, pearl, CITY.x + side * 8, floorY + 4.1, templeZ - 4, ocean);
  }
  const marketSites = [];
  for (const [index, [offsetX, offsetZ]] of [[-36, 15], [36, 15], [-22, 34], [22, 34]].entries()) {
    const x = CITY.x + offsetX, z = CITY.z + offsetZ;
    wall(`ocean-market-counter-${index}`, 6.6, 1.05, 2.2, x, floorY, z, paleStone);
    for (const dx of [-3.1, 3.1]) for (const dz of [-2, 2]) cylinder(0.12, 0.16, 4.8, gold, x + dx, floorY + 2.4, z + dz, ocean, 7);
    const canopy = named(box(7.6, 0.2, 5.2, index % 2 ? stone : materials.teal, x, floorY + 4.8, z, ocean), `ocean-market-canopy-${index}`);
    cameraOccluders.push(canopy);
    for (let i = -2; i <= 2; i++) sphere(0.17, i % 2 ? amethyst : pearl, x + i * 1.1, floorY + 1.25, z, ocean);
    marketSites.push(V(x, floorY, z + 4));
  }

  const legacyCity=new THREE.Group();legacyCity.name='legacy-ocean-city-buildings';
  for(const object of [...ocean.children])if(!legacyCityStart.has(object))legacyCity.add(object);
  ocean.add(legacyCity);
  const legacyCityColliders=new Set(colliders?.slice(legacyColliderStart)||[]),legacyCityOccluders=new Set(cameraOccluders.slice(legacyCameraStart));
  const beforeReefs = new Set(ocean.children);
  // Reefs and ruins remain outside the dry city and its west approach.
  const boulders = [], corals = [[], [], []], reefBases = [];
  for (let i = 0; i < 180; i++) {
    const a = i * 2.399963, r = 0.46 + i % 31 / 31 * 0.44;
    const x = OCEAN.x + Math.cos(a) * OCEAN.radiusX * r, z = OCEAN.z + Math.sin(a) * OCEAN.radiusZ * r;
    const height = 1.2 + i % 7 * 0.7;
    boulders.push({ x, y: OCEAN.bottom + height * 0.35, z, sx: 2.1 + i % 4, sy: height, sz: 2.5 + i % 3, rotation: a });
    reefBases.push({ x: x + 2, y: OCEAN.bottom + 0.25, z: z + 1, sx: 1.6, sy: 0.4, sz: 1.2 });
    for (let branch = 0; branch < 3; branch++) corals[i % 3].push({ x: x + 1.6 + branch * 0.35, y: OCEAN.bottom + 1 + branch * 0.3, z: z + 1 + Math.sin(branch) * 0.7, sx: 0.16, sy: 1.4 + branch * 0.6, sz: 0.2, rotation: a + branch });
  }
  const routeReefs = [];
  for (const [index, [x, z, height]] of [[372, 38, 36], [396, 29, 30], [422, 15, 21]].entries()) {
    routeReefs.push({ x, y: OCEAN.bottom + height / 2, z, sx: 5, sy: height, sz: 4, rotation: index * 1.7 });
    for (let branch = 0; branch < 9; branch++) corals[index].push({ x: x + Math.cos(branch * 2.4) * 2, y: OCEAN.bottom + height + 1.2, z: z + Math.sin(branch * 2.4) * 1.7, sx: 0.45, sy: 2.4 + branch % 3 * 0.7, sz: 0.45, rotation: branch });
  }
  batch(new THREE.CylinderGeometry(0.55, 1, 1, 7), darkStone, routeReefs, 'ocean-route-reef-spires');
  batch(new THREE.IcosahedronGeometry(1, 0), darkStone, boulders, 'ocean-reef-rocks');
  batch(new THREE.SphereGeometry(1, 9, 6), stone, reefBases, 'ocean-reef-bases');
  for (let i = 0; i < 3; i++) batch(new THREE.ConeGeometry(0.65, 1.5, 6), [turquoise, amethyst, pearl][i], corals[i], `ocean-coral-${i}`);
  for (const [x, z] of [[405, 54], [650, -60], [562, 142]]) {
    for (const side of [-1, 1]) cylinder(0.8, 1, 8, paleStone, x + side * 4.5, OCEAN.bottom + 4, z, ocean, 9);
    box(11, 0.85, 1.6, stone, x, OCEAN.bottom + 8, z, ocean);
    ring(2.1, 0.12, turquoise, x, OCEAN.bottom + 3.7, z, ocean);
  }
  const fishParts = [new THREE.SphereGeometry(0.22, 9, 6).scale(0.75, 0.7, 2.3), new THREE.ConeGeometry(0.25, 0.3, 3).rotateX(Math.PI / 2).translate(0, 0, 0.56)];
  const fishGeometry = mergeGeometries(fishParts); fishParts.forEach(g => g.dispose());
  const fish = new THREE.InstancedMesh(fishGeometry, new THREE.MeshBasicMaterial({ color: '#ffffff' }), 128);
  fish.name = 'ocean-fish-schools'; fish.frustumCulled = false; fish.instanceMatrix.setUsage(THREE.DynamicDrawUsage); ocean.add(fish);
  const color = new THREE.Color(), fishColors = [0x5fbdc8, 0xbcaf80, 0xb69bcf, 0x87c6ad];
  for (let i = 0; i < fish.count; i++) fish.setColorAt(i, color.setHex(fishColors[i % 4]));
  fish.instanceColor.needsUpdate = true;
  const jellyMaterial = new THREE.MeshBasicMaterial({ color: '#9bcee1', transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide });
  const jellyGeometry = new THREE.SphereGeometry(1, 12, 8, 0, TAU, 0, Math.PI / 2);
  const jellies = Array.from({ length: 5 }, (_, index) => {
    const group = new THREE.Group(); group.name = `ocean-ghost-jelly-${index}`; ocean.add(group);
    const bell = new THREE.Mesh(jellyGeometry, jellyMaterial); bell.scale.set(1.6, 1.1, 1.6); group.add(bell);
    for (let i = 0; i < 6; i++) cylinder(0.06, 0.03, 2, index % 2 ? amethyst : turquoise, Math.cos(i / 6 * TAU) * 0.85, -0.85, Math.sin(i / 6 * TAU) * 0.85, group, 5);
    return group;
  });
  const dummy = new THREE.Object3D();
  return {
    root: ocean, dome, water, cityFloor,
    artHooks: { root: ocean, dome, water, fish, jellies, cameraOccluders, staticLegacy: [...harborLegacy, bed, shore, ribs, ...airlockLegacy, ...[...ocean.children].filter(node => !beforeReefs.has(node) && node !== fish && !jellies.includes(node))] },
    replaceCity(){
      legacyCity.visible=false;
      if(colliders)for(let i=colliders.length-1;i>=0;i--)if(legacyCityColliders.has(colliders[i]))colliders.splice(i,1);
      for(let i=cameraOccluders.length-1;i>=0;i--)if(legacyCityOccluders.has(cameraOccluders[i]))cameraOccluders.splice(i,1);
    },
    templeEntrance: V(CITY.x, floorY, templeZ + 13),
    templeInterior: V(CITY.x, floorY, templeZ),
    npcSites: marketSites,
    update(time, night = 0) {
      const t = Number.isFinite(time) ? time : 0;
      waterMaterial.uniforms.uTime.value = ((t % (20 * Math.PI)) + 20 * Math.PI) % (20 * Math.PI);
      waterMaterial.uniforms.uNight.value = night; domeMaterial.uniforms.uNight.value = night;
      crystal.rotation.y = t * 0.18;
      for (let i = 0; i < fish.count; i++) {
        const a = i * 2.399963 + t * (0.025 + i % 4 * 0.004), r = 0.48 + i % 17 / 17 * 0.34;
        dummy.position.set(OCEAN.x + Math.cos(a) * OCEAN.radiusX * r, -17 - i % 9 * 3.8 + Math.sin(t * 0.7 + i) * 0.4, OCEAN.z + Math.sin(a) * OCEAN.radiusZ * r);
        dummy.rotation.set(0, Math.atan2(OCEAN.radiusX * Math.sin(a), -OCEAN.radiusZ * Math.cos(a)), 0);
        if (i >= 96) {
          const school = i < 112 ? 0 : 1, angle = t * 0.3 + i * 0.7;
          dummy.position.set(354 + school * 41 + Math.cos(angle) * 6, -10 - school * 15 + Math.sin(t * 0.7 + i) * 1.2, 28 - school * 5 + Math.sin(angle) * 3);
          dummy.rotation.y = Math.atan2(6 * Math.sin(angle), -3 * Math.cos(angle));
        }
        dummy.scale.setScalar(0.9 + i % 4 * 0.25); dummy.updateMatrix(); fish.setMatrixAt(i, dummy.matrix);
      }
      fish.instanceMatrix.needsUpdate = true;
      jellies.forEach((group, index) => {
        const a = t * 0.022 + index / 5 * TAU;
        group.position.set(OCEAN.x + Math.cos(a) * 141, -23 - index * 4 + Math.sin(t * 0.6 + index) * 1.1, OCEAN.z + Math.sin(a) * 112);
        group.rotation.y = a;
      });
    },
  };
}
