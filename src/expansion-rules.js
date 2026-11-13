import { FESTIVAL_RIDES } from './festival-rules.js';
import { DROP_RUN } from './ride-motion.js';
import { WORLD_BOUNDS } from './world-zone-rules.js';

const groundPoint = (x, z) => ({ x, y: 0, z });

export const PARK_BOUNDS = WORLD_BOUNDS;

export const DISTRICTS = Object.freeze({
  west: { name: '南瓜嘉年华', entrance: groundPoint(-64, 25) },
  east: { name: '魔法游乐街', entrance: groundPoint(64, 25) },
  north: { name: '幽林谷', entrance: groundPoint(0, -63) },
  highland: { name: '星雾高地', entrance: groundPoint(0, -116) },
  ocean: { name: '失落海底王国', entrance: groundPoint(292, 42) },
});

export const EXPANSION_RIDES = Object.freeze({
  drop: {
    name: '月坠跳楼机', period: 1, duration: DROP_RUN.duration, cycles: DROP_RUN.cycles, seats: 8, district: 'east',
    position: groundPoint(88, -18), boarding: groundPoint(88, -4),
    ticket: { id: 'drop-guide', name: '月坠检票员', position: groundPoint(91, -4) },
    description: '一轮三次下坠：全高悬停、半高短促坠落，再升顶完成最后一次俯冲。', intensity: '刺激',
  },
  chairs: {
    name: '幽灯飞椅', period: 1, duration: 24, seats: 8, district: 'east',
    position: groundPoint(88, 24), boarding: groundPoint(88, 37),
    ticket: { id: 'chairs-guide', name: '灯铃领航员', position: groundPoint(91, 37) },
    description: '旋转加速升高，吊椅向外展开，随后减速回到地面。', intensity: '刺激',
  },
  cups: {
    name: '咒纹转转杯', period: 1, duration: 18, seats: 6, district: 'west',
    position: groundPoint(-87, 24), boarding: groundPoint(-87, 36),
    ticket: { id: 'cups-guide', name: '茶杯巫师', position: groundPoint(-90, 36) },
    description: '坐进转杯，绕着彩灯旋转；一轮18秒，可随时提前结束。', intensity: '适中',
  },
  saucer: {
    name: '月影飞碟', period: 1, duration: 30, seats: 8, district: 'west',
    position: groundPoint(-89, -17), boarding: groundPoint(-89, -6),
    ticket: { id: 'saucer-guide', name: '月影机长', position: groundPoint(-92, -6) },
    description: '搭上飞碟，在旋转中体验倾斜和起伏。', intensity: '刺激',
  },
  train: {
    name: '幽林观光列车', period: 1, duration: 30, seats: 6, district: 'north',
    position: groundPoint(-25, -89), boarding: groundPoint(-24, -74),
    ticket: { id: 'train-guide', name: '幽林列车长', position: groundPoint(-21, -74) },
    description: '乘小火车穿过林间，沿途看看幽林谷。', intensity: '轻柔',
  },
  raft: {
    name: '星河漂流艇', period: 1, duration: 35, seats: 4, district: 'north',
    position: groundPoint(24, -91), boarding: groundPoint(24, -76),
    ticket: { id: 'raft-guide', name: '星河船长', position: groundPoint(27, -76) },
    description: '和同学坐同一条漂流艇，顺水穿过弯道。', intensity: '适中',
  },
  ...FESTIVAL_RIDES,
});

export const ARCADE_STALLS = Object.freeze([
  { id: 'hoops', name: '南瓜投篮', position: groundPoint(-105, 18), district: 'west', description: '把南瓜投进篮筐，尽量多得分。' },
  { id: 'memory', name: '骷髅翻牌', position: groundPoint(-105, -10), district: 'west', description: '记住翻开的图案，找出相同的一对。' },
  { id: 'targets', name: '鬼火打靶', position: groundPoint(105, -1), district: 'east', description: '瞄准出现的鬼火，在限时内击中更多目标。' },
  { id: 'rhythm', name: '月夜节拍', position: groundPoint(105, 42), district: 'east', description: '跟着节拍按键，保持连击。' },
  { id: 'maze', name: '幽林迷宫', position: groundPoint(0, -82), district: 'north', description: '沿着小路找出口，看看能多快走出迷宫。' },
  { id: 'dash', name: '南瓜躲避赛', position: groundPoint(0, -104), district: 'north', description: '左右躲开滚来的南瓜，坚持到计时结束。' },
]);
