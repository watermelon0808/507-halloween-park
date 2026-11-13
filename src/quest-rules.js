export const QUESTS = Object.freeze([
  { id: 'rings', name: '幽光穿环', center: { x: -133, z: -125 }, position: { x: -133, y: 0, z: -115 }, district: 'highland', duration: 45, goal: 6, description: '步行起跳，按顺序穿过六道低空光环。' },
  { id: 'ghosts', name: '幽灵捉迷藏', center: { x: 133, z: -125 }, position: { x: 133, y: 0, z: -115 }, district: 'highland', duration: 55, goal: 3, description: '观察幽灵的现身周期，靠近时按 H 捉住它们。' },
  { id: 'runes', name: '符文记忆阵', center: { x: -133, z: -153 }, position: { x: -133, y: 0, z: -143 }, district: 'highland', duration: 50, goal: 6, description: '记住六次亮盘，按顺序踩入地面的四座符文盘。' },
  { id: 'lanterns', name: '星灯收集竞速', center: { x: 133, z: -153 }, position: { x: 133, y: 0, z: -143 }, district: 'highland', duration: 35, goal: 9, description: '在倒计时结束前，沿场地收齐九盏星灯。' },
  { id: 'giant', name: '巨化碎石场', center: { x: -133, z: -183 }, position: { x: -133, y: 0, z: -173 }, district: 'highland', duration: 45, goal: 5, nightOnly: true, description: '万圣夜按 Q 巨化，靠近五块封印石将它们击碎。' },
  { id: 'altar', name: '元素祭坛', center: { x: 133, z: -183 }, position: { x: 133, y: 0, z: -173 }, district: 'highland', duration: 50, goal: 4, nightOnly: true, description: '万圣夜瞄准祭坛，以火、水、雷、水的顺序施法。' },
  { id: 'maze', name: '迷雾寻路', center: { x: 0, z: -216 }, position: { x: 0, y: 0, z: -206 }, district: 'highland', duration: 80, goal: 4, description: '从南侧光门走进实体迷宫，收齐三枚符文再到出口。' },
]);

export const RING_OFFSETS = Object.freeze([[-4, 6.3], [-1, 4], [3, 1.7], [0, -0.6], [-4, -3], [2, -6.2]]);
export const GHOST_OFFSETS = Object.freeze([[-5.8, -3.8], [5.6, 2.5], [1.5, -6.1]]);
export const PAD_OFFSETS = Object.freeze([[-5.4, 0], [-1.8, 0], [1.8, 0], [5.4, 0]]);
export const RUNE_SEQUENCE = Object.freeze([0, 2, 1, 3, 0, 1]);
export const LANTERN_OFFSETS = Object.freeze([[-6, 5], [0, 6], [6, 5], [5.5, -1], [6, -6], [0, -5.8], [-5.5, -5.5], [-6, 0], [0, 0]]);
export const ROCK_OFFSETS = Object.freeze([[-5, 4.5], [4.8, 4.5], [-5, -4], [4.8, -4], [0, 0]]);
export const ALTAR_SEQUENCE = Object.freeze(['fire', 'water', 'lightning', 'water']);
export const QUEST_MAZE = Object.freeze({
  x: -8.25, z: -221, cell: 1.5,
  rows: ['###########', '#R..#....E#', '#.#.#.###.#', '#.#...#...#', '#.###.#.#.#', '#...R.#.#.#', '###.###.#.#', '#....S..R.#', '#####.#####'],
});

export function mazePoints() {
  const runes = [];
  let exit;
  QUEST_MAZE.rows.forEach((row, z) => [...row].forEach((tile, x) => {
    const point = { x: QUEST_MAZE.x + (x + 0.5) * QUEST_MAZE.cell, y: 0, z: QUEST_MAZE.z + (z + 0.5) * QUEST_MAZE.cell };
    if (tile === 'R') runes.push(point);
    if (tile === 'E') exit = point;
  }));
  return { runes, exit };
}

const maze = mazePoints();
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const questPoint = (definition, offset) => ({ x: definition.center.x + offset[0], y: 0, z: definition.center.z + offset[1] });
export const ghostVisible = (index, time) => ((time + index * 2.6) % 8 + 8) % 8 < 2.4;

export function jumpedThrough(previous, next, ring) {
  if (!previous || previous.z <= ring.z || next.z > ring.z || previous.z === next.z) return false;
  const t = (previous.z - ring.z) / (previous.z - next.z);
  const x = previous.x + (next.x - previous.x) * t;
  const y = previous.y + (next.y - previous.y) * t;
  return Math.abs(x - ring.x) <= 0.87 && y >= 0.32 && y <= 1.15;
}

