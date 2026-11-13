import { WORLD_ZONE_MISSIONS, getZoneMissionSpec, ZONE_NPCS, ZONES, ACADEMY_FIELD, QUIDDITCH, getQuidditchGoals, getSnitchPosition, isInQuidditchField, getZoneMissionTargets, getZoneHazardState, getZoneTimingState, getZoneAimPoint, isInMissionZone } from './world-zone-rules.js';
import { SIGNATURE_ZONES, variantSeed, signatureSummary } from './zone-variants.js';
import { getZoneColliders } from './seven-zone-layout.js';
import { createAction, getActionPose } from './action-rules.js';
import {POOL_CONTENT_BOUNDS} from './pool-content-layout.js';
import { OCEAN_GATE } from './ocean-rules.js';

const p3 = p => ({ x: p.x, y: p.y, z: p.z });
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
export const createZoneProgress = () => ({ mission: null, completed: [], lessons: [], attempts: 0, signatureResults: {}, _events: [] });
function feedback(player, kind, title, message, now, position = player, element) {
  const mission = player.zoneProgress.mission;
  player.zoneProgress.eventSeq = (player.zoneProgress.eventSeq || 0) + 1;
  const event = { type: 'world-feedback', id: `${player.id || 'player'}:${mission?.attempt || 0}:${player.zoneProgress.eventSeq}`, playerId: player.id, kind, title, message, position: p3(position), startAt: now, ...(element ? { element } : {}), ...(kind === 'hit' && player.action?.id ? { actionId: player.action.id } : {}) };
  if (mission) mission.feedback = event;
  (player.zoneProgress._events ??= []).push(event);
}
export function drainZoneEvents(player) { return player.zoneProgress?._events?.splice(0) || []; }
export function zoneProgressSnapshot(player) {
  if (!player?.zoneProgress) return {};
  const { _events, eventSeq, mission, ...progress } = player.zoneProgress;
  if (!mission) return { ...progress, mission: null };
  const { _previous, _lastTick, _damageAt, _epoch, ...publicMission } = mission;
  const beast = publicMission.beast;
  return { ...progress, mission: { ...publicMission, ...(beast ? { beast: { position: p3(beast.position), startsAt: beast.startsAt, catchingAt: beast.catchingAt, trust: beast.trust || 0, alarmedUntil: beast.alarmedUntil || 0, waiting: !!beast.waiting, moving: !!beast.moving } } : {}) } };
}
function saveCheckpoint(player, mission) {
  mission.checkpoint = { ...p3(player), mode: player.mode, flightType: player.flightType || null };
  mission.checkpointCompleted = [...mission.completed]; mission.checkpointPhase = mission.phase;
  if(mission.variant==='signature')mission.checkpointMetrics={...mission.metrics};
}
export function startZoneMission(player, id, now, options = {}) {
  const base = WORLD_ZONE_MISSIONS[id], npc = ZONE_NPCS.find(n => n.zoneId === id);
  if (!base || !npc) fail('ZONE_UNKNOWN', '这个区域尚未开放。');
  const variant=options.variant??'core';
  if(!['core','signature'].includes(variant)||variant==='signature'&&!SIGNATURE_ZONES.includes(id))fail('ZONE_VARIANT','这个区域没有此玩法档。');
  if (distance(player, npc.position) > 6) fail('ZONE_NPC_TOO_FAR', '请先走到本区向导旁。');
  const data = player.zoneProgress;
  const profile=options.dayMode==='night'?'night':'day',seed=Number.isSafeInteger(options.seed)?options.seed>>>0:variantSeed(`${id}:${now}:${data.attempts+1}`),definition=getZoneMissionSpec({id,variant,profile,seed});
  data.mission = { id, variant, profile, seed, status: 'active', phase: 0, completed: [], objectiveTimes: {}, notes: [], health: 100, startedAt: now, stageStartedAt: now, endsAt: definition.duration ? now + definition.duration : null, completedAt: null, mistakes: 0, attempt: ++data.attempts, guards: {}, encounter: null, beast: null, vehicle: null, metrics:{}, recoveryUntil: now, _previous: p3(player), _lastTick: now, _damageAt: -Infinity, _epoch: player.travelEpoch };
  saveCheckpoint(player, data.mission);
  feedback(player, 'success', '任务已接取', definition.stages?.[0]?.instruction || '按目标顺序完成挑战。', now);
  return data.mission;
}
function active(player, now) {
  const mission = player.zoneProgress.mission;
  if (!mission || mission.status !== 'active') fail('ZONE_NO_MISSION', '请先找向导领取本区任务。');
  if (now < mission.recoveryUntil) fail('ZONE_RECOVERING', '正在检查点恢复，稍后继续。');
  if (mission.endsAt && now >= mission.endsAt) fail('ZONE_TIME_UP', '本轮计时结束，正在回到检查点。');
  return mission;
}
function finishObjective(player, mission, target, now) {
  if (mission.completed.includes(target.id)) return false;
  mission.completed.push(target.id);
  mission.objectiveTimes[target.id] = now;
  const definition = getZoneMissionSpec(mission), before = mission.phase;
  while (mission.phase < (definition.stages?.length || 1) && definition.targets.filter(t => (t.stage || 0) === mission.phase).every(t => mission.completed.includes(t.id))) mission.phase++;
  if (target.text) mission.notes.push(target.text);
  if (mission.completed.length === definition.targets.length) {
    mission.status = 'complete'; mission.completedAt = now; mission.encounter = null; mission.beast = null;
    mission.reward = { title: `${definition.name}印章`, score: Math.max(0, 1000 - Math.round(now - mission.startedAt) - mission.mistakes * 50) };
    if(mission.variant==='signature'){
      mission.summary=signatureSummary(mission,now);
      mission.reward.score=mission.summary.score;
      const records=player.zoneProgress.signatureResults??={},previous=records[mission.id];
      records[mission.id]={runs:(previous?.runs||0)+1,latest:mission.summary,best:!previous?.best||mission.summary.score>previous.best.score?mission.summary:previous.best};
    }
    if (!player.zoneProgress.completed.includes(mission.id)) player.zoneProgress.completed.push(mission.id);
    feedback(player, 'success', '挑战完成 · 已获印章', `${definition.name}，用时 ${Math.round(now - mission.startedAt)} 秒。`, now, target.position);
  } else {
    if (mission.phase !== before) { mission.stageStartedAt = now; mission.encounter = null; }
    if ((mission.phase !== before && target.kind !== 'bait') || target.checkpoint) saveCheckpoint(player, mission);
    feedback(player, 'success', target.text ? '证词已记录' : mission.phase !== before ? '阶段完成' : '目标完成', target.text || definition.stages?.[mission.phase]?.instruction || target.name, now, target.position);
  }
  return true;
}
function recover(player, now, reason) {
  const mission = player.zoneProgress.mission, checkpoint = mission.checkpoint, definition = getZoneMissionSpec(mission);
  mission.completed = [...mission.checkpointCompleted]; mission.phase = mission.checkpointPhase;
  const retained = new Set(mission.completed);
  mission.objectiveTimes = Object.fromEntries(Object.entries(mission.objectiveTimes).filter(([id]) => retained.has(id)));
  mission.notes = definition.targets.filter(target => retained.has(target.id) && target.text).map(target => target.text);
  mission.health = 100; mission.mistakes++; mission.encounter = null; mission.beast = null; mission.vehicle = null;
  mission.combo=null;
  if(mission.variant==='signature')mission.metrics={...mission.checkpointMetrics};
  if(definition.escort)mission.escort=mission.phase>=1?{position:p3(definition.escort.path.at(-1)),index:definition.escort.path.length-1,completed:true,returned:mission.phase>=2,waiting:false}:null;
  for (const guard of Object.values(mission.guards)) { guard.attack = null; guard.counterUntil=0; guard.nextAttackAt = now + 2.5; }
  mission.recoveryUntil = now + 1.2; mission.stageStartedAt = now; mission.endsAt = definition.duration ? now + definition.duration : null;
  mission._previous = p3(checkpoint); mission._epoch = player.travelEpoch;
  Object.assign(player, p3(checkpoint), { mode: checkpoint.mode, flightType: checkpoint.flightType, moving: false });
  feedback(player, 'checkpoint', '已回到检查点', `${reason} 已完成阶段保留，继续当前阶段。`, now);
  return { warp: true, position: p3(checkpoint), mode: checkpoint.mode, flightType: checkpoint.flightType };
}
export function retryZoneMission(player, now) {
  const mission = player.zoneProgress.mission;
  if (!mission || !isInMissionZone(player, mission)) fail('ZONE_RETRY_AREA', '先返回当前挑战区域，再从检查点继续。');
  mission.status = 'active'; return recover(player, now, '重新挑战。');
}
function overheat(player,now) {
  const mission=player.zoneProgress.mission;
  mission.completed=mission.completed.filter(id=>id!=='mine-cooler');delete mission.objectiveTimes['mine-cooler'];
  mission.phase=1;mission.stageStartedAt=now;mission.cooledUntil=0;
  mission.metrics.overheats=(mission.metrics.overheats||0)+1;
  mission.checkpointPhase=1;mission.checkpointCompleted=[...mission.completed];mission.checkpointMetrics={...mission.metrics};
  feedback(player,'checkpoint','炉温回升 · 制动进度保留','返回冷却炉重新用 X 降温，再观察喷口取矿。',now);
}
function tickEscort(player,mission,definition,now,dt,previous,sameEpoch) {
  const spec=definition.escort;if(!spec)return;
  if(mission.phase===0){
    if(!mission.escort&&player.mode==='dive'&&distance(player,spec.path[0])<=spec.followRadius){mission.escort={position:p3(spec.path[0]),index:1,completed:false,returned:false,waiting:false};feedback(player,'success','已接应迷航潜航员','保持相近深度跟随；离开八米时向导会等待。',now);}
    const guide=mission.escort;
    if(guide&&!guide.completed){
      const follows=player.mode==='dive'&&sameEpoch&&distance(player,guide.position)<=spec.followRadius&&Math.abs(player.y-guide.position.y)<=spec.depthTolerance;
      if(!follows&&!guide.waiting)mission.metrics.escortWaits=(mission.metrics.escortWaits||0)+1;
      guide.waiting=!follows;
      if(follows){
        const goal=spec.path[guide.index],length=distance(guide.position,goal),step=Math.min(length,spec.speed*dt);
        if(length>.0001)for(const axis of ['x','y','z'])guide.position[axis]+=(goal[axis]-guide.position[axis])/length*step;
        if(length<=step+.001){
          guide.position=p3(goal);
          if(guide.index<spec.path.length-1)guide.index++;
          else {guide.completed=true;finishObjective(player,mission,definition.targets[0],now);}
        }
      }
    }
  }
  if(mission.phase===1&&mission.escort?.completed&&previous&&sameEpoch&&player.mode==='walk'&&previous.x<OCEAN_GATE.x&&player.x>=OCEAN_GATE.x&&distance(previous,player)<8){
    const t=(OCEAN_GATE.x-previous.x)/(player.x-previous.x),z=previous.z+(player.z-previous.z)*t,y=previous.y+(player.y-previous.y)*t;
    if(Math.abs(z-OCEAN_GATE.z)<=OCEAN_GATE.halfWidth&&y>=OCEAN_GATE.minY-.02&&y<=OCEAN_GATE.maxY){mission.escort.returned=true;feedback(player,'success','西气闸已通过','已真实回到干燥王城，找沉冠司书按 E 交接。',now);}
  }
}
function hurt(player, amount, now, reason) {
  const mission = player.zoneProgress.mission;
  if (now < mission.recoveryUntil || now - mission._damageAt < 1.2) return null;
  mission._damageAt = now; mission.health = Math.max(0, mission.health - amount);
  feedback(player, 'damage', `受到 ${amount} 点伤害`, reason, now);
  return mission.health === 0 ? recover(player, now, reason) : null;
}
export function interactZoneTarget(player, targetId, now) {
  const mission = active(player, now), definition = getZoneMissionSpec(mission), target = definition.targets.find(t => t.id === targetId);
  if (!target || !['contact', 'collect', 'timing', 'clue', 'bait', 'cart'].includes(target.kind)) fail('ZONE_TARGET', '这个目标需要对应的飞行、躲避或施法操作。');
  if (!getZoneMissionTargets(mission).some(t => t.id === target.id)) fail('ZONE_SEQUENCE', '先完成当前阶段，已完成的机关不会重置。');
  if (player.seated || target.requireMode && player.mode !== target.requireMode || !['walk', 'fly', 'dive', 'swim'].includes(player.mode) || distance(player, target.position) > (target.radius || 3.4)) fail('ZONE_TARGET_TOO_FAR', target.requireMode === 'dive' ? '需要真正潜入海水，靠近珊瑚后再采样。' : '请靠近目标，并使用提示的行动方式。');
  if(target.requireGateReturn&&!mission.escort?.returned)fail('ZONE_GATE_RETURN','请真实从西侧气闸游回城内；地图传送不能代替交接。');
  if(target.id==='mine-ore'&&definition.coolingDuration&&now>=(mission.cooledUntil||0)){overheat(player,now);fail('ZONE_OVERHEAT','炉温已回升，请返回冷却炉用水重新降温。');}
  if (target.kind === 'timing' && !getZoneTimingState(target, mission.stageStartedAt, now).open) { mission.mistakes++; feedback(player, 'damage', '调压未对准', '等指针进入亮区再按 E；已采集样本保留。', now, target.position); fail('ZONE_TIMING', '指针没有对准亮区，观察节奏后再试。'); }
  if (target.id === 'mine-ore' && getZoneHazardState(definition.hazards[0], mission.startedAt, now).active) fail('ZONE_HAZARD', '熔岩正在喷发，等待预警和喷发结束再取矿。');
  if (target.kind === 'cart') {
    if (mission.vehicle) fail('ZONE_VEHICLE_BUSY', '矿车已经检票，等待到站。');
    const spec = definition.minecart;
    mission.vehicle = { id: `minecart-${player.id}-${mission.attempt}`, startAt: now, effectAt: now + spec.windup, endAt: now + spec.windup + spec.duration, path: spec.path, targetId: target.id };
    feedback(player, 'success', '矿车检票成功', '先跨坐抓稳扶手，随后沿真实轨道返回。', now, target.position);
    return { minecart: mission.vehicle };
  }
  if (target.kind === 'bait') {
    mission.beast = { position: { ...p3(player), z: player.z + 9 }, startsAt: now + definition.beast.windup, catchingAt: null, moving:false, trust:0, trail: [p3(player)] };
    if(definition.friendly)mission.beast.speedSamples=[{x:player.x,z:player.z,time:now}];
  }
  return finishObjective(player, mission, target, now);
}
function intersectsBox(a, b, box) {
  let entry = 0, exit = 1;
  for (const axis of ['x', 'y', 'z']) {
    const suffix = axis.toUpperCase(), low = box[`min${suffix}`], high = box[`max${suffix}`], d = b[axis] - a[axis];
    if (Math.abs(d) < 1e-10) { if (a[axis] <= low || a[axis] >= high) return false; }
    else { const x = (low - a[axis]) / d, y = (high - a[axis]) / d; entry = Math.max(entry, Math.min(x, y)); exit = Math.min(exit, Math.max(x, y)); }
    if (entry > exit) return false;
  }
  return entry < .999 && exit > .001;
}
export function zoneElementRayHit(player, target, direction, origin, range = 18) {
  const length = direction && Math.hypot(direction.x, direction.y, direction.z); if (!Number.isFinite(length) || length < .01) return null;
  const d = { x: direction.x / length, y: direction.y / length, z: direction.z / length }, end = getZoneAimPoint(target, player);
  const along = (end.x - origin.x) * d.x + (end.y - origin.y) * d.y + (end.z - origin.z) * d.z;
  if (along <= .5 || along > range || distance(origin, end) ** 2 - along ** 2 > (target.kind === 'enemy' ? 1.5 : 1.8) ** 2) return null;
  const hit = { x: origin.x + d.x * along, y: origin.y + d.y * along, z: origin.z + d.z * along };
  if ((getZoneColliders(player.zoneProgress.mission.id) || []).some(box => intersectsBox(origin, hit, box))) return null;
  return hit;
}
export function learnZoneElement(player, element, direction, now, castOrigin = null, onContact = null) {
  const mission = player.zoneProgress.mission;
  if (!mission || mission.status !== 'active' || !isInMissionZone(player, mission) || now < mission.recoveryUntil || mission.endsAt && now >= mission.endsAt) return false;
  const origin = castOrigin || { x: player.x, y: player.y + 1.35, z: player.z }, definition = getZoneMissionSpec(mission);
  const candidates = definition.targets.filter(t => (t.stage || 0) === mission.phase && !mission.completed.includes(t.id) && ['element', 'enemy', 'exorcise'].includes(t.kind));
  for (const target of candidates) {
    const hit = zoneElementRayHit(player, target, direction, origin, mission.id === 'academy' ? 11 : 18); if (!hit) continue;
    onContact?.();
    if (target.kind === 'enemy') {
      const guard = mission.guards[target.id] ??= { hp: target.health, maxHp: target.health, hits: 0, nextAttackAt: now + 2, attack: null };
      if(definition.counterWindow&&now>=(guard.counterUntil||0)){mission.metrics.armoredHits=(mission.metrics.armoredHits||0)+1;feedback(player,'hit','护甲尚未打开','先躲开预警落击，再在反击窗口命中弱点。',now,hit,element);return false;}
      const weak = target.weakSequence[guard.hits % target.weakSequence.length];
      if (element !== weak) { feedback(player, 'hit', '护甲弹开了法术', `当前弱点：${{ fire: '火焰 Z', water: '水流 X', lightning: '雷电 C' }[weak]}。`, now, hit, element); return false; }
      guard.hp = Math.max(0, guard.hp - target.damage); guard.hits++;
      if(definition.counterWindow){guard.counterUntil=0;mission.metrics.counterHits=(mission.metrics.counterHits||0)+1;}
      if (element === 'water') guard.wetUntil = now + 6;
      const chain = element === 'lightning' && now < (guard.wetUntil || 0);
      if (chain) { guard.stunnedUntil = now + 1.2; if (guard.attack && now < guard.attack.hitAt) guard.attack = null; guard.nextAttackAt = Math.max(guard.nextAttackAt, now) + 1.2; }
      mission.encounter = { targetId: target.id, hp: guard.hp, maxHp: guard.maxHp, weakElement: target.weakSequence[guard.hits % target.weakSequence.length], attack: guard.attack, wetUntil: guard.wetUntil || 0, stunnedUntil: guard.stunnedUntil || 0, counterUntil:guard.counterUntil||0 };
      feedback(player, 'hit', chain ? '水雷连锁·打断' : `弱点命中 · ${target.damage}`, `${target.name}：${guard.hp}/${guard.maxHp}${chain ? ' · 眩晕 1.2 秒' : ''}`, now, hit, element);
      if (!guard.hp) finishObjective(player, mission, target, now);
      return true;
    }
    if(target.combo){
      if(element===target.combo.first){mission.combo={targetId:target.id,wetUntil:now+target.combo.window};feedback(player,'hit','祭台已湿润 · 尚未完成',`六秒内用 C 雷电命中；火焰会蒸干。`,now,hit,element);return true;}
      if(element==='fire'){mission.combo=null;feedback(player,'hit','湿润被蒸干','重新用 X 水流准备，再接 C 雷电。',now,hit,element);return false;}
      if(element!==target.combo.second||mission.combo?.targetId!==target.id||now>=mission.combo.wetUntil){feedback(player,'hit','连携准备不足','先用 X 水流真实命中，再于湿润期内施放 C 雷电。',now,hit,element);return false;}
      mission.metrics.combos=(mission.metrics.combos||0)+1;mission.combo=null;
    }
    const orderedGhost = target.kind === 'exorcise' ? candidates.filter(t => t.kind === 'exorcise').sort((a, b) => a.order - b.order)[0] : null;
    if (target.element !== element || orderedGhost && orderedGhost.id !== target.id) {
      feedback(player, 'hit', '咒纹未解', '回看两条证词，确认身份、顺序与元素；注意即将出现的反噬预警。', now, hit, element);
      if (target.kind === 'exorcise') mission.encounter = { targetId: target.id, attack: { id: `curse-${now}`, position: p3(player), hitAt: now + 1.2, endsAt: now + 1.6, radius: 3.4, hitDone: false } };
      return false;
    }
    if (mission.id === 'academy' && !player.zoneProgress.lessons.includes(element)) player.zoneProgress.lessons.push(element);
    if(target.id==='mine-cooler'&&definition.coolingDuration){mission.cooledUntil=now+definition.coolingDuration;mission.metrics.coolingCycles=(mission.metrics.coolingCycles||0)+1;}
    feedback(player, 'hit', '法术命中机关', target.name, now, hit, element);
    return finishObjective(player, mission, target, now);
  }
  return false;
}
export function resolveZoneEncounterStep(current, next, mission) {
  if (!mission || !['active','complete'].includes(mission.status)) return { position: p3(next), blocked: false };
  for(const target of getZoneMissionSpec(mission)?.targets||[]){
    const b=POOL_CONTENT_BOUNDS[target.template];if(!b)continue;
    const p=target.position,box={minX:p.x+b.minX-.35,maxX:p.x+b.maxX+.35,minY:p.y+b.minY-1.8,maxY:p.y+b.maxY,minZ:p.z+b.minZ-.35,maxZ:p.z+b.maxZ+.35};
    if(intersectsBox(current,next,box))return {position:p3(current),blocked:true};
  }
  if(mission.status!=='active')return {position:p3(next),blocked:false};
  const dx = next.x - current.x, dz = next.z - current.z, length = dx * dx + dz * dz;
  const blocked = (getZoneMissionSpec(mission)?.targets || []).filter(t => t.kind === 'enemy' && !mission.completed.includes(t.id) && mission.guards[t.id]?.hp !== 0).some(target => {
    const t = length ? Math.max(0, Math.min(1, ((target.position.x - current.x) * dx + (target.position.z - current.z) * dz) / length)) : 0;
    return Math.abs(next.y - target.position.y) < 4 && Math.hypot(current.x + dx * t - target.position.x, current.z + dz * t - target.position.z) < 1.25;
  });
  return { position: p3(blocked ? current : next), blocked };
}
export function tickZoneProgress(player, now) {
  const mission = player.zoneProgress.mission;
  if (!mission || mission.status !== 'active') return null;
  const definition = getZoneMissionSpec(mission), elapsed=Math.max(.001,now-mission._lastTick),dt = Math.max(0, Math.min(.2, elapsed)); mission._lastTick = now;
  if (!isInMissionZone(player, mission) || player.seated) {
    mission._previous = p3(player); mission._epoch = player.travelEpoch;
    if (mission.vehicle) mission.vehicle = null;
    // Re-entering a region must not resolve an old, no-longer-visible warning.
    // Preserve defeated stages and damage, but give returning players a fresh tell.
    mission.encounter = null;
    for (const guard of Object.values(mission.guards)) { guard.attack = null; guard.counterUntil=0; guard.nextAttackAt = Math.max(guard.nextAttackAt, now + 2.5); }
    return null;
  }
  if (now < mission.recoveryUntil) return null;
  if (mission.endsAt && now >= mission.endsAt) return recover(player, now, '计时结束。');
  if(definition.coolingDuration&&mission.phase===2&&now>=(mission.cooledUntil||0))overheat(player,now);
  if (mission.vehicle) {
    if (player.action?.kind !== 'minecart-ride' && now > mission.vehicle.startAt + .3) { mission.vehicle = null; return null; }
    if (now >= mission.vehicle.endAt && distance(player, mission.vehicle.path.at(-1)) < 3) { const target = definition.targets.find(t => t.id === mission.vehicle.targetId); mission.finishedVehicle = mission.vehicle; mission.vehicle = null; finishObjective(player, mission, target, now); }
    return null;
  }
  const targets = getZoneMissionTargets(mission), flight = targets.find(t => t.kind === 'flight'), previous = mission._previous,sameEpoch=mission._epoch===player.travelEpoch;
  tickEscort(player,mission,definition,now,dt,previous,sameEpoch);
  if (flight && player.mode === 'fly' && !player.seated && previous && mission._epoch === player.travelEpoch && distance(previous, player) <= 8) {
    const a = { ...previous, y: previous.y + 1 }, b = { ...p3(player), y: player.y + 1 }, n = flight.normal;
    const before = (a.x - flight.position.x) * n.x + (a.z - flight.position.z) * n.z, after = (b.x - flight.position.x) * n.x + (b.z - flight.position.z) * n.z;
    if (before < 0 && after >= 0) { const t = -before / (after - before), cross = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t },error=distance(cross,flight.position); if (error <= flight.radius) {if(definition.signature){mission.metrics.rings=(mission.metrics.rings||0)+1;mission.metrics.errorSum=(mission.metrics.errorSum||0)+error;if(error<=flight.precisionRadius)mission.metrics.centerHits=(mission.metrics.centerHits||0)+1;}finishObjective(player, mission, flight, now);} }
  }
  mission._previous = p3(player); mission._epoch = player.travelEpoch;
  for (const hazard of definition.hazards || []) {
    if (mission.id === 'underground' && mission.phase !== 2) continue;
    if (getZoneHazardState(hazard, mission.startedAt, now).active && distance(player, hazard.position) < hazard.radius) { const result = hurt(player, 25, now, '离开正在喷发的危险范围。'); if (result) return result; }
  }
  if (mission.id === 'forest' && mission.phase === 2) {
    if(definition.signature&&!sameEpoch)return recover(player,now,'引兽途中不能用地图传送代替地面同行。');
    if (player.mode !== 'walk') return recover(player, now, '追逐阶段需要沿地面把幻兽引到庇护树。');
    const beast = mission.beast;
    if (beast) beast.moving = false;
    if (beast && now >= beast.startsAt) {
      if (distance(beast.trail.at(-1) || beast.position, player) > .6) beast.trail.push(p3(player));
      if (beast.trail.length > 250) beast.trail.shift();
      const separation=distance(beast.position,player);let groundSpeed=0;
      if(definition.friendly){
        const samples=beast.speedSamples??=[{x:player.x,z:player.z,time:now}];
        samples.push({x:player.x,z:player.z,time:now});
        // Keep the point just before the window so packet bursts cannot become a one-tick sprint.
        while(samples.length>2&&samples[1].time<=now-.8)samples.shift();
        const span=now-samples[0].time;let path=0;
        for(let i=1;i<samples.length;i++)path+=Math.hypot(samples[i].x-samples[i-1].x,samples[i].z-samples[i-1].z);
        if(span>=.55)groundSpeed=path/span;
      }
      if(definition.friendly&&groundSpeed>6.2)beast.alarmedUntil=now+1.2;
      beast.waiting=!!definition.friendly&&(separation>14||now<(beast.alarmedUntil||0));
      if(definition.friendly&&separation<=10&&separation>2.2&&groundSpeed<=6.2&&!beast.waiting)beast.trust=Math.min(3,(beast.trust||0)+dt);
      const goal = beast.trail[0] || player, length = distance(beast.position, goal), move = beast.waiting?0:Math.min(length, definition.beast.speed * dt,definition.friendly?Math.max(0,separation-8.5):Infinity);
      if (length > .001) for (const axis of ['x', 'y', 'z']) beast.position[axis] += (goal[axis] - beast.position[axis]) / length * move;
      if (length < .8 && beast.trail.length) beast.trail.shift();
      if (!definition.friendly&&distance(beast.position, player) <= definition.beast.catchRadius) { beast.catchingAt ??= now + .8; if (now >= beast.catchingAt) return recover(player, now, '幻兽扑中了你。看到蓄势时及时拉开距离。'); } else beast.catchingAt = null;
      beast.moving = move > .001 && !beast.catchingAt;
      const sanctuary = targets.find(t => t.kind === 'escape');
      if (sanctuary && distance(player, sanctuary.position) <= sanctuary.radius && distance(beast.position, sanctuary.position) < 14 && distance(beast.position, player) > definition.beast.catchRadius&&(!definition.friendly||beast.trust>=3)) {if(definition.friendly)mission.metrics.trust=beast.trust;finishObjective(player, mission, sanctuary, now);}
    }
  }
  const enemy = getZoneMissionTargets(mission).find(t => t.kind === 'enemy');
  if (enemy) {
    const guard = mission.guards[enemy.id] ??= { hp: enemy.health, maxHp: enemy.health, hits: 0, nextAttackAt: now + 2, attack: null };
    const weakElement = enemy.weakSequence[guard.hits % enemy.weakSequence.length];
    if (guard.attack && now > guard.attack.endsAt) guard.attack = null;
    if (!guard.attack && now >= guard.nextAttackAt && now >= (guard.stunnedUntil || 0) && distance(player, enemy.position) < 24) { guard.attack = { id: `guard-${mission.attempt}-${now}`, position: p3(player), hitAt: now + definition.combat.warning, endsAt: now + definition.combat.warning + .4, radius: definition.combat.attackRadius, hitDone: false }; guard.nextAttackAt = now + definition.combat.period; }
    mission.encounter = { targetId: enemy.id, hp: guard.hp, maxHp: guard.maxHp, weakElement, attack: guard.attack, wetUntil: guard.wetUntil || 0, stunnedUntil: guard.stunnedUntil || 0, counterUntil:guard.counterUntil||0 };
  }
  const attack = mission.encounter?.attack;
  if (attack && !attack.hitDone && now >= attack.hitAt) {
    attack.hitDone = true;
    if (distance(player, attack.position) < attack.radius) return hurt(player, definition.combat?.damage??definition.curseDamage??25, now, '预警圈在蓄势后落下；看到圈后用 WASD 移开。');
    if(definition.counterWindow&&enemy){const guard=mission.guards[enemy.id];guard.counterUntil=now+definition.counterWindow;mission.encounter.counterUntil=guard.counterUntil;mission.metrics.dodges=(mission.metrics.dodges||0)+1;feedback(player,'success','闪避成功 · 护甲短暂打开',`${definition.counterWindow} 秒内命中当前弱点，可反击一次。`,now);}
  }
  return null;
}

