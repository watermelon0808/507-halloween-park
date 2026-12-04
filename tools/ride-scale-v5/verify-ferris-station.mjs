import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {AnimationMixer, LoopOnce, Texture, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

const output = new URL('../../output/main-park-v5/production-art/ferris/workshop/', import.meta.url);
const loader = new GLTFLoader();
loader.register(() => ({name:'GEOMETRY_TEST', loadTexture:() => Promise.resolve(new Texture())}));
const bytes = readFileSync(new URL('ferris-study-v04.glb',output));
const asset = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
const root = asset.scene;
const named = name => {
  const obj = root.getObjectByName(name);
  assert.ok(obj,name);
  return obj;
};
const rotor = named('rotor'), board = named('boarding-blade-ferris');
const hinges = Array.from({length:8},(_,i)=>named('cabin_pivot-ferris-0'+i));
const doors = Array.from({length:8},(_,i)=>named('door-ferris-0'+i));
const names = asset.animations.map(c=>c.name);
assert.deepEqual(names,['Observation lap','Board at station']);
const clock = new AnimationMixer(root);
const up = new Vector3(0,1,0);
function play(index) {
  clock.stopAllAction();
  const action=clock.clipAction(asset.animations[index]).reset();
  action.setLoop(LoopOnce,1);
  action.clampWhenFinished=true;
  action.play();
}
function step(t) {
  clock.setTime(t);
  root.updateMatrixWorld(true);
}

play(0);
assert.equal(asset.animations[0].duration,42);
assert.equal(asset.animations[0].tracks.length,9);
step(0);
const center=rotor.getWorldPosition(new Vector3());
const closed=board.position.clone();
const closedDoor=doors[0].quaternion.clone();
let maxTilt=0,maxRadiusError=0;
for(let k=0;k<=1008;k++) {
  step(k/24);
  for(const hinge of hinges) {
    const p=hinge.getWorldPosition(new Vector3());
    const q=hinge.getWorldQuaternion(hinge.quaternion.clone());
    maxTilt=Math.max(maxTilt,up.angleTo(up.clone().applyQuaternion(q)));
    maxRadiusError=Math.max(maxRadiusError,Math.abs(Math.hypot(p.x-center.x,p.y-center.y)-42.96875));
  }
  assert.ok(board.position.distanceTo(closed)<1e-6);
  assert.ok(doors.every(d=>d.quaternion.angleTo(closedDoor)<1e-5));
}
assert.ok(maxTilt<.0001 && maxRadiusError<.00004);
play(1);
assert.equal(asset.animations[1].duration,4);
assert.equal(asset.animations[1].tracks.length,2);
step(0);
const parked=rotor.quaternion.clone();
let maxOpen=0,maxSlide=0;
for(let k=0;k<=96;k++) {
  step(k/24);
  const angle=doors[0].quaternion.angleTo(closedDoor);
  const shift=board.position.distanceTo(closed);
  maxOpen=Math.max(maxOpen,angle);
  maxSlide=Math.max(maxSlide,shift);
  if(angle>.001) assert.ok(Math.abs(shift-1.23)<.002,'door opened before bridge was fully deployed');
  assert.ok(rotor.quaternion.angleTo(parked)<1e-5);
  assert.ok(doors.slice(1).every(d=>d.quaternion.angleTo(closedDoor)<1e-5));
}
assert.ok(doors[0].quaternion.angleTo(closedDoor)<1e-5 && board.position.distanceTo(closed)<.001);
assert.ok(Math.abs(maxOpen*180/Math.PI-103)<.001 && Math.abs(maxSlide-1.23)<.002);
const report={sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,
  clips:names,lapSeconds:42,lapFrames:1009,hingeSamples:8072,maxTiltRadians:maxTilt,
  maxOrbitRadiusErrorM:maxRadiusError,boardingSeconds:4,boardingFrames:97,openDegrees:maxOpen*180/Math.PI,
  bridgeTravelM:maxSlide,stationaryWhenOpen:true,boardingDoorOnly:0,gameIntegration:false};
writeFileSync(new URL('study-v04-three-playback.json',output),JSON.stringify(report,null,2));
console.log(report);
