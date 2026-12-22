import R from '@dimforge/rapier3d-simd-compat';
import { World } from '../src/sim/world.js'; import { level } from '../src/sim/buildings.js';
await R.init(); const w = new World(R);
w.w.createCollider(R.ColliderDesc.cuboid(100, 1, 100).setTranslation(0, -1, 0).setFriction(.9));
let t = performance.now(); const el = level('one').elems; w.build(el);
const bond = [...w.statics].reduce((s, p) => s + p.bonds.size, 0) / 2, b = [...w.buildings.values()][0];
console.log('build', (performance.now() - t).toFixed(0), 'ms', 'pieces', w.statics.size, 'bonds', bond, 'lost', b.badLost || 0);
const lim = [...w.statics].map((p) => p.lim), cs = [...w.statics].map((p) => p.capS); console.log('max lim', Math.max(...lim).toFixed(2), 'max capS', Math.max(...cs).toFixed(0));
let m = w.flush(); console.log('verts', m.mesh.verts.byteLength / 36, 'tris', m.mesh.idx.length / 3);
const run = (s, name) => { w.stats.maxStep = 0; const t = performance.now(); let n = Math.round(s * 60), ev = {}; for (let i = 0; i < n; i++) { w.step(1 / 60); const f = w.flush(); for (const e of f.events) ev[e.t] = (ev[e.t] || 0) + 1; } let top = 0; for (const p of w.statics) top = Math.max(top, p.bb[4]);
  console.log(name, 'avg ms', ((performance.now() - t) / n).toFixed(1), 'max', w.stats.maxStep.toFixed(0), 'static', w.statics.size, 'bodies', w.bodies.size, 'awake', w.stats.awake, 'top', top.toFixed(1), 'joints', w.joints.size, JSON.stringify(ev)); };
run(1, 'idle');
w.explode([2.5, 5, 5.5], [0, 0, -1], 110000); run(3, 'rocket mid wall');
w.explode([-5, 1.5, 5.5], [0, 0, -1], 110000); run(3, 'rocket ground corner');
for (const [x, z] of [[-6, 5.5], [-2, 5.5], [2, 5.5], [6, 5.5]]) { w.explode([x, 1.4, z], [0, 0, -1], 110000); run(1.5, 'ground front ' + x); }
for (const [x, z] of [[-6, 0], [-2, 0], [2, 0], [6, 0]]) { w.explode([x, 1.4, z], [0, 0, -1], 110000); run(1.5, 'ground mid ' + x); }
run(4, 'settle');
process.exit(0);
