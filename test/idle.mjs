// квартал стоит 60 с без единого удара, затем все стены «встряхиваются» пересчётом: ничего не должно упасть
import R from '@dimforge/rapier3d-simd-compat'; import { Game } from '../src/sim/game.js';
await R.init(); const g = new Game(R, { level: 'all', maxBodies: 600 }), W = g.W; W.flush(); const n = W.statics.size; let t = performance.now(), b;
for (let i = 0; i < 900; i++) g.tick(1 / 60, 1, {}); for (const x of W.buildings.values()) x.dirty = true; for (let i = 0; i < 2700; i++) g.tick(1 / 60, 1, {});
console.log('элементов', n, '→', W.statics.size, 'тел', W.bodies.size, 'мс/шаг', ((performance.now() - t) / 3600).toFixed(2)); process.exit(0);
