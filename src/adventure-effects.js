import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createElementVolumeMaterial } from './element-shaders.js';

const TAU = Math.PI * 2;
const PARTICLES = 144;
const ARC_POINTS = 33;
const ARC_SEGMENTS = 72;
const SHELLS = 7;
const SPARKS = 80;
const MAX_EFFECTS = 40;

function hash(value) {
  let seed = 2166136261;
  const text = String(value);
  for (let i = 0; i < text.length; i++) seed = Math.imul(seed ^ text.charCodeAt(i), 16777619);
  return seed >>> 0;
}

function random(seed, index) {
  let n = Math.imul(seed ^ Math.imul(index + 1, 374761393), 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function remember(cache, id, limit) {
  cache.add(id);
  if (cache.size > limit) cache.delete(cache.values().next().value);
}

function dynamicGeometry(count, radius) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), radius);
  return geometry;
}

function createGlowTexture() {
  const size = 32;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (x + 0.5) / size * 2 - 1, dy = (y + 0.5) / size * 2 - 1;
    const falloff = Math.max(0, 1 - dx * dx - dy * dy);
    const offset = (y * size + x) * 4;
    pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = 255;
    pixels[offset + 3] = Math.round(255 * falloff ** 3);
  }
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const finiteVector = value => value && Number.isFinite(value.x) && Number.isFinite(value.y) && Number.isFinite(value.z);

