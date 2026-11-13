import { ARCADE_STALLS } from './expansion-rules.js';

const W = 720, H = 400;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const gameKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyF']);
const factories = Object.create(null);
const bestKey = id => `halloween-arcade-best:${id}`;

function getBest(id) {
  try { return Math.max(0, Number(localStorage.getItem(bestKey(id))) || 0); }
  catch { return 0; }
}

function drawText(ctx, text, x, y, { color = '#f9e9c7', size = 18, align = 'left', bold = false } = {}) {
  ctx.fillStyle = color;
  ctx.font = `${bold ? '600' : '400'} ${size}px Microsoft YaHei, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

function rect(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function circle(ctx, x, y, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
}

function line(ctx, x, y, endX, endY, color, width = 1) {
  ctx.strokeStyle = color; ctx.lineWidth = width;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(endX, endY); ctx.stroke();
}

function pumpkin(ctx, x, y, radius, angle = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
  circle(ctx, -radius * 0.38, 0, radius * 0.69, '#cb682f');
  circle(ctx, radius * 0.38, 0, radius * 0.69, '#df7838');
  circle(ctx, 0, 0, radius * 0.81, '#f19445');
  rect(ctx, -radius * 0.13, -radius * 1.05, radius * 0.26, radius * 0.34, '#83a863');
  ctx.restore();
}

function keyAxis(keys, a, b, altA, altB) {
  return Number(keys.has(a) || keys.has(altA)) - Number(keys.has(b) || keys.has(altB));
}

export function createArcade({ onResult } = {}) {
  if (!document.getElementById('arcade-styles')) {
    const style = document.createElement('link');
    style.id = 'arcade-styles'; style.rel = 'stylesheet'; style.href = new URL('./arcade.css', import.meta.url).href;
    document.head.append(style);
  }
  const dialog = document.createElement('dialog');
  dialog.id = 'arcade-dialog';
  dialog.setAttribute('aria-labelledby', 'arcade-title');
  dialog.innerHTML = `
    <div class="arcade-heading">
      <div><h2 id="arcade-title"></h2><p class="arcade-description"></p></div>
      <button type="button" class="arcade-close" aria-label="关闭摊位游戏">关闭 <kbd>Esc</kbd></button>
    </div>
    <div class="arcade-scoreline"><span class="arcade-stats"></span><span class="arcade-time"></span></div>
    <canvas width="720" height="400" tabindex="0" aria-label="摊位游戏画面" aria-describedby="arcade-controls"></canvas>
    <div class="arcade-footer">
      <div><p id="arcade-controls"></p><p class="arcade-result" role="status"></p><p class="arcade-best"></p></div>
      <button type="button" class="arcade-start">开始游戏</button>
    </div>`;
  document.body.append(dialog);
  const select = selector => dialog.querySelector(selector);
  const canvas = select('canvas'), ctx = canvas.getContext('2d');
  const title = select('h2'), description = select('.arcade-description');
  const stats = select('.arcade-stats'), timer = select('.arcade-time'), controls = select('#arcade-controls');
  const result = select('.arcade-result'), best = select('.arcade-best'), start = select('.arcade-start');
  const keys = new Set();
  let id = '', game, playing = false, startedAt = 0, lastFrame = 0, frameId = 0;

  function stop() {
    playing = false;
    keys.clear();
    if (frameId) cancelAnimationFrame(frameId);
    frameId = 0;
  }

  function elapsed() { return (performance.now() - startedAt) / 1000; }

  function render(time) {
    ctx.save();
    game.draw(ctx, time);
    ctx.restore();
    const status = game.stats(time);
    const remaining = `${Math.max(0, Math.ceil(game.duration - time))} 秒`;
    if (stats.textContent !== status) stats.textContent = status;
    if (timer.textContent !== remaining) timer.textContent = remaining;
  }

  function showBest() { best.textContent = `本机最佳 ${getBest(id)} 分 · 成绩仅存此浏览器`; }

  function finish(time) {
    const { score, summary } = game.result(time);
    stop();
    if (score > getBest(id)) try { localStorage.setItem(bestKey(id), String(score)); } catch {}
    result.textContent = `${summary} · ${score} 分`;
    showBest();
    start.textContent = '再玩一次';
    start.hidden = false;
    start.focus({ preventScroll: true });
    onResult?.({ id, score, summary });
  }

  function tick(now) {
    frameId = 0;
    if (!playing || !dialog.open) return;
    const time = Math.min(game.duration, Math.max(0, (now - startedAt) / 1000));
    game.step?.(Math.min(0.05, Math.max(0, (now - lastFrame) / 1000)), time, keys);
    lastFrame = now;
    render(time);
    if (time >= game.duration || game.done) finish(time);
    else frameId = requestAnimationFrame(tick);
  }

  function begin() {
    stop();
    game = factories[id]();
    playing = true;
    startedAt = lastFrame = performance.now();
    result.textContent = '';
    start.hidden = true;
    canvas.focus({ preventScroll: true });
    frameId = requestAnimationFrame(tick);
  }

  function close() {
    stop();
    if (dialog.open) dialog.close();
  }

  function open(stallId) {
    const stall = ARCADE_STALLS.find(entry => entry.id === stallId);
    if (!stall || !factories[stallId] || !ctx) return false;
    stop();
    id = stallId;
    game = factories[id]();
    dialog.dataset.game = id;
    title.textContent = stall.name;
    description.textContent = stall.description;
    controls.textContent = game.controls;
    result.textContent = '';
    showBest();
    start.hidden = false;
    start.textContent = '开始游戏';
    render(0);
    if (!dialog.open) dialog.showModal();
    start.focus({ preventScroll: true });
    return true;
  }

  start.onclick = begin;
  select('.arcade-close').onclick = close;
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.addEventListener('close', () => { if (!dialog.open) stop(); });
  dialog.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.code === 'Escape') { event.preventDefault(); close(); return; }
    if (!gameKeys.has(event.code)) return;
    if ((event.code === 'Space' || event.code === 'Enter') && event.target.tagName === 'BUTTON') return;
    event.preventDefault();
    if (!playing) return;
    keys.add(event.code);
    game.key?.(event.code, elapsed(), event.repeat);
  });
  dialog.addEventListener('keyup', event => keys.delete(event.code));
  dialog.addEventListener('focusout', event => { if (!dialog.contains(event.relatedTarget)) keys.clear(); });
  window.addEventListener('blur', () => keys.clear());

  function point(event, method) {
    if (!playing) return;
    const bounds = canvas.getBoundingClientRect();
    game[method]?.((event.clientX - bounds.left) * W / bounds.width, (event.clientY - bounds.top) * H / bounds.height, elapsed());
  }
  canvas.addEventListener('pointermove', event => point(event, 'pointer'));
  canvas.addEventListener('pointerdown', event => { if (event.button === 0) point(event, 'click'); });
  return { open, close, get active() { return dialog.open; } };
}

export function projectilePoint(origin, speed, angle, time, gravity = 480) {
  const radians = angle * Math.PI / 180;
  return {
    x: origin.x + Math.cos(radians) * speed * time,
    y: origin.y - Math.sin(radians) * speed * time + 0.5 * gravity * time * time,
  };
}

export function crossedRim(previous, next, rim, clearance) {
  if (previous.y > rim.y || next.y < rim.y || next.y <= previous.y) return false;
  const fraction = (rim.y - previous.y) / (next.y - previous.y);
  return Math.abs(previous.x + (next.x - previous.x) * fraction - rim.x) <= clearance;
}

factories.hoops = function hoops() {
  const origin = { x: 91, y: 326 }, rim = { x: 594, y: 172 };
  let angle = 48, power = 580, shots = 0, baskets = 0, flight = null, note = '把弹道引向篮筐';
  function shoot(time) {
    if (flight || shots >= 8) return;
    shots++;
    flight = { start: time, angle, power, point: origin, scored: false };
    note = '南瓜飞行中';
  }
  return {
    duration: 45,
    controls: '↑ ↓ 调角度，← → 调力量，空格或点击投篮。每局 8 球。',
    get done() { return shots === 8 && !flight; },
    stats: () => `角度 ${Math.round(angle)}°　力量 ${Math.round((power - 320) / 4.1)}%　进筐 ${baskets}/${shots}`,
    result: () => ({ score: baskets * 100, summary: `投出 ${shots} 球，命中 ${baskets} 球` }),
    key(code, time, repeat) { if (code === 'Space' && !repeat) shoot(time); },
    click(x, y, time) { shoot(time); },
    step(dt, time, keys) {
      if (!flight) {
        angle = clamp(angle + keyAxis(keys, 'ArrowUp', 'ArrowDown') * dt * 38, 20, 76);
        power = clamp(power + keyAxis(keys, 'ArrowRight', 'ArrowLeft') * dt * 210, 320, 730);
        return;
      }
      const age = time - flight.start;
      const point = projectilePoint(origin, flight.power, flight.angle, age);
      if (!flight.scored && crossedRim(flight.point, point, rim, 18)) {
        baskets++; flight.scored = true; note = '进筐了！';
      }
      flight.point = point;
      if (point.y > H + 20 || point.x > W + 40 || age > 3.4) {
        if (!flight.scored) note = '没进筐，调一调角度或力量';
        flight = null;
      }
    },
    draw(ctx, time) {
      rect(ctx, 0, 0, W, H, '#342821');
      for (let x = 0; x < W; x += 48) rect(ctx, x, 0, 45, H, x % 96 ? '#473329' : '#4d392c');
      rect(ctx, 0, 349, W, 51, '#76523c');
      for (let x = 0; x < W; x += 78) line(ctx, x, 349, x + 19, 400, '#503b30');
      rect(ctx, 647, 92, 9, 259, '#9a7b56');
      rect(ctx, 559, 101, 100, 64, '#c8b18b');
      rect(ctx, 565, 107, 88, 52, '#634838');
      ctx.strokeStyle = '#e6c995'; ctx.lineWidth = 2; ctx.strokeRect(582, 121, 43, 33);
      for (let x = -29; x <= 29; x += 10) {
        line(ctx, rim.x + x, rim.y + 4, rim.x + x * 0.48, rim.y + 49, '#dcbe8d');
        line(ctx, rim.x + x, rim.y + 4, rim.x - x * 0.48, rim.y + 49, '#b18e67');
      }
      line(ctx, rim.x - 33, rim.y, rim.x + 33, rim.y, '#f4a350', 5);
      if (!flight && shots < 8) for (let i = 1; i <= 16; i++) {
        const point = projectilePoint(origin, power, angle, i * 0.082);
        circle(ctx, point.x, point.y, 2.4, '#e6bc8099');
      }
      const point = flight?.point ?? origin;
      pumpkin(ctx, point.x, point.y, 14, flight ? (time - flight.start) * 6 : 0);
      drawText(ctx, note, 26, 35, { color: '#f6dbb2', size: 19 });
      for (let i = 0; i < 8; i++) circle(ctx, 35 + i * 18, 62, 4, i < shots ? '#8a6c59' : '#f5a75a');
    },
  };
};

export function memoryDeck(random = Math.random) {
  const cards = Array.from({ length: 12 }, (_, index) => index % 6);
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

export function isMemoryPair(cards, first, second) {
  return Number.isInteger(first) && Number.isInteger(second) && first >= 0 && second >= 0
    && first < cards.length && second < cards.length && first !== second && cards[first] === cards[second];
}

function skull(ctx, x, y, scale = 1) {
  circle(ctx, x, y - 5 * scale, 18 * scale, '#dfd4b0');
  rect(ctx, x - 12 * scale, y + 1 * scale, 24 * scale, 17 * scale, '#dfd4b0');
  for (const side of [-1, 1]) circle(ctx, x + side * 7 * scale, y - 4 * scale, 4.5 * scale, '#314846');
  for (let i = -1; i <= 1; i++) line(ctx, x + i * 6 * scale, y + 12 * scale, x + i * 6 * scale, y + 17 * scale, '#8c8871', scale);
}

export function createMemoryGame({ random = Math.random } = {}) {
  const cards = memoryDeck(random), matched = new Set();
  const glyphs = ['骨', '月', '叶', '灯', '糖', '星'];
  const colors = ['#e4cca6', '#a8c4dd', '#9ec88f', '#f1ab67', '#e9a2a7', '#f3d486'];
  const turns = cards.map(() => ({ from: 0, to: 0, at: -Infinity }));
  let cursor = 0, first = -1, second = -1, moves = 0, clearAt = 0, resolveAt = 0, busyUntil = 0, matching = false;
  const face = (index, time) => { const turn = turns[index]; return turn.from + (turn.to - turn.from) * clamp((time - turn.at) / .15, 0, 1); };
  const turn = (index, to, time) => { const entry = turns[index]; entry.from = face(index, time); entry.to = to; entry.at = time; };
  const box = index => ({ x: 46 + index % 6 * 107, y: 51 + Math.floor(index / 6) * 149, w: 94, h: 132 });
  function flip(index, time) {
    if (time < busyUntil || matched.has(index) || index === first || second >= 0) return;
    turn(index, 1, time); busyUntil = time + .15;
    if (first < 0) { first = index; return; }
    moves++;
    second = index; matching = isMemoryPair(cards, first, second);
    resolveAt = time + .15;
    clearAt = resolveAt + (matching ? .24 : .72);
  }
  return {
    duration: 65,
    controls: '方向键选牌，空格或回车翻牌，也可点击卡片。找齐六对。',
    get done() { return matched.size === 12 && second < 0; },
    stats: () => `已配对 ${matched.size / 2}/6　尝试 ${moves} 次`,
    result: () => ({ score: matched.size * 50 + (matched.size === 12 ? Math.max(0, 30 - moves) : 0), summary: `配对 ${matched.size / 2} 组，尝试 ${moves} 次` }),
    key(code, time, repeat) {
      if (code === 'ArrowLeft') cursor = Math.floor(cursor / 6) * 6 + (cursor % 6 + 5) % 6;
      if (code === 'ArrowRight') cursor = Math.floor(cursor / 6) * 6 + (cursor % 6 + 1) % 6;
      if (code === 'ArrowUp' || code === 'ArrowDown') cursor = (cursor + 6) % 12;
      if (!repeat && (code === 'Space' || code === 'Enter')) flip(cursor, time);
    },
    click(x, y, time) {
      for (let i = 0; i < cards.length; i++) {
        const card = box(i);
        if (x >= card.x && x <= card.x + card.w && y >= card.y && y <= card.y + card.h) { cursor = i; flip(i, time); return; }
      }
    },
    step(dt, time) {
      if (second < 0) return;
      if (matching && time >= resolveAt) { matched.add(first); matched.add(second); }
      if (time < clearAt) return;
      if (!matching) { turn(first, 0, time); turn(second, 0, time); busyUntil = time + .15; }
      first = second = -1;
    },
    draw(ctx, time = 0) {
      rect(ctx, 0, 0, W, H, '#172f29');
      rect(ctx, 16, 16, W - 32, H - 32, '#25453b');
      ctx.strokeStyle = '#69816c'; ctx.lineWidth = 1; ctx.strokeRect(22, 22, W - 44, H - 44);
      for (let i = 0; i < cards.length; i++) {
        const card = box(i), w = card.w, h = card.h, x = -w / 2, y = -h / 2;
        const turnAmount = face(i, time), revealed = turnAmount >= .5;
        ctx.save(); ctx.translate(card.x + w / 2, card.y + h / 2);
        ctx.scale(Math.max(.025, Math.abs(Math.cos(turnAmount * Math.PI))), 1);
        rect(ctx, x + 2, y + 5, w, h, '#152a24');
        rect(ctx, x, y, w, h, revealed ? colors[cards[i]] : '#355951');
        ctx.strokeStyle = i === cursor ? '#ffe0a1' : revealed ? '#8e876c' : '#8aa88b';
        ctx.lineWidth = i === cursor ? 3 : 1;
        ctx.strokeRect(x + 5, y + 5, w - 10, h - 10);
        if (revealed) {
          drawText(ctx, glyphs[cards[i]], x + w / 2, y + 62, { align: 'center', color: '#203832', size: 40, bold: true });
          if (matched.has(i)) drawText(ctx, '已配对', x + w / 2, y + 104, { align: 'center', color: '#203832', size: 12 });
        } else skull(ctx, x + w / 2, y + 65, 0.92);
        ctx.restore();
      }
    },
  };
}
factories.memory = () => createMemoryGame();

export function circleHit(point, circle, extraRadius = 0) {
  return (point.x - circle.x) ** 2 + (point.y - circle.y) ** 2 <= (circle.radius + extraRadius) ** 2;
}

factories.targets = function targets() {
  const aim = { x: W / 2, y: H / 2 };
  let shots = 0, hits = 0, score = 0, nextShot = 0, appearAt = 0, flashUntil = 0, hitFlash = false;
  function target(time) {
    const offset = hits * 2.31;
    return { x: 360 + Math.sin(time * 1.28 + offset) * 268, y: 206 + Math.sin(time * 2.05 + offset * 0.7) * 113, radius: Math.max(16, 26 - hits * 0.52) };
  }
  function fire(time) {
    if (time < nextShot || time < appearAt || shots >= 20) return;
    shots++; nextShot = time + 0.18; flashUntil = time + 0.22;
    const orb = target(time);
    hitFlash = circleHit(aim, orb);
    if (hitFlash) {
      score += Math.hypot(aim.x - orb.x, aim.y - orb.y) < orb.radius * 0.42 ? 125 : 100;
      hits++; appearAt = time + 0.36;
    }
  }
  function aimAt(x, y) { aim.x = clamp(x, 12, W - 12); aim.y = clamp(y, 12, H - 12); }
  return {
    duration: 30,
    controls: '鼠标或方向键瞄准，空格或点击射击。打中鬼火中心加分。',
    get done() { return shots >= 20; },
    stats: () => `击中 ${hits}　余弹 ${20 - shots}　${score} 分`,
    result: () => ({ score, summary: `射击 ${shots} 次，击中 ${hits} 次` }),
    key(code, time, repeat) { if (code === 'Space' && !repeat) fire(time); },
    pointer: aimAt,
    click(x, y, time) { aimAt(x, y); fire(time); },
    step(dt, time, keys) {
      aimAt(aim.x + keyAxis(keys, 'ArrowRight', 'ArrowLeft') * dt * 260, aim.y + keyAxis(keys, 'ArrowDown', 'ArrowUp') * dt * 260);
    },
    draw(ctx, time) {
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#1b3035'); sky.addColorStop(1, '#5d4c37');
      rect(ctx, 0, 0, W, H, sky);
      circle(ctx, 575, 100, 58, '#e7b986');
      rect(ctx, 0, 303, W, 97, '#243932');
      for (let i = 0; i < 23; i++) {
        const x = i * 34 - 20, y = 290 + Math.cos(i * 1.6) * 14;
        line(ctx, x, 338, x + 8, y, '#23342f', 7);
        line(ctx, x + 2, y + 18, x - 8, y + 5, '#23342f', 3);
      }
      for (let i = 0; i < 5; i++) line(ctx, 0, 318 + i * 16, W, 318 + i * 16, '#395043', 1);
      if (time >= appearAt) {
        const orb = target(time), { x, y, radius } = orb;
        const glow = ctx.createRadialGradient(x, y, 0, x, y, radius * 2);
        glow.addColorStop(0, '#dcffd8'); glow.addColorStop(0.45, '#67d895a8'); glow.addColorStop(1, '#67d89500');
        circle(ctx, x, y, radius * 2, glow);
        ctx.fillStyle = '#83edab'; ctx.beginPath(); ctx.moveTo(x, y - radius * 1.25);
        ctx.quadraticCurveTo(x + radius * 1.6, y + radius * 0.93, x, y + radius);
        ctx.quadraticCurveTo(x - radius * 1.52, y + radius * 0.9, x, y - radius * 1.25); ctx.fill();
        circle(ctx, x, y + 1, radius * 0.42, '#dcffd8');
      }
      const cross = time < flashUntil ? (hitFlash ? '#abff9b' : '#ff9f75') : '#fff1c8';
      ctx.strokeStyle = cross; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(aim.x, aim.y, 11, 0, Math.PI * 2); ctx.stroke();
      line(ctx, aim.x - 19, aim.y, aim.x - 6, aim.y, cross, 2);
      line(ctx, aim.x + 6, aim.y, aim.x + 19, aim.y, cross, 2);
      line(ctx, aim.x, aim.y - 19, aim.x, aim.y - 6, cross, 2);
      line(ctx, aim.x, aim.y + 6, aim.x, aim.y + 19, cross, 2);
      if (time < flashUntil) drawText(ctx, hitFlash ? '命中' : '偏了', aim.x + 23, aim.y - 19, { color: cross, size: 14, bold: true });
    },
  };
};

export function nearestRhythmNote(notes, lane, time, window = 0.18) {
  let nearest = -1, distance = Infinity;
  for (let i = 0; i < notes.length; i++) {
    const note = notes[i], offset = Math.abs(note.at - time);
    if (!note.checked && note.lane === lane && offset <= window && offset < distance) { nearest = i; distance = offset; }
  }
  return nearest;
}

factories.rhythm = function rhythm() {
  const lanes = ['A', 'S', 'D', 'F'];
  const colors = ['#eda66f', '#f2ca80', '#86d8bc', '#94b9db'];
  const pattern = [0, 1, 2, 3, 2, 1, 0, 3, 1, 2, 1, 0, 3, 2, 0, 1, 3, 1, 2, 0, 2, 3, 1, 0, 1, 3, 2, 0];
  const beat = 0.51, start = 1.55;
  const notes = pattern.map((lane, i) => ({ lane, at: start + i * beat, checked: false }));
  const duration = notes.at(-1).at + 0.72;
  let score = 0, combo = 0, bestCombo = 0, hits = 0, rating = '', flashUntil = 0, flashLane = -1;
  function press(lane, time) {
    const index = nearestRhythmNote(notes, lane, time);
    flashLane = lane; flashUntil = time + 0.22;
    if (index < 0) { combo = 0; rating = '偏拍'; return; }
    const note = notes[index], perfect = Math.abs(note.at - time) <= 0.075;
    note.checked = true; hits++; combo++; bestCombo = Math.max(combo, bestCombo);
    score += perfect ? 100 : 60;
    rating = perfect ? '完美' : '命中';
  }
  return {
    duration,
    controls: '音符经过金线时按 A S D F，越贴近金线得分越高。',
    stats: () => `命中 ${hits}/${notes.length}　连击 ${combo}　${score} 分`,
    result: () => ({ score, summary: `命中 ${hits}/${notes.length}，最长连击 ${bestCombo}` }),
    key(code, time, repeat) {
      const lane = lanes.indexOf(code.slice(-1));
      if (!repeat && code.startsWith('Key') && lane >= 0) press(lane, time);
    },
    click(x, y, time) { if (x >= 172 && x < 548) press(Math.floor((x - 172) / 94), time); },
    step(dt, time) {
      for (const note of notes) if (!note.checked && time > note.at + 0.18) {
        note.checked = true; combo = 0; rating = '漏拍'; flashUntil = time + 0.22; flashLane = -1;
      }
    },
    draw(ctx, time) {
      rect(ctx, 0, 0, W, H, '#102a30');
      circle(ctx, 92, 71, 29, '#e9d2a1'); circle(ctx, 102, 63, 26, '#102a30');
      for (let i = 0; i < 18; i++) circle(ctx, 26 + (i * 47) % 668, 27 + (i * 61) % 297, i % 3 ? 1.6 : 2.5, '#8ba9ab');
      rect(ctx, 165, 12, 390, 372, '#1a3c43');
      for (let i = 0; i < 4; i++) {
        const x = 172 + i * 94;
        rect(ctx, x + 2, 18, 90, 310, i % 2 ? '#203e44' : '#284b50');
        rect(ctx, x + 2, 330, 90, 50, flashLane === i && time < flashUntil ? colors[i] : '#31565a');
        drawText(ctx, lanes[i], x + 47, 354, { align: 'center', size: 23, bold: true, color: flashLane === i && time < flashUntil ? '#132e32' : colors[i] });
      }
      for (const note of notes) {
        const y = 316 - (note.at - time) * 195;
        if (note.checked || y < 12 || y > 330) continue;
        const x = 172 + note.lane * 94;
        rect(ctx, x + 14, y - 8, 66, 16, colors[note.lane]);
        circle(ctx, x + 47, y, 3, '#fff5ce');
      }
      line(ctx, 172, 316, 548, 316, '#ffe2a4', 3);
      if (time < flashUntil) drawText(ctx, rating, 630, 199, { align: 'center', size: 21, bold: true });
      const beatPhase = time >= start ? (time - start) % beat : 1;
      circle(ctx, 91, 320, 7 + Math.max(0, 0.17 - beatPhase) * 52, beatPhase < 0.17 ? '#e0b87a' : '#577d7f');
    },
  };
};

export const MAZE_LAYOUT = Object.freeze([
  '###############',
  '#S....#....R..#',
  '#.##.#.##.###.#',
  '#....#..#...#.#',
  '###.###.#.#.#.#',
  '#R..#...#.#...#',
  '#.###.###.###.#',
  '#.....R......E#',
  '###############',
]);

export function mazeMove(layout, player, dx, dy) {
  if (!Number.isInteger(dx) || !Number.isInteger(dy) || Math.abs(dx) + Math.abs(dy) !== 1) return null;
  const x = player.x + dx, y = player.y + dy;
  const tile = layout[y]?.[x];
  return tile && tile !== '#' ? { x, y, tile } : null;
}

function diamond(ctx, x, y, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(x, y - radius); ctx.lineTo(x + radius, y);
  ctx.lineTo(x, y + radius); ctx.lineTo(x - radius, y); ctx.closePath(); ctx.fill();
}

factories.maze = function maze() {
  const directions = {
    ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
    ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1],
  };
  const layout = MAZE_LAYOUT, collected = new Set(), visited = new Set(['1,1']);
  const cell = 35, left = 97, top = 40;
  let player = { x: 1, y: 1 }, moves = 0, wonAt = null, nextMove = 0, notice = '';
  function move(dx, dy, time) {
    if (time < nextMove || wonAt !== null) return;
    const target = mazeMove(layout, player, dx, dy);
    if (!target) return;
    player = target; moves++; nextMove = time + 0.08;
    const cellId = `${target.x},${target.y}`;
    visited.add(cellId);
    if (target.tile === 'R') collected.add(cellId);
    if (target.tile === 'E') {
      if (collected.size === 3) wonAt = time;
      else notice = `还差 ${3 - collected.size} 枚符文`;
    } else notice = '';
  }
  return {
    duration: 55,
    controls: '方向键或 WASD 移动。拾齐三枚金色符文，再走进出口。',
    get done() { return wonAt !== null; },
    stats: () => `符文 ${collected.size}/3　步数 ${moves}${notice ? `　${notice}` : ''}`,
    result: () => ({ score: collected.size * 100 + (wonAt === null ? 0 : 200 + Math.ceil((55 - wonAt) * 5)), summary: wonAt === null ? `找到 ${collected.size} 枚符文` : `走出迷宫，用时 ${wonAt.toFixed(1)} 秒` }),
    key(code, time) { if (directions[code]) move(...directions[code], time); },
    click(x, y, time) { move(Math.floor((x - left) / cell) - player.x, Math.floor((y - top) / cell) - player.y, time); },
    draw(ctx) {
      rect(ctx, 0, 0, W, H, '#172e27');
      for (let i = 0; i < 29; i++) {
        const x = 12 + (i * 79) % 690, y = 12 + (i * 61) % 370;
        circle(ctx, x, y, 12 + i % 4 * 4, '#233d31');
      }
      for (let y = 0; y < layout.length; y++) for (let x = 0; x < layout[y].length; x++) {
        const px = left + x * cell, py = top + y * cell, tile = layout[y][x], id = `${x},${y}`;
        if (tile === '#') {
          rect(ctx, px, py, cell, cell, '#365544');
          rect(ctx, px + 2, py + 2, cell - 3, cell - 4, (x + y) % 2 ? '#466452' : '#3d5e4c');
          circle(ctx, px + 9, py + 8, 3, '#5e7a5c');
        } else {
          rect(ctx, px, py, cell, cell, '#b49970');
          if (visited.has(id)) circle(ctx, px + cell / 2, py + cell / 2, 2.5, '#76684e');
          if (tile === 'R' && !collected.has(id)) {
            diamond(ctx, px + cell / 2, py + cell / 2, 12, '#f9d47e');
            diamond(ctx, px + cell / 2, py + cell / 2, 5, '#8c5e32');
          }
          if (tile === 'E') {
            rect(ctx, px + 5, py + 5, cell - 10, cell - 10, collected.size === 3 ? '#316f57' : '#675949');
            drawText(ctx, '门', px + cell / 2, py + cell / 2, { size: 13, align: 'center' });
          }
        }
      }
      const x = left + (player.x + 0.5) * cell, y = top + (player.y + 0.5) * cell;
      circle(ctx, x, y, 13, '#294740');
      skull(ctx, x, y, 0.56);
    },
  };
};

factories.dash = function dash() {
  const player = { x: 113, y: 209 };
  const pumpkins = [], sweets = [{ x: 257, y: 126, radius: 13 }, { x: 387, y: 274, radius: 13 }, { x: 516, y: 200, radius: 13 }];
  let lives = 3, candy = 0, nextRoll = 0.65, invincibleUntil = 0, roll = 0;
  function spawn(time) {
    const lane = (roll * 3 + Math.floor(roll / 5)) % 6;
    const radius = 15 + (roll % 4) * 3;
    pumpkins.push({ x: W + radius, y: 79 + lane * 51, radius, speed: 144 + roll % 5 * 22 + time * 3 });
    roll++;
    nextRoll = time + Math.max(0.42, 0.94 - time * 0.015);
  }
  return {
    duration: 28,
    controls: '方向键或 WASD 躲开滚动南瓜，捡糖加分，撑过 28 秒。',
    get done() { return lives === 0; },
    stats: time => `余命 ${lives}/3　糖果 ${candy}　存活 ${Math.floor(time)} 秒`,
    result: time => ({ score: Math.floor(time * 10) + candy * 80, summary: `${lives ? '成功撑过' : '坚持了'} ${time.toFixed(1)} 秒，捡到 ${candy} 颗糖` }),
    step(dt, time, keys) {
      const x = keyAxis(keys, 'ArrowRight', 'ArrowLeft', 'KeyD', 'KeyA');
      const y = keyAxis(keys, 'ArrowDown', 'ArrowUp', 'KeyS', 'KeyW');
      const speed = 235 * dt / (x && y ? Math.SQRT2 : 1);
      player.x = clamp(player.x + x * speed, 24, W - 26);
      player.y = clamp(player.y + y * speed, 63, H - 47);
      if (time >= nextRoll) spawn(time);
      for (let i = pumpkins.length - 1; i >= 0; i--) {
        const obstacle = pumpkins[i]; obstacle.x -= obstacle.speed * dt;
        if (obstacle.x < -obstacle.radius) { pumpkins.splice(i, 1); continue; }
        if (time >= invincibleUntil && circleHit(player, obstacle, 11)) {
          lives--; invincibleUntil = time + 1.05;
        }
      }
      for (const sweet of sweets) if (circleHit(player, sweet, 10)) {
        candy++;
        sweet.x = 120 + (candy * 173) % 505;
        sweet.y = 74 + (candy * 103) % 260;
      }
    },
    draw(ctx, time) {
      rect(ctx, 0, 0, W, H, '#2f473a');
      rect(ctx, 0, 52, W, 307, '#776752');
      for (let lane = 0; lane < 6; lane++) {
        rect(ctx, 0, 53 + lane * 51, W, 50, lane % 2 ? '#83715a' : '#79684f');
        for (let i = 0; i < 9; i++) rect(ctx, i * 90 + 12, 102 + lane * 51, 32, 1, '#b3a17f');
      }
      for (let i = 0; i < 13; i++) {
        const x = i * 57 + 15;
        circle(ctx, x, 15 + (i % 2) * 13, 15, '#456047');
        circle(ctx, x, 389 - (i % 2) * 9, 17, '#4c694d');
      }
      for (const sweet of sweets) {
        diamond(ctx, sweet.x - 12, sweet.y, 7, '#f3bf82');
        diamond(ctx, sweet.x + 12, sweet.y, 7, '#f3bf82');
        circle(ctx, sweet.x, sweet.y, 10, '#f6d49c');
        line(ctx, sweet.x - 5, sweet.y + 5, sweet.x + 5, sweet.y - 5, '#cb774c', 3);
      }
      for (const obstacle of pumpkins) pumpkin(ctx, obstacle.x, obstacle.y, obstacle.radius, obstacle.x / obstacle.radius);
      if (time >= invincibleUntil || Math.floor(time * 14) % 2 === 0) {
        circle(ctx, player.x, player.y, 16, '#244f49');
        skull(ctx, player.x, player.y, 0.71);
      }
      for (let i = 0; i < 3; i++) circle(ctx, 21 + i * 19, 26, 5, i < lives ? '#ffe0a9' : '#768676');
    },
  };
};
