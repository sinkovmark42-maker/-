// заряды не должны пропадать: расставляем на разные поверхности, уходим, ждём
import R from '@dimforge/rapier3d-simd-compat'; import { Game } from '../src/sim/game.js';
await R.init(); const g = new Game(R, { level: 'all', maxBodies: 600 }), W = g.W; W.flush(); const go = (n, inp) => { for (let i = 0; i < n; i++) { g.tick(1 / 60, 1, inp); } };
go(5); let bad = 0; const N = +process.argv[2] || 30; const kinds = {};
for (let i = 0; i < N; i++) { const a = i * 2.4, o = [Math.cos(a) * 6, 1.6, Math.sin(a) * 6 + 3], d = [Math.cos(a * 1.7), -.15 - .3 * (i % 3), Math.sin(a * 1.7)], l = Math.hypot(...d); g.cmd({ t: 'place', o, d: d.map((x) => x / l) }); go(3); }
go(120); const s0 = g.charges.map((c) => [c.id, ...c.p]); console.log('положили', N, 'осталось', g.charges.length); for (const c of g.charges) { const k = c.pc ? c.pc.el.mat.name + (c.pc.body ? ' обломок' : '') : c.fixed ? 'земля/предмет' : 'летит'; kinds[k] = (kinds[k] || 0) + 1; } console.log(kinds);
go(900, { x: 0, z: -1, yaw: 1, run: true }); const now = new Map(g.charges.map((c) => [c.id, c])); for (const s of s0) { const c = now.get(s[0]); if (!c) { bad++; console.log('пропал', s); } else if (Math.hypot(c.p[0] - s[1], c.p[1] - s[2], c.p[2] - s[3]) > .05 || !c.p.concat(c.n).every(Number.isFinite) || Math.hypot(...c.n) < .5) { bad++; console.log('сдвинулся/испорчен', s, c.p, c.n); } }
console.log('игрок', g.pp, 'зарядов', g.charges.length, 'плохих', bad);
