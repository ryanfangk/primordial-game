# Intent log

Every ask and decision Ryan has made for this game, one JSON object per line, grouped by domain.
It exists so the game, and the choices behind it, can be rebuilt in another project or setting.

## Files

| File | Covers |
|---|---|
| `project.jsonl` | Goals, stack, scope, budget, process |
| `story.jsonl` | Storylines, arcs, uncanny curve, Stage 1 premise |
| `characters.jsonl` | Character roster and framing |
| `stage.jsonl` | Stage 1 layout, rooms, detail, damage, cutscenes |
| `gameplay.jsonl` | Puzzles, hiding, stamina, flashlight, inventory, catalog, difficulty |
| `combat.jsonl` | Weapons and balance (non-lethal) |
| `creatures.jsonl` | Creature look and behaviour |
| `controls.jsonl` | Keys, mouse feel, shortcuts |
| `comfort.jsonl` | Motion sickness, settings, fullscreen |
| `ui.jsonl` | HUD, ring, menus |
| `art.jsonl` | Atmosphere and assets |
| `audio.jsonl` | Sound |
| `deploy.jsonl` | Hosting decisions |
| `testing.jsonl` | Self-testing and reported bugs |

## Record fields

- `id`: `I-<domain>-<n>`, stable once written.
- `kind`: goal, requirement, constraint, pillar, balance, decision, bug, budget, process, priority, reference, scope, order, character.
- `at`, `where`, `message_id`: when and where Ryan said it (`channel` is the gamedesign chat, `task-thread` is the game task's thread).
- `said`: Ryan's own words, quoted (trimmed to the relevant part, never reworded).
- `realised_as`: how the game meets it right now.
- `status`: `done`, `in_progress`, `todo`, `standing` (applies to all future work) or `superseded`.
- `superseded_by`: the id of the newer ask that replaced it.

New asks are appended to the matching file; a record is only edited to update `realised_as`, `status` or `superseded_by`.
