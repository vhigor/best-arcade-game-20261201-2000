const canvas = document.querySelector('#game');
const status = document.querySelector('#status');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7) >>> 0;
const shot = params.get('shot') || '';

function mulberry32(a) {
  return function rand() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(seed || 7);
const W = 960;
const H = 640;
let view = { w: W, h: H, scale: 1, ox: 0, oy: 0 };
let last = performance.now();
let audio = null;

const keys = new Set();
let pointerX = W / 2;
let pointerDown = false;

const game = {
  mode: 'title',
  score: 0,
  best: 0,
  lives: 3,
  wave: 1,
  combo: 0,
  comboTimer: 0,
  time: 0,
  spawnLeft: 0,
  spawnTimer: 0,
  shake: 0,
  message: '',
  messageTimer: 0,
};

const player = { x: W / 2, y: H - 78, r: 24, speed: 430, cooldown: 0, invuln: 0, dash: 0, dashCd: 0 };
let bullets = [];
let enemies = [];
let particles = [];
let stars = [];
let bubbles = [];

function resetBubbles() {
  bubbles = Array.from({ length: 54 }, () => ({
    x: rng() * W,
    y: rng() * H,
    r: 1.5 + rng() * 5,
    s: 12 + rng() * 34,
    drift: rng() * Math.PI * 2,
  }));
}

function startGame() {
  game.mode = 'playing';
  game.score = 0;
  game.lives = 3;
  game.wave = 1;
  game.combo = 0;
  game.comboTimer = 0;
  game.time = 0;
  bullets = [];
  enemies = [];
  particles = [];
  stars = [];
  player.x = W / 2;
  player.invuln = 0;
  beginWave(1);
  say('Neon Reef Defender started. Wave 1.');
}

function beginWave(wave) {
  game.wave = wave;
  game.spawnLeft = 7 + wave * 3;
  game.spawnTimer = 0.2;
  game.message = `WAVE ${wave}`;
  game.messageTimer = 1.4;
}

function spawnEnemy() {
  const roll = rng();
  const type = roll < 0.58 ? 'jelly' : roll < 0.82 ? 'crab' : 'puffer';
  const x = 50 + rng() * (W - 100);
  const base = {
    type,
    x,
    y: -42,
    r: type === 'puffer' ? 30 : type === 'crab' ? 24 : 22,
    hp: type === 'puffer' ? 4 : type === 'crab' ? 2 : 1,
    t: rng() * 10,
    vx: type === 'crab' ? (rng() < 0.5 ? -1 : 1) * (55 + game.wave * 7) : 0,
    vy: (type === 'puffer' ? 34 : type === 'crab' ? 42 : 58) + game.wave * 5 + rng() * 18,
    score: type === 'puffer' ? 180 : type === 'crab' ? 120 : 80,
  };
  enemies.push(base);
}

function shoot() {
  if (game.mode !== 'playing' || player.cooldown > 0) return;
  player.cooldown = 0.16;
  bullets.push({ x: player.x - 10, y: player.y - 24, vy: -560, r: 5 });
  bullets.push({ x: player.x + 10, y: player.y - 24, vy: -560, r: 5 });
  burst(player.x, player.y - 28, '#8ff7ff', 3, 80);
  beep(620, 0.045, 'square', 0.025);
}

function burst(x, y, color, count = 12, speed = 160) {
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const s = speed * (0.25 + rng());
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.45 + rng() * 0.5, max: 0.95, color, r: 2 + rng() * 3 });
  }
}

function addScore(points, x, y) {
  game.combo += 1;
  game.comboTimer = 2.2;
  const bonus = Math.min(120, Math.max(0, game.combo - 1) * 10);
  game.score += points + bonus;
  particles.push({ x, y, vx: 0, vy: -54, life: 0.8, max: 0.8, color: '#fff3a3', r: 3, text: `+${points + bonus}` });
}

function hitPlayer() {
  if (player.invuln > 0 || game.mode !== 'playing') return;
  game.lives -= 1;
  game.combo = 0;
  player.invuln = 1.4;
  game.shake = 0.35;
  burst(player.x, player.y, '#ff7b9c', 22, 220);
  beep(150, 0.16, 'sawtooth', 0.05);
  if (game.lives <= 0) {
    game.mode = 'gameover';
    game.best = Math.max(game.best, game.score);
    say(`Game over. Final score ${game.score}.`);
  } else {
    say(`${game.lives} lives left.`);
  }
}

