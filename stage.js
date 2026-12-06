/* The shared 2560x1440 stage: letterboxed scaling, the scrolling background
 * (sky, sun, clouds, balloon, hills, grass, vignette on top) and the fullscreen button.
 * game.js drives the background every frame (see Stage.updateBackground).
 */
(() => {
  'use strict';
  const C = window.JUNIE_CONFIG;
  const W = C.stage.w, H = C.stage.h;

  const app = document.getElementById('app');
  const stage = document.getElementById('stage');
  app.style.background = C.stage.letterbox;
  stage.style.width = `${W}px`;
  stage.style.height = `${H}px`;
  stage.style.transformOrigin = '0 0';

  // ---------------------------------------------------------------- layered background (assets/bg/)
  // Bottom to top as listed in config.background.layers. Static layers are one element, scrolling
  // layers two copies exactly 2560 px apart, movers (Cloud 9 cloud, balloon) one cropped sprite each.
  const B = C.background;
  const file = id => `${B.art}bg-${id}.png?v=${B.artVersion || 1}`;  // ?v= skips stale cached art
  const first = stage.firstChild;
  const layers = [];    // scrolling: { id, def, parts, off, speed }
  const movers = [];    // { id, def, el, w, h, x, y, speed, wait, t }
  const statics = [];   // cropped static sprites (the sun), sized once loaded
  let vignetteEl = null;
  let vignetteTwin = null;   // its Rainbow Dash version (set up below)
  const rand = ([a, b]) => a + Math.random() * (b - a);
  function nextRoll() { return rand([B.cloud9MinDelay, B.cloud9MaxDelay]); }

  function cropped(el, id, x1, y1) {
    Object.assign(el.style, {
      backgroundImage: `url("${file(id)}")`,
      backgroundSize: `${W}px ${H}px`,
      backgroundPosition: `-${x1}px -${y1}px`,
      backgroundRepeat: 'no-repeat',
    });
  }

  for (const def of B.layers) {
    const el = document.createElement('div');
    el.className = `bg-layer bg-${def.id}`;
    stage.insertBefore(el, first);

    if (def.mover) {
      // Sized once the image has loaded (preload.js); hidden until then.
      const m = { id: def.id, def: B.movers[def.mover], el, w: 0, h: 0, x: 0, y: 0, speed: 0, wait: 0, t: 0, active: false };
      if (m.def.rare) m.wait = nextRoll();  // rare surprise: starts hidden, see rollSurprise()
      else [m.x, m.y] = m.def.start;
      m.speed = m.def.titleSpeed;
      Object.assign(el.style, { left: '0', top: '0', backgroundImage: `url("${file(def.id)}")`, backgroundRepeat: 'no-repeat', visibility: 'hidden' });
      el.classList.add('bg-mover');
      movers.push(m);
      continue;
    }
    if (def.at) {
      // Cropped static sprite (the sun).
      Object.assign(el.style, { left: `${def.at[0]}px`, top: `${def.at[1]}px`, backgroundImage: `url("${file(def.id)}")`, backgroundRepeat: 'no-repeat' });
      statics.push({ def, el });
      continue;
    }
    const [x1, y1, x2, y2] = def.box;
    Object.assign(el.style, { left: `${x1}px`, top: `${y1}px`, width: `${x2 - x1}px`, height: `${y2 - y1}px` });
    if (!def.factor && !def.titleSpeed) {   // static full-size layer
      cropped(el, def.id, x1, y1);
      if (def.id === 'vignette') vignetteEl = el;
      continue;
    }

    const parts = [0, 1].map(() => {
      const c = document.createElement('div');
      c.className = 'bg-copy';
      Object.assign(c.style, { width: `${x2 - x1}px`, height: '100%' });
      cropped(c, def.id, x1, y1);
      el.appendChild(c);
      return c;
    });
    layers.push({ id: def.id, def, parts, width: x2 - x1, off: 0, speed: def.titleSpeed || 0, last: null });
  }

  // Cropped sprites get their size from the loaded image.
  if (window.Assets) Assets.ready.then(() => {
    for (const s of statics) {
      const img = Assets.img(`bg:${s.def.id}`);
      if (img) Object.assign(s.el.style, { width: `${img.naturalWidth}px`, height: `${img.naturalHeight}px` });
    }
    for (const m of movers) {
      const img = Assets.img(`bg:${m.id}`);
      if (!img) continue;
      m.w = img.naturalWidth; m.h = img.naturalHeight;
      Object.assign(m.el.style, { width: `${m.w}px`, height: `${m.h}px`, visibility: m.def.rare ? 'hidden' : '' });
      if (!m.def.rare) placeMover(m);
    }
  });

  // Two copies exactly one width apart, positioned from one shared, already-rounded offset.
  function place(L, offsetPx) {
    const o = ((offsetPx % L.width) + L.width) % L.width;
    if (o === L.last) return;
    L.last = o;
    const a = `translate(${-o}px, 0)`, b = `translate(${L.width - o}px, 0)`;
    L.parts[0].style.transform = a;
    L.parts[1].style.transform = b;
    if (L.rbParts) { L.rbParts[0].style.transform = a; L.rbParts[1].style.transform = b; }   // rainbow twin: same offset
  }

  const show = (m, on) => { m.active = on; m.el.style.visibility = on ? '' : 'hidden'; };

  // Rare mover (Cloud 9 cloud): hide it and start a fresh wait. game.js calls this when the
  // title screen or a run (start or restart) begins.
  function resetSurprise() {
    for (const m of movers) if (m.def.rare) { show(m, false); m.wait = nextRoll(); }
  }

  // Dev mode: bring the Cloud 9 cloud in right now (if it isn't already on screen).
  function summonSurprise() {
    for (const m of movers) if (m.def.rare && m.w && !m.active) {
      m.x = W + 8; m.y = Math.round(rand(m.def.yRange)); m.wait = nextRoll(); show(m, true);
    }
  }

  function stepRare(m, dt, allowSurprise) {
    if (!m.active) {
      if ((m.wait -= dt) > 0) return;
      m.wait = nextRoll();
      if (!allowSurprise || Math.random() >= B.cloud9Chance) return;
      m.x = W + 8;                                   // just off the right edge
      m.y = Math.round(rand(m.def.yRange));
      show(m, true);
    }
    m.x -= m.speed * dt;
    if (m.x + m.w < 0) { show(m, false); return; }   // fully off the left side
    placeMover(m);
  }
  function placeMover(m) {
    const bob = m.def.bob ? Math.sin((m.t / m.def.bob.duration) * Math.PI * 2) * m.def.bob.px : 0;
    m.el.style.transform = `translate(${Math.round(m.x)}px, ${Math.round(m.y + bob)}px)`;
  }

  // ---------------------------------------------------------------- vignette zoom (title <-> game)
  // Scaled around the screen centre (the layer is the full stage), pixel-art rendering kept by the stage CSS.
  const VZ = B.vignetteZoom;
  const vig = { s: VZ.scale, a: 0 };   // hidden at load: the game starts on the title screen
  let vigTween = null;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  function drawVignette() {
    if (!vignetteEl) return;
    vignetteEl.style.visibility = vig.a <= 0.001 ? 'hidden' : '';
    vignetteEl.style.opacity = vig.a;
    vignetteEl.style.transform = vig.s === 1 ? '' : `scale(${vig.s})`;
    if (vignetteTwin) {   // the rainbow vignette twin zooms with it
      vignetteTwin.el.style.opacity = vig.a;
      vignetteTwin.el.style.transform = vignetteEl.style.transform;
    }
  }
  //   'in'   zoom in to frame the game (title -> game)
  //   'out'  zoom back out, then hide (game -> title)
  //   'hide' hidden right away
  function vignette(mode) {
    if (vigTween) { vigTween.kill(); vigTween = null; }   // fast clicks never stack tweens
    const quick = reduceMotion.matches;
    if (mode === 'in') {
      if (vig.a <= 0.001) vig.s = VZ.scale;   // from fully pushed out, unless it's mid zoom-out
      vigTween = gsap.to(vig, { s: 1, a: 1, duration: quick ? 0 : VZ.inDuration, ease: VZ.inEase, onUpdate: drawVignette, onComplete: () => { vigTween = null; drawVignette(); } });
    } else if (mode === 'out') {
      vigTween = gsap.to(vig, { s: VZ.scale, a: 0, duration: quick ? 0 : VZ.outDuration, ease: VZ.outEase, onUpdate: drawVignette, onComplete: () => { vigTween = null; drawVignette(); } });
    } else {
      Object.assign(vig, { s: VZ.scale, a: 0 });
    }
    drawVignette();
  }

  // ---------------------------------------------------------------- RAINBOW CLOUD 9 scenery
  // Every listed layer gets a "rainbow twin" right above it (same depth, same box, same scroll offset).
  // Twins are hidden until a wipe reveals them through a clip that moves with the rainbow band.
  // Extras (far-sky arc, sparkles, cloud-floor puffs, Cloud 9 logo clouds) only exist in this scenery.
  const RS = C.rainbowDash.scenery;
  const twins = [];   // { id, el, box }
  for (const id of RS.layers) {
    const def = B.layers.find(d => d.id === id);
    const base = stage.querySelector(`.bg-${id}`);
    if (!def || !base) continue;
    const [x1, y1, x2, y2] = def.box;
    const el = document.createElement('div');
    el.className = `bg-layer bg-rainbow bg-rainbow-${id}`;
    Object.assign(el.style, { left: `${x1}px`, top: `${y1}px`, width: `${x2 - x1}px`, height: `${y2 - y1}px`, visibility: 'hidden' });
    base.after(el);
    const L = layers.find(l => l.id === id);
    if (L) {   // scrolling: two copies, moved by place() together with the normal copies
      L.rbParts = [0, 1].map(() => {
        const c = document.createElement('div');
        c.className = 'bg-copy';
        Object.assign(c.style, { width: `${x2 - x1}px`, height: '100%', backgroundRepeat: 'no-repeat' });
        el.appendChild(c);
        return c;
      });
    }
    twins.push({ id, el, box: def.box, L, base });
  }
  vignetteTwin = twins.find(t => t.id === 'vignette') || null;

  // Scrolling extras use the same two-copy mechanism as the layers.
  function scrollingExtra(cls, top, height, before, after) {
    const el = document.createElement('div');
    el.className = `bg-layer bg-rainbow ${cls}`;
    Object.assign(el.style, { left: '0', top: `${top}px`, width: `${W}px`, height: `${height}px`, visibility: 'hidden' });
    if (before) before.before(el); else after.after(el);
    const L = { el, width: W, last: null, parts: [0, 1].map(() => {
      const c = document.createElement('div');
      c.className = 'bg-copy';
      Object.assign(c.style, { width: `${W}px`, height: '100%', backgroundRepeat: 'no-repeat' });
      el.appendChild(c);
      return c;
    }) };
    return L;
  }
  const hillsFarEl = stage.querySelector('.bg-hills-far');
  const grassTwin = twins.find(t => t.id === 'grass');
  // The arc sits just above the sky: the sun's spot, clouds, balloon and far cloud banks all pass in front of it.
  const skyTwin = twins.find(t => t.id === 'sky');
  const arcL = scrollingExtra('bg-rainbow-arc', 0, 1000, null, skyTwin ? skyTwin.el : stage.querySelector('.bg-sky'));
  const sparkleBox = document.createElement('div');                             // sparkles: in the sky, behind the far hills
  sparkleBox.className = 'bg-layer bg-rainbow bg-rainbow-sparkles';
  Object.assign(sparkleBox.style, { left: '0', top: '0', width: `${W}px`, height: `${H}px`, visibility: 'hidden' });
  hillsFarEl.before(sparkleBox);
  const flowersL = scrollingExtra('bg-rainbow-flowers', 1216, 64, null, grassTwin ? grassTwin.el : stage.querySelector('.bg-grass'));
  const band = document.createElement('div');                                    // the wipe band, on top of the background
  band.className = 'bg-layer bg-rainbow-band';
  const WP = RS.wipe;
  Object.assign(band.style, { left: '0', top: '0', width: `${WP.bandWidth}px`, height: `${H}px`, visibility: 'hidden', transformOrigin: '50% 50%' });
  flowersL.el.after(band);
  // Cloud 9 logo clouds: a little flock that drifts by during the mode, right above the usual rare one.
  const LC = RS.logoClouds;
  const flockBox = document.createElement('div');
  flockBox.className = 'bg-layer bg-rainbow bg-rainbow-logos';
  Object.assign(flockBox.style, { left: '0', top: '0', width: `${W}px`, height: `${H}px`, visibility: 'hidden' });
  (stage.querySelector('.bg-cloud9-cloud') || hillsFarEl).after(flockBox);
  const flock = [];

  // ---- pixel-art helpers (made once)
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const toUrl = canvas => new Promise(res => canvas.toBlob(b => res(b ? URL.createObjectURL(b) : canvas.toDataURL())));
  const AP = 8;   // one art pixel in stage px (the background art is 8x)

  // Recolour one layer (cropped to its box) pixel by pixel: brightness -> palette dark..light.
  function recolor(id, box) {
    const img = Assets.img(`bg:${id}`);
    const pal = RS.palette[id];
    if (!img || !pal) return null;
    const [x1, y1, x2, y2] = box, w = x2 - x1, h = y2 - y1;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (pal.bands) {
      // sky: stepped vertical gradient, each band a whole number of art pixels tall
      const bandH = Math.max(AP, Math.round(pal.horizon / pal.bands.length / AP) * AP);
      pal.bands.forEach((col, i) => {
        g.fillStyle = col;
        const top = i * bandH - y1;
        g.fillRect(0, top, w, i === pal.bands.length - 1 ? h - top : bandH);
      });
      return c;
    }
    g.drawImage(img, -x1, -y1);
    const data = g.getImageData(0, 0, w, h);
    const d = data.data;
    // By role: the most common colour -> main; darker colours -> darker; lighter ones -> lighter.
    const lum = (r, gg, b) => 0.299 * r + 0.587 * gg + 0.114 * b;
    const counts = new Map();
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    let mainKey = 0, best = -1;
    for (const [k, n] of counts) if (n > best) { best = n; mainKey = k; }
    const L0 = lum(mainKey >> 16, (mainKey >> 8) & 255, mainKey & 255);
    const map = new Map();
    for (const k of counts.keys()) {
      const L = lum(k >> 16, (k >> 8) & 255, k & 255);
      map.set(k, hex(k === mainKey ? pal.main : L < L0 ? pal.darker || pal.main : pal.lighter || pal.main));
    }
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const out = map.get((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
      d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2];
    }
    g.putImageData(data, 0, 0);
    return c;
  }

  // Big stepped rainbow arc (6 bands, bandArtPx art px each), drawn on the art-pixel grid.
  function makeArc() {
    const A = RS.arc, c = document.createElement('canvas');
    c.width = W; c.height = 1000;
    const g = c.getContext('2d');
    const bandPx = A.bandArtPx * AP, R = A.outerRadius;
    // Centre on a pixel boundary so the two halves mirror exactly (no odd column down the middle).
    const cx = Math.round(A.centerX / AP) * AP, cy = Math.round(A.centerY / AP) * AP;
    for (let y = 0; y < c.height; y += AP) for (let x = 0; x < W; x += AP) {
      const dx = x + AP / 2 - cx, dy = y + AP / 2 - cy;
      if (dy > 0) continue;
      const band = Math.floor((R - Math.hypot(dx, dy)) / bandPx);
      if (band < 0 || band >= A.colors.length) continue;
      g.fillStyle = A.colors[band];
      g.fillRect(x, y, AP, AP);
    }
    return c;
  }
  // Tiny sparkle puffs along the cloud floor: 1-art-px dots, or 2-art-px "+" puffs.
  function makeFlowers() {
    const F = RS.floorPuffs, c = document.createElement('canvas');
    c.width = W; c.height = 64;
    const g = c.getContext('2d');
    for (let i = 0; i < F.count; i++) {
      const x = Math.floor(Math.random() * (W / AP)) * AP;
      const y = Math.round((F.y[0] + Math.random() * (F.y[1] - F.y[0])) / AP) * AP - 1216;
      g.fillStyle = F.colors[i % F.colors.length];
      if (Math.random() < 0.5) g.fillRect(x, y, AP, AP);
      else { g.fillRect(x, y - AP, AP, AP * 3); g.fillRect(x - AP, y, AP * 3, AP); }
    }
    return c;
  }
  // The wipe band: a puffy white cloud bank (bumpy pixel edges on both sides) with a rainbow stripe
  // hugging its LEFT (leading, for the wipe in) edge. The wipe back flips it so the stripe leads again.
  function makeBand() {
    const c = document.createElement('canvas');
    c.width = WP.bandWidth; c.height = H;
    const g = c.getContext('2d');
    const R = WP.bump, stripeW = WP.rainbow.length * AP;
    const bumpAt = y => { const yy = (y % (2 * R)) - R; return Math.round((R - Math.sqrt(Math.max(0, R * R - yy * yy))) / AP) * AP; };
    for (let y = 0; y < H; y += AP) {
      const left = stripeW + bumpAt(y);                      // cloud's leading edge
      const right = WP.bandWidth - bumpAt(y + R);            // trailing edge, bumps offset half a step
      WP.rainbow.forEach((col, i) => { g.fillStyle = col; g.fillRect(left - stripeW + i * AP, y, AP, AP); });
      g.fillStyle = WP.cloud;
      g.fillRect(left, y, right - left, AP);
      g.fillStyle = WP.shade;                                // a soft shading step inside the trailing edge
      g.fillRect(right - 2 * AP, y, AP, AP);
    }
    return c;
  }

  // 4-point star, 3x3 art px
  function makeSparkle() {
    const c = document.createElement('canvas');
    c.width = c.height = AP * 3;
    const g = c.getContext('2d');
    g.fillStyle = RS.sparkles.color;
    g.fillRect(AP, 0, AP, AP * 3); g.fillRect(0, AP, AP * 3, AP);
    return c;
  }

  const sparkles = [];
  const SP = RS.sparkles;
  // Everything is built once after the art has loaded, a layer at a time so the page never stalls.
  let sceneryReady = false;
  if (window.Assets) Assets.ready.then(async () => {
    const pause = () => new Promise(r => setTimeout(r, 0));
    for (const t of twins) {
      const own = Assets.img(`bgr:${t.id}`);   // hand-drawn version wins
      let url, size, pos;
      if (own) {
        url = own.src; size = `${W}px ${H}px`; pos = `-${t.box[0]}px -${t.box[1]}px`;
      } else {
        const c = recolor(t.id, t.box);
        if (!c) continue;
        url = await toUrl(c); size = `${c.width}px ${c.height}px`; pos = '0 0';
        await pause();
      }
      const targets = t.L ? t.L.rbParts : [t.el];
      for (const el of targets) Object.assign(el.style, { backgroundImage: `url("${url}")`, backgroundSize: size, backgroundPosition: pos, backgroundRepeat: 'no-repeat' });
    }
    const arcUrl = await toUrl(makeArc()), flowerUrl = await toUrl(makeFlowers()), sparkUrl = await toUrl(makeSparkle());
    band.style.backgroundImage = `url("${await toUrl(makeBand())}")`;
    const logo = Assets.img('bg:cloud9-cloud');
    if (logo) for (let i = 0; i < LC.count; i++) {
      const el = document.createElement('div');
      Object.assign(el.style, { position: 'absolute', left: '0', top: '0', width: `${logo.naturalWidth}px`, height: `${logo.naturalHeight}px`, backgroundImage: `url("${logo.src}")`, backgroundRepeat: 'no-repeat' });
      flockBox.appendChild(el);
      flock.push({ el, w: logo.naturalWidth, x: 0, y: 0, k: 1, wait: 0 });
    }
    for (const p of arcL.parts) Object.assign(p.style, { backgroundImage: `url("${arcUrl}")`, opacity: RS.arc.opacity });
    for (const p of flowersL.parts) p.style.backgroundImage = `url("${flowerUrl}")`;
    for (let i = 0; i < SP.count; i++) {
      const el = document.createElement('div');
      Object.assign(el.style, { position: 'absolute', left: '0', top: '0', width: `${AP * 3}px`, height: `${AP * 3}px`, backgroundImage: `url("${sparkUrl}")`, opacity: 0 });
      sparkleBox.appendChild(el);
      sparkles.push({ el, x: 0, y: 0, life: 0, dur: 1, wait: rand(SP.wait) });
    }
    sceneryReady = true;
  });

  // ---- wipe state: rainbow scenery shows from clipX to the right edge (W = none, 0 = everywhere)
  const rbw = { on: false, clipX: W, band: W, details: 0, back: false };
  let wipeTween = null;
  const rainbowEls = () => [...twins.map(t => t.el), arcL.el, sparkleBox, flowersL.el, flockBox];
  function drawRainbow() {
    const vis = rbw.on ? '' : 'hidden';
    const clip = `inset(0 0 0 ${Math.max(0, Math.round(rbw.clipX))}px)`;
    for (const el of rainbowEls()) { el.style.visibility = vis; el.style.clipPath = rbw.on && rbw.clipX > 0 ? clip : ''; }
    for (const el of [arcL.el, sparkleBox, flowersL.el]) el.style.opacity = rbw.details;
    // No sun in the Cloud 9 sky: it's cut away by the same wipe (only left of clipX keeps it).
    for (const st of statics) if (st.def.id === 'sun') {
      const left = st.def.at[0], w = st.el.offsetWidth || 0;
      const cut = rbw.on ? Math.max(0, Math.min(w, left + w - Math.round(rbw.clipX))) : 0;
      st.el.style.clipPath = cut > 0 ? `inset(0 ${cut}px 0 0)` : '';
    }
    const showBand = rbw.on && rbw.band > -WP.bandWidth && rbw.band < W;
    band.style.visibility = showBand ? '' : 'hidden';
    band.style.transform = `translateX(${Math.round(rbw.band)}px)${rbw.back ? ' scaleX(-1)' : ''}`;   // rainbow edge always leads
    if (vignetteTwin) {   // the vignette twin follows the vignette's zoom
      vignetteTwin.el.style.opacity = vig.a;
      vignetteTwin.el.style.transform = vignetteEl.style.transform;
    }
  }
  //   'in'  : band sweeps right -> left; right of it = rainbow. onDone when it finishes.
  //   'out' : band sweeps left -> right back to normal; the extras fade out.
  //   'off' : normal scenery right away (death, restart, title).
  function rainbowScenery(mode, onDone) {
    if (wipeTween) { wipeTween.kill(); wipeTween = null; }
    const quick = reduceMotion.matches;
    const follow = () => { rbw.clipX = Math.min(W, Math.max(0, rbw.band + WP.bandWidth / 2)); drawRainbow(); };
    if (mode === 'in') {
      Object.assign(rbw, { on: true, band: W, clipX: W, details: 1, back: false });
      // the logo clouds start spread across the sky at different heights
      flock.forEach((f, i) => {
        f.x = W * (0.12 + 0.85 * (i + Math.random() * 0.5) / flock.length);
        f.y = Math.round((LC.yRange[0] + (LC.yRange[1] - LC.yRange[0]) * ((i + 0.5) / flock.length)) / AP) * AP;
        f.k = rand(LC.speed); f.wait = 0;
      });
      wipeTween = gsap.to(rbw, { band: -WP.bandWidth, duration: quick ? 0 : WP.duration, ease: WP.ease, onUpdate: follow,
        onComplete: () => { wipeTween = null; rbw.clipX = 0; rbw.band = -WP.bandWidth; drawRainbow(); if (onDone) onDone(); } });
    } else if (mode === 'out' && rbw.on) {
      rbw.band = -WP.bandWidth;
      rbw.back = true;
      wipeTween = gsap.timeline({ onUpdate: follow, onComplete: () => { wipeTween = null; Object.assign(rbw, { on: false, clipX: W, band: W, details: 0 }); drawRainbow(); } })
        .to(rbw, { band: W, duration: quick ? 0 : WP.duration, ease: WP.ease }, 0)
        .to(rbw, { details: 0, duration: quick ? 0 : RS.detailsFadeOut, ease: 'sine.out' }, 0);
    } else {
      Object.assign(rbw, { on: false, clipX: W, band: W, details: 0 });
      for (const s of sparkles) { s.life = 0; s.wait = rand(SP.wait); s.el.style.opacity = 0; }
    }
    drawRainbow();
  }

  // Cloud 9 logo clouds drift left at slightly different speeds (based on the usual one's speed), and
  // come back from the right at a new height while the mode lasts.
  function updateFlock(dt) {
    const rare = movers.find(m => m.def.rare);
    const base = rare ? rare.speed : 10;
    for (const f of flock) {
      if (f.wait > 0) { f.wait -= dt; if (f.wait > 0) continue; f.x = W + 8; f.y = Math.round(rand(LC.yRange) / AP) * AP; f.k = rand(LC.speed); }
      f.x -= base * f.k * dt;
      if (f.x + f.w < 0) { f.wait = rand(LC.respawnDelay); continue; }
      f.el.style.transform = `translate(${Math.round(f.x)}px, ${f.y}px)`;
    }
  }

  // Sparkles fade in and out at random spots in the sky, drifting with the far clouds.
  function updateSparkles(dt, farOff) {
    if (!rbw.on || !sceneryReady) return;
    for (const s of sparkles) {
      if (s.life <= 0) {
        if ((s.wait -= dt) > 0) continue;
        s.x = Math.random() * W; s.y = Math.round(rand(SP.yRange) / AP) * AP;
        s.dur = rand(SP.life); s.life = s.dur;
      }
      s.life -= dt;
      if (s.life <= 0) { s.wait = rand(SP.wait); s.el.style.opacity = 0; continue; }
      const x = ((((s.x - farOff) % W) + W) % W);
      s.el.style.opacity = Math.sin(Math.PI * (1 - s.life / s.dur)).toFixed(2);
      s.el.style.transform = `translate(${Math.round(x / AP) * AP}px, ${s.y}px)`;
    }
  }

  // ---------------------------------------------------------------- draw order (config.depths)
  const D = C.depths;
  for (const el of stage.querySelectorAll('.bg-layer')) el.style.zIndex = D.background;
  if (vignetteEl) vignetteEl.style.zIndex = D.vignette;   // above the whole game world, below HUD + UI
  if (vignetteTwin) vignetteTwin.el.style.zIndex = D.vignette;
  const setZ = (id, z) => { const el = document.getElementById(id); if (el) el.style.zIndex = z; };
  setZ('game', D.world);
  setZ('title-layer', D.title);
  setZ('gameover-layer', D.gameOver);
  setZ('fs-button', D.ui);

  // Called every frame by game.js.
  //   groundSpeed: px/s of the grass/obstacles during a run, or null when nothing is running
  //                (title screen, game over): then every layer drifts at its titleSpeed.
  //   grassPx:     the grass offset, already rounded (game.js locks it to the obstacles).
  //   still:       reduced motion: everything eases to a stop.
  //   allowSurprise: false during transitions, so the Cloud 9 cloud can't appear then.
  function updateBackground(dt, { groundSpeed = null, grassPx = 0, still = false, allowSurprise = true } = {}) {
    const ease = Math.min(1, dt / B.smoothing);
    const target = def => still ? 0 : groundSpeed == null ? (def.titleSpeed || 0) : groundSpeed * (def.factor || 0);
    for (const L of layers) {
      if (L.id === 'grass') { place(L, grassPx); continue; }
      L.speed += (target(L.def) - L.speed) * ease;
      L.off += L.speed * dt;
      place(L, Math.round(L.off));
    }
    // Rainbow extras: the arc drifts with the far clouds, the flowers move exactly with the grass.
    const far = layers.find(l => l.id === 'clouds-far');
    if (rbw.on) {
      place(arcL, Math.round(far ? far.off : 0));
      place(flowersL, grassPx);
      updateSparkles(dt, far ? far.off : 0);
      updateFlock(dt);
    }
    for (const m of movers) {
      if (!m.w) continue;
      m.speed += (target(m.def) - m.speed) * ease;
      if (m.def.rare) { stepRare(m, dt, allowSurprise); continue; }
      if (m.wait > 0) {
        // Off screen: wait, then come back from the right at a new height.
        m.wait -= dt;
        if (m.wait <= 0) { m.x = W; m.y = Math.round(rand(m.def.yRange)); m.t = 0; }
        else continue;
      }
      m.x -= m.speed * dt;
      if (!still) m.t += dt;
      if (m.x + m.w < 0) m.wait = rand(m.def.respawnDelay);
      placeMover(m);
    }
  }

  // ---------------------------------------------------------------- fit to window (16:9, letterboxed)
  let scale = 1;
  function fit() {
    scale = Math.min(innerWidth / W, innerHeight / H);
    const left = Math.round((innerWidth - W * scale) / 2);
    const top = Math.round((innerHeight - H * scale) / 2);
    stage.style.transform = `translate(${left}px, ${top}px) scale(${scale})`;
    dispatchEvent(new CustomEvent('stage:resize', { detail: { scale } }));
  }
  addEventListener('resize', fit);

  // ---------------------------------------------------------------- fullscreen (never automatic)
  const fsBtn = document.getElementById('fs-button');
  const F = C.fullscreenButton;
  Object.assign(fsBtn.style, {
    left: `${W - F.margin - F.size}px`, top: `${F.margin}px`, width: `${F.size}px`, height: `${F.size}px`,
  });
  // 12x12 pixel icons: corner brackets pointing out (enter) or in (exit).
  const ENTER = ['111100001111', '100000000001', '100000000001', '100000000001', '000000000000', '000000000000',
                 '000000000000', '000000000000', '100000000001', '100000000001', '100000000001', '111100001111'];
  const EXIT =  ['000100001000', '000100001000', '000100001000', '111100001111', '000000000000', '000000000000',
                 '000000000000', '000000000000', '111100001111', '000100001000', '000100001000', '000100001000'];
  const svg = rows => `<svg viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true">${
    rows.flatMap((r, y) => [...r].map((b, x) => b === '1' ? `<rect x="${x}" y="${y}" width="1" height="1"/>` : '')).join('')}</svg>`;
  const isFullscreen = () => !!document.fullscreenElement;
  function updateFsIcon() {
    fsBtn.innerHTML = svg(isFullscreen() ? EXIT : ENTER);
    fsBtn.setAttribute('aria-label', isFullscreen() ? 'Exit fullscreen' : 'Enter fullscreen');
  }
  // Only ever called from a click or key handler.
  function toggleFullscreen() {
    if (isFullscreen()) document.exitFullscreen?.();
    else if (document.fullscreenEnabled) document.documentElement.requestFullscreen().catch(() => {});
  }
  // Keep the click from reaching anything behind the button (title intro skip, game input).
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'touchstart']) {
    fsBtn.addEventListener(type, e => e.stopPropagation());
  }
  fsBtn.addEventListener('click', e => {
    e.stopPropagation();
    toggleFullscreen();
    fsBtn.blur();  // so a later Space/Enter doesn't press it again
  });
  document.addEventListener('fullscreenchange', () => { updateFsIcon(); fit(); });
  if (!document.fullscreenEnabled) fsBtn.hidden = true;
  updateFsIcon();

  window.Stage = {
    el: stage,
    W, H,
    get scale() { return scale; },
    updateBackground,
    resetSurprise,
    rainbowScenery,
    rainbowSceneryOn: () => rbw.on && rbw.clipX < W / 2,   // mostly showing the Cloud 9 scenery
    vignette,
    summonSurprise,
    toggleFullscreen,
    fit,
  };
  fit();
  updateBackground(0, { grassPx: 0 });
  drawVignette();
})();
