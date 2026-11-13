import * as THREE from 'three';
import { createSkeleton } from './avatar.js';
import { WORLD_ZONE_MISSIONS, getZoneMissionSpec, ZONES, ZONE_POOLS, ZONE_NPCS, ACADEMY_FIELD, getWorldZone, getSnitchPosition, isInMissionZone } from './world-zone-rules.js';
import { SIGNATURE_ZONES, SIGNATURE_NAMES } from './zone-variants.js';
import { isActionBusy } from './action-rules.js';
import { QUIDDITCH_HOLD, getQuaffleHandOrigin, resolveZoneEncounterStep } from './world-zone-state.js';
import { createZonePresentation, createRemoteMinecarts, missionPresentation, getMissionInteraction } from './world-zone-presentation.js';
export { getMinecartPose, getMinecartSeatPose } from './world-zone-presentation.js';

export function worldTargetBearing(position,yaw,target){
  const dx=target.x-position.x,dy=target.y-position.y,dz=target.z-position.z;
  const angle=Math.atan2(-dx,-dz)-(Number.isFinite(yaw)?yaw:0),index=(Math.round(angle/(Math.PI/4))%8+8)%8;
  const arrows=['↑','↖','←','↙','↓','↘','→','↗'],names=['前方','左前方','左侧','左后方','后方','右后方','右侧','右前方'];
  return `${arrows[index]} ${names[index]} · ${Math.round(Math.hypot(dx,dy,dz))}米${Math.abs(dy)>=2?` · ${dy>0?'上升':'下降'}${Math.round(Math.abs(dy))}米`:''}`;
}

function ui() {
  if (typeof document === 'undefined') return null;
  if (!document.getElementById('world-zone-style')) { const link = document.createElement('link'); link.id = 'world-zone-style'; link.rel = 'stylesheet'; link.href = new URL('./world-zone.css', import.meta.url).href; document.head.append(link); }
  const dialog = document.createElement('dialog'); dialog.id = 'world-zone-dialog'; dialog.className = 'panel world-zone-dialog';
  const title = document.createElement('h2'), text = document.createElement('p'), content = document.createElement('div'), close = document.createElement('button');
  title.id = 'world-zone-title'; dialog.setAttribute('aria-labelledby', title.id);
  const requestStatus = document.createElement('p'); requestStatus.id = 'world-zone-request'; requestStatus.setAttribute('role', 'status');
  close.textContent = '返回游玩 · Esc'; close.onclick = () => dialog.close(); dialog.append(title, text, content, requestStatus, close); document.body.append(dialog);
  dialog.addEventListener('keydown', event => { event.stopPropagation(); if (event.code === 'Escape' || event.code === 'KeyU') { event.preventDefault(); dialog.close(); } });
  const hud = document.createElement('section'); hud.id = 'world-zone-hud'; hud.className = 'world-zone-hud';
  const heading = document.createElement('strong'), objective = document.createElement('p'), score = document.createElement('p'), stage = document.createElement('p'), instruction = document.createElement('p'), warning = document.createElement('p'), feedback = document.createElement('p'), progress = document.createElement('progress'), meta = document.createElement('div'), health = document.createElement('span'), count = document.createElement('span');
  const goal = document.createElement('p'), alternatives = document.createElement('p'), actions = document.createElement('div'), details = document.createElement('button'), returnZone = document.createElement('button'), home = document.createElement('button');
  const timing = document.createElement('div'), timingWindow = document.createElement('span'), needle = document.createElement('i'), contactNeedle = document.createElement('b'), timingHelp = document.createElement('p'); timing.className = 'world-zone-timing'; timing.hidden = timingHelp.hidden = true; timing.setAttribute('aria-label', '白针表示当前指针，金针表示手触时刻'); timingHelp.className = 'world-zone-direction'; timingHelp.textContent = '白针当前 · 金针触碰预告 · 蓝窗有效'; timing.append(timingWindow, needle, contactNeedle);
  goal.id = 'world-zone-target'; goal.className = 'world-zone-target'; alternatives.className = 'world-zone-alternatives';
  objective.id = 'world-zone-action'; instruction.id = 'world-zone-instruction'; warning.id = 'world-zone-warning'; feedback.id = 'world-zone-feedback';
  progress.id = 'world-zone-progress'; progress.setAttribute('aria-label', '任务目标完成进度');
  details.id = 'world-zone-details'; details.textContent = '任务与证词 · U'; returnZone.id = 'world-zone-return'; returnZone.textContent = '返回本区入口'; home.id = 'world-zone-home'; home.textContent = '返回主园区'; actions.className = 'world-zone-actions'; actions.append(details, returnZone, home);
  stage.className = 'world-zone-stage'; score.className = 'world-zone-direction'; warning.className = 'world-zone-warning'; feedback.className = 'world-zone-feedback'; feedback.setAttribute('role', 'status'); feedback.setAttribute('aria-live', 'polite'); meta.className = 'world-zone-meta'; meta.append(health, count); progress.max = 100;
  hud.append(heading, stage, progress, meta, goal, alternatives, objective, timing, timingHelp, instruction, score, warning, feedback, actions); hud.hidden = true; document.body.append(hud);
  const open = document.createElement('button'); open.id = 'world-zone-open'; open.textContent = '大世界 · U'; (document.querySelector('.toolbar') || document.body).append(open);
  return { dialog, title, text, content, hud, heading, objective, score, open, stage, instruction, warning, feedback, progress, health, count, goal, alternatives, details, returnZone, home, timing, timingWindow, needle, contactNeedle, timingHelp, requestStatus };
}

