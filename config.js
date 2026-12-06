/* Junie Run: every timing, distance and art setting in one place.
 * Units: "px" means pixels in the 2560x1440 stage (the art's native size, 8 px = 1 art pixel).
 * Gameplay physics and difficulty (speeds, gravity, obstacle unlocks) stay in CFG at the top of game.js.
 */
window.JUNIE_CONFIG = {
  stage: { w: 2560, h: 1440, letterbox: '#10131f' },

  // Draw order on the stage (z-index), low to high. The vignette frames the whole game world;
  // only the HUD and the UI (title screen, game over panel + name box, leaderboards, buttons) sit above it.
  depths: {
    background: 0,   // sky, Rainbow Dash tint, sun, clouds, balloon, hills, grass
    world: 1,        // game canvas: Junie, rainbow trail, obstacles, coins and pop effects
    banner: 2,       // "RAINBOW DASH!"
    vignette: 3,
    hud: 4,          // score, HI, coins, multiplier (and the H debug overlay)
    title: 5,        // title screen + leaderboard panels
    gameOver: 10,    // game over panel, name entry box
    ui: 20,          // fullscreen button, dev panel
  },

  // Where feet and obstacles touch the ground (px from the top). The grass top is at 1224-1256 and
  // solid from 1256 down, so 1264 puts feet and ground traps slightly into the grass.
  groundY: 1264,

  // Shared layered background (title screen + gameplay), assets/bg/. Bottom to top.
  //   box:    the part of the 2560x1440 file that has pixels (full width for scrolling layers), so less is painted
  //   factor: parallax speed as a fraction of the ground/obstacle speed during a run (0 = static)
  //   titleSpeed: px/s drift on the title screen and while the game is over
  // Scrolling layers are two copies exactly 2560 px apart, placed from one shared rounded offset.
  // The grass always moves at exactly the obstacle speed during a run.
  background: {
    art: 'assets/bg/',
    artVersion: 2,    // bump after replacing the bg PNGs so browsers don't use cached copies
    smoothing: 0.4,   // seconds for a layer's speed to ease to a new target (no instant speed changes)
    // The vignette frame is hidden on the title screen. Starting a run, it zooms in from the screen centre
    // (scale -> 1, alpha 0 -> 1) together with the title leaving; back to the title it zooms out and hides.
    // RESTART leaves it as it is.
    vignetteZoom: { scale: 1.35, inDuration: 0.8, inEase: 'power2.out', outDuration: 0.6, outEase: 'power2.in' },
    layers: [
      { id: 'sky',          box: [0, 0, 2560, 1440] },
      { id: 'sun',          at: [1984, 48] },                                                    // cropped, static
      { id: 'clouds-far',   box: [0, 168, 2560, 688],  factor: 0.05, titleSpeed: 6 },
      { id: 'cloud9-cloud', mover: 'cloud9' },
      { id: 'balloon',      mover: 'balloon' },
      { id: 'clouds',       box: [0, 64, 2560, 624],   factor: 0.10, titleSpeed: 12 },
      { id: 'hills-far',    box: [0, 728, 2560, 1440], factor: 0.15, titleSpeed: 3 },
      { id: 'hills-near',   box: [0, 840, 2560, 1440], factor: 0.30, titleSpeed: 5 },
      { id: 'grass',        box: [0, 1224, 2560, 1440], factor: 1, titleSpeed: 0 },
      { id: 'vignette',     box: [0, 0, 2560, 1440] },   // on top of every background layer, grass included (below Junie, obstacles, title and UI)
    ],
    // Cloud 9 logo cloud: a rare surprise. Hidden whenever the title screen or a run starts.
    // Every cloud9MinDelay-cloud9MaxDelay seconds it rolls cloud9Chance; on a hit it enters from just
    // off the right edge, drifts left with the far clouds and hides once it's off the left side.
    // Only one at a time, and never during the title -> game or game -> title transitions.
    cloud9MinDelay: 20,
    cloud9MaxDelay: 40,
    cloud9Chance: 0.5,
    // Things that float across the sky.
    movers: {
      cloud9: {
        rare: true,                // timing above
        factor: 0.05, titleSpeed: 6,  // same as the far clouds
        yRange: [40, 296],         // top edge; keeps the whole cloud in the top third of the sky
      },
      balloon: {
        start: [880, 192],
        factor: 0.07, titleSpeed: 10,
        respawnDelay: [8, 20],
        yRange: [40, 440],         // top edge; upper sky
        bob: { px: 16, duration: 4 },  // gentle up-down (full cycle in seconds)
      },
    },
  },

  // ---------------------------------------------------------------- title screen
  title: {
    art: 'assets/title/',
    // Bounding boxes (x1, y1, x2, y2), bottom layer first. pivot = scale/rotation origin as a fraction of the box.
    pieces: [
      { id: 'c9-logo',  box: [0, 424, 1096, 1392], offset: [-48, 0] },   // offset: px nudge (negative x = left)
      { id: 'junie',    box: [1640, 64, 2560, 1424], layered: true, pivot: [484 / 920, 1] },  // built from parts (junieTitle below); pivot = feet
      { id: 'title-sign', box: [664, 80, 1896, 656], pivot: [0.5, 0] },
      { id: 'btn-play',        box: [880, 736, 1680, 928],   button: 'play' },
      { id: 'btn-leaderboard', box: [872, 936, 1672, 1128],  button: 'leaderboard' },
      { id: 'btn-daily',       box: [872, 1136, 1672, 1328], button: 'daily' },
    ],
    // The C9 logo and Junie have no intro: they start in place.
    intro: {
      sign:    { fromY: -760, duration: 0.8, ease: 'bounce.out', delay: 0 },
      buttons: { fromY: 120, duration: 0.35, ease: 'back.out(1.7)', stagger: 0.1 },  // start when the sign lands
    },
    idle: {
      sign:  { degrees: 1.5, duration: 4 },
      logo:  { float: 10, floatDuration: 2.6, degrees: 1, swayDuration: 3.4 },
      play:  { scale: 1.04, duration: 0.7 },
    },
    // Click/tap the C9 logo: a happy hop (bottom stays planted while it squashes).
    logoHop: {
      squash: { sx: 1.06, sy: 0.92, duration: 0.08 },
      stretch: { sx: 0.96, sy: 1.06, duration: 0.18 },
      height: 70, fall: 0.16,
      land: { sx: 1.05, sy: 0.94, duration: 0.07 },
      settle: 0.3,
    },
    // How far each piece travels when leaving for the game (timing is in transitions.toGame).
    exit: { signY: -560, buttonsY: 480, junieX: 720, logoX: -820 },
  },

  // ---------------------------------------------------------------- title screen Junie (layered, animated)
  // Positions are the top-left of each cropped part in the 2560x1440 scene. Angles in degrees, times in seconds.
  junieTitle: {
    art: 'assets/title/junie/',
    parts: {  // bottom to top
      body:         { file: 'junie-body',          x: 1720, y: 1120 },
      head:         { file: 'junie-head',          x: 1688, y: 520 },
      earLeft:      { file: 'junie-ear-left',      x: 1696, y: 64 },
      earRight:     { file: 'junie-ear-right',     x: 2344, y: 240 },   // cut off by the screen edge on purpose
      blush:        { file: 'junie-blush',         x: 1760, y: 848 },   // under the eyes (matches the old junie.png exactly)
      eyes:         { file: 'junie-eyes',          x: 1840, y: 736 },
      mouth:        { file: 'junie-mouth',         x: 2008, y: 968 },
      sparkleLeft:  { file: 'junie-sparkle-left',  x: 1640, y: 1032 },
      sparkleRight: { file: 'junie-sparkle-right', x: 2200, y: 1192 },
    },
    pivots: {
      headGroup: [2124, 1160],   // bottom centre of the head
      earLeft: [1928, 480],      // ear bases, where they meet the head
      earRight: [2452, 624],
      body: [1944, 1424],        // feet
    },
    screenEdge: 2560,            // the right ear's cut edge must never come left of this
    maxRotation: 6,              // pixel-art safety cap for every part (sparkle spins excepted)

    // Gentle and slow on purpose: no quick flicks or bounces.
    breathe: { scaleX: 0.985, scaleY: 1.02, duration: 2 },
    bodySway: { degrees: 1 },                          // the body + head lean together, in time with the breathing
    ears: { degrees: 3, rightMax: 3, duration: 2.2 },  // slow wiggle, left/right out of phase
    blink: { every: [2.5, 5], squash: 0.1, duration: 0.14 },
    tilt: { every: [5, 8], degrees: 2.5, in: 0.8, hold: 0.8, out: 0.9, ease: 'sine.inOut' },
    sparkles: { float: 12, duration: 1.8, degrees: 4 },  // the little diamonds (hands): they float, never change size

    // Click/tap reaction
    hop: {
      squash: { sx: 1.08, sy: 0.9, duration: 0.09 },
      stretch: { sx: 0.95, sy: 1.08, duration: 0.18 },
      height: 70, fall: 0.16,
      land: { sx: 1.06, sy: 0.92, duration: 0.07 },
      settle: 0.3,
      earPerk: 5,               // ears perk up, then settle
    },
  },

  // Hover / press feel, shared by every wooden button.
  buttons: { hover: 1.06, press: 0.94, hoverDuration: 0.12, pressDuration: 0.08, releaseDuration: 0.25 },

  // ---------------------------------------------------------------- player
  player: {
    art: 'assets/player/',
    // bottom to top (the blush sits under the eyes). junie-eyes-dead is swapped in for junie-eyes when she dies.
    layers: ['junie-body', 'junie-blush', 'junie-eyes', 'junie-eyes-dead', 'junie-mouth', 'junie-ears', 'junie-ear-shine'],
    artVersion: 3,                // bump after replacing the player PNGs so browsers don't use cached copies
    fallback: 'junie',            // assets/player/junie.png, used if any layer fails to load
    // Measured in the 1072x1272 layer files.
    bodyBox: [120, 424, 952, 1272],    // head + torso + hands; feet at the bottom edge
    eyeCenter: [536, 672],             // blink squashes around this point
    earPivots: [[232, 432], [840, 432]],   // bottom tip of the left / right ear
    earSplitX: 536,                    // left ear is left of this x, right ear right of it
    scale: 0.25,                       // keep a multiple of 1/8 (0.25 = clean 2x pixels)
    x: 300,                            // px from the left edge to the centre of Junie's feet

    bob: 12,                  // px the body bounces each step
    stepsPerSecond: 7,        // at the starting speed (rises gently as the game speeds up)
    earFlop: 6,               // degrees, running
    earLag: 0.9,              // radians the ears trail behind the bob
    earAirFlop: 16,           // degrees, in the air
    jumpStretch: 0.12,        // stretch going up
    landSquash: 0.2, landSquashTime: 0.15,
    // Crouch: 3 layered pieces on the same 1072x1272 canvas (feet at the bottom), bottom to top:
    // junie-crouch-body, -ear-left, -ear-right. junie-crouch.png (flattened) is only a fallback.
    crouch: {
      art: 'junie-crouch',          // fallback
      pieces: { body: 'junie-crouch-body', earLeft: 'junie-crouch-ear-left', earRight: 'junie-crouch-ear-right' },
      earPivots: [[264, 744], [808, 744]],   // bottom centre of each ear (measured from the art)
      ears: {
        flop: 6,              // degrees, gently back and forth while crouched and running
        lag: 0.9,             // radians behind the running bob (like the standing ears)
        offset: 0.5,          // radians the right ear trails the left
        enterSwing: 12, enterIn: 0.06, enterOut: 0.3, enterEase: 'back.out(3)',   // swing down/back on entering, bouncy settle
        standFlick: 10, flickIn: 0.06, flickOut: 0.2,                             // standing ears flick up on standing back up
      },
      box: [120, 512, 952, 1272],   // hitbox source in the art: body width, crouched top to feet (760 tall)
      bob: 6,                       // px: smaller running bob while crouched (no ear flop or blink)
      enterSquash: 0.12, exitStretch: 0.1, time: 0.08,  // quick squash going down, stretch standing up (seconds)
      fastFall: 3,                  // gravity multiplier while holding crouch in mid-air
      fallbackScale: [1.12, 0.6],   // only used if junie-crouch.png is missing: squash the standing art instead
    },
    blink: { min: 2, max: 5, duration: 0.1 },
    earTopY: 0,               // ear tips (layer-file px). Full height = feet (bodyBox bottom) - earTopY = 1272
    // Hitbox: body width, full height (ear tips to feet), shrunk on each side.
    hitbox: { shrinkX: 0.08, shrinkY: 0.08 },
    // Dead face: X eyes, no blinking, no bob, ears droop.
    dead: { earDroop: 8, earDroopTime: 0.15, ease: 'power2.out' },  // degrees each ear rotates down/outward, seconds
  },

  // ---------------------------------------------------------------- obstacles (assets/obstacles/)
  // 8x pixel art drawn at Junie's scale (player.scale). Boxes are hitboxes in the image's own px
  // (x1, y1, x2, y2), each shrunk by `shrink` (half on each side). Animations never move a hitbox.
  obstacles: {
    art: 'assets/obstacles/',
    shrink: 0.10,
    ladybug:  { file: 'ladybug',  size: [960, 512],  boxes: [[0, 0, 960, 512]],
                bob: { artPx: 1, period: 0.25, phase: 0 } },          // tiny crawling bob
    rolypoly: { file: 'rolypoly', size: [888, 496],  boxes: [[24, 0, 888, 496]],   // skips the antenna on the left
                bob: { artPx: 1, period: 0.25, phase: 0.5 } },        // half a beat after the ladybug
    snail:    { file: 'snail',    size: [1064, 784], boxes: [[296, 0, 1064, 784], [48, 400, 500, 784]],   // shell + head/neck (no eye stalks)
                squash: { scaleX: 1.03, scaleY: 0.98, duration: 0.8 } },   // slow slide, anchored at the bottom
    bee: {
      layers: ['bee-wing-back', 'bee-body', 'bee-wing-front'],   // bottom to top, all 760x592
      fallback: 'bee',
      size: [760, 592],
      boxes: [[0, 160, 760, 592]],                               // body only, not the wings
      pivots: { 'bee-wing-back': [444, 220], 'bee-wing-front': [380, 212] },   // wing bases
      flap: { degrees: 20, period: 0.16, offset: 0.7 },          // 0.08 s per stroke; back wing a bit out of sync (radians)
      hover: { artPx: 2, period: 0.5 },                          // gentle up-down
    },
    // Ground obstacles are picked at random by weight; bees are the flying obstacle (3 heights).
    spawn: {
      weights: { ladybug: 1, rolypoly: 1, snail: 0.6, bee: 0.8 },
      unlock: { snail: 120, bee: 180, beeHigh: 320 },            // score at which each joins the mix
    },
  },

  // ---------------------------------------------------------------- obstacle placement
  // Fractions of Junie's FULL height (ear tips to feet = 1272 art px x player.scale), so they
  // stay correct if the scale changes. game.js turns these into positions at startup.
  traps: {
    // Bees (all flying traps) are avoided by CROUCHING. Their bottom edge sits between:
    //   lowest:  crouching top (crouchHeight) + crouchMargin x crouchHeight   -> crouching always passes
    //   highest: standing hitbox top - standOverlap x fullHeight              -> standing always gets hit
    // beeLow / beeMid / beeHigh are spread across that window.
    crouchMargin: 0.10,
    standOverlap: 0.08,
    jumpMargin: 0.10,    // a full jump lifts Junie's feet at least this far (x fullHeight) above the tallest ground trap (the snail)
    // Fair spawns: after a bee comes a ground trap (or the other way round), the gap allows a whole
    // jump (airtime) plus this many seconds to switch between jumping and crouching.
    switchTime: 0.3,
  },

  // ---------------------------------------------------------------- RAINBOW CLOUD 9 (the Rainbow Dash mode; replaces night)
  // Starts where night used to (score 1000, then every 2000 points). Press D to start one right away.
  rainbowDash: {
    // In normal points (before the multiplier), so a dash's bonus points never bring the next one sooner.
    firstAtScore: 1000,           // first dash after this many normal points
    everyScore: 2000,             // then again this many normal points after the previous one started
    duration: 12,                 // seconds
    debugKey: 'KeyD',
    hudInk: ['#FFFFFF', '#D6F0FB'],   // score / HI colours while the Cloud 9 sky is showing
    banner: { text: 'RAINBOW CLOUD 9!', px: 14, top: 150, in: 0.45, ease: 'back.out(2.5)', hold: 1, out: 0.4,
              color: '#ffffff', outline: '#00AEEF', underline: 2 },   // underline: rainbow, this many font px tall
    // RAINBOW CLOUD 9 scenery: Junie runs "on cloud nine". Each listed layer gets a twin recoloured once at load
    // (pixel by pixel, crisp) or, if it exists, assets/bg-cloud9/<same file name>. Twins scroll exactly with their
    // normal layer; a cloud-bank wipe with a rainbow leading edge switches between them.
    scenery: {
      art: 'assets/bg-cloud9/',
      layers: ['sky', 'clouds-far', 'clouds', 'hills-far', 'hills-near', 'grass', 'vignette'],
      // Recolour by role: `main` = the layer's most common colour, `darker` / `lighter` = every colour darker /
      // lighter than it (e.g. the grass blade edges are darker -> light blue cloud-bump edges).
      palette: {
        sky: { bands: ['#107DAB', '#128EC3', '#149FDA', '#1DADEA', '#35B6EC', '#8FD8F5'], horizon: 1224 },   // 6 hard-edged bands, deep top -> light horizon
        'clouds-far': { main: '#FFFFFF', darker: '#D2EEFA', lighter: '#FFFFFF' },
        clouds: { main: '#FFFFFF', darker: '#CDEBF8', lighter: '#FFFFFF' },        // pure white, light blue shading
        'hills-far': { main: '#A8DCF2', darker: '#A8DCF2', lighter: '#A8DCF2' },   // distant cloud banks
        'hills-near': { main: '#D6F0FB', darker: '#BFE6F7', lighter: '#BFE6F7' },  // closer cloud banks + shading step
        grass: { main: '#FFFFFF', darker: '#B5E2F5', lighter: '#FFFFFF' },         // the cloud floor; blade edges -> puffy blue edge
        vignette: { main: '#107DAB', darker: '#0C6A93', lighter: '#1690C4' },      // Cloud9 deep blue
      },
      // the wipe: a puffy white cloud bank with a rainbow stripe on its leading edge (pixel edges)
      wipe: { duration: 0.7, ease: 'none', bandWidth: 432, bump: 48, cloud: '#FFFFFF', shade: '#D6F0FB',
              rainbow: ['#ff4d4d', '#ff9f1c', '#ffd60a', '#4cd964', '#3ec7e8', '#9b6dff'] },
      arc: { outerRadius: 640, bandArtPx: 2, centerX: 1500, centerY: 940, opacity: 0.7,   // far-sky rainbow, behind the far cloud banks
             colors: ['#ff6b6b', '#ffa94d', '#ffe066', '#69db7c', '#4dabf7', '#b197fc'] },
      sparkles: { count: 12, yRange: [60, 640], life: [0.6, 1.4], wait: [0.2, 1.6], color: '#ffffff' },   // 4-point stars, 3x3 art px
      floorPuffs: { count: 46, colors: ['#ffffff', '#eaf8ff'], y: [1224, 1248] },                        // tiny sparkle puffs on the cloud floor
      // Cloud 9 logo clouds: 3-4 drift by during the mode (the usual rare one carries on as normal).
      logoClouds: { count: 4, speed: [0.8, 1.3], yRange: [40, 420], respawnDelay: [0.5, 3] },
      detailsFadeOut: 0.7,
    },
    // Rainbow aura around Junie: pixel outline built from each part's silhouette, stepping through the colours.
    aura: {
      thickness: 2,        // art px (inner, solid)
      ring: 1,             // art px more for the outer ring
      ringAlpha: [0.25, 0.5], pulse: 0.5,   // outer ring opacity range, seconds per fade (yoyo)
      colors: ['#ff4d4d', '#ff9f1c', '#ffd60a', '#4cd964', '#3ec7e8', '#9b6dff'],   // inner aura: steps through these
      ringColor: '#00AEEF',   // outer ring: Cloud9 blue
      cycle: 1.2,          // seconds per full colour cycle (solid steps)
      fadeIn: 0.3, fadeOut: 0.4,
      sparkles: { every: [0.3, 0.6], life: 0.3, color: '#fffbe0' },
    },
    multiplier: {
      multiplierStart: 1.5,      // when the mode starts
      multiplierPerCoin: 0.1,    // added per coin
      multiplierMax: 3,
      rainbowCoinBonus: 0.5,     // for a special rainbow coin (there isn't one in the game yet; capped at multiplierMax)
      multiplierHoldTime: 3,     // seconds it holds after the mode ends, then...
      countDown: 1.5,            // ...counts back down to x1 over this many seconds
      pulse: 0.3,                // HUD pulse when it goes up
    },
    coins: {
      art: 'assets/fx/coin.png',  // optional; a pixel-art placeholder is drawn if it's missing
      scale: 0.5,                 // coin.png is 8x art: 0.5 = 4 stage px per art pixel (placeholder uses the same)
      pickup: 1.2,                // pickup box = coin size x this (forgiving)
      arc: [5, 7],                // coins over a ground trap, along the real jump curve
      row: [4, 6],                // coins under a bee, at crouch height
      rowSpacing: 26,             // units between coins in a row/line
      bonusLine: [3, 5],          // bonus line in a gap, at jump height
      bonusChance: 0.6,
      spin: 7,                    // radians/s of the fake 3D spin
      bob: 3, bobSpeed: 4,        // units, radians/s
      pop: 0.15,                  // seconds: scale up + fade when collected
      // During RAINBOW CLOUD 9: Cloud9-blue rim, white centre, a pixel "9" (placeholder unless coin-c9.png exists)
      c9: { art: 'assets/fx/coin-c9.png', outline: '#0B5C80', rim: '#00AEEF', center: '#FFFFFF', nine: '#107DAB' },
    },
    // Trail: ONE rainbow (assets/fx/rainbow-trail.png, 704x344), attached to Junie, behind all her layers.
    // Drawn as 1-art-pixel vertical strips riding a wave that travels from her (right end, still)
    // to the loose left end (amplitude up to wave.amp art px). Offsets snap to whole art pixels.
    trail: {
      art: 'assets/fx/rainbow-trail.png',
      at: [-168, 896],            // top-left in Junie's 1072x1272 art frame (art px)
      stripArtPx: 8,              // strip width in the image (1 art pixel)
      wave: { cycle: 0.6, waves: 1.5, amp: 3, ampCurve: 1.5 },   // seconds per cycle, waves along it, art px at the tip, how fast amp grows toward the tip
      stretch: { scale: 1.05, duration: 0.4 },   // slowly streams out from the attached end (yoyo)
      lag: 0.08,                  // seconds the loose end trails behind Junie's height (bends on jumps / landings)
      crouchDropY: 32,            // art px lower while crouching (follows her lower body)
      grow: 0.3, shrink: 0.3,     // seconds: grows out from behind her at the start, shrinks back at the end
      fadeOut: 0.5,               // seconds: fades out if she dies
    },
  },

  // ---------------------------------------------------------------- controls
  controls: {
    crouchKeys: ['ArrowDown', 'KeyS'],   // hold to crouch
    // Touch: swipe down to crouch, tap to jump. A touch waits up to `decide` seconds (or until it
    // moves) to see whether it's a swipe, then jumps.
    swipe: { distance: 60, decide: 0.08, hold: 0.6 },  // px down (stage px), seconds, seconds crouched after the swipe
  },

  // ---------------------------------------------------------------- transitions (seconds)
  transitions: {
    toGame: {
      exitDuration: 0.7, exitEase: 'power2.inOut', exitStagger: 0.06,  // title pieces move + fade together
      junieFromX: -560, junieDelay: 0.15, junieDuration: 0.9, junieEase: 'power2.out',  // player runs in from the left
      speedRamp: 1.0, speedEase: 'sine.inOut',  // grass/obstacle speed: title speed -> run speed
      hudAt: 0.8, hudDuration: 0.3,
      total: 1.1,          // control goes to the player here
      noSpawnFor: 1.0,     // ...and the first obstacle waits this long after that
    },
    toTitle: {
      outDuration: 0.5, outEase: 'power2.in', slideY: 80,  // panel, HUD, Junie and obstacles leave together
      titleIntroAt: 0.3,   // title intro starts while the game is still fading out
      staticFadeIn: 0.5,   // C9 logo + title Junie fade in at their final positions
    },
    restart: {
      outDuration: 0.25,   // obstacles + Junie fade out
      inDuration: 0.25,    // Junie fades back in at the start position
      speedRamp: 0.6,
      noSpawnFor: 1.0,
    },
    grassSmoothing: 0.4,   // seconds for the grass to ease to a new speed when it isn't locked to the obstacles
  },

  debugKey: 'KeyH',        // toggles hitbox drawing

  // ---------------------------------------------------------------- leaderboards (scores.js)
  // LEADERBOARD = all-time top 10 on this device. DAILY = today's top 10, resetting at local midnight.
  scores: {
    storageKey: 'junieRun.scores.v2',
    lastNameKey: 'junieRun.lastName',   // the last name entered, offered (selected) as the next default
    size: 10,                     // entries per board
    timeZone: 'America/New_York', // when "today" starts and ends
    nameMax: 12,                  // typed names: letters, numbers and spaces
    emptyName: 'PLAYER',          // saved when the box is left empty
    // Public booth filter. The name is lowercased, spaces removed and look-alike digits swapped
    // (leet below); if any of these appear anywhere in it, the player is asked for another name.
    // Kept to words that rarely hide inside real names (no "ass" or "dick": Cassie, Bassel, Dickens...).
    blocklist: [
      'fuck', 'fuk', 'fck', 'shit', 'bitch', 'btch', 'cunt', 'pussy', 'penis', 'vagin', 'nigg', 'niga',
      'faggot', 'fagg', 'slut', 'whore', 'rapist', 'porn', 'nazi', 'hitler', 'kkk', 'twat', 'wank', 'jizz',
      'boob', 'tits', 'bastard', 'asshole', 'dumbass', 'retard', 'sex', 'xxx', 'kys', 'killyourself', 'cocksuck',
    ],
    leet: { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', 9: 'g' },  // 1 is also checked as 'l'
    entryTimeout: 45,             // seconds of no input before the name entry saves itself (unattended booth)
    resetKey: 'KeyR',             // hold Shift + this on the title screen...
    resetHold: 3,                 // ...for this many seconds to get the "Reset all scores?" prompt
  },

  // Leaderboard panels on the title screen (same wooden board and bounce as the title sign).
  boards: {
    drop: { fromY: -1400, duration: 0.8, ease: 'bounce.out', delay: 0.15 },
    exit: { toY: -1400, duration: 0.4, ease: 'power2.in' },
    titleOut: { duration: 0.4, ease: 'power2.inOut' },   // sign + buttons slide out of the way
    titleBack: { duration: 0.45, ease: 'power2.out', delay: 0.15 },
    switchFade: 0.15,     // fade when switching ALL-TIME <-> TODAY
    // Row tints: top 3, and the player's latest entry
    colors: { gold: '#ffd54a', silver: '#dfe3ea', bronze: '#e8a46a', mine: '#9be36a' },
  },

  // Dev mode: press ` (backquote) to toggle, or open the page with ?dev. Shows a panel with the keys.
  devMode: {
    key: 'Backquote',
    speedStep: 100,        // units/s added/removed by ] and [
    scoreStep: 500,        // points added by = (reaches Rainbow Dash, unlocks harder traps)
    slowMo: 0.25,          // time scale for O
  },

  // ---------------------------------------------------------------- game over
  gameOver: {
    delay: 0.5,               // seconds after death before the panel (or name entry) appears
    inputLock: 0.5,           // seconds the panel ignores input after it appears
    afterSaveLock: 0.4,       // seconds RESTART / TITLE stay locked after a name is saved (so the same Enter doesn't restart)
    drop: { fromY: -1100, duration: 0.8, ease: 'bounce.out' },  // same feel as the title sign
    exit: { toY: -1100, duration: 0.45, ease: 'power2.in' },
    art: { restart: 'assets/ui/btn-restart.png', title: 'assets/ui/btn-title.png' },
    buttonSize: [800, 192],   // slot size for each button (art is scaled down to fit if larger)
  },

  fullscreenButton: { size: 112, margin: 32 },
};
