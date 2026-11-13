import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createSevenZoneWorld } from '../src/seven-zone-world.js';
import { ZONES, ZONE_POOLS, COMMON_PORTALS, COMMON_COLLIDERS, getZoneColliders } from '../src/seven-zone-layout.js';
import { WORLD_ZONE_MISSIONS, ZONE_GAMEPLAY, MINECART_PATH, resolveWorldZoneStep } from '../src/world-zone-rules.js';
import {sampleActionPath} from '../src/action-rules.js';
import { getZoneTrainPose } from '../src/world-zone-rules.js';
import { TRAIN_TRACK, TRAIN_PARTS, getTrainDistance, getTrainTrackPose } from '../src/train-track.js';

const all = { ...ZONES, ...ZONE_POOLS }, cache = new Map();
async function asset(id) {
  if (cache.has(id)) return cache.get(id);
  const bytes = await readFile(new URL(`../assets/park/zones/${id}.glb`, import.meta.url));
  const length = bytes.readUInt32LE(12), original = JSON.parse(bytes.subarray(20, 20 + length));
  const json = structuredClone(original);
  const remove = value => { if (!value || typeof value !== 'object') return; for (const key of Object.keys(value)) if (key.endsWith('Texture')) delete value[key]; else remove(value[key]); };
  json.materials.forEach(remove); json.images = []; json.textures = [];
  json.buffers[0].uri = `data:application/octet-stream;base64,${bytes.subarray(length + 28).toString('base64')}`;
  globalThis.ProgressEvent ??= class { constructor(type, values) { Object.assign(this, { type }, values); } };
  const gltf = await new GLTFLoader().parseAsync(JSON.stringify(json), '');
  const result = { gltf, original, bytes: bytes.length, manifest: JSON.parse(original.scenes[0].extras.sevenZoneManifest) };
  cache.set(id, result); return result;
}
const blocked = (p, boxes) => boxes.filter(b => p.x > b.minX-.32 && p.x < b.maxX+.32 && p.z > b.minZ-.32 && p.z < b.maxZ+.32 && p.y < b.maxY && p.y+1.8 > b.minY);

test('V2 has nine distinct structural vocabularies and all authored gameplay templates with honest pivots',async()=>{
  const vocabularies=new Set(),templates=new Map();
  for(const[id,zone]of Object.entries(all)){
    const{gltf}=await asset(id);vocabularies.add(zone.buildings.map(h=>h.architecture).join('|'));
    gltf.scene.traverse(object=>{const name=object.userData.runtime_template;if(!name)return;const list=templates.get(name)||[];list.push(object);templates.set(name,list);if(name.startsWith('mission-'))assert.deepEqual(object.userData.template_origin,[0,0,0]);});
  }
  assert.equal(vocabularies.size,9,'independent architecture programs, rather than recolored generic halls');
  for(const def of Object.values(ZONE_GAMEPLAY)){
    for(const target of [...def.targets,...def.hazards||[]])if(target.template)assert.ok(templates.has(target.template),target.template);
    if(def.beast)assert.ok(templates.has(def.beast.template));
  }
  assert.ok(templates.has('mission-danger-ring'));
  const ring=new THREE.Group();for(const object of templates.get('mission-flight-ring'))ring.add(object.clone());ring.updateMatrixWorld(true);
  for(const angle of[0,.7,1.4,2.4,3.7,5.2]){
    const p=new THREE.Vector3(Math.cos(angle)*3.14,Math.sin(angle)*3.14,2);
    assert.equal(new THREE.Raycaster(p,new THREE.Vector3(0,0,-1),0,4).intersectObject(ring,true).length,0,'authored gate bore remains clear within radius3.14');
  }
  const cart=new THREE.Group();for(const object of templates.get('mission-minecart'))cart.add(object.clone());cart.updateMatrixWorld(true);
  assert.equal(new THREE.Raycaster(new THREE.Vector3(0,1.86,-.25),new THREE.Vector3(0,0,-1),0,3).intersectObject(cart,true).length,0,'cart eye line open at floor .26 +1.6');
  for(const x of[-.22,0,.22]){
    const hit=new THREE.Raycaster(new THREE.Vector3(x,1.46,-.36),new THREE.Vector3(0,-1,0),0,.2).intersectObject(cart,true)[0];
    assert.ok(hit&&Math.abs(hit.point.y-1.38)<.006,'the actual Blender handrail crosses both closed hand targets at cart floor .26 + hand height 1.1');
  }
  const wheels=cart.children.filter(o=>o.userData.mission_part==='wheel');assert.equal(wheels.length,4);
  for(const wheel of wheels){assert.equal(wheel.userData.wheel_radius,.3);assert.ok(Math.abs(wheel.position.y-.47)<1e-5);const b=new THREE.Box3().setFromObject(wheel);assert.ok(Math.abs(b.min.y-.17)<1e-5,'wheel tread contacts rail top .17');assert.ok(b.max.x-b.min.x<.2,'wheel axle is localX');}
  const handles=templates.get('mission-valve').filter(o=>o.userData.mission_part==='valve-handle');assert.equal(handles.length,7);
  for(const handle of handles)assert.ok(handle.position.distanceTo(new THREE.Vector3(0,1.65,0))<1e-5,'wheel and spokes preserve the common rotation pivot');
  const legs=templates.get('mission-beast').filter(o=>o.userData.mission_part==='beast-leg');assert.equal(legs.length,8,'four paired authored leg/hoof mechanisms');assert.equal(new Set(legs.map(o=>o.userData.gait_phase)).size,2);
  for(let i=0;i<=512;i++)assert.equal(blocked(sampleActionPath(MINECART_PATH,i/512),getZoneColliders('underground')).length,0,'minecart follows the genuinely clear authority spline');
});

