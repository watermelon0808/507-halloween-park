import { REALM_DISCOVERIES, nearDiscovery, canReachDiscovery, getDiscoveryTiming } from './realm-discoveries-rules.js';

const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
export const createDiscoveryProgress = () => ({ activeId: null, entries: {}, completed: [] });

export function validateDiscoveryCommand(player, command, now=Date.now()/1000) {
  const d = typeof command.zoneId === 'string' && Object.hasOwn(REALM_DISCOVERIES, command.zoneId) ? REALM_DISCOVERIES[command.zoneId] : null;
  if (!d) fail('DISCOVERY_UNKNOWN', '没有找到这处见闻站。');
  if (player.seated || player.mode !== 'walk') fail('DISCOVERY_WALK', '先落地或上岸，再操作见闻器械。');
  if (player.giantUntil>now) fail('DISCOVERY_SIZE', '器械按正常体型设计，请等巨化结束再操作。');
  if (!nearDiscovery(player, d.id)) fail('DISCOVERY_TOO_FAR', '走到见闻器械前，再开始操作。');
  if (!['start', 'reset', 'interact', 'select', 'pulse'].includes(command.action)) fail('DISCOVERY_BAD_ACTION', '没有找到这个见闻操作。');
  if (!canReachDiscovery(player, d.id)) fail('DISCOVERY_STAND', '靠近器械正面操作位，站稳后再触碰手柄。');
  if (['start', 'reset'].includes(command.action)) return d;
  const entry = player.realmDiscoveries?.entries[d.id];
  if (!entry || entry.status !== 'active') fail('DISCOVERY_NOT_STARTED', '先开始这处见闻，再操作机关。');
  const stage = d.stages[entry.stage];
  const expected = { observe: 'interact', sequence: 'select', choice: 'select', timing: 'pulse' }[stage.kind];
  if (command.action !== expected) fail('DISCOVERY_WRONG_CONTROL', '当前步骤需要使用提示中的机关。');
  if (command.action === 'select' && ![1, 2, 3].includes(command.value)) fail('DISCOVERY_BAD_CHOICE', '请选择 1、2 或 3 档。');
  return d;
}

export function applyDiscoveryCommand(player, command, now, actionId) {
  const d = validateDiscoveryCommand(player, command, now);
  const progress = player.realmDiscoveries ??= createDiscoveryProgress();
  let entry = progress.entries[d.id];
  const feedback = (kind, title, message) => ({ kind, title, message, position: { ...d.control }, startAt: now });
  if (command.action === 'start' || command.action === 'reset') {
    if (!entry || command.action === 'reset') entry = progress.entries[d.id] = { id: d.id, status: 'active', stage: 0, sequenceIndex: 0, timingHits: 0, lastTimingCycle: -1, startedAt: now, stageStartedAt: now, mistakes: 0, clue: '', lastChoice: null, lastInteraction: null, completedAt: null };
    progress.activeId = d.id;
    return feedback('success', entry.status === 'complete' ? '见闻已收录' : '见闻开始', entry.status === 'complete' ? d.ending : d.stages[entry.stage].instruction);
  }
  progress.activeId = d.id;
  const stage = d.stages[entry.stage];
  entry.lastInteraction = { kind: command.action, value: command.value ?? null, at: now, actionId };
  let advanced = false, message = '';
  if (stage.kind === 'observe') { entry.clue = stage.clue; advanced = true; message = stage.clue; }
  else if (stage.kind === 'sequence') {
    entry.lastChoice = command.value;
    if (stage.order[entry.sequenceIndex] !== command.value) {
      entry.sequenceIndex = 0; entry.mistakes++;
      return feedback('checkpoint', '顺序还不对', '只重置当前机关；已读线索和其他见闻保留。再对照线索试一次。');
    }
    entry.sequenceIndex++; advanced = entry.sequenceIndex === stage.order.length;
    message = `顺序正确 ${entry.sequenceIndex} / ${stage.order.length}`;
  } else if (stage.kind === 'choice') {
    entry.lastChoice = command.value;
    if (command.value !== stage.answer) { entry.mistakes++; return feedback('checkpoint', '再观察一下', '这件实物与线索不符。可以重看线索，不会扣除其他进度。'); }
    advanced = true; message = '观察判断正确。';
  } else if (stage.kind === 'timing') {
    const timing = getDiscoveryTiming(stage, entry.stageStartedAt, now);
    if (timing.cycle === entry.lastTimingCycle) return feedback('checkpoint', '这一轮已操作', '等指针再转一轮，同一轮不能重复计分。');
    entry.lastTimingCycle = timing.cycle;
    if (!timing.open) { entry.timingHits = 0; entry.mistakes++; return feedback('checkpoint', '节拍未对准', '动作会先蓄势再接触；让准备点落入金区后按空格重试。'); }
    entry.timingHits++; advanced = entry.timingHits === stage.hits;
    message = `节拍命中 ${entry.timingHits} / ${stage.hits}`;
  }
  if (advanced) {
    entry.stage++; entry.sequenceIndex = 0; entry.timingHits = 0; entry.lastTimingCycle = -1; entry.stageStartedAt = now;
    if (entry.stage === d.stages.length) {
      entry.status = 'complete'; entry.completedAt = now;
      if (!progress.completed.includes(d.id)) progress.completed.push(d.id);
      return feedback('success', '七域见闻已收录', d.ending);
    }
    return feedback('success', '这一步完成了', stage.kind === 'observe' ? message : d.stages[entry.stage].instruction);
  }
  return feedback('success', '机关有了回应', message);
}

export function discoverySnapshot(player) {
  const p = player?.realmDiscoveries;
  if (!p) return createDiscoveryProgress();
  return { activeId: p.activeId, completed: [...p.completed], entries: Object.fromEntries(Object.entries(p.entries).map(([id, e]) => [id, { ...e, lastInteraction: e.lastInteraction ? { ...e.lastInteraction } : null }])) };
}
