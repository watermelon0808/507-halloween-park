export const GIANT_SKILL = Object.freeze({ scale: 3, duration: 10, cooldown: 25 });

export function getBeijingDayMode(nowMs) {
  const hour = new Date(nowMs + 8 * 60 * 60 * 1000).getUTCHours();
  return hour >= 20 || hour < 6 ? 'night' : 'day';
}

export function getGiantScale(player, nowSec) {
  return player.giantUntil > nowSec ? GIANT_SKILL.scale : 1;
}
