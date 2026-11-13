import * as THREE from 'three';
import { ELEMENTS } from './adventure-rules.js';
import {
  QUESTS, RING_OFFSETS, GHOST_OFFSETS, PAD_OFFSETS, RUNE_SEQUENCE, LANTERN_OFFSETS, ROCK_OFFSETS,
  ALTAR_SEQUENCE, QUEST_MAZE, mazePoints, questPoint, ghostVisible, createQuestSession, tickQuest, actQuest, questResult, getQuestContact,
} from './quest-rules.js';
import { isActionBusy } from './action-rules.js';

const elementNames = { fire: '火 Z', water: '水 X', lightning: '雷 C' };
const padColors = [0x83d7a2, 0xf3a66a, 0x88bbef, 0xf7d27e];
const definition = id => QUESTS.find(quest => quest.id === id);

function createUI() {
  if (typeof document === 'undefined') return null;
  if (!document.getElementById('quest-styles')) {
    const link = document.createElement('link');
    link.id = 'quest-styles'; link.rel = 'stylesheet'; link.href = new URL('./quests.css', import.meta.url).href;
    document.head.append(link);
  }
  const hud = document.createElement('section');
  hud.id = 'quest-hud'; hud.hidden = true;
  hud.innerHTML = '<div class="quest-top"><strong id="quest-title"></strong><span id="quest-timer"></span></div><p id="quest-status" role="status"></p><progress id="quest-progress" max="1" value="0" aria-label="挑战进度"></progress><button id="quest-cancel" type="button">J · 取消挑战</button>';
  const dialog = document.createElement('dialog');
  dialog.id = 'quest-result-dialog'; dialog.setAttribute('aria-labelledby', 'quest-result-title');
  dialog.innerHTML = '<h2 id="quest-result-title"></h2><p id="quest-result-summary"></p><p id="quest-best"></p><p class="quest-local">最佳成绩与挑战奖励仅保存在此浏览器。</p><div><button id="quest-replay" type="button">再试一次</button><button id="quest-result-close" type="button">继续逛乐园</button></div>';
  dialog.addEventListener('keydown', event => event.stopPropagation());
  document.body.append(hud, dialog);
  const field = id => document.getElementById(id);
  return { hud, dialog, title: field('quest-title'), status: field('quest-status'), timer: field('quest-timer'), progress: field('quest-progress'), cancel: field('quest-cancel'), resultTitle: field('quest-result-title'), summary: field('quest-result-summary'), best: field('quest-best'), replay: field('quest-replay'), close: field('quest-result-close') };
}

function bestScore(id) {
  try { return Math.max(0, Number(localStorage.getItem(`park-quest-best:${id}`)) || 0); } catch { return 0; }
}

