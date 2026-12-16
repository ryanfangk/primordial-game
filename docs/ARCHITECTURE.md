# Paleo-X code architecture

> **Guiding principle: the story leads, the mechanics follow.** Paleo-X is a story you play through, not a set of
> mechanics with a story added on. Every rule, room, item and creature behaviour should come from something that
> happens in the story, and the story should teach each rule before the player needs it.

Code is grouped by **domain**, then by **entity or item**, so each thing lives in one place and new things
slot in beside their siblings. File names say exactly what the file holds, at least at the entity-item level
(`creature-behavior.ts`, `weapon-fire.ts`), never vague words like `contract`, `utils`, `misc` or `manager`.

## Folder map

```
src/
  main.ts                         game loop, modes (title, playing, paused, menu, notebook, cutscene), cutscene scripts
  simulation/                     headless rules: no Three.js, DOM or audio. Runs in Node for tests.
    index.ts                      the only public entry; everything outside imports from here
    state/simulation-state-types.ts   SimState, Command, SimEvent and every entity's state shape
    core/
      simulation-setup.ts         createSim, addPlayer, shared lookups (door open, collision boxes)
      simulation-step.ts          step(state, commands, dt): applies commands, runs every update in order
      simulation-tuning.ts        TUNING numbers, WEAPONS stats, DIFFICULTY presets
      collision-geometry.ts       vectors, circle sliding, ray tests
      seeded-random.ts            deterministic RNG kept inside the state
    entity/
      player/player-update.ts     movement, stamina, stance, composure
      creature/creature-behavior.ts   K-6 senses, modes (wander, hunt, flee, sedated...) and pathing
      phantom/phantom-behavior.ts     uncanny-stage phantom, echoes, ring contacts
      npc/assistant-npc-behavior.ts   Nadia at the front desk: greeting lines and walk-away route
    item/
      weapon/weapon-fire.ts       dart rifle, SMG, thermal deterrent; reload and switching
      lure/lure-update.ts         thrown noise lure
    interaction/
      interaction-focus.ts        what the player is looking at and its prompt
      interaction-handlers.ts     E-key actions, hiding, puzzles
    world/
      stage1-layout.ts            rooms (with purpose and condition), walls, doors, props, hide spots, spawns
      navigation-pathfinding.ts   nav graph and path search
      room-state-update.ts        catalog discovery and light flicker per room
    content/stage1-content-definitions.ts   items, objectives, bonus tasks, catalog text
  presentation/                   everything drawn with Three.js; reads SimState, never changes it
    scene/game-scene-renderer.ts  camera, lights, post effects, viewmodels, particles
    scene/stage1-level-builder.ts builds Stage 1 rooms and props from the layout
    entity/creature/dinosaur-rig.ts   skeleton-first skinned dinosaur and its animation
    entity/phantom/phantom-mesh.ts
    entity/npc/assistant-npc-figure.ts  Nadia's figure and walk cycle
    ambient/ambient-life-effects.ts     leaking pipe, tap drip, sparking cable, server lights, decon mist, and their sound cues
    prop/merged-mesh-builder.ts   batches many boxes and cylinders into one mesh per material
    prop/prop-builders.ts         one builder per prop kind (lab bench, rack, locker...)
    texture/text-panel-texture.ts canvas textures for signs and screens
    hud/hud-overlay.ts            DOM HUD: prompts, toasts, ring, stamina, markers
  input/player-input-controller.ts    keyboard and mouse to Commands; shortcut blocking
  audio/game-audio-engine.ts      synthesized Web Audio: footsteps, weapons, creature voices, ambience, environment cues
  ui/settings/settings-menu.ts    comfort and control settings
  ui/notebook/notebook-panel.ts   checklist, items, catalog, map
scripts/sim-smoke.ts              headless rules test
scripts/play-test.ts              browser play-test (Playwright, software WebGL) run before every deploy
```

## Rules

1. **Simulation is the source of truth.** Only `step()` changes `SimState`, and only through `Command`s. Presentation, audio and UI read state and events.
2. **Dependencies point inward.** `presentation`, `audio`, `ui` and `input` may import `simulation`; `simulation` imports none of them.
   Outside code imports from `simulation/index.ts`, plus `state/simulation-state-types.ts` and `world/stage1-layout.ts` for types and layout data.
3. **One entity or item per folder.** Its state shape goes in `state/simulation-state-types.ts`, its rules in `simulation/entity/<name>/` or `simulation/item/<name>/`,
   and its look in `presentation/entity/<name>/`.
4. **Specific names.** `<thing>-<role>.ts`, for example `assistant-npc-behavior.ts` and `assistant-npc-figure.ts`. Exported functions say what they do: `startAssistantGreeting`, `updateCreature`.
5. **Keep the light count constant.** Effects glow with emissive materials and bloom instead of new lights.
6. **Determinism.** Random numbers in the simulation come from `seeded-random.ts`; presentation effects may use `Math.random`.

## How to add things

- **A creature or NPC:** add its state to `SimState`, create `simulation/entity/<name>/<name>-behavior.ts` with `create...` and `update...`,
  call the update from `core/simulation-step.ts`, export it from `index.ts`, then draw it with `presentation/entity/<name>/<name>-figure.ts` from the scene renderer.
- **A weapon or item:** stats in `core/simulation-tuning.ts`, rules in `simulation/item/<name>/`, inspect text in `content/`, viewmodel in the scene renderer.
- **A room:** add it to `ROOMS` in `world/stage1-layout.ts` with a written purpose and condition, then its walls, doors, props and nav points.
- **A stage:** add `world/stage2-layout.ts`, `content/stage2-content-definitions.ts` and `scene/stage2-level-builder.ts` next to the Stage 1 files.
- **Ambient motion:** add an emitter in `presentation/ambient/ambient-life-effects.ts` and, if it makes a sound, a cue in `audio/game-audio-engine.ts`.

Always run `npm run sim:smoke`, `npx tsc --noEmit` and the play-test before pushing.
