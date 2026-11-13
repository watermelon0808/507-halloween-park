import * as THREE from 'three';
import { createRelicWorld } from './relic-world.js';
import { getJumpMotion, isActionBusy } from './action-rules.js';
import {
  RELIC, RELIC_PHASES, RELIC_CLUES, RELIC_RUNES, RELIC_PADS,
  RELIC_TREASURE, RELIC_GUARD, RELIC_OBSTACLES, RELIC_BEAMS,
  getClosedRelicGates, getRelicBeamState, isInRelicWater, isRelicLineClear, resolveRelicStep,
} from './relic-rules.js';

const phaseName = phase => RELIC_PHASES[phase]?.name || '遗迹探险';
const activeParty = party => party?.status === 'active' || party?.status === 'complete';
const finitePoint = point => point && ['x', 'y', 'z'].every(axis => Number.isFinite(point[axis]));
const elementName = element => ({ fire: '火焰 Z', water: '水流 X', lightning: '闪电 C' })[element] || '等待显露';

export function getRelicInteraction(party, position) {
  if (party?.status !== 'active' || !finitePoint(position)) return null;
  const collected = new Set(party.collected || []);
  const targets = party.phase === 0 ? RELIC_CLUES.filter(item => !collected.has(item.id))
    : party.phase === 1 ? RELIC_RUNES : party.phase === 5 ? [RELIC_TREASURE] : [];
  let nearest = null, best = 2.6;
  for (const target of targets) {
    const distance = Math.hypot(position.x - target.position.x, position.y - target.position.y, position.z - target.position.z);
    if (distance > best || !isRelicLineClear({ x: position.x, y: position.y + 1, z: position.z }, { ...target.position, y: target.position.y + 0.6 })) continue;
    nearest = target; best = distance;
  }
  return nearest;
}

