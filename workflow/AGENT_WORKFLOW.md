# Multi-agent game build workflow

> **Guiding principle: the story leads, the mechanics follow.** The game is a story you play through, not a set of
> mechanics with a story added on. Every rule, room, item and creature behaviour should come from something that
> happens in the story, and the story should teach each rule before the player needs it.

A portable way to build a game with several AI agents (or people) working in parallel without stepping on each other.
It was written for Paleo-X, but nothing here depends on Paleo-X: copy the `workflow/` folder, `intents/` (empty it)
and `docs/ARCHITECTURE.md` (adapt the folder map) into a new project. Improve it as you learn: each change gets a line
in the changelog at the bottom.

## 1. The three sources of truth

| Source | What it holds | Who writes it |
| --- | --- | --- |
| `intents/*.jsonl` | Every ask and decision from the owner, in their own words, grouped by domain, with date, source and status | Coordinator only |
| `docs/` | Story bible, stage designs, research, architecture, performance notes | The role that owns each doc |
| `src/` + `scripts/` | The game and its tests, grouped by domain (see `docs/ARCHITECTURE.md`) | The role that owns each folder |

Rule: an agent never invents a requirement. If it isn't in an intent record, a doc or the brief, it asks the coordinator.

## 2. Roles and what each owns

| Role | Owns (writes) | Reads | Done when |
| --- | --- | --- | --- |
| **Coordinator** | `intents/`, the plan, briefs, final reports | everything | every open intent has a status and the owner has the result |
| **Story and characters** | `docs/STORY_AND_WORLD_BIBLE.md`, `docs/STAGE_n.md` story sections, `src/simulation/content/` text | intents: story, characters | each stage has who, why, what happened, and every item and catalog entry has text |
| **Level design** | `src/simulation/world/stageN-layout.ts`, room purpose and condition tables | story docs, intents: stage | rooms, doors, props, hide spots, nav points and objectives are placed; sim smoke passes |
| **Systems (rules)** | `src/simulation/core`, `entity/`, `item/`, `interaction/` | intents: gameplay, combat, creatures, controls | rules work headless; `scripts/sim-smoke.ts` covers each new rule |
| **Assets and art** | `src/presentation/entity`, `prop`, `texture`, `ambient` | story and level docs, intents: art, creatures | every prop kind and entity has a builder; no copied assets; light count unchanged |
| **Scene and UI** | `src/presentation/scene`, `hud`, `src/ui`, `src/input`, `src/main.ts` | intents: ui, comfort, controls | settings, menus, HUD and cutscenes work; comfort options respected |
| **Audio** | `src/audio` | intents: audio | every event and ambient emitter has a sound, all positional where it has a place |
| **Play-tester** | `scripts/play-test.ts`, screenshots | intents: testing, the brief | play-test covers the new feature, passes with no console errors, screenshots reviewed by eye |
| **Performance reviewer** | `docs/PERFORMANCE.md` | the diff, play-test timings | no new lights or shadow casters, pools not allocations, far effects culled |
| **Research** | `docs/research/` | owner's links and named references | sources cited, unconfirmed details marked, "take in spirit, not copy" section |

One agent can hold several roles on a small project. Two agents never own the same file at the same time.

## 3. Phases (in this order)

1. **Intake.** Coordinator records each new ask in `intents/<domain>.jsonl` (`status: open`) before any work starts.
2. **Story first.** Story role writes or updates who, why and what happened. Everything else derives from it:
   each new mechanic must point to the story beat that introduces or explains it, or it waits.
3. **Design.** Level design lays out rooms from the story; systems lists the rules needed; assets lists what must be built.
4. **Build in parallel.** Systems, assets, scene/UI and audio work at the same time in their own folders (see section 4).
5. **Integrate.** One agent wires the pieces together in `main.ts` and the scene renderer.
6. **Test.** `npx tsc --noEmit`, `npm run sim:smoke`, `npm run build`, then the browser play-test. Fix and repeat.
7. **Review.** Performance review of the diff; a second agent reads the diff for bugs and naming.
8. **Ship and report.** Push to main (CI runs the same tests before deploy), check the run, look at the screenshots,
   set each intent's `status` and `realised_as`, then report to the owner what changed and what still needs their own try.

Comfort and blocking bugs jump the queue: they go straight to phase 4 and ship on their own.

## 4. Handoffs

Every piece of delegated work starts from a **brief** and ends with a **handoff note**.

Brief (coordinator to role):
```
Goal: one sentence in the owner's words, with intent ids (I-stage-013, ...)
Owns: the folders and files this agent may change
Reads: docs and intents to read first
Interfaces: the types or functions it must provide or consume (names exactly)
Done when: the checks that must pass, and what the screenshot should show
Out of scope: what not to touch
```

Handoff note (role back to coordinator), kept short:
```
Changed: files
Provides: exported names others can now use
Tested: which checks ran and their result
Open: anything unfinished or uncertain, and which intent it belongs to
```

Interfaces come first: when two roles depend on each other, they agree the state shape in
`src/simulation/state/simulation-state-types.ts` before either builds, so they can work in parallel.

## 5. Review gates

- **Gate A, rules:** sim smoke passes; determinism kept (seeded random only in `simulation/`).
- **Gate B, build:** type check and production build pass.
- **Gate C, play:** browser play-test passes with zero console errors; a reviewer looks at every new screenshot.
- **Gate D, intent:** each intent touched has `status` (`open`, `partial`, `done`, `dropped`) and `realised_as`.
- **Gate E, originality:** no copied code, names, characters, puzzles or assets from reference games or sites.

Nothing ships that fails A to C. D and E are checked in the final report.

## 6. Intent record format

```json
{"id": "I-stage-013", "domain": "stage", "kind": "requirement", "at": "2026-12-16T18:55:38Z",
 "where": "channel", "message_id": "...", "said": "the owner's exact words",
 "realised_as": "what was built and where", "status": "done"}
```
`kind` is one of `principle`, `requirement`, `constraint`, `preference`, `request`, `decision`, `question`.
To rebuild the game elsewhere, hand a new team the `intents/` folder plus this workflow.

## 7. Working within a budget

- Parallel agents cost more. Use them for independent, well-briefed work (an asset set, a research pass); keep integration with one agent.
- Prefer one careful pass with tests over several speculative ones.
- Record cost-relevant limits from the owner as `constraint` intents so every agent sees them.

## Changelog

- 2026-12-16: first version, from the Paleo-X Stage 1 build.
- 2026-12-16: added the guiding principle (story leads, mechanics follow) and the story-beat check in phase 2.
