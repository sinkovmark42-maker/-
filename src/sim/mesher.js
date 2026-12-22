// Превращает многогранник в треугольники и пишет их в общий буфер.
// Потоки: P позиция, N нормаль, U uv, C цвет rgb + слой текстуры, K расстояние до трещины / разлом / затенение
import { F_FRACT, F_INSIDE, L, TILE_M } from '../shared/util.js';
import { faceArea, prism } from './poly.js';

const SC = TILE_M.map((m) => 2 / m); // uv приходят в расчёте на плитку 2 м
const KV = { P: [Float32Array, 3], N: [Int8Array, 4], U: [Float32Array, 2], C: [Uint8Array, 4], K: [Uint8Array, 4] };
export class MeshWriter {
  constructor() { this.cap = 32768; for (const k in KV) this[k] = new KV[k][0](this.cap * KV[k][1]); this.idx = new Uint16Array(1 << 17); this.reset(); }
  reset() { this.nv = 0; this.ni = 0; this.entries = []; }
  _grow() { // запас на самый крупный кусок (крона дерева)
    if (this.nv + 12000 > this.cap) { this.cap *= 2; for (const k in KV) { const n = new KV[k][0](this.cap * KV[k][1]); n.set(this[k]); this[k] = n; } }
    if (this.ni + 40000 > this.idx.length) { const n = new Uint16Array(this.idx.length * 2); n.set(this.idx); this.idx = n; }
  }
  begin(id, kind) { this._grow(); this.cur = [id, kind, this.nv, 0, this.ni, 0]; this.base = this.nv; }
  end() { const c = this.cur; c[3] = this.nv - c[2]; c[5] = this.ni - c[4]; this.entries.push(c); }
  vert(x, y, z, n, u, v, tint, layer, crack, fract, ao) {
    const i = this.nv++, a = i * 3, b = i * 4, c = i * 2, { P, N, U, C, K } = this;
    P[a] = x; P[a + 1] = y; P[a + 2] = z; N[b] = n[0] * 127; N[b + 1] = n[1] * 127; N[b + 2] = n[2] * 127;
    const s = SC[layer]; U[c] = u * s; U[c + 1] = v * s; C[b] = tint[0]; C[b + 1] = tint[1]; C[b + 2] = tint[2]; C[b + 3] = layer; K[b] = crack; K[b + 1] = fract; K[b + 2] = ao;
    return i - this.base;
  }
  tri(a, b, c) { this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c; }
  take() {
    const out = { entries: Int32Array.from(this.entries.flat()), idx: this.idx.slice(0, this.ni) };
    for (const k in KV) out[k] = this[k].slice(0, this.nv * KV[k][1]);
    this.reset(); return out;
  }
}

const T = 0.5; // текстура повторяется каждые 2 м
function uvOf(n, x, y, z, grain, out) {
  const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
  let u, v, ga;
  if (ay >= ax && ay >= az) { u = x; v = z; ga = 2; } else if (ax >= az) { u = z; v = y; ga = 1; } else { u = x; v = y; ga = 1; }
  if (grain === ga) { const t = u; u = v; v = t; }
  out[0] = u * T; out[1] = v * T;
}
const _uv = [0, 0], _c = [0, 0, 0];
const WHITE = [255, 255, 255], RUST = [150, 92, 66];

