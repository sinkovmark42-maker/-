import { box, prism, voronoi, massProps, contact, faceArea } from '../src/sim/poly.js';
import { makeRng } from '../src/shared/util.js';
const r = makeRng(3); let bad = 0, t0 = performance.now(), cellsN = 0;
for (let k = 0; k < 200; k++) {
  const b = box(0, 0, 0, 4, 3, 0.3, 1), seeds = [];
  for (let i = 0; i < 40; i++) seeds.push([r() * 4, r() * 3, r() * 0.3]);
  const cs = voronoi(b, seeds, 1, k % 2 ? [0.2, 1, 1] : null); let V = 0;
  for (const c of cs) if (c) { V += massProps(c).vol; cellsN++;
    // замкнутость: сумма векторов площадей = 0
    const s = [0,0,0]; for (const f of c.f) { const a = faceArea(c.v, f.i); for (let q=0;q<3;q++) s[q]+=a*f.n[q]; }
    if (Math.hypot(...s) > 1e-6) bad++; }
  if (Math.abs(V - 3.6) > 1e-6) { bad++; console.log('vol', V); }
}
console.log('bad', bad, 'ms per 40-cell fracture', ((performance.now() - t0) / 200).toFixed(2), 'cells', cellsN);
console.log(contact(box(0,0,0,1,1,1,0), box(.5,1,.5,2,2,2,0)), massProps(prism([[0,0],[4,0],[2,2]], 2, 0, 1, 0)), massProps(prism([[0,0],[2,2],[4,0]], 0, 0, 1, 0)).vol, massProps(prism([[0,0],[2,2],[4,0]], 1, 0, 1, 0)).vol);
