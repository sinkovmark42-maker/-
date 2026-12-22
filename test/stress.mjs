import R from '@dimforge/rapier3d-simd-compat'; import { World } from '../src/sim/world.js'; import { level } from '../src/sim/buildings.js'; import { Stress } from '../src/sim/stress.js';
await R.init(); const w = new World(R); w.build(level('all').elems); const N = ['conc', 'brick', 'plast', 'glass', 'wood', 'metal', 'pav', 'shin', 'leaf'];
for (const b of w.buildings.values()) { if (b.id > 7) continue; const a = [...w.statics].filter((p) => p.el.bld === b), S = new Stress(); let t = performance.now(); const lost = S.build(a), tb = performance.now() - t; const log = []; let ti = 0;
  for (const n of [50, 150, 300, 500, 1000]) { t = performance.now(); S.iterate(n); ti += performance.now() - t; log.push(`${S.it}: ${S.res.toExponential(1)} max ${S.eval((x, r) => { x.r = r; }, 0).toFixed(2)}`); if (S.res < 1e-4) break; }
  console.log(b.name, 'узлов', S.N, 'связей', S.M, 'сборка', tb.toFixed(1), 'мс/итер', (ti / S.it).toFixed(3), 'lost', lost.length, '|', log.join(' | '));
  const K = {}; for (const x of S.bonds) { const k = N[x.a.el.mat.id] + '-' + N[x.b.el.mat.id]; (K[k] ||= []).push(x.r); } for (const k in K) { const v = K[k].sort((p, q) => q - p); console.log('   ', k, v.length, 'худшие', v.slice(0, 4).map((x) => x.toFixed(2)).join(' '), 'медиана', v[v.length >> 1].toFixed(3), '>1:', v.filter((x) => x > 1).length); } }
process.exit(0);