function update(dt) {
  game.time += dt;
  if (game.messageTimer > 0) game.messageTimer -= dt;
  if (game.shake > 0) game.shake -= dt;
  if (game.comboTimer > 0) {
    game.comboTimer -= dt;
    if (game.comboTimer <= 0) game.combo = 0;
  }
  for (const b of bubbles) {
    b.y -= b.s * dt;
    b.x += Math.sin(game.time * 1.4 + b.drift) * 8 * dt;
    if (b.y < -12) { b.y = H + 12; b.x = rng() * W; }
  }
  particles = particles.filter((p) => {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += (p.text ? -8 : 90) * dt;
    return p.life > 0;
  });
  if (game.mode !== 'playing') return;

  const left = keys.has('arrowleft') || keys.has('a');
  const right = keys.has('arrowright') || keys.has('d');
  player.dashCd -= dt;
  if ((keys.has('shift') || keys.has('shiftleft') || keys.has('shiftright')) && player.dashCd <= 0 && (left || right || Math.abs(pointerX - player.x) > 24)) {
    player.dash = 0.18;
    player.dashCd = 1.15;
    player.invuln = Math.max(player.invuln, 0.22);
    burst(player.x, player.y + 8, '#8ff7ff', 10, 130);
    beep(760, 0.06, 'sine', 0.03);
  }
  const moveSpeed = player.speed * (player.dash > 0 ? 2.35 : 1);
  if (left) player.x -= moveSpeed * dt;
  if (right) player.x += moveSpeed * dt;
  if (!left && !right) player.x += (pointerX - player.x) * Math.min(1, dt * (player.dash > 0 ? 18 : 10));
  player.x = Math.max(34, Math.min(W - 34, player.x));
  player.cooldown -= dt;
  player.invuln -= dt;
  player.dash -= dt;
  if (pointerDown || keys.has(' ')) shoot();

  if (game.spawnLeft > 0) {
    game.spawnTimer -= dt;
    if (game.spawnTimer <= 0) {
      spawnEnemy();
      game.spawnLeft -= 1;
      game.spawnTimer = Math.max(0.28, 0.85 - game.wave * 0.06);
    }
  } else if (enemies.length === 0) {
    game.score += 250;
    beginWave(game.wave + 1);
    beep(880, 0.12, 'triangle', 0.04);
  }

  bullets = bullets.filter((b) => {
    b.y += b.vy * dt;
    return b.y > -20;
  });

  for (const e of enemies) {
    e.t += dt;
    e.y += e.vy * dt;
    if (e.type === 'jelly') e.x += Math.sin(e.t * 3.1) * 42 * dt;
    if (e.type === 'crab') {
      e.x += e.vx * dt;
      if (e.x < 34 || e.x > W - 34) e.vx *= -1;
    }
    if (e.type === 'puffer') e.x += Math.sin(e.t * 1.7) * 18 * dt;
  }

  for (const b of bullets) {
    for (const e of enemies) {
      if (e.hp > 0 && dist(b.x, b.y, e.x, e.y) < b.r + e.r) {
        b.y = -100;
        e.hp -= 1;
        burst(e.x, e.y, e.type === 'crab' ? '#ffb86b' : '#c9a7ff', 8, 140);
        if (e.hp <= 0) {
          addScore(e.score, e.x, e.y);
          burst(e.x, e.y, '#ffffff', 18, 210);
          beep(440 + game.combo * 18, 0.07, 'triangle', 0.035);
          if (rng() < 0.18) stars.push({ x: e.x, y: e.y, vy: 95, r: 13, t: 0 });
        }
      }
    }
  }

  enemies = enemies.filter((e) => {
    if (e.hp <= 0) return false;
    if (dist(e.x, e.y, player.x, player.y) < e.r + player.r - 4) {
      hitPlayer();
      return false;
    }
    if (e.y > H + 46) {
      hitPlayer();
      return false;
    }
    return true;
  });

  stars = stars.filter((s) => {
    s.t += dt;
    s.y += s.vy * dt;
    s.x += Math.sin(s.t * 4) * 18 * dt;
    if (dist(s.x, s.y, player.x, player.y) < s.r + player.r) {
      game.score += 150;
      if (game.lives < 5 && game.score % 1500 < 150) game.lives += 1;
      burst(s.x, s.y, '#ffe66d', 16, 170);
      beep(990, 0.09, 'sine', 0.04);
      return false;
    }
    return s.y < H + 30;
  });
}

function dist(x1, y1, x2, y2) { return Math.hypot(x1 - x2, y1 - y2); }

