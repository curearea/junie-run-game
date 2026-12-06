/* Animated title screen for Junie Run (GSAP).
 *
 * Sits on the shared stage (stage.js) above the background and game canvas.
 * Every art PNG is a full 2560x1440 canvas, so each piece is cropped to its
 * bounding box; that makes the box centre the natural pivot.
 *
 * All tweens animate plain number objects. One ticker writes them to the DOM
 * each frame, rounding x/y to whole pixels so the pixel art never shimmers.
 *
 * Flow: title (intro → idle) → PLAY → exit animation → run starts.
 * LEADERBOARD / DAILY open a leaderboard panel (all-time / today) while the sign and buttons slide away.
 * Hidden booth admin: hold Shift+R for 3 s to get a "Reset all scores?" prompt.
 * Timings live in config.js (JUNIE_CONFIG.title, .boards, .scores).
 */
(() => {
  'use strict';
  const JC = window.JUNIE_CONFIG;
  const TITLE = JC.title;
  const BTN = JC.buttons;

  // ---------------------------------------------------------------------------
  // Build the DOM (once)
  // ---------------------------------------------------------------------------
  const root = document.getElementById('title-layer');
  if (!root || !window.gsap) return;
  Assets.ready.then(init);

  function init() {
  const SW = JC.stage.w, SH = JC.stage.h;
  // ---------------------------------------------------------------------------
  // Button actions
  // ---------------------------------------------------------------------------
  function startGame() {
    if (window.JunieRun) window.JunieRun.play();
  }

  // LEADERBOARD = all-time top 10, DAILY = today's top 10 (scores.js).
  const ACTIONS = { play: playWithExit, leaderboard: () => openBoard('allTime'), daily: () => openBoard('daily') };

  const P = {};  // id -> { el, def, s }
  for (const def of TITLE.pieces) {
    // The box is measured from the PNG's visible pixels (so re-exported art just works);
    // config.js boxes are the fallback when pixels can't be read.
    let [x1, y1, x2, y2] = Assets.box(`title:${def.id}`) || def.box;
    const [ox, oy] = def.offset || [0, 0];   // nudge (whole px); the crop below follows the original spot
    const el = document.createElement(def.button ? 'button' : 'div');
    el.className = 'title-piece' + (def.button ? ' title-button' : '') + (def.layered ? ' title-layered' : '');
    Object.assign(el.style, {
      left: `${x1 + ox}px`, top: `${y1 + oy}px`, width: `${x2 - x1}px`, height: `${y2 - y1}px`,
      transformOrigin: def.pivot ? `${def.pivot[0] * 100}% ${def.pivot[1] * 100}%` : '50% 50%',
    });
    if (def.layered) {
      // Title Junie is built from separate parts (title-junie.js); she can be clicked while the title is up.
      TitleJunie.build(el, [x1, y1, x2, y2], { canReact: () => mode === 'idle' || mode === 'intro' });
    } else {
      Object.assign(el.style, {
        backgroundImage: `url("${TITLE.art}${def.id}.png")`,
        backgroundSize: `${SW}px ${SH}px`,
        backgroundPosition: `-${x1}px -${y1}px`,
        backgroundRepeat: 'no-repeat',
      });
    }
    if (def.button) {
      el.type = 'button';
      el.setAttribute('aria-label', { play: 'Play', leaderboard: 'All-time leaderboard', daily: 'Daily leaderboard' }[def.button]);
    }
    root.appendChild(el);
    // x/y/sx/sy/rot/alpha: intro + exit; ix/iy/irot: idle offsets; hover/pulse: button scales.
    P[def.id] = { el, def, s: {}, h: y2 - y1 };
  }

  // ---------------------------------------------------------------------------
  // Leaderboard panel (built once; filled each time it opens or switches)
  // ---------------------------------------------------------------------------
  const BD = JC.boards;
  const RED = '#e23b3b', DARK = '#111', INK = '#2a1a0a';
  const arrowSvg = dir => {
    const cols = ['0001', '0011', '0111', '1111', '0111', '0011', '0001'];   // pointing left
    const rows = dir < 0 ? cols : cols.map(r => [...r].reverse().join(''));
    return `<svg viewBox="0 0 4 7" shape-rendering="crispEdges" aria-hidden="true">${
      rows.flatMap((r, y) => [...r].map((b, x) => b === '1' ? `<rect x="${x}" y="${y}" width="1" height="1"/>` : '')).join('')}</svg>`;
  };
  const board = document.createElement('div');
  board.className = 'title-board';
  board.hidden = true;
  board.setAttribute('role', 'dialog');
  board.innerHTML = `
    <div class="tb-content">
      <div class="tb-head">
        <button type="button" class="tb-arrow" data-dir="-1" aria-label="Previous board">${arrowSvg(-1)}</button>
        <div class="tb-title"></div>
        <button type="button" class="tb-arrow" data-dir="1" aria-label="Next board">${arrowSvg(1)}</button>
      </div>
      <div class="tb-sub"></div>
      <ol class="tb-rows"></ol>
    </div>
    <button type="button" class="tb-back" aria-label="Back to title"></button>`;
  root.appendChild(board);
  const boardContent = board.querySelector('.tb-content');
  const boardTitle = PixelFont.make('', { px: 12 });
  board.querySelector('.tb-title').appendChild(boardTitle);
  const boardSub = PixelFont.make('', { px: 6 });
  board.querySelector('.tb-sub').appendChild(boardSub);
  const boardRows = board.querySelector('.tb-rows');
  const backBtn = board.querySelector('.tb-back');
  backBtn.appendChild(PixelFont.make('BACK', { px: 10, color: '#fff', outline: DARK }));

  const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const prettyDate = ymd => { const [y, m, d] = ymd.split('-').map(Number); return `${MONTHS[m - 1]} ${d}, ${y}`; };
  let which = 'allTime';

  function fillBoard(kind) {
    which = kind;
    const daily = kind === 'daily';
    board.setAttribute('aria-label', daily ? 'Today leaderboard' : 'All-time leaderboard');
    PixelFont.draw(boardTitle, daily ? 'TODAY' : 'ALL-TIME', { px: 12, color: RED, outline: DARK });
    PixelFont.draw(boardSub, daily ? prettyDate(Scores.today()) : 'TOP 10 EVER', { px: 6, color: '#5a3a1a' });
    const list = daily ? Scores.daily() : Scores.allTime();
    boardRows.innerHTML = '';
    if (!list.length) {
      const li = document.createElement('li');
      li.className = 'tb-empty';
      li.appendChild(PixelFont.make('NO SCORES YET - BE THE FIRST!', { px: 6, color: INK }));
      boardRows.appendChild(li);
      return;
    }
    const tints = [BD.colors.gold, BD.colors.silver, BD.colors.bronze];
    list.forEach((e, i) => {
      const li = document.createElement('li');
      const mine = e.id && e.id === Scores.lastId;
      if (i < 3) li.style.background = tints[i];
      if (mine) { li.classList.add('tb-mine'); li.style.background = BD.colors.mine; }
      const cell = (text, cls) => { const c = document.createElement('span'); c.className = cls; c.appendChild(PixelFont.make(text, { px: 7, color: INK })); return c; };
      li.append(cell(`${i + 1}.`, 'tb-rank'), cell(e.name + (mine ? ' <' : ''), 'tb-name'), cell(String(e.score).padStart(5, '0'), 'tb-score'));
      li.setAttribute('aria-label', `${i + 1}. ${e.name}, ${e.score}`);
      boardRows.appendChild(li);
    });
  }

  // ---------------------------------------------------------------------------
  // Render: one ticker writes every piece, rounding x/y to whole pixels
  // ---------------------------------------------------------------------------
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  function render() {
    for (const id in P) {
      const { el, s, def } = P[id];
      // The layered Junie adds her click-hop (y + squash) on top of the exit/fade values.
      // The C9 logo adds its own click-hop (P.logoHop), squashing from its bottom edge.
      const hop = def.layered ? TitleJunie.container : id === 'c9-logo' ? logoHop : null;
      const plant = id === 'c9-logo' ? (1 - logoHop.sy) * P[id].h / 2 : 0;   // keep the bottom in place
      const x = Math.round(s.x + s.ix), y = Math.round(s.y + s.iy + (hop ? hop.y : 0) + plant);
      const k = s.hover * s.pulse;
      const sx = s.sx * k * (hop ? hop.sx : 1), sy = s.sy * k * (hop ? hop.sy : 1);
      el.style.transform = `translate(${x}px, ${y}px) rotate(${s.rot + s.irot}deg) scale(${sx}, ${sy})`;
      el.style.opacity = s.alpha;
    }
    TitleJunie.render();
    if (!board.hidden) {
      board.style.transform = `translate(-50%, ${Math.round(bs.y)}px)`;
      boardContent.style.opacity = bs.alpha;
    }
  }

  // ---------------------------------------------------------------------------
  // Animation state
  // ---------------------------------------------------------------------------
  const st = id => P[id].s;
  const BUTTON_IDS = ['btn-play', 'btn-leaderboard', 'btn-daily'];
  const MOVING_IDS = ['title-sign', 'c9-logo', 'junie', ...BUTTON_IDS];
  let mode = 'hidden';   // hidden | intro | idle | exiting | board | boardClosing
  let intro = null, exit = null;
  let idles = [];        // C9 logo + title Junie (run the whole time the title is up)
  let lateIdles = [];    // sign sway + PLAY pulse (paused while a leaderboard is open)
  let boardTl = null;
  const bs = { y: 0, alpha: 1 };   // leaderboard panel: drop offset, content fade
  const logoHop = { y: 0, sx: 1, sy: 1 };   // C9 logo click-hop
  let logoTl = null;

  function resetPieces() {
    for (const id in P) {
      P[id].s = { x: 0, y: 0, sx: 1, sy: 1, rot: 0, alpha: 1, ix: 0, iy: 0, irot: 0, hover: 1, pulse: 1 };
    }
    TitleJunie.reset();  // every part back to its original position, rotation and scale
    if (logoTl) { logoTl.kill(); logoTl = null; }
    Object.assign(logoHop, { y: 0, sx: 1, sy: 1 });
  }

  // ---------------------------------------------------------------------------
  // C9 logo: click/tap it for a little hop (only on its visible pixels)
  // ---------------------------------------------------------------------------
  const logoAlpha = (() => {
    const img = Assets.img('title:c9-logo');
    if (!img) return null;
    try {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      return g.getImageData(0, 0, c.width, c.height);
    } catch { return null; }   // pixels unreadable (file://): the whole box counts
  })();
  // Is this click on a visible pixel of the logo? (screen point -> stage px -> art px)
  function onLogo(e) {
    const { el, def } = P['c9-logo'];
    if (e.target !== el) return false;   // something on top of it (a button) gets the click instead
    const r = el.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return false;
    if (!logoAlpha) return true;
    const [bx1, by1] = Assets.box('title:c9-logo') || def.box;
    const ax = Math.floor(bx1 + (e.clientX - r.left) / r.width * el.offsetWidth);
    const ay = Math.floor(by1 + (e.clientY - r.top) / r.height * el.offsetHeight);
    return logoAlpha.data[(ay * logoAlpha.width + ax) * 4 + 3] > 0;
  }
  function hopLogo() {
    if (logoTl || reduceMotion.matches) return;
    const H = TITLE.logoHop;
    logoTl = gsap.timeline({ onComplete: () => { logoTl = null; } })
      .to(logoHop, { sx: H.squash.sx, sy: H.squash.sy, duration: H.squash.duration, ease: 'power2.out' })
      .to(logoHop, { sx: H.stretch.sx, sy: H.stretch.sy, y: -H.height, duration: H.stretch.duration, ease: 'power2.out' })
      .to(logoHop, { sx: 1, sy: 1, y: 0, duration: H.fall, ease: 'power2.in' })
      .to(logoHop, { sx: H.land.sx, sy: H.land.sy, duration: H.land.duration, ease: 'power2.out' })
      .to(logoHop, { sx: 1, sy: 1, duration: H.settle, ease: 'sine.out' });
  }

  function killLateIdles() {
    lateIdles.forEach(t => t.kill());
    lateIdles = [];
  }
  function killIdles() {
    idles.forEach(t => t.kill());
    idles = [];
    killLateIdles();
    TitleJunie.stop();  // Junie's idle tweens, random timers and any hop in progress
  }

  // Kill every tween this screen owns, so nothing doubles up between runs.
  function killAll() {
    for (const t of [intro, exit, boardTl, logoTl]) if (t) t.kill();
    intro = exit = boardTl = logoTl = null;
    Object.assign(logoHop, { y: 0, sx: 1, sy: 1 });
    killIdles();
    gsap.killTweensOf([...Object.values(P).map(p => p.s), bs]);
  }

  function setButtonsEnabled(on) {
    for (const id of BUTTON_IDS) P[id].el.disabled = !on;
    root.classList.toggle('buttons-off', !on);
  }

  // ---------------------------------------------------------------------------
  // Intro → idle
  // ---------------------------------------------------------------------------
  function playIntro() {
    const I = TITLE.intro;
    mode = 'intro';
    root.classList.add('intro');
    intro = gsap.timeline({ onComplete: finishIntro });
    intro.from(st('title-sign'), { y: I.sign.fromY, duration: I.sign.duration, ease: I.sign.ease }, I.sign.delay);
    intro.from(BUTTON_IDS.map(st), {
      y: I.buttons.fromY, alpha: 0, duration: I.buttons.duration, ease: I.buttons.ease, stagger: I.buttons.stagger,
    }, I.sign.delay + I.sign.duration);
  }

  function skipIntro() {
    if (mode === 'intro' && intro) intro.progress(1);
  }

  function finishIntro() {
    intro = null;
    root.classList.remove('intro');
    mode = 'idle';
    setButtonsEnabled(true);
  }

  // A smooth 0 → +amp → -amp → 0 loop (no jump at the start).
  function sway(target, prop, amp, duration) {
    return gsap.timeline({ repeat: -1 })
      .to(target, { [prop]: amp, duration: duration / 4, ease: 'sine.out' })
      .to(target, { [prop]: -amp, duration: duration / 2, ease: 'sine.inOut' })
      .to(target, { [prop]: 0, duration: duration / 4, ease: 'sine.in' });
  }

  // Junie and the logo idle from the moment the screen appears; the sign and
  // PLAY pulse join in once the intro has landed them.
  function startIdle() {
    if (reduceMotion.matches) return;
    const D = TITLE.idle;
    TitleJunie.start();
    idles.push(
      gsap.to(st('c9-logo'), { iy: -D.logo.float, duration: D.logo.floatDuration, ease: 'sine.inOut', yoyo: true, repeat: -1 }),
      sway(st('c9-logo'), 'irot', D.logo.degrees, D.logo.swayDuration),
    );
    if (intro) intro.eventCallback('onComplete', () => { finishIntro(); startLateIdles(); });
    else startLateIdles();
  }
  function startLateIdles() {
    killLateIdles();
    if (reduceMotion.matches) return;
    const D = TITLE.idle;
    lateIdles.push(
      sway(st('title-sign'), 'irot', D.sign.degrees, D.sign.duration),
      gsap.to(st('btn-play'), { pulse: D.play.scale, duration: D.play.duration, ease: 'sine.inOut', yoyo: true, repeat: -1 }),
    );
  }

  // ---------------------------------------------------------------------------
  // Leaderboards: the sign and buttons slide out of the way, the board drops in
  // ---------------------------------------------------------------------------
  const UI_IDS = ['title-sign', ...BUTTON_IDS];
  const dur = d => (reduceMotion.matches ? 0 : d);
  let focusBack = null;

  function openBoard(kind) {
    if (mode !== 'idle') return;
    mode = 'board';
    focusBack = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
    setButtonsEnabled(false);
    killLateIdles();
    if (boardTl) boardTl.kill();
    gsap.killTweensOf([...UI_IDS.map(st), bs]);
    fillBoard(kind);
    Object.assign(bs, { y: BD.drop.fromY, alpha: 1 });
    board.hidden = false;
    const E = TITLE.exit, O = BD.titleOut, D = BD.drop;
    boardTl = gsap.timeline({ onComplete: () => { boardTl = null; } })
      .to(st('title-sign'), { y: E.signY, alpha: 0, irot: 0, duration: dur(O.duration), ease: O.ease }, 0)
      .to(BUTTON_IDS.map(st), { y: E.buttonsY, alpha: 0, hover: 1, pulse: 1, duration: dur(O.duration), ease: O.ease, stagger: dur(0.04) }, 0)
      .to(bs, { y: 0, duration: dur(D.duration), ease: D.ease }, dur(D.delay));
    render();
    backBtn.focus({ preventScroll: true });
  }

  function closeBoard() {
    if (mode !== 'board') return;
    mode = 'boardClosing';
    if (boardTl) boardTl.kill();
    gsap.killTweensOf([...UI_IDS.map(st), bs]);
    const X = BD.exit, K = BD.titleBack;
    boardTl = gsap.timeline({ onComplete: () => {
      boardTl = null;
      board.hidden = true;
      mode = 'idle';
      setButtonsEnabled(true);
      startLateIdles();
      (focusBack || P['btn-play'].el).focus({ preventScroll: true });
    } })
      .to(bs, { y: X.toY, duration: dur(X.duration), ease: X.ease }, 0)
      .to(st('title-sign'), { y: 0, alpha: 1, duration: dur(K.duration), ease: K.ease }, dur(K.delay))
      .to(BUTTON_IDS.map(st), { y: 0, alpha: 1, duration: dur(K.duration), ease: K.ease, stagger: dur(0.04) }, dur(K.delay));
  }

  function switchBoard() {
    if (mode !== 'board') return;
    gsap.killTweensOf(bs, 'alpha');
    fillBoard(which === 'daily' ? 'allTime' : 'daily');
    bs.alpha = 0;
    gsap.to(bs, { alpha: 1, duration: dur(BD.switchFade), ease: 'sine.out' });
  }

  // Closed instantly (no animation) when the whole title screen hides or resets.
  function dropBoard() {
    if (boardTl) { boardTl.kill(); boardTl = null; }
    gsap.killTweensOf(bs);
    board.hidden = true;
  }

  backBtn.addEventListener('click', e => { e.stopPropagation(); closeBoard(); });
  for (const a of board.querySelectorAll('.tb-arrow')) a.addEventListener('click', e => { e.stopPropagation(); switchBoard(); });

  // ---------------------------------------------------------------------------
  // Booth admin: hold Shift+R for a few seconds -> "Reset all scores?" YES / NO
  // ---------------------------------------------------------------------------
  const SC = JC.scores;
  const confirmEl = document.createElement('div');
  confirmEl.className = 'title-confirm';
  confirmEl.hidden = true;
  confirmEl.innerHTML = `
    <div class="tc-box" role="alertdialog" aria-label="Reset all scores?">
      <div class="tc-text"></div>
      <div class="tc-buttons">
        <button type="button" class="tc-btn tc-yes" aria-label="Yes, reset all scores"></button>
        <button type="button" class="tc-btn tc-no" aria-label="No"></button>
      </div>
    </div>`;
  root.appendChild(confirmEl);
  confirmEl.querySelector('.tc-text').appendChild(PixelFont.make('RESET ALL SCORES?', { px: 9, color: RED, outline: DARK }));
  const yesBtn = confirmEl.querySelector('.tc-yes'), noBtn = confirmEl.querySelector('.tc-no');
  yesBtn.appendChild(PixelFont.make('YES', { px: 9, color: '#fff', outline: DARK }));
  noBtn.appendChild(PixelFont.make('NO', { px: 9, color: '#fff', outline: DARK }));
  let holdTimer = null;
  const confirmOpen = () => !confirmEl.hidden;

  function cancelHold() { if (holdTimer) { holdTimer.kill(); holdTimer = null; } }
  function openConfirm() {
    holdTimer = null;
    if (mode === 'hidden' || mode === 'exiting') return;
    confirmEl.hidden = false;
    noBtn.focus({ preventScroll: true });   // NO is the safe default
  }
  function closeConfirm(reset) {
    if (!confirmOpen()) return;
    if (reset) {
      Scores.clearAll();
      if (mode === 'board') fillBoard(which);
    }
    confirmEl.hidden = true;
    (mode === 'board' ? backBtn : P['btn-play'].el).focus({ preventScroll: true });
  }
  yesBtn.addEventListener('click', e => { e.stopPropagation(); closeConfirm(true); });
  noBtn.addEventListener('click', e => { e.stopPropagation(); closeConfirm(false); });
  confirmEl.addEventListener('pointerdown', e => e.stopPropagation());
  addEventListener('keyup', e => { if (e.code === SC.resetKey || e.key === 'Shift') cancelHold(); });
  addEventListener('blur', cancelHold);

  // ---------------------------------------------------------------------------
  // PLAY → exit animation → game
  // ---------------------------------------------------------------------------
  // The game's run-in (player Junie running in, ground speeding up, HUD fading in) starts
  // at the same moment, so the two overlap into one motion.
  function playWithExit() {
    if (mode === 'exiting' || mode === 'hidden') return;
    skipIntro();
    setButtonsEnabled(false);
    mode = 'exiting';

    // Stop idle loops and any hover/press tweens on the moving pieces first.
    killIdles();
    gsap.killTweensOf(MOVING_IDS.map(st));

    if (reduceMotion.matches) { startGame(); hide(); return; }

    const E = TITLE.exit, G = JC.transitions.toGame;
    const opts = { alpha: 0, duration: G.exitDuration, ease: G.exitEase };
    exit = gsap.timeline({ onComplete: () => { exit = null; hide(); } });
    // slightly staggered: sign, then buttons, then the side pieces
    const order = [
      ['title-sign', { y: E.signY }],
      ['btn-play', { y: E.buttonsY }], ['btn-leaderboard', { y: E.buttonsY }], ['btn-daily', { y: E.buttonsY }],
      ['junie', { x: E.junieX }], ['c9-logo', { x: E.logoX }],
    ];
    order.forEach(([id, move], i) => exit.to(st(id), { ...move, ...opts }, i * G.exitStagger));
    startGame();
  }

  // ---------------------------------------------------------------------------
  // Show / hide (driven by the game's state)
  // ---------------------------------------------------------------------------
  function show(fromGame = false) {
    killAll();
    resetPieces();
    dropBoard();
    cancelHold();
    confirmEl.hidden = true;
    setButtonsEnabled(false);
    root.hidden = false;
    gsap.ticker.remove(render);
    gsap.ticker.add(render);
    render();
    if (reduceMotion.matches) {
      mode = 'idle';
      setButtonsEnabled(true);
      return;
    }
    playIntro();
    if (fromGame) {
      // C9 logo + title Junie fade in where they already are instead of popping in.
      for (const id of ['c9-logo', 'junie']) st(id).alpha = 0;
      intro.to(['c9-logo', 'junie'].map(st), { alpha: 1, duration: JC.transitions.toTitle.staticFadeIn, ease: 'sine.out' }, 0);
    }
    startIdle();
  }

  function hide() {
    if (mode === 'hidden') return;
    if (exit) { exit.kill(); exit = null; }
    mode = 'hidden';
    killAll();
    dropBoard();
    cancelHold();
    confirmEl.hidden = true;
    gsap.ticker.remove(render);
    root.hidden = true;
  }

  // ---------------------------------------------------------------------------
  // Input (listeners are attached once, here, and never re-added)
  // ---------------------------------------------------------------------------
  // Any tap/click during the intro skips to the finished layout (and does nothing else).
  // Clicking Junie is her own thing (a happy hop) and never skips or presses anything else.
  root.addEventListener('pointerdown', e => {
    if (TitleJunie.isHit(e.target)) return;
    // Clicking the C9 logo makes it hop (and, like Junie, never skips or presses anything else).
    if ((mode === 'idle' || mode === 'intro') && onLogo(e)) { e.preventDefault(); e.stopPropagation(); hopLogo(); return; }
    if (mode === 'intro') { e.preventDefault(); e.stopPropagation(); skipIntro(); }
  }, true);
  // Pointer cursor over the logo's visible pixels.
  root.addEventListener('pointermove', e => {
    const over = (mode === 'idle' || mode === 'intro') && e.pointerType === 'mouse' && onLogo(e);
    P['c9-logo'].el.style.cursor = over ? 'pointer' : '';
  });

  const scaleTo = (s, value, duration, ease = 'power2.out') => {
    if (mode !== 'idle') return;
    if (reduceMotion.matches) { s.hover = value; render(); return; }
    gsap.to(s, { hover: value, duration, ease, overwrite: 'auto' });
  };

  for (const id of BUTTON_IDS) {
    const { el, def } = P[id];
    let over = false;
    el.addEventListener('pointerenter', () => { over = true; scaleTo(P[id].s, BTN.hover, BTN.hoverDuration); });
    el.addEventListener('pointerleave', () => { over = false; scaleTo(P[id].s, 1, BTN.hoverDuration); });
    el.addEventListener('focus', () => scaleTo(P[id].s, BTN.hover, BTN.hoverDuration));
    el.addEventListener('blur', () => { if (!over) scaleTo(P[id].s, 1, BTN.hoverDuration); });
    el.addEventListener('pointerdown', () => scaleTo(P[id].s, BTN.press, BTN.pressDuration));
    el.addEventListener('pointerup', () => scaleTo(P[id].s, over ? BTN.hover : 1, BTN.releaseDuration, 'back.out(3)'));
    el.addEventListener('click', () => {
      if (mode !== 'idle') return;
      ACTIONS[def.button]();
    });
  }

  // Runs before game.js's key handler (capture phase), so keys on the title
  // screen go through the same intro-skip / exit animation.
  const START_KEYS = ['Space', 'ArrowUp', 'KeyW', 'Enter'];
  addEventListener('keydown', e => {
    if (mode === 'hidden') return;
    const k = e.code;

    // Admin prompt open: it takes every key.
    if (confirmOpen()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (k === 'KeyY') closeConfirm(true);
      else if (k === 'KeyN' || k === 'Escape' || k === 'Backspace') closeConfirm(false);
      else if (['ArrowLeft', 'ArrowRight', 'Tab'].includes(k)) (document.activeElement === yesBtn ? noBtn : yesBtn).focus({ preventScroll: true });
      else if (k === 'Enter' || k === 'Space') closeConfirm(document.activeElement === yesBtn);
      return;
    }
    // Hold Shift+R (title screen, including an open leaderboard) to ask for a reset.
    if (k === SC.resetKey && e.shiftKey && mode !== 'exiting' && mode !== 'boardClosing') {
      e.stopImmediatePropagation();
      if (!e.repeat && !holdTimer) holdTimer = gsap.delayedCall(SC.resetHold, openConfirm);
      return;
    }

    if (mode === 'board' || mode === 'boardClosing') {
      const mine = ['Escape', 'Backspace', 'ArrowLeft', 'ArrowRight', ...START_KEYS];
      if (!mine.includes(k)) return;          // F, M etc. still reach the game
      e.stopImmediatePropagation();
      if ((k === 'Space' || k === 'Enter') && e.target instanceof HTMLButtonElement) return;  // BACK / arrows handle their own
      e.preventDefault();
      if (e.repeat) return;
      if (k === 'Escape' || k === 'Backspace' || k === 'Enter' || k === 'Space') closeBoard();
      else if (k === 'ArrowLeft' || k === 'ArrowRight') switchBoard();
      return;
    }
    if (!START_KEYS.includes(e.code)) return;  // F, M, etc. still reach the game
    e.stopImmediatePropagation();
    // A focused button (title buttons, fullscreen) handles its own Space/Enter.
    if ((e.code === 'Space' || e.code === 'Enter') && e.target instanceof HTMLButtonElement) return;
    e.preventDefault();
    if (e.repeat) return;
    if (mode === 'intro') skipIntro();
    else if (mode === 'idle') playWithExit();
  }, true);

  // Follow the game. Leaving: the exit timeline hides the title when it finishes.
  // Coming back: game.js fires 'junierun:title-intro' while it is still fading out, so the two overlap.
  addEventListener('junierun:title-intro', () => show(true));
  addEventListener('junierun:state', e => {
    if (e.detail === 'title') { if (mode === 'hidden') show(); }
    else if (mode !== 'exiting') hide();
  });

  // React if the reduced-motion setting changes while the title is up.
  reduceMotion.addEventListener?.('change', () => { if (mode !== 'hidden') show(); });

  show();
  }
})();