export function meshPoly(w, p, c, tint0, grain, rough = 0, rnd = Math.random, tint2 = tint0) {
  const v = p.v, nv = v.length / 3;
  // какие вершины лежат на гранях разлома — чтобы провести трещины по лицевым граням
  const fr = [];
  for (const f of p.f) if (f.tag & F_FRACT) { const m = new Uint8Array(nv); for (const i of f.i) m[i] = 1; fr.push(m); }
  for (const f of p.f) {
    const id = f.i, n = id.length, N = f.n, layer = f.tag & 31, ao = f.tag & F_INSIDE ? 118 : 255, tint = f.tag & F_INSIDE ? tint2 : tint0;
    if (f.tag & F_FRACT) {
      const A = faceArea(v, id, _c);
      const cx = _c[0], cy = _c[1], cz = _c[2];
      if (rough > 0 && A > 0.004) {
        // неровный скол: смещённый центр + гранёные нормали
        const h = -rough * Math.sqrt(A) * (0.1 + 0.9 * rnd());
        const mx = cx + N[0] * h, my = cy + N[1] * h, mz = cz + N[2] * h;
        for (let k = 0; k < n; k++) {
          const a = id[k] * 3, b = id[(k + 1) % n] * 3;
          const ux = v[a] - mx, uy = v[a + 1] - my, uz = v[a + 2] - mz, wx = v[b] - mx, wy = v[b + 1] - my, wz = v[b + 2] - mz;
          let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1;
          const nn = [nx / l, ny / l, nz / l];
          uvOf(N, mx, my, mz, grain, _uv); const i0 = w.vert(mx - c[0], my - c[1], mz - c[2], nn, _uv[0], _uv[1], WHITE, layer, 255, 255, 235);
          uvOf(N, v[a], v[a + 1], v[a + 2], grain, _uv); const i1 = w.vert(v[a] - c[0], v[a + 1] - c[1], v[a + 2] - c[2], nn, _uv[0], _uv[1], WHITE, layer, 255, 255, 235);
          uvOf(N, v[b], v[b + 1], v[b + 2], grain, _uv); const i2 = w.vert(v[b] - c[0], v[b + 1] - c[1], v[b + 2] - c[2], nn, _uv[0], _uv[1], WHITE, layer, 255, 255, 235);
          w.tri(i0, i1, i2);
        }
        continue;
      }
      let first = -1;
      for (let k = 0; k < n; k++) {
        const a = id[k] * 3; uvOf(N, v[a], v[a + 1], v[a + 2], grain, _uv);
        const i = w.vert(v[a] - c[0], v[a + 1] - c[1], v[a + 2] - c[2], N, _uv[0], _uv[1], WHITE, layer, 255, 255, 235);
        if (first < 0) first = i; else if (k > 1) w.tri(first, i - 1, i);
      }
      continue;
    }
    let any = false; const cr = [];
    if (fr.length) for (let k = 0; k < n; k++) {
      const a = id[k], b = id[(k + 1) % n]; let e = false;
      for (const m of fr) if (m[a] && m[b]) { e = true; break; }
      cr.push(e); any ||= e;
    }
    if (!any) {
      let first = -1;
      for (let k = 0; k < n; k++) {
        const a = id[k] * 3; uvOf(N, v[a], v[a + 1], v[a + 2], grain, _uv);
        const i = w.vert(v[a] - c[0], v[a + 1] - c[1], v[a + 2] - c[2], N, _uv[0], _uv[1], tint, layer, 255, 0, ao);
        if (first < 0) first = i; else if (k > 1) w.tri(first, i - 1, i);
      }
      continue;
    }
    faceArea(v, id, _c); const cx = _c[0], cy = _c[1], cz = _c[2];
    for (let k = 0; k < n; k++) {
      const a = id[k] * 3, b = id[(k + 1) % n] * 3;
      let dc = 255, de = 255;
      if (cr[k]) {
        const ex = v[b] - v[a], ey = v[b + 1] - v[a + 1], ez = v[b + 2] - v[a + 2], l = Math.hypot(ex, ey, ez) || 1;
        const px = cx - v[a], py = cy - v[a + 1], pz = cz - v[a + 2], t = (px * ex + py * ey + pz * ez) / l;
        dc = Math.min(255, Math.sqrt(Math.max(0, px * px + py * py + pz * pz - t * t)) * 500); de = 0;
      }
      uvOf(N, cx, cy, cz, grain, _uv); const i0 = w.vert(cx - c[0], cy - c[1], cz - c[2], N, _uv[0], _uv[1], tint, layer, dc, 0, ao);
      uvOf(N, v[a], v[a + 1], v[a + 2], grain, _uv); const i1 = w.vert(v[a] - c[0], v[a + 1] - c[1], v[a + 2] - c[2], N, _uv[0], _uv[1], tint, layer, de, 0, ao);
      uvOf(N, v[b], v[b + 1], v[b + 2], grain, _uv); const i2 = w.vert(v[b] - c[0], v[b + 1] - c[1], v[b + 2] - c[2], N, _uv[0], _uv[1], tint, layer, de, 0, ao);
      w.tri(i0, i1, i2);
    }
  }
}

