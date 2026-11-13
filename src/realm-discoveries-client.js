import * as THREE from 'three';
import { ACTION_DEFS, isActionBusy } from './action-rules.js';
import { REALM_DISCOVERIES, DISCOVERY_MODEL_PARTS, nearDiscovery, canReachDiscovery, getDiscoveryTiming, resolveDiscoveryStep } from './realm-discoveries-rules.js';

const clamp = p => Math.max(0, Math.min(1, p));
const smooth = p => { p = clamp(p); return p * p * (3 - 2 * p); };
const axes = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };

function createUI(release) {
  if (typeof document === 'undefined') return null;
  if (!document.getElementById('realm-discoveries-style')) { const link = document.createElement('link'); link.id = 'realm-discoveries-style'; link.rel = 'stylesheet'; link.href = new URL('./realm-discoveries.css', import.meta.url).href; document.head.append(link); }
  const hud = document.createElement('section'); hud.className = 'realm-discovery-hud'; hud.id = 'realm-discovery-hud'; hud.hidden = true;
  const label = document.createElement('small'), title = document.createElement('strong'), stage = document.createElement('p'), instruction = document.createElement('p'), clue = document.createElement('p'), status = document.createElement('p');
  label.textContent = '七域见闻 · 独立记录'; clue.className = 'realm-discovery-clue'; status.setAttribute('role', 'status'); status.className = 'realm-discovery-feedback';
  const meter = document.createElement('div'); meter.className = 'realm-discovery-meter'; meter.hidden = true;
  const window = document.createElement('span'), needle = document.createElement('i'), lead = document.createElement('b'); meter.append(window, needle, lead);
  const dialog = document.createElement('dialog'); dialog.id = 'realm-discovery-dialog'; dialog.className = 'panel realm-discovery-dialog';
  const heading = document.createElement('h2'), body = document.createElement('div'), close = document.createElement('button'); close.textContent = '返回游玩 · Esc'; close.onclick = () => dialog.close(); dialog.append(heading, body, close);
  const open = document.createElement('button'); open.id = 'realm-discovery-open'; open.textContent = '见闻 · I';
  hud.append(label, title, stage, instruction, meter, clue, status); document.body.append(hud, dialog); (document.querySelector('.toolbar') || document.body).append(open);
  return { hud, label, title, stage, instruction, clue, status, meter, window, needle, lead, dialog, heading, body, open };
}