test('nine authored districts have embedded UV/PBR and geometry/layout contracts without preview rigs', async () => {
  for (const [id, zone] of Object.entries(all)) {
    const { gltf, original, manifest, bytes } = await asset(id);
    assert.equal(manifest.id, id);
    if(manifest.generation===4){assert.equal(manifest.status,'export-verified');assert.equal(manifest.userApproved,false);assert.equal(manifest.artStatus,'authored-functional-derivative-under-review');}
    else assert.equal(manifest.status, 'authored-v2-under-review');
    assert.deepEqual(manifest.colliders, getZoneColliders(id), `${id} collision source drift`);
    assert.deepEqual(manifest.activitySpots, zone.activitySpots);
    assert.ok(zone.buildings.length >= 5 && zone.paths.length >= 3);
    assert.ok(bytes < (id==='anime'?40_000_000:id==='forest'&&manifest.generation===3?32_000_000:24_000_000) && original.meshes.length < 400, `${id} authored runtime budget`);
    if(id==='anime')assert.ok(zone.buildings.length>=25,'a built street canyon and background blocks, beyond the original five pavilions');
    assert.ok(original.images.length >= 10 && original.images.every(image => Number.isInteger(image.bufferView)));
    assert.ok(!original.cameras?.length && !original.extensions?.KHR_lights_punctual);
    assert.ok(!original.nodes.some(node => /PREVIEW_|SOURCE_EDITABLE/.test(node.name || '')));
    gltf.scene.traverse(object => {
      if (!object.isMesh) return;
      const position = object.geometry.attributes.position, uv = object.geometry.attributes.uv;
      assert.ok(uv && uv.count === position.count, `${id} real exported UV`);
      for (const value of position.array) assert.ok(Number.isFinite(value));
    });
  }
});

test('three walk routes, door approaches, hosts and real mission points remain clear in all nine layouts', () => {
  for (const [id, zone] of Object.entries(all)) {
    const boxes = getZoneColliders(id);
    const points = [zone.spawn, zone.host.position, ...WORLD_ZONE_MISSIONS[id].targets.map(t => t.position)];
    for (const path of zone.paths) for (let i = 1; i < path.points.length; i++) {
      const a = path.points[i-1], b = path.points[i], count = Math.ceil(Math.hypot(a.x-b.x,a.z-b.z));
      for (let j = 0; j <= count; j++) { const t = count ? j/count : 0; points.push({ x: a.x+(b.x-a.x)*t, y: zone.floor, z: a.z+(b.z-a.z)*t }); }
    }
    for (const h of zone.buildings) points.push(h.position, { ...h.position, z: h.position.z+h.depth/2+.1 });
    for (const p of points) assert.equal(blocked(p, boxes).length, 0, `${id} blocked ${JSON.stringify(p)} by ${blocked(p, boxes).map(b=>b.id)}`);
  }
  for (const p of COMMON_PORTALS) assert.ok(Math.abs(p.position.x) >= 25, 'portal must leave the existing main street clear');
});

