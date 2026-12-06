# Junie Run

An endless-runner booth game starring Junie. Jump over ladybugs and snails, crouch under bees, grab coins in Rainbow Dash, and keep going as the game speeds up. Built for the Cloud9 x JetBrains hackathon (Category 3: Event Mini Game).

👉 **Judges:** see [NOTES.md](NOTES.md) for the design decisions and how AI was used in the build.

## Run it

No build step and no internet needed. Serve the folder and open it in a browser:

```sh
python3 -m http.server 8765   # then visit http://localhost:8765
```

The game is a 2560×1440 scene scaled to fit the browser window (letterboxed at 16:9). Fullscreen is optional: use the button in the top-right corner or press **F**. Esc leaves fullscreen.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Start / jump (hold for a higher jump) | Space, ↑, W | tap the right two-thirds of the screen |
| Crouch (hold; fast-fall in the air, lands crouched) | ↓, S | swipe down (crouches ~0.6 s, or while the finger stays down) |
| Fullscreen | F | top-right button |
| Game over: restart / title | R, Space, Enter / T | RESTART / TITLE buttons |
| Mute | M | |

## Booth features

- **Animated title screen** with the C9 logo, Junie and a bouncing sign.
- **Two leaderboards:** ALL-TIME (top 10 ever on this device) and TODAY (top 10 since midnight, America/New_York; it resets by itself). Scores are saved in the browser's `localStorage` on the booth machine (`scores.js`).
- **Name entry:** a score that makes either board gets a "NEW HIGH SCORE!" text box on the game over panel (a real input, so phone/tablet keyboards work). Up to 12 letters, numbers and spaces; empty saves as "PLAYER". The last name used is pre-filled and selected. Enter / OK saves, Esc / SKIP skips. While the box is open no game shortcut fires. Names containing a blocklisted word (`config.js` → `scores.blocklist`, checked without spaces and with 0→o, 1→i/l, 3→e, 4→a, 5→s…) get "Please choose another name". The panel then shows the placing, e.g. "#3 TODAY  #7 ALL-TIME".
- **Game over panel:** RESTART starts a fresh run right away; TITLE goes back to the title screen. It ignores input for its first 0.5 s, so a panicked jump doesn't skip it. RESTART / TITLE appear once the name is saved or skipped; an unfinished name entry saves itself after 45 s.
- **Staff reset:** on the title screen, hold **Shift + R** for 3 seconds, then choose YES to clear both boards.
- **Vignette:** hidden on the title screen; it zooms in (1.35× → 1×) as a run starts and zooms back out on the way to the title (`config.js` → `background.vignetteZoom`). RESTART doesn't touch it.
- **Testing another day:** open `http://localhost:8765/?today=2026-12-06`, or run `Scores.setFakeToday('2026-12-06')` in the console (`Scores.setFakeToday(null)` to go back). Only the current day's board is kept, so switching days clears the old day's scores.

## Difficulty

Speed starts at 480 px/s and rises 14 px/s every second, up to a cap of 1350. Gaps between obstacles shrink as the score climbs. New obstacles unlock by score:

| Score | New obstacle |
| --- | --- |
| 0 | ladybug, rolypoly |
| 120 | snail (the tallest; shows up a bit less often) |
| 180 | bees (low and mid height): crouch under them |
| 320 | high bee: crouch under it too |

