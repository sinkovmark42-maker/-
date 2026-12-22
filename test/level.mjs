import R from '@dimforge/rapier3d-simd-compat';
import { World } from '../src/sim/world.js'; import { level } from '../src/sim/buildings.js';
await R.init(); const w = new World(R); w.w.createCollider(R.ColliderDesc.cuboid(100, 1, 100).setTranslation(0, -1, 0));
let t = performance.now(); const L = level('all'); w.build(L.elems); console.log('build ms', (performance.now() - t).toFixed(0), 'pieces', w.statics.size);
for (const b of w.buildings.values()) if (b.id < 99) { const a = [...w.statics].filter((p) => p.el.bld === b); console.log(b.name, a.length, 'floating', b.badLost || 0, a.filter((p) => p.floating).slice(0, 5).map((p) => p.el.mat.id + '@' + p.c.map((x) => x.toFixed(1)) + ' d' + p.diag.toFixed(1)).join(' | '), 'lim>1.5:', a.filter((p) => p.lim > 1.5).length); }
console.log('other floating', [...w.buildings.values()].filter((b) => b.id > 99 && b.badLost).length);
const m = w.flush(); console.log('verts', m.mesh.P.length / 3, 'tris', m.mesh.idx.length / 3, 'max', Math.max(...Array.from({length:m.mesh.entries.length/6},(_, i)=>m.mesh.entries[i*6+3])));
t = performance.now(); for (let i = 0; i < 60; i++) { w.step(1 / 60); w.flush(); } console.log('idle step', ((performance.now() - t) / 60).toFixed(2)); process.exit(0);
