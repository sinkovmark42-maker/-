// Выпуклые многогранники и фрактура Вороного.
// poly = { v:[x,y,z,...], f:[{n:[x,y,z], d, i:[индексы вершин CCW снаружи], tag, nb}] }
import { F_FRACT } from '../shared/util.js';

const EPS = 1e-5;

function faceFrom(v, idx, tag) {
  // нормаль по Ньюэллу: устойчива и для многоугольников
  let nx = 0, ny = 0, nz = 0, cx = 0, cy = 0, cz = 0;
  const n = idx.length;
  for (let k = 0; k < n; k++) {
    const a = idx[k] * 3, b = idx[(k + 1) % n] * 3;
    nx += (v[a + 1] - v[b + 1]) * (v[a + 2] + v[b + 2]);
    ny += (v[a + 2] - v[b + 2]) * (v[a] + v[b]);
    nz += (v[a] - v[b]) * (v[a + 1] + v[b + 1]);
    cx += v[a]; cy += v[a + 1]; cz += v[a + 2];
  }
  const l = Math.hypot(nx, ny, nz) || 1;
  nx /= l; ny /= l; nz /= l;
  return { n: [nx, ny, nz], d: (nx * cx + ny * cy + nz * cz) / n, i: idx, tag, nb: -1 };
}

// tags: [-x,+x,-y,+y,-z,+z]
export function box(x0, y0, z0, x1, y1, z1, tags) {
  const v = [x0,y0,z0, x1,y0,z0, x1,y1,z0, x0,y1,z0, x0,y0,z1, x1,y0,z1, x1,y1,z1, x0,y1,z1];
  const t = typeof tags === 'number' ? [tags, tags, tags, tags, tags, tags] : tags;
  const q = [[0,4,7,3],[1,2,6,5],[0,1,5,4],[3,7,6,2],[0,3,2,1],[4,5,6,7]];
  return { v, f: q.map((i, k) => faceFrom(v, i, t[k])) };
}

// Призма: выпуклый контур pts [[a,b],...] в плоскости, перпендикулярной axis, вытянутый от lo до hi.
// tags: {lo, hi, side(k)|number}; taper: масштаб верхнего основания
export function prism(pts, axis, lo, hi, tags, taper = 1) {
  const n = pts.length, v = [];
  const A = axis === 0 ? [1, 2] : axis === 1 ? [2, 0] : [0, 1]; // правая тройка
  let area = 0, ca = 0, cb = 0;
  for (let k = 0; k < n; k++) {
    const p = pts[k], q = pts[(k + 1) % n];
    area += p[0] * q[1] - q[0] * p[1]; ca += p[0] / n; cb += p[1] / n;
  }
  const P = area > 0 ? pts : pts.slice().reverse();
  for (let s = 0; s < 2; s++) for (const p of P) {
    const w = [0, 0, 0], t = s ? taper : 1;
    w[axis] = s ? hi : lo; w[A[0]] = ca + (p[0] - ca) * t; w[A[1]] = cb + (p[1] - cb) * t;
    v.push(w[0], w[1], w[2]);
  }
  const f = [];
  const lo_ = [], hi_ = [];
  for (let k = 0; k < n; k++) { lo_.push(n - 1 - k); hi_.push(n + k); }
  const side = typeof tags === 'number' ? () => tags : typeof tags.side === 'function' ? tags.side : () => tags.side;
  f.push(faceFrom(v, lo_, typeof tags === 'number' ? tags : tags.lo));
  f.push(faceFrom(v, hi_, typeof tags === 'number' ? tags : tags.hi));
  for (let k = 0; k < n; k++) {
    const m = (k + 1) % n;
    const fc = faceFrom(v, [k, m, n + m, n + k], 0);
    fc.tag = side(area > 0 ? k : (n - 2 - k + n) % n, fc.n);
    f.push(fc);
  }
  return { v, f };
}