function makeUI() {
  if (typeof document === 'undefined' || !document.body) return null;
  if (!document.getElementById('relic-styles')) {
    const link = document.createElement('link');
    link.id = 'relic-styles'; link.rel = 'stylesheet'; link.href = new URL('./relic.css', import.meta.url).href;
    document.head.append(link);
  }
  const lobby = document.createElement('dialog'); lobby.id = 'relic-lobby'; lobby.setAttribute('aria-labelledby', 'relic-lobby-title');
  lobby.innerHTML = '<div class="relic-dialog-heading"><h2 id="relic-lobby-title">遗迹探险队</h2><button type="button" data-close>关闭 · Esc</button></div><p class="relic-muted">每队最多 4 人。队长开始后，队友一起进入遗迹；途中加入会抵达当前检查点。</p><p id="relic-lobby-status" role="status"></p><div class="relic-lobby-actions"><button type="button" id="relic-create">创建小队</button><button type="button" id="relic-refresh">刷新队伍</button></div><section id="relic-own-party" hidden><h3 id="relic-own-title"></h3><ul id="relic-lobby-members"></ul><button type="button" id="relic-start">开始探险</button><button type="button" id="relic-lobby-leave">离开小队</button></section><div id="relic-party-list"></div>';
  const hud = document.createElement('section'); hud.id = 'relic-hud'; hud.hidden = true;
  hud.innerHTML = '<div class="relic-hud-heading"><span>合作遗迹</span><span id="relic-party-count"></span></div><h2 id="relic-phase"></h2><p id="relic-objective"></p><p id="relic-clue-order" class="relic-clues"></p><div class="relic-health-row"><span id="relic-health-text"></span><progress id="relic-health" max="100" value="100" aria-label="自己的生命"></progress></div><ul id="relic-team"></ul><div id="relic-pad-status" hidden><p id="relic-pad-text"></p><progress id="relic-pad-charge" max="2" value="0" aria-label="机关蓄力"></progress></div><section id="relic-guard-status" hidden><div class="relic-health-row"><span id="relic-guard-text"></span><progress id="relic-guard-health" max="1" value="1" aria-label="守卫生命"></progress></div><p id="relic-weakness"></p><p id="relic-danger" role="status"></p></section><p id="relic-checkpoint" class="relic-muted"></p><div class="relic-hud-actions"><button type="button" id="relic-info">M · 地图与目标</button><button type="button" id="relic-leave">J · 退出探险</button></div>';
  const prompt = document.createElement('div'); prompt.id = 'relic-prompt'; prompt.hidden = true; prompt.setAttribute('role', 'status');
  const info = document.createElement('dialog'); info.id = 'relic-info-dialog'; info.setAttribute('aria-labelledby', 'relic-info-title');
  info.innerHTML = '<div class="relic-dialog-heading"><h2 id="relic-info-title">遗迹地图与目标</h2><button type="button" data-close>返回探险 · Esc</button></div><div class="relic-info-layout"><canvas id="relic-map" width="330" height="440" aria-label="遗迹路线，北朝上"></canvas><div><h3 id="relic-info-phase"></h3><p id="relic-info-objective"></p><p id="relic-info-clues"></p><p>WASD 移动，Shift 奔跑。干室空格跳跃；水下空格上浮、T 下潜，游到两端石阶上岸。</p><p>靠近线索、符文或宝箱按 E。踏板需要不同队员站在不同盘上，保持两秒。</p><p>光束出现时观察空缺侧。守卫显示哪个元素弱点，就用 Z / X / C 瞄准；金色预警圈出现后及时离开。</p><p>倒下或碰到光束会返回当前检查点。J 可离队，返回王城。</p></div></div>';
  document.body.append(lobby, hud, prompt, info);
  const byId = id => document.getElementById(id);
  return {
    lobby, hud, prompt, info, list: byId('relic-party-list'), lobbyStatus: byId('relic-lobby-status'),
    own: byId('relic-own-party'), ownTitle: byId('relic-own-title'), lobbyMembers: byId('relic-lobby-members'),
    create: byId('relic-create'), refresh: byId('relic-refresh'), start: byId('relic-start'), lobbyLeave: byId('relic-lobby-leave'),
    count: byId('relic-party-count'), phase: byId('relic-phase'), objective: byId('relic-objective'), clues: byId('relic-clue-order'),
    health: byId('relic-health'), healthText: byId('relic-health-text'), team: byId('relic-team'),
    pads: byId('relic-pad-status'), padText: byId('relic-pad-text'), padCharge: byId('relic-pad-charge'),
    guard: byId('relic-guard-status'), guardText: byId('relic-guard-text'), guardHealth: byId('relic-guard-health'), weakness: byId('relic-weakness'), danger: byId('relic-danger'),
    checkpoint: byId('relic-checkpoint'), infoButton: byId('relic-info'), leave: byId('relic-leave'),
    map: byId('relic-map'), infoPhase: byId('relic-info-phase'), infoObjective: byId('relic-info-objective'), infoClues: byId('relic-info-clues'),
  };
}

