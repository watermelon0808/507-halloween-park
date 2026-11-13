import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ridePhase, createCoasterMotion, pirateMotion, dropMotion, COASTER_RUN, DROP_RUN } from '../src/ride-motion.js';
import { RIDE_DEFS, getRideClock } from '../src/ride-state.js';

const smooth = p => p * p * (3 - 2 * p);
const clockAt = (seconds, duration, period = 1) => period * smooth(seconds / duration);
const close = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, `${a} differs from ${b}`);
function trackFixture() {
  return new THREE.CatmullRomCurve3([[11, 2, -11], [20, 4, -5], [40, 5, -5], [48, 15, -18], [41, 20, -31], [25, 7, -35], [12, 3, -28], [8, 7, -19]].map(p => new THREE.Vector3(...p)), true, 'catmullrom', 0.5);
}

test('ridePhase recovers real progress from synchronized smoothstep clocks and wraps without local elapsed state', () => {
  for (const period of [1, 1 / 0.014, Math.PI * 6 / 0.65]) {
    for (const p of [0.001, 0.1, 0.3, 0.5, 0.8, 0.999]) {
      const clock = period * smooth(p);
      close(ridePhase(clock, period), p, 1e-10);
      close(ridePhase(clock + period, period), p, 1e-10);
      close(ridePhase(clock - period, period), p, 1e-10);
    }
    assert.equal(ridePhase(0, period), 0); assert.equal(ridePhase(period, period), 0);
  }
  assert.equal(ridePhase(NaN), 0); assert.equal(ridePhase(1, 0), 0);
});

test('the coaster climbs by chain, accelerates downhill, slows on ascent and brakes in exactly 22 seconds', () => {
  const track = trackFixture(), motion = createCoasterMotion(track, { duration: 22, laps: 1 });
  const at = seconds => motion.sample(clockAt(seconds, 22, motion.period));
  assert.ok(motion.length > 124 && motion.length < 127); assert.ok(motion.crestU > 0.51 && motion.crestU < 0.53);
  assert.deepEqual(at(0), { u: 0, turns: 0, lap: 1, laps: 1, speed: 0, stage: 'station', label: '第1/1圈 · 站台待发', bank: 0 });
  assert.equal(at(2).stage, 'launch'); assert.ok(at(2).speed < at(4).speed);
  for (const time of [4, 8, 12, 15]) { assert.equal(at(time).stage, 'lift'); assert.ok(at(time).speed >= 4 && at(time).speed <= 5); }
  assert.equal(at(16).stage, 'crest'); assert.equal(at(18).stage, 'drop');
  assert.ok(at(18).speed > at(10).speed * 2);
  assert.equal(at(20).stage, 'climb'); assert.ok(at(20).speed < at(19.5).speed);
  assert.equal(at(21.5).stage, 'brake'); assert.ok(at(21.9).speed < at(21.5).speed);
  assert.ok(at(22 - 1e-5).u > 0.999999 && at(22 - 1e-5).speed < 0.01);
  assert.equal(at(22).u, 0); assert.equal(at(22).speed, 0);
  let previous = 0, peak = 0, distance = 0, lastSpeed = at(0).speed;
  const dt = 0.005;
  for (let i = 1; i < 22 / dt; i++) {
    const sample = at(i * dt);
    assert.ok(sample.u >= previous && sample.u < 1); previous = sample.u;
    assert.ok(Math.abs(sample.bank) <= 0.24 && Number.isFinite(sample.speed));
    distance += (lastSpeed + sample.speed) * 0.5 * dt; lastSpeed = sample.speed; peak = Math.max(peak, sample.speed);
    const repeated = motion.sample(clockAt(i * dt, 22, motion.period) + motion.period);
    close(sample.u, repeated.u, 1e-9);
  }
  assert.ok(peak >= 12); close(distance, motion.length, 0.03);
});

test('coaster speed is the derivative of traveled arc distance and independent viewers get identical samples', () => {
  const track = trackFixture(), a = createCoasterMotion(track), b = createCoasterMotion(track);
  for (const time of [1, 4, 10, 18, 21, 22, 27, 35, 39, 41.7]) {
    const clock = clockAt(time, a.duration, a.period), sample = a.sample(clock), dt = 0.0001;
    assert.deepEqual(sample, b.sample(clock));
    const before = track.getPointAt(a.sample(clockAt(time - dt, a.duration, a.period)).u), after = track.getPointAt(a.sample(clockAt(time + dt, a.duration, a.period)).u);
    const measuredSpeed = before.distanceTo(after) / (2 * dt);
    close(sample.speed, measuredSpeed, sample.speed * 0.025 + 0.03);
  }
  assert.throws(() => createCoasterMotion(track, { duration: 0 }), RangeError);
  assert.throws(() => createCoasterMotion({ getPointAt: () => ({ x: 0, y: 0, z: 0 }) }), RangeError);
});

