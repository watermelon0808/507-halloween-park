import {
  RELIC, RELIC_PHASES, RELIC_CLUES, RELIC_RUNES, RELIC_RUNE_SEQUENCE, RELIC_PADS, RELIC_TREASURE,
  RELIC_GUARD, isInRelic, isInRelicWater, isRelicLineClear, relicBeamHits,
} from './relic-rules.js';

const elements = ['fire', 'water', 'lightning'];
const position = player => ({ x: player.x, y: player.y, z: player.z });
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };

export function createRelicParty(id, leader, now) {
  const party = {
    id, leaderId: leader.id, status: 'lobby', phase: 0, members: new Map(), collected: new Set(), runeProgress: 0,
    padCharge: 0, padSince: null, activePads: [], checkpoint: { ...RELIC.spawn }, completedAt: null,
    guard: { hp: RELIC_GUARD.baseHp, maxHp: RELIC_GUARD.baseHp, weakElement: 'fire', attack: null },
    hits: 0, attackCounter: 0, nextAttackAt: now + 2, attackApplied: false,
  };
  addRelicMember(party, leader, now);
  return party;
}

function resizeGuard(party) {
  if (party.phase >= 5) return;
  const damage = party.guard.maxHp - party.guard.hp;
  party.guard.maxHp = RELIC_GUARD.baseHp + RELIC_GUARD.hpPerMember * Math.max(0, party.members.size - 1);
  party.guard.hp = Math.max(0, party.guard.maxHp - damage);
  if (party.phase === 4 && party.guard.hp === 0) advance(party, 5);
}

export function addRelicMember(party, player, now) {
  if (party.members.has(player.id)) return;
  if (party.status === 'complete') fail('RELIC_COMPLETE', '这一队已经通关，请另组一队。');
  if (party.members.size >= RELIC.maxParty) fail('RELIC_FULL', '小队最多4人，请加入其他小队。');
  party.members.set(player.id, { id: player.id, name: player.name, health: RELIC.maxHealth, warp: 0, invulnerableUntil: 0 });
  player.relicPartyId = party.id;
  resizeGuard(party);
  if (party.status === 'active') warpRelicMember(party, player, party.checkpoint, now, true);
}

export function removeRelicMember(party, playerId) {
  party.members.delete(playerId);
  if (party.leaderId === playerId) party.leaderId = party.members.keys().next().value ?? null;
  party.padSince = null; party.padCharge = 0; party.activePads = [];
  resizeGuard(party);
}

export function warpRelicMember(party, player, destination, now, heal = false) {
  const member = party.members.get(player.id);
  if (!member) return;
  member.warp = Math.max(member.warp, player.relicEpoch || 0) + 1;
  player.relicEpoch = member.warp;
  if (heal) { member.health = RELIC.maxHealth; member.invulnerableUntil = now + 1.2; player.yaw = 0; }
  Object.assign(player, destination);
  player.mode = isInRelicWater(destination) ? 'dive' : 'walk'; player.flightType = null; player.giantUntil = 0; player.fishing = null;
  player.moving = false; player.lastMove = now * 1000; player.relicWarp = member.warp;
}

export function startRelicParty(party, players, now) {
  if (party.status !== 'lobby') fail('RELIC_STARTED', '小队已经出发。');
  party.status = 'active'; party.nextAttackAt = now + 2;
  for (const id of party.members.keys()) {
    const player = players.get(id);
    if (player) warpRelicMember(party, player, party.checkpoint, now, true);
  }
}

function advance(party, phase) {
  party.phase = phase;
  party.checkpoint = { ...RELIC_PHASES[phase].checkpoint };
  if (phase === 4) party.nextAttackAt = 0;
  if (phase === 5) party.guard.attack = null;
}

export function interactRelic(party, player, target, now) {
  if (party.status !== 'active') fail('RELIC_NOT_ACTIVE', '先由队长开始探险。');
  const clue = RELIC_CLUES.find(item => item.id === target), rune = RELIC_RUNES.find(item => item.id === target);
  const item = clue || rune || (target === RELIC_TREASURE.id ? RELIC_TREASURE : null);
  if (!item) fail('RELIC_TARGET', '没有找到这个遗迹机关。');
  if (distance(player, item.position) > 2.7 || !isRelicLineClear({ ...position(player), y: player.y + 1 }, { ...item.position, y: item.position.y + 0.6 })) fail('RELIC_TOO_FAR', '请靠近机关并保持视线畅通。');
  if (clue) {
    if (party.phase !== 0) return;
    party.collected.add(clue.id);
    if (party.collected.size === RELIC_CLUES.length) advance(party, 1);
  } else if (rune) {
    if (party.phase !== 1) fail('RELIC_PHASE', '先找齐水下线索，再按顺序触发符文。');
    party.runeProgress = rune.id === RELIC_RUNE_SEQUENCE[party.runeProgress] ? party.runeProgress + 1 : 0;
    if (party.runeProgress === RELIC_RUNE_SEQUENCE.length) advance(party, 2);
  } else {
    if (party.phase !== 5) fail('RELIC_PHASE', '先通过机关并击败守卫。');
    party.status = 'complete'; party.completedAt = now;
  }
}