// Арматура: прутки торчат из граней разлома. Пока сосед на месте, они скрыты внутри него.
export function meshRebar(w, p, c, el, rnd) {
  const thin = el.thin, lo = el.lo, hi = el.hi; // габарит исходного элемента: пруток не должен выйти наружу
  const [a1, a2] = thin === 0 ? [1, 2] : thin === 1 ? [0, 2] : [0, 1];
  let budget = 7;
  for (const f of p.f) {
    if (!(f.tag & F_FRACT) || budget <= 0) continue;
    const dir = Math.abs(f.n[a1]) > Math.abs(f.n[a2]) ? a1 : a2;
    if (Math.abs(f.n[dir]) < 0.75) continue;
    const other = dir === a1 ? a2 : a1, sg = Math.sign(f.n[dir]);
    let mn = 1e9, mx = -1e9, tm = 0;
    for (const i of f.i) { const x = p.v[i * 3 + other]; mn = Math.min(mn, x); mx = Math.max(mx, x); tm += p.v[i * 3 + thin] / f.i.length; }
    const step = el.rebar;
    const maxLen = Math.min(0.75, 0.18 + (mx - mn) * 0.55);
    for (let s = Math.ceil((mn + 0.03) / step) * step; s < mx - 0.03 && budget > 0; s += step) {
      const t0 = lo[thin] + (hi[thin] - lo[thin]) * (rnd() < 0.5 ? 0.3 : 0.7);
      const q = [0, 0, 0]; q[other] = s; q[thin] = t0;
      // точка на грани: решаем n·x = d
      q[dir] = (f.d - f.n[other] * s - f.n[thin] * t0) / f.n[dir];
      let ok = true;
      for (const g of p.f) if (g !== f && g.n[0] * q[0] + g.n[1] * q[1] + g.n[2] * q[2] > g.d + 0.02) { ok = false; break; }
      if (!ok) continue;
      budget--;
      const room = sg > 0 ? hi[dir] - q[dir] : q[dir] - lo[dir];
      const len = Math.min(room - 0.03, maxLen * (0.35 + 0.65 * rnd()));
      if (len < 0.06) continue;
      bar(w, q, dir, sg, thin, other, len, Math.min(hi[thin] - t0, t0 - lo[thin]) * 0.8, c, rnd, el.barR || 0.011);
    }
  }
}
function bar(w, q, dir, sg, thin, other, len, bend, c, rnd, r) {
  const S = 3, bt = (rnd() - 0.5) * 2 * bend, bo = (rnd() - 0.5) * 0.35 * len; let prev = null;
  for (let s = 0; s <= S; s++) {
    const t = s / S, k = t * t, x = [q[0], q[1], q[2]];
    x[dir] += sg * (len * t - 0.05); x[thin] += bt * k; x[other] += bo * k;
    const ring = [];
    for (let m = 0; m < 3; m++) {
      const a = m * 2.0944, n = [0, 0, 0]; n[thin] = Math.cos(a); n[other] = Math.sin(a);
      ring.push(w.vert(x[0] + n[0] * r - c[0], x[1] + n[1] * r - c[1], x[2] + n[2] * r - c[2], n, (t * len + q[0]) * 2, a * 0.1, RUST, L.METAL, 255, 0, 235));
    }
    if (prev) for (let m = 0; m < 3; m++) {
      const m2 = (m + 1) % 3;
      // порядок обхода зависит от ориентации тройки (dir, thin, other)
      const right = ((thin - dir + 3) % 3 === 1 ? 1 : -1) * sg > 0;
      if (right) { w.tri(prev[m], prev[m2], ring[m2]); w.tri(prev[m], ring[m2], ring[m]); }
      else { w.tri(prev[m], ring[m2], prev[m2]); w.tri(prev[m], ring[m], ring[m2]); }
    }
    prev = ring;
  }
}

