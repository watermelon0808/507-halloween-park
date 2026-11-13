import { ZONES, ZONE_POOLS, ACADEMY_FIELD, SKY_UNDERSIDE_PROFILE, getZoneColliders, isInZone } from './seven-zone-layout.js';
import { sampleActionPath } from './action-rules.js';
import { isInOcean, isInOceanCityAir } from './ocean-rules.js';
import { signatureSpec } from './zone-variants.js';
export { ZONES, ZONE_POOLS, ACADEMY_FIELD };

const point = (x, y, z) => ({ x, y, z });
export const WORLD_BOUNDS = Object.freeze({ minX: -680, maxX: 1180, minZ: -1000, maxZ: 210 });
export const QUIDDITCH = Object.freeze({ duration: 300, countdown: 4, goalScore: 10, snitchScore: 50, ballSpeed: 28, gravity: 2.2, pickupRadius: 2.5, catchRadius: 2.8 });
export const ZONE_TRAIN = Object.freeze({ id: 'academy-express', name: '黑月学院特快', duration: 24, boarding: point(0, 0, -112), destination: { ...ZONES.academy.spawn }, path: [point(0, 0, -112), point(172, 0, -112), point(190, 0, -240), point(300, 0, -280), point(430, 0, -310), point(430, 0, -338)] });
export function getZoneTrainPose(progress) {
  const p = Math.max(0, Math.min(1, progress)), ease = value => value * value * (3 - 2 * value), position = sampleActionPath(ZONE_TRAIN.path, ease(p));
  const a = sampleActionPath(ZONE_TRAIN.path, ease(Math.max(0, p - .001))), b = sampleActionPath(ZONE_TRAIN.path, ease(Math.min(1, p + .001)));
  return { position, yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)) };
}
const at = (id, x, z, height = 0) => point(ZONES[id].origin.x + x, ZONES[id].floor + height, ZONES[id].origin.z + z);
const spot = (id, index) => ({ ...ZONES[id].activitySpots[index].position });
const target = (id, name, position, kind, stage, extra = {}) => ({ id, name, position, kind, stage, radius: 3.4, ...extra });
const mineOrePosition = { ...spot('underground', 2), x: spot('underground', 2).x - 4 };
export const MINECART_PATH = Object.freeze([at('underground', 28, -78), at('underground', 70, -45), at('underground', 70, 44), at('underground', 46, 53), at('underground', 0, 53)]);
export const ZONE_GAMEPLAY = Object.freeze({
  sky: {
    id: 'sky', name: '逆风六环飞行试炼', duration: 120, ordered: true,
    stages: [{ name: '穿越立体风廊', instruction: 'F 骑扫帚，按箭头顺序真正穿过六个风环；空格升、T 降。' }, { name: '着陆封存航迹', instruction: '飞回终点平台，F 降落后按 E 封存成绩。' }],
    targets: [[-25, 55, 7], [-62, 20, 15], [-58, -48, 24], [2, -72, 18], [63, -24, 10], [48, 48, 22]].map(([x, z, h], i, list) => {
      const previous = i ? list[i - 1] : [-3, 88, 0], dx = x - previous[0], dz = z - previous[1], length = Math.hypot(dx, dz);
      return target(`sky-ring-${i}`, `第 ${i + 1} 风环`, at('sky', x, z, h), 'flight', 0, { radius: 3.2, normal: { x: dx / length, y: 0, z: dz / length }, template: 'mission-flight-ring', checkpoint: i === 2 });
    }).concat(target('sky-finish', '航迹封存台', spot('sky', 0), 'contact', 1, { template: 'mission-sky-seal', requireMode: 'walk' })),
    hazards: [{ id: 'sky-wind-gate', position: at('sky', 30, -48, 13), radius: 5, templateRadius: 4, period: 7, warning: 1.2, activeFor: 1.5, template: 'mission-wind' }],
  },
  ocean: {
    id: 'ocean', name: '深海采集与潮汐机关', duration: 0, ordered: false,
    stages: [{ name: '出城潜采', instruction: '从西气闸进入海水，潜到不同深度，靠近三株珊瑚按 E 采样。' }, { name: '重启潮汐泵', instruction: '回到城内潮汐轮，等指针进入亮区按 E；只在对准时生效。' }],
    targets: [target('ocean-coral-0', '浅水月珊瑚', point(444, -46, -11), 'collect', 0, { requireMode: 'dive', template: 'mission-coral' }), target('ocean-coral-1', '深槽蓝珊瑚', point(433, -51, -27), 'collect', 0, { requireMode: 'dive', template: 'mission-coral' }), target('ocean-coral-2', '回流金珊瑚', point(439, -48, 15), 'collect', 0, { requireMode: 'dive', template: 'mission-coral' }), target('ocean-tide-wheel', '潮汐调压轮', spot('ocean', 0), 'timing', 1, { requireMode: 'walk', period: 5.2, window: 1.4, template: 'mission-valve' })],
  },
  underground: {
    id: 'underground', name: '熔脉矿井与归途矿车', duration: 0, ordered: true,
    stages: [{ name: '解除矿井制动', instruction: '走到刹车台，按 E 拉下制动杆。' }, { name: '水冷熔脉', instruction: '瞄准冷却炉的发光口，用 X 水流降温。' }, { name: '穿越熔岩喷口', instruction: '观察红色喷口预警，趁熄灭时靠近矿核按 E 取矿。' }, { name: '矿车归途', instruction: '到矿车旁按 E，跨坐后沿轨道返回；到站才结算。' }],
    targets: [target('mine-brake', '矿井制动杆', spot('underground', 0), 'contact', 0, { requireMode: 'walk', template: 'mission-lever' }), target('mine-cooler', '熔脉冷却炉', spot('underground', 1), 'element', 1, { element: 'water', template: 'mission-cooler' }), target('mine-ore', '熔脉矿核', mineOrePosition, 'collect', 2, { requireMode: 'walk', template: 'mission-crystal' }), target('mine-cart', '归途矿车', MINECART_PATH[0], 'cart', 3, { requireMode: 'walk', template: 'mission-minecart' })],
    hazards: [{ id: 'mine-lava', position: mineOrePosition, radius: 5.5, templateRadius: 4.4, period: 6, warning: 1.2, activeFor: 2, template: 'mission-lava' }],
    minecart: { path: MINECART_PATH, windup: 1.2, duration: 12, recovery: .6 },
  },
  forest: {
    id: 'forest', name: '幻兽诱饵与密林追逐', duration: 180, ordered: false,
    stages: [{ name: '辨识兽踪', instruction: '靠近两处痕迹按 E 调查，先弄清幻兽的习性。' }, { name: '布置诱饵', instruction: '到诱饵台按 E；兽影现身后会先蓄势再追逐。' }, { name: '冲向庇护树', instruction: '保持步行或奔跑，用 WASD 与 Shift 拉开距离，把幻兽引到庇护树的光圈。' }],
    targets: [target('forest-track-0', '苔光足迹', spot('forest', 0), 'contact', 0, { template: 'mission-tracks' }), target('forest-track-1', '银叶爪痕', spot('forest', 1), 'contact', 0, { template: 'mission-tracks' }), target('forest-bait', '月莓诱饵台', { ...spot('forest', 1), x: spot('forest', 1).x + 5 }, 'bait', 1, { requireMode: 'walk', template: 'mission-bait' }), target('forest-sanctuary', '庇护树', spot('forest', 2), 'escape', 2, { radius: 5, template: 'mission-sanctuary' })],
    beast: { template: 'mission-beast', speed: 5.1, windup: 1.5, catchRadius: 2.2 },
  },
  academy: {
    id: 'academy', name: '黑月三元素学业', duration: 0, ordered: true,
    stages: [{ name: '火焰定向', instruction: '瞄准第一祭台，按 Z 蓄势释放火焰。' }, { name: '水流引导', instruction: '瞄准第二祭台，按 X 引导水流。' }, { name: '雷电聚能', instruction: '瞄准第三祭台，按 C 举手聚雷。' }],
    targets: ['fire', 'water', 'lightning'].map((element, i) => target(`academy-objective-${i}`, ['火焰祭台', '水流祭台', '雷电祭台'][i], spot('academy', i), 'element', i, { element, template: 'mission-academy-seal' })),
  },
  ancient: {
    id: 'ancient', name: '百鬼身份与三更驱咒', duration: 0, ordered: false,
    stages: [{ name: '收集证词', instruction: '与两位见证者近身调查，记录身份、先后与元素线索。' }, { name: '按证词驱咒', instruction: '推断三位幽影的身份与顺序，瞄准施放对应元素；错误会留下可预判的反噬。' }],
    targets: [target('ancient-witness-0', '守更人证词', spot('ancient', 0), 'clue', 0, { template: 'mission-evidence', text: '先送无影的纸伞，再解铜铃的束缚，最后温暖残灯。' }), target('ancient-witness-1', '渡河人证词', spot('ancient', 1), 'clue', 0, { template: 'mission-evidence', text: '纸伞借水归河，铜铃以雷断咒，残灯以火续光。' }), target('ancient-umbrella', '纸伞客', { ...spot('ancient', 2), x: spot('ancient', 2).x - 6 }, 'exorcise', 1, { element: 'water', order: 0, template: 'mission-ghostA' }), target('ancient-bell', '铜铃客', spot('ancient', 2), 'exorcise', 1, { element: 'lightning', order: 1, template: 'mission-ghostB' }), target('ancient-lantern', '残灯客', { ...spot('ancient', 2), x: spot('ancient', 2).x + 6 }, 'exorcise', 1, { element: 'fire', order: 2, template: 'mission-ghostC' })],
  },
  anime: {
    id: 'anime', name: '结界裂隙守卫战', duration: 0, ordered: true,
    stages: [{ name: '水破结界', instruction: '瞄准水纹封印施放 X 水流，打开裂隙。' }, { name: '破甲守卫', instruction: '按弱点提示瞄准施法；地面出现攻击圈后用 WASD 移开。' }, { name: '冷却守卫', instruction: '守卫会轮换元素弱点，观察护甲颜色与文字再出手。' }, { name: '终封裂隙', instruction: '击败最后的守卫；失败回最近检查点，保留已完成阶段。' }],
    targets: [target('anime-barrier', '水纹封印', spot('anime', 0), 'element', 0, { element: 'water', template: 'mission-anime-seal' }), ...[0, 1, 2].map(i => target(`anime-guard-${i}`, ['裂隙哨兵', '结界骑士', '裂隙守望者'][i], i === 0 ? { ...spot('anime', 0), x: spot('anime', 0).x + 8 } : spot('anime', i), 'enemy', i + 1, { template: 'mission-guard', health: [45, 60, 75][i], damage: 15, weakSequence: i === 0 ? ['fire', 'water', 'lightning'] : i === 1 ? ['water', 'lightning', 'fire'] : ['lightning', 'fire', 'water'] }))],
    combat: { warning: 1.2, period: 4.5, attackRadius: 3.4, damage: 25, hitRange: 18, hitRadius: 1.5, bodyRadius: 1.25 },
  },
});
export const ZONE_MISSIONS = ZONE_GAMEPLAY;
export const POOL_MISSIONS = Object.freeze(Object.fromEntries(Object.entries(ZONE_POOLS).map(([id, zone]) => [id, {
  id, name: id === 'trial' ? '镜廊显影与校准试炼' : '荒垣双印考古远征', duration: id === 'trial' ? 90 : 180, ordered: id === 'trial',
  stages: id === 'trial' ? [
    {name:'逆读镜面讲义',instruction:'在讲义台按 E 阅读镜背刻文，记住显影元素与校准方法。'},
    {name:'水显晶核',instruction:'瞄准晶核，按 X 以水流显现隐纹。副本挑战中白天也能施法。'},
    {name:'校准折光仪',instruction:'靠近折光仪，观察指针和金色接触预告；让手触碰时落进亮窗，再按 E 校准。'},
    {name:'领取镜廊凭证',instruction:'走到终点匣前按 E，开盖领取凭证。计时失败保留已完成阶段。'},
  ] : [
    {name:'调查旧营地',instruction:'在测绘台按 E 阅读遗页，确定火印与雷印的所在和解法。'},
    {name:'唤醒双印',instruction:'火印用 Z、雷印用 C 瞄准施放，两枚印可自由选择先后。全部唤醒后保存检查点。'},
    {name:'封存归途',instruction:'回到终点石匣，按 E 对准机关亮窗后开启。失败回本阶段检查点，双印保留。'},
  ],
  targets: [[-34, 30], [32, -10], [-20, -48], [0, -65]].map(([x, z], index) => {
    const position=point(zone.origin.x+x,zone.floor,zone.origin.z+z),key=`${id}-objective-${index}`;
    if(id==='trial')return [
      target(key,'镜背讲义台',position,'clue',0,{template:'mission-trial-log',text:'镜背刻文：先用清水显影晶核，再校准折光仪；金色接触预告进入亮窗时触碰，最后开启凭证匣。',requireMode:'walk'}),
      target(key,'待显影晶核',position,'element',1,{template:'mission-trial-crystal',element:'water'}),
      target(key,'折光校准仪',position,'timing',2,{template:'mission-trial-calibrator',period:3.6,window:.9,requireMode:'walk'}),
      target(key,'镜廊凭证匣',position,'contact',3,{template:'mission-trial-chest',requireMode:'walk'}),
    ][index];
    return [
      target(key,'荒垣测绘台',position,'clue',0,{template:'mission-expedition-log',text:'测绘遗页：暖火唤醒东印，雷光贯通西印。两印没有先后之分；最后按亮窗解开石匣，机关进度留在检查点。',requireMode:'walk'}),
      target(key,'余烬火印',position,'element',1,{template:'mission-expedition-fire-seal',element:'fire'}),
      target(key,'鸣雷古印',position,'element',1,{template:'mission-expedition-storm-seal',element:'lightning'}),
      target(key,'归途机关石匣',position,'timing',2,{template:'mission-expedition-vault',period:5.8,window:1.1,requireMode:'walk'}),
    ][index];
  }),
}])));
export const WORLD_ZONE_MISSIONS = Object.freeze({ ...ZONE_MISSIONS, ...POOL_MISSIONS });
export function getZoneMissionSpec(mission) { return signatureSpec(WORLD_ZONE_MISSIONS[mission?.id], mission); }
export const ZONE_NPCS = Object.freeze([
  ...Object.values(ZONES).map(zone => ({ ...zone.host, zoneId: zone.id, role: `${zone.name}向导`, greeting: `领取「${ZONE_MISSIONS[zone.id].name}」。${ZONE_MISSIONS[zone.id].stages[0].instruction}` })),
  ...Object.values(ZONE_POOLS).map(zone => ({ id: `zone-host-${zone.id}`, zoneId: zone.id, name: zone.id === 'trial' ? '镜廊监考员' : '荒垣探险员', position: { ...zone.spawn, x: zone.spawn.x + 3, z: zone.spawn.z - 4 }, role: '地图池挑战向导', greeting: `这张地图有独立可完成的${POOL_MISSIONS[zone.id].name}。` })),
  { id: 'academy-train-conductor', name: '黑月列车长', zoneId: 'train', role: '学院特快', position: point(3, 0, -118.3), greeting: '学院特快四秒候车，沿铁路进入黑月学院。' },
  { id: 'academy-quidditch-referee', name: '夜枭裁判', zoneId: 'quidditch', role: '3 对 3 飞行赛', position: { ...ACADEMY_FIELD.entrance }, greeting: '每队一名找球手、两名攻守手。缺员由骷髅选手补位，单人也可开赛。' },
]);

