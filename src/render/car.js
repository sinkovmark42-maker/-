// Машины. Кузов — гладкая оболочка из сечений; стёкла, фары, решётка, зазоры дверей и арки колёс
// вычисляются в шейдере по исходным координатам точки, поэтому остаются чёткими и мнутся вместе с металлом.
import * as THREE from 'three';
const Y0 = -.76, AX = 1.36, RW = .335; // пол кузова относительно центра тела, оси колёс, радиус колеса
const curve = (p) => (z) => { // монотонная кубика по точкам [z, y], z по убыванию
  const n = p.length; if (z >= p[0][0]) return p[0][1]; if (z <= p[n - 1][0]) return p[n - 1][1]; let i = 0; while (p[i + 1][0] > z) i++;
  const d = (k) => (p[k + 1][1] - p[k][1]) / (p[k + 1][0] - p[k][0]), h = p[i + 1][0] - p[i][0], t = (z - p[i][0]) / h, m = (k) => { if (k <= 0 || k >= n - 1) return d(Math.min(Math.max(k, 0), n - 2)) * .6; const a = d(k - 1), b = d(k); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
  const t2 = t * t, t3 = t2 * t; return p[i][1] * (2 * t3 - 3 * t2 + 1) + p[i + 1][1] * (3 * t2 - 2 * t3) + h * (m(i) * (t3 - 2 * t2 + t) + m(i + 1) * (t3 - t2)); };
// wf/wr: [низ стекла z, верх стекла z]; win: [перед, стойка B, зад, наклон задней стойки]; door: [перед, B, зад]
const TYPES = [
  { L: 2.26, W: .905, top: [[2.26, .74], [2.05, .80], [1.55, .885], [1.02, .955], [.62, 1.20], [.22, 1.395], [-.2, 1.445], [-.65, 1.43], [-1.0, 1.365], [-1.35, 1.19], [-1.72, 1.035], [-2.05, 1.03], [-2.26, .985]], belt: [[2.26, .67], [1.0, .905], [-1, .955], [-2.26, .93]], wf: [1.0, .24], wr: [-1.70, -1.0], win: [.92, -.16, -1.30, .35], door: [.80, -.16, -1.10], rear: 0, lamp: [.665, .062], tail: [.80, .062], grille: [.56, .075, .40] },
  { L: 2.26, W: .94, top: [[2.26, .94], [2.08, 1.0], [1.5, 1.075], [1.05, 1.12], [.72, 1.37], [.38, 1.60], [0, 1.665], [-.7, 1.675], [-1.45, 1.63], [-1.75, 1.57], [-1.98, 1.32], [-2.16, 1.08], [-2.26, 1.0]], belt: [[2.26, .84], [1.0, 1.05], [-1, 1.09], [-2.26, 1.08]], wf: [1.03, .40], wr: [-2.12, -1.77], win: [.95, -.14, -1.82, .3], door: [.82, -.14, -1.10], rear: 1, lamp: [.80, .06], tail: [.93, .085], grille: [.70, .10, .46] },
  { L: 2.12, W: .885, top: [[2.12, .78], [1.95, .85], [1.5, .945], [1.08, 1.0], [.70, 1.24], [.30, 1.435], [-.1, 1.49], [-.7, 1.485], [-1.25, 1.43], [-1.55, 1.36], [-1.82, 1.14], [-2.0, .96], [-2.12, .88]], belt: [[2.12, .70], [1.0, .945], [-1, .99], [-2.12, .96]], wf: [1.06, .32], wr: [-1.96, -1.58], win: [.97, -.20, -1.52, .3], door: [.84, -.20, -1.05], rear: 1, lamp: [.70, .07], tail: [.84, .085], grille: [.58, .045, .44] },
  { L: 2.26, W: .95, top: [[2.26, .98], [2.1, 1.06], [1.8, 1.14], [1.62, 1.19], [1.35, 1.52], [1.02, 1.88], [.7, 1.96], [0, 1.985], [-1.6, 1.985], [-2.12, 1.965], [-2.2, 1.90], [-2.24, 1.55], [-2.26, 1.1]], belt: [[2.26, .86], [1.55, 1.10], [0, 1.14], [-2.26, 1.14]], wf: [1.60, 1.04], wr: [-2.24, -2.20], win: [1.52, .42, .42, 0], door: [1.30, .36, -1.0], rear: 2, lamp: [.80, .09], tail: [1.02, .17], grille: [.64, .08, .42] },
];
export const CAR_TYPES = TYPES.length;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const shells = [];
function shell(ti) {
  if (shells[ti]) return shells[ti];
  const T = TYPES[ti], top = curve(T.top), belt = curve(T.belt), P = [], D = [], I = [], rr = .075, zs = [];
  for (const a of [0, 25, 50, 72, 90]) zs.push(T.L - rr * (1 - Math.sin(a * Math.PI / 180))); zs.length = 0;
  for (let k = 0; k <= 5; k++) zs.push(T.L - rr * (1 - Math.cos(k / 5 * Math.PI / 2))); const N = 50, z0 = T.L - rr; for (let k = 1; k < N; k++) zs.push(z0 - 2 * z0 * k / N); for (let k = 5; k >= 0; k--) zs.push(-T.L + rr * (1 - Math.cos(k / 5 * Math.PI / 2)));
  const half = (z) => { // правая половина сечения снизу вверх: [x, y, расстояние от ребра крыши, высота над подоконной линией]
    const e = Math.max(0, Math.abs(z) - (T.L - rr)) / rr, ins = rr * (1 - Math.sqrt(Math.max(0, 1 - e * e))), w = T.W * (1 - .045 * sm(1.1, T.L, Math.abs(z)) - (ti === 3 ? 0 : .012 * sm(.2, 2.2, -z))) - ins, t = top(z) - ins * .6, b = Math.min(belt(z), t - .035), lo = .20 + .05 * sm(1.7, T.L, Math.abs(z)) + ins * .5, r = [];
    const cr = .022 + .02 * sm(.1, .5, t - b), yc = t - cr, tum = ti === 3 ? .10 : ti === 1 ? .27 : .36, gh = Math.max(0, yc - (b + .018)), rc = Math.min(.085, gh * .42), slope = Math.cos(Math.atan((top(z + .03) - top(z - .03)) / .06));
    const arch = Math.max(Math.exp(-(((Math.abs(z) - AX) / .34) ** 2)), 0) * .022, side = (y) => { const q = (y - .56) / .42; return w * (1 - .045 * q * q) + arch * sm(.95, .55, y) - .008 * sm(b - .07, b - .13, y) * sm(.35, .6, y) + .006; };
    r.push([w * .80, lo, 9, -1], [w * .90, lo + .012, 9, -1], [side(lo + .06) - .012, lo + .04, 9, -1]); const n = 11; for (let k = 0; k <= n; k++) { const y = lo + .08 + (b - lo - .08) * k / n; r.push([side(y), y, 9, y - b]); }
    const xb = side(b) - .028; r.push([side(b) - .010, b + .010, 9, .010], [xb, b + .018, (yc - b - .018) * slope, .018]);
    const xs = xb - gh * tum; for (let k = 1; k <= 7; k++) { const y = b + .018 + (gh - rc) * k / 7; r.push([xb - (y - b - .018) * tum, y, Math.max(.012, (yc - y) * slope), y - b]); }
    const xt = Math.max(.2, xs - rc * .9), x1 = xb - (gh - rc) * tum, y1 = yc - rc; for (let k = 1; k <= 3; k++) { const a = k / 4, u = 1 - a; r.push([u * u * x1 + 2 * u * a * (xs + rc * tum * .2) + a * a * xt, u * u * y1 + 2 * u * a * yc + a * a * yc, .012 * (1 - k / 2), .1]); }
    for (let k = 0; k <= 9; k++) { const x = xt * (1 - k / 9); r.push([x, yc + cr * (1 - (x / xt) ** 2), -(xt - x) - .004, .1]); }
    return r;
  };
  const warp = (x, y, z) => { const s = Math.sign(z), a = Math.abs(z), f = s > 0 ? 1 : .62, h = T.belt[0][1], k = sm(T.L - .75, T.L, a), q = Math.max(0, y - .46) / Math.max(.2, (s > 0 ? T.top[0][1] : ti === 3 ? 9 : T.top.at(-1)[1]) - .46), lo = Math.max(0, .36 - y) / .16; void h; return z - s * (k * .24 * f * Math.pow(Math.abs(x) / T.W, 2.6) + sm(T.L - .3, T.L, a) * ((ti === 3 && s < 0 ? 0 : .085) * q * q + .035 * lo * lo)); };
  const push = (p, z, sg) => { P.push(p[0] * sg, p[1], warp(p[0], p[1], z)); D.push(p[2], p[3], z, 0); };
  let n = 0; for (const z of zs) { const h = half(z); n = h.length * 2 - 1; for (const p of h) push(p, z, 1); for (let k = h.length - 2; k >= 0; k--) push(h[k], z, -1); }
  const S = zs.length; for (let i = 0; i < S - 1; i++) for (let k = 0; k < n - 1; k++) { const a = i * n + k, b = a + n; I.push(a, a + 1, b, a + 1, b + 1, b); }
  for (const e of [0, S - 1]) { // торцы
    const hn = (n + 1) / 2, m = 14, idx = []; for (let i = 0; i < hn; i++) { const a = e * n + i, b = e * n + n - 1 - i, row = [a]; if (i < hn - 1) for (let j = 1; j < m; j++) { const u = 1 - 2 * j / m, x = P[a * 3] * u; row.push(P.length / 3); P.push(x, P[a * 3 + 1], warp(x, P[a * 3 + 1], zs[e])); D.push(9, D[a * 4 + 1], zs[e], 0); } else for (let j = 1; j < m; j++) row.push(a); row.push(b); idx.push(row); }
    for (let i = 0; i < hn - 1; i++) for (let j = 0; j < m; j++) { const a = idx[i][j], b = idx[i][j + 1], c = idx[i + 1][j], d = idx[i + 1][j + 1]; if (e) I.push(a, c, b, b, c, d); else I.push(a, b, c, b, d, c); }
  }
  const g = new THREE.BufferGeometry(), R = new Float32Array(P); for (let i = 1; i < P.length; i += 3) P[i] += Y0; g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aR', new THREE.BufferAttribute(R, 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(D, 4)); g.setIndex(I); g.computeVertexNormals();
  // нормали наружу: проверяем по крыше
  const nr = g.attributes.normal; let s = 0; for (let i = 0; i < nr.count; i++) s += nr.getX(i) * P[i * 3]; if (s < 0) { for (let i = 0; i < I.length; i += 3) { const t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; } g.setIndex(I); g.computeVertexNormals(); }
  g.userData.half = half; g.userData.warp = warp; return shells[ti] = g;
}

// ---- склейка мелких деталей в одну геометрию с цветом и свойствами вершин (rm: шероховатость, металл)
class Kit {
  constructor() { this.P = []; this.N = []; this.C = []; this.R = []; this.I = []; }
  add(g, c, r, m, p = [0, 0, 0], rot = [0, 0, 0], s = [1, 1, 1]) {
    const M = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...s)), q = g.clone().applyMatrix4(M), b = this.P.length / 3, a = q.attributes, k = new THREE.Color(c); this.P.push(...a.position.array); this.N.push(...a.normal.array);
    for (let i = 0; i < a.position.count; i++) { this.C.push(k.r, k.g, k.b); this.R.push(r, m); } const flip = s[0] * s[1] * s[2] < 0; if (q.index) { const x = q.index.array; for (let i = 0; i < x.length; i += 3) flip ? this.I.push(b + x[i], b + x[i + 2], b + x[i + 1]) : this.I.push(b + x[i], b + x[i + 1], b + x[i + 2]); } else for (let i = 0; i < a.position.count; i++) this.I.push(b + i); return this;
  }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3)); g.setAttribute('aRM', new THREE.Float32BufferAttribute(this.R, 2)); g.setIndex(this.I); return g; }
}
const rbox = (x, y, z, r = .02) => { const s = new THREE.Shape(), w = x / 2 - r, h = y / 2 - r; s.moveTo(-w, -h - r); s.lineTo(w, -h - r); s.absarc(w, -h, r, -Math.PI / 2, 0); s.lineTo(w + r, h); s.absarc(w, h, r, 0, Math.PI / 2); s.lineTo(-w, h + r); s.absarc(-w, h, r, Math.PI / 2, Math.PI); s.lineTo(-w - r, -h); s.absarc(-w, -h, r, Math.PI, Math.PI * 1.5); const b = Math.min(r, z * .3); const g = new THREE.ExtrudeGeometry(s, { depth: z - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b * .7, bevelSegments: 2, curveSegments: 4 }); g.translate(0, 0, -z / 2 + b); return g; };
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z), cyl = (a, b, h, n = 20) => new THREE.CylinderGeometry(a, b, h, n), H = Math.PI / 2;
let kitMat = null; const kmat = () => kitMat ||= (() => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }); m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aRM; varying vec2 vRM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRM=aRM;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vRM;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vRM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vRM.y;'); }; return m; })();
const wheels = [];
function wheelGeo(kind) { // ось вдоль X, лицевая сторона +X
  if (wheels[kind]) return wheels[kind]; const K = new Kit(), w = .108, R = RW, V = (a) => a.map(([r, x]) => new THREE.Vector2(r, x)), rim = R * .70;
  const lathe = (p, n = 30) => { const g = new THREE.LatheGeometry(V(p), n); g.rotateZ(-H); return g; };
  const tyre = [[rim - .004, -w * .82], [rim + .02, -w * .95], [R - .035, -w * 1.02], [R - .012, -w * .93], [R, -w * .78]]; for (const x of [-.45, 0, .45]) tyre.push([R + .001, w * (x - .09)], [R - .009, w * (x - .07)], [R - .009, w * (x + .07)], [R + .001, w * (x + .09)]); tyre.push([R, w * .78], [R - .012, w * .93], [R - .035, w * 1.02], [rim + .02, w * .95], [rim - .004, w * .82]);
  K.add(lathe(tyre), 0x121314, .92, 0); const al = kind === 3 ? 0x8d9196 : kind === 1 ? 0x3a3d42 : 0xb4b8bd, me = kind === 3 ? .5 : .9;
  K.add(lathe([[rim - .03, -w * .8], [rim - .035, w * .45], [rim - .018, w * .72], [rim - .002, w * .86], [rim + .004, w * .84], [rim - .002, w * .7]]), al, .3, me); K.add(cyl(rim * .74, rim * .74, .02, 32), 0x6e6f70, .38, .9, [-.012, 0, 0], [0, 0, H]); K.add(cyl(rim * .98, rim * .98, .006, 24), 0x0a0a0b, .9, .1, [-w * .5, 0, 0], [0, 0, H]);
  K.add(rbox(.12, .055, .05), 0x8e1c14, .5, .2, [.0, rim * .5, rim * .42], [.7, 0, 0]);
  const hub = w * .52, ns = [5, 5, 7, 9][kind]; for (let i = 0; i < ns; i++) { const a = i / ns * Math.PI * 2, tw = kind === 0 ? [-.13, .13] : kind === 1 ? [0] : [0]; for (const t of tw) { const s = new THREE.Shape(), l0 = .028, l1 = rim - .014, b0 = kind === 1 ? .034 : kind === 3 ? .03 : .017, b1 = kind === 1 ? .026 : kind === 3 ? .034 : .015; s.moveTo(l0, -b0); s.lineTo(l1, -b1); s.lineTo(l1, b1); s.lineTo(l0, b0); const g = new THREE.ExtrudeGeometry(s, { depth: .016, bevelEnabled: true, bevelThickness: .006, bevelSize: .005, bevelSegments: 1 }), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const r = p.getX(k) / rim; p.setZ(k, p.getZ(k) + .022 * r * r); } g.computeVertexNormals(); g.rotateZ(a + t); g.rotateY(H); K.add(g, al, .3, me, [hub - .012, 0, 0]); } }
  K.add(cyl(.036, .042, .03, 20), al, .3, me, [hub + .008, 0, 0], [0, 0, -H]); K.add(cyl(.022, .024, .012, 16), 0x202226, .3, .6, [hub + .026, 0, 0], [0, 0, -H]); for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 + .3; K.add(cyl(.0065, .0065, .012, 6), 0x55585c, .4, .9, [hub + .018, Math.cos(a) * .03, Math.sin(a) * .03], [0, 0, H]); }
  return wheels[kind] = K.geo();
}
const trims = new Map();
function trimGeo(ti, color, extra) {
  const key = ti + '|' + color + '|' + extra; if (trims.has(key)) return trims.get(key); const K = new Kit(), T = TYPES[ti], sh = shell(ti), blk = 0x0c0d0e, half = sh.userData.half, warp = sh.userData.warp;
  const at = (z, y) => { const h = half(z); let i = 0; while (i < h.length - 2 && h[i + 1][1] < y) i++; const f = (y - h[i][1]) / Math.max(1e-4, h[i + 1][1] - h[i][1]); return h[i][0] + (h[i + 1][0] - h[i][0]) * f; }, top = (z) => half(z).at(-1)[1];
  K.add(box(T.W * 1.5, .05, T.L * 2 - .9), blk, .95, 0, [0, .235, 0]); K.add(box(T.W * 1.1, .04, T.L * 2 - .5), blk, .95, 0, [0, .245, 0]); K.add(box(T.W * 1.7, .16, 1.66), blk, .95, 0, [0, .30, 0]);
  const inn = ti === 0 && color % 3 === 0 ? 0x8a7355 : 0x2a2b2e, in2 = 0x17181a, sy = ti === 3 ? .42 : ti === 1 ? .28 : .14, fz = ti === 3 ? .75 : 0; // салон
  for (const s of [-1, 1]) { K.add(rbox(.5, .15, .5, .05), inn, .8, 0, [s * .37, .36 + sy, .12 + fz], [-.08, 0, 0]); K.add(rbox(.48, .62, .13, .05), inn, .8, 0, [s * .37, .70 + sy, -.18 + fz], [-.22, 0, 0]); K.add(rbox(.25, .16, .09, .04), inn, .8, 0, [s * .37, 1.08 + sy * .96, -.275 + fz], [-.15, 0, 0]); }
  if (ti < 3) { K.add(rbox(1.24, .16, .48, .05), inn, .8, 0, [0, .38 + sy, -.78]); K.add(rbox(1.24, .58, .14, .05), inn, .8, 0, [0, .68 + sy, -1.08], [-.3, 0, 0]); for (const s of [-1, 1]) K.add(rbox(.24, .13, .08, .03), inn, .8, 0, [s * .36, 1.0 + sy, -1.19], [-.2, 0, 0]); K.add(box(1.2, .02, .4), in2, .95, 0, [0, T.belt[2][1] - .02, -1.38]); } else K.add(box(1.6, 1.4, .03), 0x9a9c9e, .8, 0, [0, 1.05, .28]);
  const dz = T.wf[0] - .22; K.add(rbox(T.W * 1.6, .2, .36, .06), in2, .85, 0, [0, T.belt[1][1] - .09, dz - .02]); K.add(rbox(.34, .07, .1, .03), in2, .7, 0, [.37, T.belt[1][1] + .015, dz - .12]); K.add(rbox(.26, .15, .015, .01), 0x05070a, .15, .2, [0, T.belt[1][1] - .02, dz - .22], [-.25, 0, 0]);
  K.add(new THREE.TorusGeometry(.18, .015, 8, 28), in2, .6, 0, [.37, .80 + sy * .95, .55 + fz], [-.42, 0, 0]); K.add(box(.3, .03, .015), in2, .6, 0, [.37, .80 + sy * .95, .55 + fz], [-.42, 0, 0]); K.add(cyl(.04, .05, .04), in2, .6, 0, [.37, .80 + sy * .95, .55 + fz], [H - .42, 0, 0]);
  K.add(rbox(.2, .05, .02, .015), blk, .2, .3, [0, top(T.wf[1] + .12) - .12, T.wf[1] + .06]);
  for (const s of [-1, 1]) for (const z of [-AX, AX]) { const g = new THREE.CylinderGeometry(.43, .43, .40, 26, 1, true, -.12, Math.PI + .24); g.rotateZ(H); g.scale(-1, 1, 1); const l = g.clone(); l.rotateX(0); const p = l.attributes.position, nn = l.attributes.normal; for (let i = 0; i < p.count; i++) nn.setXYZ(i, 0, -p.getY(i) / .43, -p.getZ(i) / .43); K.add(l, blk, .97, 0, [s * (T.W - .235), RW + .005, z]); K.add(cyl(.43, .43, .01, 26), blk, .97, 0, [s * (T.W - .44), RW + .005, z], [0, 0, H]); }
  for (const s of [-1, 1]) { // зеркала, ручки
    const zm = T.win[0] - .10, ym = T.belt[1][1] + .085, xm = at(zm, ym - .07); const mg = new THREE.SphereGeometry(1, 20, 14); { const p = mg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), e = .55; p.setXYZ(i, Math.sign(x) * Math.abs(x) ** e, Math.sign(y) * Math.abs(y) ** e, z < 0 ? z * .35 : z); } mg.computeVertexNormals(); }
    K.add(mg, ti === 3 ? blk : color, ti === 3 ? .7 : .25, ti === 3 ? 0 : .3, [s * (xm + .13), ym, zm], [0, -s * .12, 0], [.105, .065, .075]); K.add(box(.17, .095, .004), 0xc8d4dc, .03, 1, [s * (xm + .132), ym, zm - .028], [0, -s * .12, 0]); K.add(rbox(.12, .025, .05, .01), blk, .6, .1, [s * (xm + .035), ym - .05, zm + .01], [0, 0, s * .35]);
    for (const z of ti === 3 ? [T.door[1] + .14] : [T.door[1] + .15, T.door[2] + .16]) { const y = T.belt[1][1] - .115 + (z < 0 ? .03 : 0), x = at(z, y); K.add(rbox(.024, .024, .17, .009), ti === 3 ? blk : color, .25, ti === 3 ? .1 : .4, [s * (x + .018), y, z]); K.add(rbox(.012, .042, .13, .005), blk, .6, .1, [s * (x - .001), y - .004, z]); }
    K.add(rbox(.012, .035, T.door[0] - T.door[2] + (ti === 3 ? .4 : 0), .005), ti === 0 ? 0xb9bcc0 : blk, ti === 0 ? .2 : .75, ti === 0 ? .9 : 0, [s * (at(0, .36) + .003), .36, (T.door[0] + T.door[2]) / 2]);
    const a = at(.2, .3); K.add(cyl(.004, .004, .62, 6), blk, .7, .1, [s * .30 + .1, T.wf[0] > 1.5 ? 1.30 : top(T.wf[0] - .12) + .012, T.wf[0] - .10], [0, 0, H - .05 * s]); void a;
    K.add(cyl(.028, .028, .10, 16), 0x9a9da0, .25, .95, [(s > 0 ? .52 : .60) * (ti === 3 ? 0 : 1) + (ti === 3 ? .5 : 0), .235, -T.L + .06], [H, 0, 0]); K.add(cyl(.022, .022, .102, 14), 0x050505, .9, 0, [(s > 0 ? .52 : .60) * (ti === 3 ? 0 : 1) + (ti === 3 ? .5 : 0), .235, -T.L + .058], [H, 0, 0]);
  }
  if (ti === 1) for (const s of [-1, 1]) { K.add(rbox(.035, .03, 1.75, .012), 0xa9adb1, .3, .9, [s * .56, 1.715, -.62]); for (const z of [.1, -.6, -1.35]) K.add(rbox(.03, .05, .1, .01), blk, .6, .1, [s * .56, 1.685, z]); }
  if (ti < 3) { const f = new THREE.ConeGeometry(.045, .07, 12); f.scale(.45, 1, 1.6); K.add(f, color, .3, .3, [0, top(ti ? -1.45 : -.92) + .025, ti ? -1.45 : -.92], [-.35, 0, 0]); }
  if (ti === 1 || ti === 2) K.add(rbox(1.16, .025, .2, .01), color, .28, .3, [0, top(T.wr[1] + .06) + .018, T.wr[1] - .07], [.1, 0, 0]);
  if (extra === 'taxi') { K.add(rbox(.42, .13, .17, .03), 0xf4c21a, .5, 0, [0, top(-.15) + .07, -.15]); K.add(box(.30, .06, .176), 0x111111, .6, 0, [0, top(-.15) + .07, -.15]); }
  void warp; const g = K.geo(), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + Y0); trims.set(key, g); return g;
}
let plateTex = null; function plates() { if (plateTex) return plateTex; const c = document.createElement('canvas'); c.width = 512; c.height = 512; const x = c.getContext('2d'), S = 'АВЕКМНОРСТУХ'; let s = 7; const r = (n) => (s = s * 16807 % 2147483647) % n; for (let i = 0; i < 8; i++) { const y = i * 64; x.fillStyle = '#eef0ef'; x.fillRect(0, y, 512, 64); x.strokeStyle = '#15171a'; x.lineWidth = 4; x.strokeRect(4, y + 4, 504, 56); x.beginPath(); x.moveTo(386, y + 4); x.lineTo(386, y + 60); x.stroke(); x.fillStyle = '#101214'; x.font = 'bold 54px "Arial Narrow",Arial,sans-serif'; x.textBaseline = 'middle'; x.fillText(S[r(12)] + ' ' + (100 + r(900)) + ' ' + S[r(12)] + S[r(12)], 26, y + 35, 340); x.font = 'bold 34px Arial,sans-serif'; x.fillText('77', 424, y + 26); x.font = '15px Arial,sans-serif'; x.fillText('RUS', 432, y + 51); } plateTex = new THREE.CanvasTexture(c); plateTex.colorSpace = THREE.SRGBColorSpace; plateTex.anisotropy = 8; return plateTex; }

