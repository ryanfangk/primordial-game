// Builds Stage 1 in Node (no browser) and checks where every small item sits: on the floor, a
// furniture top or another item; not floating, sunk into furniture or poking into a wall; and each
// pickup drawn where its prompt appears. Fails the build on any issue. Run: npm run placement-audit
const ctx: any = new Proxy({}, {
  get: (_t, k) => k === 'canvas' ? fake
    : (k === 'getImageData' || k === 'createImageData') ? (w = 1, h = 1) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h })
    : k === 'measureText' ? () => ({ width: 10 })
    : (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createPattern') ? () => ({ addColorStop() {} })
    : () => {},
  set: () => true,
});
const fake: any = { width: 1, height: 1, style: {}, getContext: () => ctx, addEventListener() {}, toDataURL: () => '' };
const g = globalThis as any;
g.document = { createElement: () => fake, createElementNS: () => fake, addEventListener() {} };
g.window = globalThis; g.self = globalThis;
g.OffscreenCanvas = class { width: number; height: number; constructor(w: number, h: number) { this.width = w; this.height = h; } getContext() { return ctx; } };

const { LevelView } = await import('../src/presentation/scene/stage1-level-builder.ts');
const { runPlacementAudit, placementCounts } = await import('../src/presentation/prop/prop-placement-audit.ts');
const { WALLS } = await import('../src/simulation/world/stage1-layout.ts');
new (LevelView as any)('high');
const issues = runPlacementAudit(WALLS);
const c = placementCounts();
for (const i of issues) console.error('FAIL:', i.problem.padEnd(12), (i.room || '-').padEnd(10), i.item.padEnd(20), i.at, 'by', i.gap, 'm');
if (issues.length) { console.error(`FAIL: ${issues.length} placement issue(s) in ${c.items} items`); process.exit(1); }
console.log(`OK: placement audit, ${c.items} items checked against ${c.surfaces} surfaces and ${WALLS.length} walls`);
export {};
