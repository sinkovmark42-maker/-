import R from '@dimforge/rapier3d-simd-compat';
import { Game } from '../src/sim/game.js';
const which = process.argv[2] || 'high'; await R.init(); const g = new Game(R, { level: 'all', maxBodies: 600 }); g.W.flush(); const W = g.W;
for (let i = 0; i < 30; i++) g.tick(1 / 60, 1, {});
const id = { high: 1, office: 2, panel: 4, frame: 7, wood: 6 }[which], b = [...W.buildings.values()].find((x) => x.id === id), base = [...W.statics].filter((p) => p.el.bld === b); let top0 = Math.max(...base.map((p) => p.bb[4]));
const bb = [Math.min(...base.map((p) => p.bb[0])), Math.max(...base.map((p) => p.bb[3])), Math.min(...base.map((p) => p.bb[2])), Math.max(...base.map((p) => p.bb[5]))];
const nx = +process.argv[3] || 5, nz = +process.argv[4] || 3, shots = []; for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) shots.push([bb[0] + (bb[1] - bb[0]) * (i + .5) / nx, 1.5, bb[2] + (bb[3] - bb[2]) * (j + .5) / nz]);
if (process.argv[5]) { // подрыв колонн: доля здания по x
  shots.length = 0; const f = +process.argv[5], cols = base.filter((p) => p.bb[1] < .2 && p.bb[4] > 2.3 && p.bb[3] - p.bb[0] < .7 && p.bb[5] - p.bb[2] < .7 && p.el.mat.id < 2); for (const c of cols.sort((a, b) => a.c[0] - b.c[0])) if (c.c[0] < bb[0] + (bb[1] - bb[0]) * f) shots.push([c.c[0], 1.3, c.c[2]]); console.log('columns', cols.length, 'shots', shots.length); }
let k = 0, T = { ms: [], phys: 0, hit: 0, str: 0 }; const row = [];
const wrap = (o, n, key) => { const f = o[n].bind(o); o[n] = (...a) => { const t = performance.now(); const r = f(...a); T[key] = (T[key] || 0) + performance.now() - t; return r; }; };
wrap(W.w, 'step', 'phys'); wrap(W, 'contacts', 'hit'); wrap(W, 'structure', 'str'); wrap(W, 'explode', 'expl'); wrap(W, 'flush', 'flush'); wrap(W, 'cleanup', 'clean');
for (let f = 0; f < 60 * 11; f++) {
  if (f % 6 === 0 && k < shots.length) g.queue.push({ t: 'boom', p: shots[k++], E: 190000 });
  const t = performance.now(); g.tick(1 / 60, 1, {}); T.ms.push(performance.now() - t);
  if (f % 60 === 59) { const a = T.ms.slice(-60); let top = 0; for (const p of W.statics) if (p.el.bld === b) top = Math.max(top, p.bb[4]); let mv = 0; for (const B of W.bodies) mv = Math.max(mv, B.mass); row.push(`${(f + 1) / 60}s top ${top.toFixed(0)}/${top0.toFixed(0)} avg ${(a.reduce((x, y) => x + y) / 60).toFixed(0)} max ${Math.max(...a).toFixed(0)} bodies ${W.bodies.size} awake ${W.awake} cap ${W.cap.toFixed(0)} pieces ${W.pieces.size}`); }
}
console.log(which + '\n' + row.join('\n')); console.log(Object.entries(T).filter(([k]) => k !== 'ms').map(([k, v]) => k + ' ' + (v / 660).toFixed(1)).join(' | ')); process.exit(0);