const VSH = `#include <common>\nattribute vec3 aR; attribute vec4 aD; varying vec3 vR; varying vec4 vD4; varying vec3 vNl;`;
const FSH = /* glsl */`#include <common>
varying vec3 vR; varying vec4 vD4; varying vec3 vNl; uniform vec4 uWin; uniform vec4 uWs; uniform vec3 uDoor; uniform vec3 uGr; uniform vec4 uLt; uniform vec4 uTy; uniform float uBurn; uniform sampler2D tPl;
float gRo,gMe,gCC,gH; vec3 gE;
float hs(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float ns(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(hs(i),hs(i+vec3(1,0,0)),f.x),mix(hs(i+vec3(0,1,0)),hs(i+vec3(1,1,0)),f.x),f.y),mix(mix(hs(i+vec3(0,0,1)),hs(i+vec3(1,0,1)),f.x),mix(hs(i+vec3(0,1,1)),hs(i+vec3(1,1,1)),f.x),f.y),f.z); }
float bx(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
float aa(float d){ float w=fwidth(d)*.75+1e-5; return 1.-smoothstep(-w,w,d); }
// линия шириной w, не пропадающая и не мерцающая вдали
float ln(float d, float w){ float f=fwidth(d); return (1.-smoothstep(w,w+f*1.2+1e-5,abs(d)))*min(1.,w*2.2/(f+1e-5)); }
// расстояние до стекла: боковые окна, лобовое, заднее
float glassD(){ float z=vD4.z, y=vR.y, d=vD4.x, b=vD4.y; float side=max(max(.028-b,.042-d), max(z-uWin.x, uWin.z+(b)*uWin.w-z)); side=max(side,.030-abs(z-uWin.y)); if(uTy.x>2.5) side=max(side,uWin.y+.03-z);
  float ws=max(d+.040, max(uWs.y+.035-z, z-uWs.x+.0)); float wr=max(d+.055, max(z-uWs.w+.03, uWs.z-z)); if(uTy.x>2.5) wr=9.; return d>.001&&d<8.5?side:(d<=.001?min(ws,wr):9.); }
`;
const uniOf = (T, ti, i) => ({ uWin: { value: new THREE.Vector4(...T.win) }, uWs: { value: new THREE.Vector4(T.wf[0], T.wf[1], T.wr[0], T.wr[1]) }, uDoor: { value: new THREE.Vector3(...T.door) }, uGr: { value: new THREE.Vector3(...T.grille) }, uLt: { value: new THREE.Vector4(T.lamp[0], T.lamp[1], T.tail[0], T.tail[1]) }, uTy: { value: new THREE.Vector4(ti, T.L, T.W, i % 8) }, uBurn: { value: 0 }, tPl: { value: plates() } });
const vpatch = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', VSH).replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=aR; vD4=aD; vNl=normal;'); };
const BODY = /* glsl */`
  float ty=uTy.x, z=vD4.z, y=vR.y, ax=abs(vR.x), L=uTy.y; vec3 nl=normalize(vNl); float cr=vD4.w, gl=glassD(); if(gl<0.&&uBurn<.5&&cr<9.) discard; if(gl<0.) discard;
  float sd=smoothstep(.35,.6,abs(nl.x)); vec2 wc=vec2(abs(vR.z)-${AX.toFixed(2)},y-${(RW + .005).toFixed(3)}); float ar=length(wc)-.405; if(ar<0.&&ax>uTy.z*.72&&y<.80) discard;
  gRo=.42; gMe=.35; gCC=1.; gH=0.; gE=vec3(0.); vec3 col=diffuse; float fl=ns(vR*900.); col*=.96+.08*fl; vec3 blk=vec3(.012,.013,.014);
  #define PUT(m,c,r,me,cc) { float _m=(m); col=mix(col,c,_m); gRo=mix(gRo,r,_m); gMe=mix(gMe,me,_m); gCC=mix(gCC,cc,_m); }
  bool front=vR.z>0.; float s=ax+(L-.02-vR.z*sign(vR.z))*.9; float face=smoothstep(.12,.3,abs(nl.z))*step(L-.42,abs(vR.z))*step(8.,vD4.x);
  // рамки стёкол, стойка B
  float mid=step(abs(z),L-.10)*step(vD4.x,8.4); PUT(aa(gl-.018)*mid,blk,.25,0.,.6);
  if(vD4.x>.03&&vD4.x<8.5) PUT(aa(max(abs(z-uWin.y)-.05,max(.015-vD4.y,.03-vD4.x))),blk,.18,0.,1.);
  if(ty<.5) PUT(ln(vD4.y-.014,.006)*sd*step(z,uWin.x)*step(uWin.z-.05,z),vec3(.75),.15,1.,0.);
  // пороги и пластик
  float clad=ty==1.?max(aa(ar-.055)*sd,1.-smoothstep(.325,.335,y)):ty==3.?1.-smoothstep(.36,.37,y):1.-smoothstep(.25,.256,y); PUT(clad,vec3(.022),.72,0.,0.);
  float lip=smoothstep(.022,.0,ar)*sd; gH-=lip*.006; col*=1.-.55*smoothstep(.006,0.,ar);
  // зазоры дверей
  float g=0.; if(sd>.3){ float b0=.30, tp=vD4.x<8.5?vD4.x-.02:9.; float dF=max(max(uDoor.y-z,z-uDoor.x-(y-.6)*-.12),max(b0-y,-tp)); g=max(g,ln(dF,.0032)); if(ty<2.5){ float dR=max(max(max(uDoor.z-z,z-uDoor.y),max(b0-y,-tp)),-(length(vec2(z+${AX.toFixed(2)},y-.34))-.47)); g=max(g,ln(dR,.0032)); } else { float dS=max(max(uDoor.z-z,z-uDoor.y+.02),max(b0-y,y-1.80)); g=max(g,ln(dS,.0032)*step(0.,vR.x)); float rail=max(abs(y-1.02)-.008,max(z+.95,-2.0-z)); PUT(aa(rail)*step(0.,vR.x),blk,.5,0.,0.); }
    float cap=bx(vec2(z+1.62,y-(ty==1.?.93:ty==3.?.95:.82)),vec2(.075,.07),.03); g=max(g,ln(cap,.0025)*step(vR.x,0.)); if(ty!=3.) gH+=.004*smoothstep(.0,.06,.16-abs(y-.52))*smoothstep(.55,.8,sd); }
  // капот и крышка багажника
  if(vR.z>uWs.x-.05){ float hd=max(max(ax-(.70-.05*smoothstep(1.3,2.2,z)),z-(L-.13)),uWs.x-.03-z); if(nl.y>.4||z<L-.2) g=max(g,ln(hd,.0035)*step(.5,nl.y+.2)); float cow=max(max(uWs.x-.03-z,z-uWs.x-.045),ax-.72); PUT(aa(cow)*step(.4,nl.y),blk,.8,0.,0.); }
  if(ty<.5&&vR.z<0.){ float td=max(ax-.66,max(z-uWs.z+.02,.70-y)); if(y>.6&&(nl.y>.3||nl.z<-.3)) g=max(g,ln(td,.0032)*step(z,uWs.z+.05)); }
  if(ty>.5&&vR.z<0.&&nl.z<-.15){ float tw=ty==3.?.80:.70; float td=max(ax-tw,.52-y); g=max(g,ln(td,.0032)); if(ty==3.) g=max(g,ln(vR.x,.003)*step(.52,y)); }
  if(ty==3.&&vR.z<-L+.12&&nl.z<-.5){ float w2=bx(vec2(ax-.40,y-1.50),vec2(.30,.24),.05); PUT(aa(w2-.02),blk,.3,0.,.5); PUT(aa(w2),vec3(.012,.016,.018),.05,0.,1.); }
  if(front&&face>0.){
    float g1=bx(vec2(ax,y-uGr.x),vec2(uGr.z-.06*(uGr.x-y)/uGr.y,uGr.y),.03); PUT(aa(g1-.014)*face,vec3(.78),.14,1.,0.); vec2 q=vec2(ax,y)/vec2(.030,.018); q.x+=.5*mod(floor(q.y),2.); vec2 f=abs(fract(q)-.5); float mesh=ty==0.?step(.32,fract((y-uGr.x)/.026)):smoothstep(.36,.42,max(f.x,f.y)); PUT(aa(g1)*face,mix(vec3(.004),vec3(.05),mesh),.35,.4,.2); gH-=aa(g1)*(1.-mesh)*.004;
    float em=length(vec2(ax,(y-uGr.x)*1.15))-.042; PUT(aa(em)*face,vec3(.8),.12,1.,0.); PUT(ln(em+.012,.003)*face,vec3(.05),.4,.5,0.);
    float g2=bx(vec2(ax,y-.315),vec2(.56,.045),.03); PUT(aa(g2)*face,mix(vec3(.005),vec3(.04),smoothstep(.36,.42,max(f.x,f.y))),.6,0.,0.); PUT(aa(max(abs(y-.255)-.012,ax-.7))*face,vec3(.03),.6,0.,0.);
    float fg=bx(vec2(s-.80+(y-.33)*.4,y-.335),vec2(.085,.055),.02); PUT(aa(fg)*face,vec3(.008),.6,0.,.1); float f2=bx(vec2(s-.80,y-.325),vec2(.05,.011),.008); PUT(aa(f2)*face,vec3(.7),.12,.8,1.); gH-=aa(fg)*face*.003;
    vec2 pq=vec2(vR.x,y-.425); if(bx(pq,vec2(.26,.056),.006)<0.&&nl.z>.5){ vec3 pc=texture2D(tPl,vec2((pq.x/.52+.5),1.-(uTy.w+.5-pq.y/.112)/8.)).rgb; col=pc; gRo=.45; gMe=0.; gCC=.3; } }
  if(front){ float lx=(s-.46)/.66, hh=uLt.y*(.72+.5*lx); float hl=max(abs(y-uLt.x-.035*lx)-hh,max(.46-s+(y-uLt.x)*.5,s-1.12)); float in_=smoothstep(L-.62,L-.5,vR.z); PUT(aa(hl-.007)*in_,blk,.3,0.,1.); float m=aa(hl)*in_; if(m>0.){ vec2 lp=vec2(s-.52,y-uLt.x-.035*lx); vec3 lc=mix(vec3(.018,.02,.024),vec3(.10,.105,.11),smoothstep(-hh,hh,lp.y)*(.6+.4*step(.5,fract(lp.y/.012)))); for(int i=0;i<3;i++){ vec2 c=lp-vec2(.13+.115*float(i),-.004); float b=bx(c,vec2(.040,hh*.50),.010); lc=mix(lc,vec3(.42,.43,.45)*(.35+.65*smoothstep(-.03,.03,c.y+c.x*.3)),aa(b-.005)); float q=bx(c,vec2(.033,hh*.40),.012); lc=mix(lc,mix(vec3(.05,.06,.075),vec3(.35,.38,.42),smoothstep(-.02,.035,c.y-c.x*.4)),aa(q)); }
    float dr=ln(y-uLt.x-.035*lx+hh-.010,.0035)*step(.54,s)*step(s,1.02); lc=mix(lc,vec3(.95),dr); gE+=vec3(1.,.97,.92)*dr*.5*m*(1.-uBurn); lc=mix(lc,vec3(.42,.20,.05)*(.7+.3*step(.5,fract(s/.02))),aa(bx(vec2(s-1.06,lp.y),vec2(.035,hh*.6),.01))); PUT(m,lc,.12,.35,1.); } }
  else if(vR.z<-L+.55){ float hl; if(ty==3.) hl=bx(vec2(s-.90,y-uLt.z),vec2(.075,uLt.w),.02); else hl=max(abs(y-uLt.z-.02*(s-.8))-uLt.w*(.75+.35*(s-.5)),max(.50-s,s-1.14)); float in_=1.; if(nl.y>.75) in_=0.; PUT(aa(hl-.006)*in_,blk,.3,0.,1.); float m=aa(hl)*in_; if(m>0.){ float rib=.75+.25*smoothstep(.2,.5,abs(fract(s/.018)-.5)); vec3 rc=vec3(.36,.008,.010)*rib; float wh=ty==3.?step(y,uLt.z-.07):step(abs(s-.60),.055)*step(y,uLt.z); rc=mix(rc,vec3(.62,.60,.58)*rib,wh); float am=ty==3.?step(uLt.z+.08,y):step(1.02,s); rc=mix(rc,vec3(.70,.24,.02)*rib,am); float led=ln(y-uLt.z-.02*(s-.8)-uLt.w*.35,.004)*step(hl,-.008); gE+=vec3(.75,.02,.02)*led*(1.-wh)*(1.-am)*(1.-uBurn); PUT(m,rc,.15,0.,1.); }
    if(face>0.){ PUT(aa(max(y-.335,ax-.60))*face,vec3(.02),.7,0.,0.); float rf=bx(vec2(s-.80,y-.40),vec2(.09,.012),.006); PUT(aa(rf)*face,vec3(.45,.01,.01),.2,0.,1.); g=max(g,ln(y-.50,.0028)*face); float em=length(vec2(ax,y-uLt.z-(ty==0.?.07:.10)))-.036; if(ty<2.5) PUT(aa(em)*face,vec3(.8),.12,1.,0.);
      float py=ty==0.?.605:ty==3.?.47:.62; vec2 pq=vec2(-vR.x,y-py); float pr=bx(pq,vec2(.26,.056),.006); PUT(aa(pr-.03)*face,blk,.5,0.,.3); if(pr<0.&&nl.z<-.5){ col=texture2D(tPl,vec2((pq.x/.52+.5),1.-(uTy.w+.5-pq.y/.112)/8.)).rgb; gRo=.45; gMe=0.; gCC=.3; } } }
  col*=1.-.93*g; gCC*=1.-g; gRo=mix(gRo,.9,g); gH-=g*.0035;
  // грязь снизу, царапины и вмятины, гарь
  float dn=ns(vR*vec3(7.,11.,7.))*.6+ns(vR*31.)*.4, dirt=smoothstep(.62,.16,y+dn*.14)*.55; PUT(dirt*step(gl>0.?0.:1.,1.),vec3(.16,.135,.105),.9,0.,.25);
  if(cr>0.){ float sc=smoothstep(.30,.75,cr*1.15+(ns(vR*vec3(38.,60.,38.))-.5)*.9+(ns(vR*150.)-.5)*.35); PUT(sc*.85,mix(vec3(.30,.29,.28),vec3(.10,.09,.085),ns(vR*22.)),.55,.65,0.); }
  if(uBurn>0.){ float b=ns(vR*9.)*.6+ns(vR*40.)*.4; vec3 bc=mix(vec3(.018,.017,.016),mix(vec3(.17,.075,.035),vec3(.24,.21,.19),smoothstep(.62,.8,b)),smoothstep(.42,.66,b)); PUT(uBurn,bc,.95,.1,0.); }
  if(!gl_FrontFacing){ col=uBurn>.5?vec3(.02):vec3(.055,.056,.06); gRo=.95; gMe=0.; gCC=0.; gE=vec3(0.); gH=0.; }
  diffuseColor.rgb=col;`;
