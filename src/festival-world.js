import * as THREE from 'three';
import { FESTIVAL_RIDES } from './festival-rules.js';

// Static scenery is batched by material. The only animated scenery is six mist panels.
export function addFestivalWorld({ root, materials, mat, box, instances, glow, sign, V }) {
  const landscape = new THREE.Group();
  landscape.name = 'festival-landscape';
  root.add(landscape);
  const paving = mat('#9fa5aa');
  const border = mat('#6a7182');
  const roads = [];
  function road(name, x, z, width, depth) {
    const mesh = box(width, 0.1, depth, paving, x, 0.041, z, landscape);
    mesh.name = `festival-road-${name}`;
    roads.push(mesh);
    return mesh;
  }
  road('central', 0, -156.5, 10, 98);
  for (const side of [-1, 1]) {
    road(`inner-${side}`, side * 56, -147, 8, 146);
    road(`outer-${side}`, side * 112, -157, 7, 94);
  }
  for (const z of [-124, -174]) road(`cross-${z}`, 0, z, 224, 8);
  for (const [id, def] of Object.entries(FESTIVAL_RIDES)) {
    const crossZ = def.position.z > -170 ? -124 : -174;
    road(`boarding-${id}`, def.boarding.x, (crossZ + def.boarding.z) / 2, 6.8, Math.abs(crossZ - def.boarding.z) + 3);
  }
  const challengeSites = [-125, -153, -183];
  for (const side of [-1, 1]) for (const z of challengeSites) {
    road(`challenge-${side}-${z}`, side * 122.5, z + 11.5, 21, 5.5);
  }

  const poleTransforms = [], capTransforms = [];
  const lanternTransforms = [[], []];
  const bulbs = [[], [], [], []];
  const wires = [];
  const palette = [glow('#ff9b38'), glow('#62d5c5'), glow('#9764ff'), glow('#e577ba')];
  function lantern(x, z, index, height = 3.5) {
    poleTransforms.push({ x, y: height / 2, z, sy: height });
    lanternTransforms[Math.abs(index) % 2].push({ x, y: height - 0.16, z, sx: 0.8, sy: 1.18, sz: 0.8 });
    capTransforms.push({ x, y: height + 0.22, z });
  }
  for (const x of [-62, -6.8, 6.8, 62]) {
    for (const z of [-132, -160, -184, -207]) lantern(x, z, z % 2);
  }
  for (const side of [-1, 1]) for (const z of challengeSites) lantern(side * 122, z + 15.2, side > 0 ? 1 : 0);
  for (const x of [-116.5, 116.5]) for (const z of [-127, -161, -194]) lantern(x, z, x > 0 ? 1 : 0);
  for (const roadX of [-56, 0, 56]) for (const z of [-124, -174, -201]) {
    if (roadX === 0 && z === -201) continue;
    for (const dx of [-6.2, 6.2]) poleTransforms.push({ x: roadX + dx, y: 3.1, z, sy: 6.2 });
    let previous = null;
    for (let i = 0; i <= 18; i++) {
      const fraction = i / 18;
      const x = roadX - 6.2 + fraction * 12.4;
      const y = 6.15 - Math.sin(fraction * Math.PI) * 1.1;
      bulbs[i % 4].push({ x, y: y - 0.11, z });
      if (previous) wires.push(...previous, x, y, z);
      previous = [x, y, z];
    }
  }
  const addInstances = (geometry, material, transforms, name) => {
    const mesh = instances(geometry, material, transforms);
    mesh.name = name;
    landscape.add(mesh);
    return mesh;
  };
  addInstances(new THREE.CylinderGeometry(0.065, 0.085, 1, 6), materials.iron, poleTransforms, 'festival-lantern-poles');
  addInstances(new THREE.ConeGeometry(0.37, 0.3, 6), border, capTransforms, 'festival-lantern-caps');
  for (let i = 0; i < 2; i++) addInstances(new THREE.SphereGeometry(0.28, 10, 7), palette[i], lanternTransforms[i], `festival-paper-lanterns-${i}`);
  for (let i = 0; i < 4; i++) addInstances(new THREE.SphereGeometry(0.13, 8, 5), palette[i], bulbs[i], `festival-string-bulbs-${i}`);
  const wireGeometry = new THREE.BufferGeometry();
  wireGeometry.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  landscape.add(new THREE.LineSegments(wireGeometry, new THREE.LineBasicMaterial({ color: '#484b5d' })));

  const rocks = [], crystalTransforms = [], pennants = [];
  for (const side of [-1, 1]) for (let i = 0; i < 18; i++) {
    const z = -138 - i * 4;
    if (Math.abs(z + 174) < 8 || z < -207) continue;
    const height = 2.3 + (i * 7 % 9) * 0.44;
    rocks.push({ x: side * (102 + i % 3), y: height * 0.38, z, sx: 2.1 + i % 2, sy: height, sz: 2.4, rotation: i * 1.7 });
    crystalTransforms.push({ x: side * (100.5 + i % 2), y: height * 0.8, z: z + 0.7, sx: 0.33, sy: 1.3, sz: 0.33, rotation: i });
  }
  for (const side of [-1, 1]) for (const z of [-136, -161, -188, -208]) {
    pennants.push({ x: side * 49.5, y: 3.1, z, sx: 0.95, sy: 1.5, sz: 0.12, rotation: Math.PI / 2 });
  }
  addInstances(new THREE.IcosahedronGeometry(1, 0), border, rocks, 'festival-rock-ridges');
  addInstances(new THREE.OctahedronGeometry(0.8), palette[2], crystalTransforms, 'festival-ridge-crystals');
  addInstances(new THREE.ConeGeometry(0.68, 1, 3), materials.teal, pennants, 'festival-parade-pennants');
  // The pennant poles share the same instanced stem geometry as the lamps.
  const flagPoles = pennants.map(p => ({ x: p.x, y: 2, z: p.z, sy: 4 }));
  addInstances(new THREE.CylinderGeometry(0.06, 0.08, 1, 6), materials.gold, flagPoles, 'festival-parade-flagpoles');

  const beds = [], soil = [], stems = [], blossoms = [[], [], []];
  const bedSites = [];
  for (const side of [-1, 1]) {
    for (const z of [-138, -159, -188, -205]) bedSites.push({ x: side * 12, z, rx: 1.8, rz: 3.5 });
    for (const z of [-144, -196]) bedSites.push({ x: side * 47, z, rx: 2.4, rz: 5 });
    for (const z of [-146, -171, -198]) bedSites.push({ x: side * 149, z, rx: 2.2, rz: 5.2 });
  }
  for (const x of [-81, -28, 28, 81]) bedSites.push({ x, z: -164, rx: 7.5, rz: 2.4 });
  for (const x of [-30, 30]) bedSites.push({ x, z: 42, rx: 5.3, rz: 2.6 });
  for (const x of [-9, 9]) bedSites.push({ x, z: -25, rx: 1.5, rz: 2.1 });
  for (const x of [-36, 36]) bedSites.push({ x, z: -36, rx: 2.6, rz: 4.3 });
  bedSites.forEach(({ x, z, rx, rz }, bedIndex) => {
    beds.push({ x, y: 0.08, z, sx: rx, sz: rz });
    soil.push({ x, y: 0.17, z, sx: rx - 0.22, sz: rz - 0.22 });
    for (let i = 0; i < 38; i++) {
      const angle = i * 2.399963, r = Math.sqrt((i + 0.5) / 38) * 0.88;
      const px = x + Math.cos(angle) * rx * r, pz = z + Math.sin(angle) * rz * r;
      const height = 0.3 + i % 4 * 0.09;
      stems.push({ x: px, y: 0.19 + height / 2, z: pz, sy: height });
      blossoms[(i + bedIndex) % 3].push({ x: px, y: 0.19 + height, z: pz, sx: 1 + i % 3 * 0.16, sy: 0.55, sz: 1 + i % 3 * 0.16 });
    }
  });
  const flowerBase = new THREE.CylinderGeometry(1, 1, 0.13, 20);
  addInstances(flowerBase, materials.stone, beds, 'festival-flowerbed-stone');
  addInstances(flowerBase, mat('#414d43'), soil, 'festival-flowerbed-soil');
  addInstances(new THREE.CylinderGeometry(0.026, 0.035, 1, 5), materials.leaf, stems, 'festival-flower-stems');
  const petalColors = [mat('#eda24f', { emissive: '#593017', emissiveIntensity: 0.2 }), mat('#a789d0', { emissive: '#3b284f', emissiveIntensity: 0.22 }), mat('#efe2ae')];
  const petal = new THREE.SphereGeometry(0.19, 7, 5);
  for (let i = 0; i < 3; i++) addInstances(petal, petalColors[i], blossoms[i], `festival-flower-petals-${i}`);

  const mistMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uNight: { value: 0 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `varying vec2 vUv;uniform float uTime;uniform float uNight;
      void main(){float wave=.5+.5*sin(vUv.x*16.0+sin(vUv.y*9.0+uTime*.12)*2.0+uTime*.08);
        float edge=sin(vUv.x*3.14159265)*sin(vUv.y*3.14159265);
        gl_FragColor=vec4(.46,.53,.65,edge*edge*(.025+uNight*.065)*wave);}`,
  });
  const mistGeometry = new THREE.PlaneGeometry(16, 4.5);
  for (const side of [-1, 1]) for (const z of [-145, -191, -209]) {
    const panel = new THREE.Mesh(mistGeometry, mistMaterial);
    panel.name = 'festival-mist-bank';
    panel.position.set(side * 103, 4, z);
    panel.rotation.y = side * 0.55;
    landscape.add(panel);
  }
  sign('星雾高地 · 八项新旅程', 7, 14, 3.2, -118.8);
  for (const side of [-1, 1]) sign('世界挑战 · 沿外侧灯笼前行', 5.5, side * 112, 2.8, -118);
  return {
    roads,
    update(time, nightBlend) {
      mistMaterial.uniforms.uTime.value = ((time % (Math.PI * 50)) + Math.PI * 50) % (Math.PI * 50);
      mistMaterial.uniforms.uNight.value = nightBlend;
    },
  };
}
