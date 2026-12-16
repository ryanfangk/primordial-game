# Project Paleo-X — Foundation Slice

Web-native first-person survival-puzzle prototype (TypeScript · Three.js · Vite · Web Audio).
This phase is **foundations only**: a story bible, a headless simulation, procedural assets and audio,
and one small mechanics testbed — the **Calibration Bay**. No full levels yet.

## Run

```bash
npm install
npm run dev        # open the printed localhost URL, click to begin
npm run sim:smoke  # headless sim check in plain Node (no browser): scripted solve + determinism
npm run build      # typecheck + production build
```

Needs Node 22.18+ (the smoke test runs TypeScript directly with Node's type stripping).

## Controls

| Input | Action |
|---|---|
| W A S D / Mouse | Move / look |
| Shift | Sprint (loud) |
| Space | Jump |
| C or Ctrl | Crouch / sneak (quiet, smaller sight range) |
| E | Interact |
| F | Flashlight (at Normal stage a beam in the face makes a specimen back off) |
| Left click | Tranquilizer dart — sedates a specimen for 12 s |
| Q | Acoustic lure — pulls specimens to where it lands for 8 s |
| Right click (hold) / Tab (toggle) | Motion tracker (moving targets only, distance-based pings) |
| U | Cycle atmosphere: Normal → Slightly Off → Uncanny |
| R | Reset the testbed |
| H | Controls guide · Esc pauses |

While you play, the game goes fullscreen and keeps browser shortcuts (Ctrl+R, Ctrl+S, Ctrl+W and the like) from firing. Esc pauses and gives the keyboard back. In Chrome and Edge fullscreen catches nearly every key; other browsers still let Ctrl+W and Ctrl+T through, so the page asks before closing mid-game.

Add `?seed=123` to the URL for a repeatable breaker order and lock frequency.

## The testbed loop

1. Take the **keycard** from the desk (southwest).
2. Restore **power**: flip breakers A/B/C in the order on the wiring diagram (east wall). Wrong order trips them.
3. Tune the **frequency terminal** (west wall) to the target shown on the door panel.
4. Use the **door panel** (north). Step through to finish.

Three Lineage-K "Wader" specimens roam the bay. They hear noise, see you in front of them, hesitate
before chasing (a telegraph), and on contact you lose **composure** — never health. At zero you wake at
the entrance with progress kept. The dispenser (southeast) restocks darts and lures.

Finishing power moves the room to **Slightly Off**; finishing the frequency moves it to **Uncanny**.
Pressing `U` takes manual control of the stage.

| | Normal | Slightly Off | Uncanny |
|---|---|---|---|
| Light | steady warm | flicker, one dead lamp, colder | slow red "breathing", thick fog |
| Audio | HVAC + mains hum | beating drone, distant knocks, late echoes of your steps | HVAC fades, formant "voice" drone, a three-note whistle |
| Specimens | wander, investigate, chase | pause to listen, mimic tracker pings | freeze when watched, move only while you move, more upright, paler hide |
| Tracker | honest | echo blips | phantom blips, a presence that never quite arrives |
| Room | — | — | handprint/tally wall texture, a second EXIT sign on the wrong wall |

## Architecture

```
docs/STORY_AND_WORLD_BIBLE.md   characters, three arcs, normal→uncanny curves, sample logs
src/sim/      headless, deterministic game state (no three.js / DOM / audio imports)
  types.ts      Command (MOVE, LOOK, INTERACT, USE_TOOL, COMPLETE_TASK, SOLVE_PUZZLE, SET_STAGE, RESET) and SimEvent unions
  sim.ts        createSim(seed), step(state, commands, dt) → events; creature AI, puzzles, tracker
  layout.ts     Calibration Bay geometry and interactables (shared by sim and renderer)
src/assets/   procedural CanvasTexture PBR maps, modular room kit, Wader + phantom models, handheld tracker
src/audio/    synthesized Web Audio (footsteps, interactions, tools, pings, creature voices, staged ambience)
src/render/   Three.js view, input → commands, DOM HUD
src/main.ts   fixed 60 Hz sim step, render + audio react to events
```

Co-op readiness: all state lives in `SimState` keyed by `playerId`, changes only through `Command`s,
and uses a seeded RNG stored in state — so a server can run `step()` and clients can send commands
later without touching rendering code.

## Deploy

`.github/workflows/deploy-pages.yml` builds and publishes to GitHub Pages on every push to `main`
(Settings → Pages → Source: **GitHub Actions** must be selected once). The site is served at
`https://ryanfangk.github.io/primordial-game/`.
