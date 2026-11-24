import { RIDE_TRANSFER_TIMINGS, getRideTransferState } from './ride-transfer-rules.js';

const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => { const p = clamp(value); return p * p * (3 - 2 * p); };

// Keep the existing jump-ring clearance: v=6, g=16 gives 1.125m over .75s.
export const JUMP_MOTION = Object.freeze({ speed: 6, gravity: 16, flightDuration: .75, maxHeight: 1.125 });
// Relaxed palms rest above the thighs. Real handrails must supply prop markers.
export const RIDE_HAND_TARGETS = Object.freeze({ left: Object.freeze([-.17, 1.015, -.32]), right: Object.freeze([.17, 1.015, -.32]) });

export const ACTION_DEFS = Object.freeze({
  'element-fire': { windup: 0.55, active: 1.5, recovery: 0.3 },
  'element-water': { windup: 0.75, active: 1.5, recovery: 0.35 },
  'element-lightning': { windup: 0.9, active: 0.8, recovery: 0.4 },
  giant: { windup: 0.95, active: 0.25, recovery: 0.3 },
  'broom-takeoff': { windup: 1.05, active: 0.8, recovery: 0.2 },
  'broom-land': { windup: 0.9, active: 0, recovery: 0.75 },
  'fishing-cast': { windup: 0.5, active: 0, recovery: 0.35 },
  'fishing-reel': { windup: 0.3, active: 0.45, recovery: 0.15 },
  'fishing-stow': { windup: 0.2, active: 0.25, recovery: 0.2 },
  dive: { windup: 0.25, active: 0.8, recovery: 0.2 },
  surface: { windup: 0.2, active: 0.7, recovery: 0.2 },
  shore: { windup: 0.2, active: 0.7, recovery: 0.2 },
  'dive-enter': { windup: 0.6, active: 0.5, recovery: 0.15 },
  'dive-exit': { windup: 0.6, active: 0.5, recovery: 0.15 },
  jump: { windup: 0.12, active: JUMP_MOTION.flightDuration, recovery: 0.14 },
  contact: { windup: 0.28, active: 0.16, recovery: 0.2 },
  strike: { windup: 0.32, active: 0.18, recovery: 0.22 },
  'zone-transit': { windup: 4, active: 24, recovery: .7 },
  'minecart-ride': { windup: 1.2, active: 12, recovery: .6 },
  'ride-board': RIDE_TRANSFER_TIMINGS['ride-board'],
  'ride-leave': RIDE_TRANSFER_TIMINGS['ride-leave'],
});

export function createAction(kind, startAt, details = {}) {
  const definition = ACTION_DEFS[kind];
  if (!definition || !Number.isFinite(startAt)) throw new RangeError('Invalid timed action');
  const effectAt = details.effectAt ?? startAt + definition.windup;
  const recoverAt = details.recoverAt ?? effectAt + definition.active;
  return { kind, startAt, effectAt, recoverAt, endAt: details.endAt ?? recoverAt + definition.recovery, ...details };
}

export function isActionBusy(action, time) {
  return !!action && Number.isFinite(time) && time >= action.startAt && time < action.endAt;
}

export function isActionMovementLocked(action, time) {
  if (!isActionBusy(action, time)) return false;
  if (action.kind.startsWith('element-')) return false;
  if (action.kind === 'jump') return false;
  if (action.kind === 'broom-takeoff') return time < action.effectAt;
  if (action.kind === 'broom-land') return time >= action.effectAt;
  return time < (action.lockMovementUntil ?? action.endAt);
}

// Vertical foot position only. Horizontal input remains live during every phase.
// Late snapshots sample the same parabola instead of replaying an Euler step.
export function getJumpMotion(action, time, groundY = action?.origin?.y ?? 0) {
  if (action?.kind !== 'jump' || !Number.isFinite(action.effectAt) || !Number.isFinite(time) || !Number.isFinite(groundY)) return null;
  const age = time - action.effectAt, takeoffAt = action.effectAt, landAt = takeoffAt + JUMP_MOTION.flightDuration;
  const airborne = age >= 0 && time < landAt, landed = time >= landAt;
  const offset = airborne ? Math.max(0, JUMP_MOTION.speed * age - .5 * JUMP_MOTION.gravity * age * age) : 0;
  return { y: groundY + offset, offset, velocity: airborne ? JUMP_MOTION.speed - JUMP_MOTION.gravity * age : 0,
    airborne, landed, progress: clamp(age / JUMP_MOTION.flightDuration), takeoffAt, landAt,
    phase: age < 0 ? 'windup' : airborne ? 'airborne' : time < action.endAt ? 'landing' : 'finished' };
}

