import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { readFile, stat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { WebSocket, WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { resolveZonePolishStep } from './src/zone-polish-collision.js';
import { RIDE_DEFS, ALL_TICKET_NPCS, getRidePhase } from './src/ride-state.js';
import { RIDE_BOARDING_SECONDS, canBoardRide, getRideTransferState } from './src/ride-transfer-rules.js';
import { EXPANSION_RIDES, PARK_BOUNDS } from './src/expansion-rules.js';
import { GIANT_SKILL, getBeijingDayMode, getGiantScale } from './src/park-rules.js';
import { BROOM, canUseBroomAt, resolveBroomStep, getBroomFlightRange } from './src/broom-rules.js';
import { OCEAN, OCEAN_CITY, OCEAN_SITES, OCEAN_TRANSPORTS, isInOcean, isInOceanCityAir, isOnOceanDock, isOceanSurfaceWater, getOceanFloor, resolveOceanStep } from './src/ocean-rules.js';
import { LAKE, LAKE_DOCK_HEIGHT, SWIM_Y, SITES, DIVE_SPAWN, DIVE_EXIT, ELEMENTS, isInLake, isOnDock, isSurfaceWater, lakeFloor } from './src/adventure-rules.js';
import { RELIC, RELIC_GUARD, isInRelic, isInRelicWater, resolveRelicStep } from './src/relic-rules.js';
import { createRelicParty, addRelicMember, removeRelicMember, startRelicParty, interactRelic, warpRelicMember, moveRelicMember, tickRelicParty, hitRelicGuard, relicSnapshot } from './src/relic-state.js';
import { getTravelDestination } from './src/travel-rules.js';
import { createAction, isActionBusy, isActionMovementLocked, getActionPosition } from './src/action-rules.js';
import { getBroomMotionPolicy } from './src/flight-motion.js';
import { ZONE_NPCS, ZONE_TRAIN, WORLD_ZONE_MISSIONS, getWorldZoneFloor, resolveWorldZoneStep, canUseZoneMagic, isInQuidditchField } from './src/world-zone-rules.js';
import { createZoneProgress, startZoneMission, interactZoneTarget, learnZoneElement, tickZoneProgress, retryZoneMission, drainZoneEvents, zoneProgressSnapshot, resolveZoneEncounterStep, createQuidditch, joinQuidditch, leaveQuidditch, startQuidditch, quidditchSlot, throwQuaffle, stealQuaffle, catchSnitch, tickQuidditch, quidditchSnapshot, getQuaffleHandOrigin } from './src/world-zone-state.js';
import { REALM_DISCOVERIES, resolveDiscoveryStep } from './src/realm-discoveries-rules.js';
import { createDiscoveryProgress, validateDiscoveryCommand, applyDiscoveryCommand, discoverySnapshot } from './src/realm-discoveries-state.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const ROOM_LIMIT = 20;
const RIDES = Object.freeze({
  ferris: 8, carousel: 8, pirate: 8, coaster: 4,
  ...Object.fromEntries(Object.entries(EXPANSION_RIDES).map(([id, ride]) => [id, ride.seats])),
  ...Object.fromEntries(Object.entries(OCEAN_TRANSPORTS).map(([id, ride]) => [id, ride.seats])),
});
const BOARDING = Object.freeze({
  ferris: { x: -25, y: 0, z: -2 }, carousel: { x: 23, y: 0, z: 31.4 },
  pirate: { x: -27, y: 0, z: 33.7 }, coaster: { x: 11, y: 0, z: -6 },
  ...Object.fromEntries(Object.entries(EXPANSION_RIDES).map(([id, ride]) => [id, ride.boarding])),
  ...Object.fromEntries(Object.entries(OCEAN_TRANSPORTS).map(([id, ride]) => [id, ride.boarding])),
});
const COLORS = [0xf4a261, 0x65cbbb, 0x8fb8e8, 0xe5b76f, 0xe69894, 0xadd391];
const FISH = [{ id: 'silver', name: '月光银鱼', rarity: '普通' }, { id: 'carp', name: '南瓜锦鲤', rarity: '普通' }, { id: 'blue', name: '蓝鳍小鱼', rarity: '普通' }];
const GHOST_FISH = { id: 'ghost', name: '幽灵鱼', rarity: '稀有' };
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };

const surfaceWater = (x, z) => isSurfaceWater(x, z) || isOceanSurfaceWater(x, z);
const waterBody = (x, z) => isInLake(x, z) || isInOcean(x, z);

function send(ws, message) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}

function error(ws, code, message, details = {}) {
  send(ws, { type: 'error', code, message, ...details });
}

function elementDirection(direction) {
  if (!direction || !['x', 'y', 'z'].every(key => typeof direction[key] === 'number' && Number.isFinite(direction[key]))) return null;
  const length = Math.hypot(direction.x, direction.y, direction.z);
  return length >= .01 && length <= 1000 ? { x: direction.x / length, y: direction.y / length, z: direction.z / length } : null;
}
function acceptsGzip(header = '') {
  const entries = String(header).split(',').map(value => value.trim().split(';').map(part => part.trim()));
  const match = entries.find(([name]) => name.toLowerCase() === 'gzip') || entries.find(([name]) => name === '*');
  if (!match) return false;
  const quality = match.slice(1).find(value => /^q=/i.test(value));
  return quality === undefined || Number(quality.slice(2)) > 0 && Number(quality.slice(2)) <= 1;
}

function localAddresses(port) {
  const ips = new Set();
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === 'IPv4' && !entry.internal && !entry.address.startsWith('169.254.')) ips.add(entry.address);
    }
  }
  return [...ips].map(ip => `http://${ip}:${port}`);
}

function staticFile(rawPath) {
  let pathname;
  try { pathname = decodeURIComponent(rawPath); } catch { return null; }
  if (pathname.includes('\\') || pathname.includes('\0') || pathname.split('/').some(p => p === '..' || p.startsWith('.'))) return null;
  let relative;
  if (pathname === '/' || pathname === '/index.html') relative = 'index.html';
  else if (pathname.startsWith('/src/') || pathname.startsWith('/public/')) relative = pathname.slice(1);
  else if (pathname.startsWith('/assets/park/') && /\.(glb|png|jpg)$/.test(pathname)) relative = pathname.slice(1);
  else if (pathname.startsWith('/vendor/three/build/')) relative = `node_modules/three/build/${pathname.slice('/vendor/three/build/'.length)}`;
  else if (pathname.startsWith('/vendor/three/examples/jsm/')) relative = `node_modules/three/examples/jsm/${pathname.slice('/vendor/three/examples/jsm/'.length)}`;
  else return null;
  const filename = path.resolve(ROOT, relative);
  if (!filename.startsWith(`${ROOT}${path.sep}`) || !MIME[path.extname(filename).toLowerCase()]) return null;
  return filename;
}

