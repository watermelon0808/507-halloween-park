import * as T from 'three';

const DISPLAYS = '/assets/world-v1/main-park-v5/architecture/entrance-food-displays.glb';

// A narrow, camera-independent pool on each carved surface. These coordinates
// were ray-checked on the final 2.8 m Imp GLB with its planter transform.
const CARVINGS = [
  { from: [-.302, 6.478, 49.825], to: [-.3127, 6.438, 49.50], angle: .265, power: 1.08 },
  { from: [ .285, 6.518, 49.758], to: [ .2726, 6.4703, 49.4199], angle: .27, power: 1.10 },
  { from: [ .018, 6.264, 49.99],  to: [ .002, 6.225, 49.608], angle: .415, power: 1.09 },
];

export async function createEntranceDetails({ day, night, load }) {
  const displays = await load(DISPLAYS);
  displays.name = 'S01 · 实体彩篷和食品陈列';
  displays.traverse(object => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
  day.add(displays);

  const carvings = new T.Group();
  carvings.name = 'S01 · 南瓜刻面暖光';
  for (const { from, to, angle, power } of CARVINGS) {
    const lamp = new T.SpotLight(0xffb855, power, .83, angle, .55, 2);
    lamp.position.fromArray(from);
    lamp.target.position.fromArray(to);
    carvings.add(lamp, lamp.target);
  }
  night.add(carvings);
}
