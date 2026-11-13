// Separate environmental side stories; these never award or replace the 42 park stamps.
const freeze = value => {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
};
const observe = (title, clue) => ({ kind: 'observe', title, clue, instruction: '站到器械前，按 E 掀开线索盖板，观察图案。' });
const sequence = (title, order, instruction) => ({ kind: 'sequence', title, order, instruction });
const choice = (title, answer, instruction) => ({ kind: 'choice', title, answer, instruction });
const timing = (title, hits, period, window, instruction) => ({ kind: 'timing', title, hits, period, window, target: .6, instruction });

export const DISCOVERY_MODEL_PARTS = freeze({
  reveal: { property: 'modelPart', value: 'reveal', pivot: { x: 0, y: 1.65, z: .04 }, axis: 'x', angle: -1.15 },
  selector: { property: 'modelPart', value: 'selector', pivot: { x: 0, y: 1.55, z: .10 }, axis: 'z', angles: [-.9, 0, .9] },
  trigger: { property: 'modelPart', value: 'trigger', pivot: { x: .22, y: 1.2, z: 1.05 }, axis: 'z', travel: -.035 },
  needle: { property: 'modelPart', value: 'needle', pivot: { x: 0, y: 1.83, z: .10 }, axis: 'z' },
  reward: { property: 'modelPart', value: 'reward', pivot: { x: 0, y: 2.05, z: 0 }, axis: 'y' },
});

