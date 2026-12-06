/* Game over panel: drops in after a death, offers RESTART or TITLE.
 * Shown when game.js enters its 'gameover' state (after the death pause).
 *
 * If the score makes the top 10 on either leaderboard (scores.js), the panel first shows
 * "NEW HIGH SCORE!" with a real text box to type a name (so laptop and phone/tablet keyboards work).
 * Enter / OK saves, Esc / SKIP skips. While the box is open, no game shortcut fires. The text box is
 * only in the page while the entry is open. Afterwards RESTART / TITLE appear, with the placing
 * ("#3 TODAY   #7 ALL-TIME") if the score was saved.
 */
(() => {
  'use strict';
  const C = window.JUNIE_CONFIG;
  const G = C.gameOver, B = C.buttons, SC = C.scores;
  const layerEl = document.getElementById('gameover-layer');
  if (!layerEl || !window.gsap) return;

  const INK = '#2a1a0a', RED = '#e23b3b', DARK = '#111';
  const FIELD_PX = 7;   // pixel-font size of the typed name (one glyph = 6 x FIELD_PX wide)

  // ---------------------------------------------------------------- DOM (built once)
  const panel = document.createElement('div');
  panel.className = 'go-panel';
  panel.innerHTML = `
    <h2>GAME OVER</h2>
    <p class="go-score">SCORE <span data-score>0</span></p>
    <p class="go-best">BEST <span data-best>0</span></p>
    <p class="go-coins">COINS <span data-coins>0</span></p>
    <div class="go-entry" hidden>
      <div class="go-entry-title"></div>
      <div class="go-field"></div>
      <div class="go-msg" hidden></div>
      <div class="go-entry-buttons">
        <button type="button" class="go-small go-ok" aria-label="Save name"></button>
        <button type="button" class="go-small go-skip" aria-label="Skip saving"></button>
      </div>
    </div>
    <div class="go-ranks" hidden></div>
    <div class="go-buttons"></div>`;
  layerEl.appendChild(panel);
  const scoreEl = panel.querySelector('[data-score]');
  const bestEl = panel.querySelector('[data-best]');
  const coinsEl = panel.querySelector('[data-coins]');
  const entryEl = panel.querySelector('.go-entry');
  const fieldEl = panel.querySelector('.go-field');
  const msgEl = panel.querySelector('.go-msg');
  const ranksEl = panel.querySelector('.go-ranks');
  const buttonsEl = panel.querySelector('.go-buttons');
  const okEl = panel.querySelector('.go-ok'), skipEl = panel.querySelector('.go-skip');
  entryEl.querySelector('.go-entry-title').appendChild(PixelFont.make('NEW HIGH SCORE!', { px: 8, color: RED, outline: DARK }));
  msgEl.appendChild(PixelFont.make('PLEASE CHOOSE ANOTHER NAME', { px: 5, color: RED }));
  okEl.appendChild(PixelFont.make('OK', { px: 8, color: '#fff', outline: DARK }));
  skipEl.appendChild(PixelFont.make('SKIP', { px: 8, color: '#fff', outline: DARK }));
  // The pixel-font copy of the typed text, drawn exactly over the (invisible) text of the input.
  const fieldText = PixelFont.make('', { px: FIELD_PX });
  fieldText.classList.add('go-field-text');
  fieldEl.appendChild(fieldText);
  for (const b of [okEl, skipEl]) b.addEventListener('pointerdown', e => e.stopPropagation());
  okEl.addEventListener('click', e => { e.stopPropagation(); saveName(); });
  skipEl.addEventListener('click', e => { e.stopPropagation(); skipName(); });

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

  // Use assets/ui/btn-*.png when it exists (preloaded and measured by preload.js).
  // Art in the same full-canvas 8x format is cropped to its visible box.
  function useArtIfPresent(key, el) {
    Assets.ready.then(() => {
      const img = Assets.img(`ui:${key}`);
      if (!img) return;
      const [x1, y1, x2, y2] = Assets.box(`ui:${key}`) || [0, 0, img.naturalWidth, img.naturalHeight];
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
    });
  }

  // ---------------------------------------------------------------- typed name entry
  let input = null;          // the <input>, only in the page while the entry is open
  let lastInputAt = 0;
  let score = 0;
  let focusTimer = null;

  function drawField() {
    const v = input ? input.value : '';
    PixelFont.draw(fieldText, v || 'YOUR NAME', { px: FIELD_PX, color: v ? INK : 'rgba(42, 26, 10, 0.35)' });
  }

  function openEntry() {
    input = document.createElement('input');
    Object.assign(input, { type: 'text', className: 'go-input', maxLength: SC.nameMax, value: Scores.lastName(), spellcheck: false });
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('autocapitalize', 'characters');
    input.setAttribute('enterkeyhint', 'done');
    input.setAttribute('aria-label', 'Your name for the leaderboard');
    input.addEventListener('input', () => {
      // Letters, numbers and spaces only (keeping the caret where it was).
      const clean = Scores.typed(input.value);
      if (clean !== input.value) {
        const pos = Math.max(0, (input.selectionStart || 0) - (input.value.length - clean.length));
        input.value = clean;
        input.setSelectionRange(pos, pos);
      }
      msgEl.hidden = true;
      lastInputAt = performance.now();
      drawField();
    });
    input.addEventListener('pointerdown', e => e.stopPropagation());
    fieldEl.insertBefore(input, fieldText);
    msgEl.hidden = true;
    entryEl.hidden = false;
    buttonsEl.hidden = true;
    drawField();
    // Focus once the input lock is over, so a jump key still held from the run doesn't type over the name.
    focusTimer = gsap.delayedCall(G.inputLock, () => { focusTimer = null; focusInput(); });
  }
  function focusInput() {
    if (!input) return;
    input.focus({ preventScroll: true });
    input.select();   // pre-filled name fully selected: just start typing over it
  }

  function saveName() {
    if (!input || mode !== 'entry') return;
    const name = Scores.cleanName(input.value);
    if (Scores.isBlocked(name)) {
      msgEl.hidden = false;
      focusInput();
      return;
    }
    const res = Scores.save(name, score);
    window.JunieRun.sfx('save');
    closeEntry(res);
  }
  function skipName() {
    if (!input || mode !== 'entry') return;
    closeEntry(null);
  }

  function removeInput() {
    if (focusTimer) { focusTimer.kill(); focusTimer = null; }
    if (input) { input.blur(); input.remove(); input = null; }
  }

  function closeEntry(res) {
    removeInput();
    entryEl.hidden = true;
    bestEl.textContent = Math.max(score, Scores.best());
    if (res) showRanks(res);
    buttonsEl.hidden = false;
    // RESTART / TITLE unlock a moment later, so the Enter that saved doesn't also restart.
    unlockAt = performance.now() + G.afterSaveLock * 1000;
    mode = 'ready';
  }

  function showRanks({ dailyRank, allTimeRank }) {
    ranksEl.innerHTML = '';
    const parts = [];
    if (dailyRank) parts.push(`#${dailyRank} TODAY`);
    if (allTimeRank) parts.push(`#${allTimeRank} ALL-TIME`);
    if (!parts.length) { ranksEl.hidden = true; return; }
    ranksEl.appendChild(PixelFont.make(parts.join('   '), { px: 6, color: '#2f6b2a' }));
    ranksEl.hidden = false;
  }

  // ---------------------------------------------------------------- render (rounded to whole px)
  const ps = { y: 0 };
  function render() {
    panel.style.transform = `translate(-50%, ${Math.round(ps.y)}px)`;
    for (const k in buttons) buttons[k].el.style.transform = `scale(${buttons[k].s.hover})`;
    // Unattended booth: an abandoned name entry saves itself (or skips, if the name isn't allowed).
    if (mode === 'entry' && performance.now() - lastInputAt > SC.entryTimeout * 1000) {
      if (input && Scores.isBlocked(Scores.cleanName(input.value))) skipName(); else saveName();
    }
  }

  // ---------------------------------------------------------------- show / hide
  let mode = 'hidden';   // hidden | in | entry | ready | leaving
  let shownAt = 0, unlockAt = 0;
  let tl = null;

  function killAll() {
    if (tl) { tl.kill(); tl = null; }
    gsap.killTweensOf([ps, ...Object.values(buttons).map(b => b.s)]);
  }

  function show() {
    killAll();
    const r = window.JunieRun.getResult();
    score = r.score;
    scoreEl.textContent = score;
    bestEl.textContent = Math.max(r.best, score);
    coinsEl.textContent = r.coins || 0;

    const q = Scores.qualifies(score);
    const wantsEntry = q.allTime || q.daily;
    removeInput();
    ranksEl.hidden = true;
    entryEl.hidden = true;
    buttonsEl.hidden = false;
    for (const k in buttons) { buttons[k].s.hover = 1; buttons[k].el.disabled = false; }

    layerEl.hidden = false;
    gsap.ticker.remove(render);
    gsap.ticker.add(render);
    shownAt = lastInputAt = performance.now();
    unlockAt = shownAt + G.inputLock * 1000;
    mode = wantsEntry ? 'entry' : 'in';
    if (wantsEntry) openEntry();
    ps.y = G.drop.fromY;
    tl = gsap.to(ps, { y: 0, duration: G.drop.duration, ease: G.drop.ease, onComplete: () => { tl = null; if (mode === 'in') mode = 'ready'; } });
    render();
  }

  function hide() {
    removeInput();   // the text box never stays in the page
    killAll();
    mode = 'hidden';
    layerEl.hidden = true;
    gsap.ticker.remove(render);
  }

  const inputLocked = () => mode === 'hidden' || mode === 'leaving' || mode === 'entry' || performance.now() < unlockAt;

  // The panel leaves while the game's restart / back-to-title transition runs alongside it.
  function leave(action) {
    if (inputLocked()) return;
    mode = 'leaving';
    for (const k in buttons) buttons[k].el.disabled = true;
    killAll();
    tl = gsap.to(ps, {
      y: G.exit.toY, duration: G.exit.duration, ease: G.exit.ease,
      onComplete: () => { tl = null; hide(); },
    });
    action();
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

    if (mode === 'entry') {
      // The name box owns the keyboard: no game shortcut fires (Space, R, T, F, H, arrows, S, Shift+R...).
      // Only Enter (save) and Esc (skip) do anything; every other key just types.
      e.stopImmediatePropagation();
      lastInputAt = performance.now();
      if (!input || focusTimer) { e.preventDefault(); return; }   // not focusable yet (input lock)
      if (k === 'Enter' || k === 'NumpadEnter') { e.preventDefault(); if (!e.repeat) saveName(); return; }
      if (k === 'Escape') { e.preventDefault(); if (!e.repeat) skipName(); return; }
      if (k === 'Tab') { e.preventDefault(); return; }
      // Focus wandered off (a click elsewhere): bring it back, and the key still lands in the box.
      if (e.target !== input) input.focus({ preventScroll: true });
      return;
    }

    if (!['KeyR', 'KeyT', 'Space', 'Enter'].includes(k)) return;  // F, M etc. still work
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (k === 'KeyT') toTitle(); else restart();
  }, true);

  addEventListener('junierun:state', e => {
    if (e.detail === 'gameover') show();
    else if (mode !== 'hidden' && mode !== 'leaving') hide();  // a leaving panel hides itself when its exit ends
  });
})();
