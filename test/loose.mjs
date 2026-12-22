import R from '@dimforge/rapier3d-simd-compat'; import { Game } from '../src/sim/game.js';
await R.init(); const g = new Game(R, { level: 'all', maxBodies: 600 }), W = g.W; for (const p of W.statics) if (p.floating) console.log(p.el.bld?.name, Object.keys(p.el.mat).length && p.el.mat.id, p.bb.map((x) => +x.toFixed(2)).join(' ')); console.log('готово'); process.exit(0);
