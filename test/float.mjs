// node test/float.mjs [зерно]: беспорядочный обстрел квартала, затем поиск всего, что висит в воздухе без опоры
import R from '@dimforge/rapier3d-simd-compat'; import { Game } from '../src/sim/game.js';
await R.init(); const g = new Game(R, { level: 'all', maxBodies: 600 }), W = g.W, seed = +process.argv[2] || 1; W.flush();
let s = seed * 7919; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
const T = { 1: [-27, -9, -25.7, -9.3, 24], 4: [-30, -9, 9.8, 20.8, 13], 2: [9.5, 29.5, -25, -10, 20], 3: [9.5, 24.5, 10, 21, 12] }[process.argv[3] || 4], n = +process.argv[4] || 40;
let ms = 0, mx = 0, N = 0; const tick = () => { const t = performance.now(); g.tick(1 / 60, 1, {}); const d = performance.now() - t; ms += d; N++; mx = Math.max(mx, d); };
for (let i = 0; i < n; i++) { const z0 = T[2] > 0 ? T[2] - 5 : T[3] + 5, d = [0, 0, T[2] > 0 ? 1 : -1]; g.queue.push({ t: 'fire', o: [T[0] + (T[1] - T[0]) * r(), 0.8 + r() * T[4] * (i / n < .5 ? .35 : 1), z0], d }); for (let k = 0; k < 14; k++) tick(); }
for (let k = 0; k < 60 * 8; k++) tick();
// тело висит, если оно спит и под ним (в 6 см) ничего нет и ни одного контакта
const res = [];
for (const B of W.bodies) {
  if (B.joints.size) continue; let touch = 0;
  for (const p of B.pieces) if (p.col) W.w.contactPairsWith(p.col, (o) => { W.w.contactPair(p.col, o, (m) => { if (m.numContacts() > 0) touch++; }); });
  const v = B.rb.linvel(), sp = Math.hypot(v.x, v.y, v.z), t = B.rb.translation(); if (!touch && sp < .3) res.push([B.rb.isSleeping() ? 'спит' : 'нет', t.y.toFixed(1), B.mass.toFixed(0), B.pieces.size]);
}
console.log('висящих тел', res.length, 'из', W.bodies.size, JSON.stringify(res.slice(0, 8)));
console.log('статика', W.statics.size, 'ids', W.free.length, 'шаг', (ms / N).toFixed(1), 'макс', mx.toFixed(0)); W.slender?.();
process.exit(0);
