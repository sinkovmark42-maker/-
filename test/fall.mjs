// node test/fall.mjs <id здания> <заряд x,z;x,z…>: какая доля массы здания рухнула
import R from '@dimforge/rapier3d-simd-compat'; import { Game } from '../src/sim/game.js';
await R.init(); const g = new Game(R, { level: 'all', maxBodies: 600 }), W = g.W, id = +process.argv[2], pts = (process.argv[3] || '').split(';').filter(Boolean).map((s) => s.split(',').map(Number)); W.flush();
const M = () => { let m = 0; for (const p of W.statics) if (p.el.bld?.id === id) m += p.mass; return m; }, m0 = M(), r = []; let k = 0, tm = 0, mx = 0;
for (let f = 0; f < 60 * 9; f++) { if (f % 5 === 0 && k < pts.length) { const p = pts[k++]; g.queue.push({ t: 'boom', p: [p[0], p[2] || 1.3, p[1]], d: [0, 0, p[3] || 0], E: p[4] || 190000 }); } const t0 = performance.now(); g.tick(1 / 60, 1, {}); const d = performance.now() - t0; tm += d; mx = Math.max(mx, d); if (f % 90 === 89) r.push(((1 - M() / m0) * 100).toFixed(0) + '%'); }
console.log(id, 'рухнуло через 1.5…9 с:', r.join(' '), `(${(m0 / 1000).toFixed(0)} т) шаг ${(tm / 540).toFixed(1)} макс ${mx.toFixed(0)} тел ${W.bodies.size}`); process.exit(0);
