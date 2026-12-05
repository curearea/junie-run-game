# Junie Run

An endless-runner booth game starring Junie. Jump over ladybugs and snails, duck under bees, survive the night, and keep going as the game speeds up. Built for the Cloud9 x JetBrains hackathon (Category 3: Event Mini Game).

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
| Duck (fast-fall in the air) | ↓, S | hold the left third of the screen |
| Fullscreen | F | top-right button |
| Game over: restart / title | R, Space, Enter / T | RESTART / TITLE buttons |
| Mute | M | |

## Booth features

- **Animated title screen** with the C9 logo, Junie and a bouncing sign.
- **Top-10 leaderboard:** players type their name (up to 12 characters). Scores are saved in the browser's `localStorage` on the booth machine.
- **Game over panel:** RESTART starts a fresh run right away; TITLE goes back to the title screen. It ignores input for its first 0.5 s, so a panicked jump doesn't skip it. An unfinished name entry saves as "Runner" after 45 s.
- **Staff reset:** press **Shift + Delete** (or Shift + Backspace) on the title or game-over screen to clear the leaderboard.

## Difficulty

Speed starts at 480 px/s and rises 14 px/s every second, up to a cap of 1350. Gaps between obstacles shrink as the score climbs. New obstacles unlock by score:

| Score | New obstacle |
| --- | --- |
| 0 | single ladybug |
| 50 | ladybug pair |
| 120 | snail (tall) |
| 180 | bees: a low bee to jump, a mid-height bee to duck |
| 260 | ladybug trio |
| 320 | high bee: harmless unless you jump into it |
| 500 | ladybug riding a snail (needs a full jump) |

**Night mode:** at 1000 points the sky fades to night with stars and a moon. Night lasts 300 points and comes back every 2000 points (at 3000, 5000, …).

All of these values are in the `CFG` object and `pickObstacle()` in `game.js`.

## Title screen

The animated title screen lives in `title.js` and `title.css`, using [GSAP](https://gsap.com) (saved in `vendor/`, so it works offline). The art is in `assets/title/`.

- Every timing, distance and bounding box is in the `TITLE` config at the top of `title.js`.
- A tap or click during the intro skips to the finished layout.
- **PLAY** (or Space) sends the sign, buttons, Junie and the C9 logo flying off-screen, then starts the run.
- The sky, clouds, vignette and grass stay on screen and become the gameplay background. The grass scrolls at exactly the obstacle speed, and the clouds drift slower (parallax).
- With the system's "reduce motion" setting on, the finished layout shows with no animation.
- **PLAY** starts the game, **LEADERBOARD** shows the top 10, and **DAILY** calls `openDailyChallenge()`. That function is a placeholder that shows "coming soon".

## Where things are

| File | What it does |
| --- | --- |
| `config.js` | **All art, timing and layout settings:** `groundY`, cloud and grass speeds, title intro and exit, Junie's scale, bob, ears and blink, game over timings |
| `stage.js` | 2560×1440 stage, letterboxing, scrolling background, fullscreen button |
| `game.js` | Gameplay (physics and difficulty in `CFG` at the top), Junie, obstacles, leaderboard, name entry |
| `title.js` / `title.css` | Title screen |
| `gameover.js` | Game over panel |
| `assets/title/` | Title and background art |
| `assets/player/` | Junie's layers: body, eyes, mouth, blush, ears, ear shine |
| `assets/ui/` | `btn-restart.png` and `btn-title.png`. Until these exist, the game uses placeholder wooden buttons |

## Drawing your own art

The obstacles (ladybug, snail, bee) and the moon are drawn in code until you replace them with your own PNGs. Junie and the backgrounds now come from `assets/player/` and `assets/title/`, so ignore the `junie-*`, `cloud`, `bg-*` and `ground` templates in the kit.

1. Open **`art/drawing-sheet.png`**. It lists every sprite with its file name, pixel size and ratio.
2. Open the matching template from `art/templates/guides/` as the bottom layer of your drawing app, and draw on a new layer above it. (`art/templates/blank/` has empty transparent canvases at the same sizes.)
   - **Blue line:** the ground, where feet touch.
   - **Red box:** the hitbox. Keep the body inside it.
   - Junie faces **right**; ladybugs, snails and bees face **left**.
3. Hide the guide layer, export as a **PNG with a transparent background**, and save it in the **`assets/`** folder with the exact file name (for example `assets/junie-run1.png`).
4. Reload the game. Any file you haven't drawn yet keeps the built-in version.

Any size works as long as the ratio matches the template.

To check your night art, open **http://localhost:8765/?night**, which forces night mode.

To regenerate the templates after changing sizes, run `python3 tools/make_art_templates.py`.
