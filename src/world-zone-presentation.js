import * as THREE from 'three';
import { getZoneMissionSpec, getZoneMissionTargets, getZoneHazardState, getZoneTimingState, isInMissionZone } from './world-zone-rules.js';
import { ACTION_DEFS, sampleActionPath, isActionBusy } from './action-rules.js';

const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => value * value * (3 - 2 * value);
const pathLengths = new WeakMap();
const contactKinds = new Set(['contact', 'collect', 'timing', 'clue', 'bait', 'cart']);
const distanceTo = (point, target) => Math.hypot(point.x - target.x, point.y - target.y, point.z - target.z);
function nearestTarget(targets, position) {
  return position ? targets.reduce((nearest, target) => !nearest || distanceTo(position, target.position) < distanceTo(position, nearest.position) ? target : nearest, null) : targets[0];
}
export function getMissionInteraction(mission, player, time) {
  if (mission?.status !== 'active' || !player?.position || !isInMissionZone(player.position, mission)) return null;
  const target = nearestTarget(getZoneMissionTargets(mission).filter(target => contactKinds.has(target.kind)), player.position);
  if (!target) return null;
  const distance = distanceTo(player.position, target.position), withinReach = distance <= (target.radius || 3.4);
  let reason = '';
  if (mission.vehicle) reason = '矿车正在行驶，到站后结算';
  else if (time < mission.recoveryUntil) reason = '检查点恢复中，稍后继续';
  else if (mission.endsAt && time >= mission.endsAt) reason = '本轮计时结束，等待检查点恢复';
  else if (player.seated) reason = '先结束乘坐，再操作机关';
  else if (target.requireMode && player.mode !== target.requireMode) reason = target.requireMode === 'dive' ? '需要潜入海水，再靠近采样' : '先按 F 落地或上岸，再操作机关';
  else if(target.requireGateReturn&&!mission.escort?.returned)reason='须真实从西气闸游回城内，地图传送不能代替';
  else if (!withinReach) reason = `靠近${target.name}，还有 ${Math.max(1, Math.ceil(distance - (target.radius || 3.4)))} 米`;
  else if (isActionBusy(player.action, time)) reason = '动作进行中，等器械回应';
  return { target, distance, withinReach, ready: !reason, reason };
}
function pathDistance(path, progress) {
  if (!pathLengths.has(path)) {
    const lengths = [0]; let previous = sampleActionPath(path, 0);
    for (let i = 1; i <= 128; i++) { const p = sampleActionPath(path, i / 128); lengths.push(lengths.at(-1) + Math.hypot(p.x - previous.x, p.y - previous.y, p.z - previous.z)); previous = p; }
    pathLengths.set(path, lengths);
  }
  const lengths = pathLengths.get(path), offset = progress * 128, index = Math.min(127, Math.floor(offset));
  return lengths[index] + (lengths[index + 1] - lengths[index]) * (offset - index);
}
export function getMinecartPose(state, time) {
  const action = state?.action || state, vehicle = action?.kind === 'minecart-ride' ? action : state?.vehicle;
  if (!vehicle?.path) return null;
  const start = vehicle.movementStartAt ?? vehicle.effectAt, end = vehicle.movementEndAt ?? vehicle.endAt ?? vehicle.recoverAt;
  const progress = clamp((time - start) / (end - start));
  const position = sampleActionPath(vehicle.path, smooth(progress));
  const a = sampleActionPath(vehicle.path, smooth(Math.max(0, progress - .001))), b = sampleActionPath(vehicle.path, smooth(Math.min(1, progress + .001)));
  return { position, yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)), progress, distance: pathDistance(vehicle.path, smooth(progress)) };
}
export function getMinecartSeatPose(state, time) {
  const pose = getMinecartPose(state, time); if (!pose) return null;
  const position = new THREE.Vector3(pose.position.x, pose.position.y + 1.2, pose.position.z);
  return { position, target: position.clone().add(new THREE.Vector3(-Math.sin(pose.yaw), 0, -Math.cos(pose.yaw))), up: new THREE.Vector3(0, 1, 0) };
}
export function missionPresentation(mission, time, player = null) {
  const definition = getZoneMissionSpec(mission); if (!definition) return null;
  const targets = getZoneMissionTargets(mission), target = nearestTarget(targets, player?.position), stage = definition.stages?.[mission.phase || 0];
  const interaction = getMissionInteraction(mission, player, time), recovering = time < mission.recoveryUntil;
  const result = {
    title: definition.name, stage: mission.status === 'complete' ? '挑战完成' : `${Math.min((mission.phase || 0) + 1, definition.stages?.length || 1)} / ${definition.stages?.length || 1} · ${stage?.name || '限时挑战'}`,
    instruction: mission.status === 'complete' ? `奖励：${mission.reward?.title || '区域印章'}。可打开手册查看。` : stage?.instruction || '按顺序完成当前目标。',
    target, targets, interaction, progress: `${mission.completed.length} / ${definition.targets.length}`, completed: mission.completed.length, total: definition.targets.length, health: mission.health ?? 100,
    detail: mission.endsAt && mission.status === 'active' ? `剩余 ${Math.max(0, Math.ceil(mission.endsAt - time))} 秒` : '失败回检查点 · 已完成阶段保留',
    warning: '', state: 'active', action: target?.kind === 'flight' ? 'F 飞行 · 空格 / T 调整高度，顺向穿过环心' : ['element', 'enemy', 'exorcise'].includes(target?.kind) ? 'Z 火 · X 水 · C 雷，瞄准释放' : target?.kind === 'escape' ? 'WASD 移动 · Shift 奔跑' : '靠近目标 · E 互动',
  };
  if (mission.status === 'complete') return { ...result, target: null, targets: [], interaction: null, state: 'complete', action: '手册已盖章 · U 选择其他项目', detail: `用时 ${Math.round(mission.completedAt - mission.startedAt)} 秒 · 检查点重试 ${mission.mistakes || 0} 次`, warning: '' };
  if(definition.signature)result.stage=`特色变式 · ${mission.profile==='night'?'夜间':'昼间'}档 · ${result.stage}`;
  if (target?.element && target.kind !== 'exorcise') result.action = `瞄准${target.name} · ${{fire:'Z 火焰',water:'X 水流',lightning:'C 雷电'}[target.element] || '对应元素'}`;
  if (interaction && target === interaction.target) result.action = interaction.ready ? `E ${target.kind === 'clue' ? '记录证词' : target.kind === 'collect' ? '采集' : target.kind === 'cart' ? '检票登车' : target.kind === 'timing' ? '调压' : '操作'} · ${target.name}` : interaction.reason;
  if (mission.id === 'ancient' && mission.phase === 1) result.action = 'U 回看证词 · 推断身份和顺序，瞄准施法';
  if (mission.encounter?.hp !== undefined) result.detail = `守卫 ${mission.encounter.hp} / ${mission.encounter.maxHp} · 弱点：${{ fire: '火 Z', water: '水 X', lightning: '雷 C' }[mission.encounter.weakElement]}`;
  if (time < (mission.encounter?.wetUntil || 0)) result.detail += ` · 湿润 ${(mission.encounter.wetUntil - time).toFixed(1)} 秒`;
  if (time < (mission.encounter?.stunnedUntil || 0)) result.warning = `水雷连锁 · 眩晕 ${(mission.encounter.stunnedUntil - time).toFixed(1)} 秒`;
  const attack = mission.encounter?.attack;
  if (attack && time < attack.hitAt) result.warning = `${(attack.hitAt - time).toFixed(1)} 秒后范围攻击 · 离开预警圈`;
  else if (attack && time <= attack.endsAt) result.warning = '范围攻击正在落下 · 继续避开预警圈';
  if (mission.beast) result.warning = time < mission.beast.startsAt ? `幻兽 ${(mission.beast.startsAt - time).toFixed(1)} 秒后追来 · 准备奔跑` : mission.beast.catchingAt ? '幻兽正在扑击 · 立即拉开距离' : '幻兽在身后 · 把它引到庇护树';
  if(definition.friendly&&mission.beast){result.action='慢行引兽 · 不要疾跑';result.warning=time<(mission.beast.alarmedUntil||0)?'它被疾跑惊动了 · 停步等候':mission.beast.waiting?'幻兽正在等待 · 回到它附近':`信任 ${Math.min(3,mission.beast.trust||0).toFixed(1)} / 3 秒 · 保持三到十米同行`;}
  if(definition.escort&&target?.kind==='escort'){result.action='WASD 游泳 · 空格上浮 / T 下潜';result.warning=mission.escort?mission.escort.waiting?'向导正在等待 · 回到八米内并对齐深度':`跟随潜航员 · 第 ${mission.escort.index} / ${definition.escort.path.length-1} 段`:'先从西气闸出城，在目标附近潜入水中接应';}
  if(target?.combo){result.action='X 水流准备 → 六秒内 C 雷电';result.warning=mission.combo?.targetId===target.id&&time<mission.combo.wetUntil?`祭台湿润 ${(mission.combo.wetUntil-time).toFixed(1)} 秒 · 现在瞄准施放 C`:'先瞄准祭台用 X 湿润；单独雷电不能完成连携';}
  if(definition.counterWindow&&target?.kind==='enemy')result.detail+=time<(mission.encounter?.counterUntil||0)?` · 反击窗口 ${(mission.encounter.counterUntil-time).toFixed(1)} 秒（一次）`:' · 护甲关闭，先躲开落击';
  if(definition.coolingDuration&&mission.phase===2)result.detail+=` · 冷却剩余 ${Math.max(0,Math.ceil((mission.cooledUntil||0)-time))} 秒`;
  if(target?.kind==='flight'&&target.approach&&player?.position){
    const p=player.position,n=target.normal,dx=p.x-target.position.x,dz=p.z-target.position.z,side=dx*n.x+dz*n.z,far=Math.hypot(p.x-target.approach.x,p.z-target.approach.z)>2;
    const onFinal=side>=-10&&side<0&&Math.abs(dx*n.z-dz*n.x)<2&&Math.abs(p.y-target.approach.y)<1.2;
    if(far&&!onFinal){
      const climb=p.y<target.transferHeight-1;result.target={...target,position:climb?{x:p.x,y:target.transferHeight,z:p.z}:{...target.approach,y:target.transferHeight},name:climb?'安全转场 · 先上升到99米':'高空转场 · 到迎环侧上方'};result.warning='先走高空转场廊道，避免从建筑屋顶中间直穿';
    }else if(!onFinal){result.warning='从迎环侧下降到目标高度，再顺向穿过环心';result.target={...target,position:target.approach,name:target.name+' · 迎环引导点'};}
  }
  if (target?.kind === 'timing') {
    const timing = getZoneTimingState(target, mission.stageStartedAt, time);
    const contactAt = player?.action?.kind === 'contact' && isActionBusy(player.action, time) ? Math.max(time, player.action.effectAt) : time + ACTION_DEFS.contact.windup;
    const contact = getZoneTimingState(target, mission.stageStartedAt, contactAt);
    result.timing = timing.progress; result.timingOpen = timing.open; result.timingWindow = target.window / target.period;
    result.timingContact = contact.progress; result.timingContactOpen = contact.open;
    result.warning = contact.open ? '金色触碰预告已进亮窗 · 按 E 操作' : '等金色触碰预告进入亮窗，再按 E';
  }
  for (const hazard of definition.hazards || []) {
    if (mission.id === 'underground' && mission.phase !== 2) continue;
    if (player?.position && distanceTo(player.position, hazard.position) > hazard.radius + 10) continue;
    const state = getZoneHazardState(hazard, mission.startedAt, time);
    if (state.warning) result.warning = '危险范围正在蓄势 · 注意闪避';
    else if (state.active) result.warning = '危险正在生效 · 等待间隙或绕开';
  }
  if (mission.vehicle) { result.action = '已跨坐矿车 · 到站后结算'; result.detail = `矿车 ${Math.max(0, Math.ceil(mission.vehicle.endAt - time))} 秒后到站`; }
  if (recovering) { result.state = 'recovering'; result.warning = `检查点恢复中 · ${Math.max(.1, mission.recoveryUntil - time).toFixed(1)} 秒`; result.action = '已完成阶段保留，恢复后继续当前目标'; }
  if (player?.position && !isInMissionZone(player.position, mission)) { result.state = 'outside'; result.action = '已离开任务区 · 使用下方按钮返回本区入口'; result.warning = ''; }
  return result;
}

