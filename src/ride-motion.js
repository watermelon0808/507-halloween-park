const TAU = Math.PI * 2;
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const smooth = value => { const x = clamp(value); return x * x * (3 - 2 * x); };
const smoothDerivative = value => value > 0 && value < 1 ? 6 * value * (1 - value) : 0;

export const COASTER_RUN = Object.freeze({ duration: 42, laps: 2 });
export const DROP_RUN = Object.freeze({ duration: 30, cycles: 3 });
const DROP_SEQUENCE = [
  { top: 25.26, lift: 8, hold: 1.5, freefall: 2.05, braking: 0.65, settle: 0.45 },
  { top: 13.06, lift: 4.2, hold: 0.45, freefall: 1.35, braking: 0.5, settle: 0.25 },
  { top: 25.26, lift: 4.8, hold: 2.05, freefall: 2.1, braking: 0.35, settle: 1.3 },
];
const dropLabels = { lift: '攀升', hold: '悬停', drop: '下坠', brake: '制动', settle: '再次准备', station: '回到站台' };
const dropSample = (height, speed, stage, index) => ({ height, speed, stage, cycle: index + 1, cycles: DROP_RUN.cycles, label: `第${index + 1}/${DROP_RUN.cycles}轮 · ${dropLabels[stage]}` });

// Server ride clocks already contain smoothstep(realProgress). Undo it once;
// movement profiles below then use actual seconds rather than easing time twice.
export function ridePhase(clock, period = 1) {
  if (!Number.isFinite(clock) || !Number.isFinite(period) || period <= 0) return 0;
  const fraction = ((clock % period) + period) % period / period;
  if (fraction < 1e-14 || fraction > 1 - 1e-14) return 0;
  return clamp(0.5 - Math.sin(Math.asin(1 - 2 * fraction) / 3));
}

export function createCoasterMotion(track, { duration = COASTER_RUN.duration, laps = COASTER_RUN.laps, period = 1 / 0.014 } = {}) {
  if (!(Number.isFinite(duration) && duration > 0 && Number.isFinite(period) && period > 0 && Number.isInteger(laps) && laps > 0)) throw new RangeError('Ride duration, period and lap count must be positive.');
  const count = 1200, points = Array.from({ length: count + 1 }, (_, i) => track.getPointAt(i / count));
  if (!points.every(point => ['x', 'y', 'z'].every(axis => Number.isFinite(point[axis])))) throw new RangeError('The coaster track contains an invalid point.');
  const distances = [], curvature = [];
  let length = 0, peak = 0;
  for (let i = 0; i < count; i++) {
    const a = points[i], b = points[i + 1];
    const distance = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    distances.push(distance); length += distance;
    if (points[i].y > points[peak].y) peak = i;
  }
  if (length < 0.001 || distances.some(distance => distance < 1e-9)) throw new RangeError('The coaster track must be a nondegenerate loop.');
  for (let i = 0; i <= count; i++) {
    // Estimate a short arc rather than adjacent short-segment differences;
    // getPointAt's arc-length lookup otherwise adds a bank twitch at the seam.
    const span = 6, previous = points[(i - span + count) % count], current = points[i % count], next = points[(i + span) % count];
    const ax = current.x - previous.x, az = current.z - previous.z, bx = next.x - current.x, bz = next.z - current.z;
    const arc = (Math.hypot(ax, current.y - previous.y, az) + Math.hypot(bx, next.y - current.y, bz)) * 0.5;
    curvature.push(Math.atan2(az * bx - ax * bz, ax * bx + az * bz) / arc);
  }
  const crestU = peak / count, chainSpeed = 4.6, segmentCount = count * laps;
  const segmentDistances = Array.from({ length: segmentCount }, (_, i) => distances[i % count]);
  function profile(gravity) {
    const velocities = Array.from({ length: segmentCount + 1 }, (_, i) => {
      if (i === 0 || i === segmentCount) return 0;
      const lap = Math.floor(i / count), index = i % count, u = index / count;
      let speed = index <= peak ? chainSpeed
        : Math.sqrt(chainSpeed ** 2 + gravity * 2 * 9.81 * Math.max(0, points[peak].y - points[index].y));
      if (lap === 0 && u < 0.065) speed *= Math.sqrt(u / 0.065);
      if (u > 0.88) {
        // Intermediate laps roll through the station at chain speed. Only the
        // final lap brakes to zero, so adding laps never stretches one slow lap.
        if (lap === laps - 1) speed *= Math.sqrt((1 - u) / 0.12);
        else speed = Math.sqrt(chainSpeed ** 2 + (speed ** 2 - chainSpeed ** 2) * smooth((1 - u) / 0.12));
      }
      return speed;
    });
    const times = [0];
    // Integrate each segment with constant acceleration, including zero-speed
    // station endpoints. Unlike ds/v at endpoints, this has a finite duration.
    for (let i = 0; i < segmentCount; i++) times.push(times[i] + 2 * segmentDistances[i] / (velocities[i] + velocities[i + 1]));
    return { velocities, times, total: times[segmentCount] };
  }
  let low = 0, high = 1;
  while (profile(high).total > duration && high < 64) high *= 2;
  if (profile(low).total >= duration && profile(high).total <= duration) {
    for (let i = 0; i < 32; i++) { const mid = (low + high) * 0.5; if (profile(mid).total > duration) low = mid; else high = mid; }
  }
  const table = profile((low + high) * 0.5), speedScale = table.total / duration;
  const times = table.times.map(time => time / speedScale), speeds = table.velocities.map(speed => speed * speedScale);
  const labels = { station: '站台待发', launch: '平顺出站', lift: '链条攀升', crest: '越过峰顶', drop: '重力俯冲', climb: '惯性回升', cruise: '高速回转', brake: '进站制动' };

  function sample(clock) {
    const progress = ridePhase(clock, period), elapsed = progress * duration;
    let left = 0, right = segmentCount;
    while (right - left > 1) { const mid = (left + right) >> 1; if (times[mid] <= elapsed) left = mid; else right = mid; }
    const dt = times[left + 1] - times[left], localTime = elapsed - times[left];
    const acceleration = (speeds[left + 1] - speeds[left]) / dt;
    const localDistance = speeds[left] * localTime + 0.5 * acceleration * localTime * localTime;
    const fraction = clamp(localDistance / segmentDistances[left]), turns = (left + fraction) / count;
    const u = turns % 1, lap = Math.min(laps, Math.floor(turns) + 1), localIndex = left % count;
    const speed = Math.max(0, speeds[left] + acceleration * localTime);
    const grade = (points[localIndex + 1].y - points[localIndex].y) / distances[localIndex];
    const stage = progress === 0 ? 'station' : u < 0.065 && lap === 1 ? 'launch' : u <= crestU ? 'lift' : u > 0.88 ? (lap === laps ? 'brake' : 'cruise')
      : u < crestU + 0.015 ? 'crest' : grade < -0.08 ? 'drop' : grade > 0.06 ? 'climb' : 'cruise';
    const curve = curvature[localIndex] + (curvature[localIndex + 1] - curvature[localIndex]) * fraction;
    return { u, turns, lap, laps, speed, stage, label: `第${lap}/${laps}圈 · ${labels[stage]}`, bank: clamp(Math.atan(speed * speed * curve / 9.81) * 0.55, -0.24, 0.24) };
  }
  return { sample, length, totalDistance: length * laps, crestU, duration, laps, period };
}