const _dist = new Float64Array(512);
// Оставляет полупространство n·x <= d. Возвращает poly (тот же, если не задет), либо null.
export function clip(p, nx, ny, nz, d, tag, nb) {
  const v = p.v, nv = v.length / 3;
  let out = 0, inn = 0;
  for (let i = 0; i < nv; i++) {
    let s = nx * v[i * 3] + ny * v[i * 3 + 1] + nz * v[i * 3 + 2] - d;
    if (s > EPS) out++; else if (s < -EPS) inn++; else s = 0;
    _dist[i] = s;
  }
  if (!out) return p;
  if (!inn) return null;
  const V = [], map = new Int32Array(nv).fill(-1), cap = [], cut = new Map();
  const keep = (i) => {
    if (map[i] < 0) {
      map[i] = V.length / 3; V.push(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]);
      if (_dist[i] === 0) cap.push(map[i]);
    }
    return map[i];
  };
  const edge = (a, b) => {
    const key = a < b ? a * 1024 + b : b * 1024 + a;
    let r = cut.get(key);
    if (r === undefined) {
      if (a > b) { const t = a; a = b; b = t; }
      const t = _dist[a] / (_dist[a] - _dist[b]);
      r = V.length / 3;
      V.push(v[a * 3] + (v[b * 3] - v[a * 3]) * t, v[a * 3 + 1] + (v[b * 3 + 1] - v[a * 3 + 1]) * t, v[a * 3 + 2] + (v[b * 3 + 2] - v[a * 3 + 2]) * t);
      cut.set(key, r); cap.push(r);
    }
    return r;
  };
  const F = [];
  for (const f of p.f) {
    const id = f.i, n = id.length, o = [];
    for (let k = 0; k < n; k++) {
      const a = id[k], b = id[(k + 1) % n], sa = _dist[a], sb = _dist[b];
      if (sa <= 0) o.push(keep(a));
      if ((sa < 0 && sb > 0) || (sa > 0 && sb < 0)) o.push(edge(a, b));
    }
    if (o.length >= 3) F.push({ n: f.n, d: f.d, i: o, tag: f.tag, nb: f.nb });
  }
  if (cap.length >= 3) {
    // точки сечения — вершины выпуклого многоугольника: сортируем по углу
    let cx = 0, cy = 0, cz = 0; const m = cap.length;
    for (const i of cap) { cx += V[i * 3]; cy += V[i * 3 + 1]; cz += V[i * 3 + 2]; }
    cx /= m; cy /= m; cz /= m;
    let ux, uy, uz;
    if (Math.abs(nx) < 0.6) { ux = 0; uy = nz; uz = -ny; } else { ux = -nz; uy = 0; uz = nx; }
    const l = Math.hypot(ux, uy, uz); ux /= l; uy /= l; uz /= l;
    const wx = ny * uz - nz * uy, wy = nz * ux - nx * uz, wz = nx * uy - ny * ux;
    const ang = cap.map((i) => {
      const x = V[i * 3] - cx, y = V[i * 3 + 1] - cy, z = V[i * 3 + 2] - cz;
      return [Math.atan2(x * wx + y * wy + z * wz, x * ux + y * uy + z * uz), i];
    }).sort((a, b) => a[0] - b[0]);
    F.push({ n: [nx, ny, nz], d, i: ang.map((a) => a[1]), tag, nb });
  }
  if (F.length < 4) return null;
  return { v: V, f: F };
}

// Ячейки Вороного внутри poly. seeds: [[x,y,z],...]; s — анизотропия (дерево колется вдоль волокон)
export function voronoi(p, seeds, tag, s = null) {
  const sx = s ? s[0] : 1, sy = s ? s[1] : 1, sz = s ? s[2] : 1;
  const n = seeds.length, cells = [];
  const base = { v: p.v, f: p.f.map((f) => ({ n: f.n, d: f.d, i: f.i, tag: f.tag, nb: -1 })) };
  const ord = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = seeds[i], ax = a[0] * sx, ay = a[1] * sy, az = a[2] * sz;
    for (let j = 0; j < n; j++) {
      const b = seeds[j], dx = b[0] * sx - ax, dy = b[1] * sy - ay, dz = b[2] * sz - az;
      ord[j] = [dx * dx + dy * dy + dz * dz, j];
    }
    const o = ord.slice().sort((x, y) => x[0] - y[0]);
    let c = base, r2 = -1;
    for (const [d2, j] of o) {
      if (j === i || d2 < 1e-8) continue;
      if (r2 < 0) {
        r2 = 0;
        for (let k = 0; k < c.v.length; k += 3) {
          const x = c.v[k] * sx - ax, y = c.v[k + 1] * sy - ay, z = c.v[k + 2] * sz - az;
          r2 = Math.max(r2, x * x + y * y + z * z);
        }
      }
      if (d2 > 4 * r2) break; // дальние зёрна ячейку уже не заденут
      const b = seeds[j];
      let nx = (b[0] - a[0]) * sx * sx, ny = (b[1] - a[1]) * sy * sy, nz = (b[2] - a[2]) * sz * sz;
      const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      const d = nx * (a[0] + b[0]) / 2 + ny * (a[1] + b[1]) / 2 + nz * (a[2] + b[2]) / 2;
      const q = clip(c, nx, ny, nz, d, tag | F_FRACT, j);
      if (!q) { c = null; break; }
      if (q !== c) { c = q; r2 = -1; }
    }
    cells.push(c);
  }
  return cells;
}

