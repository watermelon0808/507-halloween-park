import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createHarryAvatar } from './harry-avatar.js';
import { createHarryFirstPersonHands } from './harry-first-person.js';

const directory = new URL('../../assets/park/player-harry-nimbus-k/classroom-20261118/', import.meta.url);

async function readProfile(name) {
  const response = await fetch(new URL(name, directory));
  if (!response.ok) throw new Error(`人物资料载入失败：${name} (${response.status})`);
  return response.json();
}

// One authored resource set is shared by all guests. Each avatar constructor
// clones its skeleton, so another player's movement cannot change our pose.
export async function loadPlayerArt({ renderer } = {}) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [character, firstPerson, broom, profile, poseProfile, firstPersonProfile] = await Promise.all([
    loader.loadAsync(new URL('character.glb', directory).href),
    loader.loadAsync(new URL('first-person.glb', directory).href),
    loader.loadAsync(new URL('nimbus.glb', directory).href),
    readProfile('runtime-profile.json'),
    readProfile('pose-profile.json'),
    readProfile('first-person-profile.json'),
  ]);
  const materials = new Map();
  character.scene.traverse(node => {
    if (!node.isMesh) return;
    for (const material of [node.material].flat()) materials.set(material.name, material);
  });
  const discarded = new Set();
  firstPerson.scene.traverse(node => {
    if (!node.isMesh) return;
    const mapped = [node.material].flat().map(material => {
      const source = materials.get(material.name);
      if (!source) throw new Error(`第一人称材质缺失：${material.name}`);
      discarded.add(material);
      return source;
    });
    node.material = Array.isArray(node.material) ? mapped : mapped[0];
  });
  for (const material of discarded) material.dispose();
  const anisotropy = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() ?? 1);
  for (const model of [character.scene, firstPerson.scene, broom.scene]) model.traverse(node => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    for (const material of [node.material].flat()) for (const value of Object.values(material)) {
      if (value?.isTexture) value.anisotropy = anisotropy;
    }
  });
  const common = { broom: broom.scene, profile, poseProfile };
  return {
    create: options => createHarryAvatar({ ...common, ...options, character: character.scene }),
    createFirstPerson: camera => createHarryFirstPersonHands(camera, {
      ...common, character: firstPerson.scene, firstPersonProfile,
    }),
    prototype: character.scene,
    diagnostics: { character: 'Harry Potter', broom: 'Nimbus 2000', revision: '17c', fullAndFirstPersonMatched: true },
  };
}