export function pirateMotion(clock) {
  const progress = ridePhase(clock, Math.PI * 6 / 0.65), duration = 24;
  const rise = smooth(progress / 0.22), fall = smooth((1 - progress) / 0.28);
  const envelope = rise * fall;
  const derivative = smoothDerivative(progress / 0.22) / 0.22 * fall - rise * smoothDerivative((1 - progress) / 0.28) / 0.28;
  const phase = TAU * 4 * progress;
  return {
    angle: 1.1 * envelope * Math.sin(phase),
    speed: 1.1 * (derivative * Math.sin(phase) + envelope * TAU * 4 * Math.cos(phase)) / duration,
    stage: progress < 0.22 ? 'build' : progress < 0.72 ? 'swing' : 'brake',
  };
}

export function dropMotion(clock) {
  let elapsed = ridePhase(clock, 1) * DROP_RUN.duration;
  const base = 0.86;
  for (const [index, cycle] of DROP_SEQUENCE.entries()) {
    const { top, lift, hold, freefall, braking, settle } = cycle, rise = top - base;
    const total = lift + hold + freefall + braking + settle;
    if (elapsed < lift) return dropSample(base + rise * smooth(elapsed / lift), rise * smoothDerivative(elapsed / lift) / lift, 'lift', index);
    if (elapsed < lift + hold) return dropSample(top, 0, 'hold', index);
    const fallTime = elapsed - lift - hold;
    const gravity = rise / (0.5 * freefall * (freefall + braking)), topSpeed = gravity * freefall;
    if (fallTime < freefall) return dropSample(top - 0.5 * gravity * fallTime * fallTime, -gravity * fallTime, 'drop', index);
    if (fallTime < freefall + braking) {
      const t = fallTime - freefall, deceleration = topSpeed / braking;
      return dropSample(Math.max(base, top - 0.5 * gravity * freefall ** 2 - topSpeed * t + 0.5 * deceleration * t * t), -topSpeed + deceleration * t, 'brake', index);
    }
    if (elapsed < total) return dropSample(base, 0, index === DROP_SEQUENCE.length - 1 ? 'station' : 'settle', index);
    elapsed -= total;
  }
  return { height: base, speed: 0, stage: 'station', cycle: 3, cycles: 3, label: '第3/3轮 · 回到站台' };
}
