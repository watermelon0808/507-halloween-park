import * as THREE from 'three';
import { FESTIVAL_RIDES } from './festival-rules.js';

const TAU = Math.PI * 2;

export function addFestivalRides(helpers) {
  const { root, mat, materials, box, cylinder, sphere, beam, ring, platform, sign, glow, collider, attraction, animated, V } = helpers;
  const plum = mat('#654c86'), blue = mat('#397b98'), copper = materials.gold;
  const mint = glow('#8befd7'), pink = glow('#e3abef'), amber = glow('#ffe09b');
  const glass = mat('#a6e8eb', { transparent: true, opacity: 0.3, roughness: 0.2 });
  const hooks = {}, starts = {};
  const begin = id => { starts[id] = new Set(root.children); };
  const named = name => root.getObjectByName(name);
  const indexed = (prefix, count) => Array.from({length:count},(_,i)=>named(`${prefix}${i}`));

  function group(name, parent = root) {
    const object = new THREE.Group();
    object.name = name;
    parent.add(object);
    return object;
  }

  function seat(id, index, parent, x, y, z, yaw = 0) {
    const anchor = new THREE.Object3D();
    anchor.name = `ride-seat-${id}-${index}`;
    anchor.position.set(x, y, z);
    anchor.rotation.y = yaw;
    parent.add(anchor);
    box(0.68, 0.16, 0.65, materials.cream, 0, -0.08, 0, anchor);
    box(0.68, 0.6, 0.12, plum, 0, 0.22, 0.3, anchor);
    for (const side of [-1, 1]) box(0.08, 0.28, 0.62, copper, side * 0.35, 0.1, -0.02, anchor);
    box(0.75, 0.07, 0.08, copper, 0, 0.24, -0.32, anchor);
    return anchor;
  }

  function radialSeats(id, parent, count, radius, height) {
    return Array.from({ length: count }, (_, index) => {
      const angle = index / count * TAU;
      return seat(id, index, parent, Math.cos(angle) * radius, height, Math.sin(angle) * radius, Math.atan2(-Math.cos(angle), -Math.sin(angle)));
    });
  }

  function facing(position, direction, roll = 0) {
    const matrix = new THREE.Matrix4().lookAt(position, position.clone().add(direction), V(0, 1, 0));
    const quaternion = new THREE.Quaternion().setFromRotationMatrix(matrix);
    if (roll) quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), roll));
    return quaternion;
  }

  function register(id, seats, update) {
    const definition = FESTIVAL_RIDES[id];
    const apply = time => update(THREE.MathUtils.clamp(time, 0, 1));
    animated.push({ id, update: apply });
    attraction(id, definition.name, 'ride', definition.position.x, definition.position.z,
      [definition.boarding.x, 0, definition.boarding.z], definition.seats, (index, time) => {
        apply(time);
        const anchor = seats[index];
        anchor.updateWorldMatrix(true, false);
        const position = anchor.getWorldPosition(new THREE.Vector3());
        const quaternion = anchor.getWorldQuaternion(new THREE.Quaternion());
        return {
          position,
          target: V(0, 0, -9).applyQuaternion(quaternion).add(position),
          up: V(0, 1, 0).applyQuaternion(quaternion),
        };
      }, definition.period);
    sign(definition.name, 6.5, definition.boarding.x, 3.4, definition.boarding.z - 1.5);
    apply(0);
    const movers = {
      pendulum: () => ({arm:named('festival-pendulum-arm'),disc:named('festival-pendulum-disc')}),
      carpet: () => ({body:named('festival-magic-carpet')}),
      octopus: () => ({hub:named('festival-octopus-hub'),arms:indexed('festival-octopus-arm-',8),cabins:indexed('festival-octopus-cabin-',8)}),
      jets: () => ({planes:indexed('festival-jet-',8),rods:indexed('festival-jet-linkage-',8)}),
      tower: () => ({cabin:named('festival-observation-cabin')}),
      balloon: () => ({body:named('festival-hot-air-balloon')}),
      ghostcar: () => ({cart:named('festival-ghostcar-vehicle')}),
      glider: () => ({gliders:indexed('festival-glider-',3)}),
    }[id]();
    const moving = new Set(Object.values(movers).flat()), staticLegacy = group(`legacy-expanded-${id}-static`);
    for (const object of [...root.children]) if (object !== staticLegacy && !starts[id].has(object) && !moving.has(object)) staticLegacy.add(object);
    hooks[id] = {staticLegacy,movers};
  }

  // The gondola, spinning passenger disc and suspension arm form one real hierarchy.
  {
    const id = 'pendulum', { x, z } = FESTIVAL_RIDES[id].position;
    begin(id);
    platform(x, z, 13.8);
    for (const depth of [-2.2, 2.2]) {
      beam(V(x - 8, 0.3, z + depth), V(x, 15.4, z + depth), 0.3, materials.iron);
      beam(V(x + 8, 0.3, z + depth), V(x, 15.4, z + depth), 0.3, materials.iron);
    }
    beam(V(x, 15.4, z - 2.8), V(x, 15.4, z + 2.8), 0.42, copper);
    const arm = group('festival-pendulum-arm');
    arm.position.set(x, 15.4, z);
    beam(V(0, 0, 0), V(0, -12.3, 0), 0.38, blue, arm);
    const disc = group('festival-pendulum-disc', arm);
    disc.position.y = -12.3;
    cylinder(3, 2.65, 0.4, plum, 0, 0, 0, disc, 24);
    ring(2.85, 0.1, pink, 0, 0.23, 0, disc, true);
    const seats = radialSeats(id, disc, 8, 2.2, 0.6);
    register(id, seats, p => {
      const envelope = Math.sin(Math.PI * p) ** 2;
      arm.rotation.z = 1.25 * envelope * Math.sin(4 * TAU * p);
      disc.rotation.y = 2 * TAU * p;
    });
    collider(x, z, 17, 10);
  }

  {
    const id = 'carpet', { x, z } = FESTIVAL_RIDES[id].position;
    begin(id);
    platform(x, z, 11.5);
    for (const side of [-1, 1]) for (const depth of [-1, 1]) {
      cylinder(0.23, 0.4, 8, copper, x + side * 7, 4, z + depth * 5, root, 8);
      sphere(0.38, mint, x + side * 7, 8.3, z + depth * 5);
    }
    const carpet = group('festival-magic-carpet');
    box(7.8, 0.2, 4.3, plum, 0, 0, 0, carpet);
    for (const side of [-1, 1]) box(7.8, 0.12, 0.2, copper, 0, 0.16, side * 2, carpet);
    for (let i = 0; i < 9; i++) {
      const patch = box(0.4, 0.04, 0.4, i % 2 ? mint : pink, (i - 4) * 0.8, 0.14, 0, carpet);
      patch.rotation.y = Math.PI / 4;
    }
    const seats = Array.from({ length: 8 }, (_, i) => seat(id, i, carpet, (i % 4 - 1.5) * 1.55, 0.65, i < 4 ? -0.8 : 0.8));
    register(id, seats, p => {
      const envelope = Math.sin(Math.PI * p) ** 2;
      carpet.position.set(x + 3 * Math.sin(TAU * p), 0.8 + 11 * envelope, z + 3 * Math.sin(2 * TAU * p));
      carpet.rotation.set(0.14 * Math.sin(2 * TAU * p), 0.2 * Math.sin(TAU * p), 0.24 * Math.sin(TAU * p), 'YXZ');
    });
    collider(x, z, 18, 12);
  }

  {
    const id = 'octopus', { x, z } = FESTIVAL_RIDES[id].position;
    begin(id);
    platform(x, z, 12);
    const hub = group('festival-octopus-hub');
    hub.position.set(x, 2, z);
    const head = sphere(2.6, plum, 0, 2.7, 0, hub);
    head.scale.y = 1.2;
    for (const side of [-1, 1]) {
      sphere(0.5, materials.cream, side * 0.8, 3.1, -2.2, hub);
      sphere(0.24, materials.black, side * 0.8, 3.1, -2.6, hub);
    }
    const arms = [], cabins = [], seats = [];
    for (let i = 0; i < 8; i++) {
      const spoke = group(`festival-octopus-spoke-${i}`, hub);
      spoke.rotation.y = i / 8 * TAU;
      const arm = group(`festival-octopus-arm-${i}`, spoke);
      beam(V(0, 0, 0), V(8.2, 0, 0), 0.3, i % 2 ? blue : plum, arm);
      for (let j = 2; j <= 7; j += 2) sphere(0.22, mint, j, -0.23, 0, arm);
      const cabin = group(`festival-octopus-cabin-${i}`, arm);
      cabin.position.set(8.2, -0.2, 0);
      cylinder(1, 0.8, 0.45, i % 2 ? blue : plum, 0, 0, 0, cabin, 12);
      seats.push(seat(id, i, cabin, 0, 0.58, 0));
      arms.push(arm); cabins.push(cabin);
    }
    register(id, seats, p => {
      const envelope = Math.sin(Math.PI * p) ** 2;
      hub.rotation.y = 2 * TAU * p;
      arms.forEach((arm, i) => {
        arm.rotation.z = 0.2 + 0.2 * envelope * Math.sin(2 * TAU * p + i * Math.PI / 4);
        cabins[i].rotation.set(0, -TAU * p, -arm.rotation.z, 'ZYX');
      });
    });
    collider(x, z, 20, 20);
  }

  {
    const id = 'jets', { x, z } = FESTIVAL_RIDES[id].position;
    begin(id);
    platform(x, z, 13);
    cylinder(1.3, 2.3, 5, blue, x, 2.5, z, root, 16);
    sphere(0.5, amber, x, 5.4, z);
    const planes = [], rods = [], seats = [];
    for (let i = 0; i < 8; i++) {
      const plane = group(`festival-jet-${i}`);
      const hull = sphere(0.8, i % 2 ? blue : plum, 0, 0, 0, plane);
      hull.scale.set(0.7, 0.65, 1.9);
      box(3.6, 0.13, 1.1, materials.cream, 0, 0, 0.1, plane);
      box(1.6, 0.12, 0.7, copper, 0, 0.35, 1.2, plane);
      box(0.13, 0.8, 0.7, copper, 0, 0.55, 1.2, plane);
      sphere(0.46, glass, 0, 0.65, -0.65, plane);
      sphere(0.18, amber, 0, 0, -1.6, plane);
      seats.push(seat(id, i, plane, 0, 0.6, 0.2));
      const rod = cylinder(0.12, 0.12, 1, materials.iron, x, 1, z, root, 6);
      rod.name = `festival-jet-linkage-${i}`;
      rod.userData.dynamic = true;
      planes.push(plane); rods.push(rod);
    }
    register(id, seats, p => {
      const envelope = Math.sin(Math.PI * p) ** 2;
      planes.forEach((plane, i) => {
        const angle = i / 8 * TAU + 2 * TAU * p;
        plane.position.set(x + 9.4 * Math.cos(angle), 1.5 + envelope * (4 + 1.5 * Math.sin(angle)), z + 9.4 * Math.sin(angle));
        plane.quaternion.copy(facing(plane.position, V(-Math.sin(angle), 0, Math.cos(angle)), -0.22 * envelope));
        const origin = V(x, 2.6, z), delta = plane.position.clone().sub(origin);
        rods[i].position.copy(origin).addScaledVector(delta, 0.5);
        rods[i].scale.y = delta.length();
        rods[i].quaternion.setFromUnitVectors(V(0, 1, 0), delta.normalize());
      });
    });
    collider(x, z, 23, 23);
  }

  {
    const id = 'tower', { x, z } = FESTIVAL_RIDES[id].position;
    begin(id);
    platform(x, z, 10.5);
    cylinder(1.2, 1.7, 29, materials.iron, x, 14.5, z, root, 16);
    for (const height of [6, 14, 22, 29]) ring(1.8, 0.1, mint, x, height, z, root, true);
    sphere(0.6, amber, x, 30, z);
    const cabin = group('festival-observation-cabin');
    cylinder(5.1, 4.8, 0.35, plum, 0, 0, 0, cabin, 24);
    ring(5, 0.09, copper, 0, 1.1, 0, cabin, true);
    for (let i = 0; i < 8; i++) {
      const angle = i / 8 * TAU;
      beam(V(Math.cos(angle) * 4.95, 0, Math.sin(angle) * 4.95), V(Math.cos(angle) * 4.95, 1.1, Math.sin(angle) * 4.95), 0.06, copper, cabin);
    }
    const seats = radialSeats(id, cabin, 8, 3.8, 0.6);
    register(id, seats, p => {
      cabin.position.set(x, 0.8 + 25.5 * Math.sin(Math.PI * p) ** 2, z);
      cabin.rotation.y = TAU * p;
    });
    collider(x, z, 12, 12);
  }

  {
    const id = 'balloon', { x, z } = FESTIVAL_RIDES[id].position;
    begin(id);
    platform(x, z, 10);
    const balloon = group('festival-hot-air-balloon');
    box(4.5, 0.24, 3.8, materials.wood, 0, 0, 0, balloon);
    for (const side of [-1, 1]) {
      box(4.5, 0.85, 0.15, materials.wood, 0, 0.45, side * 1.85, balloon);
      box(0.15, 0.85, 3.8, materials.wood, side * 2.2, 0.45, 0, balloon);
      for (const depth of [-1, 1]) beam(V(side * 2, 0.8, depth * 1.6), V(side * 2.7, 7.5, depth * 2.2), 0.05, copper, balloon);
    }
    for (let i = 0; i < 12; i++) {
      const stripe = new THREE.Mesh(new THREE.SphereGeometry(4.4, 6, 12, i / 12 * TAU, TAU / 12), [plum, blue, materials.orange][i % 3]);
      stripe.position.y = 10;
      stripe.scale.y = 1.3;
      balloon.add(stripe);
    }
    cylinder(0.5, 0.6, 0.3, copper, 0, 3.1, 0, balloon, 12);
    sphere(0.4, amber, 0, 3.7, 0, balloon);
    const seats = Array.from({ length: 6 }, (_, i) => seat(id, i, balloon, (i % 3 - 1) * 1.25, 0.65, i < 3 ? -0.7 : 0.7));
    register(id, seats, p => {
      const envelope = Math.sin(Math.PI * p) ** 2;
      balloon.position.set(x + 3 * Math.sin(TAU * p) * envelope, 0.4 + 12 * envelope, z + 2 * Math.sin(2 * TAU * p) * envelope);
      balloon.rotation.set(0.04 * Math.sin(2 * TAU * p) * envelope, 0.4 * Math.sin(TAU * p), 0.06 * Math.sin(3 * TAU * p) * envelope);
    });
    collider(x, z, 12, 12);
  }

  {
    const id = 'ghostcar', { x, z } = FESTIVAL_RIDES[id].position;
    begin(id);
    box(26, 0.22, 25, materials.wood, x, 0.08, z);
    const building = group('festival-ghostcar-open-building');
    box(26, 8, 0.45, plum, x, 4, z - 12, building);
    for (const side of [-1, 1]) {
      box(0.45, 8, 24, plum, x + side * 12.8, 4, z, building);
      box(8, 8, 0.45, plum, x + side * 9, 4, z + 12, building);
      collider(x + side * 12.8, z, 0.5, 24);
      collider(x + side * 9, z + 12, 8, 0.5);
    }
    box(26, 0.35, 25, materials.roof, x, 8.15, z, building);
    collider(x, z - 12, 26, 0.5);
    sign('幽灵画廊', 6, x, 4.2, z - 11.6);
    for (let i = 0; i < 6; i++) {
      const gx = x + (i % 3 - 1) * 7.2, gz = z - 8 + Math.floor(i / 3) * 12;
      const ghost = group(`festival-ghostcar-tableau-${i}`);
      sphere(0.8, i % 2 ? mint : pink, gx, 3, gz, ghost);
      cylinder(0.65, 1.05, 1.6, i % 2 ? mint : pink, gx, 2.3, gz, ghost, 10);
      for (const side of [-1, 1]) sphere(0.14, materials.black, gx + side * 0.25, 3.1, gz + 0.72, ghost);
      box(1.9, 0.2, 1.7, materials.stone, gx, 0.3, gz, ghost);
    }
    for (let i = 0; i < 10; i++) sphere(0.18, amber, x - 11.4 + i * 2.5, 1, z - 11.4);
    const path = new THREE.CatmullRomCurve3([V(x, 0.45, z + 9), V(x + 8, 0.45, z + 5), V(x + 8.5, 0.45, z - 5), V(x, 0.45, z - 8), V(x - 8.5, 0.45, z - 5), V(x - 8, 0.45, z + 5)], true, 'centripetal');
    root.add(new THREE.Mesh(new THREE.TubeGeometry(path, 100, 0.09, 5, true), copper));
    const cart = group('festival-ghostcar-vehicle');
    box(2.8, 0.35, 3.6, blue, 0, 0, 0, cart);
    for (const side of [-1, 1]) box(0.12, 0.65, 3.5, plum, side * 1.34, 0.42, 0, cart);
    for (const side of [-1, 1]) sphere(0.23, amber, side * 0.85, 0.35, -1.8, cart);
    const seats = Array.from({ length: 4 }, (_, i) => seat(id, i, cart, i % 2 ? 0.6 : -0.6, 0.7, i < 2 ? -0.65 : 0.7));
    register(id, seats, p => {
      const u = p === 1 ? 0 : p;
      cart.position.copy(path.getPointAt(u));
      cart.quaternion.copy(facing(cart.position, path.getTangentAt(u)));
    });
  }

  {
    const id = 'glider', { x, z } = FESTIVAL_RIDES[id].position;
    begin(id);
    platform(x, z, 13);
    const path = new THREE.CatmullRomCurve3([V(x, 6, z + 10), V(x + 11, 12, z + 5), V(x + 10, 20, z - 6), V(x, 23, z - 10), V(x - 11, 15, z - 6), V(x - 10, 8, z + 5)], true, 'centripetal');
    root.add(new THREE.Mesh(new THREE.TubeGeometry(path, 120, 0.13, 6, true), copper));
    for (let i = 0; i < 6; i++) {
      const point = path.getPointAt(i / 6);
      cylinder(0.17, 0.3, point.y + 3, materials.iron, point.x, (point.y + 3) / 2, point.z, root, 6);
      sphere(0.25, mint, point.x, point.y + 3.2, point.z);
    }
    const gliders = [], seats = [];
    for (let i = 0; i < 3; i++) {
      const glider = group(`festival-glider-${i}`);
      const wing = new THREE.BufferGeometry();
      wing.setAttribute('position', new THREE.Float32BufferAttribute([-3.2, 3.4, 0.8, 0, 4, -1.1, 3.2, 3.4, 0.8, 0, 3.1, 1.4], 3));
      wing.setIndex([0, 1, 3, 1, 2, 3]); wing.computeVertexNormals();
      const wingMaterial = mat(i % 2 ? '#63b4aa' : '#9c83c3', { side: THREE.DoubleSide });
      glider.add(new THREE.Mesh(wing, wingMaterial));
      box(2, 0.15, 0.9, plum, 0, 0.2, 0, glider);
      for (const side of [-1, 1]) beam(V(side * 0.8, 0.35, 0), V(side * 2.7, 3.4, 0.65), 0.035, copper, glider);
      seats.push(seat(id, i * 2, glider, -0.52, 0.6, 0), seat(id, i * 2 + 1, glider, 0.52, 0.6, 0));
      gliders.push(glider);
    }
    register(id, seats, p => {
      gliders.forEach((glider, i) => {
        const u = ((p - i * 0.16) % 1 + 1) % 1;
        glider.position.copy(path.getPointAt(u));
        glider.quaternion.copy(facing(glider.position, path.getTangentAt(u), 0.24 * Math.sin(TAU * u * 2)));
      });
    });
    collider(x, z, 24, 24);
  }
  return hooks;
}