function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.translate(view.ox, view.oy);
  ctx.scale(view.scale, view.scale);
  if (game.shake > 0) ctx.translate((rng() - 0.5) * 10, (rng() - 0.5) * 10);
  drawBackground();
  drawStars();
  drawEnemies();
  drawBullets();
  drawPlayer();
  drawParticles();
  drawHud();
  if (game.mode === 'title') drawTitle();
  if (game.mode === 'paused') drawOverlay('PAUSED', 'Press P to resume');
  if (game.mode === 'gameover') drawGameOver();
  if (game.messageTimer > 0 && game.mode === 'playing') drawCenterText(game.message, 118, 42, '#ffffff');
}

function drawBackground() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#06283d');
  g.addColorStop(0.55, '#073b57');
  g.addColorStop(1, '#031826');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = '#b8f3ff';
  for (let i = 0; i < 5; i++) {
    const x = 110 + i * 190 + Math.sin(game.time * 0.4 + i) * 12;
    ctx.beginPath();
    ctx.moveTo(x, 0); ctx.lineTo(x + 54, 0); ctx.lineTo(x + 130, H); ctx.lineTo(x + 20, H);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(190,245,255,0.55)';
  for (const b of bubbles) {
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(190,245,255,0.5)'; ctx.stroke();
  }
  drawCoral();
}

function drawCoral() {
  ctx.fillStyle = '#0b2d3a';
  ctx.beginPath(); ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 48) ctx.lineTo(x, H - 24 - Math.sin(x * 0.035) * 10);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  const colors = ['#ff7b9c', '#ffb86b', '#7bf1a8', '#c9a7ff'];
  for (let i = 0; i < 26; i++) {
    const x = (i * 83) % W;
    const h = 22 + ((i * 29) % 42);
    ctx.strokeStyle = colors[i % colors.length];
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(x, H - 18); ctx.quadraticCurveTo(x + 8, H - h, x + 18, H - h - 12); ctx.stroke();
  }
}

function drawHud() {
  ctx.save();
  ctx.fillStyle = 'rgba(2,12,20,0.72)';
  roundRect(14, 12, W - 28, 58, 16); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 28px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`SCORE ${String(game.score).padStart(6, '0')}`, W / 2, 49);
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('LIVES', 28, 38);
  for (let i = 0; i < game.lives; i++) drawHeart(34 + i * 28, 56, 10, '#ff5d8f');
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`WAVE ${game.wave}`, W - 28, 38);
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillStyle = '#b8f3ff';
  ctx.fillText(game.combo > 1 ? `COMBO x${game.combo}` : 'DEFEND THE REEF', W - 28, 60);
  ctx.restore();
}

