// node test/hang.mjs [зерно]: 60 ракет по четырём домам, потом ищем всё, что висит: стоячие куски без пути к земле и тела без контакта, которые не падают
import R from '@dimforge/rapier3d-simd-compat'; import { Game } from '../src/sim/game.js';
await R.init(); const g = new Game(R, { level: 'all', maxBodies: 600 }), W = g.W, sd = +process.argv[2] || 0; W.flush();
for (let k = 0; k < 60; k++) { const b = [[-26, -10, -2, -1, 20], [10, 28, -2, -1, 18], [10, 24, 3, 1, 10], [-29, -10, 3, 1, 12]][k % 4]; g.queue.push({ t: 'fire', o: [b[0] + (b[1] - b[0]) * ((k * .618 + sd * .137) % 1), 1.5 + b[4] * ((k * .381 + sd * .271) % 1), b[2]], d: [0, 0, b[3]] }); }
const M = ['бетон', 'кирпич', 'штук', 'стекло', 'дерево', 'металл', 'плита', 'кровля', 'листва'], at = (B) => { const t = B.rb.translation(); return [t.x, t.y, t.z]; };
for (let i = 0; i < 960; i++) g.tick(1 / 60, 1, {});
// путь к земле по связям
const seen = new Set(), q = []; for (const p of W.statics) if (p.grounded) { seen.add(p); q.push(p); } while (q.length) { const p = q.pop(); for (const b of p.bonds) { const o = b.a === p ? b.b : b.a; if (!o.body && !seen.has(o)) { seen.add(o); q.push(o); } } }
const L = [...W.statics].filter((p) => !seen.has(p)); console.log('статика без пути к земле', L.length, L.slice(0, 6).map((p) => M[p.el.mat.id] + ' ' + p.c.map((x) => x.toFixed(1)).join(',')).join(' | '));
// связи между кусками, которые на деле не касаются
let gap = 0, ex = []; for (const p of W.statics) for (const b of p.bonds) if (b.a === p) { const x = b.a.bb, y = b.b.bb; let d = 0; for (let k = 0; k < 3; k++) d = Math.max(d, x[k] - y[k + 3], y[k] - x[k + 3]); if (d > .03) { gap++; ex.push(d.toFixed(2)); } } console.log('связей через зазор', gap, ex.slice(0, 5).join(' '));
const p0 = new Map([...W.bodies].map((B) => [B, at(B)])); for (let i = 0; i < 60; i++) g.tick(1 / 60, 1, {});
const H = []; for (const [B, a] of p0) { if (!W.bodies.has(B)) continue; const c = at(B); if (Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]) > .15) continue; let touch = 0; for (const p of B.pieces) if (p.col) W.w.contactPairsWith(p.col, (o) => W.w.contactPair(p.col, o, (m) => { if (m.numContacts()) touch++; })); if (!touch) H.push([M[[...B.pieces][0].el.mat.id], c.map((x) => x.toFixed(1)).join(','), B.mass.toFixed(0), B.joints.size ? 'арматура' : B.rb.isSleeping() ? 'спит' : 'нет']); }
console.log('неподвижных тел без контакта', H.length, 'из', W.bodies.size, JSON.stringify(H.slice(0, 8))); process.exit(0);