export function createRelicClient({ scene, getState, send = () => {}, toast = () => {}, release = () => {}, onWarp = () => {}, onComplete = () => {} }) {
  const world = createRelicWorld(scene), ui = makeUI();
  world.root.visible = false;
  const step = new THREE.Vector3();
  const completed = new Set();
  let party = null, parties = [], peers = [], knownId = '', lastWarp = null, payload = Object.freeze({});
  let lobbyOpen = false, infoOpen = false, busy = null, pendingLeave = false, disposed = false;
  let jumpId = null, pendingJumpAt = -Infinity;
  let teamSignature = '', lobbySignature = '', listSignature = '', lastInteract = -Infinity;

  function selfId() { return getState().myId || knownId; }
  function modal() { return lobbyOpen || infoOpen; }
  function resetJump() { jumpId = null; pendingJumpAt = -Infinity; }
  function setText(node, text) { if (node && node.textContent !== text) node.textContent = text; }
  function close() {
    lobbyOpen = infoOpen = false;
    if (ui?.lobby.open) ui.lobby.close();
    if (ui?.info.open) ui.info.close();
  }
  function request(action, extra = {}) {
    if (disposed || busy) return false;
    busy = action; send({ type: 'relic', action, ...extra }); renderLobby(); return true;
  }
  function leave() {
    if (!party) { close(); return false; }
    if (pendingLeave) return true;
    pendingLeave = true; resetJump(); getState().player.moving = false;
    send({ type: 'relic', action: 'leave' }); renderLobby(); return true;
  }
  function open() {
    if (disposed) return false;
    if (activeParty(party)) return openInfo();
    infoOpen = false; lobbyOpen = true; getState().player.moving = false; release();
    if (ui && !ui.lobby.open) ui.lobby.showModal();
    request('list'); renderLobby(); return true;
  }
  function openInfo() {
    if (disposed || !activeParty(party)) return false;
    if (infoOpen) { close(); return true; }
    lobbyOpen = false; if (ui?.lobby.open) ui.lobby.close();
    infoOpen = true; getState().player.moving = false; release();
    if (ui && !ui.info.open) ui.info.showModal();
    renderHUD(getState().time); return true;
  }

  function memberList(container, members, health) {
    container.replaceChildren();
    for (const member of members) {
      const row = document.createElement('li');
      row.textContent = `${member.name}${member.id === party?.leaderId ? ' · 队长' : ''}${health ? `　${Math.max(0, member.health)} HP` : ''}`;
      container.append(row);
    }
  }
  function renderLobby() {
    if (!ui) return;
    ui.create.disabled = Boolean(party || busy); ui.refresh.disabled = Boolean(busy);
    ui.own.hidden = !party;
    if (party) {
      setText(ui.ownTitle, `已加入小队 · ${party.members.length}/${RELIC.maxParty} 人`);
      const signature = `${party.id}:${party.leaderId}:${party.members.map(member => `${member.id}:${member.name}`).join('|')}`;
      if (signature !== lobbySignature) { memberList(ui.lobbyMembers, party.members, false); lobbySignature = signature; }
      ui.start.hidden = party.status !== 'lobby' || party.leaderId !== selfId();
      ui.start.disabled = Boolean(busy || pendingLeave);
      ui.lobbyLeave.disabled = pendingLeave;
      setText(ui.lobbyStatus, party.status === 'lobby' ? party.leaderId === selfId() ? '你是队长，准备好后开始探险。' : '已加入，等待队长开始。' : '探险正在进行，可关闭面板继续。');
    } else setText(ui.lobbyStatus, busy && busy !== 'list' ? '正在处理组队请求…' : '创建一队，或加入已有小队。');
    const available = parties.filter(item => item.id !== party?.id);
    const signature = JSON.stringify([Boolean(party), busy, available]);
    if (signature === listSignature) return;
    listSignature = signature; ui.list.replaceChildren();
    if (!available.length) {
      const empty = document.createElement('p'); empty.className = 'relic-muted'; empty.textContent = '暂时没有其他探险队。'; ui.list.append(empty);
    }
    for (const item of available) {
      const row = document.createElement('div'); row.className = 'relic-party-row';
      const text = document.createElement('p');
      text.textContent = `${item.leaderName}的小队 · ${item.count}/${RELIC.maxParty} 人 · ${item.status === 'lobby' ? '等待出发' : phaseName(item.phase)}`;
      const button = document.createElement('button'); button.type = 'button'; button.textContent = item.status === 'active' ? '加入检查点' : '加入小队';
      button.disabled = Boolean(party || busy || item.count >= RELIC.maxParty || item.status === 'complete');
      button.onclick = () => request('join', { partyId: item.id });
      row.append(text, button); ui.list.append(row);
    }
  }

  function objective() {
    if (!party) return '';
    if (party.status === 'complete') return '本队已开启古殿宝箱。可继续查看遗迹，或按 J 返回王城。';
    const count = (party.collected || []).length;
    return [
      `下到淹水密室，找齐三块石片。已找到 ${count}/3。`,
      `按线索顺序触发符文。已正确触发 ${party.runeProgress || 0}/3。`,
      `同时站上 ${party.requiredPads || 1} 块不同踏板，保持两秒。`,
      '观察光束的空缺侧，沿安全通道抵达北端。碰到光束会返回检查点。',
      '站在守卫 18 米内，瞄准发光核心，使用对应弱点元素。及时离开脚下预警圈。',
      '守卫已经退去，靠近北端宝箱按 E 开启。',
    ][party.phase] || '';
  }
  function clueOrder() {
    const found = new Set(party?.collected || []);
    if (!found.size) return '石片中藏着符文顺序。';
    return RELIC_CLUES.map((clue, index) => found.has(clue.id) ? `${index + 1} ${clue.text}` : `${index + 1} 尚未发现`).join('　');
  }
  function checkpointName() {
    if (!finitePoint(party?.checkpoint)) return phaseName(party?.phase);
    const index = RELIC_PHASES.findIndex(phase => Math.hypot(phase.checkpoint.x - party.checkpoint.x, phase.checkpoint.z - party.checkpoint.z) < 0.1);
    return phaseName(index < 0 ? party.phase : index);
  }
  function renderHUD(time) {
    if (!ui) return;
    const active = activeParty(party);
    ui.hud.hidden = !active;
    if (!active) { ui.prompt.hidden = true; return; }
    const members = party.members || [], health = party.self?.health ?? members.find(member => member.id === selfId())?.health ?? 100;
    setText(ui.count, `${members.length}/${RELIC.maxParty} 人`);
    setText(ui.phase, party.status === 'complete' ? '遗迹已通关' : `${party.phase + 1} · ${phaseName(party.phase)}`);
    setText(ui.objective, objective()); setText(ui.clues, clueOrder());
    ui.health.max = RELIC.maxHealth; ui.health.value = Math.max(0, health); setText(ui.healthText, `自己 ${Math.max(0, health)}/${RELIC.maxHealth} HP`);
    const signature = `${party.leaderId}:${members.map(member => `${member.id}:${member.name}:${member.health}`).join('|')}`;
    if (signature !== teamSignature) { memberList(ui.team, members, true); teamSignature = signature; }
    ui.pads.hidden = party.phase !== 2;
    ui.padCharge.value = Math.max(0, Math.min(2, party.padCharge || 0));
    setText(ui.padText, `已占位 ${(party.activePads || []).length}/${party.requiredPads || 1} · 蓄力 ${(party.padCharge || 0).toFixed(1)}/2 秒`);
    ui.guard.hidden = party.phase !== 4;
    const guard = party.guard || {};
    ui.guardHealth.max = Math.max(1, guard.maxHp || 1); ui.guardHealth.value = Math.max(0, guard.hp || 0);
    setText(ui.guardText, `守卫 ${Math.max(0, guard.hp || 0)}/${guard.maxHp || 0} HP`);
    setText(ui.weakness, `当前弱点 · ${elementName(guard.weakElement)}`);
    const attack = guard.attack;
    const warning = attack && time < attack.endsAt ? time < attack.hitAt ? `预警圈 ${(Math.max(0, attack.hitAt - time)).toFixed(1)} 秒后爆发，立即移开。` : '预警圈正在爆发，保持远离。' : '留意脚下预警圈。';
    setText(ui.danger, warning);
    setText(ui.checkpoint, `当前检查点 · ${checkpointName()}`);
    ui.leave.disabled = pendingLeave;
    const target = getRelicInteraction(party, getState().player.position);
    ui.prompt.hidden = !target || modal();
    if (target) setText(ui.prompt, `E · ${party.phase === 0 ? '拾取' : party.phase === 5 ? '开启' : '触发'}${target.name}`);
    if (infoOpen) {
      setText(ui.infoPhase, party.status === 'complete' ? '本队已经通关' : phaseName(party.phase));
      setText(ui.infoObjective, objective()); setText(ui.infoClues, clueOrder()); drawMap(ui.map.getContext('2d'));
    }
  }

  function clearParty() {
    const wasActive = activeParty(party);
    if (party) busy = null;
    party = null; peers = []; lastWarp = null; payload = Object.freeze({}); resetJump(); pendingLeave = false;
    world.root.visible = false; teamSignature = lobbySignature = '';
    if (wasActive) close();
    if (ui) { ui.hud.hidden = true; ui.prompt.hidden = true; }
  }
  function acceptParty(next, message) {
    const id = getState().myId || (message.type === 'welcome' ? message.id : knownId);
    if (id) knownId = id;
    if (!next || !next.members?.some(member => member.id === id)) { clearParty(); renderLobby(); return; }
    party = next; busy = null; pendingLeave = false;
    const active = activeParty(party);
    world.root.visible = active;
    if (active) {
      const token = `${party.id}:${party.self?.warp}`;
      payload = Object.freeze({ relicId: party.id, relicWarp: party.self?.warp });
      if (token !== lastWarp && Number.isInteger(party.self?.warp) && finitePoint(party.self?.position)) {
        const hadWarp = lastWarp !== null;
        lastWarp = token; resetJump(); close();
        onWarp({ position: { ...party.self.position }, mode: party.self.mode || 'walk', yaw: 0 });
        if (hadWarp) toast('位置已与遗迹检查点同步。');
      }
      world.update(getState().time, party);
      if (party.status === 'complete' && !completed.has(party.id)) {
        completed.add(party.id);
        if (completed.size > 32) completed.delete(completed.values().next().value);
        toast('本队已开启遗迹宝箱，探险完成！'); onComplete(party);
      }
    }
    renderLobby(); renderHUD(getState().time);
  }
  function handle(message) {
    if (disposed || !message) return false;
    if (message.type === 'error') pendingJumpAt = -Infinity;
    if (message.type === 'relic-list') {
      parties = Array.isArray(message.parties) ? message.parties : [];
      if (busy === 'list') busy = null;
      renderLobby(); return true;
    }
    if (message.type === 'error' && (busy || pendingLeave)) {
      busy = null; pendingLeave = false; renderLobby(); setText(ui?.lobbyStatus, message.message || '请求未完成，请重试。'); return false;
    }
    if (Object.hasOwn(message, 'relic')) {
      if (message.type === 'welcome' && message.id) knownId = message.id;
      acceptParty(message.relic, message);
      if (party && Array.isArray(message.players)) {
        const members = new Set(party.members.map(member => member.id));
        peers = message.players.filter(player => members.has(player.id));
      }
      return true;
    }
    return false;
  }

  function move(dt, { keys, yaw = getState().yaw || 0, pitch = getState().pitch || 0 }) {
    if (!activeParty(party) || disposed) return false;
    const state = getState(), player = state.player;
    player.moving = false;
    if (pendingLeave || party.self?.health <= 0) { resetJump(); return true; }
    if (modal()) return true;
    const delta = Number.isFinite(dt) ? Math.min(0.05, Math.max(0, dt)) : 0;
    if (!delta) return true;
    const key = code => keys.has(code);
    const forward = Number(key('KeyW') || key('ArrowUp')) - Number(key('KeyS') || key('ArrowDown'));
    const right = Number(key('KeyD') || key('ArrowRight')) - Number(key('KeyA') || key('ArrowLeft'));
    const diving = player.mode === 'dive' || isInRelicWater(player.position);
    let jump = null;
    if (diving) resetJump();
    else {
      const action = state.selfState?.action, id = action?.id ?? action?.effectAt;
      if (state.time - pendingJumpAt > 2) pendingJumpAt = -Infinity;
      if (action?.kind === 'jump' && isActionBusy(action, state.time)) {
        // Only adopt the acknowledgement of a local request. A pre-warp action
        // in the following snapshot must not lift a respawned or surfaced player.
        if (Number.isFinite(pendingJumpAt) && action.startAt >= pendingJumpAt - .25) {
          jumpId = id; pendingJumpAt = -Infinity;
        }
        if (jumpId === id) jump = getJumpMotion(action, state.time, RELIC.floor);
      } else jumpId = null;
    }
    const cosine = diving ? Math.cos(pitch) : 1;
    step.set(-Math.sin(yaw) * forward * cosine + Math.cos(yaw) * right, diving ? Math.sin(pitch) * forward + Number(key('Space')) - Number(key('KeyT') || key('ControlLeft') || key('ControlRight')) : 0, -Math.cos(yaw) * forward * cosine - Math.sin(yaw) * right);
    const moving = step.lengthSq() > 0;
    const speed = diving ? 4 : key('ShiftLeft') || key('ShiftRight') ? RELIC.speed : Math.min(5.5, RELIC.speed);
    step.normalize().multiplyScalar(speed * delta);
    const current = player.position;
    const y = diving ? current.y + step.y : jump?.y ?? RELIC.floor;
    const next = { x: current.x + step.x, y, z: current.z + step.z };
    let result = resolveRelicStep(current, next, party.phase, player.mode);
    if (result.blocked) {
      const axisX = resolveRelicStep(current, { x: next.x, y, z: current.z }, party.phase, player.mode);
      const base = axisX.blocked ? resolveRelicStep(current, { x: current.x, y, z: current.z }, party.phase, player.mode) : axisX;
      const axisZ = resolveRelicStep(base.position, { x: base.position.x, y, z: next.z }, party.phase, base.mode);
      result = axisZ.blocked ? base : axisZ;
    }
    if (result.blocked) return true;
    const moved = Math.hypot(result.position.x - current.x, result.position.y - current.y, result.position.z - current.z) > 1e-6;
    current.set(result.position.x, result.position.y, result.position.z);
    player.mode = result.mode;
    if (result.mode === 'dive') resetJump();
    player.moving = moving && moved;
    if (step.x * step.x + step.z * step.z > 1e-9) player.yaw = Math.atan2(-step.x, -step.z);
    return true;
  }
  function interact() {
    if (!activeParty(party)) return false;
    if (party.status === 'complete') { toast('本队已通关。按 J 可返回王城。'); return true; }
    const state = getState(), target = getRelicInteraction(party, state.player.position);
    if (!target) { toast('靠近当前阶段的线索或机关，再按 E。'); return true; }
    if (state.time - lastInteract >= 0.25) { lastInteract = state.time; send({ type: 'relic', action: 'interact', target: target.id }); }
    return true;
  }
  function command(code) {
    if (!activeParty(party)) return false;
    if (code === 'KeyJ') { leave(); return true; }
    if (code === 'KeyM') { openInfo(); return true; }
    if (code === 'KeyE') return interact();
    if (code === 'Space') {
      const { player, time, selfState } = getState();
      if (time - pendingJumpAt > 2) pendingJumpAt = -Infinity;
      if (!modal() && !pendingLeave && party.self?.health > 0 && !Number.isFinite(pendingJumpAt)
        && !isActionBusy(selfState?.action, time) && player.mode === 'walk' && !isInRelicWater(player.position)
        && Math.abs(player.position.y - RELIC.floor) <= .025) {
        pendingJumpAt = time; send({ type: 'action', kind: 'jump' });
      }
      return true;
    }
    if (code === 'KeyR') { toast('水下用空格上浮、T 下潜，游到密室两端石阶上岸。'); return true; }
    return false;
  }

  function drawMap(ctx) {
    if (!activeParty(party) || !ctx) return false;
    const width = ctx.canvas.width, height = ctx.canvas.height;
    const mapX = x => 12 + (x - RELIC.bounds.minX) / (RELIC.bounds.maxX - RELIC.bounds.minX) * (width - 24);
    const mapZ = z => 16 + (z - RELIC.bounds.minZ) / (RELIC.bounds.maxZ - RELIC.bounds.minZ) * (height - 28);
    const rectangle = (minX, maxX, minZ, maxZ, color) => { ctx.fillStyle = color; ctx.fillRect(mapX(minX), mapZ(minZ), mapX(maxX) - mapX(minX), mapZ(maxZ) - mapZ(minZ)); };
    ctx.clearRect(0, 0, width, height); ctx.fillStyle = '#102d31'; ctx.fillRect(0, 0, width, height);
    rectangle(520, 540, -126, 8, '#36534b'); rectangle(517, 543, -114, -86, '#405b50');
    rectangle(520, 540, -40, -14, '#245e70');
    for (const obstacle of RELIC_OBSTACLES) rectangle(obstacle.minX, obstacle.maxX, obstacle.minZ, obstacle.maxZ, '#a0a58b');
    for (const gate of getClosedRelicGates(party)) { ctx.strokeStyle = '#e6a87a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(mapX(520), mapZ(gate.z)); ctx.lineTo(mapX(540), mapZ(gate.z)); ctx.stroke(); }
    function dot(point, radius, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(mapX(point.x), mapZ(point.z), radius, 0, Math.PI * 2); ctx.fill(); }
    const found = new Set(party.collected || []);
    for (const clue of RELIC_CLUES) if (!found.has(clue.id)) dot(clue.position, 3, '#f3d18a');
    for (const rune of RELIC_RUNES) dot(rune.position, 2.5, { fire: '#efa87a', water: '#82d7d2', lightning: '#c5b6e4' }[rune.element]);
    for (const pad of RELIC_PADS) dot(pad.position, 2.6, (party.activePads || []).includes(pad.id) ? '#d3f1b0' : '#859e79');
    if (party.phase === 3) for (let index = 0; index < RELIC_BEAMS.length; index++) {
      const beam = getRelicBeamState(getState().time, index);
      ctx.strokeStyle = beam.active ? '#e8b278' : '#668d7f'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(mapX(520), mapZ(beam.z)); ctx.lineTo(mapX(540), mapZ(beam.z)); ctx.stroke();
      rectangle(beam.safeMinX, beam.safeMaxX, beam.z - 0.9, beam.z + 0.9, '#87c7a2');
    }
    if (party.phase === 4) dot(RELIC_GUARD.position, 4, '#eda588');
    dot(RELIC_TREASURE.position, 3.5, party.status === 'complete' ? '#a5e6b1' : '#eccd8d');
    for (const peer of peers) if (peer.id !== selfId() && finitePoint(peer)) dot(peer, 3, '#d0ebe5');
    const player = getState().player;
    dot(player.position, 4, '#ffb46b');
    ctx.strokeStyle = '#ffb46b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(mapX(player.position.x), mapZ(player.position.z)); ctx.lineTo(mapX(player.position.x) - Math.sin(player.yaw || 0) * 8, mapZ(player.position.z) - Math.cos(player.yaw || 0) * 8); ctx.stroke();
    ctx.font = '11px Microsoft YaHei'; ctx.fillStyle = '#e1e6ce'; ctx.fillText('北 ↑', width - 35, 12);
    return true;
  }

  function update(dt, time) {
    if (disposed) return;
    const active = activeParty(party); world.root.visible = active;
    if (active) world.update(time, party);
    renderHUD(time);
  }
  function reset() {
    close(); clearParty(); parties = []; busy = null; lastInteract = -Infinity; knownId = ''; renderLobby();
  }
  if (ui) {
    ui.create.onclick = () => request('create'); ui.refresh.onclick = () => request('list');
    ui.start.onclick = () => { if (party?.leaderId === selfId() && party.status === 'lobby') request('start'); };
    ui.leave.onclick = ui.lobbyLeave.onclick = leave; ui.infoButton.onclick = openInfo;
    for (const dialog of [ui.lobby, ui.info]) {
      dialog.querySelector('[data-close]').onclick = close;
      dialog.addEventListener('close', () => { if (!dialog.open) { if (dialog === ui.lobby) lobbyOpen = false; else infoOpen = false; } });
      dialog.addEventListener('keydown', event => {
        event.stopPropagation();
        if (event.code === 'KeyJ' && party) { event.preventDefault(); leave(); }
        if (event.code === 'KeyM' && dialog === ui.info) { event.preventDefault(); close(); }
      });
    }
  }
  return {
    open, close, reset, handle, update, move, interact, command, drawMap, openInfo,
    get active() { return activeParty(party); }, get modal() { return modal(); },
    get pendingLobby() { return lobbyOpen || Boolean(busy); }, get party() { return party; },
    world, get movementPayload() { return payload; },
    isUnderwater(point) { return activeParty(party) && isInRelicWater(point) && point.y < RELIC.water.surface - 0.05; },
    dispose() {
      if (disposed) return;
      reset(); disposed = true; world.dispose();
      if (ui) for (const node of [ui.lobby, ui.hud, ui.prompt, ui.info]) node.remove();
    },
  };
}