const teams = ['amber', 'violet'];
const sign = team => team === 'amber' ? 1 : -1;
const center = ACADEMY_FIELD.center;
export const QUIDDITCH_HOLD = Object.freeze({ x: .30, y: 1.32, z: -.30 });
export function getQuaffleHandOrigin(slot, action = slot.action, time = 0) {
  const pose = action ? getActionPose(action, time).right : null, hand = pose ? { x: pose[0], y: pose[1], z: pose[2] } : QUIDDITCH_HOLD;
  const yaw = action?.direction ? Math.atan2(-action.direction.x, -action.direction.z) : slot.yaw || 0, c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: slot.x + c * hand.x + s * hand.z, y: slot.y + hand.y, z: slot.z - s * hand.x + c * hand.z };
}
function resetBall(match, now) {
  match.quaffle = { ownerId: null, position: { x: center.x, y: 9, z: center.z }, velocity: { x: 0, y: 0, z: 0 }, freeAt: now + 1 };
}
export function createQuidditch(now) {
  const match = { id: `quidditch-${now}`, status: 'lobby', captainId: null, startAt: null, endAt: null, scores: { amber: 0, violet: 0 }, winner: null, result: null, slots: [], lastTick: now, snitch: getSnitchPosition(0), snitchAvailableAt: null, log: [] };
  for (const team of teams) for (let index = 0; index < 3; index++) match.slots.push({ id: `${team}-${index}`, team, role: index ? 'chaser' : 'seeker', playerId: null, npc: true, name: `${team === 'amber' ? '金队' : '紫队'}骷髅${index + 1}`, x: center.x - sign(team) * 22, y: 8 + index * 2, z: center.z + (index - 1) * 10, yaw: -sign(team) * Math.PI / 2, entered: false, action: null, pending: null, readyAt: 0 });
  resetBall(match, now); return match;
}
export function joinQuidditch(match, player, team = 'amber', role = 'chaser') {
  if (!teams.includes(team) || !['seeker', 'chaser'].includes(role)) fail('QUIDDITCH_ROLE', '请选择金队或紫队，以及找球手或攻守手。');
  const existing = match.slots.find(s => s.playerId === player.id); if (existing) return existing;
  const slot = match.slots.find(s => s.team === team && s.role === role && s.npc);
  if (!slot) fail('QUIDDITCH_FULL', '这个位置已有同学，请选择其他队伍或位置。');
  Object.assign(slot, { playerId: player.id, npc: false, name: player.name, entered: false, ...p3(player) });
  match.captainId ??= player.id; return slot;
}
export function leaveQuidditch(match, playerId, now) {
  if (!match) return;
  const slot = match.slots.find(s => s.playerId === playerId); if (!slot) return;
  if (match.quaffle.ownerId === slot.id) { match.quaffle.ownerId = null; match.quaffle.position = p3(slot); match.quaffle.freeAt = now + .5; }
  Object.assign(slot, { playerId: null, npc: true, name: `${slot.team === 'amber' ? '金队' : '紫队'}替补骷髅`, entered: true, action: null, pending: null });
  if (match.captainId === playerId) match.captainId = match.slots.find(s => !s.npc)?.playerId ?? null;
}
export function startQuidditch(match, playerId, now) {
  if (match.captainId !== playerId) fail('QUIDDITCH_CAPTAIN', '请由最先加入的同学开始比赛。');
  if (match.status === 'running') fail('QUIDDITCH_RUNNING', '比赛已经开始。');
  match.status = 'running'; match.startAt = now + QUIDDITCH.countdown; match.endAt = match.startAt + QUIDDITCH.duration; match.snitchAvailableAt = match.startAt + 25; match.lastTick = now; match.scores = { amber: 0, violet: 0 }; match.winner = match.result = null;
  for (const slot of match.slots) { slot.action = null; slot.pending = null; slot.readyAt = match.startAt; slot.entered = slot.npc; }
  resetBall(match, match.startAt); return match;
}
export function finishQuidditch(match, reason, now) {
  match.status = 'complete'; match.finishedAt = now; match.result = reason;
  match.winner = match.scores.amber === match.scores.violet ? 'draw' : match.scores.amber > match.scores.violet ? 'amber' : 'violet';
  for (const slot of match.slots) { slot.action = null; slot.pending = null; }
}
export function quidditchSlot(match, playerId) { return match?.slots.find(s => s.playerId === playerId) ?? null; }
function requireLive(match, slot, now) {
  if (match?.status === 'running' && now >= match.endAt) finishQuidditch(match, 'time', match.endAt);
  if (!match || match.status !== 'running' || now < match.startAt || !slot) fail('QUIDDITCH_NOT_RUNNING', '先加入队伍并等待比赛开始。');
  if (!isInQuidditchField(slot)) fail('QUIDDITCH_ENTER', '请骑扫帚飞入球场，保持在 2–24 米高度。');
}
export function throwQuaffle(match, slot, direction, now) {
  requireLive(match, slot, now);
  if (slot.role !== 'chaser' || match.quaffle.ownerId !== slot.id) fail('QUIDDITCH_NO_BALL', '攻守手拿到鬼飞球后才能投球或传球。');
  const length = direction && Math.hypot(direction.x, direction.y, direction.z);
  if (!Number.isFinite(length) || length < .01 || length > 1000) fail('BAD_DIRECTION', '投球方向无效。');
  match.quaffle.ownerId = null; match.quaffle.position = getQuaffleHandOrigin(slot, slot.action, now); match.quaffle.freeAt = now + .5;
  match.quaffle.velocity = { x: direction.x / length * QUIDDITCH.ballSpeed, y: direction.y / length * QUIDDITCH.ballSpeed, z: direction.z / length * QUIDDITCH.ballSpeed };
}
export function catchSnitch(match, slot, now) {
  requireLive(match, slot, now);
  match.snitch = getSnitchPosition(Math.max(0, now - match.startAt));
  if (slot.role !== 'seeker') fail('QUIDDITCH_SEEKER', '只有找球手可以捕捉金色飞贼。');
  if (now < match.snitchAvailableAt || distance(slot, match.snitch) > QUIDDITCH.catchRadius) fail('QUIDDITCH_SNITCH_FAR', '靠近现身的飞贼，按 H 伸手捕捉。');
  match.scores[slot.team] += QUIDDITCH.snitchScore; finishQuidditch(match, 'snitch', now); return true;
}
export function stealQuaffle(match, slot, now) {
  requireLive(match, slot, now);
  const owner = match.slots.find(s => s.id === match.quaffle.ownerId);
  if (slot.role !== 'chaser' || !owner || owner.team === slot.team || distance(slot, owner) > 2.8) fail('QUIDDITCH_STEAL_FAR', '飞近持球对手，再按 K 伸手抢球。');
  match.quaffle.ownerId = slot.id; return true;
}
function moveTo(slot, target, speed, dt) {
  const dx = target.x - slot.x, dy = target.y - slot.y, dz = target.z - slot.z, length = Math.hypot(dx, dy, dz) || 1, fraction = Math.min(1, speed * dt / length);
  slot.x += dx * fraction; slot.y += dy * fraction; slot.z += dz * fraction;
  if (Math.hypot(dx, dz) > .01) slot.yaw = Math.atan2(-dx, -dz);
}
export function tickQuidditch(match, players, now) {
  if (!match || match.status !== 'running') return;
  if (now >= match.endAt) { finishQuidditch(match, 'time', match.endAt); return; }
  const dt = Math.max(0, Math.min(.2, now - match.lastTick)); match.lastTick = now;
  const elapsed = Math.max(0, now - match.startAt); match.snitch = getSnitchPosition(elapsed);
  for (const slot of match.slots) if (!slot.npc) {
    const player = players.get(slot.playerId);
    if (!player) leaveQuidditch(match, slot.playerId, now);
    else { Object.assign(slot, p3(player), { yaw: player.yaw, action: player.action }); if (player.mode === 'fly' && player.flightType === 'broom' && isInQuidditchField(player)) slot.entered = true; }
  }
  if (now < match.startAt) return;
  const ball = match.quaffle;
  for (const slot of match.slots) {
    if (!slot.npc) continue;
    if (slot.pending && now >= slot.action.effectAt) {
      const pending = slot.pending; slot.pending = null;
      try { if (pending.type === 'throw') throwQuaffle(match, slot, pending.direction, now); else if (pending.type === 'steal') stealQuaffle(match, slot, now); else catchSnitch(match, slot, now); } catch {}
    }
    if (slot.action && now >= slot.action.endAt) slot.action = null;
    if (slot.action) continue;
    if (slot.role === 'seeker') {
      const target = now < match.snitchAvailableAt ? { x: center.x + Math.sin(elapsed * .5 + sign(slot.team)) * 30, y: 15, z: center.z + sign(slot.team) * 18 } : match.snitch;
      moveTo(slot, target, 8.5, dt);
      if (elapsed > 95 && distance(slot, match.snitch) < 2.5 && now >= slot.readyAt) { slot.action = createAction('contact', now); slot.pending = { type: 'catch' }; slot.readyAt = now + 2; }
    } else {
      const owner = match.slots.find(s => s.id === ball.ownerId);
      if (owner?.id === slot.id) {
        const goal = { x: center.x + sign(slot.team) * 42, y: 14, z: center.z };
        moveTo(slot, { ...goal, x: goal.x - sign(slot.team) * 12 }, 9.5, dt);
        if (distance(slot, goal) < 20 && now >= slot.readyAt) {
          slot.action = createAction('strike', now);
          const origin = getQuaffleHandOrigin(slot, slot.action, slot.action.effectAt), flight = distance(origin, goal) / QUIDDITCH.ballSpeed;
          slot.pending = { type: 'throw', direction: { x: goal.x - origin.x, y: goal.y - origin.y + .5 * QUIDDITCH.gravity * flight * flight, z: goal.z - origin.z } }; slot.readyAt = now + 3;
        }
      } else {
        const target = owner?.team === slot.team ? { x: owner.x - sign(slot.team) * 7, y: 10, z: Math.max(center.z - 24, Math.min(center.z + 24, owner.z + (slot.id.endsWith('1') ? -8 : 8))) } : owner || ball.position;
        moveTo(slot, target, owner ? 8.3 : 9, dt);
        if (owner && owner.team !== slot.team && distance(slot, owner) < 2.4 && now >= slot.readyAt) { slot.action = createAction('contact', now); slot.pending = { type: 'steal' }; slot.readyAt = now + 3; }
      }
    }
  }
  if (match.status !== 'running') return;
  const owner = match.slots.find(s => s.id === ball.ownerId);
  if (owner) { ball.position = getQuaffleHandOrigin(owner, owner.action, now); return; }
  const before = { ...ball.position };
  ball.velocity.y -= QUIDDITCH.gravity * dt;
  for (const axis of ['x', 'y', 'z']) ball.position[axis] += ball.velocity[axis] * dt;
  for (const goal of getQuidditchGoals()) {
    const side = goal.team === 'amber' ? -1 : 1;
    if ((before.x - goal.x) * side < 0 && (ball.position.x - goal.x) * side >= 0) {
      const t = (goal.x - before.x) / (ball.position.x - before.x), y = before.y + (ball.position.y - before.y) * t, z = before.z + (ball.position.z - before.z) * t;
      if (Math.hypot(y - goal.y, z - goal.z) <= goal.radius) { const team = goal.team === 'amber' ? 'violet' : 'amber'; match.scores[team] += QUIDDITCH.goalScore; match.log = [...match.log.slice(-4), { team, at: now, points: 10 }]; resetBall(match, now); return; }
    }
  }
  if (ball.position.y < 3) { ball.position.y = 3; ball.velocity.y = Math.abs(ball.velocity.y) * .5; }
  for (const [axis, limit] of [['x', 46], ['z', 28]]) if (Math.abs(ball.position[axis] - center[axis]) > limit) { ball.position[axis] = center[axis] + Math.sign(ball.position[axis] - center[axis]) * limit; ball.velocity[axis] *= -.65; }
  if (now >= ball.freeAt) {
    const nearby = match.slots.filter(s => s.role === 'chaser' && (s.npc ? elapsed > 5 : s.entered) && distance(s, ball.position) < QUIDDITCH.pickupRadius).sort((a, b) => distance(a, ball.position) - distance(b, ball.position));
    if (nearby[0]) { ball.ownerId = nearby[0].id; ball.velocity = { x: 0, y: 0, z: 0 }; }
  }
}
export function quidditchSnapshot(match, viewerId) {
  if (!match) return null;
  const { lastTick, slots, ...publicMatch } = match;
  return { ...publicMatch, slots: slots.map(({ pending, readyAt, ...slot }) => ({ ...slot })), selfSlotId: slots.find(s => s.playerId === viewerId)?.id ?? null };
}