export function getActionState(action, time) {
  if (!action) return { kind: null, phase: 'idle', progress: 0, windup: 0, recovery: 0, weight: 0, mount: 0 };
  const phase = time < action.startAt ? 'pending' : time < action.effectAt ? 'windup' : time < action.recoverAt ? 'active' : time < action.endAt ? 'recovery' : 'finished';
  const windup = clamp((time - action.startAt) / Math.max(0.001, action.effectAt - action.startAt));
  const recovery = clamp((time - action.recoverAt) / Math.max(0.001, action.endAt - action.recoverAt));
  const weight = isActionBusy(action, time) ? smooth((time - action.startAt) / 0.12) * (1 - smooth(recovery)) : 0;
  let mount = 0;
  if (action.kind === 'broom-takeoff') mount = smooth((time - action.startAt - 0.45) / 0.6);
  if (action.kind === 'broom-land') mount = 1 - smooth((time - action.effectAt) / Math.max(0.001, action.endAt - action.effectAt));
  return { kind: action.kind, phase, progress: clamp((time - action.startAt) / Math.max(0.001, action.endAt - action.startAt)), windup, recovery, weight, mount };
}

export function getActionPosition(action, time) {
  if (!action?.origin || !action.target || !['broom-takeoff', 'broom-land', 'dive', 'surface', 'shore', 'dive-enter', 'dive-exit', 'zone-transit', 'minecart-ride'].includes(action.kind)) return null;
  const from = action.movementStartAt ?? (action.kind === 'broom-land' ? action.startAt : action.effectAt);
  const to = action.movementEndAt ?? (action.kind === 'broom-land' ? action.effectAt : action.recoverAt);
  const progress = smooth((time - from) / Math.max(0.001, to - from));
  if (action.path) return time < from ? { ...action.origin } : sampleActionPath(action.path, progress);
  return Object.fromEntries(['x', 'y', 'z'].map(axis => [axis, action.origin[axis] + (action.target[axis] - action.origin[axis]) * progress]));
}

export function sampleActionPath(path, progress) {
  const p = clamp(progress) * (path.length - 1), i = Math.min(path.length - 2, Math.floor(p)), t = p - i;
  const a = path[Math.max(0, i - 1)], b = path[i], c = path[i + 1], d = path[Math.min(path.length - 1, i + 2)], position = {};
  for (const axis of ['x', 'y', 'z']) position[axis] = .5 * (2 * b[axis] + (-a[axis] + c[axis]) * t + (2 * a[axis] - 5 * b[axis] + 4 * c[axis] - d[axis]) * t * t + (-a[axis] + 3 * b[axis] - 3 * c[axis] + d[axis]) * t * t * t);
  return position;
}