function drawPlayer() {
  if (game.mode === 'gameover') return;
  ctx.save();
  ctx.translate(player.x, player.y);
  if (player.invuln > 0 && Math.floor(game.time * 14) % 2 === 0) ctx.globalAlpha = 0.45;
  ctx.shadowColor = '#53f5ff'; ctx.shadowBlur = 18;
  ctx.fillStyle = '#f7c948';
  ctx.beginPath(); ctx.ellipse(0, 4, 30, 17, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffe66d';
  ctx.beginPath(); ctx.moveTo(24, 4); ctx.lineTo(48, -6); ctx.lineTo(48, 14); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#0b2d3a'; ctx.beginPath(); ctx.arc(12, -2, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff7b9c'; ctx.beginPath(); ctx.moveTo(-6, -12); ctx.lineTo(8, -26); ctx.lineTo(18, -10); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-12, -16); ctx.lineTo(-12, -30); ctx.moveTo(12, -16); ctx.lineTo(12, -30); ctx.stroke();
  ctx.restore();
}

function drawBullets() {
  ctx.save();
  ctx.fillStyle = '#a8fbff'; ctx.shadowColor = '#53f5ff'; ctx.shadowBlur = 12;
  for (const b of bullets) { ctx.beginPath(); ctx.ellipse(b.x, b.y, 5, 12, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

function drawEnemies() {
  for (const e of enemies) {
    ctx.save(); ctx.translate(e.x, e.y);
    if (e.type === 'jelly') {
      ctx.shadowColor = '#c9a7ff'; ctx.shadowBlur = 16;
      ctx.fillStyle = '#c9a7ff'; ctx.beginPath(); ctx.arc(0, 0, 22, Math.PI, 0); ctx.lineTo(22, 12); ctx.lineTo(-22, 12); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#e9ddff'; ctx.lineWidth = 3;
      for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 8, 12); ctx.quadraticCurveTo(i * 8 + Math.sin(e.t * 6 + i) * 5, 24, i * 8, 34); ctx.stroke(); }
    } else if (e.type === 'crab') {
      ctx.shadowColor = '#ffb86b'; ctx.shadowBlur = 12;
      ctx.fillStyle = '#ff8c42'; ctx.beginPath(); ctx.ellipse(0, 0, 27, 18, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffb86b'; ctx.beginPath(); ctx.arc(-30, -8, 10, 0, Math.PI * 2); ctx.arc(30, -8, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#08131f'; ctx.beginPath(); ctx.arc(-8, -5, 3, 0, Math.PI * 2); ctx.arc(8, -5, 3, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.shadowColor = '#7bf1a8'; ctx.shadowBlur = 16;
      ctx.fillStyle = '#7bf1a8'; ctx.beginPath(); ctx.arc(0, 0, 29, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#d8ffe2'; ctx.lineWidth = 3;
      for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 27, Math.sin(a) * 27); ctx.lineTo(Math.cos(a) * 36, Math.sin(a) * 36); ctx.stroke(); }
      ctx.fillStyle = '#08131f'; ctx.beginPath(); ctx.arc(-8, -4, 3, 0, Math.PI * 2); ctx.arc(8, -4, 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}

function drawStars() {
  ctx.save(); ctx.fillStyle = '#ffe66d'; ctx.shadowColor = '#ffe66d'; ctx.shadowBlur = 14;
  for (const s of stars) drawStar(s.x, s.y, 14, 6, s.t * 2);
  ctx.restore();
}

function drawParticles() {
  ctx.save();
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    if (p.text) {
      ctx.fillStyle = p.color; ctx.font = '700 18px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(p.text, p.x, p.y);
    } else {
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

function drawTitle() {
  drawOverlay('NEON REEF DEFENDER', 'Move with mouse or arrows. Shoot with click or Space. Shift dashes.');
  drawCenterText('Press Enter or click to start', 438, 24, '#b8f3ff');
}

function drawGameOver() {
  drawOverlay('GAME OVER', `Final score ${game.score}`);
  drawCenterText(`Wave reached ${game.wave}  •  Best ${Math.max(game.best, game.score)}`, 398, 24, '#ffffff');
  drawCenterText('Press Enter or click to play again', 438, 22, '#b8f3ff');
}

function drawOverlay(title, subtitle) {
  ctx.save();
  ctx.fillStyle = 'rgba(2,10,18,0.68)'; roundRect(150, 190, 660, 250, 24); ctx.fill();
  ctx.strokeStyle = 'rgba(168,251,255,0.65)'; ctx.lineWidth = 2; roundRect(150, 190, 660, 250, 24); ctx.stroke();
  drawCenterText(title, 285, 46, '#ffffff');
  drawCenterText(subtitle, 342, 22, '#d9f9ff');
  ctx.restore();
}

function drawCenterText(text, y, size, color) {
  ctx.save(); ctx.fillStyle = color; ctx.font = `800 ${size}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 8; ctx.fillText(text, W / 2, y); ctx.restore();
}

function drawHeart(x, y, r, color) {
  ctx.save(); ctx.fillStyle = color; ctx.beginPath();
  ctx.moveTo(x, y + r * 0.75);
  ctx.bezierCurveTo(x - r * 1.2, y - r * 0.2, x - r * 0.55, y - r * 1.05, x, y - r * 0.35);
  ctx.bezierCurveTo(x + r * 0.55, y - r * 1.05, x + r * 1.2, y - r * 0.2, x, y + r * 0.75);
  ctx.fill(); ctx.restore();
}

function drawStar(x, y, outer, inner, rot) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = rot + i * Math.PI / 5 - Math.PI / 2;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill();
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function beep(freq, dur, type, gainValue) {
  if (shot) return;
  try {
    audio ||= new AudioContext();
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type; osc.frequency.value = freq;
    gain.gain.setValueAtTime(gainValue, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
    osc.connect(gain).connect(audio.destination);
    osc.start(); osc.stop(audio.currentTime + dur);
  } catch {}
}

function say(text) { status.textContent = text; }

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
  view.scale = Math.min(canvas.width / W, canvas.height / H);
  view.ox = (canvas.width - W * view.scale) / 2;
  view.oy = (canvas.height - H * view.scale) / 2;
}

function toGameX(clientX) {
  const rect = canvas.getBoundingClientRect();
  const x = (clientX - rect.left) * (canvas.width / rect.width);
  return (x - view.ox) / view.scale;
}

function setupShot() {
  resetBubbles();
  if (shot === 'start') {
    game.mode = 'title'; game.score = 0; game.lives = 3; game.wave = 1;
    enemies = [
      { type: 'jelly', x: 250, y: 150, r: 22, hp: 1, t: 1, vx: 0, vy: 0, score: 80 },
      { type: 'crab', x: 700, y: 170, r: 24, hp: 2, t: 2, vx: 0, vy: 0, score: 120 },
      { type: 'puffer', x: 500, y: 120, r: 30, hp: 4, t: 3, vx: 0, vy: 0, score: 180 },
    ];
  } else if (shot === 'play') {
    game.mode = 'playing'; game.score = 1240; game.lives = 3; game.wave = 2; game.combo = 4; game.comboTimer = 2;
    player.x = 470;
    enemies = [
      { type: 'jelly', x: 300, y: 190, r: 22, hp: 1, t: 1, vx: 0, vy: 0, score: 80 },
      { type: 'jelly', x: 610, y: 150, r: 22, hp: 1, t: 2, vx: 0, vy: 0, score: 80 },
      { type: 'crab', x: 740, y: 280, r: 24, hp: 2, t: 3, vx: 0, vy: 0, score: 120 },
    ];
    bullets = [{ x: 460, y: 360, vy: 0, r: 5 }, { x: 480, y: 330, vy: 0, r: 5 }, { x: 590, y: 250, vy: 0, r: 5 }];
    stars = [{ x: 390, y: 300, vy: 0, r: 13, t: 1 }];
    burst(610, 190, '#c9a7ff', 12, 150);
  } else if (shot === 'wave') {
    game.mode = 'playing'; game.score = 3860; game.lives = 2; game.wave = 4; game.combo = 7; game.comboTimer = 2; game.message = 'WAVE 4'; game.messageTimer = 2;
    player.x = 520;
    enemies = [
      { type: 'puffer', x: 480, y: 170, r: 30, hp: 4, t: 1, vx: 0, vy: 0, score: 180 },
      { type: 'jelly', x: 240, y: 230, r: 22, hp: 1, t: 2, vx: 0, vy: 0, score: 80 },
      { type: 'jelly', x: 720, y: 220, r: 22, hp: 1, t: 3, vx: 0, vy: 0, score: 80 },
      { type: 'crab', x: 360, y: 320, r: 24, hp: 2, t: 4, vx: 0, vy: 0, score: 120 },
      { type: 'crab', x: 650, y: 330, r: 24, hp: 2, t: 5, vx: 0, vy: 0, score: 120 },
    ];
    bullets = [{ x: 510, y: 390, vy: 0, r: 5 }, { x: 530, y: 350, vy: 0, r: 5 }, { x: 470, y: 300, vy: 0, r: 5 }];
    stars = [{ x: 590, y: 290, vy: 0, r: 13, t: 2 }];
  } else if (shot === 'end') {
    game.mode = 'gameover'; game.score = 7420; game.best = 7420; game.lives = 0; game.wave = 5;
    enemies = [{ type: 'jelly', x: 300, y: 160, r: 22, hp: 1, t: 1, vx: 0, vy: 0, score: 80 }, { type: 'crab', x: 680, y: 190, r: 24, hp: 2, t: 2, vx: 0, vy: 0, score: 120 }];
  } else {
    resetBubbles();
  }
}

addEventListener('resize', resize);
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  keys.add(k);
  if (['arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (k === 'enter' && (game.mode === 'title' || game.mode === 'gameover')) startGame();
  if (k === 'p' && game.mode === 'playing') game.mode = 'paused';
  else if (k === 'p' && game.mode === 'paused') game.mode = 'playing';
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointermove', (e) => { pointerX = toGameX(e.clientX); });
canvas.addEventListener('pointerdown', (e) => {
  pointerX = toGameX(e.clientX);
  pointerDown = true;
  if (game.mode === 'title' || game.mode === 'gameover') startGame();
  else shoot();
});
addEventListener('pointerup', () => { pointerDown = false; });

resize();
setupShot();
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  if (!shot) update(dt);
  else {
    game.time += dt;
    for (const b of bubbles) b.y -= b.s * dt * 0.25;
    particles = particles.filter((p) => { p.life -= dt * 0.35; return p.life > 0; });
  }
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
