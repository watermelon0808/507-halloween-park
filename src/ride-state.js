import { EXPANSION_RIDES } from './expansion-rules.js';
import { OCEAN_TRANSPORTS } from './ocean-rules.js';
import { COASTER_RUN } from './ride-motion.js';
import { RIDE_BOARD_DURATION } from './ride-transfer-rules.js';

const TAU = Math.PI * 2;

export const TICKET_NPCS = Object.freeze({
  ferris: { id: 'ferris-guide', name: '星光检票员', position: { x: -22.8, y: 0, z: 0 } },
  carousel: { id: 'carousel-guide', name: '小骨铃', position: { x: 20.8, y: 0, z: 33.2 } },
  pirate: { id: 'pirate-guide', name: '咔哒船长', position: { x: -24.6, y: 0, z: 34.2 } },
  coaster: { id: 'coaster-guide', name: '轨道先生', position: { x: 11, y: 0, z: -3.5 } },
});

export const ALL_TICKET_NPCS = Object.freeze({
  ...TICKET_NPCS,
  ...Object.fromEntries(Object.entries(EXPANSION_RIDES).map(([id, ride]) => [id, ride.ticket])),
  ...Object.fromEntries(Object.entries(OCEAN_TRANSPORTS).map(([id, ride]) => [id, ride.ticket])),
});

export const RIDE_DEFS = Object.freeze({
  ferris: { name: '星光摩天轮', duration: 32, period: TAU / 0.115, description: '升向天空，转一圈俯瞰乐园，可随时提前下车。', intensity: '轻柔' },
  carousel: { name: '月光旋转木马', duration: 16, period: TAU / 0.26, description: '随木马起伏旋转，一轮16秒，可随时提前下车。', intensity: '轻柔' },
  pirate: { name: '幽灵海盗船', duration: 24, period: Math.PI * 6 / 0.65, description: '摆幅逐渐放大，最低点冲速，摆到高处慢下来，最后减幅回站。', intensity: '刺激' },
  coaster: { name: '惊奇过山车', duration: COASTER_RUN.duration, laps: COASTER_RUN.laps, period: 1 / 0.014, description: '连续两圈：链条攀升、重力俯冲与转弯侧倾，中途过站不停，第二圈后制动。', intensity: '刺激' },
  ...EXPANSION_RIDES,
  ...OCEAN_TRANSPORTS,
});

export function getRidePhase(session, now) {
  if (!session) return 'idle';
  if (now < session.startAt) return 'boarding';
  return now < session.startAt + session.duration ? 'running' : 'finished';
}

export function getRideProgress(session, now) {
  if (!session) return 0;
  return Math.max(0, Math.min(1, (now - session.startAt) / session.duration));
}

export function getRideBoardingClosesAt(session) {
  return session ? session.startAt - RIDE_BOARD_DURATION : null;
}

export function getRideClock(id, session, now) {
  if (!session || !Object.hasOwn(RIDE_DEFS, id)) return 0;
  const progress = getRideProgress(session, now);
  return RIDE_DEFS[id].period * progress * progress * (3 - 2 * progress);
}
