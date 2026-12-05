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
 * Timings live in config.js (JUNIE_CONFIG.title).
 */
(() => {
  'use strict';
  const JC = window.JUNIE_CONFIG;
  const TITLE = JC.title;
  const BTN = JC.buttons;

  // ---------------------------------------------------------------------------
  // Button actions
  // ---------------------------------------------------------------------------
  function startGame() {
    if (window.JunieRun) window.JunieRun.play();
  }

  function openLeaderboard() {
    const rows = window.JunieRun ? window.JunieRun.getLeaderboard() : [];
    const list = rows.length
      ? rows.map((e, i) => `<li><span>${i + 1}. ${escapeHTML(e.name)}</span><span>${String(e.score).padStart(5, '0')}</span></li>`).join('')
      : '<li class="empty">No scores yet. Be the first!</li>';
    showPanel(`<h2>TOP RUNNERS</h2><ol>${list}</ol>`);
  }

  // Placeholder: the game has no daily challenge mode yet.
  // Replace the body of this function when one exists.
  function openDailyChallenge() {
    showPanel('<h2>DAILY CHALLENGE</h2><p class="soon">Coming soon!</p>');
  }

  const ACTIONS = { play: playWithExit, leaderboard: openLeaderboard, daily: openDailyChallenge };

  // ---------------------------------------------------------------------------
  // Build the DOM (once)
  // ---------------------------------------------------------------------------
  const root = document.getElementById('title-layer');
  if (!root || !window.gsap) return;
  const SW = JC.stage.w, SH = JC.stage.h;

  const P = {};  // id -> { el, def, s }
  for (const def of TITLE.pieces) {
    const [x1, y1, x2, y2] = def.box;
    const el = document.createElement(def.button ? 'button' : 'div');
    el.className = 'title-piece' + (def.button ? ' title-button' : '');
    Object.assign(el.style, {
      left: `${x1}px`, top: `${y1}px`, width: `${x2 - x1}px`, height: `${y2 - y1}px`,
      transformOrigin: def.pivot ? `${def.pivot[0] * 100}% ${def.pivot[1] * 100}%` : '50% 50%',
      backgroundImage: `url("${TITLE.art}${def.id}.png")`,
      backgroundSize: `${SW}px ${SH}px`,
      backgroundPosition: `-${x1}px -${y1}px`,
      backgroundRepeat: 'no-repeat',
    });
    if (def.button) {
      el.type = 'button';
      el.setAttribute('aria-label', def.button === 'daily' ? 'Daily challenge' : def.button[0].toUpperCase() + def.button.slice(1));
    }
    root.appendChild(el);
    // x/y/sx/sy/rot/alpha: intro + exit; ix/iy/irot: idle offsets; hover/pulse: button scales.
    P[def.id] = { el, def, s: {} };
  }

  const panel = document.createElement('div');
  panel.className = 'title-panel';
  panel.hidden = true;
  panel.innerHTML = '<div class="title-panel-body"></div><button type="button" class="title-panel-close">BACK</button>';
  root.appendChild(panel);
  panel.querySelector('.title-panel-close').addEventListener('click', hidePanel);

  function showPanel(html) {
    panel.querySelector('.title-panel-body').innerHTML = html;
    panel.hidden = false;
    panel.querySelector('.title-panel-close').focus();
  }
  function hidePanel() { panel.hidden = true; }
  const escapeHTML = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------------------------------------------------------------------------
  // Render: one ticker writes every piece, rounding x/y to whole pixels
  // ---------------------------------------------------------------------------
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  function render() {
    for (const id in P) {
      const { el, s } = P[id];
      const x = Math.round(s.x + s.ix), y = Math.round(s.y + s.iy);
      const k = s.hover * s.pulse;
      el.style.transform = `translate(${x}px, ${y}px) rotate(${s.rot + s.irot}deg) scale(${s.sx * k}, ${s.sy * k})`;
      el.style.opacity = s.alpha;
    }
  }

  // ---------------------------------------------------------------------------
  // Animation state
  // ---------------------------------------------------------------------------
  const st = id => P[id].s;
  const BUTTON_IDS = ['btn-play', 'btn-leaderboard', 'btn-daily'];
  const MOVING_IDS = ['title-sign', 'c9-logo', 'junie', ...BUTTON_IDS];
  let mode = 'hidden';   // hidden | intro | idle | exiting
  let intro = null, exit = null;
  let idles = [];

  function resetPieces() {
    for (const id in P) {
      P[id].s = { x: 0, y: 0, sx: 1, sy: 1, rot: 0, alpha: 1, ix: 0, iy: 0, irot: 0, hover: 1, pulse: 1 };
    }
  }

  function killIdles() {
    idles.forEach(t => t.kill());
    idles = [];
  }

  // Kill every tween this screen owns, so nothing doubles up between runs.
  function killAll() {
    for (const t of [intro, exit]) if (t) t.kill();
    intro = exit = null;
    killIdles();
    gsap.killTweensOf(Object.values(P).map(p => p.s));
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
    idles.push(
      gsap.to(st('junie'), { iy: -D.junie.bob, duration: D.junie.duration, ease: 'sine.inOut', yoyo: true, repeat: -1 }),
      gsap.to(st('c9-logo'), { iy: -D.logo.float, duration: D.logo.floatDuration, ease: 'sine.inOut', yoyo: true, repeat: -1 }),
      sway(st('c9-logo'), 'irot', D.logo.degrees, D.logo.swayDuration),
    );
    const late = () => idles.push(
      sway(st('title-sign'), 'irot', D.sign.degrees, D.sign.duration),
      gsap.to(st('btn-play'), { pulse: D.play.scale, duration: D.play.duration, ease: 'sine.inOut', yoyo: true, repeat: -1 }),
    );
    if (intro) intro.eventCallback('onComplete', () => { finishIntro(); late(); });
    else late();
  }

  // ---------------------------------------------------------------------------
  // PLAY → exit animation → game
  // ---------------------------------------------------------------------------
  function playWithExit() {
    if (mode === 'exiting' || mode === 'hidden') return;
    skipIntro();
    hidePanel();
    setButtonsEnabled(false);
    mode = 'exiting';

    // Stop idle loops and any hover/press tweens on the moving pieces first.
    killIdles();
    gsap.killTweensOf(MOVING_IDS.map(st));

    if (reduceMotion.matches) { startGame(); return; }

    const E = TITLE.exit;
    const opts = { duration: E.duration, ease: E.ease };
    exit = gsap.timeline({ onComplete: () => { exit = null; startGame(); } });
    exit.to(st('title-sign'), { y: E.signY, ...opts }, 0);
    exit.to(st('junie'), { x: E.junieX, ...opts }, 0);
    exit.to(st('c9-logo'), { x: E.logoX, ...opts }, 0);
    exit.to(BUTTON_IDS.map(st), { y: E.buttonsY, stagger: E.buttonStagger, ...opts }, 0);
  }

  // ---------------------------------------------------------------------------
  // Show / hide (driven by the game's state)
  // ---------------------------------------------------------------------------
  function show() {
    killAll();
    resetPieces();
    hidePanel();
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
    startIdle();
  }

  function hide() {
    if (mode === 'hidden') return;
    mode = 'hidden';
    hidePanel();
    killAll();
    gsap.ticker.remove(render);
    root.hidden = true;
  }

  // ---------------------------------------------------------------------------
  // Input (listeners are attached once, here, and never re-added)
  // ---------------------------------------------------------------------------
  // Any tap/click during the intro skips to the finished layout (and does nothing else).
  root.addEventListener('pointerdown', e => {
    if (mode === 'intro') { e.preventDefault(); e.stopPropagation(); skipIntro(); }
  }, true);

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
    if (!panel.hidden) {
      if (['Escape', 'Enter', 'Space', 'Backspace'].includes(e.code)) {
        e.preventDefault();
        hidePanel();
        P['btn-play'].el.focus();
      }
      e.stopImmediatePropagation();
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

  // Follow the game: show on its title state, hide once a run starts.
  addEventListener('junierun:state', e => {
    if (e.detail === 'title') show();
    else hide();
  });

  // React if the reduced-motion setting changes while the title is up.
  reduceMotion.addEventListener?.('change', () => { if (mode !== 'hidden') show(); });

  show();
})();
