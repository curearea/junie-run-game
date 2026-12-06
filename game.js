(() => {
  'use strict';

  // ---------------------------------------------------------------------------
  // Config
  // ---------------------------------------------------------------------------
  // Gameplay runs in "units": the 2560x1440 stage is 960 x 540 units, so
  // 1 unit = 8/3 stage px. Physics below are in units; art, timing and trap
  // settings are in config.js (window.JUNIE_CONFIG).
  const JC = window.JUNIE_CONFIG;
  const W = 960, H = 540;
  const K = JC.stage.w / W;             // stage px per unit
  const GROUND = JC.groundY / K;        // ground line in units

  const CFG = {
    gravity: 2700,       // units/s^2
    jumpV: 900,          // initial jump velocity (units/s); raised automatically if a trap needs it
    jumpCut: 540,        // velocity clamp when jump is released early (short hop)
    startSpeed: 480,     // units/s
    maxSpeed: 1350,
    accel: 14,           // units/s gained per second survived
    scorePerPx: 0.025,   // normal points per unit run (x the Rainbow Dash multiplier)
  };
  const FONT = '"Courier New", ui-monospace, monospace';
  const DAY = { ink: '#2a3a1a', inkSoft: '#3d5a7a', dust: '#8cc063', wash: '#f4f8ec' };
  const RED = '#e23b3b';
  const T = JC.transitions;

  // ---------------------------------------------------------------------------
  // Canvas: lives inside the 2560x1440 stage, backing store matches the screen
  // ---------------------------------------------------------------------------
  // Two canvases: the game world (below the vignette) and the HUD (above it). See config.depths.
  const canvas = document.getElementById('game');
  const worldCtx = canvas.getContext('2d');
  const hudCanvas = document.createElement('canvas');
  hudCanvas.id = 'hud';
  hudCanvas.setAttribute('aria-hidden', 'true');
  Object.assign(hudCanvas.style, { position: 'absolute', left: '0', top: '0', width: `${JC.stage.w}px`, height: `${JC.stage.h}px`, pointerEvents: 'none', zIndex: JC.depths.hud });
  canvas.after(hudCanvas);
  const hudCtx = hudCanvas.getContext('2d');
  let ctx = worldCtx;   // the drawing helpers draw on whichever canvas is current
  let base = 1;  // device px per stage px

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    for (const c of [canvas, hudCanvas]) {
      c.width = Math.max(1, Math.round(JC.stage.w * Stage.scale * dpr));
      c.height = Math.max(1, Math.round(JC.stage.h * Stage.scale * dpr));
      c.getContext('2d').imageSmoothingEnabled = false;
    }
    base = canvas.width / JC.stage.w;
  }

  // ---------------------------------------------------------------------------
  // Art (all preloaded by preload.js)
  // ---------------------------------------------------------------------------
  const OB = JC.obstacles;
  const obImg = name => Assets.img(`ob:${name}`);

  const PC = JC.player;
  const PLAYER_SCALE = Math.max(1, Math.round(PC.scale * 8)) / 8;  // snap to a multiple of 1/8
  const junieImg = name => Assets.img(`player:${name}`);

  // ---------------------------------------------------------------------------
  // Junie's size, hitbox and trap placement (all derived from her full height)
  // ---------------------------------------------------------------------------
  const [bx1, , bx2, by2] = PC.bodyBox;
  const FEET = [(bx1 + bx2) / 2, by2];                         // feet centre in layer-file px
  const FULL_H = (by2 - PC.earTopY) * PLAYER_SCALE / K;        // ear tips to feet, in units
  const bodyW = (bx2 - bx1) * PLAYER_SCALE / K;
  const HS = PC.hitbox;
  // Body width, full height (ears included), shrunk on every side. Heights are measured up from the feet.
  const HB = {
    left: PC.x / K - bodyW / 2 + bodyW * HS.shrinkX,
    width: bodyW * (1 - 2 * HS.shrinkX),
    top: FULL_H * (1 - HS.shrinkY),
    bottom: FULL_H * HS.shrinkY,
  };

  // Crouching: same width, from the crouched art's top (crouch.box) to the feet, shrunk the same way.
  const PCC = PC.crouch;
  const CROUCH_H = (PCC.box[3] - PCC.box[1]) * PLAYER_SCALE / K;   // crouchHeight, in units
  const HB_CROUCH = { top: CROUCH_H * (1 - HS.shrinkY), bottom: CROUCH_H * HS.shrinkY };

  const TR = JC.traps;
  // Obstacles are drawn at Junie's scale: units per image px.
  const OS = PLAYER_SCALE / K;
  // An obstacle's hitboxes (image px, shrunk by OB.shrink) relative to its sprite, in units:
  // { x from the sprite's left, up = height of the box top above the sprite bottom, down = height of its bottom, w }.
  function hitShapes(def) {
    const [, ih] = def.size;
    return def.boxes.map(([x1, y1, x2, y2]) => {
      const sx = (x2 - x1) * OB.shrink / 2, sy = (y2 - y1) * OB.shrink / 2;
      return { x: (x1 + sx) * OS, w: (x2 - x1 - 2 * sx) * OS, up: (ih - y1 - sy) * OS, down: (ih - y2 + sy) * OS };
    });
  }
  const SHAPES = { ladybug: hitShapes(OB.ladybug), rolypoly: hitShapes(OB.rolypoly), snail: hitShapes(OB.snail), bee: hitShapes(OB.bee) };
  // Bees are avoided by crouching. The bottom of a bee's hitbox sits between the crouching top plus a
  // margin and a bit below the standing hitbox top, so standing gets hit and crouching passes.
  const BEE_LOWEST = CROUCH_H * (1 + TR.crouchMargin);
  const BEE_HIGHEST = HB.top - FULL_H * TR.standOverlap;
  const ALT = {
    beeLow: BEE_LOWEST,
    beeMid: (BEE_LOWEST + BEE_HIGHEST) / 2,
    beeHigh: BEE_HIGHEST,
  };
  if (BEE_LOWEST > BEE_HIGHEST) console.warn('Junie Run: no room for bees between crouching and standing Junie; lower traps.crouchMargin / standOverlap.');

  // The tallest ground hitbox (the snail's shell): a full jump must clear it with margin.
  const TALLEST_GROUND_TRAP = Math.max(...['ladybug', 'rolypoly', 'snail'].flatMap(k => SHAPES[k].map(b => b.up)));
  {
    // Make sure a full jump lifts the hitbox's feet over the tallest ground trap with margin.
    const need = TALLEST_GROUND_TRAP + FULL_H * TR.jumpMargin + HB.bottom;
    const apex = CFG.jumpV * CFG.jumpV / (2 * CFG.gravity);
    if (apex < need) CFG.jumpV = Math.ceil(Math.sqrt(2 * CFG.gravity * need));
  }

  // ---------------------------------------------------------------------------
  // RAINBOW DASH: a timed phase with coins, a score multiplier, a scenery change (stage.js), an aura and a
  // rainbow trail behind Junie. Settings: config.js -> rainbowDash.
  // ---------------------------------------------------------------------------
  const RD = JC.rainbowDash, RM = RD.multiplier, RC = RD.coins, RT = RD.trail;
  // mult: score multiplier; hold: seconds the multiplier waits after the dash before counting down;
  // aura / trailA: fades (0-1); trailGrow: the rainbow's length (0 = tucked behind Junie, 1 = full);
  // clock: running time used for the trail's wave and history.
  const dash = { active: false, left: 0, hold: 0, mult: 1, pulse: 0, aura: 0, trailA: 0, trailGrow: 0, clock: 0 };
  let dashTweens = [];
  const track = tw => { dashTweens.push(tw); return tw; };
  const trailHist = [];   // { c: clock, y: stage px offset of the feet from groundY, crouch }
  const RAINBOW = ['#ff4d4d', '#ff9f1c', '#ffd60a', '#4cd964', '#3ec7e8', '#9b6dff'];
  const fmtMult = m => m.toFixed(1);   // one decimal: x2.3

  // "RAINBOW CLOUD 9!" banner: white pixel letters with a Cloud9-blue outline, and a small rainbow underline.
  const bannerEl = document.createElement('div');
  bannerEl.className = 'dash-banner';
  bannerEl.hidden = true;
  bannerEl.style.top = `${RD.banner.top}px`;
  bannerEl.style.zIndex = JC.depths.banner;   // with the game world: under the vignette
  {
    const Bn = RD.banner;
    const text = document.createElement('div');
    text.style.display = 'flex';
    [...Bn.text].forEach(ch => {
      const c = PixelFont.make(ch, { px: Bn.px, color: Bn.color, outline: Bn.outline });
      c.style.marginRight = `${-Bn.px}px`;   // outlines overlap: letters keep the font's spacing
      text.appendChild(c);
    });
    const line = document.createElement('div');   // rainbow underline: 6 hard-edged stripes
    const stripe = 100 / RAINBOW.length;
    Object.assign(line.style, {
      height: `${Bn.px * Bn.underline}px`, margin: `${Bn.px}px ${Bn.px * 6}px 0`,
      backgroundImage: `linear-gradient(90deg, ${RAINBOW.map((c, i) => `${c} ${i * stripe}% ${(i + 1) * stripe}%`).join(', ')})`,
      boxShadow: `0 0 0 ${Bn.px}px ${Bn.outline}`,
    });
    bannerEl.style.flexDirection = 'column';
    bannerEl.append(text, line);
  }
  document.getElementById('stage').appendChild(bannerEl);
  const bannerS = { s: 0, a: 0 };
  const drawBanner = () => {
    bannerEl.style.opacity = bannerS.a;
    bannerEl.style.transform = `translateX(-50%) scale(${bannerS.s})`;
    bannerEl.hidden = bannerS.a <= 0.001;
  };
  function showBanner() {
    const Bn = RD.banner;
    Object.assign(bannerS, { s: 0.2, a: 1 });
    drawBanner();
    track(gsap.timeline({ onUpdate: drawBanner, onComplete: drawBanner })
      .to(bannerS, { s: 1, duration: Bn.in, ease: Bn.ease })
      .to(bannerS, { a: 0, duration: Bn.out, ease: 'sine.in' }, `+=${Bn.hold}`));
  }

  function startDash() {
    if (state !== 'playing' || dash.active) return;
    killDashTweens();
    Object.assign(dash, { active: true, left: RD.duration, hold: 0, trailA: 1 });
    dash.mult = Math.max(dash.mult, RM.multiplierStart);
    dash.pulse = 1;
    track(gsap.to(dash, { trailGrow: 1, duration: RT.grow, ease: 'power2.out' }));   // grows out from behind her
    track(gsap.to(dash, { aura: 1, duration: AU.fadeIn, ease: 'sine.out' }));   // aura fades in as the wipe begins
    // The scenery wipes to rainbow; the banner pops in as the wipe finishes.
    Stage.rainbowScenery('in', () => { if (dash.active && !player.dead) showBanner(); });
    sfx.point();
  }

  // Normal end: trail shrinks, aura fades, the scenery wipes back, the multiplier holds, then counts down.
  function endDash() {
    dash.active = false;
    dash.hold = RM.multiplierHoldTime;
    track(gsap.to(dash, { trailGrow: 0, duration: RT.shrink, ease: 'power2.in', onComplete: () => { dash.trailA = 0; } }));   // shrinks back behind her
    track(gsap.to(dash, { aura: 0, duration: AU.fadeOut, ease: 'sine.in' }));
    Stage.rainbowScenery('out');
  }

  function updateDash(dt) {
    dash.pulse = Math.max(0, dash.pulse - dt / RM.pulse);
    if (dash.active) {
      dash.left -= dt;
      if (dash.left <= 0) endDash();
    } else if (dash.hold > 0) {
      dash.hold -= dt;
      if (dash.hold <= 0) { dash.hold = 0; track(gsap.to(dash, { mult: 1, duration: RM.countDown, ease: 'power1.inOut' })); }
    }
  }

  function collectCoin() {
    world.coins++;
    gsap.killTweensOf(dash, 'mult');               // a coin during the count-down stops it...
    if (!dash.active && dash.mult > 1) dash.hold = RM.multiplierHoldTime;   // ...and the hold starts again
    dash.mult = Math.min(RM.multiplierMax, Math.max(1, dash.mult) + RM.multiplierPerCoin);
    dash.pulse = 1;
    beep(1320, 0.06, 'square', 0.04);
  }

  // Death: coins go, the aura switches off, the trail stops (its history freezes) and fades.
  // The scenery switches back to normal when the game over panel appears (see tick).
  function dashOnDeath() {
    killDashTweens();
    dash.active = false;
    dash.hold = 0;
    world.coinItems = [];
    Object.assign(bannerS, { a: 0 }); drawBanner();
    track(gsap.to(dash, { trailA: 0, duration: RT.fadeOut, ease: 'sine.out' }));
    dash.aura = 0;
    auraSparkles.length = 0;
  }

  function killDashTweens() {
    dashTweens.forEach(tw => tw.kill());
    dashTweens = [];
    gsap.killTweensOf([dash, bannerS]);
  }

  // Restart / title / new run: everything back to normal, multiplier x1.
  function resetDash() {
    killDashTweens();
    Object.assign(dash, { active: false, left: 0, hold: 0, mult: 1, pulse: 0, aura: 0, trailA: 0, trailGrow: 0, clock: 0 });
    auraSparkles.length = 0;
    Stage.rainbowScenery('off');   // always normal scenery on RESTART / TITLE / a new run
    trailHist.length = 0;
    Object.assign(bannerS, { s: 0, a: 0 });
    drawBanner();
  }

  // ---- coins ------------------------------------------------------------------
  // Placeholder: 12x12 art-pixel gold coin (outline, shade, highlight), used if assets/fx/coin.png is missing.
  const COIN_ART = [
    '....oooo....',
    '..oohhyyoo..',
    '.ohhyyyyyso.',
    '.ohyyyyyyso.',
    'ohyyyddyyyso',
    'ohyyyddyyyso',
    'oyyyyddyyyso',
    'oyyyyddyyyso',
    '.oyyyyyyyso.',
    '.oyyyyyysso.',
    '..oossssoo..',
    '....oooo....',
  ];
  const COIN_COLORS = { o: '#6b3e00', h: '#fff3a0', y: '#ffcc33', s: '#e0961a', d: '#d98a10' };
  const coinPlaceholder = (() => {
    const c = document.createElement('canvas');
    c.width = 12; c.height = 12;
    const g = c.getContext('2d');
    COIN_ART.forEach((row, y) => [...row].forEach((ch, x) => {
      if (COIN_COLORS[ch]) { g.fillStyle = COIN_COLORS[ch]; g.fillRect(x, y, 1, 1); }
    }));
    return c;
  })();
  // RAINBOW CLOUD 9 coin: Cloud9-blue rim, white centre, a pixel "9" (colours in config.rainbowDash.coins.c9)
  const COIN_C9_ART = [
    '....oooo....',
    '..oorrrroo..',
    '.orrwwwwrro.',
    '.orwwnnnwro.',
    'orwwwnwnwwro',
    'orwwwnnnwwro',
    'orwwwwwnwwro',
    'orwwwnnnwwro',
    '.orwwwwwwro.',
    '.orrwwwwrro.',
    '..oorrrroo..',
    '....oooo....',
  ];
  const coinC9Placeholder = (() => {
    const C9 = RC.c9, cols = { o: C9.outline, r: C9.rim, w: C9.center, n: C9.nine };
    const c = document.createElement('canvas');
    c.width = 12; c.height = 12;
    const g = c.getContext('2d');
    COIN_C9_ART.forEach((row, y) => [...row].forEach((ch, x) => { if (cols[ch]) { g.fillStyle = cols[ch]; g.fillRect(x, y, 1, 1); } }));
    return c;
  })();
  // Coins made during the mode (c.c9) use the Cloud 9 coin; the rest stay gold.
  const coinImg = (c9 = dash.active) => c9 ? (Assets.img('fx:coinC9') || coinC9Placeholder) : (Assets.img('fx:coin') || coinPlaceholder);
  // Coin size in stage px: coin.png is 8x art, the placeholders are 1x (so x8).
  const coinPx = (img = coinImg()) => { const k = img === coinPlaceholder || img === coinC9Placeholder ? 8 : 1; return [img.width * k * RC.scale, img.height * k * RC.scale]; };
  const COIN_U = () => coinPx()[0] / K;   // coin width in units

  // c.x = left edge in units (moves like an obstacle), c.alt = height of the coin's centre above the ground.
  function addCoin(x, alt) {
    world.coinItems.push({ x, anchor: x + world.dist, alt, t: Math.random() * 6, pop: -1, c9: dash.active });
  }
  function coinBox(c) {
    const s = COIN_U(), p = s * RC.pickup;
    const cx = c.x + s / 2, cy = GROUND - c.alt;
    return { x: cx - p / 2, y: cy - p / 2, w: p, h: p };
  }
  const randInt = ([a, b]) => a + Math.floor(Math.random() * (b - a + 1));
  const BODY_MID = (HB.top + HB.bottom) / 2;          // height of the hitbox centre above the feet
  const APEX = CFG.jumpV * CFG.jumpV / (2 * CFG.gravity);

  // Coins that come with an obstacle during the dash, placed on the path that avoids it.
  // Returns [{ x: left edge, alt: centre height }] for an obstacle at o.x, at this speed.
  function coinPositions(o, kind, speed, n) {
    const s = COIN_U(), out = [];
    if (isFlying(kind)) {
      // a low row under the bee, at crouch height: collected by crouching
      const cx = o.x + o.w / 2, alt = CROUCH_H * 0.45;
      for (let i = 0; i < n; i++) out.push({ x: cx + (i - (n - 1) / 2) * RC.rowSpacing - s / 2, alt });
      return out;
    }
    // an arc over a ground trap along the real jump curve, for a jump centred on the trap.
    // A coin at offset (u - 0.5) * D from the trap centre meets Junie u x airtime into the jump.
    const T = AIRTIME, D = speed * T, cx = o.x + o.w / 2;
    for (let i = 0; i < n; i++) {
      const u = 0.12 + 0.76 * (n === 1 ? 0.5 : i / (n - 1));
      const tau = u * T;
      const height = CFG.jumpV * tau - CFG.gravity * tau * tau / 2;
      out.push({ x: cx + (u - 0.5) * D - s / 2, alt: height + BODY_MID });
    }
    return out;
  }
  function coinsFor(o, kind) {
    const n = randInt(isFlying(kind) ? RC.row : RC.arc);
    for (const c of coinPositions(o, kind, world.speed, n)) addCoin(c.x, c.alt);
  }
  // Space an obstacle and its coins need on each side (units from its centre).
  const reach = (o, kind) => isFlying(kind) ? o.w / 2 + RC.rowSpacing * 3 : world.speed * AIRTIME / 2 + 20;
  // A bonus line at jump height in the gap before the next obstacle, if a whole jump fits there.
  function bonusLine(o, kind, gap, nextKind) {
    if (Math.random() > RC.bonusChance) return;
    const next = makeObstacle(nextKind);
    const from = o.x + o.w / 2 + reach(o, kind);
    const to = o.x + gap + next.w / 2 - reach(next, nextKind);
    const n = randInt(RC.bonusLine), lineW = (n - 1) * RC.rowSpacing;
    const D = world.speed * AIRTIME;
    if (to - from < D + lineW) return;   // no room for a clean jump
    const mid = (from + to) / 2, alt = APEX * 0.8 + BODY_MID, s = COIN_U();
    for (let i = 0; i < n; i++) addCoin(mid + (i - (n - 1) / 2) * RC.rowSpacing - s / 2, alt);
  }

  function drawCoins(grassPx, shakeX, shakeY, alpha) {
    if (!world.coinItems.length) return;
    ctx.save();
    ctx.setTransform(base, 0, 0, base, shakeX * base, shakeY * base);
    for (const c of world.coinItems) {
      const img = coinImg(c.c9);
      const [cw, ch] = coinPx(img);
      // same rounding as the grass and obstacles, so coins never drift against the ground
      const left = Math.round(c.anchor * K + scroll.grassBase) - grassPx;
      const cx = left + cw / 2;
      const cy = (GROUND - c.alt + Math.sin(c.t * RC.bobSpeed) * RC.bob) * K + fx.junieY;
      if (c.pop >= 0) {
        const k = Math.min(1, c.pop / RC.pop);
        if (k < 1) {   // pop: scale up + fade
          ctx.globalAlpha = alpha * (1 - k);
          const w = Math.round(cw * (1 + 0.6 * k)), h = Math.round(ch * (1 + 0.6 * k));
          ctx.drawImage(img, Math.round(cx - w / 2), Math.round(cy - h / 2), w, h);
        }
        // small "+" sparkle drifting up
        const sk = Math.min(1, c.pop / (RC.pop * 2)), p = 4;
        ctx.globalAlpha = alpha * (1 - sk);
        ctx.fillStyle = '#fff7b0';
        const sx = Math.round(cx), sy = Math.round(cy - ch * 0.6 - 30 * sk);
        ctx.fillRect(sx - p / 2, sy - p * 2.5, p, p * 5);
        ctx.fillRect(sx - p * 2.5, sy - p / 2, p * 5, p);
        continue;
      }
      // fake 3D spin: squash on X
      const spin = Math.max(0.15, Math.abs(Math.cos(c.t * RC.spin)));
      const w = Math.max(4, Math.round(cw * spin / 4) * 4), h = Math.round(ch);
      ctx.globalAlpha = alpha;
      ctx.drawImage(img, Math.round(cx - w / 2), Math.round(cy - h / 2), w, h);
    }
    ctx.restore();
  }

  // ---- trail ------------------------------------------------------------------
  const junieBobPx = () => {
    const crouched = player.crouch && !player.dead;
    const running = isRunState(state) && player.onGround;
    return running ? -(crouched ? PCC.bob : PC.bob) * Math.abs(Math.sin(anim.step)) : 0;
  };
  // Record where Junie's feet are (while she's alive and running), so the trail can follow her past.
  function recordTrail(dt) {
    dash.clock += dt;
    trailHist.push({ c: dash.clock, y: -player.y * K + junieBobPx(), crouch: player.crouch });
    while (trailHist.length > 2 && dash.clock - trailHist[0].c > 3) trailHist.shift();
  }
  function trailAt(c) {
    if (!trailHist.length) return { y: -player.y * K, crouch: player.crouch };
    if (c <= trailHist[0].c) return trailHist[0];
    for (let i = trailHist.length - 1; i > 0; i--) {
      const a = trailHist[i - 1], b = trailHist[i];
      if (a.c <= c) {
        const k = b.c > a.c ? (c - a.c) / (b.c - a.c) : 1;
        return { y: a.y + (b.y - a.y) * k, crouch: k < 0.5 ? a.crouch : b.crouch };
      }
    }
    return trailHist[trailHist.length - 1];
  }
  // ONE rainbow, attached behind Junie, drawn as 1-art-pixel vertical strips. Each strip rides a wave
  // travelling from the attached right end (still) to the loose left end (amplitude up to wave.amp),
  // snapped to whole art pixels. The loose end also uses Junie's height from a moment ago (lag), so
  // it bends up when she jumps and swings down when she lands.
  function drawTrail(shakeX, shakeY) {
    const img = Assets.img('fx:trail');
    const a = dash.trailA * fx.junieAlpha;
    if (!img || a <= 0.01 || dash.trailGrow <= 0.01) return;
    const S = PLAYER_SCALE, Wv = RT.wave, St = RT.stretch;
    const src = RT.stripArtPx;                       // strip width in the image
    const N = Math.floor(img.width / src);
    const artPx = src * S;                           // one art pixel in stage px
    // streaming: length gently breathes 1 -> stretch.scale -> 1 (yoyo), times the grow/shrink
    const breathe = 1 + (St.scale - 1) * (0.5 - 0.5 * Math.cos(Math.PI * dash.clock / St.duration));
    const sx = dash.trailGrow * breathe;
    const right = PC.x + fx.junieX + shakeX + (RT.at[0] + img.width - FEET[0]) * S;   // attached end (stage px)
    const speed = 2 * Math.PI / Wv.cycle, k = Wv.waves * 2 * Math.PI / N;
    const h = Math.round(img.height * S);
    ctx.save();
    ctx.setTransform(base, 0, 0, base, 0, 0);
    ctx.globalAlpha = a;
    for (let i = 0; i < N; i++) {
      const j = N - 1 - i;                           // 0 at the attached end
      const d = j / (N - 1);                         // 0 attached ... 1 loose tip
      const off = Math.round(Wv.amp * Math.pow(d, Wv.ampCurve) * Math.sin(dash.clock * speed - j * k));   // whole art px
      const p = trailAt(dash.clock - RT.lag * d);
      const yArt = RT.at[1] + (p.crouch ? RT.crouchDropY : 0) + off * src;
      const y = Math.round(JC.groundY + p.y + fx.junieY + shakeY + (yArt - FEET[1]) * S);
      const x0 = Math.round(right - (N - i) * artPx * sx), x1 = Math.round(right - (N - i - 1) * artPx * sx);
      if (x1 > x0) ctx.drawImage(img, i * src, 0, src, img.height, x0, y, x1 - x0, h);
    }
    ctx.restore();
  }

  // ---- aura: a pixel outline around Junie ------------------------------------------
  // For each Junie image, the silhouette (on the 8 px art grid) is grown by `thickness` (inner) and
  // `thickness + ring` (outer ring) art pixels with square steps, once, in each rainbow colour.
  // Each aura is drawn behind its own part with the part's exact transform, so it follows every pose.
  const AU = RD.aura;
  const AURA_PAD = AU.thickness + AU.ring;   // grid margin so the grown shape never gets cut off
  const auraArt = {};                        // image name -> { inner: [canvas per colour], outer: [...], ring: [[gx, gy]] }
  function dilate(g, gw, gh, n) {
    const tmp = new Uint8Array(gw * gh), out = new Uint8Array(gw * gh);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {   // horizontal pass
      let on = 0;
      for (let k = -n; k <= n && !on; k++) { const xx = x + k; if (xx >= 0 && xx < gw && g[y * gw + xx]) on = 1; }
      tmp[y * gw + x] = on;
    }
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {   // vertical pass (square kernel overall)
      let on = 0;
      for (let k = -n; k <= n && !on; k++) { const yy = y + k; if (yy >= 0 && yy < gh && tmp[yy * gw + x]) on = 1; }
      out[y * gw + x] = on;
    }
    return out;
  }
  function buildAura(name) {
    const img = junieImg(name);
    if (!img || auraArt[name]) return;
    try {
      const cols = Math.ceil(img.width / 8), rows = Math.ceil(img.height / 8);
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, img.width, img.height).data;
      const gw = cols + AURA_PAD * 2, gh = rows + AURA_PAD * 2;
      const base0 = new Uint8Array(gw * gh);
      for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
        if (d[(y * img.width + x) * 4 + 3]) base0[((y >> 3) + AURA_PAD) * gw + (x >> 3) + AURA_PAD] = 1;
      }
      const inner = dilate(base0, gw, gh, AU.thickness), outer = dilate(base0, gw, gh, AURA_PAD);
      const paint = (mask, color) => {
        const cv = document.createElement('canvas');
        cv.width = gw; cv.height = gh;
        const cg = cv.getContext('2d');
        cg.fillStyle = color;
        for (let i = 0; i < mask.length; i++) if (mask[i]) cg.fillRect(i % gw, (i / gw) | 0, 1, 1);
        return cv;
      };
      const ring = [];
      for (let i = 0; i < outer.length; i++) if (outer[i] && !inner[i]) ring.push([i % gw, (i / gw) | 0]);
      auraArt[name] = { inner: AU.colors.map(col => paint(inner, col)), outer: paint(outer, AU.ringColor), ring, gw, gh, imgW: img.width };
    } catch { /* pixels unreadable (file://): no aura */ }
  }
  Assets.ready.then(() => {
    for (const n of ['junie-body', 'junie-ears', 'junie-ear-shine', ...Object.values(PCC.pieces)]) buildAura(n);
  });

  // The ring is drawn at full strength on its own canvas first, then laid down at the pulse opacity,
  // so parts that overlap don't make it brighter where they meet.
  const auraRingCanvas = document.createElement('canvas');
  const auraRingCtx = auraRingCanvas.getContext('2d');
  const auraSparkles = [];   // { x, y (image px in Junie's frame), t, pose }
  let auraSparkleIn = 0;

  // One aura image drawn the way layer() draws its part (same pivot, rotation and ear crop).
  function auraLayer(g, cv, art, rot, pivot, src) {
    g.save();
    if (rot && pivot) { g.translate(pivot[0], pivot[1]); g.rotate(rot * Math.PI / 180); g.translate(-pivot[0], -pivot[1]); }
    const pad = AURA_PAD * 8;
    if (!src) g.drawImage(cv, -pad, -pad, cv.width * 8, cv.height * 8);
    else {
      const gx0 = src[0] === 0 ? 0 : AURA_PAD + src[0] / 8;
      const gx1 = src[0] + src[2] >= art.imgW ? cv.width : AURA_PAD + (src[0] + src[2]) / 8;
      g.drawImage(cv, gx0, 0, gx1 - gx0, cv.height, gx0 * 8 - pad, -pad, (gx1 - gx0) * 8, cv.height * 8);
    }
    g.restore();
  }
  // parts: [[imageName, rot, pivot, src], ...] in Junie's current pose. Called inside drawJunie's transform.
  function drawAura(parts, pose, dt) {
    const a = dash.aura;
    if (a <= 0.01 || player.dead) return;
    const ci = Math.floor(dash.clock / (AU.cycle / AU.colors.length)) % AU.colors.length;   // solid colour steps
    const pulse = 0.5 - 0.5 * Math.cos(Math.PI * dash.clock / AU.pulse);
    const ringA = AU.ringAlpha[0] + (AU.ringAlpha[1] - AU.ringAlpha[0]) * pulse;
    const baseA = ctx.globalAlpha;
    // outer ring (back)
    if (auraRingCanvas.width !== canvas.width || auraRingCanvas.height !== canvas.height) {
      auraRingCanvas.width = canvas.width; auraRingCanvas.height = canvas.height;
      auraRingCtx.imageSmoothingEnabled = false;
    }
    auraRingCtx.setTransform(1, 0, 0, 1, 0, 0);
    auraRingCtx.clearRect(0, 0, auraRingCanvas.width, auraRingCanvas.height);
    auraRingCtx.setTransform(ctx.getTransform());
    for (const [name, rot, pivot, src] of parts) { const art = auraArt[name]; if (art) auraLayer(auraRingCtx, art.outer, art, rot, pivot, src); }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = baseA * a * ringA;
    ctx.drawImage(auraRingCanvas, 0, 0);
    ctx.restore();
    // solid aura (in front of the ring, behind Junie)
    ctx.save();
    ctx.globalAlpha = baseA * a;
    for (const [name, rot, pivot, src] of parts) { const art = auraArt[name]; if (art) auraLayer(ctx, art.inner[ci], art, rot, pivot, src); }
    // little 4-point sparkles popping on the aura's edge (body ring cells), fading out
    const S = AU.sparkles, bodyArt = auraArt[parts[0][0]];
    if ((auraSparkleIn -= dt) <= 0 && bodyArt && bodyArt.ring.length) {
      auraSparkleIn = S.every[0] + Math.random() * (S.every[1] - S.every[0]);
      const [gx, gy] = bodyArt.ring[Math.floor(Math.random() * bodyArt.ring.length)];
      auraSparkles.push({ x: (gx - AURA_PAD) * 8, y: (gy - AURA_PAD) * 8, t: 0, pose });
    }
    ctx.fillStyle = S.color;
    for (const sp of auraSparkles) {
      sp.t += dt;
      if (sp.pose !== pose) continue;
      ctx.globalAlpha = baseA * a * Math.max(0, 1 - sp.t / S.life);
      ctx.fillRect(sp.x - 8, sp.y - 8 + 8, 24, 8);   // 3x3 art-pixel "+" (8 image px per art pixel)
      ctx.fillRect(sp.x, sp.y - 8, 8, 24);
    }
    for (let i = auraSparkles.length - 1; i >= 0; i--) if (auraSparkles[i].t >= S.life) auraSparkles.splice(i, 1);
    ctx.restore();
  }

  // ---- HUD: coins and multiplier under the score ---------------------------------
  function drawDashHud() {
    ctx.save();
    ctx.setTransform(base, 0, 0, base, 0, 0);
    const right = Math.round((W - 70) * K);
    // coin icon + count
    const img = coinImg();
    const iconW = 36, iconH = 36;
    ctx.font = `bold ${Math.round(18 * K)}px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = Stage.rainbowSceneryOn() ? RD.hudInk[0] : P.ink;
    const cy = Math.round(62 * K);
    const countText = String(world.coins);
    ctx.fillText(countText, right, cy);
    const tw = ctx.measureText(countText).width;
    ctx.drawImage(img, Math.round(right - tw - 16 - iconW), Math.round(cy - iconH / 2), iconW, iconH);
    // multiplier, rainbow letters, pulsing when it goes up; hidden at x1
    if (dash.mult >= 1.05) {   // hidden at x1.0
      const str = `x${fmtMult(dash.mult)}`;
      const size = Math.round(22 * K * (1 + 0.35 * dash.pulse));
      ctx.font = `bold ${size}px ${FONT}`;
      ctx.textAlign = 'left';
      const my = Math.round(92 * K);
      const widths = [...str].map(ch => ctx.measureText(ch).width);
      let x = right - widths.reduce((s2, w) => s2 + w, 0);
      const shift = Math.floor(dash.clock * 8);
      [...str].forEach((ch, i) => {
        ctx.lineWidth = 6; ctx.strokeStyle = '#111'; ctx.strokeText(ch, Math.round(x), my);
        ctx.fillStyle = RAINBOW[(i + shift) % RAINBOW.length];
        ctx.fillText(ch, Math.round(x), my);
        x += widths[i];
      });
      // shrinking bar while the multiplier holds after the dash
      if (!dash.active && dash.hold > 0) {
        const bw = Math.round(64 * K), bh = 12;
        const fill = Math.round(bw * dash.hold / RM.multiplierHoldTime);
        const bx = right - bw, by = Math.round(my + 20 * K);
        ctx.fillStyle = '#111';
        ctx.fillRect(bx - 4, by - 4, bw + 8, bh + 8);
        ctx.fillStyle = RAINBOW[Math.floor(dash.clock * 8) % RAINBOW.length];
        ctx.fillRect(bx, by, fill, bh);
      }
    }
    ctx.restore();
  }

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
  // World
  // ---------------------------------------------------------------------------
  const player = { y: 0, vy: 0, onGround: true, crouch: false, dead: false };
  const anim = {};  // Junie's procedural animation state
  const world = {};
  // Grass scroll (stage px). Locked to the obstacles during a run; otherwise its speed eases to the title speed.
  // The other background layers follow along in stage.js (Stage.updateBackground).
  const GRASS_DEF = JC.background.layers.find(l => l.id === 'grass');
  const scroll = { grass: 0, grassBase: 0, grassSpeed: GRASS_DEF.titleSpeed, groundSpeed: null };
  // Transition values (tweened by GSAP): Junie's offset and alpha, obstacle/HUD alpha, speed ramp.
  const fx = { junieX: 0, junieY: 0, junieAlpha: 1, worldAlpha: 1, hudAlpha: 1, ramp: 1, rampFrom: 0, live: true };
  let fxTl = null;
  let debug = false;
  const dev = { on: false, god: false, hits: 0, paused: false, slow: false };

  const rand = (a, b) => a + Math.random() * (b - a);
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function resetAnim() {
    gsap.killTweensOf(anim);
    Object.assign(anim, { step: 0, ear: 0, squash: 0, droop: 0, crouchFx: 0, earKick: 0, cearL: 0, cearR: 0, cearKick: 0, blinkIn: rand(PC.blink.min, PC.blink.max), blinkLeft: 0 });
  }

  function resetWorld() {
    Object.assign(world, {
      speed: CFG.startSpeed, dist: 0, time: 0, points: 0, score: 0, noSpawn: 0,
      obstacles: [], particles: [], nextGap: 0, shake: 0, flash: 0, milestone: 0,
      coins: 0, coinItems: [], nextDashAt: RD.firstAtScore,
      basePoints: 0,   // points without the multiplier: Rainbow Dash is scheduled on these
    });
    resetDash();
    Object.assign(player, { y: 0, vy: 0, onGround: true, crouch: false, dead: false });
    world.nextKind = null;
    resetAnim();
    scroll.grassBase = scroll.grass;
  }

  // Ground: ladybug / rolypoly / snail by weight (the snail joins later, and less often).
  // Flying: the bee, at three heights (all crouched under). Unlock scores and weights: config.obstacles.spawn.
  function pickObstacle(s) {
    const { weights: Wt, unlock: U } = OB.spawn;
    const pool = [['ladybug', Wt.ladybug], ['rolypoly', Wt.rolypoly]];
    if (s > U.snail) pool.push(['snail', Wt.snail]);
    if (s > U.bee) {
      const heights = s > U.beeHigh ? ['beeLow', 'beeMid', 'beeHigh'] : ['beeLow', 'beeMid'];
      for (const h of heights) pool.push([h, Wt.bee / heights.length]);
    }
    let r = Math.random() * pool.reduce((sum, p) => sum + p[1], 0);
    for (const [type, wgt] of pool) { if ((r -= wgt) <= 0) return type; }
    return 'ladybug';
  }

  // How each trap is avoided:
  //   ladybug / rolypoly / snail        -> jump over
  //   beeLow / beeMid / beeHigh (flying) -> crouch under; standing (or jumping) hits them
  // o.w / o.h: sprite size in units; o.alt: height of the sprite's bottom above the ground.
  function makeObstacle(kind) {
    const flying = kind.startsWith('bee');
    const type = flying ? 'bee' : kind in SHAPES ? kind : 'ladybug';
    const def = OB[type];
    const o = { type, def, shapes: SHAPES[type], w: def.size[0] * OS, h: def.size[1] * OS, alt: 0 };
    // a bee's sprite sits so that its hitbox bottom is at the chosen height
    if (flying) o.alt = ALT[kind] - Math.min(...o.shapes.map(b => b.down));
    return o;
  }

  const isFlying = kind => kind.startsWith('bee');
  const AIRTIME = 2 * CFG.jumpV / CFG.gravity;   // seconds of a full jump (jumpV is final by now)

  // Gap (units) before the next obstacle. Gaps get tighter as the score rises, but stay wide enough to
  // land and jump again. Switching between a ground trap and a bee (either way) always leaves room
  // for a whole jump plus time to switch, so you never have to jump and crouch at the same moment.
  function gapAfter(o, kind, nextKind, speed, score) {
    const d = Math.min(1, score / 1000);
    let gap = speed * rand(lerp(0.85, 0.6, d), lerp(1.4, 1.0, d)) + o.w + 110;
    if (isFlying(kind) !== isFlying(nextKind)) gap = Math.max(gap, speed * (AIRTIME + TR.switchTime) + o.w + HB.width);
    return gap;
  }

  function spawnObstacle(kind = world.nextKind || pickObstacle(world.score)) {
    const o = makeObstacle(kind);
    o.kind = kind;
    o.x = W + 20;
    o.anchor = o.x + world.dist;  // fixed spot on the ground; drawing uses this so obstacles move with the grass
    o.t = Math.random() * 10;
    world.obstacles.push(o);
    world.nextKind = pickObstacle(world.score);   // chosen now so the gap can be fair to it
    world.nextGap = gapAfter(o, kind, world.nextKind, world.speed, world.score);
    if (dash.active) {   // coins on the path that avoids it, plus sometimes a bonus line in the gap
      coinsFor(o, kind);
      bonusLine(o, kind, world.nextGap, world.nextKind);
    }
  }

  function boxAt(y, crouch) {
    const hb = crouch ? HB_CROUCH : HB;
    const feet = GROUND - y;
    return { x: HB.left, y: feet - hb.top, w: HB.width, h: hb.top - hb.bottom };
  }
  const playerBox = () => boxAt(player.y, player.crouch);
  // An obstacle's hitboxes in world units (x = its left edge; defaults to where it is now).
  function obstacleBoxes(o, x = o.x) {
    const bottom = GROUND - o.alt;
    return o.shapes.map(b => ({ x: x + b.x, y: bottom - b.up, w: b.w, h: b.up - b.down }));
  }
  const hitsObstacle = (box, o) => obstacleBoxes(o).some(b => overlap(box, b));
  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  function dust(x, n) {
    for (let i = 0; i < n; i++) {
      world.particles.push({ x, y: GROUND - 2, vx: rand(-120, -20), vy: rand(-90, -20), life: rand(0.25, 0.5) });
    }
  }

  const NO_INPUT = { jumpPressed: false, jumpHeld: false, down: false };

  // Returns 'hit' on collision. During transitions the world moves but nothing spawns or collides.
  function stepWorld(dt, ctl, live) {
    if (live) world.time += dt;
    const runSpeed = Math.min(CFG.maxSpeed, CFG.startSpeed + CFG.accel * world.time);
    world.speed = lerp(fx.rampFrom, runSpeed, fx.ramp);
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
      player.vy -= CFG.gravity * (ctl.down ? PCC.fastFall : 1) * dt;   // crouching mid-air = fast-fall
      player.y += player.vy * dt;
      if (player.y <= 0) {
        player.y = 0; player.vy = 0; player.onGround = true;
        anim.squash = 1;
        dust(HB.left + HB.width / 2, 5);
      }
    }
    const wasCrouched = player.crouch;
    player.crouch = ctl.down && player.onGround;   // lands already crouched if still held
    if (player.crouch !== wasCrouched) crouchChanged(player.crouch);

    // Obstacles (none until the no-spawn window after a start/restart has passed)
    if (live) {
      world.noSpawn = Math.max(0, world.noSpawn - dt);
      if (world.noSpawn <= 0) {
        world.nextGap -= dx;
        if (world.nextGap <= 0) spawnObstacle();
      }
    }
    for (const o of world.obstacles) { o.x -= dx; o.t += dt; }
    world.obstacles = world.obstacles.filter(o => o.x + o.w > -60);

    // Particles
    for (const p of world.particles) { p.x += p.vx * dt - dx * 0.3; p.y += p.vy * dt; p.vy += 300 * dt; p.life -= dt; }
    world.particles = world.particles.filter(p => p.life > 0);
    if (player.onGround && !player.crouch && world.speed > 60 && Math.random() < dt * 8) dust(HB.left, 1);

    // Score (normal points x the multiplier), milestones, Rainbow Dash
    world.points += dx * CFG.scorePerPx * dash.mult;
    world.basePoints += dx * CFG.scorePerPx;
    world.score = Math.floor(world.points);
    const m = Math.floor(world.score / 100);
    if (m > world.milestone) {
      world.milestone = m;
      world.flash = 1;
      sfx.point();
    }
    world.flash = Math.max(0, world.flash - dt);

    // Coins scroll with the ground (same dx as the obstacles)
    for (const c of world.coinItems) { c.x -= dx; c.t += dt; if (c.pop >= 0) c.pop += dt; }
    world.coinItems = world.coinItems.filter(c => c.x > -60 && c.pop < RC.pop * 2);

    if (!live) return null;
    // Scheduled on normal points (no multiplier), counted from where the last dash started, so the
    // extra points a dash earns can never trigger the next one straight away.
    if (!dash.active && world.basePoints >= world.nextDashAt) {
      startDash();
      world.nextDashAt = world.basePoints + RD.everyScore;
    }
    const pb = playerBox();
    for (const c of world.coinItems) if (c.pop < 0 && overlap(pb, coinBox(c))) { c.pop = 0; collectCoin(); }
    for (const o of world.obstacles) if (hitsObstacle(pb, o)) return 'hit';
    return null;
  }

  // Going down: squash, crouch ears start fresh and swing down/back with a bounce.
  // Standing up: stretch, and the standing ears flick up briefly.
  const CE = PCC.ears;
  function crouchChanged(on) {
    anim.crouchFx = on ? 1 : -1;
    if (on) {
      gsap.killTweensOf(anim, 'cearKick');
      Object.assign(anim, { cearL: 0, cearR: 0, cearKick: 0 });
      gsap.timeline()
        .to(anim, { cearKick: CE.enterSwing, duration: CE.enterIn, ease: 'power2.out' })
        .to(anim, { cearKick: 0, duration: CE.enterOut, ease: CE.enterEase });
    } else {
      gsap.killTweensOf(anim, 'earKick');
      anim.earKick = 0;
      gsap.timeline()
        .to(anim, { earKick: -CE.standFlick, duration: CE.flickIn, ease: 'power2.out' })
        .to(anim, { earKick: 0, duration: CE.flickOut, ease: 'sine.out' });
    }
  }

  // Junie's procedural animation: step bob, ear flop, blink, jump stretch, landing squash.
  const isRunState = s => s === 'playing' || s === 'starting' || (s === 'restarting' && fx.live);
  function stepAnim(dt) {
    const running = isRunState(state) && player.onGround;
    // While running in, keep her legs going even though the ground is still speeding up.
    if (running) anim.step += dt * Math.PI * PC.stepsPerSecond * Math.sqrt(Math.max(world.speed, CFG.startSpeed) / CFG.startSpeed);
    anim.squash = Math.max(0, anim.squash - dt / PC.landSquashTime);
    anim.crouchFx = Math.sign(anim.crouchFx) * Math.max(0, Math.abs(anim.crouchFx) - dt / PCC.time);

    let earTarget = 0;
    if (isRunState(state) && !player.onGround) {
      earTarget = PC.earAirFlop * clamp(0.4 + player.vy / CFG.jumpV, -1, 1);
    } else if (running) {
      earTarget = PC.earFlop * Math.sin(2 * anim.step - PC.earLag);
    }
    anim.ear += (earTarget - anim.ear) * Math.min(1, dt * 18);
    // Crouched ears: gentle flop a beat behind the bob, the right one a little behind the left.
    const crouchRun = running && player.crouch;
    const cl = crouchRun ? CE.flop * Math.sin(2 * anim.step - CE.lag) : 0;
    const cr = crouchRun ? CE.flop * Math.sin(2 * anim.step - CE.lag - CE.offset) : 0;
    anim.cearL += (cl - anim.cearL) * Math.min(1, dt * 18);
    anim.cearR += (cr - anim.cearR) * Math.min(1, dt * 18);

    if (player.dead) anim.blinkLeft = 0;  // X eyes: no blinking
    else if (anim.blinkLeft > 0) anim.blinkLeft -= dt;
    else if ((anim.blinkIn -= dt) <= 0) {
      anim.blinkLeft = PC.blink.duration;
      anim.blinkIn = rand(PC.blink.min, PC.blink.max);
    }
  }

  // ---------------------------------------------------------------------------
  // Game state machine
  // ---------------------------------------------------------------------------
  // title | starting | playing | dying | gameover | restarting | toTitle
  // (name entry for a high score happens on the game over panel, gameover.js)
  let state = 'title';
  let stateT = 0;                // time in current state
  let finalScore = 0;
  const input = { jumpPressed: false, jumpHeld: false, down: false };

  function setState(s) {
    state = s;
    stateT = 0;
    canvas.classList.toggle('playing', s === 'playing' || s === 'starting' || s === 'restarting');
    // Lets title.js and gameover.js follow along.
    dispatchEvent(new CustomEvent('junierun:state', { detail: s }));
  }

  function clearInput() {
    Object.assign(input, { jumpPressed: false, jumpHeld: false, down: false });
    for (const p of pointers.values()) clearTimeout(p.timer);
    pointers.clear();
    downKeys.clear();
    swipeCrouchUntil = 0;
  }

  function killFx() {
    if (fxTl) { fxTl.kill(); fxTl = null; }
    gsap.killTweensOf(fx);
  }
  function resetFx() {
    killFx();
    Object.assign(fx, { junieX: 0, junieY: 0, junieAlpha: 1, worldAlpha: 1, hudAlpha: 1, ramp: 1, rampFrom: 0, live: true });
  }

  // Title -> game: Junie runs in from the left while the title leaves (title.js), the ground
  // speeds up from title speed, the HUD fades in, and control arrives at the end.
  function beginRun() {
    const S = T.toGame;
    clearInput();
    resetWorld();
    resetFx();
    Object.assign(fx, { junieX: S.junieFromX, hudAlpha: 0, ramp: 0, rampFrom: scroll.grassSpeed / K });
    Stage.resetSurprise();  // a run starts: Cloud 9 cloud hidden
    Stage.vignette('in');   // the frame zooms in while the title leaves: one camera move
    setState('starting');
    fxTl = gsap.timeline({ onComplete: () => { fxTl = null; world.noSpawn = S.noSpawnFor; clearInput(); setState('playing'); } })
      .to(fx, { ramp: 1, duration: S.speedRamp, ease: S.speedEase }, 0)
      .to(fx, { junieX: 0, duration: S.junieDuration, ease: S.junieEase }, S.junieDelay)
      .to(fx, { hudAlpha: 1, duration: S.hudDuration, ease: 'sine.out' }, S.hudAt)
      .to({}, { duration: 0 }, S.total);
  }

  // Game over -> new run: obstacles and Junie fade out, everything resets, Junie fades back in.
  function beginRestart() {
    const R = T.restart;
    clearInput();
    killFx();
    fx.live = false;  // frozen while fading out
    Stage.resetSurprise();
    setState('restarting');
    fxTl = gsap.timeline({ onComplete: () => { fxTl = null; world.noSpawn = R.noSpawnFor; clearInput(); setState('playing'); } })
      .to(fx, { worldAlpha: 0, junieAlpha: 0, duration: R.outDuration, ease: 'power1.in' }, 0)
      .add(() => {
        resetWorld();
        Object.assign(fx, { worldAlpha: 1, ramp: 0, rampFrom: 0, live: true });
          }, R.outDuration)
      .to(fx, { junieAlpha: 1, duration: R.inDuration, ease: 'sine.out' }, R.outDuration)
      .to(fx, { ramp: 1, duration: R.speedRamp, ease: 'sine.inOut' }, R.outDuration)
      .to({}, { duration: 0 }, R.outDuration + R.inDuration);
  }

  // Game over -> title: HUD, Junie and obstacles slide/fade out while the title intro starts.
  function beginToTitle() {
    const S = T.toTitle;
    clearInput();
    killFx();
    Stage.resetSurprise();  // the title screen starts: Cloud 9 cloud hidden
    Stage.vignette('out');  // zooms back out and hides, overlapping the title intro
    setState('toTitle');
    fxTl = gsap.timeline({ onComplete: () => { fxTl = null; } })
      .to(fx, { worldAlpha: 0, junieAlpha: 0, hudAlpha: 0, junieY: S.slideY, duration: S.outDuration, ease: S.outEase }, 0)
      .add(() => dispatchEvent(new CustomEvent('junierun:title-intro')), S.titleIntroAt)
      .add(() => { resetWorld(); resetFx(); setState('title'); }, S.outDuration);
  }

  function die() {
    player.dead = true;
    player.crouch = false;   // dead face uses the standing layers (X eyes)
    anim.crouchFx = 0;
    dashOnDeath();           // coins gone, aura off, trail stops and fades
    // Dead face: X eyes (drawJunie), no bob (not running any more), ears droop a little.
    const D = PC.dead;
    gsap.to(anim, { droop: D.earDroop, duration: D.earDroopTime, ease: D.ease });
    world.shake = 10;
    finalScore = world.score;
    sfx.hit();
    setState('dying');
  }

  function tick(dt) {
    stateT += dt;
    let grassTarget = 0, grassLocked = false;

    switch (state) {
      case 'title':
      case 'toTitle':
        grassTarget = REDUCED_MOTION.matches ? 0 : GRASS_DEF.titleSpeed;
        break;
      case 'starting':
        stepWorld(dt, NO_INPUT, false);
        grassLocked = true;
        break;
      case 'restarting':
        if (fx.live) stepWorld(dt, NO_INPUT, false);
        grassLocked = fx.live;
        break;
      case 'playing':
        updateDown();   // a swipe's crouch time can run out between events
        updateDash(dt);
        if (stepWorld(dt, input, true) === 'hit') { if (dev.god) dev.hits++; else die(); }
        input.jumpPressed = false;
        grassLocked = true;
        break;
      case 'dying':
        world.shake = Math.max(0, world.shake - dt * 25);
        if (stateT > JC.gameOver.delay) {
          world.shake = 0;
          Stage.rainbowScenery('off');   // a death during Rainbow Dash: normal scenery as the panel appears
          setState('gameover');
        }
        break;
    }

    // Grass eases toward its target speed unless it's locked to the obstacles. While it's locked,
    // the parallax layers move at fractions of the same ground speed (stage.js).
    scroll.groundSpeed = grassLocked ? world.speed * K : null;
    if (grassLocked) {
      scroll.grass = scroll.grassBase + world.dist * K;
      scroll.grassSpeed = world.speed * K;
    } else {
      scroll.grassSpeed += (grassTarget - scroll.grassSpeed) * Math.min(1, dt / T.grassSmoothing);
      scroll.grass += scroll.grassSpeed * dt;
    }
    if (state !== 'title') stepAnim(dt);
    if (isRunState(state) && !player.dead) recordTrail(dt);   // the rainbow trail follows her past positions
  }

  // ---------------------------------------------------------------------------
  // Input
  // ---------------------------------------------------------------------------
  const JUMP_KEYS = ['Space', 'ArrowUp', 'KeyW'];
  const DOWN_KEYS = JC.controls.crouchKeys;
  const SWIPE = JC.controls.swipe;
  const downKeys = new Set();   // crouch keys being held
  let swipeCrouchUntil = 0;     // a swipe keeps her crouched until this time (ms)
  // Crouch while any crouch key is held, a swiping finger is still down, or a swipe's hold time hasn't passed.
  function updateDown() {
    input.down = state === 'playing' && (downKeys.size > 0 ||
      [...pointers.values()].some(p => p.kind === 'crouch') || performance.now() < swipeCrouchUntil);
  }
  const REDUCED_MOTION = matchMedia('(prefers-reduced-motion: reduce)');

  // Only a running game takes jump/duck input; transitions ignore it.
  function onJumpDown() {
    if (state !== 'playing') return;
    input.jumpHeld = true;
    input.jumpPressed = true;
  }

  addEventListener('keydown', e => {
    // A focused on-screen button handles its own Space/Enter.
    if ((e.code === 'Space' || e.code === 'Enter') && e.target instanceof HTMLButtonElement) return;
    if ([...JUMP_KEYS, ...DOWN_KEYS].includes(e.code)) e.preventDefault();
    ensureAudio();

    if (e.code === 'KeyF') { if (!e.repeat) Stage.toggleFullscreen(); return; }
    if (e.code === 'KeyM') { muted = !muted; return; }
    if (e.code === JC.debugKey) { if (!e.repeat) debug = !debug; return; }
    if (e.code === DEV.key) { if (!e.repeat) setDev(!dev.on); return; }
    if (e.code === RD.debugKey) { if (!e.repeat) startDash(); return; }   // debug: Rainbow Dash now
    if (dev.on && !e.repeat && devKey(e)) { e.preventDefault(); return; }
    if (JUMP_KEYS.includes(e.code) && !e.repeat) onJumpDown();
    if (DOWN_KEYS.includes(e.code) && state === 'playing') { downKeys.add(e.code); updateDown(); }
  });

  addEventListener('keyup', e => {
    if (JUMP_KEYS.includes(e.code)) input.jumpHeld = false;
    if (DOWN_KEYS.includes(e.code)) { downKeys.delete(e.code); updateDown(); }
  });

  // Touch / mouse: tap to jump, swipe down to crouch. A touch waits briefly (swipe.decide) to see whether
  // it turns into a swipe; if it doesn't move down far enough in that time (or lifts first), it's a jump.
  // A swipe crouches for swipe.hold seconds, or as long as the finger stays down.
  const pointers = new Map();   // pointerId -> { y, kind: 'pending' | 'jump' | 'crouch', timer }
  const jumpFromPointer = id => {
    const p = pointers.get(id);
    if (!p || p.kind !== 'pending') return;
    p.kind = 'jump';
    onJumpDown();
  };
  canvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    ensureAudio();
    if (state !== 'playing') return;
    const p = { y: e.clientY, kind: 'pending', timer: setTimeout(() => jumpFromPointer(e.pointerId), SWIPE.decide * 1000) };
    pointers.set(e.pointerId, p);
  });
  addEventListener('pointermove', e => {
    const p = pointers.get(e.pointerId);
    if (!p || p.kind === 'crouch' || state !== 'playing') return;
    if ((e.clientY - p.y) / Stage.scale >= SWIPE.distance) {   // screen px -> stage px
      clearTimeout(p.timer);
      p.kind = 'crouch';   // also works mid-air after a jump: fast-fall, land crouched
      swipeCrouchUntil = performance.now() + SWIPE.hold * 1000;
      updateDown();
    }
  });
  const releasePointer = e => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    clearTimeout(p.timer);
    if (p.kind === 'pending') { p.kind = 'jump'; onJumpDown(); }   // quick tap: jump now (a short hop)
    pointers.delete(e.pointerId);
    input.jumpHeld = [...pointers.values()].some(q => q.kind === 'jump');
    updateDown();
  };
  addEventListener('pointerup', releasePointer);
  addEventListener('pointercancel', releasePointer);
  addEventListener('blur', () => { downKeys.clear(); swipeCrouchUntil = 0; input.jumpHeld = false; for (const p of pointers.values()) clearTimeout(p.timer); pointers.clear(); updateDown(); });

  // Colours (always daytime)
  const P = DAY;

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
    if (fx.junieAlpha <= 0.001) return;
    const L = Object.fromEntries(PC.layers.map(n => [n, junieImg(n)]));
    const ready = PC.layers.every(n => L[n]);
    const fallback = junieImg(PC.fallback);
    if (!ready && !fallback) return;

    const crouchImg = junieImg(PCC.art);
    const hasCrouchArt = !!crouchImg || Object.values(PCC.pieces).every(n => junieImg(n));
    const crouched = player.crouch && !player.dead;
    const running = isRunState(state) && player.onGround;
    const bob = running ? -(crouched ? PCC.bob : PC.bob) * Math.abs(Math.sin(anim.step)) : 0;
    let sx = 1, sy = 1;
    if (!player.onGround) {
      const up = clamp(player.vy / CFG.jumpV, 0, 1);
      sy += PC.jumpStretch * up; sx -= PC.jumpStretch * 0.5 * up;
    }
    sy -= PC.landSquash * anim.squash; sx += PC.landSquash * anim.squash;
    // Quick squash going into a crouch, small stretch standing back up (anim.crouchFx: +1 -> 0 / -1 -> 0).
    if (anim.crouchFx > 0) { sy -= PCC.enterSquash * anim.crouchFx; sx += PCC.enterSquash * 0.5 * anim.crouchFx; }
    else if (anim.crouchFx < 0) { sy -= PCC.exitStretch * anim.crouchFx; sx += PCC.exitStretch * 0.5 * anim.crouchFx; }
    if (crouched && !hasCrouchArt) { sx *= PCC.fallbackScale[0]; sy *= PCC.fallbackScale[1]; }

    const feetX = Math.round(PC.x + fx.junieX + shakeX);
    const feetY = Math.round(JC.groundY - player.y * K + bob + fx.junieY + shakeY);

    ctx.save();
    ctx.globalAlpha = fx.junieAlpha;
    ctx.setTransform(base, 0, 0, base, 0, 0);
    ctx.translate(feetX, feetY);
    ctx.scale(sx * PLAYER_SCALE, sy * PLAYER_SCALE);
    ctx.translate(-FEET[0], -FEET[1]);

    // Crouched: body + two ears (rotating around their bases; the hitbox ignores them), in the same
    // spot with feet on the ground line. No blink. The flattened image is only a fallback.
    if (crouched) {
      const cp = PCC.pieces;
      const cb = junieImg(cp.body), cl = junieImg(cp.earLeft), cr = junieImg(cp.earRight);
      if (cb && cl && cr) {
        drawAura([[cp.body, 0, null, null], [cp.earLeft, -(anim.cearL + anim.cearKick), PCC.earPivots[0], null],
          [cp.earRight, anim.cearR + anim.cearKick, PCC.earPivots[1], null]], 'crouch', frameDt);
        layer(cb);
        // positive = outward/down for both ears (left turns counter-clockwise, right clockwise)
        layer(cl, -(anim.cearL + anim.cearKick), PCC.earPivots[0]);
        layer(cr, anim.cearR + anim.cearKick, PCC.earPivots[1]);
        ctx.restore();
        return;
      }
      if (crouchImg) {
        ctx.drawImage(crouchImg, 0, 0);
        ctx.restore();
        return;
      }
    }
    if (!ready) {
      ctx.drawImage(fallback, 0, 0);
      ctx.restore();
      return;
    }
    const ears = L['junie-ears'];
    const split = PC.earSplitX;
    const leftSrc = [0, 0, split, ears.height];
    const rightSrc = [split, 0, ears.width - split, ears.height];
    const blinking = !player.dead && anim.blinkLeft > 0;
    const ear = anim.ear + anim.droop + anim.earKick;   // earKick: brief flick up after standing

    // Rainbow aura behind every part (back to front: trail, ring, aura, Junie)
    drawAura([['junie-body', 0, null, null],
      ['junie-ears', -ear, PC.earPivots[0], leftSrc], ['junie-ears', ear, PC.earPivots[1], rightSrc],
      ['junie-ear-shine', -ear, PC.earPivots[0], leftSrc], ['junie-ear-shine', ear, PC.earPivots[1], rightSrc]], 'stand', frameDt);

    layer(L['junie-body']);
    layer(L['junie-blush']);   // under the eyes, at every moment (blink, dead face, after a crouch)
    if (player.dead) {
      layer(L['junie-eyes-dead']);  // X eyes replace the normal eyes
    } else {
      // eyes: squash vertically around their centre to blink
      ctx.save();
      if (blinking) {
        ctx.translate(PC.eyeCenter[0], PC.eyeCenter[1]);
        ctx.scale(1, 0.15);
        ctx.translate(-PC.eyeCenter[0], -PC.eyeCenter[1]);
      }
      layer(L['junie-eyes']);
      ctx.restore();
    }
    layer(L['junie-mouth']);
    // ears flop outward/inward around their bottom tips (droop = outward/down when dead); the shine follows exactly
    for (const name of ['junie-ears', 'junie-ear-shine']) {
      layer(L[name], -ear, PC.earPivots[0], leftSrc);
      layer(L[name], ear, PC.earPivots[1], rightSrc);
    }
    ctx.restore();
  }

  // Obstacles are drawn in stage px at Junie's scale, from the obstacle's left edge (x, units) and
  // its bottom. Small animations only change the drawing, never the hitboxes.
  function drawObstacle(o, x) {
    const S = PLAYER_SCALE, d = o.def, t = o.t;
    const artPx = 8 * S;                         // one art pixel in stage px
    const w = Math.round(d.size[0] * S), h = Math.round(d.size[1] * S);
    const left = Math.round(x * K);
    const bottom = Math.round(JC.groundY - o.alt * K);
    ctx.save();
    ctx.scale(1 / K, 1 / K);                     // world transform is in units: draw in stage px
    if (o.type === 'ladybug' || o.type === 'rolypoly') {
      // crawling bob: up 1 art pixel for half of each step (crisp, no in-between)
      const b = d.bob;
      const up = Math.sin(2 * Math.PI * (t / b.period + b.phase)) > 0 ? b.artPx * artPx : 0;
      const img = obImg(d.file);
      if (img) ctx.drawImage(img, left, bottom - h - up, w, h);
    } else if (o.type === 'snail') {
      // slow squash and stretch, anchored at the bottom centre
      const q = d.squash, k = 0.5 - 0.5 * Math.cos(Math.PI * t / q.duration);
      const sw = Math.round(w * (1 + (q.scaleX - 1) * k)), sh = Math.round(h * (1 + (q.scaleY - 1) * k));
      const img = obImg(d.file);
      if (img) ctx.drawImage(img, left + Math.round((w - sw) / 2), bottom - sh, sw, sh);
    } else if (o.type === 'bee') {
      // gentle hover in whole art pixels, wings flapping around their bases
      const hv = d.hover;
      const hover = Math.round(hv.artPx * Math.sin(2 * Math.PI * t / hv.period)) * artPx;
      const layers = d.layers.map(obImg);
      ctx.translate(left, bottom - h - hover);
      ctx.scale(S, S);                           // now in the bee images' own px
      if (layers.every(Boolean)) {
        const f = d.flap, phase = 2 * Math.PI * t / f.period;
        d.layers.forEach((name, i) => {
          const pivot = d.pivots[name];
          if (!pivot) { ctx.drawImage(layers[i], 0, 0); return; }
          const rot = f.degrees * Math.sin(phase + (name === 'bee-wing-back' ? f.offset : 0));
          ctx.save();
          ctx.translate(pivot[0], pivot[1]); ctx.rotate(rot * Math.PI / 180); ctx.translate(-pivot[0], -pivot[1]);
          ctx.drawImage(layers[i], 0, 0);
          ctx.restore();
        });
      } else if (obImg(d.fallback)) {
        ctx.drawImage(obImg(d.fallback), 0, 0);
      }
    }
    ctx.restore();
  }

  // Debug (H): hitboxes plus Junie's full-height and crouch lines.
  function drawDebug(obstacleX) {
    ctx.save();
    ctx.lineWidth = 1.5;
    // Both of Junie's hitboxes: the one in use is solid, the other dashed (green = standing, cyan = crouching).
    for (const crouch of [false, true]) {
      const b = boxAt(player.y, crouch);
      ctx.setLineDash(crouch === player.crouch ? [] : [6, 4]);
      ctx.strokeStyle = crouch ? '#18ffff' : '#00e676';
      ctx.strokeRect(b.x, b.y, b.w, b.h);
    }
    // full height (ear tips) and crouch height
    ctx.setLineDash([2, 4]);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    const feet = GROUND - player.y;
    for (const h of [FULL_H, CROUCH_H]) {
      ctx.beginPath(); ctx.moveTo(HB.left - 20, feet - h); ctx.lineTo(HB.left + HB.width + 20, feet - h); ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.strokeStyle = '#ff1744';
    world.obstacles.forEach((o, i) => {
      for (const b of obstacleBoxes(o, obstacleX[i])) ctx.strokeRect(b.x, b.y, b.w, b.h);   // snail: shell + head
    });
    ctx.fillStyle = '#ff1744';
    ctx.font = `bold 12px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(`HITBOXES (H)  full ${FULL_H.toFixed(1)}u  crouch ${CROUCH_H.toFixed(1)}u  bees ${ALT.beeLow.toFixed(1)}-${ALT.beeHigh.toFixed(1)}u  jumpV ${CFG.jumpV}`, 20, H - 12);
    ctx.restore();
  }

  const pad = n => String(n).padStart(5, '0');

  let frameDt = 0;   // this frame's dt, for effects drawn inside render (aura sparkles)
  function render(t, dt) {
    frameDt = dt;
    for (const c of [worldCtx, hudCtx]) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height); }
    ctx = worldCtx;

    // One rounded grass offset per frame: the grass layer and every obstacle use it.
    const grassPx = Math.round(scroll.grass);
    Stage.updateBackground(dt, {
      groundSpeed: scroll.groundSpeed, grassPx,
      still: REDUCED_MOTION.matches && !scroll.groundSpeed,
      allowSurprise: !['starting', 'restarting', 'toTitle'].includes(state),  // no Cloud 9 cloud during transitions
    });

    if (state === 'title') return;  // the title screen (title.js) owns the stage

    const shakeX = world.shake > 0 ? Math.round(rand(-1, 1) * world.shake * K) : 0;
    const shakeY = world.shake > 0 ? Math.round(rand(-1, 1) * world.shake * K) : 0;
    ctx.setTransform(base * K, 0, 0, base * K, shakeX * base, shakeY * base);

    ctx.save();
    ctx.globalAlpha = fx.worldAlpha;
    if (fx.junieY) ctx.translate(0, fx.junieY / K);
    // Same rounding as the grass, so obstacles never drift against the ground.
    const obstacleX = world.obstacles.map(o => (Math.round(o.anchor * K + scroll.grassBase) - grassPx) / K);
    world.obstacles.forEach((o, i) => drawObstacle(o, obstacleX[i]));
    ctx.fillStyle = P.dust;
    for (const p of world.particles) ctx.fillRect(p.x + fx.junieX / K, p.y, 3, 3);
    ctx.restore();
    drawCoins(grassPx, shakeX, shakeY, fx.worldAlpha);

    drawTrail(shakeX, shakeY);   // behind all of Junie's layers
    drawJunie(shakeX, shakeY);

    // Everything from here is on the HUD canvas, above the vignette.
    ctx = hudCtx;
    ctx.setTransform(base * K, 0, 0, base * K, 0, 0);
    if (debug) drawDebug(obstacleX);

    // HUD (left of the fullscreen button)
    const hudStates = ['starting', 'playing', 'dying', 'gameover', 'restarting', 'toTitle'];
    if (hudStates.includes(state) && fx.hudAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = fx.hudAlpha;
      const flashOn = world.flash > 0 && Math.floor(world.flash * 8) % 2 === 0;
      // On the deep Cloud 9 sky the HUD switches to white so it stays readable.
      const c9 = Stage.rainbowSceneryOn();
      if (!flashOn) text(pad(world.score), W - 70, 30, 22, 'right', c9 ? RD.hudInk[0] : P.ink);
      text(`HI ${pad(Scores.best())}`, W - 160, 30, 22, 'right', c9 ? RD.hudInk[1] : P.inkSoft);
      drawDashHud();
      ctx.restore();
    }
    if (muted) text('MUTED', 20, 30, 14, 'left', P.inkSoft);

  }

  // ---------------------------------------------------------------------------
  // Clearance test: simulates each trap alone with the real physics and hitboxes,
  // at several speeds, for "run", "duck" and "jump" (sweeping the jump timing).
  // Run JunieRun.clearanceReport() in the browser console.
  // ---------------------------------------------------------------------------
  // Plays a little course with the real physics and hitboxes. Policy: hold crouch while a bee is
  // about to pass overhead (fast-falling if in the air); jump once when the next ground trap is
  // `triggerDist` units away. Returns true if nothing was hit.
  function simulateCourse(kinds, gaps, speed, strategy, triggerDist = 0) {
    const obs = [];
    let x = W + 20;
    kinds.forEach((k, i) => { const o = makeObstacle(k); o.kind = k; o.x = x; obs.push(o); x += gaps[i] || 0; });
    let y = 0, vy = 0, onGround = true;
    const jumpedFor = new Set();
    const dt = 1 / 480;
    const lead = speed * 0.12;   // start crouching this far ahead of a bee
    for (let t = 0; t < 8; t += dt) {
      const right = HB.left + HB.width;
      const down = strategy !== 'run' && strategy !== 'jump' && obs.some(o => isFlying(o.kind) && o.x < right + lead && o.x + o.w > HB.left - 2);
      if (strategy !== 'run' && strategy !== 'crouch') {
        const g = obs.find(o => !isFlying(o.kind) && !jumpedFor.has(o) && o.x + o.w > HB.left);
        if (g && g.x - right <= triggerDist && onGround && !down) { jumpedFor.add(g); vy = CFG.jumpV; onGround = false; }
      }
      if (!onGround) {
        vy -= CFG.gravity * (down ? PCC.fastFall : 1) * dt; y += vy * dt;
        if (y <= 0) { y = 0; vy = 0; onGround = true; }
      }
      for (const o of obs) o.x -= speed * dt;
      const pb = boxAt(y, down && onGround);
      if (obs.some(o => hitsObstacle(pb, o))) return false;
      if (obs.every(o => o.x + o.w < HB.left - 2)) return true;
    }
    return true;
  }
  // Count the jump timings (5 ms steps, 0-0.6 s ahead) that clear the course.
  function jumpWindow(kinds, gaps, speed, strategy) {
    let ok = 0;
    for (let ms = 0; ms <= 600; ms += 5) if (simulateCourse(kinds, gaps, speed, strategy, speed * ms / 1000)) ok++;
    return ok * 5;
  }
  function clearanceReport() {
    const kinds = ['ladybug', 'rolypoly', 'snail', 'beeLow', 'beeMid', 'beeHigh'];
    const speeds = [CFG.startSpeed, (CFG.startSpeed + CFG.maxSpeed) / 2, CFG.maxSpeed];
    const rows = [];
    for (const kind of kinds) {
      const row = { kind };
      for (const sp of speeds) {
        const w = jumpWindow([kind], [], sp, 'jump');
        row[`@${sp}`] = `run:${simulateCourse([kind], [], sp, 'run') ? 'clear' : 'HIT'} crouch:${simulateCourse([kind], [], sp, 'crouch') ? 'clear' : 'HIT'} jump:${w ? `clear (${w}ms window)` : 'HIT'}`;
      }
      rows.push(row);
    }
    // Mixed pairs at the tightest gap the spawner can pick (highest score, smallest random factor).
    for (const [a, b] of [['snail', 'beeLow'], ['ladybug', 'beeHigh'], ['beeLow', 'snail'], ['beeHigh', 'rolypoly'], ['beeMid', 'beeLow'], ['snail', 'snail'], ['rolypoly', 'ladybug']]) {
      const row = { kind: `${a} -> ${b}` };
      for (const sp of speeds) {
        const o = makeObstacle(a);
        const minGap = Math.max(sp * 0.6 + o.w + 110, isFlying(a) !== isFlying(b) ? sp * (AIRTIME + TR.switchTime) + o.w + HB.width : 0);
        const w = jumpWindow([a, b], [minGap], sp, 'both');
        const needsJump = !isFlying(a) || !isFlying(b);
        const ok = needsJump ? w > 0 : simulateCourse([a, b], [minGap], sp, 'crouch');
        row[`@${sp}`] = ok ? `clear${needsJump ? ` (${w}ms window)` : ''}` : 'HIT';
      }
      rows.push(row);
    }
    return rows;
  }

  // Rainbow Dash coins: for every trap at three speeds, avoid it the intended way (a jump centred on
  // a ground trap, or crouching under a bee) and count how many of its coins Junie picks up.
  // Run JunieRun.coinReport() in the browser console.
  function coinReport() {
    const kinds = ['ladybug', 'rolypoly', 'snail', 'beeLow', 'beeMid', 'beeHigh'];
    const speeds = [CFG.startSpeed, (CFG.startSpeed + CFG.maxSpeed) / 2, CFG.maxSpeed];
    return kinds.map(kind => {
      const row = { kind };
      for (const sp of speeds) {
        const o = makeObstacle(kind); o.kind = kind; o.x = W + 20;
        const n = isFlying(kind) ? RC.row[1] : RC.arc[1];
        const coins = coinPositions(o, kind, sp, n).map(c => ({ ...c, got: false }));
        const centre = HB.left + HB.width / 2, D = sp * AIRTIME;
        let y = 0, vy = 0, onGround = true, jumped = false, hit = false;
        const dt = 1 / 480;
        for (let t = 0; t < 5; t += dt) {
          if (!isFlying(kind) && !jumped && o.x + o.w / 2 - centre <= D / 2) { jumped = true; vy = CFG.jumpV; onGround = false; }
          if (!onGround) { vy -= CFG.gravity * dt; y += vy * dt; if (y <= 0) { y = 0; vy = 0; onGround = true; } }
          const dx = sp * dt;
          o.x -= dx;
          const pb = boxAt(y, isFlying(kind));
          for (const c of coins) { c.x -= dx; if (!c.got && overlap(pb, coinBox(c))) c.got = true; }
          if (hitsObstacle(pb, o)) hit = true;
        }
        row[`@${sp}`] = `${coins.filter(c => c.got).length}/${n} coins${hit ? ' HIT' : ''}`;
      }
      return row;
    });
  }

  // ---------------------------------------------------------------------------
  // Dev mode (` to toggle, or ?dev in the URL). Testing shortcuts + an info panel.
  // ---------------------------------------------------------------------------
  const DEV = JC.devMode;
  const DEV_SPAWN = ['ladybug', 'rolypoly', 'snail', 'beeLow', 'beeMid', 'beeHigh'];  // keys 1-6
  const DEV_HELP = [
    '`      dev mode on/off',
    'H      hitboxes',
    'I      invincible',
    'K      die now',
    '1-6    spawn: ladybug rolypoly snail beeLow beeMid beeHigh',
    '[ ]    slower / faster',
    '=      +' + DEV.scoreStep + ' score',
    'D      start Rainbow Cloud 9 (works without dev mode too)',
    'P      pause      O  slow-mo',
    'C      summon Cloud 9 cloud',
  ];
  function setDev(on) {
    dev.on = on;
    devEl.hidden = !on;
    if (!on) Object.assign(dev, { god: false, paused: false, slow: false });
  }
  function devKey(e) {
    const k = e.code;
    const live = state === 'playing';
    if (k === 'KeyI') dev.god = !dev.god;
    else if (k === 'KeyP') dev.paused = !dev.paused;
    else if (k === 'KeyO') dev.slow = !dev.slow;
    else if (k === 'KeyC') Stage.summonSurprise();
    else if (k === 'KeyK') { if (live) die(); }
    else if (k === 'BracketRight' || k === 'BracketLeft') {
      // Speed comes from time survived, so move that.
      const dir = k === 'BracketRight' ? 1 : -1;
      const maxT = (CFG.maxSpeed - CFG.startSpeed) / CFG.accel;
      world.time = clamp(world.time + dir * DEV.speedStep / CFG.accel, 0, maxT);
    } else if (k === 'Equal') { if (live) { world.points += DEV.scoreStep; world.basePoints += DEV.scoreStep; } }
    else if (/^Digit[1-6]$/.test(k)) { if (live) spawnObstacle(DEV_SPAWN[+k.slice(5) - 1]); }
    else return false;
    return true;
  }
  const devEl = document.createElement('pre');
  devEl.id = 'dev-panel';
  devEl.hidden = true;
  Object.assign(devEl.style, {
    position: 'absolute', left: '32px', top: '32px', margin: '0', padding: '24px 32px', zIndex: String(JC.depths.ui),
    background: 'rgba(10, 14, 30, 0.82)', color: '#c8ffd0', font: 'bold 30px/1.35 "Courier New", monospace',
    pointerEvents: 'none', whiteSpace: 'pre', border: '6px solid #00e676',
  });
  document.getElementById('stage').appendChild(devEl);
  let devFps = 60, devLastText = 0;
  function devPanel(now, dt) {
    if (dt > 0) devFps += (1 / Math.max(dt, 1e-3) - devFps) * 0.05;
    if (now - devLastText < 100) return;  // refresh 10x a second
    devLastText = now;
    const on = v => (v ? 'ON ' : 'off');
    devEl.textContent = [
      'DEV MODE',
      `state ${state}   fps ${Math.round(devFps)}`,
      `score ${world.score}   speed ${Math.round(world.speed)} / ${CFG.maxSpeed}`,
      `obstacles ${world.obstacles.length}   coins ${world.coins}   x${fmtMult(dash.mult)}`,
      `rainbow cloud 9 ${dash.active ? `${dash.left.toFixed(1)}s left` : dash.hold > 0 ? `hold ${dash.hold.toFixed(1)}s` : `next in ${Math.max(0, Math.ceil(world.nextDashAt - world.basePoints))} pts`}`,
      `invincible ${on(dev.god)}${dev.god ? `  hits ${dev.hits}` : ''}   hitboxes ${on(debug)}`,
      `paused ${on(dev.paused)}   slow-mo ${on(dev.slow)}`,
      '',
      ...DEV_HELP,
    ].join('\n');
  }
  if (new URLSearchParams(location.search).has('dev')) setDev(true);

  // ---------------------------------------------------------------------------
  // Public API for title.js / gameover.js. Gameplay stays in this file.
  // ---------------------------------------------------------------------------
  window.JunieRun = {
    getState: () => state,
    play() { ensureAudio(); if (state === 'title') beginRun(); },
    restart() { ensureAudio(); if (state === 'gameover') beginRestart(); },
    toTitle() { if (state === 'gameover') beginToTitle(); },
    getResult: () => ({ score: finalScore, best: Scores.best(), coins: world.coins }),
    sfx: name => { if (sfx[name]) sfx[name](); },   // gameover.js plays 'save' when a name is saved
    clearanceReport,
    coinReport,
    traps: () => ({ fullHeight: FULL_H, hitbox: { ...HB }, alt: { ...ALT }, jumpV: CFG.jumpV, apex: CFG.jumpV ** 2 / (2 * CFG.gravity) }),
  };

  // ---------------------------------------------------------------------------
  // Loop
  // ---------------------------------------------------------------------------
  addEventListener('stage:resize', resize);
  resize();
  resetWorld();
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.033, (now - last) / 1000) * (dev.paused ? 0 : dev.slow ? DEV.slowMo : 1);
    last = now;
    tick(dt);
    render(now / 1000, dt);
    if (dev.on) devPanel(now, dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
