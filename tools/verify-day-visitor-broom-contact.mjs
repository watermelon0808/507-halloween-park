import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DataTexture, DoubleSide, Matrix4, PerspectiveCamera, Quaternion, Ray, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { getTriangleHitPointInfo, MeshBVH } from '../src/world-v1/vendor/three-mesh-bvh-0.9.18/index.module.js';
import { createDayVisitor, loadDayVisitorPrototype } from '../src/world-v1/day-visitor-avatar.js';
import { dayVisitorBroomTransition } from '../src/world-v1/day-visitor-broom.js';

// Only image decoding is bypassed. The same mesh indices, animation sampler,
// skin matrices and transforms used by the game are exercised here.
async function readGeometry(file) {
  const bytes = await readFile(file);
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  const sourceEnd = 20 + bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, sourceEnd));
  for (const mesh of json.meshes) for (const primitive of mesh.primitives) delete primitive.material;
  for (const field of ['extensionsRequired', 'extensionsUsed', 'images', 'textures', 'materials']) delete json[field];
  const header = Buffer.from(JSON.stringify(json));
  const length = Math.ceil(header.length / 4) * 4;
  const rebuilt = Buffer.alloc(20 + length + bytes.length - sourceEnd, 0x20);
  bytes.copy(rebuilt, 0, 0, 20);
  rebuilt.writeUInt32LE(rebuilt.length, 8);
  rebuilt.writeUInt32LE(length, 12);
  header.copy(rebuilt, 20);
  bytes.copy(rebuilt, 20 + length, sourceEnd);
  const gltf = await new GLTFLoader().parseAsync(rebuilt.buffer, '');
  const map = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  gltf.scene.traverse(node => { if (node.isSkinnedMesh) node.material.map = map; });
  return gltf;
}

const [assetFile,...flags] = process.argv.slice(2);
const switchViews=flags.includes('--switch-views');
const airCasts=flags.includes('--flight-casts');
assert.ok(assetFile, 'Usage: node tools/verify-day-visitor-broom-contact.mjs <avatar.glb> [--measure] [--switch-views] [--flight-casts] [--dense]');
const character = loadDayVisitorPrototype(await readGeometry(assetFile));
assert.ok(character.authoredBroom, 'Missing the authored broom animation');
const realProp = (await readGeometry(new URL('../assets/park/broom-v1.glb', import.meta.url)))
  .scene.getObjectByName('BROOM_MODEL');
assert.ok(realProp, 'Missing runtime broom mesh');
const propParts = ['broom-wooden-shaft', 'broom-bindings'].map(name => {
  // The client attaches the authored part directly beneath its broom group.
  const source = realProp.children.find(child => child.name === name);
  assert.ok(source?.isMesh, 'Missing runtime broom part ' + name);
  source.updateMatrix();
  const geometry = source.geometry.clone().applyMatrix4(source.matrix);
  geometry.deleteAttribute('uv');
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox.clone().expandByScalar(.0001);
  return { name, geometry, bounds, tree: new MeshBVH(geometry) };
});

const view = new PerspectiveCamera(62, 16 / 9, .03, 100);
const players = [createDayVisitor(character), createDayVisitor(character, { camera: view })];
const hands = players.map(player => player.group.getObjectByName('VisitorArms'));
const skin = hands[0].geometry;
const indices = skin.getIndex();
const joints = skin.getAttribute('skinIndex'), weights = skin.getAttribute('skinWeight');
const distalJoint = /^(Hand_|WristSupport|Knu_|Index|Middle|Ring|Pinky|Thumb)/;
const boneNames = hands[0].skeleton.bones.map(bone => bone.name);
const distal = boneNames.map(name => distalJoint.test(name));
const samples = Array.from({ length: weights.count }, (_, n) =>
  [weights.getX(n), weights.getY(n), weights.getZ(n), weights.getW(n)].reduce((sum, weight, axis) =>
    sum + (distal[joints.getComponent(n, axis)] ? weight : 0), 0));
const faces = [], corners = new Set();
for (let i = 0; i < (indices?.count ?? weights.count); i += 3) {
  const face = [0, 1, 2].map(offset => indices?.getX(i + offset) ?? i + offset);
  if (!face.some(index => samples[index] > .15)) continue;
  faces.push(face);
  for (const index of face) corners.add(index);
}
assert.ok(faces.length > 100, 'Insufficient hand surface to verify');

