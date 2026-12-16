# Asset pipeline (portable)

How real 3D assets get into a browser game built with Three.js. Written for Paleo-X, meant to be copied to other projects.

## Order of work
1. **Characters and creatures first.** They carry the story and are judged hardest. Props wait until the cast is approved.
2. **Preview before import.** Every asset gets preview renders (front, side, close-up, in game light) that the owner approves before it goes into the game.
3. **One room as proof.** After the cast, one room (the atrium) is rebuilt with real assets to set the bar for the rest.

## Sources, best first
| Need | Free and open | Paid or made |
|---|---|---|
| Props, furniture | Poly Haven (CC0), Kenney (CC0), Quaternius (CC0) | Marketplaces |
| Surfaces | Poly Haven, ambientCG (CC0 scanned textures) | |
| Humans | MakeHuman / MPFB (CC0 output), rigged, realistic proportions | Character Creator, Daz (check game-use terms), an artist |
| Creatures | Little realistic open work exists; CC0 packs are low-poly | Marketplace models (e.g. CC-SAN Feathered Raptor, $29.99), an artist, an AI 3D generator plus cleanup |

Reference art from other artists is used for anatomy, proportion, texture and mood only. Never trace it or ship anything made from it.

## Licence tracking
Each asset folder holds `asset.json`: name, source page, author, licence, price paid, date, and what was changed. A check fails the build if any `.glb` lacks one. Paid licences must allow use in a public web game; files served to a browser can be extracted, so confirm with the seller when the licence forbids redistribution.

## Scripted Blender
Blender 5.3 runs headless in the build container (`pip install bpy`, checked Dec 16, 2026). Scripts under `tools/blender/`:
- `import_and_clean.py`: import a source file, apply scale (1 unit = 1 m), name bones, fix normals
- `decimate.py`: make a game copy within the budget below
- `bake.py`: bake textures to one atlas per asset; bake room lighting to lightmaps
- `render_preview.py`: Eevee preview renders for approval
- `export_glb.py`: glTF 2.0 export, then Draco meshes and KTX2 textures

## Budgets (desktop browser, 60 fps target)
- Hero creature: 25k triangles, one 2K PBR set (colour, normal, roughness), 60 bones at most
- Human: 15k triangles, one 2K set
- Prop: 300 to 3k triangles, shared 1K atlas
- Whole scene in view: 500k triangles, 150 draw calls
- Download: under 25 MB for Stage 1

## Folder structure
```
assets/
  character/nadia-okafor/   nadia-okafor.glb  asset.json  previews/
  creature/k6-raptor/       k6-raptor.glb     asset.json  previews/
  prop/furniture/reception-desk/ ...
  surface/terrazzo-floor/   ...
src/presentation/asset/
  glb-asset-loader.ts       caching loader with Draco and KTX2
  character-animation-controller.ts
```

## Automated checks
- `asset-audit`: every glb has an `asset.json`, stays within its budget, and stands at a plausible real size (a person 1.5 to 2 m, a desk top 0.7 to 1.1 m)
- `placement-audit` (already in CI): nothing floats, sinks or sits inside a wall
- Preview renders are regenerated in CI and published next to the play-test pictures

## Realism you can expect
A well-made, rigged, PBR-textured model looks close to its marketplace render in a browser if the lighting is good. Feather cards, 4K textures and offline effects (fur simulation, rain on skin, film-style lighting) must be cut down, so it will be a step below the product shots and far below painted concept art.

## Cutscenes
Today's cutscenes are camera moves over box figures, and they look bad because the figures do. Good cutscenes need the real rigged characters and creature first, then animation clips (walk, talk, attack, death) and a few hand-placed camera shots per scene. Cutscenes are rebuilt after the cast is approved, not before.