test('actual authored front portals lead into rooms, with visible floors at each declared height', async () => {
  for (const [id, zone] of Object.entries(all)) {
    const { gltf } = await asset(id); gltf.scene.updateMatrixWorld(true);
    for (const h of zone.buildings) {
      const origin = new THREE.Vector3(h.position.x, zone.floor+1.65, h.position.z+h.depth/2+2);
      const entry = new THREE.Raycaster(origin, new THREE.Vector3(0,0,-1), 0, 5).intersectObject(gltf.scene, true);
      assert.equal(entry.length, 0, `${h.id} front door must be physically open: ${entry.map(hit=>`${hit.object.name}@${hit.distance.toFixed(2)}`).join(', ')}`);
      const floor = new THREE.Raycaster(new THREE.Vector3(h.position.x,zone.floor+1,h.position.z),new THREE.Vector3(0,-1,0),0,2).intersectObject(gltf.scene,true);
      assert.ok(floor.some(hit=>Math.abs(hit.point.y-zone.floor)<.05), `${h.id} visible interior floor`);
    }
  }
});

test('region switching and original prop templates preserve train origin, eight first-person views and disposal', async () => {
  // Fresh geometry instances because this test deliberately releases all resources.
  const scene = new THREE.Scene();
  const world = createSevenZoneWorld({ scene, loader: { loadAsync: async url => (await asset(url.split('/').at(-1).replace('.glb',''))).gltf } });
  const common = await world.load('common'); await world.setActive('academy');
  assert.equal(common.root.visible,true); assert.equal(world.get('academy').root.visible,true);
  const train = world.trainRoot; assert.ok(train && world.trainSeats.length===8);
  scene.add(train); train.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(train);
  assert.ok(bounds.min.z < -10 && bounds.max.z > 13, 'train remains at the declared path pivot, not recentered to its box');
  for (const seat of world.trainSeats) {
    const origin=new THREE.Vector3(seat.x,seat.y+1.6,seat.z), forward=new THREE.Vector3(-Math.sin(seat.yaw),0,-Math.cos(seat.yaw));
    assert.equal(new THREE.Raycaster(origin,forward,0,3).intersectObject(train,true).length,0,'train side-window eye line must be open');
  }
  const balls=world.getBallObjects(); assert.ok(balls?.quaffle && balls.snitch);
  const ballBox=new THREE.Box3().setFromObject(balls.quaffle); assert.ok(Math.abs(ballBox.getCenter(new THREE.Vector3()).length())<.01);
  const repeated=world.getTemplate('quaffle'); assert.equal(repeated.children[0].geometry,balls.quaffle.children[0].geometry);
  await world.setActive(null); assert.equal(world.get('academy').root.visible,false); assert.equal(common.root.visible,true);
  world.update(42,1); const refs=new Set(); for(const r of world.records.values())r.root.traverse(o=>{if(o.isMesh)refs.add(o.geometry);});
  let disposed=0;refs.forEach(g=>g.addEventListener('dispose',()=>disposed++));world.dispose();world.dispose();assert.equal(disposed,refs.size);assert.equal(world.root.parent,null);
});

test('shortened north station canopy and its attachments leave the dash booth roof separate', async()=>{
  // The preceding disposal test intentionally clears its loaded common scene.
  cache.delete('common');
  const {gltf,manifest}=await asset('common');gltf.scene.updateMatrixWorld(true);
  const roof=[],fixtures=[];
  gltf.scene.traverse(o=>{if(o.userData.structure_id==='public-station-canopy-roof')roof.push(o);if(o.userData.structure_id==='public-station-canopy-fixtures')fixtures.push(o);});
  assert.ok(roof.length&&fixtures.length);
  const bounds=new THREE.Box3();roof.forEach(o=>bounds.union(new THREE.Box3().setFromObject(o)));
  assert.ok(bounds.min.z>=-121.45&&bounds.max.z<=-116.55,JSON.stringify(bounds));
  assert.ok(bounds.min.x>=-16.5&&bounds.max.x<=10.5,'the long ridge follows the X-axis platform');
  assert.equal(manifest.publicStationCanopy.centerZ,-119);assert.equal(manifest.publicStationCanopy.platformAlong,'X');
  assert.equal(manifest.publicStationCanopy.width,26);assert.equal(manifest.publicStationCanopy.depth,4.5);
  for(const object of fixtures){const b=new THREE.Box3().setFromObject(object);assert.ok(b.max.z < -116.3&&b.min.z > -121.45,'roof attachments remain on the station side of the dash booth');}
  // Dash centre z-104, local width5.2 rotated by -90deg: north edge is -106.6.
  assert.ok(-106.6-bounds.max.z > 10,'real roofs must have a visible gap');
});

