import { Box3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createFittings } from './character-fittings.js';
import { prepareLook } from './character-look.js';
import { fitCharacterRig } from './rig-fit.js';
import { createCharacterHair } from './character-hair.js';

const loader = new GLTFLoader();
const cached = new Map();

export function loadGameCharacter(profile) {
  const {base} = profile;
  if (!cached.has(base)) {
    const url=new URL('../02-角色/' + base + '.glb', import.meta.url);
    cached.set(base, Promise.all([loader.loadAsync(url.href),fetch(new URL(base+'-morph-report.json',url))
      .then(response=>response.ok?response.json():null).catch(()=>null)]).then(([{scene},report]) => {
      const {min, max} = new Box3().setFromObject(scene, true);
      return {scene, report, height: max.y - min.y, floor: min.y};
    }).catch(error => { cached.delete(base); throw error; }));
  }
  return cached.get(base).then(asset => ({...asset, configure(model, firstPerson) {
    const look = prepareLook(model);
    const hairstyle = firstPerson ? null : createCharacterHair(model,{castShadow:true});
    look.apply(profile);
    fitCharacterRig(model,profile.shape,asset.report?.boneOffsets);
    void hairstyle?.select(profile);
    const fittings = firstPerson ? null : createFittings(model);
    void fittings?.set(profile.accessory);
    return () => { hairstyle?.dispose(); fittings?.dispose(); look.dispose(); };
  }}));
}