export async function createParkServer({ port = 8787, host = '0.0.0.0', now = () => Date.now() } = {}) {
  const clock = now;
  const rooms = new Map();
  let actualPort = port;
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob: ws: wss:; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'");
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }); res.end(); return;
    }
    const rawPath = (req.url ?? '/').split('?')[0];
    let url;
    try { url = new URL(req.url ?? '/', 'http://localhost'); } catch { res.writeHead(400); res.end(); return; }
    if (rawPath === '/api/info') {
      res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ port: actualPort, localUrl: `http://localhost:${actualPort}`, lanUrls: localAddresses(actualPort), roomLimit: ROOM_LIMIT, serverTime: clock() })); return;
    }
    if (rawPath === '/api/qr') {
      const target = url.searchParams.get('url') ?? '';
      let parsed;
      try { parsed = new URL(target); } catch { /* invalid URL below */ }
      if (!parsed || !['http:', 'https:'].includes(parsed.protocol) || target.length > 2048 || parsed.username || parsed.password) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('二维码需要有效的 HTTP 或 HTTPS 地址。'); return;
      }
      try {
        const svg = await QRCode.toString(target, { type: 'svg', margin: 2, errorCorrectionLevel: 'M', color: { dark: '#142326', light: '#ffffff' } });
        res.writeHead(200, { 'Content-Type': MIME['.svg'], 'Cache-Control': 'no-store' }); res.end(svg);
      } catch { res.writeHead(400); res.end(); }
      return;
    }
    if (rawPath === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const filename = staticFile(rawPath);
    if (!filename) { res.writeHead(404); res.end('Not found'); return; }
    try {
      const metadata = await stat(filename);
      if (!metadata.isFile()) { res.writeHead(404); res.end(); return; }
      let selected = filename, selectedMetadata = metadata, encoding = 'identity';
      if (filename.endsWith('.glb')) {
        res.setHeader('Vary', 'Accept-Encoding');
        if (acceptsGzip(req.headers['accept-encoding'])) {
          try { const compressed = await stat(filename + '.gz'); if (compressed.isFile() && compressed.mtimeMs >= metadata.mtimeMs && compressed.size < metadata.size) { selected = filename + '.gz'; selectedMetadata = compressed; encoding = 'gzip'; } } catch { /* No current sidecar: retain the original asset. */ }
        }
      }
      const etag = `"${metadata.mtimeMs.toString(36)}-${metadata.size.toString(36)}-${encoding}-${selectedMetadata.mtimeMs.toString(36)}-${selectedMetadata.size.toString(36)}"`;
      res.setHeader('ETag', etag); res.setHeader('Cache-Control', rawPath.startsWith('/vendor/') ? 'public, max-age=3600' : 'no-cache');
      res.setHeader('Content-Type', MIME[path.extname(filename).toLowerCase()]);
      if (encoding === 'gzip') res.setHeader('Content-Encoding', encoding);
      if (String(req.headers['if-none-match'] || '').split(',').some(value => value.trim() === '*' || value.trim().replace(/^W\//, '') === etag)) { res.writeHead(304); res.end(); return; }
      const body = req.method === 'HEAD' ? null : await readFile(selected);
      res.writeHead(200, { 'Content-Length': selectedMetadata.size });
      res.end(body);
    } catch { res.writeHead(404); res.end('Not found'); }
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });

  function broadcast(room, data) {
    for (const player of room.players.values()) send(player.ws, data.type === 'state' ? snapshot(room, 'state', player) : data);
  }

  function relicParty(room, player) {
    return room.relicParties.get(player?.relicPartyId);
  }

  function insideRelic(room, player) {
    const party = relicParty(room, player);
    return party && party.status !== 'lobby' ? party : null;
  }

  function scopedBroadcast(room, source, data) {
    const sourceParty = insideRelic(room, source);
    for (const player of room.players.values()) {
      const targetParty = insideRelic(room, player);
      if (sourceParty ? targetParty?.id === sourceParty.id : !targetParty) send(player.ws, data);
    }
  }

  function leaveRelic(room, player, connected = true) {
    const party = relicParty(room, player), wasInside = insideRelic(room, player);
    if (!party) return;
    cancelAction(room, player, 'relic-exit');
    removeRelicMember(party, player.id);
    if (!party.members.size) room.relicParties.delete(party.id);
    player.lastRelicId = party.id; player.relicPartyId = null; player.relicWarp = 0;
    if (wasInside) {
      Object.assign(player, RELIC.exit); player.mode = 'walk'; player.flightType = null;
      player.moving = false; player.yaw = 0; player.lastMove = clock();
    }
    if (connected) sendMode(player, 'relic-exit');
  }

  function refreshRoomTime(room) {
    if (room.timeMode === 'auto') room.dayMode = getBeijingDayMode(clock());
    if (room.dayMode === 'day') for (const player of room.players.values()) {
      if (player.action && (player.action.kind === 'giant' || (player.action.kind.startsWith('element-') && clock() / 1000 < player.action.effectAt && !insideRelic(room, player) && !canUseZoneMagic(player, player.zoneProgress?.mission)))) cancelAction(room, player, 'daylight');
      player.giantUntil = 0;
      if (player.mode === 'fly' && player.flightType !== 'broom') {
        player.mode = surfaceWater(player.x, player.z) ? 'swim' : 'walk';
        player.flightType = null;
        player.y = player.mode === 'swim' ? SWIM_Y : isOnDock(player.x,player.z)?LAKE_DOCK_HEIGHT:isOnOceanDock(player.x,player.z)?.29:0;
        player.lastMove = clock();
        cancelFishing(player, '天亮了，已收起钓竿。');
        sendMode(player);
      }
    }
  }

  function position(player) {
    return { x: player.x, y: player.y, z: player.z };
  }
  function groundAt(player) { return getWorldZoneFloor(player) ?? (isInOceanCityAir(player) ? OCEAN_CITY.floor : isOnDock(player.x, player.z) ? LAKE_DOCK_HEIGHT : isOnOceanDock(player.x, player.z) ? .29 : 0); }

  function broomStepBlocked(player, next) {
    return resolveBroomStep(player, next).blocked
      || resolveZonePolishStep(player, next, 'fly').blocked
      || resolveDiscoveryStep(player, next, 'fly').blocked
      || resolveZoneEncounterStep(player, next, player.zoneProgress?.mission).blocked
      || resolveOceanStep(player, next, 'fly').blocked;
  }

  function broomLanding(player) {
    const target = { ...position(player), y: groundAt(player) };
    return !surfaceWater(target.x, target.z) && canUseBroomAt(target) && !broomStepBlocked(player, target) ? target : null;
  }

  function recordMode(player) {
    const history = player.modeHistory;
    if (history.current !== player.mode) {
      history.previous = history.current;
      history.current = player.mode;
      history.changedAt = clock();
    }
  }

  function sendMode(player, reason) {
    recordMode(player);
    send(player.ws, { type: 'mode', mode: player.mode, flightType: player.flightType, broomOwned: player.broomOwned, position: position(player), yaw: player.yaw, travelEpoch: player.travelEpoch, ...(reason ? { reason } : {}) });
  }

  function cancelFishing(player, message) {
    if (!player.fishing) return;
    player.fishing = null;
    send(player.ws, { type: 'fishing', fishing: null, message });
  }

  function cancelAction(room, player, reason = 'cancelled') {
    if (!player.action) return;
    const actionId = player.action.id;
    if (player.action.kind === 'zone-transit' && room.zoneTrain) { room.zoneTrain.passengers = room.zoneTrain.passengers.filter(id => id !== player.id); const seat = room.zoneTrain.seats?.indexOf(player.id); if (seat >= 0) room.zoneTrain.seats[seat] = null; }
    player.action = null; player.actionData = null;
    scopedBroadcast(room, player, { type: 'action', id: player.id, action: null, actionId, reason });
  }

  function beginAction(room, player, kind, details = {}, payload = {}) {
    const instance = insideRelic(room, player);
    const action = createAction(kind, clock() / 1000, { id: randomUUID(), origin: position(player), yaw: player.yaw, travelEpoch: player.travelEpoch, relicId: instance?.id ?? null, relicWarp: player.relicWarp, ...details });
    player.action = action; player.actionData = { effectDone: false, ...payload };
    if (isActionMovementLocked(action, clock() / 1000)) player.moving = false;
    scopedBroadcast(room, player, { type: 'action', id: player.id, action });
    return action;
  }

  function nearbyBroadcast(room, player, data) {
    const instance = insideRelic(room, player);
    for (const other of room.players.values()) {
      const target = insideRelic(room, other);
      if ((instance ? target?.id === instance.id : !target) && (other.id === player.id || near(other, player, 65))) send(other.ws, data);
    }
  }

  function executeWorldCommand(room, player, data, time) {
    const bad = (code, message) => { throw Object.assign(new Error(message), { code }); };
    if (data.type === 'zone') {
      if (data.action === 'start') {
        const variant = data.variant ?? 'core';
        if (!['core', 'signature'].includes(variant)) bad('BAD_ZONE_VARIANT', '请选择基础挑战或本区特色变式。');
        return startZoneMission(player, data.zoneId, time, { variant, dayMode: room.dayMode, seed: Number.parseInt(randomUUID().slice(0, 8), 16) });
      }
      if (data.action === 'retry') return applyZoneWarp(room, player, retryZoneMission(player, time));
      if (data.action === 'interact') {
        const result = interactZoneTarget(player, data.target, time);
        if (result?.minecart) {
          const cart = result.minecart;
          return beginAction(room, player, 'minecart-ride', { vehicleType: 'minecart', zoneId: 'underground', startAt: cart.startAt, effectAt: cart.effectAt, recoverAt: cart.endAt, endAt: cart.endAt + .6, movementStartAt: cart.effectAt, movementEndAt: cart.endAt, path: cart.path, target: cart.path.at(-1), targetMode: 'walk' });
        }
        return result;
      }
      if (data.action === 'train') {
        if (!near(player, ZONE_TRAIN.boarding, 7)) bad('TRAIN_TOO_FAR', '请先走到旧北门的学院列车长旁。');
        if (room.zoneTrain && time >= room.zoneTrain.startAt && time < room.zoneTrain.endAt) bad('TRAIN_RUNNING', '列车已经出发，请等下一班。');
        if (!room.zoneTrain || time >= room.zoneTrain.endAt) room.zoneTrain = { id: randomUUID(), startAt: time + 4, endAt: time + 4 + ZONE_TRAIN.duration, passengers: [], seats: Array(8).fill(null) };
        const train = room.zoneTrain; if (train.passengers.length >= 8) bad('TRAIN_FULL', '列车八个座位已满，请等下一班。');
        const trainSeat = train.seats.indexOf(null); train.seats[trainSeat] = player.id; train.passengers.push(player.id); player.giantUntil = 0; cancelFishing(player, '登上学院特快，已收起钓竿。');
        return beginAction(room, player, 'zone-transit', { trainId: train.id, trainSeat, effectAt: train.startAt, recoverAt: train.endAt, endAt: train.endAt + .7, movementStartAt: train.startAt, movementEndAt: train.endAt, path: ZONE_TRAIN.path, target: ZONE_TRAIN.destination, targetMode: 'walk' });
      }
    } else {
      const referee = ZONE_NPCS.find(npc => npc.zoneId === 'quidditch');
      if (data.action === 'join') {
        if (!near(player, referee.position, 7)) bad('QUIDDITCH_NPC_TOO_FAR', '请到学院球场裁判旁报名。');
        if (!room.quidditch || room.quidditch.status === 'complete') room.quidditch = createQuidditch(time);
        return joinQuidditch(room.quidditch, player, data.team, data.role);
      }
      const match = room.quidditch, slot = quidditchSlot(match, player.id);
      if (!slot) bad('QUIDDITCH_NOT_JOINED', '请先找裁判选择队伍与位置。');
      Object.assign(slot, position(player), { yaw: player.yaw, action: player.action });
      if (data.action === 'start') return startQuidditch(match, player.id, time);
      if (data.action === 'shoot') return throwQuaffle(match, slot, data.direction, time);
      if (data.action === 'steal') return stealQuaffle(match, slot, time);
      if (data.action === 'catch') return catchSnitch(match, slot, time);
      if (data.action === 'pass') {
        const target = match.slots.filter(other => other.team === slot.team && other.role === 'chaser' && other.id !== slot.id).sort((a, b) => Math.hypot(a.x - slot.x, a.z - slot.z) - Math.hypot(b.x - slot.x, b.z - slot.z))[0];
        if (!target) bad('QUIDDITCH_NO_TEAMMATE', '当前没有可以传球的队友。');
        const origin = getQuaffleHandOrigin(slot, player.action, time), hand = getQuaffleHandOrigin(target, target.action, time), flight = Math.hypot(hand.x - origin.x, hand.y - origin.y, hand.z - origin.z) / 28;
        return throwQuaffle(match, slot, { x: hand.x - origin.x, y: hand.y - origin.y + 1.1 * flight * flight, z: hand.z - origin.z }, time);
      }
    }
    bad('BAD_WORLD_COMMAND', '没有找到这个区域操作。');
  }

  function applyZoneWarp(room, player, result, zoneId = player.zoneProgress.mission?.id) {
    if (!result?.warp) return;
    cancelAction(room, player, 'zone-checkpoint'); player.travelEpoch++; player.lastMove = clock();
    sendMode(player, 'zone-checkpoint');
    send(player.ws, { type: 'zone-warp', zoneId, position: position(player), mode: player.mode, flightType: player.flightType, yaw: player.yaw, travelEpoch: player.travelEpoch });
  }

  function resolveElementContact(room, player, action, payload, instance, time) {
    if (payload.elementContactDone) return;
    // One physical contact per cast, including an armored/wrong-element hit.
    // Re-aiming a missed stream may land it later; sweeping cannot multiply damage.
    const onContact = () => { payload.elementContactDone = true; };
    if (instance) {
      if (hitRelicGuard(instance, player, action.element, action.direction, time, onContact)) {
        scopedBroadcast(room, player, { type: 'world-feedback', id: action.id + ':hit', actionId: action.id, playerId: player.id, kind: 'hit', position: RELIC_GUARD.target, element: action.element, title: '弱点命中', startAt: time });
      }
    } else learnZoneElement(player, action.element, action.direction, time, getQuaffleHandOrigin(player, action, time), onContact);
  }

  function finishActions(room, time) {
    for (const player of room.players.values()) {
      const action = player.action, payload = player.actionData;
      if (!action || !payload) continue;
      const instance = insideRelic(room, player);
      if (action.travelEpoch !== player.travelEpoch || action.relicId !== (instance?.id ?? null) || (instance && action.relicWarp !== player.relicWarp)) { cancelAction(room, player, 'context-changed'); continue; }
      const broomTransition = ['broom-takeoff', 'broom-land'].includes(action.kind);
      let next = getActionPosition(action, time);
      if (next && broomTransition) {
        if (action.kind === 'broom-land') {
          const landing = broomLanding(player);
          if (!landing) { cancelAction(room, player, 'broom-path-blocked'); error(player.ws, 'BROOM_LANDING', '下方不是安全落点，请先飞到岸上空地。'); sendMode(player, 'broom-blocked'); continue; }
          action.target.y = landing.y;
          next = getActionPosition(action, time);
        }
        // Preserve live XZ. The lift curve sets Y once at its endpoint, then
        // manual climb/descent during the remaining recovery stays untouched.
        const manualLift = action.kind === 'broom-takeoff' && payload.broomLiftDone;
        if (!manualLift) {
          next = { x: player.x, y: next.y, z: player.z };
          if (broomStepBlocked(player, next)) { cancelAction(room, player, 'broom-path-blocked'); error(player.ws, 'BROOM_INDOORS', '起降通路被实体挡住，请绕到空地。'); sendMode(player, 'broom-blocked'); continue; }
          player.y = next.y;
          if (action.kind === 'broom-takeoff' && time >= action.recoverAt) payload.broomLiftDone = true;
        }
      } else if (next) { Object.assign(player, next); player.lastMove = clock(); player.moving = false; }
      if (!payload.effectDone && time >= action.effectAt) {
        payload.effectDone = true;
        if (action.kind.startsWith('element-')) {
          if (room.dayMode !== 'night' && !instance && !canUseZoneMagic(player, player.zoneProgress?.mission)) { cancelAction(room, player, 'daylight'); continue; }
          resolveElementContact(room, player, action, payload, instance, action.effectAt);
          scopedBroadcast(room, player, { type: 'element', id: player.id, actionId: action.id, casterScale: getGiantScale(player, time), element: action.element, position: position(player), direction: action.direction, aimSeq: action.aimSeq, aimAt: action.aimAt, startAt: action.effectAt, until: action.recoverAt });
        } else if (action.kind === 'giant') {
          player.giantUntil = action.effectAt + GIANT_SKILL.duration;
          scopedBroadcast(room, player, { type: 'ability', ability: 'giant', id: player.id, actionId: action.id, startAt: action.effectAt, until: player.giantUntil, readyAt: player.giantReadyAt });
        } else if (['broom-takeoff', 'broom-land', 'dive-enter', 'dive-exit'].includes(action.kind)) {
          player.mode = action.targetMode; player.flightType = action.kind === 'broom-takeoff' ? 'broom' : null;
          sendMode(player, `${action.kind}-effect`);
        } else if (action.kind === 'fishing-cast') {
          send(player.ws, { type: 'fishing', fishing: player.fishing, actionId: action.id, message: '鱼钩已抛出，正在飞向水面。' });
        } else if (action.kind === 'fishing-reel' && payload.success) {
          nearbyBroadcast(room, player, { type: 'catch', phase: 'emerge', id: player.id, actionId: action.id, startAt: action.effectAt, endAt: action.endAt, origin: payload.origin, fish: payload.fish, total: payload.total + 1 });
        } else if (['jump', 'contact', 'strike'].includes(action.kind)) {
          let success = true;
          if (payload.worldCommand) {
            try { executeWorldCommand(room, player, payload.worldCommand, action.effectAt); }
            catch (failure) { success = false; error(player.ws, failure.code ?? 'BAD_WORLD_COMMAND', failure.message, { requestId: payload.worldCommand.requestId, actionId: action.id }); }
          }
          if (payload.relicTarget) {
            try { interactRelic(instance, player, payload.relicTarget, action.effectAt); instance.lastInteraction = { target: payload.relicTarget, actorId: player.id, position: position(player), at: action.effectAt }; }
            catch (failure) { success = false; error(player.ws, failure.code ?? 'BAD_RELIC', failure.message, { actionId: action.id }); }
          }
          if (payload.discoveryCommand) {
            const command = payload.discoveryCommand;
            try {
              const result = applyDiscoveryCommand(player, command, action.effectAt, action.id);
              scopedBroadcast(room, player, { type: 'world-feedback', source: 'discovery', id: action.id + ':discovery', actionId: action.id, playerId: player.id, ...result });
              scopedBroadcast(room, player, { type: 'discovery-operation', playerId: player.id, zoneId: command.zoneId, action: command.action, value: command.value ?? null, at: action.effectAt, actionId: action.id });
              send(player.ws, { type: 'discovery-result', requestId: command.requestId, zoneId: command.zoneId, ok: true, discoveries: discoverySnapshot(player) });
            } catch (failure) { success = false; error(player.ws, failure.code ?? 'BAD_DISCOVERY', failure.message, { requestId: command.requestId, actionId: action.id }); }
          }
          if (success) scopedBroadcast(room, player, { type: 'action-effect', id: player.id, actionId: action.id, requestId: action.requestId, kind: action.kind, time: action.effectAt });
        }
      }
      if (player.action !== action) continue;
      if (action.kind.startsWith('element-') && payload.effectDone && time >= action.effectAt && time < action.recoverAt) resolveElementContact(room, player, action, payload, instance, time);
      if (time < action.endAt) continue;
      if (action.kind === 'ride-board') {
        if (room.seats[player.rideId]?.[player.seatIndex] === player.id && player.rideState === 'boarding') {
          player.seated = true;
          player.rideState = getRidePhase(room.rideSessions[player.rideId], time) === 'boarding' ? 'waiting' : 'running';
          cancelAction(room, player, 'complete'); sendRideStatus(room, player);
        } else { const landing = leaveRide(room, player); sendRideStatus(room, player, { position: landing }); }
        continue;
      }
      if (action.kind === 'ride-leave') {
        const rideId = action.rideId, completed = payload.rideCompleted;
        const landing = leaveRide(room, player, completed);
        player.travelEpoch++;
        sendRideStatus(room, player, { phase: completed ? 'finished' : 'idle', position: landing, ...(completed ? { completed: true, completedRideId: rideId } : {}) });
        continue;
      }
      if (action.kind === 'fishing-reel') {
        if (payload.success) {
          player.fishBag[payload.fish.id] = (player.fishBag[payload.fish.id] ?? 0) + 1;
          send(player.ws, { type: 'catch', phase: 'stored', id: player.id, actionId: action.id, startAt: action.effectAt, endAt: action.endAt, origin: payload.origin, fish: payload.fish, count: player.fishBag[payload.fish.id], total: payload.total + 1 });
        } else error(player.ws, payload.errorCode, payload.message);
      }
      if (next) { if (!broomTransition) Object.assign(player, action.target); player.mode = action.targetMode; player.flightType = action.kind === 'broom-takeoff' ? 'broom' : null; sendMode(player, `${action.kind}-complete`); if (['zone-transit', 'minecart-ride'].includes(action.kind)) { player.travelEpoch++; send(player.ws, { type: 'zone-warp', zoneId: action.zoneId || 'academy', position: position(player), mode: 'walk', yaw: 0, travelEpoch: player.travelEpoch }); } }
      cancelAction(room, player, 'complete');
    }
  }

  function near(player, site, radius) {
    return Math.hypot(player.x - site.x, player.y - site.y, player.z - site.z) <= radius;
  }

  function canFishHere(player) {
    return near(player, SITES.fishing, 5) || isOnDock(player.x, player.z, 'fishing');
  }

  function refreshEvents(room) {
    const now = clock() / 1000, hour = Math.floor(now / 3600);
    if (hour !== room.lastHour) {
      room.lastHour = hour;
      if (room.dayMode === 'night' && now - hour * 3600 < 18) room.events.fireworks = { id: randomUUID(), startAt: hour * 3600, duration: 18 };
    }
    if (room.events.fireworks && now >= room.events.fireworks.startAt + room.events.fireworks.duration) room.events.fireworks = null;
    if (room.events.photo && now >= room.events.photo.captureAt + 4) room.events.photo = null;
    // An escaped hook stays visible until the player reels or stows it.
    // Reel verdicts still use escapeAt, so late input cannot award a fish.
  }

  function joinPhoto(room, player) {
    const photo = room.events.photo;
    if (photo.participants.includes(player.id)) { sendMode(player, 'photo'); return; }
    const index = photo.participants.length;
    photo.participants.push(player.id);
    const wasSeated = player.seated;
    leaveRide(room, player);
    cancelFishing(player, '准备合照，已收起钓竿。');
    player.giantUntil = 0; player.mode = 'walk'; player.flightType = null; player.yaw = Math.PI;
    player.x = (index % 6 - 2.5) * 1.5; player.y = 0; player.z = SITES.photo.z + Math.floor(index / 6) * 2;
    player.lastMove = clock(); player.moving = false;
    if (wasSeated) send(player.ws, { type: 'ride', seated: false, rideId: null, seatIndex: -1, position: position(player), session: null });
    sendMode(player, 'photo');
  }

  function snapshot(room, type = 'state', viewer) {
    refreshRoomTime(room);
    refreshEvents(room);
    const party = viewer && relicParty(room, viewer), instance = viewer && insideRelic(room, viewer);
    const players = [...room.players.values()].filter(player => {
      if (!viewer) return true;
      const other = insideRelic(room, player);
      return instance ? other?.id === instance.id : !other;
    }).map(({ ws, lastMove, rateWindow, messageCount, alive, modeHistory, relicPartyId, relicWarp, relicEpoch, lastRelicId, lastTeleportAt, lastTeleportRequestId, lastActionRequestId, lastDiscoveryRequestId, actionData, realmDiscoveries, zoneProgress, ...player }) => player);
    return { type, time: clock() / 1000, timeMode: room.timeMode, dayMode: room.dayMode, events: room.events, hostId: room.hostId, seats: room.seats, rideSessions: room.rideSessions, playerCount: room.players.size, players, discoveries: discoverySnapshot(viewer), relic: party ? { ...relicSnapshot(party, viewer), lastInteraction: party.lastInteraction ?? null } : null, worldZone: { ...zoneProgressSnapshot(viewer), train: room.zoneTrain || null, quidditch: quidditchSnapshot(room.quidditch, viewer?.id) } };
  }

  function leaveRide(room, player, completed = false) {
    const rideId = player.rideId;
    if (rideId) cancelAction(room, player, 'ride-exit');
    if (rideId && room.seats[rideId]?.[player.seatIndex] === player.id) room.seats[rideId][player.seatIndex] = null;
    if (rideId) {
      Object.assign(player, completed && OCEAN_TRANSPORTS[rideId] ? OCEAN_TRANSPORTS[rideId].destination : BOARDING[rideId]);
      player.mode = 'walk'; player.flightType = null;
      player.lastMove = clock();
      if (room.seats[rideId].every(seat => seat === null)) room.rideSessions[rideId] = null;
    }
    player.rideId = null; player.seatIndex = -1; player.seated = false; player.rideState = null; player.moving = false;
    return { x: player.x, y: player.y, z: player.z };
  }

  function sendRideStatus(room, player, details = {}) {
    send(player.ws, { type: 'ride', phase: player.rideState || 'idle', reserved: !!player.rideId, seated: player.seated, rideId: player.rideId, seatIndex: player.seatIndex, travelEpoch: player.travelEpoch, session: player.rideId ? room.rideSessions[player.rideId] : null, action: player.action?.kind.startsWith('ride-') ? player.action : null, ...details });
  }

  function beginRideExit(room, player, completed = false) {
    const rideId = player.rideId;
    if (!rideId || player.rideState === 'exiting') { sendRideStatus(room, player); return; }
    const wasAttached = player.seated || player.action?.kind === 'ride-board' && clock() / 1000 >= player.action.effectAt;
    const transfer = getRideTransferState(player.action, clock() / 1000);
    const initialSeatBlend = transfer?.seatBlend ?? (player.seated ? 1 : 0);
    cancelAction(room, player, 'ride-leave');
    player.rideState = 'exiting';
    const target = completed && OCEAN_TRANSPORTS[rideId] ? OCEAN_TRANSPORTS[rideId].destination : BOARDING[rideId];
    beginAction(room, player, 'ride-leave', { rideId, seatIndex: player.seatIndex, target, reason: completed ? 'completed' : 'early', transferStyle: 'fade', wasAttached, initialSeatBlend, initialGrip: transfer?.grip ?? initialSeatBlend, initialHandWeight: transfer?.handWeight ?? initialSeatBlend }, { rideCompleted: completed });
    sendRideStatus(room, player);
  }

  function finishRides(room, now) {
    for (const rideId of Object.keys(RIDES)) {
      const phase = getRidePhase(room.rideSessions[rideId], now);
      for (const player of room.players.values()) {
        if (player.rideId !== rideId) continue;
        if (phase === 'finished') { if (player.rideState !== 'exiting') beginRideExit(room, player, true); }
        else if (phase === 'running' && player.rideState === 'waiting') { player.rideState = 'running'; sendRideStatus(room, player); }
      }
    }
  }

  server.on('upgrade', (req, socket, head) => {
    let url;
    try { url = new URL(req.url ?? '/', 'http://localhost'); } catch { socket.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return; }
    if (url.pathname !== '/ws') { socket.end('HTTP/1.1 404 Not Found\r\n\r\n'); return; }
    if (req.headers.origin) {
      try {
        if (new URL(req.headers.origin).host !== req.headers.host) throw new Error('origin');
      } catch { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
    }
    const roomId = (url.searchParams.get('room') || 'CLASS').toUpperCase();
    const name = (url.searchParams.get('name') || '骷髅游客').trim();
    if (!/^[A-Z0-9_-]{1,24}$/.test(roomId) || !name || [...name].length > 24 || /[\x00-\x1f\x7f<>]/.test(name)) {
      socket.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return;
    }
    wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, { roomId, name }));
  });

  wss.on('connection', (ws, { roomId, name }) => {
    ws.on('error', () => {});
    let room = rooms.get(roomId);
    if (!room) {
      room = { id: roomId, players: new Map(), relicParties: new Map(), timeMode: 'auto', dayMode: getBeijingDayMode(clock()), events: { fireworks: null, photo: null }, lastHour: null, hostId: null, seats: Object.fromEntries(Object.entries(RIDES).map(([ride, count]) => [ride, Array(count).fill(null)])), rideSessions: Object.fromEntries(Object.keys(RIDES).map(rideId => [rideId, null])) };
      rooms.set(roomId, room);
    }
    if (room.players.size >= ROOM_LIMIT) {
      error(ws, 'ROOM_FULL', '这个房间已满20人，请换一个房间。'); ws.close(1008, 'Room full'); return;
    }
    const id = randomUUID();
    const index = room.players.size;
    const player = { id, name, x: ((index % 5) - 2) * 1.2, y: 0, z: 78 + Math.floor(index / 5) * 1.2, yaw: 0, moving: false, mode: 'walk', seated: false, rideId: null, seatIndex: -1, rideState: null, giantUntil: 0, giantReadyAt: 0, elementReadyAt: Object.fromEntries(Object.keys(ELEMENTS).map(element => [element, 0])), fishing: null, fishBag: {}, accent: COLORS[index % COLORS.length], ws, lastMove: clock(), rateWindow: clock(), messageCount: 0, alive: true };
    player.broomOwned = true; player.flightType = null;
    player.relicPartyId = null; player.relicWarp = 0; player.relicEpoch = 0; player.lastRelicId = null;
    player.travelEpoch = 0; player.lastTeleportAt = -Infinity; player.lastTeleportRequestId = 0;
    player.action = null; player.actionData = null; player.lastActionRequestId = 0;
    player.zoneProgress = createZoneProgress();
    player.realmDiscoveries = createDiscoveryProgress(); player.lastDiscoveryRequestId = 0;
    player.modeHistory = { current: player.mode, previous: null, changedAt: -Infinity };
    room.players.set(id, player);
    if (!room.hostId) room.hostId = id;
    send(ws, { ...snapshot(room, 'welcome', player), id, room: roomId });
    broadcast(room, snapshot(room));
    ws.on('pong', () => { player.alive = true; });
    ws.on('message', raw => {
      const now = clock();
      refreshRoomTime(room);
      finishActions(room, now / 1000);
      if (now - player.rateWindow > 1000) { player.rateWindow = now; player.messageCount = 0; }
      if (++player.messageCount > 80) { error(ws, 'RATE_LIMIT', '操作过于频繁，请稍后重试。'); ws.close(1008, 'Rate limit'); return; }
      let data;
      try { data = JSON.parse(raw.toString()); } catch { error(ws, 'BAD_MESSAGE', '消息格式无效。'); return; }
      if (!data || typeof data !== 'object' || Array.isArray(data)) { error(ws, 'BAD_MESSAGE', '消息格式无效。'); return; }
      if (data.type === 'teleport') {
        const reject = (code, message) => send(ws, { type: 'error', code, message, requestId: data.requestId });
        if (!Number.isSafeInteger(data.requestId) || data.requestId <= player.lastTeleportRequestId || data.requestId < 1) { reject('BAD_TELEPORT_REQUEST', '传送请求已过期，请重新选择地点。'); return; }
        player.lastTeleportRequestId = data.requestId;
        const destination = getTravelDestination(data.destination);
        if (!destination || ['position', 'x', 'y', 'z', 'room', 'roomId'].some(key => Object.hasOwn(data, key))) { reject('BAD_DESTINATION', '请选择地图上已经开放的固定地点。'); return; }
        if (now - player.lastTeleportAt < 1000) { reject('TELEPORT_COOLDOWN', '传送正在恢复，请一秒后再试。'); return; }
        cancelAction(room, player, 'teleport');
        leaveQuidditch(room.quidditch, player.id, now / 1000);
        leaveRide(room, player);
        leaveRelic(room, player, false);
        cancelFishing(player, '已收起钓竿，准备传送。');
        if (room.events.photo) room.events.photo.participants = room.events.photo.participants.filter(participant => participant !== id);
        Object.assign(player, destination.position);
        player.mode = 'walk'; player.flightType = null; player.giantUntil = 0;
        player.yaw = destination.yaw; player.moving = false; player.lastMove = now;
        player.lastTeleportAt = now; player.travelEpoch++;
        recordMode(player);
        send(ws, { type: 'teleport', destination: destination.key, name: destination.name, requestId: data.requestId, position: position(player), mode: player.mode, yaw: player.yaw, travelEpoch: player.travelEpoch, flightType: null, broomOwned: player.broomOwned });
        broadcast(room, snapshot(room));
        return;
      }
      if (data.type === 'move' && player.travelEpoch > 0 && data.travelEpoch !== player.travelEpoch) return;
      if (data.type === 'move' && isActionMovementLocked(player.action, now / 1000)) return;
      if (data.type === 'aim') {
        const action = player.action, time = now / 1000;
        // Late packets after recovery, cancellation or a new cast cannot steer it.
        if (!action?.kind.startsWith('element-') || data.actionId !== action.id || time < action.startAt || time >= action.recoverAt) return;
        if (!Number.isSafeInteger(data.seq) || data.seq < 1) { error(ws, 'BAD_AIM', '瞄准更新序号无效。'); return; }
        const direction = elementDirection(data.direction);
        if (!direction) { error(ws, 'BAD_DIRECTION', '施法方向无效。'); return; }
        if (data.seq <= action.aimSeq || time - action.aimAt < .05 - 1e-7) return;
        Object.assign(action, { direction, aimSeq: data.seq, aimAt: time });
        scopedBroadcast(room, player, { type: 'aim', id: player.id, actionId: action.id, seq: action.aimSeq, direction, time });
        return;
      }
      const actionBusy = isActionBusy(player.action, now / 1000);
      if (actionBusy && (['element', 'ability', 'mode', 'event'].includes(data.type) || (data.type === 'ride' && data.action !== 'leave' && !(player.rideId && player.rideId === data.rideId)) || (data.type === 'fishing' && data.action !== 'cancel') || (data.type === 'relic' && !['leave', 'list'].includes(data.action)) || (data.type === 'discovery' && data.action !== 'leave') || data.type === 'action')) { error(ws, 'ACTION_BUSY', '请先完成当前动作，再进行下一步。', Number.isSafeInteger(data.requestId) ? { requestId: data.requestId } : {}); return; }
      const instance = insideRelic(room, player);
      if (data.type === 'discovery') {
        if (data.action === 'leave') {
          if (player.actionData?.discoveryCommand) cancelAction(room, player, 'discovery-leave');
          player.realmDiscoveries.activeId = null;
          send(ws, { type: 'discovery-result', requestId: data.requestId, ok: true, discoveries: discoverySnapshot(player) }); return;
        }
        const reject = (code, message) => error(ws, code, message, { requestId: data.requestId });
        if (instance) { reject('DISCOVERY_RELIC', '先返回王城，再操作见闻器械。'); return; }
        if (!Number.isSafeInteger(data.requestId) || data.requestId <= player.lastDiscoveryRequestId) { reject('DISCOVERY_REQUEST', '操作已收到，请等待结果后再试。'); return; }
        try { validateDiscoveryCommand(player, data, now/1000); } catch (failure) { reject(failure.code, failure.message); return; }
        player.lastDiscoveryRequestId = data.requestId;
        const station = REALM_DISCOVERIES[data.zoneId], dx = station.position.x - player.x, dz = station.position.z - player.z, length = Math.hypot(dx, dz) || 1;
        beginAction(room, player, data.action === 'pulse' ? 'strike' : 'contact', { requestId: data.requestId, discoveryId: data.zoneId, discoveryControl: data.action, discoveryValue: data.value, interactionPoint: station.control, direction: { x: dx / length, y: 0, z: dz / length } }, { discoveryCommand: { action: data.action, zoneId: data.zoneId, value: data.value, requestId: data.requestId } });
        broadcast(room, snapshot(room)); return;
      }
      if (['zone', 'quidditch'].includes(data.type)) {
        if (data.action === 'leave') {
          if (data.type === 'zone' && player.action?.kind === 'minecart-ride') {
            const mission = player.zoneProgress.mission, zoneId = player.action.zoneId || 'underground';
            const checkpoint = mission?.checkpoint || getTravelDestination('zone:underground').position;
            cancelAction(room, player, 'world-leave');
            Object.assign(player, position(checkpoint), { mode: 'walk', flightType: null, moving: false });
            if (mission) mission.vehicle = null;
            applyZoneWarp(room, player, { warp: true }, zoneId);
          } else if (player.actionData?.worldCommand?.type === data.type) cancelAction(room, player, 'world-leave');
          if (data.type === 'zone') player.zoneProgress.mission = null;
          else leaveQuidditch(room.quidditch, player.id, now / 1000);
          send(ws, { type: 'world-result', requestId: data.requestId, action: data.action, ok: true }); broadcast(room, snapshot(room)); return;
        }
        const airInteraction = player.mode === 'fly' && data.type === 'quidditch' || data.type === 'zone' && ['interact', 'retry'].includes(data.action) && ['fly', 'dive', 'swim'].includes(player.mode);
        if (instance || player.seated || player.mode !== 'walk' && !airInteraction) { error(ws, 'WORLD_ACTION_MODE', '先结束乘坐或遗迹探险，再到本区向导处。', { requestId: data.requestId }); return; }
        if (!['start', 'interact', 'retry', 'train', 'join', 'shoot', 'steal', 'pass', 'catch'].includes(data.action)) { error(ws, 'BAD_WORLD_COMMAND', '没有找到这个区域操作。', { requestId: data.requestId }); return; }
        if (isActionBusy(player.action, now / 1000)) { error(ws, 'ACTION_BUSY', '请先完成当前动作。', { requestId: data.requestId }); return; }
        const d = data.direction, length = d && Math.hypot(d.x, d.y, d.z), direction = Number.isFinite(length) && length > .01 && length < 1000 ? { x: d.x / length, y: d.y / length, z: d.z / length } : null;
        beginAction(room, player, ['shoot', 'pass'].includes(data.action) ? 'strike' : 'contact', { requestId: data.requestId, ...(direction && ['shoot', 'pass'].includes(data.action) ? { direction } : {}) }, { worldCommand: data }); broadcast(room, snapshot(room)); return;
      }
      if (data.type === 'action') {
        if (['contact', 'strike'].includes(data.kind)) {
          const reject = (code, message) => error(ws, code, message, { requestId: data.requestId });
          if (!Number.isSafeInteger(data.requestId) || data.requestId < 1 || data.requestId <= player.lastActionRequestId) { reject('BAD_ACTION_REQUEST', '互动请求已过期，请重试。'); return; }
          player.lastActionRequestId = data.requestId;
          const ground = groundAt(player);
          if (player.mode !== 'walk' || player.seated || player.fishing || instance || Math.abs(player.y - ground) > .18) { reject('CONTACT_GROUND', '请先回到地面，收起钓竿再互动。'); return; }
          let direction;
          if (data.direction && ['x', 'y', 'z'].every(axis => Number.isFinite(data.direction[axis]))) {
            const length = Math.hypot(data.direction.x, data.direction.z);
            if (length > .001 && length < 1000) direction = { x: data.direction.x / length, y: 0, z: data.direction.z / length };
          }
          beginAction(room, player, data.kind, { requestId: data.requestId, ...(direction ? { direction } : {}) }); broadcast(room, snapshot(room)); return;
        }
        const ground = instance ? RELIC.floor : groundAt(player);
        if (data.kind !== 'jump') { error(ws, 'BAD_ACTION', '没有找到这个动作。'); return; }
        if (player.fishing) { error(ws, 'FISHING_ACTIVE', '先收起钓竿，再跳跃。'); return; }
        if (player.mode !== 'walk' || player.seated || Math.abs(player.y - ground) > 0.08) { error(ws, 'JUMP_GROUND', '请先在地面站稳，再起跳。'); return; }
        beginAction(room, player, 'jump'); broadcast(room, snapshot(room)); return;
      }
      if (data.type === 'relic') {
        try {
          let party = relicParty(room, player);
          if (data.action === 'leave') leaveRelic(room, player);
          else if (data.action === 'interact') {
            if (!instance) throw Object.assign(new Error('请先开始遗迹探险。'), { code: 'RELIC_NOT_ACTIVE' });
            const target = typeof data.target === 'string' ? data.target : '__invalid__';
            beginAction(room, player, 'contact', { interactionTarget: target }, { relicTarget: target });
          } else {
            if (!near(player, RELIC.entrance, 6) || player.seated || player.mode !== 'walk') throw Object.assign(new Error('请先走到王城遗迹入口向导旁。'), { code: 'RELIC_ENTRANCE' });
            if (data.action === 'list') {
              send(ws, { type: 'relic-list', parties: [...room.relicParties.values()].map(entry => ({ id: entry.id, leaderName: entry.members.get(entry.leaderId)?.name ?? '探险小队', count: entry.members.size, status: entry.status, phase: entry.phase })) });
              return;
            }
            if (data.action === 'create') {
              if (party) throw Object.assign(new Error('请先离开当前小队，再创建新队。'), { code: 'RELIC_ALREADY_JOINED' });
              party = createRelicParty(randomUUID(), player, now / 1000); room.relicParties.set(party.id, party);
            } else if (data.action === 'join') {
              if (party && party.id !== data.partyId) throw Object.assign(new Error('请先离开当前小队。'), { code: 'RELIC_ALREADY_JOINED' });
              const target = room.relicParties.get(data.partyId);
              if (!target) throw Object.assign(new Error('小队已结束，请刷新列表。'), { code: 'RELIC_NOT_FOUND' });
              addRelicMember(target, player, now / 1000);
            } else if (data.action === 'start') {
              if (!party || party.leaderId !== player.id) throw Object.assign(new Error('请由队长开始探险。'), { code: 'RELIC_LEADER_ONLY' });
              for (const memberId of party.members.keys()) {
                const memberPlayer = room.players.get(memberId);
                if (memberPlayer) { cancelAction(room, memberPlayer, 'relic-enter'); leaveRide(room, memberPlayer); cancelFishing(memberPlayer, '遗迹探险开始，已收起钓竿。'); }
              }
              startRelicParty(party, room.players, now / 1000);
            } else throw Object.assign(new Error('没有找到这个组队操作。'), { code: 'BAD_RELIC' });
          }
          broadcast(room, snapshot(room));
        } catch (failure) { error(ws, failure.code ?? 'BAD_RELIC', failure.message); }
        return;
      }
      if (instance && ['ride', 'event', 'fishing', 'ability', 'mode'].includes(data.type)) { error(ws, 'RELIC_ACTIVE', '遗迹探险中请使用当前机关。需要离开时，从小队界面退出。'); return; }
      if (data.type === 'move' && instance) {
        const member = instance.members.get(player.id);
        if (data.relicId !== instance.id || data.relicWarp !== member.warp) return;
        const finite = ['x', 'y', 'z', 'yaw'].every(key => Number.isFinite(data[key]));
        const invalid = !finite || data.y < RELIC.water.bottom || data.y > RELIC.ceiling || Math.abs(data.yaw) > 1000 || (data.mode !== undefined && !['walk', 'dive'].includes(data.mode));
        const checked = invalid ? { blocked: true } : resolveRelicStep(player, data, instance.phase, player.mode);
        if (checked.blocked) {
          warpRelicMember(instance, player, position(player), now / 1000);
          error(ws, 'RELIC_MOVE', '前方是墙体或尚未打开的阶段门。'); broadcast(room, snapshot(room)); return;
        }
        const floorSnap = isInRelicWater(player) && checked.mode === 'walk';
        const dx = data.x - player.x, dy = floorSnap ? 0 : data.y - player.y, dz = data.z - player.z, distance = Math.hypot(dx, dy, dz);
        const limit = Math.max(0.25, Math.min((now - player.lastMove) / 1000, 0.5) * RELIC.speed);
        const ratio = distance > limit ? limit / distance : 1;
        const candidate = { x: player.x + dx * ratio, y: player.y + dy * ratio, z: player.z + dz * ratio };
        const resolved = resolveRelicStep(player, candidate, instance.phase, player.mode);
        if (resolved.blocked) {
          warpRelicMember(instance, player, position(player), now / 1000);
          error(ws, 'RELIC_MOVE', '已回到最近的可行位置。'); broadcast(room, snapshot(room)); return;
        }
        if (moveRelicMember(instance, player, resolved.position, resolved.mode, now / 1000)) {
          player.yaw = data.yaw; player.moving = !!data.moving; player.lastMove = now;
          if (player.mode === 'dive' && player.action?.kind === 'jump' && isActionBusy(player.action, now / 1000)) cancelAction(room, player, 'water-entry');
        }
        return;
      }
      if (data.type === 'move' && data.relicId) return;
      if (data.type === 'move') {
        const finite = ['x', 'y', 'z', 'yaw'].every(key => Number.isFinite(data[key]));
        if (!finite || data.x < PARK_BOUNDS.minX || data.x > PARK_BOUNDS.maxX || data.z < PARK_BOUNDS.minZ || data.z > PARK_BOUNDS.maxZ || data.y < OCEAN.bottom || data.y > 130 || Math.abs(data.yaw) > 1000) {
          error(ws, 'BAD_MOVE', '移动坐标无效。'); return;
        }
        const broomMotion = getBroomMotionPolicy(player.action, now / 1000);
        if (broomMotion?.locked) return;
        if (Number.isFinite(broomMotion?.scriptedY)) data = { ...data, y: player.y };
        const history = player.modeHistory;
        const transitionAge = now - history.changedAt;
        if (data.mode !== player.mode && ['fly', 'dive'].includes(data.mode) && data.mode === history.previous && transitionAge >= 0 && transitionAge <= 500) return;
        let oceanStep;
        if (!player.seated) {
          oceanStep = resolveOceanStep(player, data, player.mode, 1.8 * getGiantScale(player, now / 1000));
          if (oceanStep.blocked) { error(ws, 'OCEAN_GLASS', '请从西侧气闸进出空气穹顶。'); sendMode(player, 'ocean-blocked'); return; }
          const gateExit = player.mode === 'walk' && oceanStep.mode === 'dive' && data.mode === 'dive';
          if (data.mode !== undefined && (!['walk', 'swim', 'fly', 'dive'].includes(data.mode) || (['fly', 'dive'].includes(data.mode) && player.mode !== data.mode && !gateExit))) { error(ws, 'MODE_NOT_AUTHORIZED', '请先使用飞行或潜水入口，再进入这个状态。'); return; }
          const target = oceanStep.position, targetMode = player.mode === 'fly' ? 'fly' : oceanStep.mode;
          const bottom = isInOcean(target.x, target.z) ? getOceanFloor(target.x, target.z) : lakeFloor(target.x, target.z);
          let validHeight;
          if (targetMode === 'fly') { const range = getBroomFlightRange(data); validHeight = data.y >= range.floor && data.y <= range.max; }
          else if (targetMode === 'dive') validHeight = waterBody(target.x, target.z) && target.y >= bottom + 0.35 && target.y <= LAKE.surface - 0.5;
          else if (isInOceanCityAir(target)) validHeight = target.y >= OCEAN_CITY.floor && target.y <= OCEAN_CITY.floor + 2.5;
          else { const zoneFloor = getWorldZoneFloor(data); validHeight = zoneFloor !== null ? data.y >= zoneFloor && data.y <= zoneFloor + 2.5 : data.y >= (surfaceWater(data.x, data.z) || player.mode === 'swim' ? SWIM_Y : 0) && data.y <= 2.5; }
          if (!validHeight) { error(ws, 'BAD_MOVE', '当前位置超出了此行动方式的范围。'); return; }
          if (player.mode === 'fly' && player.flightType === 'broom' && resolveBroomStep(player, data).blocked) {
            error(ws, 'BROOM_INDOORS', '建筑内部禁止骑扫帚，请绕行或从屋顶上方飞过。');
            sendMode(player, 'broom-blocked'); return;
          }
        }
        // ponytail: server validates speed and seat ownership; detailed ride physics remain client-rendered in this classroom scene prototype.
        const dx = data.x - player.x, dy = data.y - player.y, dz = data.z - player.z;
        const distance = Math.hypot(dx, dy, dz);
        const broomFlying = player.mode === 'fly' && player.flightType === 'broom';
        const speed = 14 * (broomFlying ? broomMotion?.horizontalScale ?? 1 : 1);
        const maxDistance = Math.max(broomMotion ? .025 : .25, Math.min((now - player.lastMove) / 1000, 0.5) * speed);
        const ratio = !player.seated && distance > maxDistance ? maxDistance / distance : 1;
        const previousMode = player.mode;
        const candidate = { x: player.x + dx * ratio, y: player.y + dy * ratio, z: player.z + dz * ratio };
        if (player.action?.kind === 'broom-land' && !broomLanding(candidate)) { error(ws, 'BROOM_LANDING', '降落时请留在安全地面上方，避开水面和屋顶。'); sendMode(player, 'broom-blocked'); return; }
        if (!player.seated) {
          const zoned = resolveWorldZoneStep(player, candidate, player.mode);
          if (zoned.blocked || player.mode === 'walk' && !isInOceanCityAir(candidate) && candidate.y > groundAt(candidate) + 2.5) { error(ws, 'ZONE_WALL', '前方是楼体或区域边界，请沿门口与道路通行。'); sendMode(player, 'zone-blocked'); return; }
          if (resolveZoneEncounterStep(player, candidate, player.zoneProgress.mission).blocked) { error(ws, 'ZONE_ENEMY', '守卫身体挡住了前路，请绕到侧面瞄准弱点。'); sendMode(player, 'zone-blocked'); return; }
          if (resolveZonePolishStep(player,candidate,player.mode).blocked || resolveDiscoveryStep(player, candidate, player.mode).blocked) { error(ws, 'DISCOVERY_SOLID', '这里是见闻器械，请从正面的操作位置使用。'); sendMode(player, 'discovery-blocked'); return; }
          const slot = quidditchSlot(room.quidditch, player.id);
          if (room.quidditch?.status === 'running' && slot?.entered && !isInQuidditchField(candidate)) { error(ws, 'QUIDDITCH_BOUNDS', '比赛中请留在球场；可从比赛面板退出。'); sendMode(player, 'quidditch-blocked'); return; }
          oceanStep = resolveOceanStep(player, candidate, player.mode, 1.8 * getGiantScale(player, now / 1000));
          if (oceanStep.blocked) { error(ws, 'OCEAN_GLASS', '请从西侧气闸进出空气穹顶。'); sendMode(player, 'ocean-blocked'); return; }
          Object.assign(player, oceanStep.position); player.mode = oceanStep.mode;
          if (player.mode !== 'fly') player.flightType = null;
        } else Object.assign(player, candidate);
        player.yaw = data.yaw; player.moving = !player.seated && !!data.moving; player.lastMove = now;
        if (!player.seated && ['walk', 'swim'].includes(player.mode) && !isInOceanCityAir(player)) {
          player.mode = surfaceWater(player.x, player.z) ? 'swim' : 'walk';
          player.flightType = null;
          if (player.mode === 'swim') player.y = SWIM_Y;
          else player.y = Math.max(groundAt(player), player.y);
        }
        if (previousMode === 'walk' && ['swim', 'dive'].includes(player.mode) && player.action?.kind === 'jump' && isActionBusy(player.action, now / 1000)) cancelAction(room, player, 'water-entry');
        if (!player.seated && (player.mode !== previousMode || (data.mode !== undefined && data.mode !== player.mode))) sendMode(player);
        if (player.fishing && (player.mode !== 'walk' || !canFishHere(player))) cancelFishing(player, '离开了钓鱼码头，已收起钓竿。');
      } else if (data.type === 'mode') {
        const original = { ...position(player), mode: player.mode, flightType: player.flightType };
        if (!['fly', 'walk', 'dive', 'swim'].includes(data.mode)) { error(ws, 'BAD_MODE', '没有找到这个行动方式。'); return; }
        if (player.seated) { error(ws, 'SEATED', '请先结束乘坐。'); return; }
        if (data.mode === 'fly') {
          if (player.mode === 'fly' && player.flightType === 'broom' && data.flightType === 'broom') { error(ws, 'ALREADY_FLYING', '已经骑上扫帚了。'); return; }
          if (isInOceanCityAir(player)) { error(ws, 'OCEAN_INDOORS', '请从气闸出城并返回海面，再起飞。'); return; }
          const flightType = data.flightType === undefined ? 'ghost' : data.flightType;
          if (!['broom', 'ghost'].includes(flightType)) { error(ws, 'BAD_FLIGHT_TYPE', '请选择扫帚或幽灵飞行。'); return; }
          if (flightType === 'broom') {
            if (['swim', 'dive'].includes(player.mode) || (player.mode !== 'fly' && surfaceWater(player.x, player.z))) { error(ws, 'BROOM_WATER', '请先上岸，再骑扫帚。'); return; }
            const takeoff = { ...position(player), y: Math.max(getBroomFlightRange(player).floor + BROOM.takeoffHeight, player.y) };
            if (broomStepBlocked(player, takeoff)) { error(ws, 'BROOM_INDOORS', '请走出建筑，再骑扫帚。'); return; }
            player.giantUntil = 0;
          } else if (room.dayMode !== 'night') { error(ws, 'NIGHT_ONLY', '夜晚才能使用幽灵飞行。'); return; }
          player.mode = 'fly'; player.flightType = flightType; player.y = Math.max(getBroomFlightRange(player).floor + BROOM.takeoffHeight, player.y);
        } else if (data.mode === 'dive') {
          if (isInOceanCityAir(player)) {
            if (!near(player, OCEAN_SITES.gateDry, 8)) { error(ws, 'DIVE_TOO_FAR', '请先走到西侧气闸，再出城潜水。'); return; }
            Object.assign(player, OCEAN_SITES.gateWet);
          } else if (near(player, OCEAN_SITES.harbor, 6) || near(player, OCEAN_SITES.diving, 6) || (isOnOceanDock(player.x, player.z) && player.y >= -2 && player.y <= 2.5)) Object.assign(player, OCEAN_SITES.diveSpawn);
          else if (isInOcean(player.x, player.z)) player.y = Math.max(OCEAN.bottom + 0.35, Math.min(player.y, OCEAN_SITES.diveSpawn.y));
          else {
            if (!near(player, SITES.diving, 4) && !isInLake(player.x, player.z)) { error(ws, 'DIVE_TOO_FAR', '请走到潜水入口，或先进入水中。'); return; }
            if (!isInLake(player.x, player.z)) Object.assign(player, DIVE_SPAWN);
            else player.y = Math.min(player.y, DIVE_SPAWN.y);
          }
          player.mode = 'dive';
        } else if (data.mode === 'swim') {
          if (isInOceanCityAir(player)) { error(ws, 'NEED_GATE', '请先从西侧气闸出城，再上浮。'); return; }
          if (!waterBody(player.x, player.z)) { error(ws, 'NEED_WATER', '请先进入水中。'); return; }
          if (isInOcean(player.x, player.z) && resolveOceanStep(player, { ...position(player), y: SWIM_Y }, player.mode, 1.8 * getGiantScale(player, now / 1000)).blocked) { error(ws, 'OCEAN_GLASS', '上方是王国地板或穹顶，请先游到穹顶外侧。'); sendMode(player, 'ocean-blocked'); return; }
          player.mode = surfaceWater(player.x, player.z) ? 'swim' : 'walk'; player.y = player.mode === 'swim' ? SWIM_Y : isOnDock(player.x,player.z)?LAKE_DOCK_HEIGHT:isOnOceanDock(player.x, player.z) ? 0.29 : 0;
        } else {
          if (room.quidditch?.status === 'running' && quidditchSlot(room.quidditch, player.id)?.entered) { error(ws, 'QUIDDITCH_FLYING', '请先退出比赛，再降落。'); return; }
          if (player.mode === 'fly' && player.flightType === 'broom' && !canUseBroomAt({ ...position(player), y: groundAt(player) })) { error(ws, 'BROOM_INDOORS', '请先飞到室外空地，再收起扫帚。'); return; }
          if (player.mode === 'fly' && player.flightType === 'broom' && surfaceWater(player.x, player.z)) { error(ws, 'BROOM_LANDING', '下方是水面，请先飞到岸上空地再降落。'); return; }
          if (player.mode === 'fly' && player.flightType === 'broom' && !broomLanding(player)) { error(ws, 'BROOM_INDOORS', '降落通路被实体挡住，请先飞到室外空地。'); return; }
          if (isInOceanCityAir(player)) player.mode = 'walk';
          else if (player.mode === 'dive' && isInOcean(player.x, player.z)) {
            if (Math.hypot(player.x - OCEAN_SITES.diving.x, player.z - OCEAN_SITES.diving.z) > 22 || player.y < -6) { error(ws, 'NEED_SURFACE', '请先上浮并游到海港入口，再上岸。'); return; }
            Object.assign(player, OCEAN_SITES.diveExit); player.mode = 'walk';
          } else {
            if (player.mode === 'dive') Object.assign(player, DIVE_EXIT);
            player.mode = surfaceWater(player.x, player.z) ? 'swim' : 'walk';
          }
          player.y = player.mode === 'swim' ? SWIM_Y : groundAt(player);
        }
        if (player.mode !== 'fly') player.flightType = null;
        player.lastMove = now; player.moving = false;
        cancelFishing(player, '切换了行动方式，已收起钓竿。');
        const target = position(player), targetMode = player.mode;
        const actionKind = targetMode === 'fly' && player.flightType === 'broom' ? 'broom-takeoff'
          : original.mode === 'fly' && original.flightType === 'broom' && targetMode === 'walk' ? 'broom-land'
          : data.mode === 'dive' ? 'dive-enter' : ['dive', 'swim'].includes(original.mode) && ['walk', 'swim'].includes(targetMode) ? 'dive-exit' : null;
        if (actionKind) {
          if (actionKind === 'broom-land') target.y = groundAt(target);
          Object.assign(player, original);
          const details = { target, targetMode };
          if (actionKind === 'broom-land') {
            const descent = Math.max(0.9, Math.abs(original.y - target.y) / 4);
            details.effectAt = now / 1000 + descent; details.recoverAt = details.effectAt; details.endAt = details.effectAt + 0.75;
          } else if (actionKind.startsWith('dive-')) {
            const travel = Math.max(0.5, Math.hypot(target.x - original.x, target.y - original.y, target.z - original.z) / 6);
            details.effectAt = now / 1000 + 0.6; details.recoverAt = details.effectAt + travel; details.endAt = details.recoverAt + 0.15; details.movementStartAt = now / 1000 + 0.2;
          }
          beginAction(room, player, actionKind, details); broadcast(room, snapshot(room)); return;
        }
        sendMode(player); broadcast(room, snapshot(room));
      } else if (data.type === 'fishing') {
        if (data.action === 'cancel') {
          const hadRod = !!player.fishing || player.action?.kind.startsWith('fishing-');
          if (player.action?.kind.startsWith('fishing-')) cancelAction(room, player, 'fishing-cancel');
          cancelFishing(player, '正在收线、收起钓竿。');
          if (hadRod) beginAction(room, player, 'fishing-stow');
          send(ws, { type: 'fishing', fishing: null }); broadcast(room, snapshot(room)); return;
        }
        if (!['cast', 'reel'].includes(data.action)) { error(ws, 'BAD_FISHING', '没有找到这个钓鱼操作。'); return; }
        if (player.seated || player.mode !== 'walk') { cancelFishing(player, '请在岸边站稳再钓鱼。'); error(ws, 'WALK_ONLY', '请在岸边站稳再钓鱼。'); return; }
        if (!canFishHere(player)) { cancelFishing(player, '离开了钓鱼码头。'); error(ws, 'FISHING_TOO_FAR', '请走到钓鱼码头再抛竿。'); return; }
        if (data.action === 'cast') {
          if (player.fishing) { error(ws, 'ALREADY_FISHING', '已经抛竿了，等鱼咬钩再收竿。'); return; }
          const total = Object.values(player.fishBag).reduce((sum, count) => sum + count, 0);
          const action = beginAction(room, player, 'fishing-cast');
          const biteAt = action.effectAt + 0.55 + 3 + total % 3;
          player.fishing = { origin: position(player), castAt: action.startAt, releaseAt: action.effectAt, biteAt, escapeAt: biteAt + 3 };
          send(ws, { type: 'fishing', fishing: player.fishing, actionId: action.id, message: '挥竿中，鱼钩即将落水。' });
        } else {
          if (!player.fishing) { error(ws, 'NOT_FISHING', '当前没有鱼钩在水里，请先抛竿。'); return; }
          const session = player.fishing; player.fishing = null;
          const total = Object.values(player.fishBag).reduce((sum, count) => sum + count, 0);
          const fish = room.dayMode === 'night' && (total + 1) % 4 === 0 ? GHOST_FISH : FISH[total % FISH.length];
          const success = now / 1000 >= session.biteAt && now / 1000 < session.escapeAt;
          beginAction(room, player, 'fishing-reel', {}, { success, total, fish, origin: { x: -5.8, y: LAKE.surface + .07, z: 18.5 }, errorCode: now / 1000 < session.biteAt ? 'TOO_EARLY' : 'FISH_ESCAPED', message: now / 1000 < session.biteAt ? '还没咬钩，收竿太早了，再试一次吧。' : '鱼已经游走了，再抛一次竿吧。' });
          send(ws, { type: 'fishing', fishing: null });
        }
        broadcast(room, snapshot(room));
      } else if (data.type === 'element') {
        if (!Object.hasOwn(ELEMENTS, data.element)) { error(ws, 'BAD_ELEMENT', '没有找到这个元素技能。'); return; }
        if (player.fishing) { error(ws, 'FISHING_ACTIVE', '请先收起钓竿，再施放元素技能。'); return; }
        if (room.dayMode !== 'night' && !(instance && isInRelic(player)) && !canUseZoneMagic(player, player.zoneProgress?.mission)) { error(ws, 'NIGHT_ONLY', '元素技能在夜晚、学院或当前元素试炼内开放。'); return; }
        if (player.seated) { error(ws, 'SEATED', '请先下车，再使用元素技能。'); return; }
        const direction = elementDirection(data.direction);
        if (!direction) { error(ws, 'BAD_DIRECTION', '施法方向无效。'); return; }
        if (player.elementReadyAt[data.element] > now / 1000) { error(ws, 'ELEMENT_COOLDOWN', '这个元素正在恢复，请稍后再用。'); return; }
        const action = beginAction(room, player, `element-${data.element}`, { element: data.element, direction, aimSeq: 0, aimAt: now / 1000 });
        player.elementReadyAt[data.element] = action.effectAt + ELEMENTS[data.element].cooldown;
        broadcast(room, snapshot(room));
      } else if (data.type === 'event') {
        if (data.event === 'fireworks') {
          if (id !== room.hostId) { error(ws, 'HOST_ONLY', '只有房主可以发起烟花表演。'); return; }
          if (room.dayMode !== 'night') { error(ws, 'NIGHT_ONLY', '烟花表演在夜晚开放。'); return; }
          if (room.events.fireworks && now / 1000 < room.events.fireworks.startAt + room.events.fireworks.duration) { error(ws, 'EVENT_ACTIVE', '烟花正在绽放。'); return; }
          room.events.fireworks = { id: randomUUID(), startAt: now / 1000, duration: 18 };
        } else if (data.event === 'photo') {
          if (!near(player, SITES.photo, 4)) { error(ws, 'PHOTO_TOO_FAR', '请走到湖畔合照点，再发起合照。'); return; }
          if (room.events.photo && now / 1000 < room.events.photo.captureAt + 4) { error(ws, 'EVENT_ACTIVE', '合照正在进行，按合照键加入吧。'); return; }
          room.events.photo = { id: randomUUID(), startAt: now / 1000, captureAt: now / 1000 + 6, participants: [] };
          joinPhoto(room, player);
        } else if (data.event === 'joinPhoto') {
          if (!room.events.photo || now / 1000 >= room.events.photo.captureAt) { error(ws, 'NO_PHOTO', '当前没有可以加入的合照倒计时。'); return; }
          joinPhoto(room, player);
        } else { error(ws, 'BAD_EVENT', '没有找到这个活动。'); return; }
        broadcast(room, snapshot(room));
      } else if (data.type === 'setTime') {
        if (id !== room.hostId) { error(ws, 'HOST_ONLY', '只有房主可以切换昼夜。'); return; }
        if (!['day', 'night', 'auto'].includes(data.mode)) { error(ws, 'BAD_MODE', '请选择白天、夜晚或北京时间自动切换。'); return; }
        room.timeMode = data.mode === 'auto' ? 'auto' : 'manual';
        if (room.timeMode === 'manual') room.dayMode = data.mode;
        broadcast(room, snapshot(room));
      } else if (data.type === 'ability') {
        if (data.ability !== 'giant') { error(ws, 'BAD_ABILITY', '没有找到这个技能。'); return; }
        if (player.mode === 'fly') { error(ws, 'FLYING', '请先降落，再使用巨化。'); return; }
        if (room.dayMode !== 'night') { error(ws, 'NIGHT_ONLY', '巨化只能在夜晚使用。'); return; }
        if (player.seated) { error(ws, 'SEATED', '请先下车，再使用巨化。'); return; }
        if (player.giantUntil > now / 1000 || player.giantReadyAt > now / 1000) { error(ws, 'ABILITY_COOLDOWN', player.giantUntil > now / 1000 ? '你已经巨化了。' : '巨化正在恢复，请稍后再用。'); return; }
        if (isInOceanCityAir(player) && !isInOceanCityAir({ ...position(player), y: player.y + 1.8 * GIANT_SKILL.scale })) { error(ws, 'GIANT_SPACE', '这里太靠近穹顶，请走到更开阔的地方再巨化。'); return; }
        const action = beginAction(room, player, 'giant');
        player.giantReadyAt = action.effectAt + GIANT_SKILL.cooldown;
        broadcast(room, snapshot(room));
      } else if (data.type === 'ride') {
        finishRides(room, now / 1000);
        if (data.action === 'leave') { beginRideExit(room, player); broadcast(room, snapshot(room)); return; }
        if (data.action !== 'board' || !Object.hasOwn(RIDES, data.rideId)) { error(ws, 'BAD_RIDE', '没有找到这个游乐设施。'); return; }
        if (player.rideId === data.rideId) { sendRideStatus(room, player); return; }
        if (player.rideId) { error(ws, 'RIDE_ALREADY_RESERVED', '请先结束当前登乘或乘坐，再选择另一座设施。'); return; }
        if (player.mode !== 'walk') { error(ws, 'WALK_ONLY', '请先回到地面，再找售票员入场。'); return; }
        if (player.fishing) { error(ws, 'FISHING_ACTIVE', '先完成收竿，再找售票员入场。'); return; }
        const ticketPosition = ALL_TICKET_NPCS[data.rideId].position;
        if (Math.hypot(player.x - ticketPosition.x, player.y - ticketPosition.y, player.z - ticketPosition.z) > 3.5) { error(ws, 'NPC_TOO_FAR', '请走到售票员面前，再对话入场。'); return; }
        const session = room.rideSessions[data.rideId], phase = getRidePhase(session, now / 1000);
        if (phase === 'running') { error(ws, 'RIDE_RUNNING', '这轮已经出发，请等这一轮结束后再上车。'); return; }
        if (phase === 'finished') { error(ws, 'RIDE_EXITING', '乘客正在离座，请等安全转送完成后再上车。'); return; }
        if (!canBoardRide(session, now / 1000)) { error(ws, 'RIDE_BOARDING_CLOSED', '车门已关闭，登乘准备来不及完成，请等下一轮。'); return; }
        const seatIndex = room.seats[data.rideId].indexOf(null);
        if (seatIndex === -1) { error(ws, 'RIDE_FULL', '座位已满，请稍等下一轮。'); return; }
        leaveRide(room, player);
        room.seats[data.rideId][seatIndex] = id;
        player.seated = false; player.rideState = 'boarding'; player.rideId = data.rideId; player.seatIndex = seatIndex; player.giantUntil = 0; player.flightType = null;
        room.rideSessions[data.rideId] ??= { startAt: now / 1000 + RIDE_BOARDING_SECONDS, duration: RIDE_DEFS[data.rideId].duration, runId: randomUUID() };
        beginAction(room, player, 'ride-board', { rideId: player.rideId, seatIndex, target: BOARDING[player.rideId], transferStyle: 'fade' });
        sendRideStatus(room, player); broadcast(room, snapshot(room));
      } else if (data.type === 'emote' && data.emote === 'wave') {
        scopedBroadcast(room, player, { type: 'emote', id, emote: 'wave' });
      } else if (data.type === 'ping') send(ws, { type: 'pong', time: now / 1000 });
      else error(ws, 'BAD_MESSAGE', '暂不支持这个操作。');
    });
    ws.on('close', () => {
      leaveQuidditch(room.quidditch, player.id, clock() / 1000);
      cancelAction(room, player, 'disconnect');
      leaveRelic(room, player, false);
      leaveRide(room, player); room.players.delete(id);
      if (room.events.photo) room.events.photo.participants = room.events.photo.participants.filter(participant => participant !== id);
      if (!room.players.size) rooms.delete(roomId);
      else { if (room.hostId === id) room.hostId = room.players.keys().next().value; broadcast(room, snapshot(room)); }
    });
  });

  const ticker = setInterval(() => { for (const room of rooms.values()) {
    refreshRoomTime(room);
    for (const player of room.players.values()) applyZoneWarp(room, player, tickZoneProgress(player, clock() / 1000));
    tickQuidditch(room.quidditch, room.players, clock() / 1000);
    if (room.zoneTrain && clock() / 1000 >= room.zoneTrain.endAt + 1) room.zoneTrain = null;
    for (const party of room.relicParties.values()) tickRelicParty(party, room.players, clock() / 1000);
    finishActions(room, clock() / 1000);
    for (const player of room.players.values()) for (const event of drainZoneEvents(player)) scopedBroadcast(room, player, event);
    finishRides(room, clock() / 1000); broadcast(room, snapshot(room));
  } }, 50);
  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) for (const player of room.players.values()) {
      if (!player.alive) { player.ws.terminate(); continue; }
      player.alive = false; player.ws.ping();
    }
  }, 15000);
  ticker.unref(); heartbeat.unref();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve); });
  actualPort = server.address().port;
  return { server, wss, rooms, port: actualPort, url: `http://127.0.0.1:${actualPort}`, close: async () => {
    clearInterval(ticker); clearInterval(heartbeat);
    for (const ws of wss.clients) ws.terminate();
    await new Promise(resolve => wss.close(resolve));
    await new Promise(resolve => server.close(resolve));
  } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) { console.error('PORT must be an integer between 1 and 65535.'); process.exitCode = 1; }
  else {
    try {
      const app = await createParkServer({ port, host: '0.0.0.0' });
      console.log(`万圣节游乐园课堂试玩已启动\n本机: http://localhost:${app.port}\n${localAddresses(app.port).map(url => `局域网: ${url}`).join('\n')}\n保持这个窗口运行。按 Ctrl+C 停止。`);
      let stopping = false;
      for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => { if (stopping) return; stopping = true; await app.close(); process.exit(0); });
    } catch (err) { console.error(err.code === 'EADDRINUSE' ? `端口 ${port} 已被占用，请关闭旧试玩窗口，或设置其他 PORT。` : err.message); process.exitCode = 1; }
  }
}
