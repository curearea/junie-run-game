/* Layered, animated Junie for the title screen.
 *
 * Structure (nested so parts move together):
 *   junieTitle (container, owned by title.js: exit / fade / hop squash)
 *     bodyGroup (pivot: feet) -- the head rides on the body, so they always move together
 *       body
 *       headGroup (pivot: bottom centre of the head, where it sits on the body)
 *         head, earLeft, earRight, blush, eyes, mouth
 *     sparkleLeft, sparkleRight
 *
 * Every value lives in config.js → junieTitle. All motion is driven by GSAP
 * tweens on plain number objects; render() writes them to the DOM each frame
 * with x/y rounded to whole pixels.
 *
 * The right ear is cut off by the screen edge, so nothing may move its cut
 * edge left of x = screenEdge: the head only tilts clockwise, the right ear only
 * rotates clockwise (max rightMax), and any horizontal squash is compensated.
 */
(() => {
  'use strict';
  const JC = window.JUNIE_CONFIG;
  const J = JC.junieTitle;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const HEAD_PARTS = ['head', 'earLeft', 'earRight', 'blush', 'eyes', 'mouth'];  // blush under the eyes, as in the original art
  const ALL_PARTS = Object.keys(J.parts);

  let ox = 0, oy = 0;          // container's top-left in scene px
  const el = {};               // part name -> element (plus headGroup)
  let S = {};                  // part name -> state
  const C = {};                // container hop state (read by title.js)
  let loops = [];              // idle tweens + random timers
  let reacting = null;         // the hop timeline while it plays
  let canReact = () => false;

  const fresh = () => ({ x: 0, y: 0, rot: 0, rot2: 0, rot3: 0, sx: 1, sy: 1, alpha: 1, bright: 1 });
  const rnd = ([a, b]) => gsap.utils.random(a, b);

  // ---------------------------------------------------------------- build (once)
  function build(container, box, opts = {}) {
    [ox, oy] = box;
    canReact = opts.canReact || canReact;

    const part = (name, parent) => {
      const p = J.parts[name];
      const img = Assets.img(`junieTitle:${p.file}`);
      const w = img ? img.naturalWidth : 0, h = img ? img.naturalHeight : 0;
      const d = document.createElement('div');
      d.className = `tj-part tj-${name}`;
      Object.assign(d.style, {
        left: `${p.x - ox}px`, top: `${p.y - oy}px`, width: `${w}px`, height: `${h}px`,
        backgroundImage: `url("${J.art}${p.file}.png")`,
      });
      const pivot = J.pivots[name];
      d.style.transformOrigin = pivot ? `${pivot[0] - p.x}px ${pivot[1] - p.y}px` : '50% 50%';
      parent.appendChild(d);
      el[name] = d;
    };

    const bg = document.createElement('div');
    bg.className = 'tj-group';
    const [bx, by] = J.pivots.body;
    bg.style.transformOrigin = `${bx - ox}px ${by - oy}px`;
    container.appendChild(bg);
    el.bodyGroup = bg;
    part('body', bg);
    const hg = document.createElement('div');
    hg.className = 'tj-group';
    const [hx, hy] = J.pivots.headGroup;
    hg.style.transformOrigin = `${hx - ox}px ${hy - oy}px`;
    bg.appendChild(hg);
    el.headGroup = hg;
    for (const name of HEAD_PARTS) part(name, hg);
    part('sparkleLeft', container);
    part('sparkleRight', container);

    // Hit area: head and body only. Clicking Junie never reaches anything else.
    for (const name of ['head', 'body']) {
      el[name].classList.add('tj-hit');
      el[name].addEventListener('pointerdown', e => {
        e.preventDefault();
        e.stopPropagation();
        if (canReact()) hop();
      });
      el[name].addEventListener('click', e => e.stopPropagation());
    }
    reset();
  }

  const isHit = target => target instanceof Element && target.classList.contains('tj-hit');

  // ---------------------------------------------------------------- render (every frame)
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function write(node, s, rot, extraX = 0) {
    node.style.transform = `translate(${Math.round(s.x + extraX)}px, ${Math.round(s.y)}px) rotate(${rot}deg) scale(${s.sx}, ${s.sy})`;
  }

  function render() {
    if (!el.head) return;
    const M = J.maxRotation;
    // Body + head sway together around the feet. Clockwise only, like the head, so the right ear's
    // cut edge never comes onto the screen.
    write(el.bodyGroup, S.bodyGroup, clamp(S.bodyGroup.rot, 0, M));
    write(el.body, S.body, 0);

    const hgS = S.headGroup;
    write(el.headGroup, hgS, clamp(hgS.rot, 0, M));  // clockwise only (keeps the right ear's cut edge off screen)

    write(el.head, S.head, 0);
    write(el.eyes, S.eyes, 0);
    write(el.mouth, S.mouth, 0);
    write(el.blush, S.blush, 0);
    // the blush keeps full opacity at all times

    const eL = S.earLeft, eR = S.earRight;
    write(el.earLeft, eL, clamp(eL.rot + eL.rot2 + eL.rot3, -M, M));
    // Right ear: clockwise only, and pushed right by however much the head/container squash pulls it left.
    const squashX = C.sx * hgS.sx;
    const comp = squashX < 1 ? (J.screenEdge - J.pivots.headGroup[0]) * (1 / squashX - 1) : 0;
    write(el.earRight, eR, clamp(eR.rot + eR.rot2 + eR.rot3, 0, J.ears.rightMax), comp);

    // The little diamonds (hands) keep the exact same size: undo the container's hop squash on them.
    for (const name of ['sparkleLeft', 'sparkleRight']) {
      const s = S[name];
      write(el[name], { x: s.x, y: s.y, sx: 1 / C.sx, sy: 1 / C.sy }, clamp(s.rot, -M, M));
    }
  }

  // ---------------------------------------------------------------- reset / stop
  function stop() {
    loops.forEach(l => l.kill());
    loops = [];
    if (reacting) { reacting.kill(); reacting = null; }
    gsap.killTweensOf([...Object.values(S), C]);
  }

  function reset() {
    stop();
    S = {};
    for (const name of [...ALL_PARTS, 'headGroup', 'bodyGroup']) S[name] = fresh();
    Object.assign(C, { y: 0, sx: 1, sy: 1 });
    render();
  }

  // A timer that fires fn at random intervals until killed.
  function every(range, fn) {
    const h = { t: null, kill() { if (this.t) this.t.kill(); this.t = null; } };
    const next = () => { h.t = gsap.delayedCall(rnd(range), () => { fn(); next(); }); };
    next();
    return h;
  }

  // 0 → +amp → -amp → 0, looping (no jump at the start).
  function sway(target, prop, amp, duration, delay = 0) {
    return gsap.timeline({ repeat: -1, delay })
      .to(target, { [prop]: amp, duration: duration / 4, ease: 'sine.out' })
      .to(target, { [prop]: -amp, duration: duration / 2, ease: 'sine.inOut' })
      .to(target, { [prop]: 0, duration: duration / 4, ease: 'sine.in' });
  }

  // ---------------------------------------------------------------- idle (cute, never in sync)
  function start() {
    stop();
    if (reduceMotion.matches) return;
    const B = J.breathe, E = J.ears, SP = J.sparkles;

    loops.push(
      // breathing: head squash/stretch from its bottom
      gsap.to(S.headGroup, { sx: B.scaleX, sy: B.scaleY, duration: B.duration, ease: 'sine.inOut', yoyo: true, repeat: -1 }),
      // body sways a beat behind the breathing
      // the whole body (head included) leans on the same beat as the breathing, so nothing drifts apart
      gsap.to(S.bodyGroup, { rot: J.bodySway.degrees, duration: B.duration, ease: 'sine.inOut', yoyo: true, repeat: -1 }),
      // ears wiggle out of phase; the right ear stays clockwise of rest
      sway(S.earLeft, 'rot', E.degrees, E.duration * 2),
      gsap.to(S.earRight, { rot: E.rightMax, duration: E.duration, ease: 'sine.inOut', yoyo: true, repeat: -1, delay: E.duration / 2 }),
      // the little diamonds (hands): float and sway gently, out of phase, always the same size
      gsap.to(S.sparkleLeft, { y: -SP.float, duration: SP.duration, ease: 'sine.inOut', yoyo: true, repeat: -1 }),
      gsap.to(S.sparkleRight, { y: -SP.float, duration: SP.duration * 1.17, ease: 'sine.inOut', yoyo: true, repeat: -1, delay: SP.duration * 0.5 }),
      sway(S.sparkleLeft, 'rot', SP.degrees, SP.duration * 2.3),
      sway(S.sparkleRight, 'rot', SP.degrees, SP.duration * 2.7, 0.4),

      every(J.blink.every, blink),
      every(J.tilt.every, tilt),
    );
  }

  function blink() {
    const B = J.blink, half = B.duration / 2;
    gsap.timeline()
      .to(S.eyes, { sy: B.squash, duration: half, ease: 'sine.in' })
      .to(S.eyes, { sy: 1, duration: half, ease: 'sine.out' });
  }

  function tilt() {
    const T = J.tilt;
    gsap.timeline()
      .to(S.headGroup, { rot: T.degrees, duration: T.in, ease: 'power2.out' })
      .to(S.headGroup, { rot: 0, duration: T.out, ease: T.ease }, `+=${T.hold}`);
  }

  // ---------------------------------------------------------------- click / tap: happy hop
  function hop() {
    if (reacting || reduceMotion.matches) return;
    const H = J.hop;
    reacting = gsap.timeline({ onComplete: () => { reacting = null; } })
      // squash down, stretch up into a small jump, land with a squash, settle
      .to(C, { sx: H.squash.sx, sy: H.squash.sy, duration: H.squash.duration, ease: 'power2.out' })
      .to(C, { sx: H.stretch.sx, sy: H.stretch.sy, y: -H.height, duration: H.stretch.duration, ease: 'power2.out' })
      .to(C, { sx: 1, sy: 1, y: 0, duration: H.fall, ease: 'power2.in' })
      .to(C, { sx: H.land.sx, sy: H.land.sy, duration: H.land.duration, ease: 'power2.out' })
      .to(C, { sx: 1, sy: 1, duration: H.settle, ease: 'sine.out' })
      // ears perk up, then settle smoothly (the right ear only moves outward)
      .to(S.earLeft, { rot3: H.earPerk, duration: 0.2, ease: 'sine.out' }, 0.05)
      .to(S.earLeft, { rot3: 0, duration: 0.5, ease: 'sine.inOut' }, '>')
      .to(S.earRight, { rot3: J.ears.rightMax, duration: 0.25, ease: 'sine.out' }, 0.2)
      .to(S.earRight, { rot3: 0, duration: 0.5, ease: 'sine.inOut' }, '>');   // the blush stays exactly as drawn
  }

  window.TitleJunie = { build, render, reset, start, stop, isHit, container: C, get reacting() { return !!reacting; } };
})();
