/* Game over panel: drops in after a death, offers RESTART or TITLE.
 * Shown when game.js enters its 'gameover' state (after the death pause and,
 * for a top-10 score, the name entry).
 */
(() => {
  'use strict';
  const C = window.JUNIE_CONFIG;
  const G = C.gameOver, B = C.buttons;
  const layerEl = document.getElementById('gameover-layer');
  if (!layerEl || !window.gsap) return;

  // ---------------------------------------------------------------- DOM (built once)
  const panel = document.createElement('div');
  panel.className = 'go-panel';
  panel.innerHTML = `
    <h2>GAME OVER</h2>
    <p class="go-score">SCORE <span data-score>0</span></p>
    <p class="go-best">BEST <span data-best>0</span></p>
    <div class="go-buttons"></div>`;
  layerEl.appendChild(panel);
  const scoreEl = panel.querySelector('[data-score]');
  const bestEl = panel.querySelector('[data-best]');

  const buttons = {};
  for (const [key, label] of [['restart', 'RESTART'], ['title', 'TITLE']]) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'go-button placeholder';
    el.textContent = label;
    el.setAttribute('aria-label', label === 'TITLE' ? 'Back to title' : 'Restart');
    Object.assign(el.style, { width: `${G.buttonSize[0]}px`, height: `${G.buttonSize[1]}px` });
    panel.querySelector('.go-buttons').appendChild(el);
    buttons[key] = { el, s: { hover: 1 } };
    useArtIfPresent(key, el);
  }

  // Use assets/ui/btn-*.png when it exists. Art in the same full-canvas 8x format is cropped to its visible box.
  function useArtIfPresent(key, el) {
    const img = new Image();
    img.onload = () => {
      let box = [0, 0, img.naturalWidth, img.naturalHeight];
      try {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        const x = c.getContext('2d');
        x.drawImage(img, 0, 0);
        const d = x.getImageData(0, 0, c.width, c.height).data;
        let x1 = c.width, y1 = c.height, x2 = -1, y2 = -1;
        for (let y = 0; y < c.height; y++) for (let i = 0; i < c.width; i++) {
          if (d[(y * c.width + i) * 4 + 3] > 0) { if (i < x1) x1 = i; if (i > x2) x2 = i; if (y < y1) y1 = y; if (y > y2) y2 = y; }
        }
        if (x2 >= 0) box = [x1, y1, x2 + 1, y2 + 1];
      } catch { /* can't read pixels (e.g. opened from file://): use the whole image */ }
      const [x1, y1, x2, y2] = box;
      const bw = x2 - x1, bh = y2 - y1;
      const fit = Math.min(1, G.buttonSize[0] / bw, G.buttonSize[1] / bh);
      el.classList.remove('placeholder');
      el.textContent = '';
      Object.assign(el.style, {
        width: `${Math.round(bw * fit)}px`, height: `${Math.round(bh * fit)}px`,
        backgroundImage: `url("${img.src}")`,
        backgroundSize: `${Math.round(img.naturalWidth * fit)}px ${Math.round(img.naturalHeight * fit)}px`,
        backgroundPosition: `-${Math.round(x1 * fit)}px -${Math.round(y1 * fit)}px`,
      });
    };
    img.src = G.art[key];
  }

  // ---------------------------------------------------------------- render (rounded to whole px)
  const ps = { y: 0 };
  function render() {
    panel.style.transform = `translate(-50%, ${Math.round(ps.y)}px)`;
    for (const k in buttons) buttons[k].el.style.transform = `scale(${buttons[k].s.hover})`;
  }

  // ---------------------------------------------------------------- show / hide
  let mode = 'hidden';   // hidden | in | ready | leaving
  let shownAt = 0;
  let tl = null;

  function killAll() {
    if (tl) { tl.kill(); tl = null; }
    gsap.killTweensOf([ps, ...Object.values(buttons).map(b => b.s)]);
  }

  function show() {
    killAll();
    const r = window.JunieRun.getResult();
    scoreEl.textContent = r.score;
    bestEl.textContent = Math.max(r.best, r.score);
    for (const k in buttons) { buttons[k].s.hover = 1; buttons[k].el.disabled = false; }
    layerEl.hidden = false;
    gsap.ticker.remove(render);
    gsap.ticker.add(render);
    shownAt = performance.now();
    mode = 'in';
    ps.y = G.drop.fromY;
    tl = gsap.to(ps, { y: 0, duration: G.drop.duration, ease: G.drop.ease, onComplete: () => { tl = null; mode = 'ready'; } });
    render();
  }

  function hide() {
    killAll();
    mode = 'hidden';
    layerEl.hidden = true;
    gsap.ticker.remove(render);
  }

  const inputLocked = () => mode === 'hidden' || mode === 'leaving' || performance.now() - shownAt < G.inputLock * 1000;

  // Panel exits first, then the action runs.
  function leave(action) {
    if (inputLocked()) return;
    mode = 'leaving';
    for (const k in buttons) buttons[k].el.disabled = true;
    killAll();
    tl = gsap.to(ps, {
      y: G.exit.toY, duration: G.exit.duration, ease: G.exit.ease,
      onComplete: () => { tl = null; action(); },
    });
  }
  const restart = () => leave(() => window.JunieRun.restart());
  const toTitle = () => leave(() => window.JunieRun.toTitle());

  // ---------------------------------------------------------------- input (attached once)
  for (const [key, action] of [['restart', restart], ['title', toTitle]]) {
    const { el, s } = buttons[key];
    let over = false;
    const scaleTo = (v, d, ease = 'power2.out') => { if (!inputLocked()) gsap.to(s, { hover: v, duration: d, ease, overwrite: 'auto' }); };
    el.addEventListener('pointerenter', () => { over = true; scaleTo(B.hover, B.hoverDuration); });
    el.addEventListener('pointerleave', () => { over = false; gsap.to(s, { hover: 1, duration: B.hoverDuration, overwrite: 'auto' }); });
    el.addEventListener('pointerdown', e => { e.stopPropagation(); scaleTo(B.press, B.pressDuration); });
    el.addEventListener('pointerup', () => scaleTo(over ? B.hover : 1, B.releaseDuration, 'back.out(3)'));
    el.addEventListener('click', e => { e.stopPropagation(); action(); });
  }

  // Capture phase: runs before game.js's key handler.
  addEventListener('keydown', e => {
    if (mode === 'hidden') return;
    const k = e.code;
    if (!['KeyR', 'KeyT', 'Space', 'Enter'].includes(k)) return;  // F, M etc. still work
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (k === 'KeyT') toTitle(); else restart();
  }, true);

  addEventListener('junierun:state', e => {
    if (e.detail === 'gameover') show(); else if (mode !== 'hidden') hide();
  });
})();
