import R from '@dimforge/rapier3d-simd-compat';
import { World } from '../src/sim/world.js'; import { level } from '../src/sim/buildings.js';
await R.init(); const w = new World(R);
w.w.createCollider(R.ColliderDesc.cuboid(100, 1, 100).setTranslation(0, -1, 0).setFriction(.9));
w.build(level('one').elems); for (let i = 0; i < 5; i++) w.step(1/60); w.flush();
w.explode([2.5, 5, 5.5], [0, 0, -1], 110000);
for (const T of [0, .1, .3, .6, 1, 2, 4, 7]) { while (w.time < T + 6/60) w.step(1/60); const f = w.flush(), ev = {}; for (const e of f.events) ev[e.t] = (ev[e.t] || 0) + 1;
 const mats = {}; for (const B of w.bodies) for (const p of B.pieces) { const n = ['conc','brick','plast','glass','wood','metal'][p.el.mat.id]; mats[n] = (mats[n]||0)+1; }
 const vs=[...w.bodies].map(b=>b.mass).sort((a,b)=>a-b);
 console.log(T, 'bodies', w.bodies.size, 'awake', w.stats.awake, JSON.stringify(mats), 'mass q', vs[vs.length>>2]?.toFixed(0), vs[vs.length>>1]?.toFixed(0), vs[vs.length*3>>2]?.toFixed(0), JSON.stringify(ev)); }
process.exit(0)
