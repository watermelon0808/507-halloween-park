import { getZoneTrainPose } from './world-zone-rules.js';

// One metric contract for Blender track/wheels and the articulated client rig.
export const TRAIN_TRACK = Object.freeze({ halfGauge: .88, railCenterY: .12, railRadius: .085, railSides: 7, wheelRadius: .2,
  railTop: .12 + .085 * Math.sin(4 * Math.PI / 7), samples: 1024, startTail: 18, endTail: 12 });
export const TRAIN_PARTS = Object.freeze([
  { id: 'engine', centerZ: -6.2, axles: [-1.8, 1.2] },
  { id: 'coach0', centerZ: 2.5, axles: [-2.3, 2.3] },
  { id: 'coach1', centerZ: 10.5, axles: [-2.3, 2.3] },
]);
const samples = Array.from({ length: TRAIN_TRACK.samples + 1 }, (_, i) => getZoneTrainPose(i / TRAIN_TRACK.samples));
const lengths = new Float64Array(samples.length);
for (let i = 1; i < samples.length; i++) lengths[i] = lengths[i-1] + Math.hypot(samples[i].position.x-samples[i-1].position.x,samples[i].position.y-samples[i-1].position.y,samples[i].position.z-samples[i-1].position.z);
export const TRAIN_TRACK_LENGTH = lengths.at(-1);

export function getTrainDistance(progress) {
  const u = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0)) * TRAIN_TRACK.samples;
  const index = Math.min(TRAIN_TRACK.samples-1, Math.floor(u)), t = u-index;
  return lengths[index]+(lengths[index+1]-lengths[index])*t;
}
export function getTrainTrackPose(distance, out = { position: {} }) {
  const position = out.position ||= {};
  if (distance < 0 || distance > TRAIN_TRACK_LENGTH) {
    const before = distance < 0, endpoint = samples[before ? 0 : samples.length-1], extra = before ? distance : distance-TRAIN_TRACK_LENGTH;
    Object.assign(position, { x: endpoint.position.x-Math.sin(endpoint.yaw)*extra, y:endpoint.position.y, z:endpoint.position.z-Math.cos(endpoint.yaw)*extra });
    out.yaw=endpoint.yaw; return out;
  }
  let lo=0,hi=lengths.length-1;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(lengths[mid]<=distance)lo=mid;else hi=mid;}
  const t=(distance-lengths[lo])/(lengths[hi]-lengths[lo]||1),a=samples[lo],b=samples[hi];
  position.x=a.position.x+(b.position.x-a.position.x)*t;position.y=a.position.y+(b.position.y-a.position.y)*t;position.z=a.position.z+(b.position.z-a.position.z)*t;
  out.yaw=a.yaw+Math.atan2(Math.sin(b.yaw-a.yaw),Math.cos(b.yaw-a.yaw))*t;return out;
}
export function getTrainPartPose(id, progress, out) {
  const part=TRAIN_PARTS.find(p=>p.id===id);if(!part)throw new Error(`Unknown train part: ${id}`);
  return getTrainTrackPose(getTrainDistance(progress)-part.centerZ,out);
}
export function getTrainRailSamples() {
  const before=Array.from({length:18},(_,i)=>getTrainTrackPose(-TRAIN_TRACK.startTail+i));
  const after=Array.from({length:12},(_,i)=>getTrainTrackPose(TRAIN_TRACK_LENGTH+i+1));
  return [...before,...samples,...after];
}
