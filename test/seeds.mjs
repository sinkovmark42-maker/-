// node test/seeds.mjs <уровень> <x y z dx dy dz>: одна ракета, несколько зёрен — разрушение должно оставаться местным
import R from '@dimforge/rapier3d-simd-compat';
import { World } from '../src/sim/world.js'; import { level } from '../src/sim/buildings.js';
await R.init(); const a = process.argv.slice(2).map(Number), P = a.length >= 6 ? a : [2.5, 5, 5.5, 0, 0, -1], n = a[6] || 5; let out = [];
for (let s = 1; s <= n; s++) {
  const w = new World(R, { seed: s * 13 }); w.w.createCollider(R.ColliderDesc.cuboid(100, 1, 100).setTranslation(0, -1, 0).setFriction(.9));
  w.build(level(a.length >= 6 ? 'all' : 'one').elems); for (let i = 0; i < 3; i++) w.step(1 / 60); w.flush();
  const m0 = [...w.statics].reduce((t, p) => t + p.mass, 0); w.explode(P.slice(0, 3), P.slice(3, 6), 110000); const r = [], c = {};
  for (const T of [1, 3, 6]) { while (w.time < T) { w.step(1 / 60); for (const e of w.flush().events) c[e.t] = (c[e.t] || 0) + 1; } const m = [...w.statics].reduce((t, p) => t + p.mass, 0); r.push(((m0 - m) / 1000).toFixed(1) + 'т/' + w.bodies.size + '(' + w.awake + ')'); }
  out.push(r.join('  ') + `  crush ${c.crush || 0} collapse ${c.collapse || 0}`); w.w.free();
}
console.log(out.join('\n')); process.exit(0);
