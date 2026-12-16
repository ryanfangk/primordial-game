# Performance review (Stage 1)

What keeps the game smooth, and what to watch as it grows.

## How it is built
- **Sim and view are separate.** `src/simulation` runs at a fixed 60 steps a second with no Three.js; the renderer only reads its state. Camera position is blended between the last two sim steps and mouse look is applied every frame, so look stays smooth even if the sim step lands unevenly.
- **Merged geometry.** Every room's props are built with a Kit that merges all boxes and cylinders that share a material into one mesh. A detailed lab bench with vials and pipettes costs a few draw calls, not hundreds.
- **Fixed light count.** One point light per room plus the sun, the phone torch, the muzzle flash and red emergency lights. Lights are never added or removed during play (that would make Three.js recompile shaders and stutter); they change intensity only, and room lights more than 30 m away are set to 0.
- **Two shadow casters only:** the sun (atrium) and the phone torch, and only in high quality.
- **Particles are fixed pools** (dust, flame stream, tracers) written in place each frame; nothing is allocated per shot.
- **K-6 is hidden beyond 45 m**, so its skinned mesh isn't drawn from the far end of the lab.
- **Post effects:** bloom (high quality only, at half resolution) and one grading pass for vignette, grain and colour.
- **Low quality** (menu toggle, applies after reload): no shadows, no bloom, no antialiasing, pixel ratio 1.

## Checked
- The automated play-test runs the built game in headless Chromium with software WebGL on every push, and fails the deploy on any page or console error.
- `npm run sim:smoke` checks the sim rules headless (movement, hiding, sedation, stamina, puzzles).

## To watch next
- Text panels and decals use canvas textures; keep them under about 40 and reuse them across stages.
- If later stages need more rooms, load each stage as its own level group and hide the transition with a cutscene, as Stage 1's room title cards do.
- Measure real frame time on Ryan's machine (Chrome DevTools Performance panel) before adding more lights.
