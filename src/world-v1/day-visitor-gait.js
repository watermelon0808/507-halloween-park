import { MathUtils } from 'three';

// Match the two authored support strokes (0.63 m running, 0.45 m walking)
// to their share of travel without making the whole animation play faster.
export const VISITOR_RUN_STRIDE = 2.96;
export const VISITOR_RUN_SUPPORT = .63 / VISITOR_RUN_STRIDE;
export const VISITOR_WALK_STRIDE = 1.88;
export const VISITOR_WALK_SUPPORT = .45 / VISITOR_WALK_STRIDE;
const legBinding = /^(?:Thigh|Shin|Foot|Toe)_([LR])\./;
const cycle = value => MathUtils.euclideanModulo(value, 1);
const range = (time, start, end) => MathUtils.clamp((time - start) / Math.max(.001, end - start), 0, 1);

export function matchDayVisitorGaitToTravel(source, support) {
 const clip = source.clone();
 // The planted half of the authored step now ends early. Move the upper
 // body's counter-swing with the new midpoint, allowing a little wrist lag
 // at heel contact and when the throwing hand returns to a running swing.
 const armLead = (.5 - support) * .45;
 const phases = [...new Set([...Array.from({length:61}, (_, i) => i / 60),
  support, .5 + support])].sort((a, b) => a - b);
 for (const track of clip.tracks) {
  const leg = legBinding.exec(track.name);
  const hips = track.name.startsWith('Hips.');
  if (track.name.startsWith('Root.')) continue;
  const side = leg?.[1] === 'R' ? .5 : 0;
  const size = track.getValueSize(), sample = track.createInterpolant();
  const values = new Float32Array(phases.length * size);
  phases.forEach((phase, index) => {
   const foot = cycle(phase + side);
   let samplePhase = cycle(phase + armLead);
   if (hips) {
    // Keep the pelvis at the same authored pose as the planted leg.
    samplePhase = (foot >= .5 ? .5 : 0) + .5 * Math.min(1, (foot % .5) / support);
   } else if (leg) {
    samplePhase = cycle((foot < support
     ? .5 * foot / support
     : .5 + .5 * (foot - support) / (1 - support)) - side);
   }
   values.set(sample.evaluate(samplePhase * clip.duration), index * size);
  });
  track.times = Float32Array.from(phases, phase => phase * clip.duration);
  track.values = values;
 }
 return clip;
}

export function dayVisitorJumpPhase(time, action, authored) {
 if (!authored) return range(time, action.startAt, action.endAt);
 const load = .10, contact = .84;
 return load * range(time, action.startAt, action.effectAt)
  + (contact - load) * range(time, action.effectAt, action.recoverAt)
  + (1 - contact) * range(time, action.recoverAt, action.endAt);
}

export function movingDayVisitorJumpWeight(time, action, grounded) {
 if (grounded && time >= action.effectAt + .02) return 0;
 const rise = MathUtils.smoothstep(time, action.effectAt, action.effectAt + .075);
 const returnToRun = MathUtils.smoothstep(time, action.recoverAt - .13, action.recoverAt);
 return rise * (1 - returnToRun);
}
