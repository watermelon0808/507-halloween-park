import { EXPANSION_RIDES, ARCADE_STALLS } from './expansion-rules.js';
import { RIDE_DEFS, ALL_TICKET_NPCS } from './ride-state.js';
import { SITES,LAKE_DOCK_HEIGHT } from './adventure-rules.js';
import { QUESTS } from './quest-rules.js';
import { OCEAN_CITY, OCEAN_SITES } from './ocean-rules.js';
import { ZONES, ZONE_POOLS, ZONE_NPCS } from './world-zone-rules.js';
import { REALM_DISCOVERIES } from './realm-discoveries-rules.js';

// The guide and server share the same fixed destinations. No client coordinates
// participate in choosing a landing point.
const catalog = [
  ...Object.values(REALM_DISCOVERIES).map(d=>({id:d.id,name:d.name,kind:'discovery',district:d.id,area:d.id==='ocean'?'city':d.id,position:d.stand,yaw:d.yaw,description:'走到器械正面按 E 查找线索，按提示解机关；I 查看独立见闻册。'})),
  ...Object.entries(RIDE_DEFS).map(([id, ride]) => ({ id, name: ride.name, description: ride.description, district: ride.district || EXPANSION_RIDES[id]?.district || 'center', kind: ride.transport ? 'transport' : 'ride', position: ALL_TICKET_NPCS[id].position })),
  ...ARCADE_STALLS.map(stall => ({ ...stall, kind: 'game' })),
  ...QUESTS.map(quest => ({ ...quest, kind: 'quest' })),
  ...Object.entries(SITES).map(([id, site]) => ({ id, name: site.name, position: site, district: 'center', kind: 'lake', description: '走到湖畔，找向导按 E 交谈。' })),
  { id: 'ocean-diving', name: '海港自由潜水', position: OCEAN_SITES.diving, district: 'ocean', kind: 'ocean', description: '与潜水向导交谈，或按 R 开始自由潜水。' },
  { id: 'city-gate', name: '王城西气闸', position: OCEAN_SITES.gateDry, district: 'ocean', kind: 'explore', description: '沿西门通道步行进出穹顶，城内步行、城外游泳。' },
  { id: 'city-square', name: '王城广场', position: { x: OCEAN_CITY.x, y: OCEAN_CITY.floor, z: OCEAN_CITY.z }, district: 'ocean', kind: 'explore', description: '穹顶内的步行广场与可进入石殿。' },
  { id: 'city-temple', name: '古石殿 · 遗迹探险', position: { x: 530, y: -42, z: -31 }, district: 'ocean', kind: 'ocean', description: '穿过南侧中门，找石殿守望者 E、1，创建或加入1–4人探险队。' },
  { id: 'city-market', name: '珊瑚集市', position: { x: 494, y: -42, z: 9 }, district: 'ocean', kind: 'ocean', description: '与集市NPC交谈，当前暂未开放购买交易。' },
  { id: 'home', name: '主园区入口', position: { x: -2.4, y: 0, z: 78 }, district: 'center', kind: 'home', description: '回到星湖中心南侧的主园区入口。' },
  ...[...Object.values(ZONES), ...Object.values(ZONE_POOLS)].map(zone => ({ id: zone.id, name: zone.name, position: zone.spawn, yaw: Math.atan2(-(zone.origin.x - zone.spawn.x), -(zone.origin.z - zone.spawn.z)) || 0, district: zone.id, kind: 'zone', area: zone.id, description: `抵达${zone.name}的真实场景，找向导接取本区任务。` })),
  { id: 'academy-express', name: '黑月学院列车长', position: ZONE_NPCS.find(npc => npc.zoneId === 'train').position, district: 'north', area: 'park', kind: 'train', description: '向列车长检票，乘实体火车进入黑月学院。' },
  { id: 'academy-field', name: '魁地奇裁判', position: ZONE_NPCS.find(npc => npc.zoneId === 'quidditch').position, district: 'academy', area: 'academy', kind: 'quidditch', description: '3 对 3 飞行赛，可由 NPC 补齐其余位置。' },
];
const npcLandingKinds=new Set(['ride','transport','game','quest','lake','ocean','train','quidditch']);

export const TRAVEL_DESTINATIONS = Object.freeze(catalog.map(({ id, name, description, district, kind, position, area, yaw = 0 }) => Object.freeze({
  id, key: `${kind}:${id}`, name, description, district, kind, yaw,
  area: area || (district === 'ocean' ? (position.y < -10 ? 'city' : 'ocean') : 'park'),
  position: Object.freeze(kind==='lake'&&id==='fishing'?{x:-8.8,y:LAKE_DOCK_HEIGHT,z:24.8}:kind==='train'&&id==='academy-express'?{x:3,y:0,z:-117.2}:{ x: position.x-(kind==='quidditch'?2:0), y: position.y ?? 0, z: position.z+(npcLandingKinds.has(kind)?1.3:0) }),
})));

const destinations = new Map(TRAVEL_DESTINATIONS.map(destination => [destination.key, destination]));

export function getTravelDestination(key) {
  const destination = destinations.get(key);
  return destination ? { ...destination, position: { ...destination.position }, mode: 'walk', yaw: destination.yaw } : null;
}
