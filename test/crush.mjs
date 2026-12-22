import R from '@dimforge/rapier3d-simd-compat';
import { World } from '../src/sim/world.js'; import { level } from '../src/sim/buildings.js';
await R.init(); const w = new World(R);
w.w.createCollider(R.ColliderDesc.cuboid(100, 1, 100).setTranslation(0, -1, 0).setFriction(.9));
w.build(level('one').elems); for (let i = 0; i < 5; i++) w.step(1/60); w.flush();
const oc = w.crush.bind(w); let n=0; w.crush = (p) => { if (n++<45) console.log(w.time.toFixed(2), Object.keys(p.el).length&&['conc','brick','plast','glass','wood'][p.el.mat.id], 'gen', p.gen||0, 'ratio', p.ratio.toFixed(2), 'c', p.c.map(x=>x.toFixed(1)).join(), 'diag', p.diag.toFixed(1), 'capS', (p.capS/1e3).toFixed(0)+'k', 'bonds', p.bonds.size, 'm', p.mass.toFixed(0)); oc(p); };
w.explode([2.5, 5, 5.5], [0, 0, -1], 110000);
while (w.time<4) {w.step(1/60); w.flush();}
process.exit(0)
