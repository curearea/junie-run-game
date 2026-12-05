/* The shared 2560x1440 stage: letterboxed scaling, the scrolling background
 * (sky, clouds, vignette, grass) and the fullscreen button.
 * game.js drives the background scroll every frame (see Stage.setScroll).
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

  // ---------------------------------------------------------------- background layers
  const B = C.background;
  function cropTo(el, name, x1, y1) {
    Object.assign(el.style, {
      backgroundImage: `url("${B.art}${name}.png")`,
      backgroundSize: `${W}px ${H}px`,
      backgroundPosition: `-${x1}px -${y1}px`,
      backgroundRepeat: 'no-repeat',
    });
  }
  function makeLayer(name, copies) {
    const [x1, y1, x2, y2] = B[name].box;
    const el = document.createElement('div');
    el.className = `bg-layer bg-${name}`;
    Object.assign(el.style, { left: `${x1}px`, top: `${y1}px`, width: `${x2 - x1}px`, height: `${y2 - y1}px` });
    const parts = [];
    if (copies) {
      for (let i = 0; i < 2; i++) {
        const c = document.createElement('div');
        c.className = 'bg-copy';
        Object.assign(c.style, { width: `${x2 - x1}px`, height: '100%' });
        cropTo(c, name, x1, y1);
        el.appendChild(c);
        parts.push(c);
      }
    } else {
      cropTo(el, name, x1, y1);
    }
    return { el, parts, width: x2 - x1 };
  }
  const layers = {
    sky: makeLayer('sky', false),
    clouds: makeLayer('clouds', true),
    vignette: makeLayer('vignette', false),
    grass: makeLayer('grass', true),
  };
  const first = stage.firstChild;
  for (const k of ['sky', 'clouds', 'vignette', 'grass']) stage.insertBefore(layers[k].el, first);

  // Two copies exactly one width apart, positioned from one shared, already-rounded offset.
  const last = { clouds: null, grass: null };
  function place(name, offsetPx) {
    const L = layers[name];
    const o = ((offsetPx % L.width) + L.width) % L.width;
    if (o === last[name]) return;
    last[name] = o;
    L.parts[0].style.transform = `translate(${-o}px, 0)`;
    L.parts[1].style.transform = `translate(${L.width - o}px, 0)`;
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
    // offsets are in stage px; they are rounded once here so both copies stay exactly one width apart.
    setScroll(cloudOffset, grassOffset) {
      place('clouds', Math.round(cloudOffset));
      place('grass', Math.round(grassOffset));
    },
    toggleFullscreen,
    fit,
  };
  fit();
  Stage.setScroll(0, 0);
})();