const surfaces = hands.map(() => Array.from({ length: weights.count }, () => new Vector3()));
const local = new Matrix4(), delta = new Vector3(), middle = new Vector3(), deepest = new Vector3();
const hit = {}, triangle = { face: { normal: new Vector3() }, barycoord: new Vector3() };
const ray = new Ray(new Vector3(), new Vector3(.83, .45, .329).normalize());
const threshold = .0003;
const reports = ['third', 'first'].map(view => ({ view, visibleFrames: 0, penetrationFrames: 0, maxDepthMm: 0, worst: null, phases: {}, outliers: [] }));
const seam = { maxWristOffsetMm: 0, maxWristAngleDeg: 0, maxDistalSurfaceOffsetMm: 0 };
const fingerJoint = /^(Thumb|Index|Middle|Ring|Pinky)(Mid|Tip)?_[LR]$/;
const handLinks = hands.map(mesh => mesh.skeleton.bones.filter(bone => bone.name.startsWith('Hand_') || fingerJoint.test(bone.name))
  .map(bone => ({ bone, length: bone.position.length(), previous: bone.quaternion.clone() })));
const continuity = { maxLinkLengthChangeMm: 0, maxFingerStepDeg: 0 };
let wasVisible = false;
const rotation = new Quaternion();
const localWrists = [new Quaternion(), new Quaternion()];
const palms = [new Vector3(), new Vector3()];

function samplePlayer(viewIndex, time, action, phase) {
  const player = players[viewIndex], mesh = hands[viewIndex], points = surfaces[viewIndex];
  const prop = player.group.getObjectByName('skeleton-broom');
  const report = reports[viewIndex];
  if (!prop.visible || !player.group.visible) return false;
  report.visibleFrames++;
  player.group.updateWorldMatrix(true, false);
  player.group.updateMatrixWorld(true);
  local.copy(prop.matrixWorld).invert().multiply(mesh.matrixWorld);
  for (const index of corners) mesh.getVertexPosition(index, points[index]).applyMatrix4(local);

  let depth = 0, hitPart, hitVertices;
  for (const part of propParts) {
    function check(point, sourceVertices) {
      if (!part.bounds.containsPoint(point)) return;
      const closest = part.tree.closestPointToPoint(point, hit, 0, .035);
      if (!closest || closest.distance <= depth) return;
      getTriangleHitPointInfo(closest.point, part.geometry, closest.faceIndex, triangle);
      if (delta.subVectors(point, closest.point).dot(triangle.face.normal) >= 0) return;
      // At a decorative seam the closest triangle normal alone can report an
      // outside point as contained. Confirm that exits on both sides face out.
      ray.origin.copy(point);
      const forward = part.tree.raycastFirst(ray, DoubleSide);
      if (!forward || forward.face.normal.dot(ray.direction) <= 0) return;
      ray.direction.negate();
      const backward = part.tree.raycastFirst(ray, DoubleSide);
      const contained = backward?.face.normal.dot(ray.direction) > 0;
      ray.direction.negate();
      if (!contained) return;
      depth = closest.distance;
      hitPart = part.name;
      hitVertices = sourceVertices;
      deepest.copy(point);
    }
    for (const index of corners) check(points[index], index);
    for (const face of faces) {
      const [i, j, k] = face;
      const a = points[i], b = points[j], c = points[k], box = part.bounds;
      if (Math.max(a.x,b.x,c.x)<box.min.x || Math.min(a.x,b.x,c.x)>box.max.x ||
          Math.max(a.y,b.y,c.y)<box.min.y || Math.min(a.y,b.y,c.y)>box.max.y ||
          Math.max(a.z,b.z,c.z)<box.min.z || Math.min(a.z,b.z,c.z)>box.max.z) continue;
      check(middle.copy(a).add(b).add(c).multiplyScalar(1/3), face);
      check(middle.copy(a).add(b).multiplyScalar(.5), face);
      check(middle.copy(b).add(c).multiplyScalar(.5), face);
      check(middle.copy(c).add(a).multiplyScalar(.5), face);
    }
  }
  const actionName = action?.kind ?? 'flight';
  const phaseReport = report.phases[actionName] ??= { visibleFrames: 0, penetrationFrames: 0, maxDepthMm: 0 };
  phaseReport.visibleFrames++;
  if (depth > threshold) {
    report.penetrationFrames++;
    phaseReport.penetrationFrames++;
  }
  phaseReport.maxDepthMm = Math.max(phaseReport.maxDepthMm, depth * 1000);
  if (depth * 1000 > report.maxDepthMm || depth > threshold && report.outliers.length < 24) {
    const hitBones = [].concat(hitVertices).map(vertex => {
      let strongest = 0;
      for (let axis = 1; axis < 4; axis++) if (weights.getComponent(vertex, axis) > weights.getComponent(vertex, strongest)) strongest = axis;
      return boneNames[joints.getComponent(vertex, strongest)];
    });
    const detail = { time, action: actionName, phase, depthMm: depth * 1000, part: hitPart, bones: [...new Set(hitBones)],
      pointMm: deepest.toArray().map(axis => Math.round(axis * 10000) / 10) };
    if (depth > threshold && report.outliers.length < 24) report.outliers.push(detail);
    if (depth * 1000 > report.maxDepthMm) {
      report.maxDepthMm = depth * 1000;
      report.worst = detail;
    }
  }
  return true;
}

