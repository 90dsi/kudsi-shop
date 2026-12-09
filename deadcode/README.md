# DEADCODE

A keyboard-first typing shooter set in a dead-code wasteland. Every correct keystroke is a bullet; every mistake breaks your combo. Hostiles carry words, incomplete code and bugs, so the game doubles as programming practice.

## Run it

```bash
cd deadcode
npm install
npm run dev
```

Open the printed local URL. Production build:

```bash
npm run build
npm run preview
```

The app is a standalone Vite + React + TypeScript project and does not touch the Flask app at the repository root.

## Controls

| Key | Action |
| --- | --- |
| Any key | Type the active target. Each correct character fires. |
| Tab | Cycle to the next living hostile. Clears partial input. |
| Esc | Pause or resume an active run. |
| Enter | Deploy from a briefing. |
| F2 | Toggle the Words of War hitbox debug overlay. |
| R | Retry immediately from the Words of War debrief. |

No mouse input is required during combat. A hidden input keeps mobile keyboards available.

## Modes

- **Campaign** — 6 districts, 18 contracts, 3 multi-phase bosses. Progress is shared across languages.
- **Quick Play** — a random contract with no campaign stakes.
- **Coding Practice** — no combat, configurable language/topic/difficulty/challenge type, 8-sequence drills.
- **Survival** — endless hostiles, escalating waves, one life.
- **Boss Challenges** — replay the three bosses independently.
- **Arsenal** — buy and equip five weapons, install seven permanent rig upgrades, and unlock rank-gated titles.
- **Words of War** — a separate arcade mode with ordinary English vocabulary, endless waves, and a boss every fifth wave. No code, no compiler.
- **Statistics** — real session history, WPM/accuracy chart, concept mastery, run distribution, arcade records and telemetry.
- **Settings** — callsign, language, difficulty, interface scale, audio, motion/contrast/CRT, targeting, hitbox debug and reset.

## Systems

- Weapons change damage, fire rate, completion damage and special effects (splash, chain, combo scaling).
- Rig upgrades affect max integrity, damage, enemy speed, combo retention, overdrive charge, XP and credits.
- Ranks, XP, credits, stars, titles, districts and bosses persist in `localStorage` under `deadcode.save.v1`.
- Challenges are data-driven and language-aware for Python, JavaScript, C and Java. Adding a language means extending the language/challenge data, not the combat engine.
- Audio is synthesized with WebAudio; art is SVG/CSS. There are no external asset dependencies.

## Words of War

Words of War is its own shell and engine, built on the same persistence layer but not a reskin of the coding campaign. Hostiles wear plain English words drawn from easy, medium and hard banks; the tier climbs with the wave and the same word is avoided while it is still on screen.

- **Waves** — clear every hostile to advance. Waves pay a score and recovery bonus, then a short intermission announces the next wave.
- **Bosses** — waves 5, 10, 15 and 20 spawn The Butcher, Static, The Warlord and The Hollow, then the ladder repeats with more HP. Each boss has a dedicated health bar, long words, several attacks, a half-health enrage that summons backup and shortens the attack interval, and a victory flash with bonus rewards.
- **Targeting** — combat does not pre-select a hostile. The first letter you type locks the closest hostile whose word starts with it; if the typed prefix diverges, it follows the closest word that still matches. Tab cycles manually.
- **Archetypes** — grunt, runner, tank, swarm and elite each move differently, carry different word lengths (HP scales with length) and read differently on the field. Tanks and elites can survive a completed word, but they keep their wounds: the next word does not refill their health bar, so they must be worn down.
- **Hitbox** — the player's collision core is far smaller than the sprite and is centered on the body. Collision uses that ellipse only; `PLAYER_HITBOX` in `src/engine/arcade.ts` controls its size. Press F2 (or enable Hitbox debug in Settings) to draw it.
- **Scoring** — score, combo, accuracy, WPM, enemies remaining and wave rewards live in a dedicated gold HUD. A 200ms input grace after a kill or word completion swallows trailing keystrokes, so finishing a word in your head never shreds the next target's combo. The debrief reports final wave, kills, bosses, WPM, accuracy, max combo, score, survival time, XP and credits, with fast retry on R.
- **Persistence** — arcade runs feed XP, credits and rank like any other mode but keep their own records (`bestWave`, `bestScore`, `bestCombo`, `bossesFelled`, `runs`). Arcade sessions and boss defeats never appear in campaign progress or boss clears.

### Phones

On a phone the game opens straight into Words of War and only the arcade, statistics and settings screens are reachable; campaign, practice and boss challenges need a physical keyboard. Runs start paused behind a **TAP TO TYPE** button. Tapping it focuses a hidden text field, which raises the native keyboard; each letter feeds the same reducer as a physical key. Closing the keyboard (or leaving the tab) pauses the run instead of letting hostiles reach a player who cannot type. The layout tracks `visualViewport.height`, so the arena, vitals and target word stay above the keyboard. `NEXT` switches the locked target.

## Deployment

Live at **<https://90dsi.pythonanywhere.com/play/>** on the same PythonAnywhere account as the shop. The domain root is a chooser between the shop (`/shop/`) and the game. The game stays in this `deadcode/` folder and does not touch the Flask app, database or shop pages.

- Build for the root with `npm run build` (Vite base `/`). `npm run build:pa` is the legacy `/deadcode/` subpath build and is no longer used for the live site.
- Upload the contents of `dist/` to `/home/90dsi/deadcode-root/`. The deployed files are `index.html`, `favicon.svg` and `assets/*` (`/assets/` is mapped to `/home/90dsi/deadcode-root/assets/`).
- `scripts/deploy-pythonanywhere.ps1` does both: set `PA_API_TOKEN` in the environment, then run the script. The token is read from the environment and never committed.
- The combined site is served by `deploy/pythonanywhere/wsgi.py` and `deploy/pythonanywhere/subpath.py` from the shop repository. `subpath.py` serves the chooser at `/`, serves this `index.html` at `/play/`, redirects `/deadcode/*` to `/play/`, and mounts the Flask shop at `/shop/`.
- Shop static assets are served from `/home/90dsi/shop-assets/` via `/shop/assets/`, `/shop/css/` and `/shop/js/`.
- After replacing files, reload the web app on the PythonAnywhere Web tab (or `POST /api/v0/user/90dsi/webapps/90dsi.pythonanywhere.com/reload/`).
- `npm run dev` still serves the game from `/` locally.

## Accessibility

Reduced motion, high contrast, CRT toggle, screen shake, interface scale, auto-target, hints and pause-on-focus-loss are all functional. The game is keyboard-first and targets meet contrast requirements on the dark palette.

## Project layout

```
src/
  components/   shared UI, sprites, manual, result overlay
  data/         levels, districts, bosses, weapons, upgrades, languages, challenges,
                words and arcade wave/boss tuning
  engine/       combat reducer, challenge picker, progression, audio, quickplay,
                arcade reducer
  screens/      menu, campaign, game, practice, bosses, arsenal, stats, settings,
                arcade menu and arcade game
  state/        profile persistence and purchases
  styles/       global, components, menu, screens, game, arcade
```

`src/engine/combat.ts` is the authoritative combat reducer. Boss phases, targeting, damage, rewards and failure states are all resolved there. `src/engine/arcade.ts` owns the same responsibilities for Words of War, including wave flow, homing movement and hitbox collision.