// Упрощённая версия для дальних машин и теней: те же вершины (вмятины сохраняются), но треугольники собраны по сетке
const LOWI = new Map(), lowIndex = (g, key, cell) => { let r = LOWI.get(key); if (r) return r; const P = g.attributes.position, N = g.attributes.normal, map = new Map(), rep = new Uint32Array(P.count), I = g.index, n = I ? I.count : P.count, out = []; for (let i = 0; i < P.count; i++) { const nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i), a = Math.abs(nx) > Math.abs(ny) && Math.abs(nx) > Math.abs(nz) ? (nx > 0 ? 0 : 1) : Math.abs(ny) > Math.abs(nz) ? (ny > 0 ? 2 : 3) : nz > 0 ? 4 : 5, k = Math.round(P.getX(i) / cell) + '|' + Math.round(P.getY(i) / cell) + '|' + Math.round(P.getZ(i) / cell) + '|' + a; let q = map.get(k); if (q === undefined) map.set(k, q = i); rep[i] = q; }
  const seen = new Set(); for (let i = 0; i < n; i += 3) { const a = rep[I ? I.getX(i) : i], b = rep[I ? I.getX(i + 1) : i + 1], c = rep[I ? I.getX(i + 2) : i + 2]; if (a === b || b === c || a === c) continue; const k = [a, b, c].sort((x, y) => x - y).join(); if (seen.has(k)) continue; seen.add(k); out.push(a, b, c); } r = new THREE.BufferAttribute(new Uint32Array(out), 1); LOWI.set(key, r); return r; };
