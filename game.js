(() => {
  'use strict';

  // ---------------------------------------------------------------------------
  // Config
  // ---------------------------------------------------------------------------
  // Gameplay runs in "units": the 2560x1440 stage is 960 x 540 units, so
  // 1 unit = 8/3 stage px. Physics below are in units; art settings are in
  // config.js (window.JUNIE_CONFIG).
  const JC = window.JUNIE_CONFIG;
  const W = 960, H = 540;
  const K = JC.stage.w / W;             // stage px per unit
  const GROUND = JC.groundY / K;        // ground line in units

  const CFG = {
    gravity: 2700,       // units/s^2
    fastFall: 3,         // gravity multiplier when holding down mid-air
    jumpV: 900,          // initial jump velocity (units/s)
    jumpCut: 540,        // velocity clamp when jump is released early (short hop)
    startSpeed: 480,     // units/s
    maxSpeed: 1350,
    accel: 14,           // units/s gained per second survived
    scorePerPx: 0.025,
    leaderboardSize: 10,
    nameMax: 12,
    entryIdle: 45,
    nightStart: 1000,    // first night begins at this score...
    nightCycle: 2000,    // ...and repeats every this many points...
    nightLength: 300,    // ...lasting this many points.
  };
  const FONT = '"Courier New", ui-monospace, monospace';
  const DAY = { ink: '#2a3a1a', inkSoft: '#3d5a7a', dust: '#8cc063', wash: '#f4f8ec' };
  const NIGHT = { ink: '#e9f0dc', inkSoft: '#9aa6c0', dust: '#5f8a4a', wash: '#1c2340' };
  const NIGHT_SHADE = 'rgba(16, 22, 56, 0.55)';  // laid over the background at full night
  const RED = '#e23b3b';

  // ---------------------------------------------------------------------------
  // Canvas: lives inside the 2560x1440 stage, backing store matches the screen
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let base = 1;  // device px per stage px
  const stars = Array.from({ length: 60 }, () => ({
    x: Math.random() * W, y: Math.random() * GROUND * 0.7,
    r: Math.random() < 0.2 ? 2 : 1.2, p: Math.random() * 6,
  }));

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(JC.stage.w * Stage.scale * dpr));
    canvas.height = Math.max(1, Math.round(JC.stage.h * Stage.scale * dpr));
    base = canvas.width / JC.stage.w;
    ctx.imageSmoothingEnabled = false;
    if (state === 'entry') placeNameInput();
  }

  // ---------------------------------------------------------------------------
  // Art
  // ---------------------------------------------------------------------------
  // Optional obstacle / moon art (see art-kit): replaces the drawn version.
  const ART = {};
  ['ladybug1', 'ladybug2', 'snail', 'bee1', 'bee2', 'moon'].forEach(name => {
    const img = new Image();
    img.onload = () => { ART[name] = img; };
    img.src = `assets/${name}.png`;
  });
  const art = (...names) => { for (const n of names) if (ART[n]) return ART[n]; return null; };

  // Junie: layered sprite.
  const PC = JC.player;
  const PLAYER_SCALE = Math.max(1, Math.round(PC.scale * 8)) / 8;  // snap to a multiple of 1/8
  const junieLayers = {};
  let junieLayersOk = 0, junieLayersFailed = false, junieFallback = null;
  for (const name of PC.layers) {
    const img = new Image();
    img.onload = () => { junieLayers[name] = img; junieLayersOk++; };
    img.onerror = () => { junieLayersFailed = true; };
    img.src = `${PC.art}${name}.png`;
  }
  {
    const img = new Image();
    img.onload = () => { junieFallback = img; };
    img.src = `${PC.art}${PC.fallback}.png`;
  }

  // Hitbox: the body only, shrunk on every side. Heights are measured up from the feet.
  const [bx1, by1, bx2, by2] = PC.bodyBox;
  const FEET = [(bx1 + bx2) / 2, by2];                       // feet centre in layer-file px
  const bodyW = (bx2 - bx1) * PLAYER_SCALE, bodyH = (by2 - by1) * PLAYER_SCALE;
  const HB = {
    left: (PC.x - bodyW / 2 + bodyW * PC.hitboxShrink) / K,
    width: (bodyW * (1 - 2 * PC.hitboxShrink)) / K,
    top: (bodyH * (1 - PC.hitboxShrink)) / K,
    bottom: (bodyH * PC.hitboxShrink) / K,
  };

  // ---------------------------------------------------------------------------
  // Audio (tiny WebAudio beeps, no files needed)
  // ---------------------------------------------------------------------------
  let actx = null, muted = false;
  function ensureAudio() {
    if (!actx) {
      try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch { /* no audio */ }
    }
    if (actx && actx.state === 'suspended') actx.resume();
  }
  function beep(freq, dur, type = 'square', vol = 0.06, slideTo = null, delay = 0) {
    if (!actx || muted) return;
    const t = actx.currentTime + delay;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(actx.destination);
    o.start(t);
    o.stop(t + dur);
  }
  const sfx = {
    jump: () => beep(480, 0.12, 'square', 0.05, 900),
    point: () => { beep(880, 0.08); beep(1320, 0.14, 'square', 0.06, null, 0.08); },
    hit: () => beep(220, 0.35, 'sawtooth', 0.08, 55),
    save: () => { beep(660, 0.08); beep(880, 0.08, 'square', 0.06, null, 0.08); beep(1320, 0.2, 'square', 0.06, null, 0.16); },
  };

  // ---------------------------------------------------------------------------
  // Leaderboard (localStorage on the booth machine)
  // ---------------------------------------------------------------------------
  const LB_KEY = 'junieRun.leaderboard.v1';
  function loadLB() {
    try {
      const a = JSON.parse(localStorage.getItem(LB_KEY));
      return Array.isArray(a) ? a.filter(e => e && typeof e.score === 'number' && typeof e.name === 'string') : [];
    } catch { return []; }
  }
  function saveLB() {
    try { localStorage.setItem(LB_KEY, JSON.stringify(leaderboard)); } catch { /* storage blocked */ }
  }
  let leaderboard = loadLB();
  const hiScore = () => (leaderboard[0] ? leaderboard[0].score : 0);
  const qualifies = s => s > 0 && (leaderboard.length < CFG.leaderboardSize || s > leaderboard[leaderboard.length - 1].score);
  function insertScore(name, score) {
    const entry = { name, score, at: Date.now() };
    leaderboard.push(entry);
    leaderboard.sort((a, b) => b.score - a.score || a.at - b.at);
    leaderboard = leaderboard.slice(0, CFG.leaderboardSize);
    saveLB();
    return leaderboard.indexOf(entry);
  }
  const NAME_BAD_CHARS = /[^\p{L}\p{N} ._'!-]/gu;
  const cleanName = s => s.replace(NAME_BAD_CHARS, '').replace(/\s+/g, ' ').trim().slice(0, CFG.nameMax);

  // ---------------------------------------------------------------------------
  // World
  // ---------------------------------------------------------------------------
  const player = { y: 0, vy: 0, onGround: true, crouch: false, dead: false };
  const anim = {};  // Junie's procedural animation state
  const world = {};
  // Background scroll (stage px). grassBase keeps the grass from jumping when a run starts.
  const scroll = { clouds: 0, grass: 0, grassBase: 0 };

  function resetAnim() {
    Object.assign(anim, { step: 0, ear: 0, squash: 0, blinkIn: rand(PC.blink.min, PC.blink.max), blinkLeft: 0 });
  }

  function resetWorld() {
    Object.assign(world, {
      speed: CFG.startSpeed, dist: 0, time: 0, score: 0,
      obstacles: [], particles: [], nextGap: 500, shake: 0, flash: 0, milestone: 0,
      night: FORCE_NIGHT ? 1 : 0,
    });
    Object.assign(player, { y: 0, vy: 0, onGround: true, crouch: false, dead: false });
    resetAnim();
    scroll.grassBase = scroll.grass;
  }

  const rand = (a, b) => a + Math.random() * (b - a);
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function pickObstacle(s) {
    const pool = [['bug', 1]];
    if (s > 50) pool.push(['bug2', 0.8]);
    if (s > 120) pool.push(['snail', 0.7]);
    if (s > 180) pool.push(['beeLow', 0.4], ['beeMid', 0.7]);
    if (s > 260) pool.push(['bug3', 0.6]);
    if (s > 320) pool.push(['beeHigh', 0.4]);
    if (s > 500) pool.push(['rider', 0.6]);
    let r = Math.random() * pool.reduce((sum, p) => sum + p[1], 0);
    for (const [type, wgt] of pool) { if ((r -= wgt) <= 0) return type; }
    return 'bug';
  }

  function spawnObstacle() {
    let o;
    switch (pickObstacle(world.score)) {
      case 'bug2': o = { type: 'bug', n: 2, w: 76, h: 26, alt: 0 }; break;
      case 'bug3': o = { type: 'bug', n: 3, w: 116, h: 26, alt: 0 }; break;
      case 'snail': o = { type: 'snail', w: 46, h: 42, alt: 0 }; break;
      case 'rider': o = { type: 'rider', w: 46, h: 62, alt: 0 }; break;  // ladybug riding a snail
      case 'beeLow': o = { type: 'bee', w: 40, h: 24, alt: 6 }; break;   // jump it
      case 'beeMid': o = { type: 'bee', w: 40, h: 24, alt: 38 }; break;  // duck it
      case 'beeHigh': o = { type: 'bee', w: 40, h: 24, alt: 72 }; break; // just don't jump into it
      default: o = { type: 'bug', n: 1, w: 36, h: 26, alt: 0 };
    }
    o.x = W + 20;
    o.anchor = o.x + world.dist;  // fixed spot on the ground; drawing uses this so obstacles move with the grass
    o.t = Math.random() * 10;
    world.obstacles.push(o);
    // Gaps get tighter as the score rises, but stay wide enough to land and jump again.
    const d = Math.min(1, world.score / 1000);
    world.nextGap = world.speed * rand(lerp(0.85, 0.6, d), lerp(1.4, 1.0, d)) + o.w + 110;
  }

  function playerBox() {
    const k = player.crouch ? PC.crouch.scaleY : 1;
    const feet = GROUND - player.y;
    return { x: HB.left, y: feet - HB.top * k, w: HB.width, h: (HB.top - HB.bottom) * k };
  }
  function obstacleBox(o) {
    const bottom = GROUND - o.alt;
    return { x: o.x + 4, y: bottom - o.h + 4, w: o.w - 8, h: o.h - 6 };
  }
  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  function dust(x, n) {
    for (let i = 0; i < n; i++) {
      world.particles.push({ x, y: GROUND - 2, vx: rand(-120, -20), vy: rand(-90, -20), life: rand(0.25, 0.5) });
    }
  }

  // Add ?night to the URL to force night mode (handy for checking night art).
  const FORCE_NIGHT = new URLSearchParams(location.search).has('night');

  function nightTarget(score) {
    if (FORCE_NIGHT) return 1;
    if (score < CFG.nightStart) return 0;
    return (score - CFG.nightStart) % CFG.nightCycle < CFG.nightLength ? 1 : 0;
  }

  // Returns 'hit' on collision.
  function stepWorld(dt, ctl) {
    world.time += dt;
    world.speed = Math.min(CFG.maxSpeed, CFG.startSpeed + CFG.accel * world.time);
    const dx = world.speed * dt;
    world.dist += dx;

    // Player physics
    if (ctl.jumpPressed && player.onGround) {
      player.vy = CFG.jumpV;
      player.onGround = false;
      sfx.jump();
    }
    if (!ctl.jumpHeld && player.vy > CFG.jumpCut) player.vy = CFG.jumpCut;
    if (!player.onGround) {
      player.vy -= CFG.gravity * (ctl.down ? CFG.fastFall : 1) * dt;
      player.y += player.vy * dt;
      if (player.y <= 0) {
        player.y = 0; player.vy = 0; player.onGround = true;
        anim.squash = 1;
        dust(HB.left + HB.width / 2, 5);
      }
    }
    player.crouch = ctl.down && player.onGround;

    // Obstacles
    world.nextGap -= dx;
    if (world.nextGap <= 0) spawnObstacle();
    for (const o of world.obstacles) { o.x -= dx; o.t += dt; }
    world.obstacles = world.obstacles.filter(o => o.x + o.w > -60);

    // Particles
    for (const p of world.particles) { p.x += p.vx * dt - dx * 0.3; p.y += p.vy * dt; p.vy += 300 * dt; p.life -= dt; }
    world.particles = world.particles.filter(p => p.life > 0);
    if (player.onGround && !player.crouch && Math.random() < dt * 8) dust(HB.left, 1);

    // Score, milestones, day/night
    world.score = Math.floor(world.dist * CFG.scorePerPx);
    const m = Math.floor(world.score / 100);
    if (m > world.milestone) {
      world.milestone = m;
      world.flash = 1;
      sfx.point();
    }
    world.flash = Math.max(0, world.flash - dt);
    world.night += (nightTarget(world.score) - world.night) * Math.min(1, dt * 1.2);

    const pb = playerBox();
    for (const o of world.obstacles) if (overlap(pb, obstacleBox(o))) return 'hit';
    return null;
  }

  // Junie's procedural animation: step bob, ear flop, blink, jump stretch, landing squash.
  function stepAnim(dt) {
    const running = state === 'playing' && player.onGround;
    if (running) anim.step += dt * Math.PI * PC.stepsPerSecond * Math.sqrt(world.speed / CFG.startSpeed);
    anim.squash = Math.max(0, anim.squash - dt / PC.landSquashTime);

    let earTarget = 0;
    if (state === 'playing' && !player.onGround) {
      earTarget = PC.earAirFlop * clamp(0.4 + player.vy / CFG.jumpV, -1, 1);
    } else if (running) {
      earTarget = PC.earFlop * Math.sin(2 * anim.step - PC.earLag);
    }
    anim.ear += (earTarget - anim.ear) * Math.min(1, dt * 18);

    if (anim.blinkLeft > 0) anim.blinkLeft -= dt;
    else if ((anim.blinkIn -= dt) <= 0) {
      anim.blinkLeft = PC.blink.duration;
      anim.blinkIn = rand(PC.blink.min, PC.blink.max);
    }
  }

  // ---------------------------------------------------------------------------
  // Game state machine
  // ---------------------------------------------------------------------------
  let state = 'title';           // title | playing | dying | entry | gameover
  let stateT = 0;                // time in current state
  let finalScore = 0, newRank = -1;
  const input = { jumpPressed: false, jumpHeld: false, down: false };

  const nameEntry = document.getElementById('nameEntry');
  const nameInput = document.getElementById('nameInput');
  nameInput.maxLength = CFG.nameMax;

  function setState(s) {
    state = s;
    stateT = 0;
    canvas.classList.toggle('playing', s === 'playing');
    // Lets title.js and gameover.js follow along.
    dispatchEvent(new CustomEvent('junierun:state', { detail: s }));
  }

  function clearInput() {
    Object.assign(input, { jumpPressed: false, jumpHeld: false, down: false });
    pointers.clear();
  }

  // Fresh run: score, speed, obstacles, Junie's position and animation.
  function startGame() {
    clearInput();
    resetWorld();
    newRank = -1;
    setState('playing');
  }

  function die() {
    player.dead = true;
    world.shake = 10;
    finalScore = world.score;
    sfx.hit();
    setState('dying');
  }

  function placeNameInput() {
    const midY = GROUND / 2;
    Object.assign(nameEntry.style, { top: `${Math.round((midY + 4) * K)}px` });
    nameInput.style.fontSize = `${Math.round(26 * K)}px`;
    nameInput.style.width = `${Math.round(320 * K)}px`;
  }

  function showNameEntry() {
    nameInput.value = '';
    placeNameInput();
    nameEntry.hidden = false;
    setState('entry');
    setTimeout(() => nameInput.focus(), 50);
  }

  function submitEntry() {
    if (state !== 'entry') return;
    const name = cleanName(nameInput.value) || 'Runner';
    nameEntry.hidden = true;
    nameInput.blur();
    newRank = insertScore(name, finalScore);
    sfx.save();
    setState('gameover');
  }

  function toTitle() {
    clearInput();
    resetWorld();
    setState('title');
  }

  function tick(dt) {
    stateT += dt;
    const BG = JC.background;

    switch (state) {
      case 'title':
        scroll.clouds += BG.clouds.titleSpeed * dt * (REDUCED_MOTION.matches ? 0 : 1);
        scroll.grass += BG.grass.titleSpeed * dt * (REDUCED_MOTION.matches ? 0 : 1);
        break;
      case 'playing':
        if (stepWorld(dt, input) === 'hit') die();
        input.jumpPressed = false;
        scroll.clouds += world.speed * K * BG.clouds.gameplayFactor * dt;
        scroll.grass = scroll.grassBase + world.dist * K;
        break;
      case 'dying':
        world.shake = Math.max(0, world.shake - dt * 25);
        scroll.clouds += BG.clouds.deadSpeed * dt;
        if (stateT > JC.gameOver.delay) {
          world.shake = 0;
          if (qualifies(finalScore)) showNameEntry(); else setState('gameover');
        }
        break;
      case 'entry':
        scroll.clouds += BG.clouds.deadSpeed * dt;
        if (stateT > CFG.entryIdle) submitEntry();
        break;
      case 'gameover':
        scroll.clouds += BG.clouds.deadSpeed * dt;
        break;
    }
    if (state !== 'title') stepAnim(dt);
  }

  // ---------------------------------------------------------------------------
  // Input
  // ---------------------------------------------------------------------------
  const JUMP_KEYS = ['Space', 'ArrowUp', 'KeyW'];
  const DOWN_KEYS = ['ArrowDown', 'KeyS'];
  const REDUCED_MOTION = matchMedia('(prefers-reduced-motion: reduce)');

  function onJumpDown() {
    input.jumpHeld = true;
    if (state === 'playing') input.jumpPressed = true;
    // Title and game over screens handle their own start/restart (title.js, gameover.js).
  }

  nameInput.addEventListener('input', () => {
    stateT = 0;
    const cleaned = nameInput.value.replace(NAME_BAD_CHARS, '').slice(0, CFG.nameMax);
    if (cleaned !== nameInput.value) nameInput.value = cleaned;
  });
  nameInput.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); submitEntry(); }
  });

  addEventListener('keydown', e => {
    if (state === 'entry') {
      // Keyboard focus wandered away from the name box: bring it back.
      if (document.activeElement !== nameInput) nameInput.focus();
      return;
    }
    // A focused on-screen button handles its own Space/Enter.
    if ((e.code === 'Space' || e.code === 'Enter') && e.target instanceof HTMLButtonElement) return;
    if ([...JUMP_KEYS, ...DOWN_KEYS].includes(e.code)) e.preventDefault();
    ensureAudio();

    if (e.code === 'KeyF') { if (!e.repeat) Stage.toggleFullscreen(); return; }
    if (e.code === 'KeyM') { muted = !muted; return; }
    // Staff shortcut: Shift+Delete wipes the leaderboard (e.g. at the start of an event day).
    if (e.shiftKey && (e.code === 'Delete' || e.code === 'Backspace') && state !== 'playing') {
      leaderboard = []; saveLB(); return;
    }
    if (JUMP_KEYS.includes(e.code) && !e.repeat) onJumpDown();
    if (DOWN_KEYS.includes(e.code)) input.down = true;
  });

  addEventListener('keyup', e => {
    if (JUMP_KEYS.includes(e.code)) input.jumpHeld = false;
    if (DOWN_KEYS.includes(e.code)) input.down = false;
  });

  // Touch / mouse: hold the left third to crouch, tap anywhere else to jump.
  const pointers = new Map();
  canvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    ensureAudio();
    if (state === 'entry') { nameInput.focus(); return; }
    if (state !== 'playing') return;
    const r = canvas.getBoundingClientRect();
    const zone = (e.clientX - r.left) / r.width < 0.33 ? 'down' : 'jump';
    pointers.set(e.pointerId, zone);
    if (zone === 'down') input.down = true; else onJumpDown();
  });
  const releasePointer = e => {
    const zone = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    if (zone === 'down') input.down = [...pointers.values()].includes('down');
    if (zone === 'jump') input.jumpHeld = [...pointers.values()].includes('jump');
  };
  addEventListener('pointerup', releasePointer);
  addEventListener('pointercancel', releasePointer);
  addEventListener('blur', () => { input.down = false; input.jumpHeld = false; pointers.clear(); });

  // ---------------------------------------------------------------------------
  // Colours (day ↔ night blend)
  // ---------------------------------------------------------------------------
  const hexRGB = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  function mix(a, b, t) {
    const A = hexRGB(a), B = hexRGB(b);
    return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`;
  }
  function mixA(a, b, t, alpha) {
    const A = hexRGB(a), B = hexRGB(b);
    return `rgba(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')},${alpha})`;
  }
  let P = {};
  function updatePalette() {
    P = {};
    for (const k of Object.keys(DAY)) P[k] = mix(DAY[k], NIGHT[k], world.night);
  }

  // ---------------------------------------------------------------------------
  // Drawing
  // ---------------------------------------------------------------------------
  function text(str, x, y, size, align = 'left', color = P.ink, weight = 'bold') {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }

  // Night: shade the background art, then stars and a moon.
  function drawNight(t) {
    if (world.night <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = world.night;
    ctx.fillStyle = NIGHT_SHADE;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fffbe8';
    for (const s of stars) {
      const x = (((s.x - world.dist * 0.02) % W) + W) % W;
      ctx.globalAlpha = world.night * (0.55 + 0.45 * Math.sin(t * 2 + s.p));
      ctx.fillRect(x, s.y, s.r, s.r);
    }
    ctx.globalAlpha = world.night;
    const mx = W * 0.8, my = GROUND * 0.22;
    const moon = art('moon');
    if (moon) ctx.drawImage(moon, mx - 20, my - 20, 40, 40);
    else {
      // crescent = the moon disc minus an offset disc
      ctx.beginPath(); ctx.arc(mx, my, 18, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = '#f7f1d4';
      ctx.beginPath(); ctx.rect(mx - 20, my - 20, 40, 40); ctx.arc(mx + 8, my - 5, 15, 0, Math.PI * 2);
      ctx.fill('evenodd');
    }
    ctx.restore();
  }

  // Draw one layer image with optional source crop, rotated about a pivot (all in layer-file px).
  function layer(img, rot = 0, pivot = null, src = null) {
    ctx.save();
    if (rot && pivot) {
      ctx.translate(pivot[0], pivot[1]);
      ctx.rotate(rot * Math.PI / 180);
      ctx.translate(-pivot[0], -pivot[1]);
    }
    if (src) ctx.drawImage(img, src[0], src[1], src[2], src[3], src[0], src[1], src[2], src[3]);
    else ctx.drawImage(img, 0, 0);
    ctx.restore();
  }

  // Junie, in stage px. The feet centre sits on groundY.
  function drawJunie(shakeX, shakeY) {
    const L = junieLayers;
    const ready = junieLayersOk === PC.layers.length;
    if (!ready && !junieFallback) return;

    const running = state === 'playing' && player.onGround;
    const bob = running ? -PC.bob * Math.abs(Math.sin(anim.step)) : 0;
    let sx = 1, sy = 1;
    if (!player.onGround) {
      const up = clamp(player.vy / CFG.jumpV, 0, 1);
      sy += PC.jumpStretch * up; sx -= PC.jumpStretch * 0.5 * up;
    }
    sy -= PC.landSquash * anim.squash; sx += PC.landSquash * anim.squash;
    if (player.crouch) { sx *= PC.crouch.scaleX; sy *= PC.crouch.scaleY; }

    const feetX = Math.round(PC.x + shakeX);
    const feetY = Math.round(JC.groundY - player.y * K + bob + shakeY);

    ctx.save();
    ctx.setTransform(base, 0, 0, base, 0, 0);
    ctx.translate(feetX, feetY);
    ctx.scale(sx * PLAYER_SCALE, sy * PLAYER_SCALE);
    ctx.translate(-FEET[0], -FEET[1]);

    if (!ready || junieLayersFailed) {
      ctx.drawImage(junieFallback, 0, 0);
      ctx.restore();
      return;
    }
    const split = PC.earSplitX;
    const leftSrc = [0, 0, split, L['junie-ears'].height];
    const rightSrc = [split, 0, L['junie-ears'].width - split, L['junie-ears'].height];
    const blinking = player.dead || anim.blinkLeft > 0;

    layer(L['junie-body']);
    // eyes: squash vertically around their centre to blink
    ctx.save();
    if (blinking) {
      ctx.translate(PC.eyeCenter[0], PC.eyeCenter[1]);
      ctx.scale(1, 0.15);
      ctx.translate(-PC.eyeCenter[0], -PC.eyeCenter[1]);
    }
    layer(L['junie-eyes']);
    ctx.restore();
    layer(L['junie-mouth']);
    layer(L['junie-blush']);
    // ears flop outward/inward around their bottom tips; the shine follows exactly
    for (const name of ['junie-ears', 'junie-ear-shine']) {
      layer(L[name], -anim.ear, PC.earPivots[0], leftSrc);
      layer(L[name], anim.ear, PC.earPivots[1], rightSrc);
    }
    ctx.restore();
  }

  function drawLadybug(x, bottom, t) {
    const step = Math.floor(t * 14) % 2;
    const img = art(step ? 'ladybug2' : 'ladybug1', 'ladybug1');
    if (img) { ctx.drawImage(img, x, bottom - 26, 36, 26); return; }
    const w = 36, h = 24;
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const lx = x + 8 + i * 10, sh = (i + step) % 2 ? 2 : -2;
      ctx.moveTo(lx, bottom - 4); ctx.lineTo(lx + sh, bottom);
    }
    ctx.stroke();
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.arc(x + 3, bottom - 8, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x + 1, bottom - 10, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = RED;
    ctx.strokeStyle = '#5a1010';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(x + w / 2 + 2, bottom - 3, w / 2 - 1, h - 3, 0, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + w / 2 + 2, bottom - h); ctx.lineTo(x + w / 2 + 2, bottom - 3); ctx.stroke();
    ctx.fillStyle = '#222';
    for (const [sx, sy, r] of [[10, -13, 3], [27, -13, 3], [14, -6, 2.5], [24, -6, 2.5], [17, -19, 2]]) {
      ctx.beginPath(); ctx.arc(x + sx, bottom + sy, r, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawSnail(x, bottom, t) {
    const img = art('snail');
    if (img) { ctx.drawImage(img, x, bottom - 42, 46, 42); return; }
    const stretch = Math.sin(t * 6) * 2;
    ctx.fillStyle = '#f3dfb0';
    ctx.strokeStyle = '#8a6a30';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(x - stretch, bottom - 10, 46 + stretch, 10, 5); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(x - stretch, bottom - 22, 10, 18, 5); ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 2 - stretch, bottom - 21); ctx.lineTo(x - 2 - stretch, bottom - 32);
    ctx.moveTo(x + 7 - stretch, bottom - 21); ctx.lineTo(x + 7 - stretch, bottom - 33);
    ctx.stroke();
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.arc(x - 2 - stretch, bottom - 33, 2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 7 - stretch, bottom - 34, 2, 0, Math.PI * 2); ctx.fill();
    const sx = x + 28, sy = bottom - 22, r = 18;
    ctx.fillStyle = '#e9a23b';
    ctx.strokeStyle = '#7a4a10';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath();
    for (let a = 0; a < Math.PI * 5; a += 0.2) {
      const rr = r * (1 - a / (Math.PI * 5.5));
      const px = sx + Math.cos(a) * rr * 0.85, py = sy + Math.sin(a) * rr * 0.85;
      if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  function drawBee(x, bottom, t) {
    const flap = Math.floor(t * 20) % 2;
    const img = art(flap ? 'bee2' : 'bee1', 'bee1');
    if (img) { ctx.drawImage(img, x, bottom - 24, 40, 24); return; }
    const cy = bottom - 12;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.strokeStyle = '#7a8aa0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(x + 18, cy - 12 + (flap ? 4 : 0), 7, flap ? 4 : 10, flap ? 0.3 : -0.2, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffd23f';
    ctx.strokeStyle = '#4a3a10';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(x + 18, cy, 16, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = '#222';
    ctx.fillRect(x + 14, cy - 12, 5, 24);
    ctx.fillRect(x + 23, cy - 12, 5, 24);
    ctx.restore();
    ctx.stroke();
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.moveTo(x + 34, cy - 2); ctx.lineTo(x + 40, cy); ctx.lineTo(x + 34, cy + 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 7, cy - 2, 2.2, 0, Math.PI * 2); ctx.fill();
  }

  function drawObstacle(o, x) {
    const bottom = GROUND - o.alt;
    if (o.type === 'bug') for (let i = 0; i < o.n; i++) drawLadybug(x + i * 40, bottom, o.t + i * 0.3);
    else if (o.type === 'snail') drawSnail(x, bottom, o.t);
    else if (o.type === 'rider') { drawSnail(x, bottom, o.t); drawLadybug(x + 10, bottom - 36, o.t); }
    else if (o.type === 'bee') drawBee(x, bottom + Math.sin(o.t * 8) * 1.5, o.t);
  }

  const pad = n => String(n).padStart(5, '0');

  function wash(alpha) {
    ctx.fillStyle = mixA(DAY.wash, NIGHT.wash, world.night, alpha);
    ctx.fillRect(0, 0, W, H);
  }

  function render(t) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // One rounded grass offset per frame: the grass layer and every obstacle use it.
    const grassPx = Math.round(scroll.grass);
    Stage.setScroll(scroll.clouds, grassPx);

    if (state === 'title') return;  // the title screen (title.js) owns the stage
    updatePalette();

    const shakeX = world.shake > 0 ? Math.round(rand(-1, 1) * world.shake * K) : 0;
    const shakeY = world.shake > 0 ? Math.round(rand(-1, 1) * world.shake * K) : 0;
    ctx.setTransform(base * K, 0, 0, base * K, shakeX * base, shakeY * base);

    drawNight(t);
    for (const o of world.obstacles) {
      // Same rounding as the grass, so obstacles never drift against the ground.
      const x = (Math.round(o.anchor * K + scroll.grassBase) - grassPx) / K;
      drawObstacle(o, x);
    }
    ctx.fillStyle = P.dust;
    for (const p of world.particles) ctx.fillRect(p.x, p.y, 3, 3);

    drawJunie(shakeX, shakeY);
    ctx.setTransform(base * K, 0, 0, base * K, 0, 0);

    // HUD (left of the fullscreen button)
    if (state === 'playing' || state === 'dying') {
      const flashOn = world.flash > 0 && Math.floor(world.flash * 8) % 2 === 0;
      if (!flashOn) text(pad(world.score), W - 70, 30, 22, 'right');
      text(`HI ${pad(hiScore())}`, W - 160, 30, 22, 'right', P.inkSoft);
    }
    if (muted) text('MUTED', 20, 30, 14, 'left', P.inkSoft);

    if (state === 'entry') {
      const midY = GROUND / 2;
      const blinkOn = Math.floor(t * 2) % 2 === 0;
      wash(0.8);
      const rank = leaderboard.filter(e => e.score >= finalScore).length + 1;
      text('NEW HIGH SCORE!', W / 2, midY - 95, 36, 'center', RED);
      text(`${finalScore} points — rank #${rank}`, W / 2, midY - 58, 18, 'center');
      text('type your name', W / 2, midY - 25, 16, 'center', P.ink, 'normal');
      text(blinkOn ? 'ENTER to save' : '', W / 2, midY + 70, 15, 'center', P.inkSoft, 'normal');
    }
  }

  // ---------------------------------------------------------------------------
  // Public API for title.js / gameover.js. Gameplay stays in this file.
  // ---------------------------------------------------------------------------
  window.JunieRun = {
    getState: () => state,
    play() { ensureAudio(); if (state === 'title') startGame(); },
    restart() { ensureAudio(); if (state === 'gameover') startGame(); },
    toTitle() { if (state === 'gameover') toTitle(); },
    getLeaderboard: () => leaderboard.map(e => ({ name: e.name, score: e.score })),
    getResult: () => ({ score: finalScore, best: hiScore(), rank: newRank }),
  };

  // ---------------------------------------------------------------------------
  // Loop
  // ---------------------------------------------------------------------------
  addEventListener('stage:resize', resize);
  resize();
  resetWorld();
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    tick(dt);
    render(now / 1000);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