export function createWorldZoneClient({ scene, getState, getPlayers = () => [], send, toast = () => {}, release = () => {}, onWarp = () => {}, onTravel = () => {}, getBallObjects = () => null, getPlayerHand = () => null, getTemplate = () => null, onFeedback = () => {}, onComplete = () => {} }) {
  const view = ui(), bots = new Map(), completed = new Set();
  const presentation = createZonePresentation({ scene, getTemplate }), feedbackSeen = new Set();
  const remoteCarts = createRemoteMinecarts({ scene, getTemplate });
  let data = {}, selected = 'sky', requestId = 0, knownId = '', disposed = false, lastDialogSignature = '', missionKey = '', feedbackUntil = 0;
  const pending = new Map();
  const origin = new THREE.Vector3();
  const carryingHands=new Map();
  let lastOwner = null, catchBlend = null, ballInitialized = false, ballMatch = null;
  function handsForSlot(slot, time) {
    if (!slot || data.quidditch?.quaffle.ownerId !== slot.id) { if(slot)carryingHands.delete(slot.id);return null; }
    const s = getState(), action = slot.playerId === (s.myId || knownId) ? s.selfState?.action : slot.action;
    if (isActionBusy(action, time) && ['strike', 'contact'].includes(action.kind)) { carryingHands.delete(slot.id);return null; }
    if(!carryingHands.has(slot.id))carryingHands.set(slot.id,time);
    const p=Math.max(0,Math.min(1,(time-carryingHands.get(slot.id))/.18)),blend=p*p*(3-2*p);
    return { right: blend===1?{...QUIDDITCH_HOLD}:{x:.047+(QUIDDITCH_HOLD.x-.047)*blend,y:.985+(QUIDDITCH_HOLD.y-.985)*blend,z:-.56+(QUIDDITCH_HOLD.z+.56)*blend} };
  }
  function getHandTargets(playerId) { return handsForSlot(data.quidditch?.slots.find(slot => slot.playerId === playerId), getState().time); }
  function requestError(message) { if (view) { view.requestStatus.textContent = message; view.requestStatus.dataset.kind = 'error'; } toast(message); }
  const command = (type, action, extra = {}) => {
    if (pending.size) return false;
    const id = ++requestId;
    pending.set(id, { type, action, expiresAt: (getState().time || 0) + 12 });
    try { if (send({ type, action, requestId: id, ...extra }) === false) throw new Error('offline'); }
    catch { pending.delete(id); requestError('连接暂时中断，操作未确认。请重新连接后再试。'); if (view?.dialog.open) renderDialog(); return false; }
    if (view) { view.requestStatus.textContent = '正在等待器件或向导回应…'; view.requestStatus.dataset.kind = 'pending'; }
    if (view?.dialog.open) renderDialog(); return true;
  };
  function button(label, action, disabled = false, key = label, allowPending = false) {
    if (!view) return;
    const node = document.createElement('button'); node.type = 'button'; node.textContent = label; node.dataset.zoneAction = key; node.disabled = disabled || !allowPending && pending.size > 0; node.onclick = action; view.content.append(node); return node;
  }
  function dialogSignature() { const s = getState(); return JSON.stringify([selected, data.mission?.id, data.mission?.variant, data.mission?.status, data.mission?.phase, data.mission?.completed, data.quidditch?.id, data.quidditch?.status, data.quidditch?.captainId, data.quidditch?.slots.map(slot => [slot.id, slot.playerId]), [...pending.keys()], s.myId || knownId]); }
  function renderDialog() {
    if (!view) return;
    lastDialogSignature = dialogSignature();
    view.content.replaceChildren();
    const s = getState(), match = data.quidditch, slot = match?.slots.find(slot => slot.playerId === (s.myId || knownId));
    view.title.textContent = selected === 'train' ? '黑月学院特快' : selected === 'quidditch' ? '魁地奇 · 3 对 3' : (ZONES[selected] || ZONE_POOLS[selected])?.name || '大世界任务';
    const mission = data.mission, definition = mission?.id===selected?getZoneMissionSpec(mission):WORLD_ZONE_MISSIONS[selected];
    view.text.textContent = selected === 'train' ? '在北门站台列车长旁登车，候车四秒后沿铁路进入学院。途中可用地图返回主园区。' : selected === 'quidditch' ? '每队一名找球手、两名攻守手。缺员由 NPC 补齐。投环 10 分，飞贼 50 分并结束；五分钟到时允许平局。F 骑扫帚，空格升、T 降，K 投球/抢球，L 传球，H 捕捉飞贼。' : `${definition?.name || ''}：${[...new Set(definition?.stages?.map(stage => stage.instruction))].join(' ') || '按顺序完成限时挑战，失败从检查点继续。'}`;
    if (selected === 'train') button('检票登车 · 学院特快', () => command('zone', 'train'), false, 'train');
    else if (selected === 'quidditch') {
      for (const team of ['amber', 'violet']) for (const role of ['seeker', 'chaser']) button(`${team === 'amber' ? '金队' : '紫队'} · ${role === 'seeker' ? '找球手' : '攻守手'}`, () => command('quidditch', 'join', { team, role }), !!slot, `join-${team}-${role}`);
      if (slot) { button('开始比赛 · NPC 补位', () => command('quidditch', 'start'), match.status === 'running' || match.captainId !== slot.playerId); button('退出比赛', () => command('quidditch', 'leave')); }
    } else {
      const same = mission?.id === selected, active = mission?.status === 'active', host = ZONE_NPCS.find(npc => npc.zoneId === selected);
      const nearHost = host && s.player.position.distanceTo(new THREE.Vector3(host.position.x, host.position.y, host.position.z)) <= 6;
      if (same && active) {
        button('继续当前阶段', () => view.dialog.close(), false, 'continue');
        button('从最近检查点重试', () => command('zone', 'retry'), !isInMissionZone(s.player.position, mission) || s.time < mission.recoveryUntil || !!mission.vehicle, 'retry');
      } else {
        button(same && mission?.status === 'complete' ? '再次挑战默认主线' : '领取默认主线', () => command('zone', 'start', { zoneId: selected,variant:'core' }), !nearHost || active, 'start');
        if(SIGNATURE_ZONES.includes(selected))button(`特色变式 · ${SIGNATURE_NAMES[selected]}`,()=>command('zone','start',{zoneId:selected,variant:'signature'}),!nearHost||active,'start-signature');
      }
      const status = document.createElement('p'); status.className = 'world-zone-note';
      status.textContent = same ? `${missionPresentation(mission, s.time).stage} · 已完成 ${mission.completed.length} / ${definition.targets.length} 个目标${mission.status === 'complete' ? ` · ${mission.reward?.title || '区域印章'}已记录` : '，继续不会清除进度。'}` : active ? `正在进行「${getZoneMissionSpec(mission)?.name || '其他区域任务'}」。请先继续或明确放弃，再领取新任务。` : nearHost ? '向导在身边，可选默认主线或特色变式；昼夜档与本轮线索在接取时锁定。' : '领取或重新挑战需要先到本区向导旁。可用下方区域入口前往。';
      view.content.append(status);
      const record=data.signatureResults?.[selected];if(record){const p=document.createElement('p');p.className='world-zone-note';p.textContent=`特色变式完成 ${record.runs} 次 · 最佳 ${record.best.score} 分 · 上轮 ${Math.round(record.latest.elapsed)} 秒 / ${record.latest.mistakes} 次重试；不新增印章种类。`;view.content.append(p);}
      if (mission) { if (!same) button('查看当前任务', () => site(mission.id), false, 'current'); button('放弃当前任务', () => command('zone', 'leave'), false, 'leave'); }
      if (data.mission?.id === selected) for (const note of data.mission.notes || []) { const p = document.createElement('p'); p.className = 'world-zone-note'; p.textContent = note; view.content.append(p); }
      if (selected === 'anime') { button('进入镜廊试炼地图', () => { onTravel('zone:trial'); view.dialog.close(); }); button('进入荒垣远征地图', () => { onTravel('zone:expedition'); view.dialog.close(); }); }
      if (selected === 'academy') button('查看魁地奇报名', () => site('quidditch'));
      if (selected === 'ocean') view.text.textContent += '王城石殿入口另有原来的 1–4 人合作遗迹，可继续挑战。';
    }
    const label = document.createElement('p'); label.textContent = '跨区交通 / 返回'; view.content.append(label);
    for (const zone of [...Object.values(ZONES), ...Object.values(ZONE_POOLS)]) button(`${zone.name}入口`, () => { onTravel(`zone:${zone.id}`); view.dialog.close(); }, false, `travel-${zone.id}`, true);
    button('返回主园区', () => { onTravel('home:home'); view.dialog.close(); }, false, 'home', true);
  }
  function site(id) { selected = id; renderDialog(); release(); if (view && !view.dialog.open) view.dialog.showModal(); }
  function open(id) { site(id || getWorldZone(getState().player.position)?.id || data.mission?.id || 'sky'); }
  if (view) { view.open.onclick = () => open(); view.details.onclick = () => site(data.mission?.id || 'quidditch'); view.returnZone.onclick = () => { if (data.mission) onTravel(`zone:${data.mission.id}`); }; view.home.onclick = () => onTravel('home:home'); }
  function showFeedback(message) {
    if (!message || feedbackSeen.has(message.id) || message.playerId !== (getState().myId || knownId)) return;
    feedbackSeen.add(message.id); if (feedbackSeen.size > 100) feedbackSeen.delete(feedbackSeen.values().next().value);
    feedbackUntil = (message.startAt ?? getState().time ?? 0) + 8;
    if (view) { view.feedback.textContent = `${message.title || ''}${message.message ? ' · ' + message.message : ''}`; view.feedback.dataset.kind = message.kind; }
    onFeedback(message);
  }
  function handle(message) {
    if (disposed) return;
    if (message.type === 'welcome') { knownId = message.id; pending.clear(); }
    if (message.type === 'teleport' || message.type === 'zone-warp') { pending.clear(); if (view) { view.requestStatus.textContent = ''; if (view.dialog.open) view.dialog.close(); } }
    if (message.type === 'action' && message.id === (getState().myId || knownId) && !message.action) pending.clear();
    if (message.type === 'world-feedback') showFeedback(message);
    if (message.type === 'world-result') { pending.delete(message.requestId); if (view) view.requestStatus.textContent = ''; if (view?.dialog.open) view.dialog.close(); }
    if (message.type === 'error' && pending.has(message.requestId)) { pending.delete(message.requestId); requestError(message.message || '操作未完成，请查看目标要求后重试。'); if (view?.dialog.open) renderDialog(); }
    if (message.type === 'action-effect' && message.id === (getState().myId || knownId)) {
      const request = pending.get(message.requestId); pending.delete(message.requestId);
      if (request && view) view.requestStatus.textContent = '';
      if (request && ['start', 'train', 'join'].includes(request.action) && view?.dialog.open) view.dialog.close();
    }
    if (message.worldZone) {
      data = message.worldZone;
      const key = data.mission ? `${data.mission.id}:${data.mission.attempt}` : '';
      if (missionKey !== key) { missionKey = key; if (view) view.feedback.textContent = ''; }
      showFeedback(data.mission?.feedback);
      if (data.mission?.status === 'complete') {
        const key = `${data.mission.id}:${data.mission.attempt}`;
        if (!completed.has(key)) { completed.add(key); toast(`${getZoneMissionSpec(data.mission).name}完成！`); onComplete({ kind: 'zone', id: data.mission.id, ...(data.mission.reward ? { score: data.mission.reward.score } : {}) }); }
      }
      const selfSlot = data.quidditch?.slots.find(slot => slot.playerId === (getState().myId || knownId));
      if (data.quidditch?.status === 'complete' && selfSlot?.entered) {
        const key = `match:${data.quidditch.id}`;
        if (!completed.has(key)) { completed.add(key); onComplete({ kind: 'match', id: 'quidditch', score: data.quidditch.scores[selfSlot.team] }); toast('魁地奇比赛完成，已记录本次成绩。'); }
      }
      if (view?.dialog.open && lastDialogSignature !== dialogSignature()) renderDialog();
    }
    if (message.type === 'zone-warp') Promise.resolve(onWarp(message)).catch(() => toast('区域暂未载入，请刷新重试。'));
  }
  function input(code) {
    if (view?.dialog.open && ['KeyU', 'Escape'].includes(code)) { view.dialog.close(); return true; }
    if (code === 'KeyU') { open(); return true; }
    if (view?.dialog.open) return false;
    const s = getState(), match = data.quidditch, slot = match?.slots.find(slot => slot.playerId === (s.myId || knownId));
    if (slot && match.status === 'running' && ['KeyK', 'KeyL', 'KeyH'].includes(code)) {
      if (isActionBusy(s.selfState?.action, s.time)) { toast('先完成当前动作。'); return true; }
      const direction = { x: -Math.sin(s.yaw) * Math.cos(s.pitch), y: Math.sin(s.pitch), z: -Math.cos(s.yaw) * Math.cos(s.pitch) };
      command('quidditch', code === 'KeyH' ? 'catch' : code === 'KeyL' ? 'pass' : match.quaffle.ownerId === slot.id ? 'shoot' : 'steal', { direction }); return true;
    }
    if (code !== 'KeyE' || data.mission?.status !== 'active') return false;
    const interaction = getMissionInteraction(data.mission, { ...s.player, action: s.selfState?.action }, s.time);
    if (!interaction?.withinReach) return false;
    if (interaction.ready) command('zone', 'interact', { target: interaction.target.id });
    else toast(interaction.reason);
    return true;
  }
  function update(dt, time) {
    if (disposed) return;
    const s = getState(), match = data.quidditch, slot = match?.slots.find(slot => slot.playerId === (s.myId || knownId)), mission = data.mission;
    for (const [id, request] of pending) if (time >= request.expiresAt) { pending.delete(id); requestError('回应超时，尚未确认操作结果。请查看现场状态，再决定是否重试。'); if (view?.dialog.open) renderDialog(); }
    presentation.update(mission && isInMissionZone(s.player.position, mission) ? mission : null, time, s.player.position);
    remoteCarts.update(getPlayers(), time, s.myId || knownId, s.player.position);
    if (view) {
      if (view.feedback.textContent && time > feedbackUntil) view.feedback.textContent = '';
      view.open.hidden = !s.myId && !knownId; view.hud.hidden = !slot && (!mission || mission.status === 'complete' && getWorldZone(s.player.position)?.id !== mission.id);
      view.hud.dataset.state = slot ? match.status : mission?.status || 'idle';
      view.returnZone.hidden = !mission || !!slot; view.details.textContent = slot ? '比赛与返回 · U' : '任务与证词 · U';
      view.heading.textContent = slot ? `魁地奇 · ${slot.team === 'amber' ? '金队' : '紫队'}${slot.role === 'seeker' ? '找球手' : '攻守手'}` : mission ? getZoneMissionSpec(mission).name : '';
      if (slot) {
        view.goal.hidden = view.alternatives.hidden = view.timing.hidden = view.timingHelp.hidden = true;
        view.stage.hidden = view.instruction.hidden = view.warning.hidden = view.progress.hidden = view.health.parentElement.hidden = true;
        view.objective.textContent = match.status === 'lobby' ? '在裁判处开始比赛。单人可玩，其余由 NPC 补齐。' : match.status === 'complete' ? `比赛结束 · ${match.winner === 'draw' ? '平局' : match.winner === 'amber' ? '金队胜' : '紫队胜'}` : time < match.startAt ? `${Math.ceil(match.startAt - time)} 秒后开赛，F 起飞进入球场。` : `剩余 ${Math.max(0, Math.ceil(match.endAt - time))} 秒 · ${slot.role === 'seeker' ? 'H 伸手抓飞贼' : 'K 投球/抢球 · L 传球'}`;
        view.score.textContent = `金队 ${match.scores.amber} : ${match.scores.violet} 紫队 · ${slot.role==='seeker'?'H 伸手捕捉飞贼':match.quaffle.ownerId === slot.id ? '你持有鬼飞球' : '飞近鬼飞球自动接球'}`;
        if(match.status==='running'){
          if(slot.role==='seeker')view.score.textContent+=time<match.snitchAvailableAt?` · 飞贼${Math.max(1,Math.ceil(match.snitchAvailableAt-time))}秒后现身`:` · 飞贼 ${worldTargetBearing(s.player.position,s.yaw,getSnitchPosition(Math.max(0,time-match.startAt)))}`;
          else if(match.quaffle.ownerId!==slot.id)view.score.textContent+=` · 球 ${worldTargetBearing(s.player.position,s.yaw,match.quaffle.position)}`;
        }
      } else if (mission) {
        const state = missionPresentation(mission, time, { ...s.player, action: s.selfState?.action }), target = state.target;
        view.hud.dataset.state = state.state; view.hud.dataset.target = target?.id || ''; view.hud.dataset.phase = String(mission.phase || 0);
        view.stage.hidden = view.instruction.hidden = view.warning.hidden = view.progress.hidden = view.health.parentElement.hidden = false;
        view.stage.textContent = state.stage; view.instruction.textContent = state.instruction; view.objective.textContent = state.action;
        view.health.textContent = `体力 ${state.health} / 100`; view.count.textContent = `目标 ${state.progress}`; view.progress.value = state.total ? state.completed / state.total * 100 : 0;
        view.goal.hidden = !target; view.goal.textContent = target ? `当前目标：${target.name}` : '';
        view.alternatives.hidden = state.targets.length < 2; view.alternatives.textContent = state.targets.length > 1 ? `本阶段还可完成：${state.targets.filter(item => item.id !== target.id).map(item => item.name).join('、')}` : '';
        view.returnZone.textContent = state.state === 'outside' ? '回到当前任务入口' : '返回本区入口';
        view.timing.hidden = view.timingHelp.hidden = state.timing === undefined || state.state !== 'active';
        if (!view.timing.hidden) { view.needle.style.left = `${state.timing * 100}%`; view.contactNeedle.style.left = `${state.timingContact * 100}%`; view.timingWindow.style.left = '50%'; view.timingWindow.style.width = `${Math.min(.5, state.timingWindow) * 100}%`; view.timing.dataset.open = String(state.timingContactOpen); }
        view.warning.textContent = state.warning;
        view.score.textContent = `${state.detail}${target && mission.status === 'active' ? ' · ' + worldTargetBearing(s.player.position, s.yaw, target.position) : ''}`;
      }
    }
    for (const state of match?.slots || []) {
      if (!state.npc) continue;
      let avatar = bots.get(state.id);
      if (!avatar && scene) { avatar = createSkeleton({ npc: true, accent: state.team === 'amber' ? 0xe7b964 : 0xb5a0ec }); bots.set(state.id, avatar); scene.add(avatar.group); }
      if (!avatar) continue;
      avatar.group.position.set(state.x, state.y, state.z); avatar.group.rotation.y = state.yaw; avatar.group.visible = match.status === 'running' && s.player.position.distanceTo(avatar.group.position) < 180;
      avatar.update(dt, { time, broom: true, flightMoving: !state.action, action: state.action, mode: 'fly', handTargets: handsForSlot(state, time) });
    }
    if (!match || match.status !== 'running') for (const avatar of bots.values()) avatar.group.visible = false;
    const objects = getBallObjects();
    if (ballMatch !== match?.id) { ballMatch = match?.id; ballInitialized = false; catchBlend = null; lastOwner = null; }
    if (objects) for (const name of ['quaffle', 'snitch']) {
      const object = objects[name]; if (!object) continue;
      object.visible = !!match && match.status === 'running' && (name !== 'snitch' || time >= match.snitchAvailableAt);
      if (!object.visible) continue;
      let p = name === 'snitch' ? getSnitchPosition(Math.max(0, time - match.startAt)) : match.quaffle.position;
      if (name === 'quaffle') {
        const owner = match.slots.find(slot => slot.id === match.quaffle.ownerId);
        if (owner) p = (owner.npc ? bots.get(owner.id)?.getHandPosition('right') : getPlayerHand(owner.playerId)) || getQuaffleHandOrigin(owner, owner.action, time);
        if (owner && lastOwner !== owner.id && ballInitialized) catchBlend = { at: time, from: object.getWorldPosition(new THREE.Vector3()) };
        if (!owner) catchBlend = null;
        lastOwner = owner?.id ?? null;
        origin.set(p.x, p.y, p.z);
        if (catchBlend) { const t = Math.max(0, Math.min(1, (time - catchBlend.at) / .15)), smooth = t * t * (3 - 2 * t); origin.lerpVectors(catchBlend.from, origin.clone(), smooth); if (t >= 1) catchBlend = null; }
        ballInitialized = true;
      } else origin.set(p.x, p.y, p.z);
      object.parent?.worldToLocal(origin); object.position.copy(origin); object.rotation.y = time * (name === 'snitch' ? 9 : 1);
    }
  }
  function reset() { data = {}; knownId = ''; missionKey = ''; pending.clear();carryingHands.clear(); feedbackSeen.clear(); presentation.reset(); remoteCarts.reset(); for (const avatar of bots.values()) avatar.group.visible = false; if (view) { view.hud.hidden = true; view.open.hidden = true; view.feedback.textContent = view.requestStatus.textContent = ''; if (view.dialog.open) view.dialog.close(); } }
  return { handle, update, command: input, site, open, reset, getHandTargets, resolveStep: (current, next) => resolveZoneEncounterStep(current, next, data.mission), get modal() { return !!view?.dialog.open; }, get match() { return data.quidditch || null; }, get state() { return data; }, dispose() { if (disposed) return; disposed = true; reset(); presentation.dispose(); remoteCarts.dispose(); for (const avatar of bots.values()) avatar.dispose(); bots.clear(); view?.dialog.remove(); view?.hud.remove(); view?.open.remove(); } };
}
