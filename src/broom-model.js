import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// A single resource set serves every rider, including avatars recreated on reconnect.
let resources;
let authoredParts=null,authoredLoad;
const broomInstances=new Set();
function applyAuthored(group){
  if(!authoredParts)return;
  for(const child of [...group.children])if(child.isMesh||child.userData.authoredBroom)group.remove(child);
  for(const part of authoredParts){const copy=part.clone(true);copy.userData.authoredBroom=true;group.add(copy);}
  group.userData.authoring='Blender';
}

export function loadBroomArt({renderer}={}){
  if(authoredLoad)return authoredLoad;
  authoredLoad=new GLTFLoader().loadAsync(new URL('../assets/park/broom-v1.glb',import.meta.url).href).then(gltf=>{
    const model=gltf.scene.getObjectByName('BROOM_MODEL');
    if(!model)throw new Error('Blender broom root is missing');
    const parts=[...model.children].filter(child=>child.isMesh);
    if(parts.length!==3)throw new Error('Blender broom requires three material meshes');
    if(parts.some(part=>[part.material].flat().some(material=>['map','normalMap','roughnessMap','metalnessMap'].some(slot=>!material[slot]?.image?.width))))throw new Error('Blender broom PBR images did not decode');
    authoredParts=parts;
    for(const part of authoredParts){part.castShadow=true;part.receiveShadow=true;for(const mat of [part.material].flat())for(const value of Object.values(mat))if(value?.isTexture)value.anisotropy=Math.min(8,renderer?.capabilities?.getMaxAnisotropy?.()??1);}
    for(const weak of broomInstances){const instance=weak.deref();if(instance)applyAuthored(instance);else broomInstances.delete(weak);}
    return {source:'assets/production/broom-v1/broom-v1.blend',loaded:true};
  }).catch(error=>{authoredLoad=null;throw error;});
  return authoredLoad;
}

function beam(from, to, radius, segments = 7) {
  const direction = to.clone().sub(from);
  const geometry = new THREE.CylinderGeometry(radius, radius * 0.92, direction.length(), segments);
  const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  geometry.applyQuaternion(rotation);
  geometry.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
  return geometry;
}

function merged(parts) {
  const geometry = mergeGeometries(parts);
  geometry.computeBoundingSphere();
  parts.forEach(part => part.dispose());
  return geometry;
}

function sharedResources() {
  if (resources) return resources;
  const wood = merged([
    beam(new THREE.Vector3(0, 0, 0.98), new THREE.Vector3(0, 0, -0.72), 0.035),
    beam(new THREE.Vector3(0, 0, -0.72), new THREE.Vector3(0, 0.08, -1.26), 0.032),
    beam(new THREE.Vector3(0, 0.08, -1.26), new THREE.Vector3(0, 0.17, -1.54), 0.028),
  ]);
  const bands = merged([
    new THREE.TorusGeometry(0.075, 0.018, 5, 12).translate(0, 0, 0.84),
    new THREE.TorusGeometry(0.1, 0.018, 5, 12).translate(0, -0.008, 1.02),
    new THREE.SphereGeometry(0.04, 7, 5).translate(0, 0.17, -1.54),
  ]);
  const strawParts = [];
  for (let index = 0; index < 18; index++) {
    const angle = index / 18 * Math.PI * 2;
    const spread = 0.22 + index % 3 * 0.04;
    const end = new THREE.Vector3(Math.cos(angle) * spread, Math.sin(angle) * spread * 0.64 - 0.05, 1.64 + index % 4 * 0.055);
    strawParts.push(beam(new THREE.Vector3(Math.cos(angle) * 0.045, Math.sin(angle) * 0.045, 0.86), end, 0.035, 4));
  }
  const straw = merged(strawParts);
  resources = {
    wood, bands, straw,
    woodMaterial: new THREE.MeshStandardMaterial({ color: 0x805538, roughness: 0.76 }),
    bandMaterial: new THREE.MeshStandardMaterial({ color: 0xb99c63, roughness: 0.46, metalness: 0.55 }),
    strawMaterial: new THREE.MeshStandardMaterial({ color: 0xcaaa63, roughness: 0.94 }),
  };
  return resources;
}

export function createBroomModel() {
  const r = sharedResources();
  const group = new THREE.Group();
  group.name = 'skeleton-broom';
  for (const [name, geometry, material] of [
    ['broom-wooden-shaft', r.wood, r.woodMaterial],
    ['broom-bindings', r.bands, r.bandMaterial],
    ['broom-bristle-tail', r.straw, r.strawMaterial],
  ]) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = true;
    group.add(mesh);
  }
  for (const [name, x, y, z] of [
    ['broom-front-handle', 0, 0.13, -1.4],
    ['broom-grip-left', 0, 0.035, -0.34],
    ['broom-grip-right', 0, 0.035, -0.50],
  ]) {
    const marker = new THREE.Object3D();
    marker.name = name; marker.position.set(x, y, z); group.add(marker);
  }
  group.userData.gripLayout='longitudinal-v2';
  broomInstances.add(new WeakRef(group));applyAuthored(group);
  return group;
}