export function getWorldZone(point) {
  if (!['x', 'y', 'z'].every(axis => Number.isFinite(point?.[axis]))) return null;
  return [...Object.values(ZONES), ...Object.values(ZONE_POOLS)].find(zone => isInZone(zone.id, point)
    && (zone.id !== 'sky' || point.y >= zone.floor - 2 && point.y <= zone.floor + 70)
    && (zone.id !== 'underground' || point.y >= zone.floor - 2 && point.y <= zone.ceiling + 2)) ?? null;
}
export function getWorldZoneFloor(point) {
  const zone = getWorldZone(point); return zone && zone.id !== 'ocean' ? zone.floor : null;
}
export function getZoneFlightLimits(point) {
  const zone = getWorldZone(point), floor = zone && zone.id !== 'ocean' ? zone.floor : 0;
  let max = zone?.id === 'underground' ? Math.min(floor + 34, zone.ceiling - 2) : floor + 30;
  const sky = ZONES.sky, radius = Math.hypot(point?.x - sky.origin.x, point?.z - sky.origin.z);
  if (zone?.id !== 'sky' && radius <= sky.radius) {
    for (let i = 1; i < SKY_UNDERSIDE_PROFILE.length; i++) {
      const [r0, y0] = SKY_UNDERSIDE_PROFILE[i - 1], [r1, y1] = SKY_UNDERSIDE_PROFILE[i];
      if (radius <= r1) { max = Math.min(max, sky.floor + y0 + (y1 - y0) * (radius - r0) / (r1 - r0) - 2); break; }
    }
  }
  return { min: floor + .8, max, floor };
}
export function isInMissionZone(point, mission) {
  return mission?.id === 'ocean' ? isInOcean(point.x, point.z) && point.y >= -58 && point.y <= 2 : getWorldZone(point)?.id === mission?.id;
}
export function canUseZoneMagic(point, mission = null) { return isInZone('academy', point) || mission?.status === 'active' && ['underground', 'ancient', 'anime', 'trial', 'expedition'].includes(mission.id) && isInMissionZone(point, mission); }
export function getZoneHazardState(hazard, startedAt, time) {
  const cycle = ((time - startedAt) % hazard.period + hazard.period) % hazard.period;
  return { warning: cycle < hazard.warning, active: cycle >= hazard.warning && cycle < hazard.warning + hazard.activeFor, cycle, remaining: hazard.period - cycle };
}
export function getZoneTimingState(target, startedAt, time) {
  const progress = ((time - startedAt) % target.period + target.period) % target.period / target.period;
  return { progress, open: progress >= .5 && progress <= .5 + target.window / target.period };
}
export function getZoneMissionTargets(mission) {
  const definition = getZoneMissionSpec(mission); if (!definition) return [];
  const targets = definition.targets.filter(target => (target.stage || 0) === (mission.phase || 0) && !mission.completed.includes(target.id));
  const current=definition.ordered ? targets.slice(0, 1) : targets;
  return current.map(target=>target.kind==='escort'&&mission.escort?{...target,position:{...mission.escort.position}}:target);
}
export function getZoneAimPoint(target, viewer) {
  const result = { ...target.position, y: target.position.y + (target.kind === 'enemy' ? 2 : 1.5) };
  if (target.kind === 'enemy' && viewer) { const dx = viewer.x - target.position.x, dz = viewer.z - target.position.z, length = Math.hypot(dx, dz) || 1; result.x += dx / length * .85; result.z += dz / length * .85; }
  return result;
}
const colliderCache = new Map([...Object.keys(ZONES), ...Object.keys(ZONE_POOLS)].map(id => [id, getZoneColliders(id)]));
export function resolveWorldZoneStep(current, next, mode = 'walk') {
  const before = getWorldZone(current), zone = getWorldZone(next), blocked = () => ({ position: { x: current.x, y: current.y, z: current.z }, mode, blocked: true });
  if (before && before.id !== 'ocean' && (!zone || zone.id !== before.id) && before.floor !== 0) return blocked();
  if (!zone || zone.id === 'ocean') return { position: { x: next.x, y: next.y, z: next.z }, mode, blocked: false };
  if (!['walk', 'fly'].includes(mode)) return blocked();
  if (mode === 'walk' ? next.y < zone.floor - .02 || next.y > zone.floor + 2.5 : next.y < zone.floor || next.y > getZoneFlightLimits(next).max) return blocked();
  for (const box of colliderCache.get(zone.id) || []) {
    let entry = 0, exit = 1;
    for (const axis of ['x', 'y', 'z']) {
      const name = axis.toUpperCase(), lower = box[`min${name}`] - (axis === 'y' ? 1.8 : .32), upper = box[`max${name}`] + (axis === 'y' ? 0 : .32), delta = next[axis] - current[axis];
      if (Math.abs(delta) < 1e-10) { if (current[axis] <= lower || current[axis] >= upper) { entry = 2; break; } }
      else { const a = (lower - current[axis]) / delta, b = (upper - current[axis]) / delta; entry = Math.max(entry, Math.min(a, b)); exit = Math.min(exit, Math.max(a, b)); }
    }
    if (entry <= exit) return blocked();
  }
  return { position: { x: next.x, y: next.y, z: next.z }, mode, blocked: false };
}

export function getQuidditchGoals() {
  const c = ACADEMY_FIELD.center;
  return [-1, 1].flatMap(side => [-10, 0, 10].map((offset, index) => ({ team: side < 0 ? 'amber' : 'violet', x: c.x + side * 42, y: 10 + index * 4, z: c.z + offset, radius: 2.8 })));
}
export function isInQuidditchField(point, margin = 0) {
  const c = ACADEMY_FIELD.center;
  return Math.abs(point.x - c.x) <= 46 - margin && Math.abs(point.z - c.z) <= 28 - margin && point.y >= 2 && point.y <= 24;
}
export function getSnitchPosition(time) {
  const c = ACADEMY_FIELD.center;
  return point(c.x + Math.sin(time * .41) * 33, 12 + Math.sin(time * .83) * 6, c.z + Math.sin(time * .67 + .8) * 19);
}