// Targets are in the existing skeleton's foot-local coordinates, facing -Z.
// Both third-person arms and camera-local arms sample this same absolute clock.
export function getActionPose(action, time) {
  const state = getActionState(action, time), w = state.windup;
  const pose = { ...state, left: null, right: null, crouch: 0, lean: 0, ride: getRideTransferState(action, time) };
  if (pose.ride) {
    pose.left = RIDE_HAND_TARGETS.left; pose.right = RIDE_HAND_TARGETS.right;
    pose.lean = -.12 * Math.sin(pose.ride.seatBlend * Math.PI);
    return pose;
  }
  if (!state.weight) return pose;
  const active = time >= action.effectAt, strike = smooth((time - action.effectAt) / .18);
  // Carry the anticipation into the release. Crossing effectAt must not teleport
  // a palm (and therefore its attached effect) to an unrelated target.
  const release = smooth((time - action.effectAt + .10) / .24);
  if (action.kind==='guest-greet') {
    const reach=smooth(w),wave=active?Math.sin((time-action.effectAt)*15)*.07:0;
    pose.right=[.25+wave,1.15+.55*reach,-.12-.16*reach];pose.left=[-.2,1.04,-.1];pose.lean=-.025*reach;
  } else if (action.kind.startsWith('npc-')) {
    const reach=smooth(w),feeding=action.kind==='npc-feed';pose.crouch=feeding?.32*reach:0;pose.lean=feeding?-.12*reach:-.035*reach;
    pose.right=[.2,(feeding?.84:1.3)+.08*reach,-.12-.42*reach];pose.left=[-.2,feeding?1.0:1.22,-.15-.2*reach];
    if(Array.isArray(action.npcContactPoint))pose.right=pose.right.map((v,i)=>v+(action.npcContactPoint[i]-v)*reach);
  } else if (action.kind === 'contact') {
    pose.right = [.22, 1.25 + .08 * w, -.08 - .44 * smooth(w)];
    pose.left = [-.24, 1.12, -.12]; pose.lean = -.08 * w;if(Array.isArray(action.contactPoint)){const t=smooth(w);pose.right=pose.right.map((v,i)=>v+(action.contactPoint[i]-v)*t);}
  } else if (action.kind === 'strike') {
    const swing = smooth((time - action.effectAt + .12) / .2);
    pose.right = [.28, 1.4 + .4 * w - .65 * swing, .05 - .38 * swing];
    pose.left = [-.3, 1.13, -.23]; pose.lean = .09 * w - .2 * swing;
  } else if (action.kind === 'element-fire') {
    pose.right = [.25 + .035 * Math.sin(w * Math.PI) * (1 - release), 1.18 + .13 * smooth(w) + .12 * release, -.12 - .4 * release];
    pose.left = [-.22, 1.22 + .035 * Math.sin(w * Math.PI), -.18]; pose.lean = .05 * smooth(w) - .14 * release;
  } else if (action.kind === 'element-water') {
    const gather = Math.sin(smooth(w) * Math.PI);
    pose.left = [-.18 - gather * .16, 1.22 + .18 * smooth(w), -.17 - .29 * release];
    pose.right = [.18 + gather * .16, 1.22 + .18 * smooth(w), -.17 - .29 * release];
    pose.lean = -.055 * release;
  } else if (action.kind === 'element-lightning') {
    pose.right = [.26, 1.45 + .45 * smooth(w), -.1 - .26 * release];
    pose.left = [-.15, 1.45, -.27];
  } else if (action.kind === 'jump') {
    const age = time - action.effectAt, landingAge = Math.max(0, age - JUMP_MOTION.flightDuration);
    const anticipation = smooth(w), lift = smooth(age / .15), settle = smooth((age - .45) / .3);
    const landing = .6 * smooth(landingAge / .06) * (1 - smooth(landingAge / .14));
    const tuck = smooth(age / .16) * (1 - smooth((age - .55) / .2));
    pose.crouch = age < 0 ? .35 * anticipation : .35 * (1 - smooth(age / .085)) + landing;
    // Continue the run clock underneath this overlay; never restart its stride.
    pose.jump = { tuck, gaitScale: 1 - .82 * smooth(age / .1) * (1 - smooth(landingAge / .14)) };
    pose.left = [-.27, 1.2 - .2 * anticipation + .5 * lift - .38 * settle - .08 * landing, .13 * anticipation - .4 * lift + .15 * settle];
    pose.right = [.27, ...pose.left.slice(1)];
    pose.lean = -.07 * anticipation * (1 - lift) - .025 * tuck + .08 * landing;
  } else if (action.kind === 'giant') {
    pose.crouch = active ? Math.max(0, 1 - (time - action.effectAt) / .22) : smooth(w);
    pose.left = [-.37, 1.14 - .12 * pose.crouch, -.04 - .21 * strike];
    pose.right = [.37, 1.14 - .12 * pose.crouch, -.04 - .21 * strike];
  } else if (action.kind.startsWith('fishing-')) {
    const cast = action.kind === 'fishing-cast', swing = cast ? smooth(w) : .7 * smooth(w) - .45 * strike;
    pose.left = [-.12, 1.32 + .15 * (1 - swing), .04 - .48 * swing];
    pose.right = [.16, 1.43 + .2 * (1 - swing), .08 - .48 * swing];
    pose.lean = cast ? -.07 * swing : .1 * w;
  } else if (action.kind.startsWith('dive-')) {
    pose.left = [-.19, 1.57, -.43]; pose.right = [.19, 1.57, -.43]; pose.lean = -.22 * w;
  } else if (action.kind.startsWith('broom-')) {
    pose.left = [-.08, 1.15, -.36]; pose.right = [.08, 1.15, -.36];
  }
  if(action.kind.startsWith('element-')&&(Number.isFinite(action.aimPitch)||Number.isFinite(action.aimYawOffset))){
    // Aim the release relative to the running pose and keep the feet independent.
    const pitch=Math.max(-1.3,Math.min(1.3,Number.isFinite(action.aimPitch)?action.aimPitch:0))*release;
    const yaw=Math.max(-1.45,Math.min(1.45,Number.isFinite(action.aimYawOffset)?action.aimYawOffset:0))*release;
    const cp=Math.cos(pitch),sp=Math.sin(pitch),cy=Math.cos(yaw),sy=Math.sin(yaw);
    for(const side of ['left','right'])if(pose[side]){
      const [x,y,z]=pose[side],dy=y-1.45,depth=dy*sp+z*cp;
      pose[side]=[x*cy+depth*sy,1.45+dy*cp-z*sp,depth*cy-x*sy];
    }
  }
  return pose;
}