export function createAdventureEffects(scene) {
  const root = new THREE.Group();
  root.name = 'adventure-effects';
  scene.add(root);
  const additive = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false };
  let cone = new THREE.ConeGeometry(1, 1, 16, 14, true).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
  let cylinder = new THREE.CylinderGeometry(1, .68, 1, 14, 20, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  let carrierPromise=null,fogGeometry=null;
  const mistSwaps=[];
  const fireMaterial = createElementVolumeMaterial('fire');
  const waterMaterial = createElementVolumeMaterial('water');
  const glowTexture = createGlowTexture();
  const particleMaterial = new THREE.PointsMaterial({ ...additive, vertexColors: true, map: glowTexture, alphaTest: 0.006, size: 0.13, opacity: 0.9 });
  const waterParticles = particleMaterial.clone(); waterParticles.size = .075;
  const lightningParticles = particleMaterial.clone(); lightningParticles.size = .028;
  const arcMaterial = new THREE.LineBasicMaterial({ ...additive, vertexColors: true, opacity: 0.95 });
  const fireworksMaterial = new THREE.PointsMaterial({ ...additive, vertexColors: true, map: glowTexture, alphaTest: 0.006, size: 0.3 });
  const fireworksGeometry = dynamicGeometry(SHELLS * SPARKS, 48);
  const fireworksPoints = new THREE.Points(fireworksGeometry, fireworksMaterial);
  fireworksPoints.name = 'lake-fireworks';
  fireworksPoints.position.set(0, 0, 7);
  fireworksPoints.visible = false;
  root.add(fireworksPoints);
  const shellData = new Float32Array(SHELLS * 7);
  const velocities = new Float32Array(SHELLS * SPARKS * 3);
  const seenCasts = new Set();
  const seenFireworks = new Set();
  const slots = [];
  const chargeSlots = [], impacts = [], seenImpacts = new Set();
  const hitPoints = new Map();
  const canceledActions = new Set();
  const aimVector = new THREE.Vector3();
  const forward = new THREE.Vector3(0, 0, 1);
  const color = new THREE.Color();
  let fireworks = null;
  let clock = -Infinity;
  let disposed = false;
  const elementRGB = element => element === 'fire' ? [1, .38, .035] : element === 'water' ? [.18, .78, 1] : [.65, .72, 1];

  function burstSlot(name, collection, count) {
    const geometry = dynamicGeometry(count, 12), group = new THREE.Group();
    const points = new THREE.Points(geometry, particleMaterial);
    group.name = name; group.visible = false; group.add(points); root.add(group);
    const slot = { group, geometry, active: false }; collection.push(slot); return slot;
  }

  function charge(actors, time) {
    if (disposed || !Number.isFinite(time)) return;
    for (const slot of chargeSlots) slot.touched = false;
    for (const actor of (actors || []).slice(0, 20)) {
      const action = actor.action;
      if (!action?.kind?.startsWith('element-') || time < action.startAt || time >= action.effectAt || !finiteVector(actor.position)) continue;
      const id = String(action.id || `${actor.id}:${action.startAt}`);
      if(canceledActions.has(id))continue;
      let slot = chargeSlots.find(s => s.id === id);
      if (!slot) slot = chargeSlots.find(s => !s.active) || (chargeSlots.length < 20 ? burstSlot('element-charge', chargeSlots, 80) : null);
      if (!slot) continue;
      slot.id = id; slot.touched = slot.active = slot.group.visible = true;
      slot.actorId = actor.id;
      slot.actionId = id;
      slot.group.position.copy(actor.position); slot.group.userData.actorId = actor.id;
      const p = Math.max(0, Math.min(1, (time - action.startAt) / (action.effectAt - action.startAt)));
      const c = elementRGB(action.element || action.kind.slice(8)), seed = hash(id);
      const position = slot.geometry.attributes.position, colors = slot.geometry.attributes.color;
      for (let i = 0; i < 80; i++) {
        const q = (i / 80 + time * .8) % 1, angle = i * 2.399 + time * 6;
        const radius = (.09 + (1 - q) * .32) * (.65 + p * .35);
        position.setXYZ(i, Math.cos(angle) * radius, Math.sin(angle) * radius, (random(seed, i) - .5) * radius * 1.3);
        const light = p * (.25 + q * .75);
        colors.setXYZ(i, c[0] * light, c[1] * light, c[2] * light);
      }
      position.needsUpdate = colors.needsUpdate = true;
    }
    for (const slot of chargeSlots) if (!slot.touched) slot.active = slot.group.visible = false;
  }

  function impact(event) {
    if (disposed || !event?.id || !finiteVector(event.position) || !Number.isFinite(event.startAt) || seenImpacts.has(String(event.id))) return false;
    if (event.startAt + .75 < clock) return false;
    remember(seenImpacts, String(event.id), 160);
    if(event.actionId != null && event.kind === 'hit') {
      hitPoints.set(String(event.actionId),{...event.position});
      if(hitPoints.size>160)hitPoints.delete(hitPoints.keys().next().value);
    }
    const slot = impacts.find(s => !s.active || s.startAt + .75 <= clock) || (impacts.length < 24 ? burstSlot('element-impact', impacts, 112) : impacts.reduce((a,b)=>a.startAt<b.startAt?a:b));
    slot.active = true; slot.startAt = event.startAt; slot.seed = hash(event.id);
    slot.color = elementRGB(event.element); slot.kind = event.kind;
    slot.group.position.copy(event.position); slot.group.visible = false;
    slot.group.userData.kind = event.kind || 'hit'; return true;
  }

  function animateImpacts(time) {
    for (const slot of impacts) {
      const age = time - slot.startAt;
      slot.group.visible = slot.active && age >= 0 && age < .75;
      if (age >= .75) slot.active = false;
      if (!slot.group.visible) continue;
      const positions = slot.geometry.attributes.position, colors = slot.geometry.attributes.color;
      const fade = (1 - age / .75) ** 1.5;
      for (let i = 0; i < 112; i++) {
        const a = random(slot.seed, i * 3) * TAU, h = random(slot.seed, i * 3 + 1) * 2 - 1;
        const radius = (1 - Math.exp(-age * 7)) * (.3 + random(slot.seed, i * 3 + 2) * .9), ring = Math.sqrt(1 - h * h);
        positions.setXYZ(i, Math.cos(a) * ring * radius, h * radius - age * age * .6, Math.sin(a) * ring * radius);
        const white = Math.max(0, 1 - age * 7) * .8;
        colors.setXYZ(i, (slot.color[0] + white) * fade, (slot.color[1] + white) * fade, (slot.color[2] + white) * fade);
      }
      positions.needsUpdate = colors.needsUpdate = true;
    }
  }

  function makeSlot() {
    const group = new THREE.Group();
    group.name = 'element-effect';
    group.visible = false;
    const beam = new THREE.Mesh(cone, fireMaterial);
    const particleGeometry = dynamicGeometry(PARTICLES, 10);
    const arcGeometry = dynamicGeometry(ARC_SEGMENTS * 2, 10);
    const particles = new THREE.Points(particleGeometry, particleMaterial);
    const arc = new THREE.LineSegments(arcGeometry, arcMaterial);
    group.add(beam, particles, arc);
    root.add(group);
    const slot = { group, beam, particles, arc, particleGeometry, arcGeometry, randoms: new Float32Array(PARTICLES * 3), direction: new THREE.Vector3(), aimSeq: -1, active: false, startAt: 0, until: 0, element: 'fire', seed: 0 };
    beam.onBeforeRender = () => {
      beam.material.uniforms.uTime.value = clock - slot.startAt;
      beam.material.uniforms.uFade.value = slot.fade || 0;
      beam.material.uniformsNeedUpdate = true;
    };
    slots.push(slot);
    return slot;
  }

  function setDirection(slot, direction) {
    if (!finiteVector(direction)) return false;
    const scale = Math.max(Math.abs(direction.x), Math.abs(direction.y), Math.abs(direction.z));
    if (!scale) return false;
    // Scale first so even very large/small finite input cannot make NaN normals.
    aimVector.set(direction.x / scale, direction.y / scale, direction.z / scale).normalize();
    if (slot.direction.distanceToSquared(aimVector) > 1e-12) hitPoints.delete(slot.actionId);
    slot.direction.copy(aimVector);
    slot.group.quaternion.setFromUnitVectors(forward, slot.direction);
    return true;
  }

  function aim(event) {
    if (disposed || !event || !['string', 'number'].includes(typeof event.actionId) || !String(event.actionId)
      || (event.seq !== undefined && (!Number.isSafeInteger(event.seq) || event.seq < 0))) return false;
    const id = String(event.actionId);
    const slot = slots.find(candidate => candidate.active && candidate.until > clock && candidate.actionId === id);
    if (!slot || (event.seq !== undefined && event.seq <= slot.aimSeq) || !setDirection(slot, event.direction)) return false;
    if (event.seq !== undefined) slot.aimSeq = event.seq;
    return true;
  }

  function cast(event) {
    if (disposed || !event || !['fire', 'water', 'lightning'].includes(event.element)
      || !['string', 'number'].includes(typeof event.id) || !String(event.id)
      || !finiteVector(event.position) || !finiteVector(event.direction)
      || !Number.isFinite(event.startAt) || !Number.isFinite(event.until)
      || event.until <= event.startAt || event.until <= clock || canceledActions.has(String(event.actionId ?? event.id))) return false;
    const id = String(event.id);
    if (seenCasts.has(id)) return false;
    remember(seenCasts, id, 160);
    let slot = slots.find(candidate => !candidate.active || candidate.until <= clock);
    if (!slot) slot = slots.length < MAX_EFFECTS ? makeSlot() : slots.reduce((a, b) => a.until < b.until ? a : b);
    slot.active = true;
    slot.startAt = event.startAt;
    slot.until = event.until;
    slot.element = event.element;
    slot.actorId = event.actorId ?? event.id;
    slot.actionId = String(event.actionId ?? id);
    slot.getOrigin = typeof event.getOrigin === 'function' ? event.getOrigin : null;
    slot.getDirection = typeof event.getDirection === 'function' ? event.getDirection : null;
    slot.aimSeq = -1;
    slot.direction.set(0, 0, 0);
    slot.seed = hash(id);
    slot.group.userData.id = id;
    slot.group.userData.element = event.element;
    slot.group.position.set(event.position.x, event.position.y, event.position.z);
    if (!setDirection(slot, event.direction)) setDirection(slot, { x: 0, y: 0, z: -1 });
    slot.group.visible = false;
    slot.beam.geometry = event.element === 'fire' ? cone : cylinder;
    slot.beam.material = event.element === 'fire' ? fireMaterial : waterMaterial;
    slot.beam.visible = event.element !== 'lightning';
    slot.arc.visible = event.element === 'lightning';
    slot.particles.material = event.element === 'water' ? waterParticles : event.element === 'lightning' ? lightningParticles : particleMaterial;
    for (let i = 0; i < slot.randoms.length; i++) slot.randoms[i] = random(slot.seed, i);
    return true;
  }

  function animateCast(slot, time) {
    if (!slot.active) return;
    const age = time - slot.startAt;
    if (time >= slot.until) { slot.active = false; slot.group.visible = false; slot.getOrigin = slot.getDirection = null; return; }
    slot.group.visible = age >= 0;
    if (age < 0) return;
    const hand = slot.getOrigin?.();
    if (finiteVector(hand)) slot.group.position.copy(hand);
    const direction = slot.getDirection?.();
    if (direction) setDirection(slot, direction);
    const fade = Math.min(1, age * 12, (slot.until - time) * 4);
    slot.fade = fade;
    const lightning = slot.element === 'lightning';
    const fire = slot.element === 'fire';
    const hit = hitPoints.get(slot.actionId);
    const length = hit ? Math.min(20,slot.group.position.distanceTo(aimVector.set(hit.x,hit.y,hit.z))) : lightning ? 8 : fire ? 5 : 6;
    const radius = fire ? 0.35 + Math.sin(age * 27) * 0.035 : 0.11;
    slot.beam.scale.set(radius * fade, radius * fade, length * Math.min(1, age * 6));
    const positions = slot.particleGeometry.attributes.position;
    const colors = slot.particleGeometry.attributes.color;
    for (let i = 0; i < PARTICLES; i++) {
      const r = i * 3;
      const q = (age * (fire ? 1.7 : 1.3) + slot.randoms[r]) % 1;
      const angle = slot.randoms[r + 1] * TAU + age * (fire ? 5 : 1);
      const spread = fire ? 0.025 + q * .39 : lightning ? .05 + q * .13 : .02 + q * .18;
      positions.setXYZ(i, Math.cos(angle) * spread, Math.sin(angle) * spread + (fire ? q * q * .4 : lightning ? 0 : -q * q * .5), q * length * Math.min(1, age * 12));
      const light = fade * (0.25 + (1 - q) * 0.75);
      colors.setXYZ(i, (fire ? 1 : lightning ? 0.65 : 0.12) * light, (fire ? 0.28 + (1 - q) * 0.45 : lightning ? 0.8 : 0.7) * light, (fire ? 0.025 : 1) * light);
    }
    positions.needsUpdate = colors.needsUpdate = true;
    if (lightning) {
      const arcPositions = slot.arcGeometry.attributes.position;
      const arcColors = slot.arcGeometry.attributes.color;
      const frame = Math.floor(age * 22);
      for (let i = 0; i < ARC_SEGMENTS; i++) {
        const branch = i >= ARC_POINTS - 1, branchId = Math.floor((i - ARC_POINTS + 1) / 10);
        for (let end = 0; end < 2; end++) {
          const step = branch ? (i - ARC_POINTS + 1) % 10 + end : i + end;
          const q = branch ? .25 + branchId * .15 + step * .012 : step / (ARC_POINTS - 1);
          const jitter = Math.sin(q * Math.PI) * .28;
          const x = (random(slot.seed ^ frame, Math.floor(q * 100) * 2) - .5) * jitter * 2;
          const y = (random(slot.seed ^ frame, Math.floor(q * 100) * 2 + 1) - .5) * jitter * 2;
          const flare = branch ? step / 10 : 0, angle = branchId * 2.4;
          arcPositions.setXYZ(i * 2 + end, x + Math.cos(angle) * flare * .65, y + Math.sin(angle) * flare * .65, q * length);
          arcColors.setXYZ(i * 2 + end, .72 * fade, .84 * fade, fade);
        }
      }
      arcPositions.needsUpdate = arcColors.needsUpdate = true;
    }
  }

  function startFireworks(event, time) {
    if (!event || !['string', 'number'].includes(typeof event.id) || !Number.isFinite(event.startAt)) return;
    const id = String(event.id);
    if (seenFireworks.has(id)) return;
    remember(seenFireworks, id, 16);
    const duration = Number.isFinite(event.duration) && event.duration > 0 ? Math.min(30, event.duration) : 18;
    if (event.startAt + duration <= time) return;
    fireworks = { id, startAt: event.startAt, duration };
    fireworksPoints.userData.eventId = id;
    const seed = hash(id);
    for (let g = 0; g < SHELLS; g++) {
      const offset = g * 7;
      shellData[offset] = (random(seed, g * 5) - 0.5) * 14;
      shellData[offset + 1] = 15 + random(seed, g * 5 + 1) * 13;
      shellData[offset + 2] = (random(seed, g * 5 + 2) - 0.5) * 10;
      shellData[offset + 3] = g * duration / 8.5;
      color.setHSL((g / SHELLS + random(seed, 79) * 0.4) % 1, 0.82, 0.62);
      shellData[offset + 4] = color.r;
      shellData[offset + 5] = color.g;
      shellData[offset + 6] = color.b;
      for (let i = 0; i < SPARKS; i++) {
        const index = (g * SPARKS + i) * 3;
        const y = random(seed, index + 200) * 2 - 1;
        const angle = random(seed, index + 201) * TAU;
        const ring = Math.sqrt(1 - y * y);
        const speed = 6 + random(seed, index + 202) * 5;
        velocities[index] = Math.cos(angle) * ring * speed;
        velocities[index + 1] = y * speed;
        velocities[index + 2] = Math.sin(angle) * ring * speed;
      }
    }
  }

  function animateFireworks(time) {
    if (!fireworks) return;
    const elapsed = time - fireworks.startAt;
    fireworksPoints.visible = elapsed >= 0 && elapsed < fireworks.duration;
    if (elapsed >= fireworks.duration) { fireworks = null; return; }
    if (elapsed < 0) return;
    const positions = fireworksGeometry.attributes.position;
    const colors = fireworksGeometry.attributes.color;
    for (let g = 0; g < SHELLS; g++) {
      const offset = g * 7;
      const age = elapsed - shellData[offset + 3];
      const explosion = age - 1.15;
      const expansion = explosion > 0 ? 1 - Math.exp(-explosion * 0.9) : 0;
      const fade = explosion > 0 ? Math.max(0, 1 - explosion / 3.5) : 0;
      for (let i = 0; i < SPARKS; i++) {
        const index = g * SPARKS + i;
        const velocity = index * 3;
        let brightness = 0;
        if (age >= 0 && explosion < 0) {
          const rise = Math.max(0, Math.min(1, (age - i * 0.016) / 1.15));
          positions.setXYZ(index, shellData[offset] * rise, 0.5 + (shellData[offset + 1] - 0.5) * rise, shellData[offset + 2] * rise);
          brightness = i < 12 ? (1 - i / 12) * 1.4 : 0;
        } else {
          positions.setXYZ(index, shellData[offset] + velocities[velocity] * expansion, shellData[offset + 1] + velocities[velocity + 1] * expansion - Math.max(0, explosion) ** 2 * 0.85, shellData[offset + 2] + velocities[velocity + 2] * expansion);
          brightness = age >= 0 ? fade * (0.7 + Math.sin(i * 3 + elapsed * 17) * 0.3) : 0;
        }
        colors.setXYZ(index, shellData[offset + 4] * brightness, shellData[offset + 5] * brightness, shellData[offset + 6] * brightness);
      }
    }
    positions.needsUpdate = colors.needsUpdate = true;
  }

  function update(dt, time, fireworksEvent) {
    if (disposed || !Number.isFinite(time)) return;
    clock = time;
    startFireworks(fireworksEvent, time);
    for (let i = 0; i < slots.length; i++) animateCast(slots[i], time);
    animateImpacts(time);
    animateFireworks(time);
  }

  function cancelActor(id,actionId){
    if(actionId != null)remember(canceledActions,String(actionId),160);
    for(const slot of [...slots,...chargeSlots])if(slot.actorId===id){slot.active=false;slot.group.visible=false;slot.getOrigin=slot.getDirection=null;if(slot.actionId){remember(canceledActions,slot.actionId,160);hitPoints.delete(slot.actionId);}}
  }
  function reset(){
    for(const slot of [...slots,...chargeSlots,...impacts]){slot.active=false;slot.group.visible=false;slot.getOrigin=slot.getDirection=null;}
    fireworks=null;fireworksPoints.visible=false;seenCasts.clear();seenFireworks.clear();seenImpacts.clear();hitPoints.clear();canceledActions.clear();
  }

  function loadArt(){
    if(carrierPromise)return carrierPromise;
    carrierPromise=new GLTFLoader().loadAsync(new URL('../assets/park/effect-carriers.glb',import.meta.url).href).then(asset=>{
      const get=name=>{
        const node=asset.scene.getObjectByName(name),geometry=node?.geometry;
        if(!node?.isMesh||!geometry?.attributes.normal||!geometry.attributes.uv||geometry.attributes.position.count<32)throw new Error(`Authored effect carrier is missing: ${name}`);
        return geometry.clone();
      };
      const fire=get('EFFECT_FIRE_VOLUME'),water=get('EFFECT_WATER_VOLUME'),fog=get('FOG_RIBBON');
      const oldCone=cone,oldCylinder=cylinder;cone=fire;cylinder=water;fogGeometry=fog;
      for(const slot of slots)slot.beam.geometry=slot.element==='fire'?cone:cylinder;
      scene.traverse(node=>{if(node.name==='festival-mist-bank'&&node.isMesh){mistSwaps.push({node,geometry:node.geometry,scale:node.scale.clone()});node.geometry=fog;node.scale.multiply(new THREE.Vector3(8,4.5,1));node.userData.carrierAuthoring='Blender';}});
      const geometries=new Set(),materials=new Set();asset.scene.traverse(node=>{if(node.isMesh){geometries.add(node.geometry);for(const material of[node.material].flat())materials.add(material);}});
      geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());asset.scene.clear();oldCone.dispose();oldCylinder.dispose();
      root.userData.carrierAuthoring='Blender';return{authoring:'Blender',source:'assets/production/effect-carriers-v1/editable.blend'};
    }).catch(error=>{carrierPromise=null;throw error;});return carrierPromise;
  }

  async function prewarm(renderer,camera) {
    if(disposed||!renderer?.compileAsync)return;
    if(!slots.length)for(const element of ['fire','water','lightning']){
      const slot=makeSlot();slot.element=element;
      slot.beam.geometry=element==='fire'?cone:cylinder;
      slot.beam.material=element==='fire'?fireMaterial:waterMaterial;
      slot.particles.material=element==='water'?waterParticles:element==='lightning'?lightningParticles:particleMaterial;
    }
    await renderer.compileAsync(root,camera,scene);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    root.removeFromParent();
    for (const slot of slots) { slot.particleGeometry.dispose(); slot.arcGeometry.dispose(); }
    for (const slot of [...chargeSlots, ...impacts]) slot.geometry.dispose();
    cone.dispose(); cylinder.dispose(); fireworksGeometry.dispose();
    mistSwaps.forEach(({node,geometry,scale})=>{node.geometry=geometry;node.scale.copy(scale);delete node.userData.carrierAuthoring;});mistSwaps.length=0;fogGeometry?.dispose();
    glowTexture.dispose();
    for (const material of [fireMaterial, waterMaterial, particleMaterial, waterParticles, lightningParticles, arcMaterial, fireworksMaterial]) material.dispose();
    slots.length = 0;
    chargeSlots.length = impacts.length = 0; seenImpacts.clear();
    hitPoints.clear();
    seenCasts.clear(); seenFireworks.clear();
    fireworks = null;
  }

  return { cast, aim, charge, impact, cancelActor, reset, loadArt, prewarm, update, dispose };
}