// Крона дерева: сотни листьев-ромбов, нормали — от центра кроны
export function meshLeaves(w, p, rnd) {
  const b = p.bb, hx = (b[3] - b[0]) / 2, hy = (b[4] - b[1]) / 2, hz = (b[5] - b[2]) / 2, blobs = [];
  for (let i = 0; i < 9; i++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 0.62, y = (rnd() - 0.45) * 1.1; blobs.push([Math.cos(a) * r * hx, y * hy * 0.8, Math.sin(a) * r * hz, 0.42 + rnd() * 0.22]); }
  const n = p.el.leaves;
  // ветви от ствола к сгусткам кроны
  for (const B of blobs) {
    const o = [0, -hy - 0.25, 0], e = [B[0], B[1], B[2]], d = e.map((k, i) => k - o[i]), l = Math.hypot(...d) || 1, D = d.map((k) => k / l), h = Math.hypot(D[0], D[2]) || 1, u = [D[2] / h, 0, -D[0] / h], v = [D[1] * u[2], D[2] * u[0] - D[0] * u[2], -D[1] * u[0]];
    const ring = (t, r) => { const bow = Math.sin(t * 3.14) * l * 0.1, out = []; for (let k = 0; k < 5; k++) { const a = k * 1.2566, c = Math.cos(a), q = Math.sin(a), N = [0, 1, 2].map((i) => u[i] * c + v[i] * q); out.push(w.vert(o[0] + d[0] * t + N[0] * r, o[1] + d[1] * t + bow + N[1] * r, o[2] + d[2] * t + N[2] * r, N, k * 0.1, t * l, [225, 215, 205], L.BARK, 255, 0, 200)); } return out; };
    let A = ring(0, 0.07); for (const [t, r] of [[0.35, 0.05], [0.7, 0.032], [1, 0.012]]) { const C = ring(t, r); for (let k = 0; k < 5; k++) { const j = (k + 1) % 5; w.tri(A[k], C[k], A[j]); w.tri(A[j], C[k], C[j]); w.tri(A[k], A[j], C[k]); w.tri(A[j], C[j], C[k]); } A = C; }
  }
  // листва — карточки с фотографией ветки (слой LEAVES), нормали от центра кроны
  for (let i = 0; i < n; i++) {
    const B = blobs[i % blobs.length], th = rnd() * 6.28, cz = rnd() * 1.7 - .7, s = Math.sqrt(1 - cz * cz), q = 0.35 + 0.65 * Math.sqrt(rnd()), nx = Math.cos(th) * s, ny = cz, nz = Math.sin(th) * s;
    const x = B[0] + nx * B[3] * hx * q, y = B[1] + ny * B[3] * hy * q, z = B[2] + nz * B[3] * hz * q, r = .42 + rnd() * .3;
    const a = rnd() * 6.28, t = (rnd() - .5) * 1.5, u = [Math.cos(a), 0, Math.sin(a)], v = [-Math.sin(a) * Math.sin(t), Math.cos(t), Math.cos(a) * Math.sin(t)], ro = rnd() * 6.28, cr = Math.cos(ro) * r, sr = Math.sin(ro) * r;
    const g = 0.7 + rnd() * 0.5, C = p.el.tint.map((k) => Math.min(255, k * g)), c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([e, f]) => { const p1 = e * cr - f * sr, p2 = e * sr + f * cr, X = x + u[0] * p1 + v[0] * p2, Y = y + v[1] * p2, Z = z + u[2] * p1 + v[2] * p2, N = [X / hx, Y / hy + .35, Z / hz], l = Math.hypot(...N) || 1, o = Math.hypot(X / hx, Y / hy, Z / hz); return w.vert(X, Y, Z, N.map((k) => k / l), e * .5 + .5, f * .5 + .5, C, L.LEAVES, 255, 0, Math.min(255, 95 + 150 * o + 25 * Y / hy)); });
    w.tri(c[0], c[1], c[2]); w.tri(c[0], c[2], c[3]); w.tri(c[0], c[2], c[1]); w.tri(c[0], c[3], c[2]);
  }
}