Obstacle art lives in `assets/obstacles/` (8x pixel art, drawn at Junie's scale). Hitboxes, spawn weights, unlock scores and the small animations are in `config.js` → `obstacles`.

**RAINBOW CLOUD 9** (the Rainbow Dash mode, replaces night mode): at 1000 normal points, then every 2000, a 12 s "RAINBOW CLOUD 9!" phase starts. A puffy cloud bank with a rainbow edge wipes the scenery into Cloud9 colours: a deep stepped blue sky, cloud banks instead of hills, a white cloud floor, a Cloud9-blue frame, a far-sky rainbow arc, sparkles, a few Cloud 9 logo clouds and little puffs on the floor. Junie gets a pixel rainbow aura (Cloud9-blue outer ring) and a wavy rainbow streams out behind her. Every obstacle comes with coins on the path that avoids it (an arc along the jump over ground traps, a low row under bees), plus bonus lines in the gaps; during the mode they're Cloud 9 coins (blue rim, white centre, a pixel "9"). The score multiplier jumps to x1.5 and each coin adds +0.1 (max x3). After the mode it holds for 3 s (shrinking bar), then counts back to x1. All of these are in `config.js` → `rainbowDash.multiplier`. Coins and the multiplier show under the score; the game over panel shows the run's coins. Press **D** to start one right away. Settings: `config.js` → `rainbowDash` (`scenery` for the Cloud 9 palette, wipe and extras; `aura`; `coins.c9`). Hand-drawn versions: put a file with the same name as the normal layer (e.g. `bg-sky.png`) in `assets/bg-cloud9/`, and `assets/fx/coin.png` / `coin-c9.png` for the coins; anything missing is generated at load. `JunieRun.coinReport()` checks that every coin is reachable.

All of these values are in the `CFG` object and `pickObstacle()` in `game.js`.

## Title screen

The animated title screen lives in `title.js` and `title.css`, using [GSAP](https://gsap.com) (saved in `vendor/`, so it works offline). The art is in `assets/title/`.

- Every timing, distance and bounding box is in the `TITLE` config at the top of `title.js`.
- A tap or click during the intro skips to the finished layout.
- **PLAY** (or Space) sends the sign, buttons, Junie and the C9 logo flying off-screen, then starts the run.
- The layered background (`assets/bg/`: sky, sun, far clouds, Cloud 9 cloud, balloon, clouds, far and near hills, grass, and the vignette on top) is shared by the title screen and gameplay. The grass scrolls at exactly the obstacle speed; the other layers drift slower (parallax), the balloon floats across and comes back after a random pause, and the Cloud 9 cloud is a rare surprise.
- With the system's "reduce motion" setting on, the finished layout shows with no animation.
- **PLAY** starts the game. **LEADERBOARD** (all-time) and **DAILY** (today) drop in a leaderboard board while the sign and buttons slide away; ←/→ or the arrows switch boards, BACK / Esc / Backspace closes it.

## Where things are

| File | What it does |
| --- | --- |
| `config.js` | **All art, timing and layout settings:** `groundY`, cloud and grass speeds, title intro, transitions (`transitions.toGame`, `toTitle`, `restart`), Junie's scale, hitbox, bob, ears and blink, trap heights (`traps`), game over timings |
| `preload.js` | Loads every image once before anything is shown, and measures each title piece's visible box |
| `stage.js` | 2560×1440 stage, letterboxing, scrolling background, fullscreen button |
| `game.js` | Gameplay (physics and difficulty in `CFG` at the top), Junie, obstacles, dev mode |
| `scores.js` | Both leaderboards (localStorage), today's date, name blocklist |
| `pixelfont.js` | 5x7 pixel font for the boards and name entry |
| `title.js` / `title.css` | Title screen |
| `title-junie.js` | Title screen Junie, built from parts in `assets/title/junie/`: breathing, ear wiggles and flicks, blinks, head tilts, sparkles, and a happy hop when clicked. Settings in `config.js → junieTitle` |
| `gameover.js` | Game over panel |
| `assets/title/` | Title screen art |
| `assets/bg/` | Layered background art (title + gameplay) |
| `assets/player/` | Junie's layers: body, eyes, mouth, blush, ears, ear shine |
| `assets/ui/` | `btn-restart.png` and `btn-title.png`. Until these exist, the game uses placeholder wooden buttons |

## Checking traps and hitboxes

- Press **H** in game to draw the hitboxes: Junie standing (green) and crouching (cyan), solid for the one in use; red for obstacles; dotted lines at her full and crouched heights.
- In the browser console, `JunieRun.clearanceReport()` simulates every trap with the real physics at the start, middle and top speeds, and says whether running, crouching or jumping clears it. It also tests ground-trap/bee pairs at the tightest gap the spawner can pick.
- Trap heights are fractions of Junie's full height (ear tips to feet) in `config.js → traps`, so they stay right if `player.scale` changes.

| Trap | How to avoid it |
| --- | --- |
| Ladybug, rolypoly, snail | Jump |
| Bees (low, mid, high) | Crouch. Standing or jumping hits them |

Bee heights come from Junie's crouch and full heights (`config.js` → `traps`). A bee never follows a ground trap (or the other way round) closer than a full jump plus `traps.switchTime`, so you never have to jump and crouch at once.

## Dev mode

Press **`** (backquote) or open `http://localhost:8765/?dev`. A panel shows the state, FPS, score, speed, coins, multiplier and Rainbow Dash timer, plus these keys:
**I** invincible, **K** die now, **1-6** spawn ladybug / rolypoly / snail / low, mid, high bee, **[ ]** slower/faster, **=** +500 score, **D** Rainbow Dash now, **P** pause, **O** slow-mo, **C** summon the Cloud 9 cloud, **H** hitboxes. Turning dev mode off resets all of these.

## Drawing your own art

Junie, the obstacles and the backgrounds now come from `assets/player/`, `assets/obstacles/` and `assets/bg/`, so ignore the `junie-*`, obstacle, `cloud`, `bg-*` and `ground` templates in the kit.

1. Open **`art/drawing-sheet.png`**. It lists every sprite with its file name, pixel size and ratio.
2. Open the matching template from `art/templates/guides/` as the bottom layer of your drawing app, and draw on a new layer above it. (`art/templates/blank/` has empty transparent canvases at the same sizes.)
   - **Blue line:** the ground, where feet touch.
   - **Red box:** the hitbox. Keep the body inside it.
   - Junie faces **right**; ladybugs, snails and bees face **left**.
3. Hide the guide layer, export as a **PNG with a transparent background**, and save it in the **`assets/`** folder with the exact file name (for example `assets/junie-run1.png`).
4. Reload the game. Any file you haven't drawn yet keeps the built-in version.

Any size works as long as the ratio matches the template.

To check the Rainbow Dash art, start a run and press **D**.

To regenerate the templates after changing sizes, run `python3 tools/make_art_templates.py`.