test('three authored train assemblies follow the actual rail mesh, keep wheel contact and carry all eight window poses',async()=>{
  cache.delete('common');const {gltf,manifest}=await asset('common');const scene=new THREE.Scene();
  const world=createSevenZoneWorld({scene,loader:{loadAsync:async()=>gltf}});const common=await world.load('common');
  assert.deepEqual(manifest.trainParts,TRAIN_PARTS);assert.deepEqual(manifest.trainTrack,TRAIN_TRACK);
  const train=world.trainRoot;scene.add(train);let articulation=0;
  for(const progress of [0,.22,.47,.73,.9,.97,1]){
    world.updateTrain(progress);scene.updateMatrixWorld(true);const reference=getZoneTrainPose(progress);
    assert.ok(train.position.distanceTo(new THREE.Vector3(reference.position.x,reference.position.y,reference.position.z))<1e-8,'reference station/path root is unchanged');
    const groups=train.children.filter(group=>group.userData.trainPart);assert.equal(groups.length,3);
    articulation=Math.max(articulation,groups[0].getWorldQuaternion(new THREE.Quaternion()).angleTo(groups[2].getWorldQuaternion(new THREE.Quaternion())));
    for(const group of groups){
      const part=TRAIN_PARTS.find(part=>part.id===group.userData.trainPart),frame=getTrainTrackPose(getTrainDistance(progress)-part.centerZ);
      assert.ok(group.getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(frame.position.x,frame.position.y,frame.position.z))<1e-7);
      group.traverse(wheel=>{if(!wheel.userData.train_wheel)return;const center=wheel.getWorldPosition(new THREE.Vector3());
        const railHits=new THREE.Raycaster(new THREE.Vector3(center.x,.9,center.z),new THREE.Vector3(0,-1,0),0,1.2).intersectObject(common.root,true);
        assert.ok(railHits.length&&railHits[0].point.y>.18,'each wheel is physically over an exported rail head');
        const box=new THREE.Box3().setFromObject(wheel,true);
        assert.ok(Math.abs(box.min.y-railHits[0].point.y)<.012,`rolling wheel must contact rail within 12mm: ${box.min.y}, ${railHits[0].point.y}`);
        const axle=getTrainTrackPose(getTrainDistance(progress)-part.centerZ-wheel.userData.train_axle_z),side=wheel.userData.train_side;
        const expected=new THREE.Vector3(axle.position.x+Math.cos(axle.yaw)*side*TRAIN_TRACK.halfGauge,TRAIN_TRACK.railTop+TRAIN_TRACK.wheelRadius,axle.position.z-Math.sin(axle.yaw)*side*TRAIN_TRACK.halfGauge);
        assert.ok(center.distanceTo(expected)<1e-7,'both wheel gauges follow their own curved-rail axle');
      });
    }
    for(let index=0;index<8;index++){
      const pose=world.getTrainSeatPose(index,progress),seat=world.trainSeats[index],group=groups.find(group=>group.userData.trainPart===pose.carId);
      const expected=group.localToWorld(new THREE.Vector3(seat.localPosition.x,.26,seat.localPosition.z));
      assert.ok(pose.position.distanceTo(expected)<1e-7);assert.ok(Math.abs(pose.quaternion.length()-1)<1e-8);assert.equal(pose.position.y,.26);
      const ray=new THREE.Raycaster(pose.position.clone().add(new THREE.Vector3(0,1.6,0)),new THREE.Vector3(0,0,-1).applyQuaternion(pose.quaternion),0,3);
      assert.equal(ray.intersectObject(group,true).length,0,'all eight real eye lines remain open on curves');
    }
  }
  assert.ok(articulation>.1,'curved-track vehicles must not remain one long rigid box');
  assert.ok(Math.abs(train.position.x-430)<1e-8&&Math.abs(train.position.z+338)<1e-8);
  world.updateTrain(0);scene.updateMatrixWorld(true);
  for(const group of train.children.filter(g=>g.userData.trainPart?.startsWith('coach'))){
    for(const z of [-.65,0,.65])for(const y of [.55,1.05,1.9]){
      const origin=group.localToWorld(new THREE.Vector3(-3,y,z)),q=group.getWorldQuaternion(new THREE.Quaternion());
      assert.equal(new THREE.Raycaster(origin,new THREE.Vector3(1,0,0).applyQuaternion(q),0,6).intersectObject(group,true).length,0,'centre doors have genuine 1.4m passages through both sides');
    }
    for(const [x,height]of[[-2.25,.13],[-1.85,.26],[0,.26]]){
      const origin=group.localToWorld(new THREE.Vector3(x,.8,0)),hit=new THREE.Raycaster(origin,new THREE.Vector3(0,-1,0),0,1).intersectObject(group,true)[0];
      assert.ok(hit&&Math.abs(hit.point.y-height)<.01,'two physical steps meet the unchanged foot-height floor');
    }
  }
  const beforeQuery=train.children.map(group=>group.matrixWorld.toArray());
  world.getTrainSeatPose(6,.73);
  assert.deepEqual(train.children.map(group=>group.matrixWorld.toArray()),beforeQuery,'querying a passenger pose cannot rewind or mutate the shared train rig');
  world.dispose();
});