export function massProps(p) { // {vol, c}
  const v = p.v; let V = 0, cx = 0, cy = 0, cz = 0;
  const ox = v[0], oy = v[1], oz = v[2];
  for (const f of p.f) {
    const i = f.i, a = i[0] * 3, ax = v[a] - ox, ay = v[a + 1] - oy, az = v[a + 2] - oz;
    for (let k = 1; k < i.length - 1; k++) {
      const b = i[k] * 3, c = i[k + 1] * 3;
      const bx = v[b] - ox, by = v[b + 1] - oy, bz = v[b + 2] - oz, dx = v[c] - ox, dy = v[c + 1] - oy, dz = v[c + 2] - oz;
      const t = ax * (by * dz - bz * dy) + ay * (bz * dx - bx * dz) + az * (bx * dy - by * dx);
      V += t; cx += t * (ax + bx + dx); cy += t * (ay + by + dy); cz += t * (az + bz + dz);
    }
  }
  if (Math.abs(V) < 1e-12) return { vol: 0, c: [ox, oy, oz] };
  return { vol: V / 6, c: [ox + cx / (4 * V), oy + cy / (4 * V), oz + cz / (4 * V)] };
}

export function aabb(p) {
  const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], v = p.v;
  for (let i = 0; i < v.length; i += 3) for (let k = 0; k < 3; k++) {
    const x = v[i + k]; if (x < b[k]) b[k] = x; if (x > b[k + 3]) b[k + 3] = x;
  }
  return b;
}

export function inside(p, x, y, z, m = 0) {
  for (const f of p.f) if (f.n[0] * x + f.n[1] * y + f.n[2] * z > f.d - m) return false;
  return true;
}

export function faceArea(v, idx, out) {
  const a = idx[0] * 3; let sx = 0, A = 0, cx = 0, cy = 0, cz = 0;
  for (let k = 1; k < idx.length - 1; k++) {
    const b = idx[k] * 3, c = idx[k + 1] * 3;
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2];
    const wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    const t = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2;
    A += t; cx += t * (v[a] + v[b] + v[c]) / 3; cy += t * (v[a + 1] + v[b + 1] + v[c + 1]) / 3; cz += t * (v[a + 2] + v[b + 2] + v[c + 2]) / 3;
  }
  if (out && A > 0) { out[0] = cx / A; out[1] = cy / A; out[2] = cz / A; }
  return A;
}

// Реальная площадь соприкосновения двух многогранников (сумма пересечений копланарных граней)
export function contact(A, B, gap = 0.012) {
  let best = null, sum = 0, cx = 0, cy = 0, cz = 0, parts = null;
  for (const f of A.f) for (const g of B.f) {
    if (f.n[0] * g.n[0] + f.n[1] * g.n[1] + f.n[2] * g.n[2] > -0.995) continue;
    if (Math.abs(f.d + g.d) > gap) continue;
    let poly = [];
    for (const i of f.i) poly.push(A.v[i * 3], A.v[i * 3 + 1], A.v[i * 3 + 2]);
    const n = g.n, m = g.i.length;
    for (let k = 0; k < m && poly.length >= 9; k++) {
      const a = g.i[k] * 3, b = g.i[(k + 1) % m] * 3;
      const ex = B.v[b] - B.v[a], ey = B.v[b + 1] - B.v[a + 1], ez = B.v[b + 2] - B.v[a + 2];
      const px = ey * n[2] - ez * n[1], py = ez * n[0] - ex * n[2], pz = ex * n[1] - ey * n[0];
      const pd = px * B.v[a] + py * B.v[a + 1] + pz * B.v[a + 2];
      const o = [], N = poly.length;
      for (let q = 0; q < N; q += 3) {
        const r = (q + 3) % N;
        const s = px * poly[q] + py * poly[q + 1] + pz * poly[q + 2] - pd, t = px * poly[r] + py * poly[r + 1] + pz * poly[r + 2] - pd;
        if (s <= 0) o.push(poly[q], poly[q + 1], poly[q + 2]);
        if ((s < 0 && t > 0) || (s > 0 && t < 0)) {
          const w = s / (s - t);
          o.push(poly[q] + (poly[r] - poly[q]) * w, poly[q + 1] + (poly[r + 1] - poly[q + 1]) * w, poly[q + 2] + (poly[r + 2] - poly[q + 2]) * w);
        }
      }
      poly = o;
    }
    if (poly.length < 9) continue;
    const idx = []; for (let q = 0; q < poly.length / 3; q++) idx.push(q);
    const c = [0, 0, 0], a = faceArea(poly, idx, c);
    if (a < 1e-5) continue;
    sum += a; cx += c[0] * a; cy += c[1] * a; cz += c[2] * a;
    if (!best || a > best.a) best = { a, n: f.n };
    (parts ||= []).push([poly, idx]);
  }
  return best ? { area: sum, c: [cx / sum, cy / sum, cz / sum], n: best.n, parts } : null;
}
