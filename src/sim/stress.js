// Расчёт напряжений в здании. Куски — жёсткие узлы (3 смещения + 3 поворота), связи — упругие площадки контакта.
// Система K·u = вес решается сопряжёнными градиентами с блочным предобуславливателем; решение хранится между шагами,
// поэтому после пробоины досчитывается только перераспределение нагрузки. Из смещений получаем на каждой связи
// сжатие, растяжение, сдвиг и изгиб: консоль ломается у корня, тонкая башня — у основания, дыра в стене остаётся дырой.
import { WASM } from './stress.wasm.js';
const mod = new WebAssembly.Module(Uint8Array.from(atob(WASM), (c) => c.charCodeAt(0)));

// геометрия площадки контакта: оси, полуразмеры, поворотная жёсткость на единицу k (симметричная 3×3)
export function patch(v, idx, c, n, out) {
  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0; const a = idx[0] * 3, ax = v[a] - c[0], ay = v[a + 1] - c[1], az = v[a + 2] - c[2];
  for (let k = 1; k < idx.length - 1; k++) {
    const p = idx[k] * 3, q = idx[k + 1] * 3, bx = v[p] - c[0], by = v[p + 1] - c[1], bz = v[p + 2] - c[2], dx = v[q] - c[0], dy = v[q + 1] - c[1], dz = v[q + 2] - c[2];
    const ux = bx - ax, uy = by - ay, uz = bz - az, wx = dx - ax, wy = dy - ay, wz = dz - az, A = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 24, sx = ax + bx + dx, sy = ay + by + dy, sz = az + bz + dz;
    xx += A * (sx * sx + ax * ax + bx * bx + dx * dx); xy += A * (sx * sy + ax * ay + bx * by + dx * dy); xz += A * (sx * sz + ax * az + bx * bz + dx * dz);
    yy += A * (sy * sy + ay * ay + by * by + dy * dy); yz += A * (sy * sz + ay * az + by * bz + dy * dz); zz += A * (sz * sz + az * az + bz * bz + dz * dz);
  }
  out.J[0] += xx; out.J[1] += xy; out.J[2] += xz; out.J[3] += yy; out.J[4] += yz; out.J[5] += zz;
}
// главные оси в плоскости площадки
export function frameOf(J, n, pts) {
  let h = Math.abs(n[0]) < .8 ? [1, 0, 0] : [0, 1, 0]; const d = h[0] * n[0] + h[1] * n[1] + h[2] * n[2]; let u = [h[0] - n[0] * d, h[1] - n[1] * d, h[2] - n[2] * d]; const l = Math.hypot(...u); u = u.map((x) => x / l);
  let w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const q = (a, b) => a[0] * (J[0] * b[0] + J[1] * b[1] + J[2] * b[2]) + a[1] * (J[1] * b[0] + J[3] * b[1] + J[4] * b[2]) + a[2] * (J[2] * b[0] + J[4] * b[1] + J[5] * b[2]);
  const a = q(u, u), b = q(u, w), c = q(w, w), t = .5 * Math.atan2(2 * b, a - c), C = Math.cos(t), S = Math.sin(t), t1 = [0, 1, 2].map((i) => u[i] * C + w[i] * S), t2 = [0, 1, 2].map((i) => w[i] * C - u[i] * S);
  let e1 = 0, e2 = 0; for (const p of pts) { e1 = Math.max(e1, Math.abs(p[0] * t1[0] + p[1] * t1[1] + p[2] * t1[2])); e2 = Math.max(e2, Math.abs(p[0] * t2[0] + p[1] * t2[1] + p[2] * t2[2])); }
  const cr = (x) => [x[1] * n[2] - x[2] * n[1], x[2] * n[0] - x[0] * n[2], x[0] * n[1] - x[1] * n[0]]; return { s1: cr(t1), s2: cr(t2), e1, e2 };
}