const mount = { kind: 'broom-takeoff', startAt: .3, effectAt: 1.26, recoverAt: 1.78, endAt: 1.96 };
const land = { kind: 'broom-land', startAt: 2.29, effectAt: 3.03, recoverAt: 3.21, endAt: 3.71 };
const spells=['fire','water','lightning','ice','shadow'].map((element,i)=>{
 const startAt=.25+2*i,effectAt=startAt+[.32,.42,.38,.4,.46][i];
 return {id:'verify-'+element,kind:'element-'+element,element,startAt,effectAt,recoverAt:effectAt+.86,endAt:effectAt+1.06,
   aimPitch:[.03,-.18,.3,.02,-.24][i],aimYawOffset:[0,.25,-.25,-.13,.22][i]};
});
const dt = 1 / ((switchViews||airCasts)&&!flags.includes('--dense')?60:240);
const control=airCasts?createDayVisitor(character):null;
const airborneQA={maxSupportPalmDriftMm:0,releases:[]};
const sampledReleases=new Set();
const referencePalm=new Vector3(),screen=new Vector3(),reach=new Vector3();
for (let frame = 0; frame <= (airCasts?10.1:4) / dt; frame++) {
  const time = frame * dt;
  const action = airCasts?spells.find(s=>time>=s.startAt&&time<s.endAt)??null:
    time >= land.startAt && time < land.endAt ? land : time >= mount.startAt && time < mount.endAt ? mount : null;
  const phase = action&&!airCasts ? dayVisitorBroomTransition(character.authoredBroom, action, time).phase : null;
  const flying = airCasts||time >= mount.effectAt && time < land.effectAt;
  view.rotation.set(.12 * Math.cos(time * 1.9), -.5 * Math.sin(time * .9), 0, 'YXZ');
  view.updateMatrixWorld(true);
  const showHands=!switchViews||time>=.94&&time<1.48||time>=2.08&&time<2.55||time>=3.28;
  for (const [index,player] of players.entries()) player.update(dt, { active: index===0||showHands, time, action, broom: flying,
    moving: flying, flightBank: .8 * Math.sin(time * 2.6) });
  if(control){
    control.update(dt,{active:true,time,broom:true,moving:true,flightBank:.8*Math.sin(time*2.6)});
    control.getHandPosition('left',referencePalm);
    airborneQA.maxSupportPalmDriftMm=Math.max(airborneQA.maxSupportPalmDriftMm,referencePalm.distanceTo(players[0].getHandPosition('left',screen))*1000);
    if(action&&time>=action.effectAt&&!sampledReleases.has(action.id)){
      sampledReleases.add(action.id);
      players[1].getHandPosition('right',screen).project(view);
      const aim=new Vector3(-Math.sin(action.aimYawOffset)*Math.cos(action.aimPitch),Math.sin(action.aimPitch),-Math.cos(action.aimYawOffset)*Math.cos(action.aimPitch));
      const angles=players.map(p=>{
        p.getHandPosition('right',reach).sub(p.group.getObjectByName('UpperArm_R').getWorldPosition(referencePalm)).normalize();
        return reach.angleTo(aim.clone().applyQuaternion(p.group.getWorldQuaternion(rotation)))*180/Math.PI;
      });
      airborneQA.releases.push({element:action.element,firstPersonNdc:screen.toArray(),aimErrorDeg:angles});
    }
  }
  const visible = players.map((_, index) => samplePlayer(index, time, action, phase));
  assert.equal(visible[0]&&showHands, visible[1], 'The two views disagree about when the broom is visible');
  if (!visible[1]) {
    wasVisible = false;
    continue;
  }

  for (const links of handLinks) for (const { bone, length, previous } of links) {
    continuity.maxLinkLengthChangeMm = Math.max(continuity.maxLinkLengthChangeMm, Math.abs(bone.position.length() - length) * 1000);
    if (wasVisible && fingerJoint.test(bone.name)) {
      continuity.maxFingerStepDeg = Math.max(continuity.maxFingerStepDeg, previous.angleTo(bone.quaternion) * 180 / Math.PI);
    }
    previous.copy(bone.quaternion);
  }
  wasVisible = true;

  for (const side of ['left', 'right']) {
    if(airCasts&&side==='right')continue; // The released right hand follows each perspective's aim.
    players.forEach((player, index) => {
      const prop = player.group.getObjectByName('skeleton-broom');
      prop.worldToLocal(player.getHandPosition(side, palms[index]));
      localWrists[index].copy(player.getHandQuaternion(side)).premultiply(prop.getWorldQuaternion(rotation).invert()).normalize();
    });
    seam.maxWristOffsetMm = Math.max(seam.maxWristOffsetMm, palms[0].distanceTo(palms[1]) * 1000);
    seam.maxWristAngleDeg = Math.max(seam.maxWristAngleDeg, localWrists[0].angleTo(localWrists[1]) * 180 / Math.PI);
  }
  for (const index of corners) if (samples[index] > .999 && (!airCasts||boneNames[joints.getX(index)].endsWith('_L'))) {
    seam.maxDistalSurfaceOffsetMm = Math.max(seam.maxDistalSurfaceOffsetMm, surfaces[0][index].distanceTo(surfaces[1][index]) * 1000);
  }
}
console.log(JSON.stringify({ profile: character.broomProfile, hands: corners.size, faces: faces.length, samplesPerSecond: 1 / dt, reports, seam, continuity,...(airCasts?{airborneQA}:{}) }, null, 2));
for (const player of players) player.dispose();
control?.dispose();
if (!flags.includes('--measure')) {
  assert.ok(reports.every(report => report.visibleFrames > (switchViews?65:airCasts?550:650)), 'Insufficient live contact coverage');
  assert.ok(reports.every(report => report.penetrationFrames === 0), 'Fingers or wrist penetrate the real broom surface beyond 0.3mm');
  assert.ok(seam.maxWristOffsetMm <= .5 && seam.maxWristAngleDeg <= .05 && seam.maxDistalSurfaceOffsetMm <= .5,
    'First-person fitting changes the baked wrist or hand surface');
  // A 60 Hz switch test samples four times as much motion per frame. Keep
  // the dense original pass and independently cap a displayed 60 Hz step.
  assert.ok(continuity.maxLinkLengthChangeMm <= .3 && continuity.maxFingerStepDeg < (switchViews||airCasts?16:12),
    'Finger segments stretch or rotate abruptly while holding the broom');
  if(airCasts){
    assert.ok(airborneQA.maxSupportPalmDriftMm<.5,'The anchor hand moved relative to an unmodified rider');
    assert.equal(airborneQA.releases.length,spells.length);
    for(const {firstPersonNdc:[x,y,z],aimErrorDeg} of airborneQA.releases){
      assert.ok(Math.max(...aimErrorDeg)<2,'Release no longer follows the shot');
      assert.ok(Math.abs(x)<1&&Math.abs(y)<1&&z>-1&&z<1,'First-person casting palm is offscreen');
    }
  }
}
