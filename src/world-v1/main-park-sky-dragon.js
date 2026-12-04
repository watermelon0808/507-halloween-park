import { Color, MeshBasicMaterial } from 'three';

const TAU = 2 * Math.PI;
const DAY_TINT = new Color('#495972');
const NIGHT_TINT = new Color('#32465e');
const DAY_EYE = new Color('#e5a85e');
const NIGHT_EYE = new Color('#ffd4a0');

export function skyDragonPose(time, orbit, reducedMotion) {
  // Freeze over the far shore for reduced motion, where it still reads in the skyline.
  const phase = reducedMotion ? 1.34 * Math.PI : time % orbit.periodSeconds / orbit.periodSeconds * TAU;
  const cycle = reducedMotion ? 0 : (time * orbit.flapHz) % 1 * TAU;
  const [x, y, z] = orbit.center;
  const [rx, rz] = orbit.radii;
  return {
    x: x + rx * Math.cos(phase), y: y + orbit.rise * Math.sin(phase * 2), z: z + rz * Math.sin(phase),
    yaw: Math.atan2(-rx * Math.sin(phase), rz * Math.cos(phase)),
    bank: -.16 + .12 * Math.cos(phase + .5),
    wing: .14 + .40 * Math.sin(cycle) + .07 * Math.sin(cycle * 2 - .9),
  };
}

export function createMainParkSkyDragon(root, orbit) {
  const dragon = root.getObjectByName('DressingDragon');
  const left = dragon?.getObjectByName('DressingDragonWingL');
  const right = dragon?.getObjectByName('DressingDragonWingR');
  if (!left || !right) throw new Error('园区飞龙缺少双翼转轴');
  const replacements = new Map();
  const paint = source => {
    if (!replacements.has(source)) {
      const eye = /dragon-eye/i.test(source.name);
      const material = new MeshBasicMaterial({ name: source.name, color: source.color, side: source.side, fog: !eye });
      replacements.set(source, { material, eye, base: source.color.clone() });
    }
    return replacements.get(source).material;
  };
  root.name = 'MainParkSkyDragon';
  root.userData.noCameraOcclusion = true;
  dragon.scale.setScalar(orbit.scale);
  dragon.rotation.order = 'YXZ';
  root.traverse(node => {
    if (!node.isMesh) return;
    node.castShadow = node.receiveShadow = false;
    node.userData.noCameraOcclusion = true;
    node.material = Array.isArray(node.material) ? node.material.map(paint) : paint(node.material);
  });
  for (const source of replacements.keys()) source.dispose();
  const tint = new Color();
  let lastNight = -1;

  return {
    update({ time, nightBlend, reducedMotion, camera }) {
      root.visible = camera.position.y > -15;
      const pose = skyDragonPose(time, orbit, reducedMotion);
      dragon.position.set(pose.x, pose.y, pose.z);
      dragon.rotation.set(.04, pose.yaw, pose.bank);
      left.rotation.z = -pose.wing;
      right.rotation.z = pose.wing;
      if (Math.abs(lastNight - nightBlend) > .015) {
        lastNight = nightBlend;
        tint.copy(DAY_TINT).lerp(NIGHT_TINT, nightBlend);
        for (const { material, base, eye } of replacements.values()) {
          if (eye) material.color.copy(DAY_EYE).lerp(NIGHT_EYE, nightBlend);
          else material.color.copy(base).lerp(tint, .42).multiplyScalar(1 - .39 * nightBlend);
        }
      }
    },
    stats() { return { position: dragon.position.toArray(), wingRotation: left.rotation.z, visible: root.visible }; },
  };
}