const definitions = [
  ['sky', '失约风铃的回信', { x: 12, y: 72, z: -330 }, 0,
    ['羽', '月', '星'], '羽饰黄铜风信仪，三片不同形状的风叶与可打开的航邮铭牌。',
    [observe('读风中来信', '信封里的风语：羽先启，星再亮，弯月最后护送回信。'), sequence('排好送信风向', [1, 3, 2], '按 1 / 2 / 3 选择羽、月、星风叶，按风语顺序转动。'), timing('让回信乘风', 2, 2.8, 1.05, '按空格挥动放风柄；预备点进入金区时按下，连续对准两次。')], '风铃终于重新送出迟到的信。'],
  ['ocean', '沉冠信标的潮音', { x: 478, y: -42, z: -30 }, 0,
    ['裂螺', '珊瑚', '黑沙'], '贝壳与侵蚀石灰岩构成的潮音测听器，分层珊瑚滤芯和潮汐表。',
    [observe('翻开旧潜航日志', '日志写着：只有枝状的活珊瑚能净化潮音。裂螺有回声，黑沙会吞掉声音。'), choice('装回净潮滤芯', 2, '观察三种滤芯，按 1 裂螺 / 2 珊瑚 / 3 黑沙，选能净化潮音的一种。'), timing('校准回港信标', 2, 3.1, 1.15, '用空格压下调压柄，让接触点落入金色潮汐窗口，成功两次。')], '潮音穿过穹顶，返航的潜艇有了新的路标。'],
  ['underground', '老矿工的三声钟', { x: -414, y: -42, z: 10 }, 0,
    ['低音', '中音', '高音'], '真实金属音叉、铆接矿钟和手摇调谐器，锤柄与敲击按钮。',
    [observe('查看矿工刻痕', '刻痕不是矿层编号，而是回家暗号：先低，再高，最后中音。'), sequence('复原回家暗号', [1, 3, 2], '按 1 低音 / 2 中音 / 3 高音，按刻痕顺序调谐三声矿钟。'), timing('敲响归班钟', 3, 2.4, .95, '空格蓄势敲钟，让接触落在金区；每轮最多计一次，成功三轮。')], '灰烬里传出归班钟声，老矿工的记录恢复了。'],
  ['forest', '苔角兽的迎客礼', { x: -417, y: 0, z: -405 }, 0,
    ['圆蹄', '三趾', '羽痕'], '树根观察台、三类清晰脚印和可转动的种荚呼哨；不造新活兽。',
    [observe('翻看巡林手记', '手记：苔角兽留下三趾印，听到“长、短、长”的呼哨才愿意靠近。圆蹄与羽痕属于别的访客。'), choice('认出真正来客', 2, '对照实物脚印，按 1 圆蹄 / 2 三趾 / 3 羽痕，选出苔角兽足迹。'), sequence('吹出迎客呼哨', [3, 1, 3], '呼哨档位 1 短 / 2 中 / 3 长，按手记的节奏长度依次转动。')], '林下传来温和的回应，你学会了苔角兽的迎客礼。'],
  ['academy', '失焦星镜的第一课', { x: 418, y: 0, z: -357 }, 0,
    ['火镜', '水镜', '雷镜'], '石铜天文星镜、三片彩色分光镜与手动曝光快门，真实光学支架。',
    [observe('打开旧课本', '页边注：水镜冷却，火镜聚光，雷镜定相。先冷却，后聚光，最后定相。'), sequence('装调三片星镜', [2, 1, 3], '按 1 火镜 / 2 水镜 / 3 雷镜，依课本顺序调好星镜。'), timing('曝光月影底片', 2, 3.2, 1.1, '按空格按下快门，使准备后的接触点落在金区，完成两次曝光。')], '一张清晰的月影底片留在了你的见闻册里。'],
  ['ancient', '无影灯的更次', { x: 922, y: 0, z: 32 }, 0,
    ['第一灯', '第二灯', '第三灯'], '三盏造型不同的纸灯、可见影纹牌和铜更筹台，中心灯缺少影纹。',
    [observe('展开守更人的灯谱', '灯谱：有灯无影者守着秘密。先三更敲门，再一更引路，最后二更送客。'), choice('找出无影灯', 2, '观察三盏灯下的影纹，按 1 / 2 / 3 选出没有影纹的一盏。'), sequence('送走迟归客', [3, 1, 2], '更筹 1 / 2 / 3 对应一更、二更、三更，按灯谱顺序拨动。')], '无影灯有了归处，巷尾的脚步声慢慢远去。'],
  ['anime', '末班站台的遗失票', { x: 904, y: 0, z: -400 }, Math.PI,
    ['日轮票', '弯月票', '星芒票'], '老站台票机、可翻开的缺页时刻表与机械信号臂；无新列车轨路。',
    [observe('翻开失物登记', '登记：失主只在月弯时归来，票角有一道月牙缺口。日轮与星芒都不是他的车票。'), choice('归还正确车票', 2, '观察三张票面，按 1 日轮 / 2 弯月 / 3 星芒，把失物放回正确票槽。'), timing('发出末班信号', 3, 2.6, 1.05, '用空格拉动机械信号臂，准备后的接触点落入金区三次，送出末班信号。')], '票机吐出一张谢笺，末班站台的灯重新亮起。'],
  ['trial', '镜背的真实刻印', { x: -532, y: 0, z: -730 }, 0,
    ['刻印一', '刻印二', '刻印三'], '有厚度的三面暗镜与反刻符号、可揭开的镜背铜盖和刻印轮。',
    [observe('揭开镜背铜盖', '镜背从右到左刻着三、二、一；真正的刻印带三道凹槽，另外两面只是画出的亮纹。'), sequence('逆读镜中顺序', [3, 2, 1], '按 1 / 2 / 3，把镜背看到的三、二、一送入刻印轮。'), choice('保留真实刻印', 3, '观察实物凹槽，按 1 / 2 / 3 选择真正有三道凹槽的刻印。')], '你分清了镜面的亮纹与真正留下的刻痕。'],
  ['expedition', '荒垣测绘员的归路', { x: 542, y: 0, z: -770 }, 0,
    ['西针', '北针', '东针'], '风化测绘桌、刻着方向的铜罗盘与可张开的探险日志，旧路标缩影。',
    [observe('翻开测绘员遗页', '遗页：先定北，再望东，最后收西针；风停时才能把归途坐标封进罗盘。'), sequence('复原归途坐标', [2, 3, 1], '按 1 西针 / 2 北针 / 3 东针，按遗页顺序转动罗盘。'), timing('封存归途', 2, 3.0, 1.15, '按空格压下封存柄，使接触点落入风停的金区，成功两轮。')], '罗盘指回出发的门，测绘员的归路被找回了。'],
];

