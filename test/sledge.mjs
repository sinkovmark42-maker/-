// один удар кувалдой по стенам каждого здания: сколько кг отвалилось через 4 с
import R from '@dimforge/rapier3d-simd-compat'; import { Game } from '../src/sim/game.js'; import { MATS } from '../src/sim/materials.js';
await R.init(); const only = process.argv[2] ? process.argv[2].split(',').map(Number) : [1, 2, 3, 4, 5, 6, 7]; const names = Object.keys(MATS), nh = +process.argv[3] || 1;
for (const id of only) {
  const g = new Game(R, { level: 'all', maxBodies: 600 }), W = g.W; W.flush(); for (let i = 0; i < 3; i++) g.tick(1 / 60, 1, {}); const base = [...W.statics].filter((p) => p.el.bld?.id === id); const y0 = 1.3, out = [];
  const bb = [1e9, 1e9, -1e9, -1e9]; for (const p of base) { bb[0] = Math.min(bb[0], p.bb[0]); bb[1] = Math.min(bb[1], p.bb[2]); bb[2] = Math.max(bb[2], p.bb[3]); bb[3] = Math.max(bb[3], p.bb[5]); }
  let s = id * 77; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let q = 0; q < 14; q++) {
    // встаём в случайное место у фасада или внутри и бьём прямо перед собой
    const ins = q % 2, ax = r() < .5, o = ins ? [bb[0] + (bb[2] - bb[0]) * (.1 + .8 * r()), y0 + r() * .5, bb[1] + (bb[3] - bb[1]) * (.1 + .8 * r())] : [bb[0] + (bb[2] - bb[0]) * (.1 + .8 * r()), y0 + r() * .5, bb[1] - 1.5], d = ins ? (ax ? [r() < .5 ? 1 : -1, 0, 0] : [0, 0, r() < .5 ? 1 : -1]) : [0, 0, 1];
    const h = g.ray(o, d, 3.1), pc = h && W.byCol.get(h.collider.handle); if (!pc || pc.body) continue;
    const M = () => { let m = 0; for (const p of W.statics) m += p.mass; return m; }, m0 = M(), mat = names[pc.el.mat.id], pm = pc.mass;
    for (let k = 0; k < nh; k++) { g.queue.push({ t: 'melee', o, d }); for (let i = 0; i < 30; i++) g.tick(1 / 60, 1, {}); } for (let i = 0; i < 200; i++) g.tick(1 / 60, 1, {});
    out.push(`${mat}(${pm.toFixed(0)}) −${(m0 - M()).toFixed(0)}`);
  }
  console.log(id, out.join('  '));
}
process.exit(0);
