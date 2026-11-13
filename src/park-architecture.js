import * as THREE from 'three';

const TAU = Math.PI * 2;

export function createParkArchitecture({ root, surfaces, collider, cameraOccluders = [], sign = () => null }) {
  const ownedGeometry = new Set(), ownedMaterial = new Set(), cache = new Map(), groups = new Set(), occluders = new Set();
  const clocks = [], lamps = [], singleton = new Map(), accentMaterials = new Map();
  let disposed = false;
  const geometry = (key, build) => {
    if (!cache.has(key)) { const value = build(); value.name = key; cache.set(key, value); ownedGeometry.add(value); }
    return cache.get(key);
  };
  const ownMaterial = material => (ownedMaterial.add(material), material);
  const warmWindow = ownMaterial(new THREE.MeshStandardMaterial({ color: 0x7a4b2b, emissive: 0xffbb65, emissiveIntensity: 0.15, roughness: 0.24, metalness: 0.15, side: THREE.DoubleSide }));
  const ghostWindow = ownMaterial(new THREE.MeshStandardMaterial({ color: 0x1d5e69, emissive: 0x77efd1, emissiveIntensity: 0.15, roughness: 0.26, side: THREE.DoubleSide }));
  const clockFace = ownMaterial(new THREE.MeshStandardMaterial({ color: 0xe3cfaa, emissive: 0xffc776, emissiveIntensity: 0.04, roughness: 0.65 }));
  const recess = ownMaterial(new THREE.MeshStandardMaterial({ color: 0x081422, roughness: 0.96 }));
  const bottleViolet = ownMaterial(new THREE.MeshStandardMaterial({ color: 0x815cbb, roughness: 0.35, metalness: 0.08 }));
  const bottleAmber = ownMaterial(new THREE.MeshStandardMaterial({ color: 0xcb7138, roughness: 0.38 }));
  const unitBox = geometry('architecture-unit-box', () => new THREE.BoxGeometry(1, 1, 1));
  const unitCylinder = geometry('architecture-unit-column', () => new THREE.CylinderGeometry(1, 1, 1, 8));
  const unitSphere = geometry('architecture-unit-orb', () => new THREE.SphereGeometry(1, 12, 8));
  const unitCrystal = geometry('architecture-unit-finial', () => new THREE.OctahedronGeometry(1));
  const unitCircle = geometry('architecture-unit-dial', () => new THREE.CircleGeometry(1, 48));
  const unitRing = geometry('architecture-unit-ring', () => new THREE.TorusGeometry(1, 0.035, 6, 48));
  const cone = sides => geometry(`architecture-cone-${sides}`, () => new THREE.ConeGeometry(1, 1, sides));
  const unitGable = geometry('architecture-gable-roof', () => {
    const shape = new THREE.Shape(); shape.moveTo(-0.5, 0); shape.lineTo(0.5, 0); shape.lineTo(0, 1); shape.closePath();
    const value = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }); value.translate(0, 0, -0.5); return value;
  });
  const manorRoof=geometry('architecture-curved-mansard',()=>{
    const layers=[[8.25,8.35,7.65],[8.48,8.45,7.75],[9.15,7.95,7.45],[10.5,6.6,6.85],[11.8,4.8,6.15],[12.35,.12,5.5]];
    const positions=[],uvs=[],indices=[];
    for(const [y,x,z] of layers){
      const bevel=Math.min(.65,x*.25);
      for(const [px,pz] of [[-x+bevel,-z],[x-bevel,-z],[x,-z+bevel],[x,z-bevel],[x-bevel,z],[-x+bevel,z],[-x,z-bevel],[-x,-z+bevel]]){positions.push(px,y,pz);uvs.push(px*.1,pz*.1);}
    }
    for(let row=0;row<layers.length-1;row++)for(let j=0;j<8;j++){const a=row*8+j,b=row*8+(j+1)%8,c=a+8,d=b+8;indices.push(a,c,b,b,c,d);}
    const baseCenter=positions.length/3;positions.push(0,layers[0][0],0);uvs.push(0,0);
    const topCenter=positions.length/3;positions.push(0,layers.at(-1)[0],0);uvs.push(0,0);
    for(let j=0;j<8;j++){indices.push(baseCenter,j,(j+1)%8);const last=(layers.length-1)*8;indices.push(topCenter,last+(j+1)%8,last+j);}
    const value=new THREE.BufferGeometry();value.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));value.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));value.setIndex(indices);value.computeVertexNormals();return value;
  });
  const curvedSpire=geometry('architecture-curved-slate-spire',()=>new THREE.LatheGeometry([
    [3.14,12.85],[3.2,13.04],[2.94,13.3],[2.46,14.15],[1.82,15.1],[1.02,16.15],[.43,17.25],[.06,18.05],[0,18.15],
  ].map(([x,y])=>new THREE.Vector2(x,y)),16));
  function gothic(path, x, y, w, h) {
    path.moveTo(x - w / 2, y); path.lineTo(x - w / 2, y + h * 0.62);
    path.quadraticCurveTo(x - w / 2, y + h * 0.82, x, y + h);
    path.quadraticCurveTo(x + w / 2, y + h * 0.82, x + w / 2, y + h * 0.62);
    path.lineTo(x + w / 2, y); path.closePath(); return path;
  }
  const archPane = geometry('architecture-gothic-pane', () => new THREE.ShapeGeometry(gothic(new THREE.Shape(), 0, 0, 1, 1), 12));
  const archFrame = geometry('architecture-gothic-surround', () => {
    const shape = gothic(new THREE.Shape(), 0, 0, 1, 1);
    shape.holes.push(gothic(new THREE.Path(), 0, 0.065, 0.78, 0.865));
    return new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1, curveSegments: 12 });
  });
  const bottle = geometry('architecture-potion-bottle', () => new THREE.LatheGeometry([
    new THREE.Vector2(0, 0), new THREE.Vector2(0.12, 0), new THREE.Vector2(0.18, 0.05), new THREE.Vector2(0.18, 0.3),
    new THREE.Vector2(0.08, 0.4), new THREE.Vector2(0.06, 0.45), new THREE.Vector2(0.06, 0.58),
  ], 10));
  const clothStrip = geometry('architecture-curved-awning', () => {
    const vertices = [], uvs = [], indices = [];
    for (let i = 0; i <= 8; i++) for (const x of [-0.5, 0.5]) { const t = i / 8; vertices.push(x, -0.22 * t * t, t); uvs.push(x + 0.5, t); }
    for (let i = 0; i < 8; i++) { const n = i * 2; indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3); }
    const front = indices.slice(), count = vertices.length / 3;
    vertices.push(...vertices); uvs.push(...uvs);
    for (let i = 0; i < front.length; i += 3) indices.push(front[i] + count, front[i + 2] + count, front[i + 1] + count);
    const value = new THREE.BufferGeometry(); value.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); value.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); value.setIndex(indices); value.computeVertexNormals(); return value;
  });
  const scallop = geometry('architecture-awning-scallop', () => {
    const shape = new THREE.Shape(); shape.moveTo(-0.5, 0); shape.lineTo(0.5, 0); shape.lineTo(0.5, -0.14);
    shape.quadraticCurveTo(0, -0.45, -0.5, -0.14); shape.closePath(); return new THREE.ShapeGeometry(shape, 10);
  });
  const dummy = new THREE.Object3D(), yAxis = new THREE.Vector3(0, 1, 0);

  function context(name, x = 0, z = 0, rotation = 0) {
    if (disposed) throw new Error('Architecture has been disposed');
    const group = new THREE.Group(); group.name = name; group.position.set(x, 0, z); group.rotation.y = rotation; root.add(group); groups.add(group);
    return { group, transform: new THREE.Matrix4(), buckets: new Map() };
  }
  function stamp(c, shape, material, position, scale = [1, 1, 1], rotation = [0, 0, 0], solid = false) {
    dummy.position.set(...position); dummy.scale.set(...scale); dummy.rotation.set(...rotation); dummy.updateMatrix();
    const matrix = dummy.matrix.clone().premultiply(c.transform), key = `${shape.id}/${material.id}/${solid}`;
    if (!c.buckets.has(key)) c.buckets.set(key, { shape, material, matrices: [], solid });
    c.buckets.get(key).matrices.push(matrix);
  }
  const box = (c, material, x, y, z, w, h, d, solid = false) => stamp(c, unitBox, material, [x, y, z], [w, h, d], [0, 0, 0], solid);
  function frame(c, x, y, z, rotation, build) {
    const previous = c.transform;
    c.transform = previous.clone().multiply(new THREE.Matrix4().makeRotationY(rotation).setPosition(x, y, z));
    build(); c.transform = previous;
  }
  function beam(c, material, a, b, radius = 0.04) {
    const delta = new THREE.Vector3().subVectors(new THREE.Vector3(...b), new THREE.Vector3(...a));
    dummy.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    dummy.quaternion.setFromUnitVectors(yAxis, delta.clone().normalize()); dummy.scale.set(radius, delta.length(), radius); dummy.updateMatrix();
    const key = `${unitCylinder.id}/${material.id}/false`;
    if (!c.buckets.has(key)) c.buckets.set(key, { shape: unitCylinder, material, matrices: [], solid: false });
    c.buckets.get(key).matrices.push(dummy.matrix.clone().premultiply(c.transform));
  }
  function finish(c) {
    let index = 0;
    for (const { shape, material, matrices, solid } of c.buckets.values()) {
      const object = new THREE.InstancedMesh(shape, material, matrices.length);
      object.name = `${c.group.name}-detail-${index++}`; matrices.forEach((matrix, i) => object.setMatrixAt(i, matrix));
      object.instanceMatrix.needsUpdate = true; object.computeBoundingSphere(); object.receiveShadow = true; object.castShadow = solid; c.group.add(object);
      if (solid) { cameraOccluders.push(object); occluders.add(object); }
    }
    c.buckets.clear(); return c.group;
  }
  function addSign(c, text, width, x, y, z) {
    const object = sign(text, width, x, y, z, c.group, '#f5ddb0', '#172238');
    if (object) { object.name = `architecture-sign-${text}`; occluders.add(object); }
    return object;
  }
  function facade(key, width, h, holes) {
    return geometry(key, () => {
      const shape = new THREE.Shape(); shape.moveTo(-width / 2, 0); shape.lineTo(width / 2, 0); shape.lineTo(width / 2, h); shape.lineTo(-width / 2, h); shape.closePath();
      for (const hole of holes) shape.holes.push(gothic(new THREE.Path(), hole.x, hole.y, hole.w, hole.h));
      return new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: false, curveSegments: 12 });
    });
  }
  function window(c, x, y, z, w, h, glowing = warmWindow) {
    stamp(c, archPane, recess, [x, y, z - 0.23], [w, h, 1]);
    stamp(c, archPane, glowing, [x, y + 0.05, z - 0.19], [w * 0.86, h * 0.91, 1], [0, 0, 0], true);
    stamp(c, archFrame, surfaces.stone, [x, y - h * 0.045, z - 0.02], [w * 1.2, h * 1.1, 1]);
    box(c, surfaces.stone, x, y - 0.05, z + 0.07, w * 1.32, 0.12, 0.42);
    box(c, surfaces.iron, x, y + h * 0.43, z + 0.045, 0.045, h * 0.8, 0.065);
    box(c, surfaces.iron, x, y + h * 0.4, z + 0.045, w * 0.88, 0.045, 0.065);
    for (const side of [-1, 1]) beam(c, surfaces.iron, [x, y + h * 0.6, z + 0.045], [x + side * w * 0.26, y + h * 0.78, z + 0.045], 0.022);
  }
  function lantern(c, x, y, z, size = 1, light = warmWindow) {
    box(c, surfaces.iron, x, y + size * 0.35, z, size * 0.62, size * 0.08, size * 0.62);
    box(c, surfaces.iron, x, y - size * 0.35, z, size * 0.5, size * 0.08, size * 0.5);
    box(c, light, x, y, z, size * 0.38, size * 0.62, size * 0.38);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(c, surfaces.iron, x + sx * size * 0.22, y, z + sz * size * 0.22, size * 0.045, size * 0.72, size * 0.045);
    stamp(c, cone(4), surfaces.iron, [x, y + size * 0.47, z], [size * 0.48, size * 0.23, size * 0.48], [0, Math.PI / 4, 0]);
  }
  function finial(c, x, y, z, size = 1) {
    stamp(c, unitCrystal, surfaces.gold, [x, y, z], [size * 0.13, size * 0.36, size * 0.13]);
    stamp(c, cone(8), surfaces.iron, [x, y + size * 0.47, z], [size * 0.09, size * 0.4, size * 0.09]);
  }
  function quoins(c, x, z, halfW, halfD, h) {
    for (let y = 0.55, row = 0; y < h - 0.2; y += 0.62, row++) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      box(c, surfaces.stone, x + sx * (halfW - 0.13), y, z + sz * (halfD - 0.13), row % 2 ? 0.32 : 0.5, 0.29, row % 2 ? 0.5 : 0.32);
    }
  }
  function accent(color) {
    if (color?.isMaterial) return color;
    const key = color ?? 0x536272;
    if (!accentMaterials.has(key)) accentMaterials.set(key, ownMaterial(new THREE.MeshStandardMaterial({ color: key, roughness: 0.75 })));
    return accentMaterials.get(key);
  }

  function entrance() {
    if (singleton.has('entrance')) return singleton.get('entrance');
    const c = context('storybook-park-entrance');
    const holes = [{ x: 0, y: 2.25, w: 0.95, h: 2.85 }, { x: 0, y: 6.3, w: 0.7, h: 1.6 }];
    const wall = facade('architecture-gate-tower-facade', 2.8, 8.9, holes);
    for (const x of [-11, 11]) {
      box(c, surfaces.stone, x, 0.2, 56, 3, 0.4, 3, true);
      for (let side = 0; side < 4; side++) frame(c, x, 0.35, 56, side * Math.PI / 2, () => {
        stamp(c, wall, surfaces.plaster, [0, 0, 1.1], [1, 1, 1], [0, 0, 0], true);
        holes.forEach(hole => window(c, hole.x, hole.y, 1.4, hole.w, hole.h));
      });
      quoins(c, x, 56, 1.4, 1.4, 8.9);
      for (const [y, w] of [[0.55, 3], [5.65, 2.95], [8.8, 3.1], [9.1, 3.2]]) box(c, surfaces.stone, x, y, 56, w, 0.16, w);
      stamp(c, cone(4), surfaces.roof, [x, 11.4, 56], [2.8, 4.5, 2.8], [0, Math.PI / 4, 0], true);
      stamp(c, cone(4), surfaces.gold, [x, 9.28, 56], [2.83, 0.3, 2.83], [0, Math.PI / 4, 0]);
      finial(c, x, 13.85, 56, 1);
      collider(x, 56, 3, 3, 0, 9.3);
      const light = new THREE.PointLight(0xffbb76, 0, 17, 2); light.position.set(x, 5.5, 54.5); light.castShadow = false; c.group.add(light); lamps.push(light);
    }
    stamp(c, archFrame, surfaces.iron, [0, 6.6, 56.1], [22, 5.8, 1.2]);
    stamp(c, archFrame, surfaces.gold, [0, 6.78, 56.28], [21.4, 5.25, 0.5]);
    addSign(c, '暮光乐园 · 万圣奇境', 16.6, 0, 9.15, 56.55);
    addSign(c, '欢迎来到昼夜之间', 7.1, 0, 6.05, 56.45);
    for (let i = 0; i < 24; i++) {
      const x = -10 + i / 23 * 20, nextX = -10 + (i + 1) / 23 * 20;
      const y = 8.4 - Math.sin(i / 23 * Math.PI) * 1.15;
      if (i < 23) beam(c, surfaces.iron, [x, y, 56.7], [nextX, 8.4 - Math.sin((i + 1) / 23 * Math.PI) * 1.15, 56.7], 0.024);
      stamp(c, unitSphere, warmWindow, [x, y - 0.12, 56.7], [0.1, 0.14, 0.1]);
    }
    for (const side of [-1, 1]) { beam(c, surfaces.iron, [side * 10.2, 6.5, 55.6], [side * 8.8, 6.5, 55.6], 0.05); lantern(c, side * 8.8, 5.9, 55.6, 0.95); }
    const result = finish(c); singleton.set('entrance', result); return result;
  }

  function clockTower() {
    if (singleton.has('clock')) return singleton.get('clock');
    const c = context('north-clock-tower', 0, -20);
    box(c, surfaces.stone, 0, 0.2, 2, 4.4, 0.4, 4.4, true);
    for (const [y, width] of [[0.5, 4.1], [1.0, 3.6], [6.2, 3.55], [11.7, 3.8], [12.0, 4.1]]) box(c, surfaces.stone, 0, y, 2, width, 0.2, width);
    const holes = [{ x: 0, y: 2.4, w: 0.75, h: 2.6 }, { x: 0, y: 7.6, w: 0.7, h: 2.4 }];
    const wall = facade('architecture-clock-shaft-facade', 3.2, 11.6, holes);
    for (let side = 0; side < 4; side++) frame(c, 0, 0.45, 2, side * Math.PI / 2, () => {
      stamp(c, wall, surfaces.plaster, [0, 0, 1.3], [1, 1, 1], [0, 0, 0], true);
      holes.forEach(hole => window(c, hole.x, hole.y, 1.6, hole.w, hole.h));
    });
    quoins(c, 0, 2, 1.6, 1.6, 11.6);
    const bellWall = geometry('architecture-clock-dial-wall', () => {
      const shape = new THREE.Shape(); shape.moveTo(-1.9, 0); shape.lineTo(1.9, 0); shape.lineTo(1.9, 4.3); shape.lineTo(-1.9, 4.3); shape.closePath();
      const hole = new THREE.Path(); hole.absarc(0, 2.1, 1.3, 0, TAU, true); shape.holes.push(hole);
      return new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: false, curveSegments: 24 });
    });
    const roman = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    for (let side = 0; side < 4; side++) {
      const angle = side * Math.PI / 2;
      frame(c, 0, 12.2, 2, angle, () => {
        stamp(c, bellWall, surfaces.stone, [0, 0, 1.68], [1, 1, 1], [0, 0, 0], true);
        stamp(c, unitCircle, clockFace, [0, 2.1, 1.82], [1.28, 1.28, 1]);
        stamp(c, unitRing, surfaces.gold, [0, 2.1, 1.96], [1.36, 1.36, 1.36]);
        for (let tick = 0; tick < 12; tick++) {
          const a = tick / 12 * TAU, text = roman[tick], cx = Math.sin(a) * 1.01, cy = 2.1 + Math.cos(a) * 1.01;
          for (let letter = 0; letter < text.length; letter++) {
            const x = cx + (letter - (text.length - 1) / 2) * 0.075, y = cy;
            const strokes = text[letter] === 'I' ? [[0, 0.09, 0, -0.09]] : text[letter] === 'V' ? [[-0.033, 0.09, 0, -0.09], [0, -0.09, 0.033, 0.09]] : [[-0.033, 0.09, 0.033, -0.09], [-0.033, -0.09, 0.033, 0.09]];
            for (const [ax, ay, bx, by] of strokes) beam(c, surfaces.iron, [x + ax, y + ay, 1.98], [x + bx, y + by, 1.98], 0.012);
          }
        }
      });
      const face = new THREE.Group(); face.name = `clock-hands-${side}`; face.position.set(0, 14.3, 2); face.rotation.y = angle; c.group.add(face);
      const hands = [0.83, 0.58].map((length, index) => {
        const pivot = new THREE.Group(); pivot.position.z = 2.01 + index * 0.025; face.add(pivot);
        const hand = new THREE.Mesh(unitBox, surfaces.iron); hand.scale.set(index ? 0.1 : 0.065, length, 0.045); hand.position.y = length * 0.4; pivot.add(hand); return pivot;
      }); clocks.push(hands);
    }
    for (const y of [12.25, 16.35, 16.65]) box(c, surfaces.gold, 0, y, 2, 4.15, 0.14, 4.15);
    stamp(c, cone(4), surfaces.roof, [0, 19.25, 2], [2.9, 5.1, 2.9], [0, Math.PI / 4, 0], true);
    stamp(c, cone(4), surfaces.gold, [0, 16.85, 2], [2.95, 0.3, 2.95], [0, Math.PI / 4, 0]);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) finial(c, sx * 1.65, 16.85, 2 + sz * 1.65, 0.8);
    finial(c, 0, 22.0, 2, 1.05);
    addSign(c, '北岸钟楼广场', 4.6, 0, 1.8, 4.15);
    collider(0, -18, 4.4, 4.4, 0, 17);
    const result = finish(c); singleton.set('clock', result); return result;
  }

  function stall(x, z, name, color, rotation = 0) {
    const c = context(`storybook-stall-${name}`, x, z, rotation), brand = accent(color);
    box(c, surfaces.stone, 0, 0.12, 0, 5.2, 0.24, 4, true);
    const backWall = facade('architecture-stall-back-wall', 4.6, 2.85, [{ x: 0, y: 1.25, w: 0.85, h: 1.35 }]);
    stamp(c, backWall, surfaces.plaster, [0, 0.2, -1.85], [1, 1, 1], [0, 0, 0], true);
    window(c, 0, 1.45, -1.55, 0.85, 1.35);
    for (const side of [-1, 1]) {
      box(c, surfaces.plaster, side * 2.25, 0.8, 0, 0.18, 1.3, 3.4, true);
      for (const depth of [-1.65, 1.65]) box(c, surfaces.wood, side * 2.24, 1.65, depth, 0.19, 3.05, 0.19);
      beam(c, surfaces.wood, [side * 2.24, 1.4, 1.6], [side * 2.24, 2.95, 0.6], 0.075);
      lantern(c, side * 1.97, 2.6, 1.7, 0.56);
    }
    box(c, surfaces.wood, 0, 1.0, 1.4, 4.5, 0.2, 0.85, true);
    for (let i = 0; i < 9; i++) box(c, surfaces.wood, (i - 4) * 0.49, 0.59, 1.65, 0.44, 0.72, 0.09);
    for (const y of [1.25, 2.05]) {
      box(c, surfaces.wood, 0, y, -1.23, 3.8, 0.1, 0.5);
      for (let i = 0; i < 7; i++) {
        const material = i % 3 === 0 ? bottleAmber : i % 3 === 1 ? bottleViolet : ghostWindow;
        stamp(c, bottle, material, [(i - 3) * 0.5, y + 0.06, -1.19], [0.68, 0.8 + i % 2 * 0.2, 0.68]);
      }
    }
    for (let i = 0; i < 5; i++) {
      stamp(c, unitSphere, i % 2 ? bottleViolet : bottleAmber, [(i - 2) * 0.63, 1.23, 1.4], [0.2, 0.17, 0.2]);
      stamp(c, unitCylinder, surfaces.gold, [(i - 2) * 0.63, 1.41, 1.4], [0.04, 0.12, 0.04]);
    }
    box(c, surfaces.wood, 0, 2.95, 0, 4.8, 0.18, 3.7);
    stamp(c, unitGable, surfaces.roof, [0, 3.05, 0], [5.2, 1.3, 4.15], [0, 0, 0], true);
    for (const side of [-1, 1]) box(c, surfaces.gold, side * 2.52, 3.08, 0, 0.1, 0.16, 4.2);
    for (let stripe = 0; stripe < 7; stripe++) {
      const material = stripe % 2 ? surfaces.plaster : brand;
      stamp(c, clothStrip, material, [(stripe - 3) * 0.73, 3.2, 1.05], [0.73, 1, 1.35]);
      stamp(c, scallop, material, [(stripe - 3) * 0.73, 2.98, 2.4], [0.73, 1, 1]);
    }
    for (const depth of [-1.85, 1.85]) finial(c, 0, 4.48, depth, 0.55);
    addSign(c, name, 3.8, 0, 3.98, 2.13);
    const cosine = Math.abs(Math.cos(rotation)), sine = Math.abs(Math.sin(rotation));
    collider(x, z, 5.2 * cosine + 4 * sine, 4 * cosine + 5.2 * sine, 0, 3.1);
    return finish(c);
  }

  function manor() {
    if (singleton.has('manor')) return singleton.get('manor');
    const c = context('midnight-gothic-manor');
    box(c, surfaces.stone, 0, 0.18, -41, 21.8, 0.36, 12.8, true);
    const windows = [];
    for (const x of [-5.3, -2.7, 2.7, 5.3]) for (const y of [1.6, 5.4]) windows.push({ x, y, w: 1.1, h: 2.15 });
    const holes = [...windows, { x: 0, y: 0.4, w: 3.5, h: 6.05 }, { x: 0, y: 6.9, w: 1.3, h: 1.25 }];
    const mainFacade = facade('architecture-manor-front-with-openings', 16, 8.5, holes);
    stamp(c, mainFacade, surfaces.plaster, [0, 0, -35.8], [1, 1, 1], [0, 0, 0], true);
    for (const hole of windows) window(c, hole.x, hole.y, -35.5, hole.w, hole.h, hole.x < 0 ? ghostWindow : warmWindow);
    window(c, 0, 6.9, -35.5, 1.3, 1.25, ghostWindow);
    box(c, surfaces.plaster, 0, 4.25, -46.25, 16, 8.5, 0.5, true);
    for (const side of [-1, 1]) box(c, surfaces.plaster, side * 7.75, 4.25, -41, 0.5, 8.5, 10.5, true);
    for (const y of [0.6, 4.65, 8.25, 8.45]) box(c, surfaces.stone, 0, y, -35.57, 16.3, 0.15, 0.42);
    quoins(c, 0, -41, 7.9, 5.4, 8.4);
    stamp(c, archFrame, surfaces.stone, [0, 0.28, -35.48], [4.05, 6.75, 1.5]);
    stamp(c, archPane, surfaces.wood, [0, 0.4, -35.66], [3.5, 6.05, 1], [0, 0, 0], true);
    for (const x of [-1.45, -0.96, -0.48, 0, 0.48, 0.96, 1.45]) box(c, surfaces.iron, x, 2.8, -35.55, 0.04, 4.5, 0.07);
    for (const y of [1.4, 3.5]) box(c, surfaces.iron, 0, y, -35.5, 3.3, 0.13, 0.09);
    for (const x of [-0.27, 0.27]) stamp(c, unitRing, surfaces.gold, [x, 2.6, -35.35], [0.14, 0.14, 0.14]);
    for (const side of [-1, 1]) lantern(c, side * 2.7, 3.8, -35.4, 0.85, side < 0 ? ghostWindow : warmWindow);
    box(c, surfaces.stone, 0, 0.14, -34.9, 5.3, 0.28, 0.7);
    box(c, surfaces.stone, 0, 0.4, -35.16, 4.6, 0.25, 0.5);
    stamp(c, manorRoof, surfaces.roof, [0,0,-41], [1,1,1], [0,0,0], true);
    for(const x of [-6.9,-1.95,1.95,6.9]){
      box(c,surfaces.stone,x,4,-35.4,.25,7.55,.22);
      box(c,surfaces.stone,x,7.7,-35.35,.48,.18,.32);
      for(const y of [1.1,4.7])box(c,surfaces.stone,x,y,-35.35,.4,.16,.3);
    }
    for (const side of [-1, 1]) {
      box(c, surfaces.gold, side * 8.32, 8.3, -41, 0.1, 0.14, 15.65);
      const dx = side * 4.4;
      stamp(c, facade('architecture-manor-roof-dormer', 2.15, 1.7, [{ x: 0, y: 0.2, w: 0.85, h: 1.25 }]), surfaces.plaster, [dx, 8.8, -34.25], [1, 1, 1], [0, 0, 0], true);
      window(c, dx, 9, -33.95, 0.85, 1.25);
      stamp(c, unitGable, surfaces.roof, [dx, 10.5, -34.55], [2.8, 1.15, 2.25], [0, 0, 0], true);
      box(c, surfaces.stone, side * 6.1, 10.45, -44.5, 0.85, 3.8, 0.85);
      box(c, surfaces.gold, side * 6.1, 12.4, -44.5, 1.05, 0.15, 1.05);
    }
    box(c, surfaces.iron, 0, 12.4, -41, 0.16, 0.12, 11.1);
    const towerHoles = [{ x: 0, y: 2.1, w: 1.1, h: 3.0 }, { x: 0, y: 8.65, w: 1.1, h: 2.7 }];
    const towerFront = facade('architecture-manor-tower-front', 4, 13, towerHoles);
    const towerSide = facade('architecture-manor-tower-side', 5, 13, towerHoles);
    for (const x of [-9, 9]) {
      for (const [angle, width] of [[0, 4], [Math.PI, 4], [Math.PI / 2, 5], [-Math.PI / 2, 5]]) frame(c, x, 0, -42, angle, () => {
        const depth = width === 4 ? 2.5 : 2;
        stamp(c, width === 4 ? towerFront : towerSide, surfaces.stone, [0, 0, depth - 0.3], [1, 1, 1], [0, 0, 0], true);
        towerHoles.forEach(hole => window(c, 0, hole.y, depth, hole.w, hole.h, ghostWindow));
      });
      quoins(c, x, -42, 1.9, 2.4, 12.9);
      for (const y of [0.5, 6.6, 12.65, 12.9]) box(c, surfaces.stone, x, y, -42, 4, 0.18, 5);
      stamp(c, curvedSpire, surfaces.roof, [x,0,-42], [1,1,1], [0,0,0], true);
      stamp(c, cone(5), surfaces.gold, [x, 13.06, -42], [3.18, 0.35, 3.18]);
      for(const [y,r] of [[13.35,2.91],[14.4,2.28],[15.55,1.49],[16.6,.77]])stamp(c,unitRing,surfaces.iron,[x,y,-42],[r,r,r],[Math.PI/2,0,0]);
      finial(c, x, 18.15, -42, 0.48);
    }
    const roseGlass=ownMaterial(new THREE.MeshStandardMaterial({color:'#677ba3',emissive:'#4c7895',emissiveIntensity:.48,roughness:.4}));
    stamp(c,unitCircle,roseGlass,[0,7.52,-35.16],[.62,.62,1]);
    stamp(c,unitRing,surfaces.stone,[0,7.52,-35.12],[.73,.73,1.6]);
    stamp(c,unitRing,surfaces.iron,[0,7.52,-35.1],[.26,.26,1]);
    for(let i=0;i<8;i++){const a=i/8*TAU;beam(c,surfaces.iron,[Math.cos(a)*.22,7.52+Math.sin(a)*.22,-35.105],[Math.cos(a)*.61,7.52+Math.sin(a)*.61,-35.105],.022);}
    addSign(c, '午夜幽灵庄园', 4.6, 0, 6.55, -35.13);
    collider(0, -41, 22, 13, 0, 13);
    const result = finish(c); singleton.set('manor', result); return result;
  }

  return {
    entrance, clockTower, stall, manor,
    update(time, night = 0) {
      if (disposed) return;
      const t = Number.isFinite(time) ? time : 0, n = THREE.MathUtils.clamp(Number.isFinite(night) ? night : 0, 0, 1);
      warmWindow.emissiveIntensity = ghostWindow.emissiveIntensity = 0.15 + n * 1.45;
      clockFace.emissiveIntensity = 0.04 + n * 0.48;
      lamps.forEach(light => { light.intensity = n * 220; });
      clocks.forEach(([minute, hour]) => { minute.rotation.z = -(t % 3600) / 3600 * TAU; hour.rotation.z = -((t + 8 * 3600) % 43200) / 43200 * TAU; });
    },
    dispose() {
      if (disposed) return; disposed = true;
      for (const group of groups) { group.removeFromParent(); group.traverse(object => { if (object.isInstancedMesh) object.dispose(); }); group.clear(); }
      for (let i = cameraOccluders.length - 1; i >= 0; i--) if (occluders.has(cameraOccluders[i])) cameraOccluders.splice(i, 1);
      ownedGeometry.forEach(value => value.dispose()); ownedMaterial.forEach(value => value.dispose());
      // Supplied surfaces and resources created by the sign callback belong to the caller.
      groups.clear(); cache.clear(); ownedGeometry.clear(); ownedMaterial.clear(); occluders.clear(); clocks.length = lamps.length = 0;
    },
  };
}