export function carLod(g, far) { const U = g.userData; if (U.far === far) return; U.far = far; for (const m of U.lod) m.geometry.index = far ? m.userData.lo : m.userData.hi; }
export function carMesh(color, type = 0, i = 0) {
  const T = TYPES[type], G = new THREE.Group(), geo = shell(type).clone(), uni = uniOf(T, type, i), taxi = color === 0xe8b010;
  const bm = new THREE.MeshPhysicalMaterial({ color, roughness: .4, metalness: .3, clearcoat: 1, clearcoatRoughness: .035, side: THREE.DoubleSide, envMapIntensity: 1.15 });
  bm.onBeforeCompile = (s) => { Object.assign(s.uniforms, uni); vpatch(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', FSH).replace('#include <map_fragment>', BODY).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gRo;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gMe;')
    .replace('#include <normal_fragment_maps>', `{ vec3 X=dFdx(-vViewPosition),Y=dFdy(-vViewPosition); vec3 R1=cross(Y,normal),R2=cross(normal,X); float dt=dot(X,R1)*faceDirection; vec3 gr=sign(dt)*(clamp(dFdx(gH),-.004,.004)*R1+clamp(dFdy(gH),-.004,.004)*R2); normal=normalize(abs(dt)*normal-gr*.9); }`).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gE;').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat*=gCC;'); };
  bm.customProgramCacheKey = () => 'carbody';
  const gm = new THREE.MeshStandardMaterial({ color: 0x05080a, roughness: .03, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 1.35 });
  gm.onBeforeCompile = (s) => { Object.assign(s.uniforms, uni); vpatch(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', FSH).replace('#include <map_fragment>', `float gl=glassD(); if(gl>.004||uBurn>.5) discard; float cr=vD4.w; vec2 cu=vR.xy*vec2(1.,1.)+vR.zy; float a=vD4.x>.0?.62:.34; vec3 col=diffuse; if(cr>.10){ vec3 p=vR*vec3(15.); float c1=abs(ns(p)-.5),c2=abs(ns(p*2.3+4.)-.5); float ck=max(1.-smoothstep(0.,.035,c1),1.-smoothstep(0.,.05,c2))*smoothstep(.10,.3,cr); col=mix(col,vec3(.55,.62,.62),ck); a=mix(a,.85,ck); if(cr>.42+.35*ns(vR*9.)) discard; } diffuseColor=vec4(col,a);`).replace('#include <opaque_fragment>', 'float fr=pow(1.-abs(dot(normal,normalize(vViewPosition))),4.); diffuseColor.a=clamp(diffuseColor.a+fr*.6,0.,.97);\n#include <opaque_fragment>'); };
  gm.customProgramCacheKey = () => 'carglass';
  const body = new THREE.Mesh(geo, bm), glass = new THREE.Mesh(geo, gm), trim = new THREE.Mesh(trimGeo(type, color, taxi ? 'taxi' : '').clone(), kmat()); G.add(body, trim, glass); glass.renderOrder = 2;
  const parts = []; for (const x of [-1, 1]) for (const z of [-AX, AX]) { const w = new THREE.Mesh(wheelGeo(type), kmat()); w.position.set(x * (T.W - .125), RW + Y0, z); if (x < 0) w.rotation.y = Math.PI; w.rotation.x = (i * 1.7 + z) % 6; if (z > 0) w.rotation.y += ((i * 37) % 7 - 3) * .05; G.add(w); parts.push(w); }
  G.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); glass.castShadow = glass.receiveShadow = false; G.userData = { body, trim, glass, parts, uni, burnt: 0, r: 0, lod: [body, trim, ...parts], far: false };
  for (const w of parts) { const h = w.geometry, c = new THREE.BufferGeometry(); for (const k in h.attributes) c.setAttribute(k, h.attributes[k]); c.setIndex(h.index); w.geometry = c; }
  for (const m of G.userData.lod) { const h = m.geometry; m.userData.lo = lowIndex(h, (m === body ? 'b' : m === trim ? 't' + (taxi ? 'x' : '') : 'w') + type, m === body ? .10 : .09); m.userData.hi = h.index; m.onBeforeShadow = () => { m.userData.was = h.index; h.index = m.userData.lo; }; m.onAfterShadow = () => { h.index = m.userData.was; }; } return G;
}
// вмятина; возвращает true, если лопнули стёкла
export function dentCar(g, l, r) {
  const U = g.userData, L = Math.hypot(...l) || 1, d = l.map((x) => -x / L); let broke = 0;
  for (const m of [U.body, U.trim]) { const G = m.geometry, p = G.attributes.position, q4 = G.attributes.aD, R = r * 1.25;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) - l[0], y = p.getY(i) - l[1], z = p.getZ(i) - l[2], q = Math.hypot(x, y, z) / R; if (q4 && q < 1.7) { const c = Math.min(1, q4.getW(i) + (1 - q / 1.7) * Math.min(1, r * 1.5)); if (c > .45 && q4.getX(i) < 8.5) broke++; q4.setW(i, c); } if (q > 1) continue; const cx = p.getX(i) + p.getY(i) * .7 + p.getZ(i) * 1.3, f = (1 - q * q) * r * .42 * (.75 + .3 * Math.sin(cx * 23) + .2 * Math.sin(cx * 51)); p.setXYZ(i, p.getX(i) + d[0] * f, Math.max(-.6, p.getY(i) + d[1] * f), p.getZ(i) + d[2] * f); }
    p.needsUpdate = true; if (q4) { q4.needsUpdate = true; G.computeVertexNormals(); } }
  const was = U.broke || 0; U.broke = Math.max(was, broke); return broke > was + 12;
}
export function burnCar(g) { const U = g.userData; U.uni.uBurn.value = 1; const c = U.trim.geometry.attributes.color; for (let i = 0; i < c.count; i++) { const k = .014 + .03 * Math.abs(Math.sin(i * 7.7)); c.setXYZ(i, k * 1.3, k, k * .85); } c.needsUpdate = true; U.trim.geometry.attributes.aRM.array.fill(.9); U.trim.geometry.attributes.aRM.needsUpdate = true; U.parts.forEach((w, i) => { if (i % 3 === 0) w.visible = false; else w.position.y -= .05; }); U.burnt = 1; }