export function createRealmDiscoveries({ scene, getTemplate = () => null, getState, send, toast = () => {}, release = () => {}, onFeedback = () => {} }) {
  const root = new THREE.Group(); root.name = 'realm-discovery-stations'; scene?.add(root);
  const models = new Map(), operations = new Map(), view = createUI(release), seen = new Set();
  let data = { activeId: null, entries: {}, completed: [] }, selected = null, pending = null, requestId = 0, knownId = '', signature = '', disposed = false;
  const rotation = new THREE.Quaternion(), target = new THREE.Vector3();
  const current = () => getState();
  const point = () => { const s = current(); return s.player?.position || s.player || {}; };
  const nearest = () => Object.values(REALM_DISCOVERIES).filter(d => nearDiscovery(point(), d.id)).sort((a, b) => Math.hypot(a.stand.x - point().x, a.stand.z - point().z) - Math.hypot(b.stand.x - point().x, b.stand.z - point().z))[0] || null;
  function request(action, zoneId, value) {
    if (pending) return toast('动作还在进行，请等器械回应。');
    const s = current();
    if ((s.player?.mode ?? s.selfState?.mode ?? 'walk') !== 'walk' || s.player?.seated || s.selfState?.seated || s.relicActive) return toast('先落地、上岸或结束乘坐，再操作见闻器械。');
    if (isActionBusy(s.selfState?.action, s.time)) return toast('先完成当前动作，再操作见闻器械。');
    if (s.selfState?.giantUntil>s.time) return toast('器械按正常体型设计，请等巨化结束再操作。');
    const id = ++requestId;
    if (send({ type: 'discovery', action, zoneId, ...(value === undefined ? {} : { value }), requestId: id }) === false) return toast('连接已断开，请重新入园。');
    pending = { id, expiresAt: current().time + 10 }; signature = '';
  }
  function button(text, action, disabled = false, key = text) {
    const b = document.createElement('button'); b.textContent = text; b.disabled = disabled || !!pending; b.dataset.discoveryAction = key; b.onclick = action; view.body.append(b);
  }
  function renderDialog() {
    if (!view) return;
    const d = REALM_DISCOVERIES[selected], entry = data.entries[selected];
    view.heading.textContent = d ? d.name : `本次入园见闻 · ${data.completed.length} / 9`;
    view.body.replaceChildren();
    if (d) {
      const p = document.createElement('p'); p.textContent = entry?.status === 'complete' ? d.ending : entry?.clue || '走到实物器械正面的操作位，再打开盖板寻找线索。完成后记入独立见闻册，不改变园区42枚印章。'; view.body.append(p);
      const distance = document.createElement('p'); distance.textContent = canReachDiscovery(point(), d.id) ? '已站到正面操作位，可以触碰手柄。' : `请靠近正面操作位，距站位 ${Math.hypot(point().x - d.stand.x, point().y - d.stand.y, point().z - d.stand.z).toFixed(1)} 米。可用 M 地图前往本站。`; view.body.append(distance);
      if (!entry) button('开始这处见闻', () => request('start', d.id), !canReachDiscovery(point(), d.id), 'start');
      else if (entry.status !== 'complete') button('继续操作 · 返回现场', () => { view.dialog.close(); }, false, 'continue');
      if (entry) button('重新读线索', () => request('reset', d.id), !canReachDiscovery(point(), d.id), 'reset');
      button('查看全部见闻', () => { selected = null; renderDialog(); }, false, 'journal');
    } else for (const d of Object.values(REALM_DISCOVERIES)) button(`${data.completed.includes(d.id) ? '已收录' : data.entries[d.id] ? '进行中' : '未发现'} · ${d.name}`, () => { selected = d.id; renderDialog(); }, false, d.id);
    signature = JSON.stringify([selected, data, !!pending]);
  }
  function site(id) { selected = REALM_DISCOVERIES[id] ? id : nearest()?.id || null; release(); renderDialog(); if (view && !view.dialog.open) view.dialog.showModal(); }
  if (view) view.open.onclick = () => site(nearest()?.id);
  function command(code) {
    const s = current();
    if (disposed || s.joined === false) return false;
    if ((code === 'Escape' || code === 'KeyI') && view?.dialog.open) { view.dialog.close(); return true; }
    if (s.inputBlocked || view?.dialog.open) return false;
    if (code === 'KeyI') { site(nearest()?.id); return true; }
    if ((s.player?.mode ?? s.selfState?.mode ?? 'walk') !== 'walk' || s.player?.seated || s.selfState?.seated || s.relicActive || isActionBusy(s.selfState?.action, s.time) || s.selfState?.giantUntil>s.time) return false;
    const d = nearest(); if (!d) return false;
    const entry = data.entries[d.id], stage = d.stages[entry?.stage];
    if (code === 'KeyE') {
      if (!entry || entry.status === 'complete') site(d.id);
      else if (!canReachDiscovery(point(), d.id)) toast('靠近器械正面的操作位，站稳后再触碰手柄。');
      else if (stage.kind === 'observe') request('interact', d.id);
      else toast(stage.instruction);
      return true;
    }
    if (entry?.status !== 'active') return false;
    if (['sequence', 'choice'].includes(stage.kind) && /^Digit[123]$/.test(code)) { if (canReachDiscovery(point(), d.id)) request('select', d.id, Number(code.at(-1))); else toast('先靠近器械正面的操作位。'); return true; }
    if (stage.kind === 'timing' && code === 'Space') { if (canReachDiscovery(point(), d.id)) request('pulse', d.id); else toast('先靠近器械正面的操作位。'); return true; }
    return false;
  }
  function handle(message) {
    if (disposed) return;
    if (message.type === 'welcome') { knownId = message.id; pending = null; requestId = 0; }
    if (['teleport', 'zone-warp'].includes(message.type)) { pending = null; if (view?.dialog.open) view.dialog.close(); }
    if (message.discoveries) data = message.discoveries;
    if (message.type === 'discovery-result') { if (pending?.id === message.requestId) pending = null; if (message.ok && view?.dialog.open) view.dialog.close(); }
    if (message.type === 'error' && pending?.id === message.requestId) { pending = null; toast(message.message); }
    if (message.type === 'action' && message.action?.discoveryId) {
      const a = message.action, previous = operations.get(a.discoveryId); operations.set(a.discoveryId, { actionId: a.id, kind: a.discoveryControl, value: a.discoveryValue, fromValue: previous?.value ?? data.entries[a.discoveryId]?.lastChoice ?? null, at: a.effectAt, startAt: a.startAt, endAt: a.endAt });
    }
    if (message.type === 'action' && !message.action) {
      for (const [id, op] of operations) if (op.actionId === message.actionId && message.reason !== 'complete') operations.delete(id);
      if (message.id === (current().myId || knownId)) pending = null;
    }
    if (message.type === 'discovery-operation') {
      const previous = operations.get(message.zoneId); operations.set(message.zoneId, { ...previous, kind: message.action, value: message.value, at: message.at, endAt: message.at + .4 });
    }
    if (message.type === 'world-feedback' && message.source === 'discovery' && message.playerId === (current().myId || knownId) && !seen.has(message.id)) {
      seen.add(message.id); if (seen.size > 100) seen.delete(seen.values().next().value);
      if (view) view.status.textContent = `${message.title} · ${message.message}`;
      onFeedback(message); if (message.title === '七域见闻已收录') toast(message.message);
    }
  }
  function ensureModel(d) {
    if (models.has(d.id)) return models.get(d.id);
    const object = getTemplate(d.template); if (!object) return null;
    const parts = [], materials = new Map();
    object.traverse(node => {
      if (node.userData.modelPart) { node.matrixAutoUpdate = true; parts.push({ node, kind: node.userData.modelPart, base: node.quaternion.clone(), position: node.position.clone() }); }
      if (node.isMesh) {
        const clone = source => { if (!materials.has(source)) materials.set(source, source.clone()); return materials.get(source); };
        node.material = Array.isArray(node.material) ? node.material.map(clone) : clone(node.material);
      }
    });
    object.position.set(d.position.x, d.position.y, d.position.z); object.rotation.y = d.yaw; root.add(object);
    const record = { object, parts, materials }; models.set(d.id, record); return record;
  }
  function update(dt, time) {
    if (disposed) return;
    const s = current(), p = point(); root.visible = s.joined !== false && !!(s.myId || knownId) && !s.relicActive;
    if (pending && time > pending.expiresAt) { pending = null; toast('见闻操作等待超时，可重新尝试。'); }
    for (const d of Object.values(REALM_DISCOVERIES)) {
      const nearby = Math.hypot((p.x ?? 0) - d.position.x, (p.y ?? 0) - d.position.y, (p.z ?? 0) - d.position.z) < 150;
      const model = nearby ? ensureModel(d) : models.get(d.id); if (!model) continue;
      model.object.visible = nearby;
      if (!nearby) continue;
      const entry = data.entries[d.id], stage = d.stages[entry?.stage], op = operations.get(d.id), age = op ? time - op.at : Infinity;
      const liveOperation = op && time >= op.startAt && time <= op.endAt;
      const anticipation = liveOperation ? smooth((time - op.startAt) / Math.max(.01, op.at - op.startAt)) : 0;
      const press = liveOperation ? (time < op.at ? anticipation : 1 - smooth(age / .2)) : 0;
      for (const { node, kind, base, position } of model.parts) {
        const def = DISCOVERY_MODEL_PARTS[kind]; if (!def) continue;
        node.quaternion.copy(base); node.position.copy(position);
        if (kind === 'reveal') node.quaternion.multiply(rotation.setFromAxisAngle(axes.x, def.angle * (entry?.clue ? 1 : liveOperation && op.kind === 'interact' ? anticipation : 0)));
        if (kind === 'selector') { const value = liveOperation && op.value || entry?.lastChoice; if (value) { const from = op?.fromValue ? def.angles[op.fromValue - 1] : 0, angle = liveOperation ? THREE.MathUtils.lerp(from, def.angles[value - 1], anticipation) : def.angles[value - 1]; node.quaternion.multiply(rotation.setFromAxisAngle(axes.z, angle)); } }
        if (kind === 'trigger') node.position.z += def.travel * press;
        if (kind === 'needle' && stage?.kind === 'timing') node.quaternion.multiply(rotation.setFromAxisAngle(axes.z, -getDiscoveryTiming(stage, entry.stageStartedAt, time).progress * Math.PI * 2));
        if (kind === 'reward' && entry?.status === 'complete') node.quaternion.multiply(rotation.setFromAxisAngle(axes.y, ((time - entry.completedAt) % 10) * .5));
      }
      for (const [source, material] of model.materials) if (material.emissive) material.emissiveIntensity = source.emissiveIntensity * (entry?.status === 'complete' ? 1.4 : 1);
    }
    if (!view) return;
    if (view.dialog.open && signature !== JSON.stringify([selected, data, !!pending])) renderDialog();
    const d = Object.values(REALM_DISCOVERIES).filter(d => nearDiscovery(p, d.id, 11)).sort((a, b) => Math.hypot(a.position.x - p.x, a.position.z - p.z) - Math.hypot(b.position.x - p.x, b.position.z - p.z))[0];
    view.hud.hidden = !root.visible || !d || view.dialog.open || !!s.inputBlocked;
    if (!d) return;
    const entry = data.entries[d.id], stage = d.stages[entry?.stage];
    view.title.textContent = d.name; view.label.textContent = `七域见闻 · ${data.completed.length} / 9 · 独立于42印章`;
    view.stage.textContent = entry?.status === 'complete' ? '已收录 · I 查看见闻册' : entry ? `${entry.stage + 1} / 3 · ${stage.title}` : '未发现 · 靠近器械按 E';
    view.instruction.textContent = entry?.status === 'complete' ? d.ending : entry ? `${stage.instruction}${stage.kind === 'sequence' ? ` 当前 ${entry.sequenceIndex} / ${stage.order.length}` : stage.kind === 'timing' ? ` 当前 ${entry.timingHits} / ${stage.hits}` : ''}` : `距操作位置 ${Math.ceil(Math.hypot(p.x - d.stand.x, p.y - d.stand.y, p.z - d.stand.z))} 米。按 E 开始，I 查看记录。`;
    if (entry?.status === 'active' && !canReachDiscovery(p, d.id)) view.instruction.textContent = `请先靠近器械正面的操作位（还差 ${Math.hypot(p.x - d.stand.x, p.y - d.stand.y, p.z - d.stand.z).toFixed(1)} 米），再触碰手柄。`;
    if (s.selfState?.giantUntil>time) view.instruction.textContent='器械按正常体型设计，请等巨化结束再操作。';
    view.clue.hidden = !entry?.clue; view.clue.textContent = entry?.clue ? `已观察线索：${entry.clue}` : '';
    view.meter.hidden = stage?.kind !== 'timing';
    if (stage?.kind === 'timing') {
      const t = getDiscoveryTiming(stage, entry.stageStartedAt, time), lead = getDiscoveryTiming(stage, entry.stageStartedAt, time + ACTION_DEFS.strike.windup);
      view.window.style.left = `${(stage.target - stage.window / stage.period / 2) * 100}%`; view.window.style.width = `${stage.window / stage.period * 100}%`;
      view.needle.style.left = `${t.progress * 100}%`; view.lead.style.left = `${lead.progress * 100}%`; view.meter.classList.toggle('ready', lead.open);
    }
  }
  function getHandTargets(state, time) {
    const a = state?.action; if (!a?.discoveryId || !a.interactionPoint || !isActionBusy(a, time)) return null;
    target.set(a.interactionPoint.x - state.x, a.interactionPoint.y - state.y, a.interactionPoint.z - state.z).applyAxisAngle(axes.y, -(state.yaw || 0));
    const weight = smooth((time - a.startAt) / Math.max(.01, a.effectAt - a.startAt)) * (1 - smooth((time - a.recoverAt) / Math.max(.01, a.endAt - a.recoverAt)));
    return { right: new THREE.Vector3(.255, .84, -.005).lerp(target, weight) };
  }
  function reset() { data = { activeId: null, entries: {}, completed: [] }; pending = null; selected = null; knownId = ''; signature = ''; operations.clear(); seen.clear(); if (view) { view.hud.hidden = true; if (view.dialog.open) view.dialog.close(); } root.visible = false; }
  return { handle, update, command, site, open: site, getHandTargets, resolveStep: resolveDiscoveryStep, reset,
    get modal() { return !!view?.dialog.open; }, get state() { return data; },
    dispose() { if (disposed) return; disposed = true; reset(); root.removeFromParent(); for (const model of models.values()) for (const material of model.materials.values()) material.dispose(); models.clear(); view?.hud.remove(); view?.dialog.remove(); view?.open.remove(); },
  };
}
