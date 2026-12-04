import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {openCarouselStreetKerb} from './main-park-paths-view.js';

// Surveyed, metre-space assets: the GLB is authored in game coordinates, so the
// scene places it at the origin and relies on the layout record for everything
// the player stands on or bumps into.
async function loadAuthored(scene, asset, stage, name, prepare) {
  const gltf = await new GLTFLoader().loadAsync(asset.url);
  const root = gltf.scene;
  root.name = name;
  prepare?.(root);
  root.traverse(node => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
  });
  await stage?.compileAsync?.(root, stage.camera, scene);
  scene.add(root);
  return root;
}

// Lantern panes were authored hot (emissive 3.2) for the standalone asset preview.
// In the game, with bloom at night, the gate lantern within 20 m blows out to white
// and washes the tower face behind it. Clamp the panes once, at load, so the glow
// still reads without clipping.
const LANTERN_EMISSIVE_CAP = 1.15;

export function calmWallLanterns(object) {
  let changed = 0;
  object.traverse(node => {
    if (!node.isMesh) return;
    for (const material of [node.material].flat()) {
      if (!material?.emissive || !(material.emissiveIntensity > LANTERN_EMISSIVE_CAP)) continue;
      material.emissiveIntensity = LANTERN_EMISSIVE_CAP;
      changed++;
    }
  });
  return changed;
}

export function loadMainParkWall(scene, wall, stage) {
  // The entrance front plus any plain perimeter runs recorded alongside it.
  const runs = (wall.runs || []).map(run => loadAuthored(scene, run, stage, `main-park-wall-${run.id}`));
  return Promise.all([loadAuthored(scene, wall, stage, 'main-park-wall'), ...runs]).then(loaded => {
    for (const root of loaded) if (root) calmWallLanterns(root);
    return loaded;
  });
}

// The forum is the paved circle and the six card tables around the throne.
export function loadMainParkForum(scene, forum, stage) {
  return loadAuthored(scene, forum, stage, 'main-park-forum');
}

export function loadMainParkShopDressing(scene, dressing, stage) {
  return loadAuthored(scene, dressing, stage, 'main-park-shop-dressing');
}

export function loadMainParkStreet(scene, street, stage) {
  return loadAuthored(scene, street, stage, 'main-park-street', street.openCarouselAccess ? openCarouselStreetKerb : undefined);
}

// The shore revetment is a thin stone skin over the lake bank; it carries no
// collision, so it only needs to be drawn.
export function loadMainParkShore(scene, shore, stage) {
  return loadAuthored(scene, shore, stage, 'main-park-shore');
}
