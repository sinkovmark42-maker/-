// разбивка времени шага при обвале высотки
import R from '@dimforge/rapier3d-simd-compat'; import { Game } from '../src/sim/game.js';
await R.init(); const g = new Game(R, { level: 'all', maxBodies: 600 }), W = g.W, T = {}; W.flush();
const wrap = (o, n) => { const f = o[n].bind(o); o[n] = (...a) => { const t = performance.now(); const r = f(...a); T[n] = (T[n] || 0) + performance.now() - t; return r; }; };
wrap(W.w, 'step'); for (const n of ['contacts', 'structure', 'cleanup', 'flush', 'dropIsland', 'fracture', 'runJobs', 'pulverize', 'touching', 'floorUnder', 'snapshot', 'crush', 'mesh', 'collider']) if (W[n]) wrap(W, n);
const pts = []; for (const x of [-26.6, -22.3, -18]) for (const z of [-25.3, -20, -15, -9.7]) pts.push([x, z]); let k = 0;
for (let f = 0; f < 540; f++) { if (f % 5 === 0 && k < pts.length) { const p = pts[k++]; g.queue.push({ t: 'boom', p: [p[0], 1.3, p[1]], E: 190000 }); } const t = performance.now(); g.tick(1 / 60, 1, {}); T.all = (T.all || 0) + performance.now() - t; if (f % 90 === 89) { console.log(((f + 1) / 60).toFixed(1) + ' с', Object.entries(T).map(([a, b]) => `${a} ${(b / 90).toFixed(1)}`).join('  '), 'тел', W.bodies.size, 'движ', [...W.bodies].filter((b) => !b.rb.isSleeping()).length, 'cap', W.cap | 0, 'коллайдеров', W.byCol.size); for (const x in T) T[x] = 0; } }
process.exit(0);