// All visible meshes come from Blender templates. This module only places and animates them.
export function createZonePresentation({ scene, getTemplate = () => null } = {}) {
  const root = new THREE.Group(); root.name = 'authored-zone-mission-props'; scene?.add(root);
  const models = new Map(), parts = new Map(), materials = new Map(), completionTimes = new Map(); let attempt = null;
  const turn = new THREE.Quaternion(), axle = new THREE.Vector3(1, 0, 0), spindle = new THREE.Vector3(0, 0, 1);
  const normal = new THREE.Vector3(), front = new THREE.Vector3(0, 0, 1);
  const elementColors = { fire: 0xdc8c57, water: 0x80c6df, lightning: 0xc3b6ed };
  function model(id, template) {
    if (!models.has(id)) {
      const object = getTemplate(template); if (!object) return null;
      object.name = `zone-objective-${id}`; root.add(object); models.set(id, object);
      const hinges = []; object.traverse(node => { if (node.userData.mission_part) { node.matrixAutoUpdate = true; hinges.push({ node, base: node.quaternion.clone() }); } }); parts.set(id, hinges);
      const localMaterials = new Map(); object.traverse(node => { if (!node.isMesh) return; const convert = source => { if (!localMaterials.has(source)) localMaterials.set(source, source.clone()); return localMaterials.get(source); }; node.material = Array.isArray(node.material) ? node.material.map(convert) : convert(node.material); }); materials.set(id, localMaterials);
    }
    return models.get(id);
  }
  function reset() { for (const object of models.values()) object.removeFromParent(); for (const list of materials.values()) for (const material of list.values()) material.dispose(); models.clear(); parts.clear(); materials.clear(); completionTimes.clear(); attempt = null; }
  function update(mission, time, player) {
    if (!mission) { root.visible = false; return; }
    const key = `${mission.id}:${mission.attempt}`; if (attempt !== key) { reset(); attempt = key; }
    root.visible = true;
    const definition = getZoneMissionSpec(mission); if (!definition) return;
    const available = new Set(getZoneMissionTargets(mission).map(target => target.id)), focused = nearestTarget(getZoneMissionTargets(mission), player);
    for (const target of definition.targets) {
      if (!target.template) continue;
      const object = model(target.id, target.template); if (!object) continue;
      object.position.set(target.position.x, target.position.y, target.position.z); object.quaternion.identity(); object.scale.setScalar(1);
      for (const { node, base } of parts.get(target.id) || []) node.quaternion.copy(base);
      const complete = mission.completed.includes(target.id), current = !complete && available.has(target.id), focus = current && focused?.id === target.id;
      object.userData.objectiveState = complete ? 'complete' : current ? 'available' : 'locked'; object.userData.focused = focus;
      object.visible = true;
      const consumed = ['collect', 'exorcise'].includes(target.kind) || target.id === 'anime-barrier';
      let response = 0;
      if (complete) {
        if (!completionTimes.has(target.id)) completionTimes.set(target.id, mission.objectiveTimes?.[target.id] ?? time);
        response = smooth(clamp((time - completionTimes.get(target.id)) / .6));
        const p = clamp((time - completionTimes.get(target.id)) / (target.kind === 'enemy' ? .65 : .45));
        if (consumed) { object.scale.setScalar(Math.max(.001, 1 - smooth(p))); object.visible = p < 1; }
        if (target.kind === 'enemy') { object.rotation.x = -Math.PI / 2 * smooth(p); object.position.y += .45 * Math.sin(p * Math.PI / 2); object.visible = p < 1; }
      } else completionTimes.delete(target.id);
      for (const [source, material] of materials.get(target.id) || []) if (material.emissive) {
        material.emissive.copy(source.emissive); material.color?.copy(source.color);
        const intensity = complete ? target.kind === 'flight' ? .2 : .7 + Math.sin(response * Math.PI) * .7 : focus ? 1.15 + .12 * Math.sin(time * 2) ** 2 : current ? .8 : .22;
        material.emissiveIntensity = source.emissiveIntensity * intensity;
        if (source.emissive.getHex()) {
          if (complete && !consumed) material.emissive.setHex(0x8fb496);
          else if (target.kind === 'enemy' && current && elementColors[mission.encounter?.weakElement]) material.emissive.setHex(elementColors[mission.encounter.weakElement]);
          else if (target.element && target.kind !== 'exorcise') material.emissive.setHex(elementColors[target.element] || source.emissive.getHex());
        }
        if (target.kind === 'enemy' && source.emissive.getHex() && time < (mission.encounter?.stunnedUntil || 0) && current) { material.emissive.setHex(0x91d5ef); material.emissiveIntensity *= 1.3 + .2 * Math.sin(time * 28); }
        if(target.kind==='enemy'&&current&&definition.counterWindow)material.emissiveIntensity*=time<(mission.encounter?.counterUntil||0)?1.8:.45;
        if(target.combo&&current&&mission.combo?.targetId===target.id&&time<mission.combo.wetUntil&&source.emissive.getHex())material.emissive.setHex(elementColors.water);
      }
      if (target.normal) object.quaternion.setFromUnitVectors(front, normal.set(target.normal.x, target.normal.y, target.normal.z));
      if(target.kind==='escort'){
        const p=mission.escort?.position||target.position;object.position.set(p.x,p.y+.08*Math.sin(time*2),p.z);
        object.visible=mission.status==='active';
        const goal=definition.escort.path[mission.escort?.index||1];if(goal)object.rotation.y=Math.atan2(-(goal.x-p.x),-(goal.z-p.z));
      }
      if (target.kind === 'exorcise' && player) object.rotation.y = Math.atan2(-(player.x - target.position.x), -(player.z - target.position.z));
      if (target.kind === 'timing' && (current || complete)) {
        const stopTime = complete ? mission.objectiveTimes?.[target.id] ?? time : time;
        for (const { node, base } of parts.get(target.id) || []) if (['valve-handle', 'calibration-needle'].includes(node.userData.mission_part)) node.quaternion.copy(base).multiply(turn.setFromAxisAngle(spindle, getZoneTimingState(target, mission.stageStartedAt, stopTime).progress * Math.PI * 2));
      }
      for (const { node, base } of parts.get(target.id) || []) {
        if (node.userData.mission_part === 'reward-lid') node.quaternion.copy(base).multiply(turn.setFromAxisAngle(axle, -1.1 * response));
        if (node.userData.mission_part === 'focus-ring') node.quaternion.copy(base).multiply(turn.setFromAxisAngle(spindle, Math.PI / 2 * response));
      }
      if (target.id === 'mine-brake') for (const { node, base } of parts.get(target.id) || []) if (node.userData.mission_part === 'lever-handle') node.quaternion.copy(base).multiply(turn.setFromAxisAngle(axle, complete ? -.65 * smooth(clamp((time - (mission.objectiveTimes?.[target.id] ?? completionTimes.get(target.id))) / .6)) : 0));
      if (target.kind === 'enemy' && current && player) {
        object.rotation.y = Math.atan2(-(player.x - target.position.x), -(player.z - target.position.z));
        const attack = mission.encounter?.attack;
        if (attack && time < attack.hitAt) object.rotation.x = -.12 * Math.sin(clamp(1 - (attack.hitAt - time) / 1.2) * Math.PI / 2);
        if (time < (mission.encounter?.stunnedUntil || 0)) object.rotation.x = .22 + Math.sin(time * 20) * .015;
      }
      if (target.kind === 'cart' && (mission.vehicle || mission.finishedVehicle)) { const pose = getMinecartPose({ vehicle: mission.vehicle || mission.finishedVehicle }, time); if (pose) { object.position.set(pose.position.x, pose.position.y, pose.position.z); object.rotation.y = pose.yaw; object.visible = true; for (const { node, base } of parts.get(target.id) || []) if (node.userData.mission_part === 'wheel') node.quaternion.copy(base).multiply(turn.setFromAxisAngle(axle, -pose.distance / (node.userData.wheel_radius || .3))); } }
    }
    for (const hazard of definition.hazards || []) {
      const object = model(hazard.id, hazard.template); if (!object) continue;
      const phase = getZoneHazardState(hazard, mission.startedAt, time);
      object.position.set(hazard.position.x, hazard.position.y, hazard.position.z);
      object.visible = mission.status === 'active' && (mission.id !== 'underground' || mission.phase === 2) && (phase.active || phase.warning);
      object.scale.setScalar(hazard.radius / (hazard.templateRadius || hazard.radius));
      for (const [source, material] of materials.get(hazard.id) || []) if (material.emissive) material.emissiveIntensity = source.emissiveIntensity * (phase.active ? 1.6 : .4 + .5 * Math.sin(time * 8) ** 2);
    }
    if (mission.beast) {
      const object = model('beast', definition.beast.template);
      if (object) { const p = mission.beast.position, moving = !!mission.beast.moving && time >= mission.beast.startsAt && !mission.beast.catchingAt&&!mission.beast.waiting; object.position.set(p.x, p.y + (moving ? .025 * Math.sin(time * 9) ** 2 : 0), p.z); object.visible = true; if (player) object.rotation.y = Math.atan2(-(player.x - p.x), -(player.z - p.z)); object.rotation.x = mission.beast.catchingAt ? -.12 * clamp(1 - (mission.beast.catchingAt - time) / .8) : 0; for (const { node, base } of parts.get('beast') || []) if (node.userData.mission_part === 'beast-leg') node.quaternion.copy(base).multiply(turn.setFromAxisAngle(axle, moving ? Math.sin(time * 9 + (node.userData.gait_phase || 0)) * .3 : 0)); }
    } else if (models.has('beast')) models.get('beast').visible = false;
    const attack = mission.encounter?.attack, warning = model('attack-warning', mission.id === 'ancient' ? 'mission-ancient-danger' : 'mission-danger-ring');
    if (warning) { warning.visible = !!attack && time <= attack.endsAt; if (attack) { const p = attack.position; warning.position.set(p.x, p.y + .025, p.z); warning.scale.set(attack.radius, 1, attack.radius); } }
  }
  return { update, reset, dispose() { reset(); root.removeFromParent(); } };
}