export function aimedAtAltar(player, direction, target, scale = 1) {
  const origin = { x: player.x, y: player.y + 1.2 * scale, z: player.z };
  const dx = target.x - origin.x, dy = target.y - origin.y, dz = target.z - origin.z;
  const length = Math.hypot(direction.x, direction.y, direction.z);
  if (!Number.isFinite(length) || length < 0.001) return false;
  const along = (dx * direction.x + dy * direction.y + dz * direction.z) / length;
  const horizontal = Math.hypot(dx, dz);
  return horizontal >= 1.25 && along > 0 && along <= 6.5 && dx * dx + dy * dy + dz * dz - along * along <= 0.9 ** 2;
}

export function createQuestSession(id, time) {
  const definition = QUESTS.find(quest => quest.id === id);
  if (!definition) throw new RangeError('Unknown quest');
  return { id, definition, startedAt: time, endsAt: time + definition.duration, status: 'running', progress: 0, collected: new Set(), mistakes: 0, lastPad: -1, previous: null, brokenAt: Array(5).fill(-Infinity), readyAt: {} };
}

function checkWin(session) {
  if (session.progress >= session.definition.goal) session.status = 'won';
}

export function tickQuest(session, state, time) {
  if (session.status !== 'running') return session;
  if (time >= session.endsAt) { session.status = 'lost'; return session; }
  const { position, mode = 'walk', seated = false, scale = 1, night = false } = state;
  if (mode !== 'walk' || seated || position.y > 1.5) { session.previous = null; return session; }
  const definition = session.definition;
  if (session.id === 'rings') {
    const point = questPoint(definition, RING_OFFSETS[session.progress]);
    if (jumpedThrough(session.previous, position, point)) session.progress++;
  } else if (session.id === 'runes') {
    const pad = PAD_OFFSETS.findIndex(offset => distance(position, questPoint(definition, offset)) < 0.9);
    if (time - session.startedAt >= 6 && pad >= 0 && pad !== session.lastPad) {
      if (pad === RUNE_SEQUENCE[session.progress]) session.progress++;
      else { session.progress = 0; session.mistakes++; if (session.mistakes >= 3) session.status = 'lost'; }
    }
    session.lastPad = pad;
  } else if (session.id === 'maze') {
    session.progress = session.collected.size;
    if (session.progress === 3 && distance(position, maze.exit) < 0.58) session.progress = 4;
  }
  if (!session.previous) session.previous = { ...position };
  else { session.previous.x = position.x; session.previous.y = position.y; session.previous.z = position.z; }
  checkWin(session);
  return session;
}

export function getQuestContact(session, state, time) {
  if (!session || session.status !== 'running' || time >= session.endsAt || state.mode && state.mode !== 'walk' || state.seated || state.position.y > 1.5) return null;
  let points, radius, kind = 'contact';
  if (session.id === 'lanterns') { points = LANTERN_OFFSETS.map(offset => questPoint(session.definition, offset)); radius = 1.05; }
  else if (session.id === 'giant') {
    if (!state.night || (state.scale || 1) < 2.5) return null;
    points = ROCK_OFFSETS.map(offset => questPoint(session.definition, offset)); radius = 2.45; kind = 'strike';
  } else if (session.id === 'maze') { points = maze.runes; radius = .57; }
  else if (session.id === 'ghosts') { points = GHOST_OFFSETS.map(offset => questPoint(session.definition, offset)); radius = 2.15; }
  else return null;
  const candidates = points.map((position, index) => ({ id: `${session.id}:${index}`, index, position, kind, distance: distance(state.position, position) }))
    .filter(item => !session.collected.has(item.index) && item.distance < radius && (session.id !== 'ghosts' || ghostVisible(item.index, time)));
  candidates.sort((a, b) => a.distance - b.distance);
  return candidates[0] ?? null;
}

export function actQuest(session, action, state, time) {
  tickQuest(session, state, time);
  if (session.status !== 'running' || state.mode && state.mode !== 'walk' || state.seated) return false;
  if (action.type === 'contact') {
    const target = getQuestContact(session, state, time);
    if (!target || target.id !== action.target || target.kind !== action.kind) return false;
    session.collected.add(target.index); session.progress = session.collected.size;
    if (session.id === 'giant') session.brokenAt[target.index] = time;
  } else if (session.id === 'altar' && action.type === 'element') {
    const target = { x: session.definition.center.x, y: 1.65, z: session.definition.center.z };
    if (!state.night || !aimedAtAltar(state.position, action.direction, target, state.scale || 1)) return false;
    if (action.element === ALTAR_SEQUENCE[session.progress]) session.progress++;
    else { session.progress = 0; session.mistakes++; if (session.mistakes >= 3) session.status = 'lost'; }
  } else return false;
  checkWin(session);
  return true;
}

export function questResult(session, time) {
  const success = session.status === 'won';
  return { id: session.id, success, score: session.progress * 100 + (success ? 200 + Math.max(0, Math.ceil(session.endsAt - time)) * 5 : 0), summary: success ? `挑战完成，用时 ${(time - session.startedAt).toFixed(1)} 秒` : `挑战结束，完成 ${session.progress}/${session.definition.goal}` };
}