export const REALM_DISCOVERIES = freeze(Object.fromEntries(definitions.map(([id, name, position, yaw, symbols, theme, stages, ending]) => {
  const local = (x, y, z) => ({ x: position.x + Math.cos(yaw) * x + Math.sin(yaw) * z, y: position.y + y, z: position.z - Math.sin(yaw) * x + Math.cos(yaw) * z });
  return [id, { id, name, zoneId: id, position, yaw, template: `discovery-${id}`, theme, symbols, stages, ending,
    stand: local(0, 0, 1.55), control: local(.22, 1.2, 1.05),
    bounds: { id: `discovery:${id}`, minX: position.x - 1.2, maxX: position.x + 1.2, minY: position.y, maxY: position.y + 2.2, minZ: position.z - .65, maxZ: position.z + .65 },
    model: { origin: { x: 0, y: 0, z: 0 }, forward: '+Z', maxSize: { x: 2.8, y: 2.3, z: 1.9 }, parts: DISCOVERY_MODEL_PARTS,
      interactionPoint: { x: .22, y: 1.2, z: 1.05 }, stand: { x: 0, y: 0, z: 1.55 },
      notes: 'Blender-visible meshes only. Keep the front standing area open. Mark moving keepers with modelPart; preserve pivots. Characters face -Z toward the default +Z front. Engrave symbols 1/2/3 to match the station choices; retain the complete device after success.' },
  }];
})));

export const DISCOVERY_INTERACTION_RADIUS = 2.8;
export function getDiscoveryTiming(stage, stageStartedAt, time) {
  if (stage?.kind !== 'timing') return null;
  const elapsed = Math.max(0, time - stageStartedAt), cycle = Math.floor(elapsed / stage.period), progress = elapsed % stage.period / stage.period;
  return { cycle, progress, open: Math.abs(progress - stage.target) <= stage.window / stage.period / 2 };
}
export function nearDiscovery(player, id, radius = DISCOVERY_INTERACTION_RADIUS) {
  const d = Object.hasOwn(REALM_DISCOVERIES, id) ? REALM_DISCOVERIES[id] : null;
  return !!d && ['x', 'y', 'z'].every(axis => Number.isFinite(player?.[axis])) && Math.hypot(player.x - d.stand.x, player.y - d.stand.y, player.z - d.stand.z) <= radius;
}
export function canReachDiscovery(player, id) {
  const d = REALM_DISCOVERIES[id];
  return nearDiscovery(player, id, .6) && Math.hypot(player.x - d.control.x, player.z - d.control.z) <= .85;
}

export function resolveDiscoveryStep(current, next, mode = 'walk') {
  if (!['x', 'y', 'z'].every(axis => Number.isFinite(current?.[axis]) && Number.isFinite(next?.[axis]))) return { position: { ...current }, mode, blocked: true };
  for (const { bounds: b } of Object.values(REALM_DISCOVERIES)) {
    let enter = 0, exit = 1;
    for (const axis of ['x', 'y', 'z']) {
      const upper = axis.toUpperCase(), lo = b[`min${upper}`] - (axis === 'y' ? 1.8 : .35), hi = b[`max${upper}`] + (axis === 'y' ? 0 : .35), delta = next[axis] - current[axis];
      if (Math.abs(delta) < 1e-10) { if (current[axis] <= lo || current[axis] >= hi) { enter = 2; break; } }
      else { const a = (lo - current[axis]) / delta, c = (hi - current[axis]) / delta; enter = Math.max(enter, Math.min(a, c)); exit = Math.min(exit, Math.max(a, c)); }
    }
    if (enter <= exit) return { position: { x: current.x, y: current.y, z: current.z }, mode, blocked: true };
  }
  return { position: { x: next.x, y: next.y, z: next.z }, mode, blocked: false };
}