export function createQuests({ scene, getState, send = () => {}, toast = () => {}, release = () => {}, onResult } = {}) {
  const root = new THREE.Group(); root.name = 'highland-quests'; scene.add(root);
  const geometries = new Set(), materials = new Set();
  const geo = geometry => { geometries.add(geometry); return geometry; };
  const mat = (color, extra = {}) => {
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.78, ...extra }); materials.add(material); return material;
  };
  const cube = geo(new THREE.BoxGeometry(1, 1, 1));
  const sphere = geo(new THREE.SphereGeometry(1, 10, 7));
  const cone = geo(new THREE.ConeGeometry(1, 1, 8));
  const ring = geo(new THREE.TorusGeometry(1.12, 0.065, 5, 24));
  const disc = geo(new THREE.CylinderGeometry(1, 1, 0.12, 16));
  const gem = geo(new THREE.OctahedronGeometry(0.36));
  const rockGeometry = geo(new THREE.DodecahedronGeometry(0.8));
  const groundMat = mat(0x334c43), iron = mat(0x344b4d), wood = mat(0x755d47), stone = mat(0x6e827c);
  const gold = mat(0xf4c983, { emissive: 0x8d6336, emissiveIntensity: 0.6 });
  const complete = mat(0x82d8ab, { emissive: 0x3b8e66, emissiveIntensity: 0.6 });
  const inactive = mat(0x75948c), violet = mat(0x92cbd1, { emissive: 0x376f78, emissiveIntensity: 0.55 });
  const ghostMaterial = mat(0xd4e9d9, { transparent: true, opacity: 0.77, depthWrite: false, emissive: 0x78b3a3, emissiveIntensity: 0.7 });
  const eyeMaterial = mat(0x173636);
  const altarMaterial = mat(0xf3a66a, { emissive: 0xf3a66a, emissiveIntensity: 0.6 });
  const dummy = new THREE.Object3D();
  const ui = createUI();
  const colliders = [];
  let session = null, disposed = false;
  let knownId = '', nextRequestId = 0, pendingContact = null, pendingElement = null, contactNotBefore = 0;
  const seenElements = new Set();

  function mesh(geometry, material, parent, x, y, z, sx = 1, sy = 1, sz = 1) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z); object.scale.set(sx, sy, sz); parent.add(object); return object;
  }
  function arena(id) {
    const group = new THREE.Group(), def = definition(id);
    group.name = `quest-arena-${id}`; group.position.set(def.center.x, 0, def.center.z); root.add(group);
    if (id !== 'maze') mesh(cube, groundMat, group, 0, -0.015, 0, 19, 0.04, 17);
    return group;
  }
  const arenas = Object.fromEntries(QUESTS.map(def => [def.id, arena(def.id)]));
  const posts = new THREE.InstancedMesh(cube, iron, 24), bulbs = new THREE.InstancedMesh(sphere, gold, 24);
  let post = 0;
  for (const def of QUESTS.filter(quest => quest.id !== 'maze')) for (const x of [-9.2, 9.2]) for (const z of [-7.8, 7.8]) {
    dummy.position.set(def.center.x + x, 1.1, def.center.z + z); dummy.rotation.set(0, 0, 0); dummy.scale.set(0.09, 2.2, 0.09); dummy.updateMatrix(); posts.setMatrixAt(post, dummy.matrix);
    dummy.position.y = 2.3; dummy.scale.setScalar(0.16); dummy.updateMatrix(); bulbs.setMatrixAt(post++, dummy.matrix);
  }
  root.add(posts, bulbs);

  const rings = RING_OFFSETS.map(([x, z], index) => {
    const object = mesh(ring, inactive, arenas.rings, x, 1.7, z, 1.25, 1.25, 1.25); object.name = `quest-ring-${index}`;
    mesh(cube, iron, arenas.rings, x - 1.42, 0.85, z, 0.07, 1.7, 0.07);
    mesh(cube, iron, arenas.rings, x + 1.42, 0.85, z, 0.07, 1.7, 0.07);
    return object;
  });
  const ghosts = GHOST_OFFSETS.map(([x, z], index) => {
    const group = new THREE.Group(); group.name = `quest-hidden-ghost-${index}`; group.position.set(x, 0.5, z); arenas.ghosts.add(group);
    mesh(sphere, ghostMaterial, group, 0, 0.75, 0, 0.43, 0.6, 0.43);
    mesh(cone, ghostMaterial, group, 0, 0.25, 0, 0.58, 0.85, 0.58).rotation.z = Math.PI;
    for (const side of [-1, 1]) mesh(sphere, eyeMaterial, group, side * 0.14, 0.85, 0.39, 0.055, 0.08, 0.03);
    const screen = mesh(cube, wood, arenas.ghosts, x + (index % 2 ? 1.7 : -1.7), 0.9, z, 1.2, 1.8, 0.5); screen.rotation.y = index * 0.8;
    return group;
  });
  const pads = PAD_OFFSETS.map(([x, z], index) => mesh(disc, mat(padColors[index], { emissive: padColors[index], emissiveIntensity: 0.15 }), arenas.runes, x, 0.06, z, 1.2, 1, 1.2));
  const lanterns = LANTERN_OFFSETS.map(([x, z], index) => {
    const object = mesh(gem, gold, arenas.lanterns, x, 1.15, z); object.name = `quest-star-lantern-${index}`;
    mesh(disc, iron, arenas.lanterns, x, 0.04, z, 0.45, 0.5, 0.45);
    return object;
  });
  const rocks = ROCK_OFFSETS.map(([x, z], index) => {
    const object = mesh(rockGeometry, violet, arenas.giant, x, 0.95, z, 0.9, 1.45, 0.9); object.name = `quest-seal-rock-${index}`;
    mesh(ring, gold, arenas.giant, x, 0.08, z, 0.8, 0.8, 0.8).rotation.x = -Math.PI / 2;
    return object;
  });
  const debris = new THREE.InstancedMesh(gem, stone, 30); debris.visible = false; debris.frustumCulled = false; debris.instanceMatrix.setUsage(THREE.DynamicDrawUsage); arenas.giant.add(debris);
  mesh(disc, stone, arenas.altar, 0, 0.2, 0, 1.4, 3, 1.4);
  mesh(cube, iron, arenas.altar, 0, 0.85, 0, 0.7, 1.2, 0.7);
  const altar = mesh(gem, altarMaterial, arenas.altar, 0, 1.65, 0, 1.6, 1.6, 1.6);
  const altarRing = mesh(ring, gold, arenas.altar, 0, 1.65, 0, 0.9, 0.9, 0.9);
  mesh(ring, violet, arenas.altar, 0, 0.08, 0, 3.8, 3.8, 3.8).rotation.x = -Math.PI / 2;

  const mazeData = mazePoints(), wallCells = [];
  QUEST_MAZE.rows.forEach((row, iz) => [...row].forEach((tile, ix) => {
    if (tile !== '#') return;
    const x = QUEST_MAZE.x + (ix + 0.5) * QUEST_MAZE.cell, z = QUEST_MAZE.z + (iz + 0.5) * QUEST_MAZE.cell;
    wallCells.push({ x, z });
    colliders.push({ minX: x - 0.75, maxX: x + 0.75, minZ: z - 0.75, maxZ: z + 0.75 });
  }));
  const walls = new THREE.InstancedMesh(cube, stone, wallCells.length); walls.name = 'quest-maze-walls';
  wallCells.forEach(({ x, z }, index) => {
    dummy.position.set(x, 1.1, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1.5, 2.2, 1.5); dummy.updateMatrix(); walls.setMatrixAt(index, dummy.matrix);
  });
  root.add(walls);
  const mazeRunes = mazeData.runes.map((point, index) => {
    const object = mesh(gem, gold, root, point.x, 1, point.z); object.name = `quest-maze-rune-${index}`; return object;
  });
  const exit = mesh(ring, inactive, root, mazeData.exit.x, 1, mazeData.exit.z, 0.6, 0.8, 0.6);
  const entrance = mesh(ring, complete, root, 0, 1, -207.6, 0.62, 0.82, 0.62);
  entrance.name = 'quest-maze-entrance';
  const arrow = mesh(cone, gold, root, 0, 4, 0, 0.26, 0.65, 0.26); arrow.rotation.z = Math.PI; arrow.visible = false;

  function state() {
    const current = getState(), player = current.player;
    return { current, position: player.position, mode: player.mode || 'walk', seated: player.seated, night: current.dayMode === 'night', scale: current.scale ?? ((current.selfState?.giantUntil || player.giantUntil || 0) > current.time ? 3 : 1) };
  }

  function stop() {
    session = null; pendingContact = null; pendingElement = null; arrow.visible = false;
    if (ui) { ui.hud.hidden = true; if (ui.dialog.open) ui.dialog.close(); }
  }

  function start(id) {
    if (disposed) return false;
    const def = definition(id);
    if (!def) return false;
    const s = state();
    if (s.mode !== 'walk' || s.seated) { toast('先恢复步行，再来参加挑战。'); return false; }
    if (Math.hypot(s.position.x - def.position.x, s.position.z - def.position.z) > 22) { toast('先走到这个挑战的入口。'); return false; }
    if (def.nightOnly && !s.night) { toast('这个挑战在万圣夜开放。'); return false; }
    if (id === 'maze' && s.scale > 1.5) { toast('恢复正常体型后，再进入迷宫。'); return false; }
    stop();
    session = createQuestSession(id, s.current.time);
    if (ui) { ui.hud.hidden = false; ui.title.textContent = def.name; ui.progress.max = def.goal; }
    toast(`${def.name}开始，走进场地。J 可取消。`);
    return true;
  }

  function finish(time) {
    if (!session || session.reported) return;
    session.reported = true;
    const result = questResult(session, time), previous = bestScore(session.id);
    if (result.score > previous) try { localStorage.setItem(`park-quest-best:${session.id}`, String(result.score)); } catch {}
    if (ui) {
      release(); ui.progress.value = session.progress; ui.hud.hidden = true;
      ui.resultTitle.textContent = result.success ? `${session.definition.name} · 完成` : `${session.definition.name} · 下次加油`;
      ui.summary.textContent = `${result.summary}，获得 ${result.score} 分。`;
      ui.best.textContent = `本机最佳 ${Math.max(previous, result.score)} 分`;
      ui.dialog.showModal();
    }
    onResult?.(result);
  }

  function hint(time, s) {
    const run = session, age = time - run.startedAt;
    if (s.mode !== 'walk' || s.seated) return '恢复步行后继续，计时仍在进行。';
    if (run.id === 'rings') return `向金色光环起跳，从南向北穿过它。已过 ${run.progress}/6 环。`;
    if (run.id === 'ghosts') return `幽灵短暂现身时，靠近并按 H 捕捉。已捉 ${run.progress}/3。`;
    if (run.id === 'runes') return age < 6 ? `记住亮盘顺序。盘位从左到右为 1–4，${Math.ceil(6 - age)} 秒后复现。` : `踩盘复现记忆顺序，已完成 ${run.progress}/6 步。失误 ${run.mistakes}/3。`;
    if (run.id === 'lanterns') return `走近悬浮星灯将它收起。已收集 ${run.progress}/9 盏。`;
    if (run.id === 'giant') return !s.night ? '等待万圣夜，再按 Q 巨化。' : s.scale < 2.5 ? `按 Q 巨化，靠近封印石将它击碎。已碎 ${run.progress}/5。` : `巨化已生效，走近剩下的封印石。已碎 ${run.progress}/5。`;
    if (run.id === 'altar') return `站在祭坛 1.3–6.5 米处瞄准，依次 ${ALTAR_SEQUENCE.map(element => elementNames[element]).join(' → ')}。已完成 ${run.progress}/4，失误 ${run.mistakes}/3。`;
    return run.progress < 3 ? `沿墙间小路找到三枚符文，再找北侧光门。已找到 ${run.progress}/3。` : '三枚符文已齐，寻找东北角的绿色出口。';
  }

  function visuals(time) {
    const run = session, id = run?.id;
    rings.forEach((object, index) => { object.material = id === 'rings' ? index < run.progress ? complete : index === run.progress ? gold : inactive : inactive; });
    ghosts.forEach((group, index) => { group.visible = id === 'ghosts' && !run.collected.has(index) && ghostVisible(index, time); group.position.y = 0.5 + Math.sin(time * 2 + index) * 0.12; });
    const demo = id === 'runes' && time - run.startedAt < 6;
    const lit = demo ? RUNE_SEQUENCE[Math.min(5, Math.floor(time - run.startedAt))] : -1;
    pads.forEach((pad, index) => { pad.material.emissiveIntensity = lit === index ? 1.5 : 0.13; pad.scale.y = lit === index ? 3 : 1; });
    lanterns.forEach((object, index) => { object.visible = id !== 'lanterns' || !run.collected.has(index); object.position.y = 1.15 + Math.sin(time * 2 + index) * 0.12; object.rotation.y = time * 0.6 + index; });
    rocks.forEach((object, index) => { object.visible = id !== 'giant' || !run.collected.has(index); });
    debris.visible = id === 'giant' && run.brokenAt.some(at => time - at < 1.1);
    if (debris.visible) {
      for (let i = 0; i < 30; i++) {
        const stoneIndex = Math.floor(i / 6), elapsed = time - run.brokenAt[stoneIndex], active = Number.isFinite(elapsed) && elapsed >= 0 && elapsed < 1.1, age = active ? elapsed : 0, a = i * 2.399963;
        dummy.position.set(ROCK_OFFSETS[stoneIndex][0] + Math.cos(a) * age * 1.5, active ? 1 + age * 3 - age * age * 3 : 0, ROCK_OFFSETS[stoneIndex][1] + Math.sin(a) * age * 1.5);
        if (!active) dummy.position.set(0, 0, 0);
        dummy.rotation.set(i + age, a, age); dummy.scale.setScalar(active ? 0.25 * (1 - age / 1.1) : 0); dummy.updateMatrix(); debris.setMatrixAt(i, dummy.matrix);
      }
      debris.instanceMatrix.needsUpdate = true;
    }
    const nextElement = id === 'altar' ? ALTAR_SEQUENCE[Math.min(run.progress, 3)] : 'fire';
    const tint = { fire: 0xf3a66a, water: 0x79d4ed, lightning: 0xd3c7ff }[nextElement];
    altarMaterial.color.setHex(tint); altarMaterial.emissive.setHex(tint);
    altar.rotation.y = time * 0.55; altarRing.rotation.y = time * 0.3;
    mazeRunes.forEach((object, index) => { object.visible = id !== 'maze' || !run.collected.has(index); object.rotation.y = time * 0.6; });
    exit.material = id === 'maze' && run.progress >= 3 ? complete : inactive;
    arrow.visible = Boolean(run && run.status === 'running' && id !== 'ghosts' && id !== 'runes' && id !== 'maze');
    if (arrow.visible) {
      let target;
      if (id === 'rings') target = questPoint(run.definition, RING_OFFSETS[run.progress]);
      else if (id === 'lanterns' || id === 'giant') {
        const offsets = id === 'lanterns' ? LANTERN_OFFSETS : ROCK_OFFSETS;
        const next = offsets.findIndex((_, index) => !run.collected.has(index));
        target = questPoint(run.definition, offsets[Math.max(0, next)]);
      } else target = { x: run.definition.center.x, z: run.definition.center.z };
      arrow.position.set(target.x, 3.8 + Math.sin(time * 3) * 0.14, target.z);
    }
  }

  function update(dt, time) {
    if (disposed || !Number.isFinite(time)) return;
    if (session?.status === 'running') {
      const s = state();
      tickQuest(session, s, time);
      if (pendingContact?.action && pendingContact.confirmed && time >= pendingContact.action.effectAt) {
        const pending = pendingContact; pendingContact = null;
        if (pending.session === session) actQuest(session, { type: 'contact', target: pending.target.id, kind: pending.target.kind }, s, pending.action.effectAt);
      }
      if (!pendingContact && session.status === 'running' && ['lanterns', 'giant', 'maze'].includes(session.id)) requestContact(s, time);
      if (session.status !== 'running') finish(time);
      else if (ui) {
        const message = hint(time, s), remaining = `${Math.max(0, Math.ceil(session.endsAt - time))} 秒`;
        if (ui.status.textContent !== message) ui.status.textContent = message;
        if (ui.timer.textContent !== remaining) ui.timer.textContent = remaining;
        ui.progress.value = session.progress;
      }
    }
    if (session && session.status !== 'running' && !session.reported) finish(time);
    visuals(time);
  }

  function requestContact(s, time) {
    if (pendingContact || pendingElement || time < contactNotBefore || isActionBusy(s.current.selfState?.action, time)) return false;
    const target = getQuestContact(session, s, time);
    if (!target) return false;
    const dx = target.position.x - s.position.x, dz = target.position.z - s.position.z, length = Math.hypot(dx, dz);
    pendingContact = { session, target, requestId: ++nextRequestId, action: null, confirmed: false };
    send({ type: 'action', kind: target.kind, requestId: pendingContact.requestId, ...(length > .001 ? { direction: { x: dx / length, y: 0, z: dz / length } } : {}) });
    return true;
  }

  function handle(message) {
    if (message.type === 'welcome') { knownId = message.id; pendingContact = null; pendingElement = null; }
    const selfId = getState().myId || knownId;
    if (message.type === 'error') {
      if (pendingContact && message.requestId === pendingContact.requestId) { pendingContact = null; contactNotBefore = getState().time + .3; }
      if (pendingElement && !message.requestId) pendingElement = null;
      return;
    }
    if (message.type === 'teleport' || message.type === 'mode' && message.reason === 'relic-exit') { pendingContact = null; pendingElement = null; return; }
    if (!selfId || message.id !== selfId) return;
    if (message.type === 'action') {
      if (message.action) {
        if (pendingContact && message.action.requestId === pendingContact.requestId && message.action.kind === pendingContact.target.kind) pendingContact.action = message.action;
        if (pendingElement && message.action.element === pendingElement.element) {
          pendingElement.actionId = message.action.id;
          session.readyAt[pendingElement.element] = message.action.effectAt + ELEMENTS[pendingElement.element].cooldown;
        }
      } else {
        if (pendingContact?.action?.id === message.actionId && message.reason !== 'complete') pendingContact = null;
        if (pendingElement?.actionId === message.actionId) pendingElement = null;
      }
    }
    if (message.type === 'action-effect' && pendingContact?.action?.id === message.actionId && pendingContact.requestId === message.requestId) pendingContact.confirmed = true;
    if (message.type === 'element' && session?.id === 'altar' && pendingElement?.session === session && pendingElement.element === message.element && (!pendingElement.actionId || pendingElement.actionId === message.actionId) && message.startAt >= pendingElement.requestedAt - .1) {
      const token = message.actionId || `${message.id}:${message.startAt}`;
      if (seenElements.has(token)) return;
      seenElements.add(token); if (seenElements.size > 128) seenElements.delete(seenElements.values().next().value);
      pendingElement = null;
      const s = state();
      session.readyAt[message.element] = message.startAt + ELEMENTS[message.element].cooldown;
      if (!actQuest(session, { type: 'element', element: message.element, direction: message.direction }, { ...s, position: message.position }, message.startAt)) toast('站到祭坛附近，瞄准发光晶体再施法。');
    }
  }

  function command(code) {
    if (!session || session.status !== 'running') return false;
    if (code === 'KeyJ') { stop(); toast('挑战已取消，可回入口重新开始。'); return true; }
    if (code === 'KeyF' || code === 'KeyR') { toast('挑战期间请步行游玩。J 可取消。'); return true; }
    const s = state(), time = s.current.time;
    if (session.id === 'ghosts' && code === 'KeyH') {
      if (!requestContact(s, time)) toast('再靠近现身中的幽灵一点，现身时按 H。');
      return true;
    }
    const element = { KeyZ: 'fire', KeyX: 'water', KeyC: 'lightning' }[code];
    if (session.id !== 'altar' || !element) return false;
    if (pendingElement || pendingContact || isActionBusy(s.current.selfState?.action, time)) { toast('先完成当前动作。'); return true; }
    if (!s.night) { toast('元素祭坛在万圣夜开放。'); return true; }
    const ready = Math.max(session.readyAt[element] || 0, s.current.selfState?.elementReadyAt?.[element] || 0);
    if (time < ready) { toast(`这个元素还需 ${Math.ceil(ready - time)} 秒恢复。`); return true; }
    const { yaw = 0, pitch = 0 } = s.current;
    const direction = { x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
    pendingElement = { session, element, requestedAt: time, actionId: null };
    send({ type: 'element', element, direction });
    return true;
  }

  if (ui) {
    ui.cancel.onclick = () => { stop(); toast('挑战已取消。'); };
    ui.close.onclick = () => ui.dialog.close();
    ui.replay.onclick = () => { const id = session?.id; if (id) start(id); };
  }
  visuals(0);
  return {
    start, update, command, handle, stop, colliders, root,
    artHooks: { root, arenas, rings, ghosts, pads, lanterns, rocks, debris, altar, altarRing, walls, mazeRunes, entrance, exit, arrow },
    get active() { return session?.status === 'running'; },
    get id() { return session?.status === 'running' ? session.id : null; },
    get modal() { return Boolean(ui?.dialog.open); },
    dispose() {
      if (disposed) return;
      stop(); disposed = true; root.removeFromParent();
      root.traverse(object => { if (object.isInstancedMesh) object.dispose(); });
      geometries.forEach(geometry => geometry.dispose()); materials.forEach(material => material.dispose());
      ui?.hud.remove(); ui?.dialog.remove();
    },
  };
}
