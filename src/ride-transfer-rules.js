export const RIDE_TRANSFER_TIMINGS = Object.freeze({
  'ride-board': Object.freeze({ windup: .24, active: .56, recovery: .16 }),
  'ride-leave': Object.freeze({ windup: .16, active: .52, recovery: .16 }),
});
export const RIDE_BOARDING_SECONDS = 4;
export const RIDE_BOARD_DURATION = .96;
export const RIDE_LEAVE_DURATION = .84;
const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => { const p = clamp(value); return p * p * (3 - 2 * p); };

// No renderer or action-rules dependency: server authority and both avatars read
// these same absolute times, including snapshots received part-way through.
export function getRideTransferState(action, time) {
  if (!Object.hasOwn(RIDE_TRANSFER_TIMINGS, action?.kind) || !Number.isFinite(time)) return null;
  const { startAt, effectAt, recoverAt, endAt, kind } = action;
  if (![startAt, effectAt, recoverAt, endAt].every(Number.isFinite)) return null;
  const phase = time < startAt ? 'pending' : time < effectAt ? 'windup' : time < recoverAt ? 'active' : time < endAt ? 'recovery' : 'finished';
  const progress = clamp((time - startAt) / Math.max(.001, endAt - startAt));
  const prepare = smooth((time - startAt) / Math.max(.001, effectAt - startAt));
  const sit = smooth((time - effectAt) / Math.max(.001, recoverAt - effectAt));
  if (kind === 'ride-board') return { kind, phase, progress, seatBlend: sit, grip: prepare, handWeight: prepare };
  return { kind, phase, progress, seatBlend: (action.initialSeatBlend ?? 1) * (1 - sit), grip: (action.initialGrip ?? 1) * (1 - prepare), handWeight: (action.initialHandWeight ?? 1) * (1 - sit) };
}

export function canBoardRide(session, now) {
  return Number.isFinite(now) && (!session || now + RIDE_BOARD_DURATION <= session.startAt + 1e-7);
}