export function failRelicMember(party, player, now) {
  warpRelicMember(party, player, party.checkpoint, now, true);
}

export function moveRelicMember(party, player, destination, mode, now) {
  if (party.phase === 3 && relicBeamHits(player, destination, now)) {
    failRelicMember(party, player, now); return false;
  }
  Object.assign(player, destination); player.mode = mode; player.flightType = null;
  return true;
}

function guardDamage(party, player, amount, now) {
  const member = party.members.get(player.id);
  if (!member || now < member.invulnerableUntil) return;
  member.health = Math.max(0, member.health - amount);
  member.invulnerableUntil = now + 0.7;
  if (member.health === 0) failRelicMember(party, player, now);
}

export function tickRelicParty(party, players, now) {
  if (party.status !== 'active') return;
  const present = [...party.members.keys()].map(id => players.get(id)).filter(Boolean);
  if (party.phase === 2) {
    const pads = new Set();
    for (const player of present) {
      if (Math.abs(player.y - RELIC.floor) > 0.3) continue;
      const pad = RELIC_PADS.find(item => Math.hypot(player.x - item.position.x, player.z - item.position.z) <= item.radius);
      if (pad) pads.add(pad.id);
    }
    party.activePads = [...pads];
    if (pads.size >= Math.max(1, party.members.size)) {
      party.padSince ??= now;
      party.padCharge = Math.min(2, now - party.padSince);
      if (party.padCharge >= 2) advance(party, 3);
    } else { party.padSince = null; party.padCharge = 0; }
  }
  if (party.phase === 3) {
    for (const player of present) if (relicBeamHits(player, player, now)) failRelicMember(party, player, now);
    if (present.some(player => player.z <= -84.3)) advance(party, 4);
  }
  if (party.phase !== 4) return;
  const attack = party.guard.attack;
  if (attack && !party.attackApplied && now >= attack.hitAt) {
    party.attackApplied = true;
    for (const player of present) if (Math.hypot(player.x - attack.x, player.z - attack.z) <= RELIC_GUARD.attackRadius) guardDamage(party, player, RELIC_GUARD.attackDamage, now);
  }
  if (attack && now >= attack.endsAt) party.guard.attack = null;
  if (now < party.nextAttackAt || party.guard.attack) return;
  const eligible = present.filter(player => player.z <= -86 && player.z >= -114);
  if (!eligible.length) return;
  const target = eligible[party.attackCounter % eligible.length];
  party.attackCounter++;
  party.guard.attack = { id: `${party.id}:${party.attackCounter}`, x: target.x, z: target.z, hitAt: now + RELIC_GUARD.warning, endsAt: now + RELIC_GUARD.warning + 0.5 };
  party.attackApplied = false; party.nextAttackAt = now + RELIC_GUARD.attackPeriod;
}

export function hitRelicGuard(party, player, element, direction, now, onContact = null) {
  if (party.status !== 'active' || party.phase !== 4 || player.z > -86 || player.z < -114 || !isInRelic(player)) return false;
  const origin = { x: player.x, y: player.y + 1.35, z: player.z }, target = RELIC_GUARD.target;
  const dx = target.x - origin.x, dy = target.y - origin.y, dz = target.z - origin.z;
  const range = Math.hypot(dx, dy, dz), length = Math.hypot(direction.x, direction.y, direction.z);
  const along = (dx * direction.x + dy * direction.y + dz * direction.z) / length;
  if (!Number.isFinite(along) || range > RELIC_GUARD.range || along <= 0 || range * range - along * along > RELIC_GUARD.radius ** 2 || !isRelicLineClear(origin, target)) return false;
  onContact?.();
  if (element !== party.guard.weakElement) return false;
  party.guard.hp = Math.max(0, party.guard.hp - RELIC_GUARD.damage);
  party.hits++; party.guard.weakElement = elements[party.hits % elements.length];
  if (party.guard.hp === 0) advance(party, 5);
  return true;
}

export function relicSnapshot(party, viewer) {
  if (!party) return null;
  const member = party.members.get(viewer.id);
  return {
    id: party.id, leaderId: party.leaderId, status: party.status, phase: party.phase,
    members: [...party.members.values()].map(({ id, name, health }) => ({ id, name, health })),
    collected: [...party.collected], runeProgress: party.runeProgress, padCharge: party.padCharge,
    requiredPads: Math.max(1, party.members.size), activePads: party.activePads, checkpoint: { ...party.checkpoint },
    guard: { ...party.guard }, completedAt: party.completedAt,
    self: { health: member.health, warp: member.warp, position: position(viewer), mode: viewer.mode, yaw: viewer.yaw ?? 0 },
  };
}