// Общая память на все здания: число отдельных WASM-памятей в браузере ограничено.
const mem = new WebAssembly.Memory({ initial: 64 }), wx = new WebAssembly.Instance(mod, { env: { memory: mem } }).exports, heap = { top: 0, free: [], cur: null };
const alloc = (n) => { n = (n + 63) & ~63; let bi = -1; heap.free.forEach((r, i) => { if (r[1] >= n && (bi < 0 || r[1] < heap.free[bi][1])) bi = i; }); if (bi >= 0) return heap.free.splice(bi, 1)[0]; const o = heap.top; heap.top += n; if (heap.top > mem.buffer.byteLength) mem.grow(Math.ceil((heap.top - mem.buffer.byteLength) / 65536) + 16); return [o, n]; };
export function resetStress() { heap.top = (wx.__heap_base.value + 63) & ~63; heap.free = []; heap.cur = null; }
resetStress();
export class Stress {
  // сделать это здание текущим в ядре
  use() { if (heap.cur !== this) { const o = heap.cur; if (o) { o.rz = wx.getRZ(); o.ff = wx.getFF(); o.fr = wx.getFresh(); } wx.layout(this.reg[0], this.N, this.nG, this.M); wx.restore(this.rz || 0, this.ff || 0, this.fr ?? 1); heap.cur = this; } if (this.buf !== mem.buffer) { this.buf = mem.buffer; this.X = new Float32Array(this.buf, wx.ptr(0), this.N * 8); this.O = new Float32Array(this.buf, wx.ptr(9), this.M * 2); } }
  constructor() { this.nodes = []; this.bonds = []; this.N = this.M = 0; this.it = 0; this.res = 1; }
  save() { this.use(); const x = this.X; for (let i = 0; i < this.N; i++) { const p = this.nodes[i]; if (p.dead || p.body) continue; const u = p.u ||= new Float32Array(6), o = i * 8; u[0] = x[o]; u[1] = x[o + 1]; u[2] = x[o + 2]; u[3] = x[o + 4]; u[4] = x[o + 5]; u[5] = x[o + 6]; } }
  // постоянная часть записи связи (жёсткость и геометрия) собирается один раз
  pack(b) {
    const v = b.pk ||= new Float32Array(32), c = b.c, p = b.a.c, q = b.b.c, J = b.J, F = b.F, k = b.K * Math.max(0.05, b.k), t = J[0] + J[3] + J[5]; b.pkk = b.k;
    v[0] = c[0] - p[0]; v[1] = c[1] - p[1]; v[2] = c[2] - p[2]; v[3] = k * b.area; v[4] = c[0] - q[0]; v[5] = c[1] - q[1]; v[6] = c[2] - q[2];
    v[8] = k * (t - J[0]); v[9] = v[12] = -k * J[1]; v[10] = v[16] = -k * J[2]; v[13] = k * (t - J[3]); v[14] = v[17] = -k * J[4]; v[18] = k * (t - J[5]);
    v.set(b.n, 20); v[23] = k; v.set(F.s1, 24); v[27] = F.e1; v.set(F.s2, 28); v[31] = F.e2; return v;
  }
  // пересобрать граф; возвращает куски, потерявшие связь с землёй
  build(arr) {
    if (this.N) this.save(); const N0 = arr.length; for (let i = 0; i < N0; i++) arr[i].k = -1;
    const nodes = []; for (const p of arr) if (p.grounded) { p.k = nodes.length; nodes.push(p); } const nG = nodes.length, bld = arr[0].el.bld, bonds = [];
    for (let i = 0; i < nodes.length; i++) { const p = nodes[i]; for (const b of p.bonds) { const o = b.a === p ? b.b : b.a; if (o.body || o.dead || o.el.bld !== bld) continue; if (o.k < 0) { o.k = nodes.length; nodes.push(o); } if (b.a === p && (i >= nG || o.k >= nG)) bonds.push(b); } }
    const lost = nodes.length < N0 ? arr.filter((p) => p.k < 0) : [], N = nodes.length, M = bonds.length;
    const need = N * 384 + M * 168 + 128; if (!this.reg || this.reg[1] < need) { if (this.reg) heap.free.push(this.reg); this.reg = alloc(need * 1.3); }
    this.N = N; this.M = M; this.nG = nG; this.buf = null; if (heap.cur === this) heap.cur = null; this.use(); const w = wx, H = mem.buffer, f = (i, n) => new Float32Array(H, w.ptr(i), n);
    const X = this.X = f(0, N * 8), F = f(1, N * 8), B = f(7, M * 32), T = f(8, M * 4), I = new Int32Array(H, w.ptr(10), M * 2); this.O = f(9, M * 2); X.fill(0); F.fill(0);
    for (let i = nG; i < N; i++) { const p = nodes[i], u = p.u, o = i * 8; if (u) { X[o] = u[0]; X[o + 1] = u[1]; X[o + 2] = u[2]; X[o + 4] = u[3]; X[o + 5] = u[4]; X[o + 6] = u[5]; } F[o + 1] = -9.81 * p.mass; }
    for (let m = 0; m < M; m++) { const b = bonds[m], h = Math.max(0.05, b.k) * b.f, o = m * 4; B.set(b.pk && b.pkk === b.k ? b.pk : this.pack(b), m * 32); I[m * 2] = b.a.k; I[m * 2 + 1] = b.b.k; T[o] = 1 / (b.T * h); T[o + 1] = 1 / (b.C * h); T[o + 2] = b.S * h; }
    this.nodes = nodes; this.bonds = bonds; this.N = N; this.M = M; this.nG = nG; this.it = 0; this.res = 1; w.setup(); return lost;
  }
  iterate(n, deadline = Infinity) {
    if (!this.N) return; this.use();
    for (let t = 0; t < n; t += 8) { this.res = wx.iterate(8, 1e-4); this.it += 8; if (this.res < 1.2e-4 || performance.now() > deadline) return; }
  }
  // cb(связь, перегрузка, вид: 1 сжатие, 2 растяжение, 3 сдвиг)
  eval(cb, thr = 1) { if (!this.N) return 0; this.use(); const mx = wx.evaluate(); if (cb) { const O = this.O, b = this.bonds; for (let m = 0; m < this.M; m++) if (O[m * 2] > thr) cb(b[m], O[m * 2], O[m * 2 + 1]); } return mx; }
}
