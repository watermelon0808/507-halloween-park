import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ZONES, ZONE_POOLS } from './seven-zone-layout.js';
import { getZoneTrainPose } from './world-zone-rules.js';
import { TRAIN_TRACK, TRAIN_PARTS, getTrainDistance, getTrainTrackPose } from './train-track.js';

// Models and roads are authored in Blender. This module only loads, batches,
// switches regions, animates authored ecology and exposes authored prop templates.
export function createSevenZoneWorld({ scene, renderer, loader = new GLTFLoader() } = {}) {
  const root = new THREE.Group(); root.name = 'seven-domain-worlds'; scene.add(root);
  const records = new Map(), pending = new Map(), templateCache = new Map();
  const definitions = { ...ZONES, ...ZONE_POOLS };
  let activeId = null, disposed = false;
  let trainRoot = null, ballObjects = null;
  const trainParts = [], drawbars = [], referencePosition = new THREE.Vector3(), referenceQ = new THREE.Quaternion(), inverseReferenceQ = new THREE.Quaternion();
  const partQ = new THREE.Quaternion(), inversePartQ = new THREE.Quaternion(), wheelQ = new THREE.Quaternion(), spinQ = new THREE.Quaternion();
  const working = new THREE.Vector3(), partPosition = new THREE.Vector3(), anchorA = new THREE.Vector3(), anchorB = new THREE.Vector3(), up = new THREE.Vector3(0,1,0), axleX = new THREE.Vector3(1,0,0);
  async function load(id) {
    if (records.has(id)) return records.get(id);
    if (pending.has(id)) return pending.get(id);
    const definition = definitions[id];
    if (!definition && id !== 'common') throw new Error(`Unknown authored zone: ${id}`);
    const promise = (async () => {
      const url = new URL(`../assets/park/zones/${id}.glb`, import.meta.url).href;
      const gltf = await loader.loadAsync(url), model = gltf.scene;
      const manifest = typeof model.userData.sevenZoneManifest === 'string' ? JSON.parse(model.userData.sevenZoneManifest) : model.userData.sevenZoneManifest;
      if (!manifest || manifest.id !== id) throw new Error(`Missing authored layout for ${id}`);
      const geometries = new Set(), materials = new Set(), textures = new Set(), glow = new Set(), occluders = [], floating = [], templates = new Map();
      model.traverse(object => {
        if (!object.isMesh) return;
        geometries.add(object.geometry);
        const materialList = [object.material].flat();
        object.castShadow = !materialList.some(m => m.transparent || /glow|leaves/i.test(m.name)); object.receiveShadow = true;
        for (const material of materialList) {
          materials.add(material);
          if (material.emissive?.getHex()) glow.add(material);
          for (const value of Object.values(material)) if (value?.isTexture) {
            textures.add(value); value.anisotropy = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() || 1);
          }
          const source = gltf.parser?.json?.materials?.find(m => m.name === material.name);
          for (const [slot, expected] of [['map', source?.pbrMetallicRoughness?.baseColorTexture], ['normalMap', source?.normalTexture], ['roughnessMap', source?.pbrMetallicRoughness?.metallicRoughnessTexture]]) {
            if (expected && !(material[slot]?.image?.width > 0 && material[slot]?.image?.height > 0)) throw new Error(`Undecoded ${id} PBR image: ${material.name}/${slot}`);
          }
        }
        if (object.userData.runtime_template) {
          const name = object.userData.runtime_template, list = templates.get(name) || [];
          list.push(object); templates.set(name, list); object.visible = false;
        } else if (object.userData.float_amplitude) {
          floating.push({ object, baseY: object.position.y, amplitude: object.userData.float_amplitude, seed: object.userData.float_seed || 0 });
        } else if (materialList.some(m => /stone|trim|roof|glass/i.test(m.name))) occluders.push(object);
        object.updateMatrix(); object.matrixAutoUpdate = !!object.userData.float_amplitude;
      });
      model.name = `authored-zone-${id}`; model.visible = id === activeId || id === 'common';
      if (disposed) { geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); textures.forEach(t => t.dispose()); throw new Error('Zone loader disposed'); }
      root.add(model);
      let released = false;
      const record = { id, root: model, manifest, colliders: manifest.colliders || [], cameraOccluders: occluders, lightMarkers: manifest.lightMarkers || [], templates,
        update(time, night) {
          glow.forEach(material => { material.emissiveIntensity = .15 + Math.max(0, Math.min(1, night)) * 2.1; });
          for (const f of floating) { f.object.position.y = f.baseY + Math.sin(time * .8 + f.seed) * f.amplitude; f.object.updateMatrix(); }
        },
        dispose() {
          if (released) return; released = true; model.removeFromParent();
          geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); textures.forEach(t => t.dispose()); model.clear();
        },
      };
      records.set(id, record); return record;
    })().finally(() => pending.delete(id));
    pending.set(id, promise); return promise;
  }
  function setActive(id) {
    activeId = id;
    for (const [key, record] of records) record.root.visible = key === id || key === 'common';
    return id ? load(id) : Promise.resolve(null);
  }
  function getTemplate(name) {
    if (name === 'train') return ensureTrainRig()?.clone(true) || null;
    if (!templateCache.has(name)) {
      const matches = [];
      for (const record of records.values()) for (const [key, objects] of record.templates) if (key === name || key.startsWith(name + '-')) matches.push(...objects);
      if (!matches.length) return null;
      const group = new THREE.Group(); group.name = `authored-template-${name}`;
      for (const object of matches) { const clone = object.clone(); clone.visible = true; group.add(clone); }
      group.updateMatrixWorld(true);
      const declaredOrigin = matches.find(object => Array.isArray(object.userData.template_origin))?.userData.template_origin;
      const bounds = new THREE.Box3().setFromObject(group), center = declaredOrigin ? new THREE.Vector3(...declaredOrigin) : bounds.getCenter(new THREE.Vector3());
      for (const child of group.children) { child.position.sub(center); child.updateMatrix(); }
      group.userData.authoredTemplate = name; templateCache.set(name, group);
    }
    return templateCache.get(name).clone(true);
  }
  function ensureTrainRig() {
    if (trainRoot) return trainRoot;
    if (!records.has('common')) return null;
    const groups = TRAIN_PARTS.map(part => getTemplate(`train-${part.id}`));
    if (groups.some(group => !group)) return null;
    trainRoot = new THREE.Group(); trainRoot.name = 'authored-articulated-train';
    for (let i=0;i<TRAIN_PARTS.length;i++) {
      const definition=TRAIN_PARTS[i],group=groups[i],wheels=[];
      group.name=`authored-train-${definition.id}`;group.userData.trainPart=definition.id;group.position.z=definition.centerZ;
      group.traverse(object=>{if(object.userData.train_wheel)wheels.push({object,frame:{position:{}}});});
      trainRoot.add(group);trainParts.push({definition,group,wheels,frame:{position:{}}});
    }
    for(let i=0;i<2;i++){const group=getTemplate('train-coupler');if(group){trainRoot.add(group);drawbars.push(group);}}
    return trainRoot;
  }
  function updateTrain(progress) {
    const model=ensureTrainRig();if(!model)return null;
    progress=Number.isFinite(progress)?Math.max(0,Math.min(1,progress)):0;
    const distance=getTrainDistance(progress),reference=getZoneTrainPose(progress);
    spinQ.setFromAxisAngle(axleX,-distance/TRAIN_TRACK.wheelRadius);
    referencePosition.set(reference.position.x,reference.position.y,reference.position.z);referenceQ.setFromAxisAngle(up,reference.yaw);inverseReferenceQ.copy(referenceQ).invert();
    model.position.copy(referencePosition);model.quaternion.copy(referenceQ);
    for(const part of trainParts){
      const frame=getTrainTrackPose(distance-part.definition.centerZ,part.frame),p=frame.position;
      partQ.setFromAxisAngle(up,frame.yaw);inversePartQ.copy(partQ).invert();partPosition.set(p.x,p.y,p.z);
      part.group.position.set(p.x,p.y,p.z).sub(referencePosition).applyQuaternion(inverseReferenceQ);
      part.group.quaternion.copy(inverseReferenceQ).multiply(partQ);part.group.updateMatrix();
      for(const wheel of part.wheels){
        const object=wheel.object,f=getTrainTrackPose(distance-part.definition.centerZ-object.userData.train_axle_z,wheel.frame),side=object.userData.train_side;
        working.set(f.position.x+Math.cos(f.yaw)*side*TRAIN_TRACK.halfGauge,f.position.y+TRAIN_TRACK.railTop+TRAIN_TRACK.wheelRadius,f.position.z-Math.sin(f.yaw)*side*TRAIN_TRACK.halfGauge);
        object.position.copy(working).sub(partPosition).applyQuaternion(inversePartQ);
        wheelQ.setFromAxisAngle(up,f.yaw);
        // Local X is the axle; yaw follows its own bogie sample on the rails.
        object.quaternion.copy(inversePartQ).multiply(wheelQ).multiply(spinQ);object.updateMatrix();
        object.userData.trainSpin=-distance/TRAIN_TRACK.wheelRadius;
      }
    }
    for(let i=0;i<drawbars.length;i++){
      const a=trainParts[i],b=trainParts[i+1];
      partQ.setFromAxisAngle(up,a.frame.yaw);anchorA.set(0,.35,i===0?4.1:3.45).applyQuaternion(partQ).add(working.set(a.frame.position.x,a.frame.position.y,a.frame.position.z));
      partQ.setFromAxisAngle(up,b.frame.yaw);anchorB.set(0,.35,-3.45).applyQuaternion(partQ).add(working.set(b.frame.position.x,b.frame.position.y,b.frame.position.z));
      const yaw=Math.atan2(anchorB.x-anchorA.x,anchorB.z-anchorA.z),length=anchorA.distanceTo(anchorB),bar=drawbars[i];
      bar.position.copy(anchorA).add(anchorB).multiplyScalar(.5).sub(referencePosition).applyQuaternion(inverseReferenceQ);
      bar.quaternion.copy(inverseReferenceQ).multiply(partQ.setFromAxisAngle(up,yaw));bar.scale.z=length;bar.updateMatrix();
    }
    model.updateMatrixWorld(true);return model;
  }
  function getTrainSeatPose(index,progress,out={}) {
    const seat=records.get('common')?.manifest.trainSeats?.[index];if(!seat)return null;
    const part=TRAIN_PARTS.find(part=>part.id===seat.carId);if(!part)return null;
    const frame=getTrainTrackPose(getTrainDistance(progress)-part.centerZ),local=seat.localPosition;
    const c=Math.cos(frame.yaw),s=Math.sin(frame.yaw);
    (out.position ||= new THREE.Vector3()).set(frame.position.x+local.x*c+local.z*s,frame.position.y+local.y,frame.position.z-local.x*s+local.z*c);
    out.yaw=frame.yaw+seat.yaw;(out.quaternion ||= new THREE.Quaternion()).setFromAxisAngle(up,out.yaw);(out.up ||= new THREE.Vector3()).copy(up);out.carId=part.id;
    (out.carPosition ||= new THREE.Vector3()).set(frame.position.x,frame.position.y,frame.position.z);
    (out.carQuaternion ||= new THREE.Quaternion()).setFromAxisAngle(up,frame.yaw);
    return out;
  }
  return { root, records, load, setActive, getTemplate, get: id => records.get(id), loadCommon: () => load('common'),
    get hub() { return records.get('common')?.root || null; },
    get trainRoot() { return ensureTrainRig(); }, updateTrain, getTrainSeatPose,
    get trainSeats() { return records.get('common')?.manifest.trainSeats || []; },
    getBallObjects() { if (!ballObjects) { const quaffle = getTemplate('quaffle'), snitch = getTemplate('snitch'); if (quaffle && snitch) ballObjects = { quaffle, snitch }; } return ballObjects; },
    update(time, night = 0) { for (const [id, record] of records) if (id === activeId || id === 'common') record.update(time, night); },
    dispose() { if (disposed) return; disposed = true; trainRoot?.removeFromParent(); ballObjects?.quaffle.removeFromParent(); ballObjects?.snitch.removeFromParent(); for (const record of records.values()) record.dispose(); records.clear(); templateCache.clear(); root.removeFromParent(); },
  };
}

export async function loadSevenZoneWorld(options) { return createSevenZoneWorld(options); }