export function createRemoteMinecarts({ scene, getTemplate = () => null } = {}) {
  const carts = new Map(), axle = new THREE.Vector3(1, 0, 0), turn = new THREE.Quaternion();
  function remove(id) { carts.get(id)?.object.removeFromParent(); carts.delete(id); }
  function update(players, time, selfId, viewer) {
    const present = new Set();
    for (const player of players || []) {
      if (player.id === selfId) continue;
      present.add(player.id);
      const riding = player.action?.kind === 'minecart-ride';
      let cart = carts.get(player.id);
      if (riding && !cart) {
        const object = getTemplate('mission-minecart'); if (!object) continue;
        object.name = `remote-minecart-${player.id}`; const wheels = [];
        object.traverse(node => { if (node.userData.mission_part === 'wheel') { node.matrixAutoUpdate = true; wheels.push({ node, base: node.quaternion.clone() }); } });
        scene?.add(object); cart = { object, wheels }; carts.set(player.id, cart);
      }
      if (!cart) continue;
      if (riding) cart.action = player.action;
      if (cart.action) {
        const pose = getMinecartPose(cart.action, time); if (!pose) continue;
        cart.object.position.set(pose.position.x, pose.position.y, pose.position.z); cart.object.rotation.y = pose.yaw;
        for (const { node, base } of cart.wheels) node.quaternion.copy(base).multiply(turn.setFromAxisAngle(axle, -pose.distance / (node.userData.wheel_radius || .3)));
      }
      const distance = viewer ? Math.hypot(cart.object.position.x - viewer.x, cart.object.position.y - viewer.y, cart.object.position.z - viewer.z) : 0;
      cart.object.visible = distance < 160;
      if (!riding && Math.hypot(player.x - cart.object.position.x, player.y - cart.object.position.y, player.z - cart.object.position.z) > 18) remove(player.id);
    }
    for (const id of carts.keys()) if (!present.has(id)) remove(id);
  }
  return { update, reset() { for (const id of [...carts.keys()]) remove(id); }, dispose() { this.reset(); } };
}