test('public gateway and station roof collision boxes agree with authored roof surfaces without sealing the walking platform',async()=>{
  cache.delete('common');const {gltf,manifest}=await asset('common');gltf.scene.updateMatrixWorld(true);
  assert.deepEqual(manifest.colliders,COMMON_COLLIDERS);
  const probes=[...COMMON_PORTALS.map(portal=>portal.position),{x:3,y:0,z:-117.2}];
  for(const p of probes){
    assert.equal(blocked(p,COMMON_COLLIDERS).length,0,'normal ground-level use remains clear');
    assert.equal(blocked({...p,y:2.5},COMMON_COLLIDERS).length,0,'taking out the broom under an open gateway/platform remains possible');
    const surface=new THREE.Raycaster(new THREE.Vector3(p.x,12,p.z),new THREE.Vector3(0,-1,0),0,12).intersectObject(gltf.scene,true)[0];
    assert.ok(surface&&surface.point.y>4.8,'the collision refers to an actual overhead authored surface');
    assert.ok(blocked({...p,y:surface.point.y-1.6},COMMON_COLLIDERS).length,'a head raised into the real overhead surface is blocked');
  }
  assert.equal(COMMON_COLLIDERS.filter(box=>box.id.includes(':arch-roof-')).length,7*18);
  assert.ok(COMMON_COLLIDERS.filter(box=>box.id.startsWith('public-station:roof-')).every(box=>box.minY>4.9),'no station collision box fills the platform from ground to ceiling');
  assert.equal(blocked({x:-3,y:4.4,z:-119},COMMON_COLLIDERS).length,0,'air directly below the high ridge is not sealed by a flat invisible ceiling');
  const upward=new THREE.Raycaster(new THREE.Vector3(-3,4.4,-119),new THREE.Vector3(0,1,0),0,4).intersectObject(gltf.scene,true)[0];
  assert.ok(upward&&upward.point.y>6.8,'the actual canopy has thin sloping plates and no visible flat Y5 bottom');
});

test('shared underground rock vaults stop flying through rock while leaving open air below and between ribs',()=>{
  const move=(a,b)=>resolveWorldZoneStep(a,b,'fly');
  assert.equal(move({x:-520,y:-14.1,z:-31},{x:-520,y:-12,z:-31}).blocked,true,'head must not rise into the visible central rock rib');
  assert.equal(move({x:-520,y:-17,z:-31},{x:-520,y:-16,z:-31}).blocked,false,'the clear air below the arch remains usable');
  assert.equal(move({x:-520,y:-9,z:-14.5},{x:-520,y:-8,z:-14.5}).blocked,false,'the gap between two separate ribs is not a giant invisible ceiling');
  const ribs=getZoneColliders('underground').filter(b=>b.id.includes(':vault-rib-'));
  assert.equal(ribs.length,448);assert.ok(ribs.every(b=>b.minY>ZONES.underground.floor+12));
});
