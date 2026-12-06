# Development Notes — Junie Run

## The idea

I started from a hand-drawn sketch: Junie, the JetBrains AI coding agent mascot, runs along the grass and jumps over a ladybug. The notes on the sketch said:

- jump to get over obstacles
- it gets faster as you go
- you can crouch as well

The goal was a game anyone walking past a Cloud9 booth understands in about 3 seconds and plays in about 1 minute, with a reason to come back and beat the leaderboard.

## Designing for a booth, not a browser tab

A booth game gets played by strangers, one after another, often with nobody watching the screen. That drove most of the decisions:

| Booth problem | What the game does |
| --- | --- |
| Nobody knows the game is there | **Attract mode:** the title screen runs a self-playing demo so the screen is always moving. |
| Players need a reason to stay or come back | **Two leaderboards**, ALL-TIME and TODAY (resets at midnight), with a typed name entry (works with phone keyboards) and a filter for offensive names. |
| A player walks away mid-screen | **Auto-reset:** the game returns to the title screen after 20 s of no input on the game-over screen and 45 s on the name screen. |
| The next player mashes keys right after a crash | A short **restart cooldown** so a crash doesn't instantly skip the game-over screen. |
| Event Wi-Fi is unreliable | **No dependencies and no network:** plain HTML, CSS and JavaScript, with sounds generated in code. |
| Staff need a fresh board each day | The TODAY board resets by itself at midnight; holding **Shift + R** for 3 s on the title screen asks to clear everything. |
| Different hardware at events | Keyboard **and** touch controls. The game fills any screen shape without black bars and goes fullscreen on the first start; **F** toggles fullscreen, **M** mutes in a noisy hall. The mouse pointer hides during play. |

## Gameplay design

- **Crouching has a purpose.** Ground traps are jumped, bees are crouched under (hold ↓/S or swipe down); jumping into a bee ends the run. That makes the "can crouch as well" note from the sketch an actual decision, and the spawner never asks for a jump and a crouch at the same moment.
- **Variable jump height.** Tapping gives a short hop and holding gives a full jump. Holding down in mid-air fast-falls.
- **Difficulty ramps three ways.** Speed rises every second, gaps between obstacles shrink as the score climbs, and new obstacle types unlock by score (pairs → snails → bees → trios → high bees → a ladybug riding a snail), so the game keeps changing.
- **Fair gaps.** Even at its tightest, the spacing between obstacles scales with speed, so you can always land and jump again.
- **Night mode.** At 1000 points the sky fades to night with stars and a moon for 300 points, and returns every 2000 points. Night is kept rare on purpose so reaching it feels like an achievement. It marks progress and changes how the screen reads mid-run.
- **Forgiving hitboxes.** Collision boxes are slightly smaller than the drawings, so near-misses feel good instead of unfair.
- **Original art.** The built-in graphics are drawn in code from my sketch (leaf crown, sparkles, ladybugs, snails, bees, outlined clouds). Each one can be replaced by my own hand-drawn PNG: `art/drawing-sheet.png` lists every sprite with its size and ratio, and `art/templates/` has transparent templates with ground lines and hitboxes to draw over.

## How AI was used (Best AI-Powered Workflow Story)

- **Tools:** WebStorm as the IDE, with an AI coding agent (Claude Code) working in the project.
- **Workflow:**
  1. I shared my sketch and the hackathon category, and explained it was for a booth.
  2. The agent proposed the booth-specific features above (attract mode, leaderboard, idle reset) based on the "booth game" requirement, not just the runner mechanics.
  3. It wrote the first playable version (`index.html`, `style.css`, `game.js`) in one pass, with the difficulty values in a single `CFG` object so I can tune them by hand.
  4. I playtested and adjusted. *(add your changes here)*
- **What AI sped up:** going from a sketch to a working game with physics, collisions, a leaderboard and sound in one session, so the rest of my time could go to playtesting and tuning the feel.
- **What stayed mine:** the concept, the character and its look, the obstacle theme, and the final tuning decisions.

## Project structure

```
index.html                    page shell + name-entry box
title.js / title.css           animated pixel-art title screen (GSAP)
assets/title/                 my title screen art layers
vendor/gsap.min.js            GSAP animation library, saved locally for offline booths
style.css                     full-window layout
game.js                       the whole game: config, physics, obstacles, day/night, drawing, audio, leaderboard, input
assets/                       my hand-drawn PNGs (each one replaces the built-in drawing)
art/drawing-sheet.png         every sprite's file name, size and ratio
art/templates/                transparent drawing templates (with and without guide lines)
tools/make_art_templates.py   regenerates the sheet and templates (pure Python, no dependencies)
README.md                     how to run, play and add art
NOTES.md                      this file
```

## Dev log

| Date | Update |
| --- | --- |
| 2026-12-01 | Concept sketch; first playable build with attract mode, leaderboard, touch controls and difficulty ramp. |
| 2026-12-05 | Fills the whole screen; players type full names on the leaderboard; harder difficulty curve with high bees and snail riders; night mode; drawing sheet and templates for my own art. |
| 2026-12-05 | Night mode made rarer (first at 1000 points, then every 2000). Hand-drawn pixel-art title screen animated with GSAP: sign drop, Junie squash-and-stretch, button pop-in, idle loops. |
|  | *(add playtest notes / tuning changes here)* |

## Ideas for next steps

- Power-up (for example, a leaf shield that absorbs one hit)
- A QR code on the game-over screen that links to the project
- Gamepad support for arcade-style booth setups