test('pirate motion makes four growing swings, reaches both 1.1rad extremes and brakes with a real angular velocity', () => {
  const period = Math.PI * 6 / 0.65, at = seconds => pirateMotion(clockAt(seconds, 24, period));
  close(at(24 * 0.3125).angle, 1.1); close(at(24 * 0.4375).angle, -1.1);
  assert.ok(Math.abs(at(24 * 0.0625).angle) < 0.4); assert.ok(Math.abs(at(24 * 0.9375).angle) < 0.3);
  assert.equal(at(2).stage, 'build'); assert.equal(at(12).stage, 'swing'); assert.equal(at(22).stage, 'brake');
  let signChanges = 0, previousSign = 1;
  for (let i = 1; i < 2400; i++) {
    const angle = at(i / 100).angle, sign = Math.sign(angle);
    assert.ok(Math.abs(angle) <= 1.1 + 1e-9);
    if (sign && sign !== previousSign) { signChanges++; previousSign = sign; }
  }
  assert.equal(signChanges, 7);
  for (const time of [2, 7, 11, 20, 23.5]) close(at(time).speed, (at(time + 0.0001).angle - at(time - 0.0001).angle) / 0.0002, 1e-6);
  close(at(0).angle, 0); close(at(0).speed, 0); close(at(24).speed, 0);
});

test('two synchronized coaster laps preserve chain and downhill speeds and roll continuously through the middle station', () => {
  const track = trackFixture(), motion = createCoasterMotion(track), single = createCoasterMotion(track, { duration: 22, laps: 1 });
  assert.equal(motion.duration, COASTER_RUN.duration); assert.equal(motion.laps, 2);
  const session = { startAt: 100, duration: RIDE_DEFS.coaster.duration };
  const at = seconds => motion.sample(getRideClock('coaster', session, session.startAt + seconds));
  let previousTurns = 0, distance = 0, previousSpeed = 0, peak = 0, singlePeak = 0;
  const dt = 0.005;
  for (let i = 1; i < motion.duration / dt; i++) {
    const sample = at(i * dt);
    assert.ok(sample.turns >= previousTurns && sample.turns < 2); previousTurns = sample.turns;
    assert.ok(sample.u >= 0 && sample.u < 1); assert.equal(sample.laps, 2); assert.match(sample.label, new RegExp(`第${sample.lap}/2圈`));
    if (sample.stage === 'lift') close(sample.speed, 4.6, 0.001);
    distance += (previousSpeed + sample.speed) * 0.5 * dt; previousSpeed = sample.speed; peak = Math.max(peak, sample.speed);
    singlePeak = Math.max(singlePeak, single.sample(clockAt(i / (motion.duration / dt) * 22, 22, single.period)).speed);
  }
  close(distance, motion.length * 2, 0.04); assert.ok(peak >= singlePeak * 0.98 && peak > 15);
  let left = 0, right = motion.duration - 1e-5;
  for (let i = 0; i < 45; i++) { const mid = (left + right) * 0.5; if (at(mid).turns < 1) left = mid; else right = mid; }
  const crossing = (left + right) * 0.5, before = at(crossing - 0.001), after = at(crossing + 0.001);
  assert.equal(before.lap, 1); assert.equal(after.lap, 2); close(before.speed, 4.6, 0.01); close(after.speed, 4.6, 0.01);
  assert.ok(after.turns > before.turns && after.turns - before.turns < 0.001);
  assert.ok(track.getPointAt(before.u).distanceTo(track.getPointAt(after.u)) < 0.015);
  close(before.bank, after.bank, 0.002);
  assert.ok(at(motion.duration - 1e-4).turns > 1.99999); assert.equal(at(motion.duration).speed, 0);
});

test('drop motion performs three height and cadence changes with continuous positions and true vertical speed', () => {
  const at = seconds => dropMotion(clockAt(seconds, DROP_RUN.duration));
  close(at(0).height, 0.86); close(at(0).speed, 0);
  assert.equal(at(6).stage, 'lift'); assert.ok(at(6).speed > 0);
  for (const [time, cycle, top] of [[8.5, 1, 25.26], [17, 2, 13.06], [25, 3, 25.26]]) {
    assert.equal(at(time).stage, 'hold'); assert.equal(at(time).cycle, cycle); close(at(time).height, top); close(at(time).speed, 0);
    assert.match(at(time).label, new RegExp(`第${cycle}/3轮`));
  }
  const dropCycles = new Set(); let previousStage = '', drops = 0;
  for (let i = 0; i < 3000; i++) {
    const sample = at(i / 100); assert.ok(sample.height >= 0.86 - 1e-9 && sample.height <= 25.26 + 1e-9);
    if (sample.stage === 'drop') { dropCycles.add(sample.cycle); if (previousStage !== 'drop') drops++; }
    previousStage = sample.stage;
  }
  assert.equal(drops, 3); assert.deepEqual([...dropCycles], [1, 2, 3]);
  assert.ok(Math.abs(at(28.34).speed) > Math.abs(at(18.64).speed) * 1.4, 'the final full-height drop is stronger than the short middle drop');
  for (const time of [3, 6, 10, 12, 14, 18, 19, 22, 27, 28.5]) close(at(time).speed, (at(time + 0.0001).height - at(time - 0.0001).height) / 0.0002, 1e-5);
  for (const boundary of [8, 9.5, 11.55, 12.2, 12.65, 16.85, 17.3, 18.65, 19.15, 19.4, 24.2, 26.25, 28.35, 28.7]) {
    close(at(boundary - 1e-6).height, at(boundary + 1e-6).height, 0.001);
    close(at(boundary - 1e-6).speed, at(boundary + 1e-6).speed, 0.001);
  }
  close(at(29).height, 0.86); close(at(29).speed, 0); assert.equal(at(29).stage, 'station');
  close(at(30).height, 0.86); close(at(30).speed, 0);
  assert.equal(RIDE_DEFS.drop.duration, DROP_RUN.duration); assert.equal(RIDE_DEFS.drop.cycles, 3);
  assert.ok(RIDE_DEFS.carousel.duration <= 16 && RIDE_DEFS.cups.duration <= 18);
});
