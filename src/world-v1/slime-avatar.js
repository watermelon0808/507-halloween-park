import {AnimationMixer, Group, LoopOnce, Quaternion, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {loadModelWithRetry} from './asset-retry.js';
import {releasePreparedModelParser} from './model-lifetime.js';
import {isSlimeAvatar} from './slime-catalog.js';

const loader = new GLTFLoader();
const prototypes = new Map();
const motions = ['Idle', 'Hop', 'Air', 'Ride', 'Nod'];

function prototypeFor(character) {
  if (!isSlimeAvatar(character)) throw new Error('未知史莱姆角色');
  if (!prototypes.has(character)) {
    const url = new URL(`../../assets/world-v1/slime-cast/${character}.glb`, import.meta.url).href;
    const loading = loadModelWithRetry(loader, url).then(gltf => {
      if (motions.some(name => !gltf.animations.some(clip => clip.name === name))) {
        throw new Error('史莱姆模型动作不全：' + character);
      }
      releasePreparedModelParser(gltf);
      return gltf;
    }).catch(error => {
      prototypes.delete(character);
      throw error;
    });
    prototypes.set(character, loading);
  }
  return prototypes.get(character);
}

function createHandles(parent, height, forward, spread) {
  const hands = {};
  for (const [side, sign] of [['right', 1], ['left', -1]]) {
    const handle = new Group();
    handle.position.set(sign * spread, height, forward);
    parent.add(handle);
    hands[side] = handle;
  }
  return hands;
}

export function createSlimeAvatar(character) {
  const group = new Group();
  group.name = character;
  group.userData.eyeHeight = .79;
  group.userData.characterType = 'slime';
  const hands = createHandles(group, .49, -.29, .25);
  const ownedMaterials = new Set();
  const actions = new Map();
  let mixer, model, activeClip, nodToken, nodPlaying = false, disposed = false;

  function play(name) {
    if (activeClip === name) return;
    if (activeClip) actions.get(activeClip).fadeOut(.12);
    const next = actions.get(name);
    next.reset().setEffectiveWeight(1).fadeIn(.12).play();
    activeClip = name;
  }

  const wardrobeReady = prototypeFor(character).then(({scene, animations}) => {
    if (disposed) return;
    model = scene.clone(true);
    model.traverse(node => {
      if (!node.isMesh) return;
      node.material = node.material.clone();
      node.material.userData.wardrobeActorOwned = true;
      ownedMaterials.add(node.material);
      node.castShadow = node.receiveShadow = true;
    });
    group.add(model);
    mixer = new AnimationMixer(model);
    for (const clip of animations) actions.set(clip.name, mixer.clipAction(clip));
    actions.get('Nod').setLoop(LoopOnce, 1);
    mixer.addEventListener('finished', ({action}) => {
      if (action === actions.get('Nod')) nodPlaying = false;
    });
    actions.get('Idle').play();
    activeClip = 'Idle';
  });

  return {
    group, wardrobeReady,
    get activeClip() { return activeClip; },
    update(dt, {seated, broom, mode, grounded, moving, running, wave, action} = {}) {
      if (!mixer) return;
      const signal = action?.kind?.startsWith('npc-') ? action.id : wave ? 'wave' : null;
      if (signal && signal !== nodToken) nodPlaying = true;
      nodToken = signal;
      const clip = seated || broom ? 'Ride' : grounded === false || mode === 'swim' || mode === 'dive'
        ? 'Air' : moving ? 'Hop' : nodPlaying ? 'Nod' : 'Idle';
      if (clip !== 'Nod' && activeClip === 'Nod') nodPlaying = false;
      play(clip);
      actions.get('Hop').setEffectiveTimeScale(running ? 1.42 : 1.04);
      mixer.update(dt);
    },
    getHandPosition(side = 'right', out = new Vector3()) { return hands[side]?.getWorldPosition(out) ?? null; },
    getHandQuaternion(side = 'right', out = new Quaternion()) { return hands[side]?.getWorldQuaternion(out) ?? null; },
    getHandGrip() { return 0; },
    dispose() {
      disposed = true;
      mixer?.stopAllAction();
      if (model) mixer.uncacheRoot(model);
      for (const material of ownedMaterials) material.dispose();
      group.removeFromParent();
    },
  };
}

export function createSlimeFirstPerson(camera) {
  const group = new Group();
  const hands = createHandles(group, -.25, -.47, .22);
  camera.add(group);
  return {
    group,
    update() {},
    getHandPosition(side = 'right', out = new Vector3()) { return hands[side]?.getWorldPosition(out) ?? null; },
    getHandQuaternion(side = 'right', out = new Quaternion()) { return hands[side]?.getWorldQuaternion(out) ?? null; },
    getHandGrip() { return 0; },
    dispose() { group.removeFromParent(); },
  };
}
