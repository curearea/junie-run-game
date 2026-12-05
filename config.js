/* Junie Run: every timing, distance and art setting in one place.
 * Units: "px" means pixels in the 2560x1440 stage (the art's native size, 8 px = 1 art pixel).
 * Gameplay physics and difficulty (speeds, gravity, obstacle unlocks, night mode) stay in CFG at the top of game.js.
 */
window.JUNIE_CONFIG = {
  stage: { w: 2560, h: 1440, letterbox: '#10131f' },

  // Where feet and obstacles touch the grass (px from the top). The grass fill starts at 1256.
  groundY: 1272,

  // Shared background (title screen + gameplay). Each scrolling layer is two copies, exactly one width apart.
  background: {
    art: 'assets/title/',
    sky:      { box: [0, 0, 2560, 1440] },
    clouds:   { box: [0, 0, 2560, 736],    titleSpeed: 28, gameplayFactor: 0.06, deadSpeed: 28 },  // px/s; gameplay = ground speed x factor
    vignette: { box: [0, 0, 2560, 1440] },
    grass:    { box: [0, 1224, 2560, 1440], titleSpeed: 0 },  // during a run it moves at exactly the obstacle speed
  },

  // ---------------------------------------------------------------- title screen
  title: {
    art: 'assets/title/',
    // Bounding boxes (x1, y1, x2, y2), bottom layer first. pivot = scale/rotation origin as a fraction of the box.
    pieces: [
      { id: 'c9-logo',  box: [0, 424, 1096, 1392] },
      { id: 'junie',    box: [1640, 64, 2560, 1424] },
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
      junie: { bob: 16, duration: 1.2 },
      sign:  { degrees: 1.5, duration: 4 },
      logo:  { float: 10, floatDuration: 2.6, degrees: 1, swayDuration: 3.4 },
      play:  { scale: 1.04, duration: 0.7 },
    },
    exit: {
      duration: 0.6, ease: 'back.in(1.4)', buttonStagger: 0.05,
      signY: -760, buttonsY: 760, junieX: 960, logoX: -1140,
    },
  },

  // Hover / press feel, shared by every wooden button.
  buttons: { hover: 1.06, press: 0.94, hoverDuration: 0.12, pressDuration: 0.08, releaseDuration: 0.25 },

  // ---------------------------------------------------------------- player
  player: {
    art: 'assets/player/',
    layers: ['junie-body', 'junie-eyes', 'junie-mouth', 'junie-blush', 'junie-ears', 'junie-ear-shine'],  // bottom to top
    fallback: 'junie',            // assets/player/junie.png, used if any layer fails to load
    // Measured in the 1408x1664 layer files (your spec's 1056x1264 numbers + 176 left / 328 top padding).
    bodyBox: [288, 744, 1120, 1592],   // head + torso + hands; feet at the bottom edge
    eyeCenter: [704, 992],             // blink squashes around this point
    earPivots: [[400, 752], [1008, 752]],  // bottom tip of the left / right ear
    earSplitX: 704,                    // left ear is left of this x, right ear right of it
    scale: 0.25,                       // keep a multiple of 1/8 (0.25 = clean 2x pixels)
    x: 300,                            // px from the left edge to the centre of Junie's feet

    bob: 12,                  // px the body bounces each step
    stepsPerSecond: 7,        // at the starting speed (rises gently as the game speeds up)
    earFlop: 6,               // degrees, running
    earLag: 0.9,              // radians the ears trail behind the bob
    earAirFlop: 16,           // degrees, in the air
    jumpStretch: 0.12,        // stretch going up
    landSquash: 0.2, landSquashTime: 0.15,
    crouch: { scaleX: 1.12, scaleY: 0.5 },
    blink: { min: 2, max: 5, duration: 0.1 },
    hitboxShrink: 0.1,        // body box shrunk this much on every side
  },

  // ---------------------------------------------------------------- game over
  gameOver: {
    delay: 0.5,               // seconds after death before the panel (or name entry) appears
    inputLock: 0.5,           // seconds the panel ignores input after it appears
    drop: { fromY: -1100, duration: 0.8, ease: 'bounce.out' },  // same feel as the title sign
    exit: { toY: -1100, duration: 0.45, ease: 'back.in(1.4)' },
    art: { restart: 'assets/ui/btn-restart.png', title: 'assets/ui/btn-title.png' },
    buttonSize: [800, 192],   // slot size for each button (art is scaled down to fit if larger)
  },

  fullscreenButton: { size: 112, margin: 32 },
};
