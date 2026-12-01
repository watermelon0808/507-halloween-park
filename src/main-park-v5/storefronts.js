import * as T from 'three';

const BOULEVARD = '/assets/world-v1/main-park-v5/architecture/boulevard.glb';
const SHOPPARTS = new Set([
  'Carveddarksignbed',
  'Carvedfasciaglyphs',
  'Litfasciaglyphs',
  'MachinedbrassframeonChineseshopfascia',
  'Deepshopfrontglazingjambs',
  'Insetdarkshopdisplaybackground',
  'Projectingglazingsillandlintel',
  'Realrecesseddisplayshelfboard',
  'Displayapothecarybottlesandteatins',
  'Visiblebottlestoppers',
  'Tickshopclockrims',
  'Tickshopenamelclockdials',
  'Finethreedimensionalclockhands',
]);
const FINISHES = new Set([
  'Layeredtexturedupperstoreylimestonecourses',
  'Interlockingcornerquoinsandnarrowpilasters',
  'Styledoakfloorband',
  'Thinprojectingstoneshelfcourse',
]);

function authoredRole(node) {
  return node.name.replace(/[^\p{L}\p{N}]/gu, '').split('MainStreet')[1];
}

function copyPart(node) {
  const copy = node.clone(true);
  copy.matrixAutoUpdate = false;
  copy.matrix.copy(node.matrixWorld);
  copy.traverse(mesh => {
    if (mesh.isMesh) mesh.receiveShadow = true;
  });
  return copy;
}

function mount(parts, sourceAnchor, targetAnchor, angle, scale = [1, 1, 1]) {
  const root = new T.Group();
  root.matrix.compose(new T.Vector3(...targetAnchor),
    new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), angle),
    new T.Vector3(...scale));
  root.matrix.multiply(new T.Matrix4().makeTranslation(...sourceAnchor.map(value => -value)));
  root.matrixAutoUpdate = false;
  root.add(...parts);
  return root;
}

function clockFace(source, side, streetZ) {
  // The display contains eight clocks in one mesh per material. Keep the three
  // surfaces of the largest lower clock, including its original hands and rim.
  const clock = [];
  for (const object of source) {
    const copy = copyPart(object);
    copy.updateMatrixWorld(true);
    copy.traverse(mesh => {
      if (!mesh.isMesh) return;
      const geometry = mesh.geometry.clone();
      const pos = geometry.getAttribute('position');
      const index = geometry.index;
      const kept = [];
      const point = new T.Vector3();
      const inClock = vertex => {
        point.fromBufferAttribute(pos, vertex).applyMatrix4(mesh.matrixWorld);
        const x = side * (point.z - streetZ);
        return Math.abs(x - .34) <= .235 && Math.abs(point.y - 5.29) <= .235;
      };
      for (let i = 0; i < (index?.count ?? pos.count); i += 3) {
        const a = index ? index.getX(i) : i;
        const b = index ? index.getX(i + 1) : i + 1;
        const c = index ? index.getX(i + 2) : i + 2;
        if (inClock(a) && inClock(b) && inClock(c)) kept.push(a, b, c);
      }
      geometry.setIndex(kept);
      mesh.geometry = geometry.toNonIndexed();
      geometry.dispose();
    });
    clock.push(copy);
  }
  return clock;
}

export async function createShopfronts({ scene, load, registerUpdate }) {
  const boulevard = await load(BOULEVARD);
  boulevard.updateMatrixWorld(true);
  const shopfronts = new T.Group();
  shopfronts.name = 'S03 · 暮光大街转角橱窗';
  const lighted = [];
  const displayLights = [];
  for (const [side, direction, label] of [[-1, 'West', '修表行'], [1, 'East', '魔药铺']]) {
    const zone = direction + ' 1 — Main Street';
    const byRole = new Map();
    boulevard.traverse(node => {
      if (node.userData.construction_zone !== zone) return;
      const role = authoredRole(node);
      if (role) byRole.set(role, node);
    });
    const sideWall = byRole.get('Sidewallsbehinddressedhighstreetfront');
    const signs = ['Carvedfasciaglyphs', 'Litfasciaglyphs', 'Carveddarksignbed',
      'MachinedbrassframeonChineseshopfascia'];
    if (!sideWall || signs.some(role => !byRole.has(role))) {
      throw new Error('Missing authored display mesh for ' + label);
    }

    const bounds = new T.Box3().setFromObject(sideWall);
    const x = bounds.getCenter(new T.Vector3()).x;
    const southZ = bounds.max.z;
    const width = bounds.max.x - bounds.min.x;
    const angle = side * Math.PI / 2;
    const streetZ = -112;
    const frontX = side * 5.76;
    const display = [];
    const trim = [];
    for (const [role, node] of byRole) {
      if (SHOPPARTS.has(role)) {
        const part = copyPart(node);
        display.push(part);
        if (node.userData.season === 'night') {
          part.visible = false;
          part.traverse(mesh => {
            if (!mesh.isMesh) return;
            mesh.material = mesh.material.clone();
            mesh.material.emissiveIntensity = 1.05;
          });
          lighted.push(part);
        }
      }
      if (FINISHES.has(role)) trim.push(copyPart(node));
    }
    const storefront = new T.Group();
    storefront.name = label;
    storefront.add(
      mount(display, [frontX, 4.064, streetZ], [x, 4.064, southZ + .034], angle, [1, 1.09, 1.08]),
      mount(trim, [frontX, 4.064, streetZ], [x, 4.064, southZ + .05], angle, [1, 1, (width - .15) / (side > 0 ? 7.49 : 7.04)])
    );
    if (side < 0) {
      const roles = ['Tickshopclockrims', 'Tickshopenamelclockdials', 'Finethreedimensionalclockhands'];
      if (roles.some(role => !byRole.has(role))) throw new Error('Missing authored clock details');
      const clock = mount(clockFace(roles.map(role => byRole.get(role)), side, streetZ),
        [frontX, 5.29, streetZ + side * .34], [x, 8.64, southZ + .078], angle, [1.04, 2.45, 2.45]);
      clock.name = '修表行 · 铜框立体挂钟';
      storefront.add(clock);
    }

    const light = new T.PointLight(side < 0 ? 0xffb977 : 0xcae39c, 0, 1.55, 2);
    light.position.set(x, 5.74, southZ + .76);
    storefront.add(light);
    displayLights.push(light);
    shopfronts.add(storefront);
  }
  scene.add(shopfronts);
  let last;
  registerUpdate((seconds, isNight) => {
    if (last === isNight) return;
    last = isNight;
    for (const node of lighted) node.visible = isNight;
    for (const light of displayLights) light.intensity = isNight ? 1.65 : 0;
  });
}




