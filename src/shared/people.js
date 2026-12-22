// Скелет и анимации людей: общий код для симуляции и рендера.
export const NB = 20, SLOTS = 28, CUT0 = 20; // 20 костей + 8 ячеек под отрезанные части
export const B = { pelvis: 0, spine1: 1, spine2: 2, spine3: 3, neck: 4, head: 5, clavL: 6, upL: 7, foL: 8, haL: 9, clavR: 10, upR: 11, foR: 12, haR: 13, thL: 14, caL: 15, ftL: 16, thR: 17, caR: 18, ftR: 19 };
export const PARENT = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 3, 10, 11, 12, 0, 14, 15, 0, 17, 18];
export const isBelow = (b, a) => { while (b >= 0) { if (b === a) return true; b = PARENT[b]; } return false; }; // b — потомок a или сам a
// Тела тряпичной куклы: главная кость, прочие кости, родитель, отрезок (кость, доля) → (кость, доля), радиус, масса
export const PARTS = [
  { n: 'pelvis', b: 0, more: [1], up: -1, r: .135, m: 16 }, { n: 'chest', b: 2, more: [3, 6, 10], up: 0, r: .15, m: 26 }, { n: 'head', b: 4, more: [5], up: 1, r: .098, m: 6 },
  { n: 'armL', b: 7, more: [], up: 1, r: .05, m: 2.6 }, { n: 'foreL', b: 8, more: [9], up: 3, r: .042, m: 2 }, { n: 'armR', b: 11, more: [], up: 1, r: .05, m: 2.6 }, { n: 'foreR', b: 12, more: [13], up: 5, r: .042, m: 2 },
  { n: 'thighL', b: 14, more: [], up: 0, r: .08, m: 9 }, { n: 'shinL', b: 15, more: [16], up: 7, r: .055, m: 5 }, { n: 'thighR', b: 17, more: [], up: 0, r: .08, m: 9 }, { n: 'shinR', b: 18, more: [19], up: 9, r: .055, m: 5 }];
export const PART_OF = new Array(NB); PARTS.forEach((p, i) => [p.b, ...p.more].forEach((b) => { PART_OF[b] = i; }));

export const qmul = (o, a, ai, b, bi) => { const ax = a[ai], ay = a[ai + 1], az = a[ai + 2], aw = a[ai + 3], bx = b[bi], by = b[bi + 1], bz = b[bi + 2], bw = b[bi + 3]; o[0] = aw * bx + ax * bw + ay * bz - az * by; o[1] = aw * by - ax * bz + ay * bw + az * bx; o[2] = aw * bz + ax * by - ay * bx + az * bw; o[3] = aw * bw - ax * bx - ay * by - az * bz; return o; };
export const qr = (q, i, v) => { const x = q[i], y = q[i + 1], z = q[i + 2], w = q[i + 3], tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; };
export const qri = (q, i, v) => qr([-q[i], -q[i + 1], -q[i + 2], q[i + 3]], 0, v);
const arc = (a, b) => { const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2], q = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], 1 + d], l = Math.hypot(...q) || 1; return q.map((x) => x / l); };
const nrm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); }, lp = (a, b, t) => a.map((x, k) => x + (b[k] - x) * t);

export class People {
  constructor(json, bin) {
    this.list = json.people; this.anim = json.anim; this.bin = bin; const A = json.anim; let n = 0; for (const k in A.clips) n = Math.max(n, A.clips[k].o + A.clips[k].n);
    this.fr = new Int16Array(bin, A.o, n * A.stride); this.st = A.stride;
    for (const p of this.list) { // поворот исходной позы (руки вниз) к позе анимаций (руки в стороны)
      p.al = new Float32Array(NB * 4); for (let b = 0; b < NB; b++) { const q = [7, 8, 9, 11, 12, 13, 14, 15, 17, 18].includes(b) ? arc(nrm(p.E[b].map((x, k) => x - p.J[b][k])), A.dir[b]) : [0, 0, 0, 1]; p.al.set(q, b * 4); }
      p.hip = p.J[0][1]; p.seg = this.segs(p);
      p.main = PARTS.map((q, i) => { const s = p.seg.filter((e) => e.part === i)[0]; return s; });
    }
  }
  segs(p) { // отрезки-капсулы в исходной позе; кость задаёт, вместе с чем отрезок движется
    const J = p.J, E = p.E, s = [], w = (p.f ? .9 : 1) * (p.s || 1), add = (part, b, a, c, r) => s.push({ part, b, a, c, r: r * w });
    add(0, 0, [J[14][0] * .75, J[0][1] - .02, J[0][2]], [J[17][0] * .75, J[0][1] - .02, J[0][2]], .125); add(1, 2, J[2], lp(J[2], J[4], .85), .15); add(1, 3, lp(J[7], J[11], .12), lp(J[11], J[7], .12), .085);
    add(2, 5, [J[5][0], J[5][1] + .05, J[5][2] + .025], [J[5][0], p.h - .1, J[5][2] + .015], .095); add(2, 4, J[4], J[5], .058);
    for (const [q, u, f, h] of [[3, 7, 8, 9], [5, 11, 12, 13]]) { add(q, u, J[u], E[u], .05); add(q + 1, f, J[f], E[f], .042); add(q + 1, h, J[h], lp(J[h], E[h], 1.7), .035); }
    for (const [q, t, c, f] of [[7, 14, 15, 16], [9, 17, 18, 19]]) { add(q, t, J[t], E[t], .08); add(q + 1, c, J[c], E[c], .055); add(q + 1, f, [J[f][0], .05, J[f][2] - .03], [E[f][0], .045, E[f][2] + .06], .045); }
    return s;
  }
  // поза: повороты костей (относительно исходной позы) и смещение таза. t — секунды, w — вес второго клипа
  sample(out, clip, t, loop = true) {
    const c = this.anim.clips[clip], n = c.n, S = this.st, F = this.fr; let f = t / c.d * n; f = loop ? ((f % n) + n) % n : Math.min(n - 1.001, Math.max(0, f)); const i = Math.floor(f), u = f - i, a = (c.o + i) * S, b = (c.o + (loop ? (i + 1) % n : Math.min(n - 1, i + 1))) * S, K = 2 / 32767;
    for (let k = 0; k < NB; k++) { const x = a + k * 4, y = b + k * 4, s = F[x] * F[y] + F[x + 1] * F[y + 1] + F[x + 2] * F[y + 2] + F[x + 3] * F[y + 3] < 0 ? -u : u; for (let e = 0; e < 4; e++) out[k * 4 + e] = (F[x + e] * (1 - u) + F[y + e] * s) * K; }
    for (let e = 0; e < 3; e++) out[NB * 4 + e] = (F[a + NB * 4 + e] * (1 - u) + F[b + NB * 4 + e] * u) * K;
    return out;
  }
  static blend(a, b, w, from = 0, to = NB) { for (let k = from; k < to; k++) { const i = k * 4, s = a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3] < 0 ? -w : w; for (let e = 0; e < 4; e++) a[i + e] = a[i + e] * (1 - w) + b[i + e] * s; } if (!from) for (let e = 0; e < 3; e++) a[NB * 4 + e] += (b[NB * 4 + e] - a[NB * 4 + e]) * w; return a; }
  // мировые преобразования костей: X[слот*7] = сустав (3) + поворот (4)
  world(X, p, S, pos, yaw, act) { // act 2 — часть отрезана, её двигает физика
    const qy = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], q = [0, 0, 0, 0], t = [0, 0, 0, 0], g = new Float32Array(4);
    for (let b = 0; b < NB; b++) {
      if (act && act[b] === 2) continue; const i = b * 4, l = Math.hypot(S[i], S[i + 1], S[i + 2], S[i + 3]) || 1; for (let e = 0; e < 4; e++) g[e] = S[i + e] / l; qmul(t, g, 0, p.al, i); qmul(q, qy, 0, t, 0); const o = b * 7; let P;
      if (!b) { const h = qr(qy, 0, [p.J[0][0] + S[80] * p.hip, p.J[0][1] + S[81] * p.hip, p.J[0][2] + S[82] * p.hip]); P = [pos[0] + h[0], pos[1] + h[1], pos[2] + h[2]]; }
      else { const a = PARENT[b], A = p.J[a], C = p.J[b], v = qr(X, a * 7 + 3, [C[0] - A[0], C[1] - A[1], C[2] - A[2]]); P = [X[a * 7] + v[0], X[a * 7 + 1] + v[1], X[a * 7 + 2] + v[2]]; }
      X[o] = P[0]; X[o + 1] = P[1]; X[o + 2] = P[2]; X[o + 3] = q[0]; X[o + 4] = q[1]; X[o + 5] = q[2]; X[o + 6] = q[3];
    }
    return X;
  }
  toWorld(p, X, slot, bone, v) { const J = p.J[bone], r = qr(X, slot * 7 + 3, [v[0] - J[0], v[1] - J[1], v[2] - J[2]]); return [r[0] + X[slot * 7], r[1] + X[slot * 7 + 1], r[2] + X[slot * 7 + 2]]; }
  toBind(p, X, slot, bone, v) { const J = p.J[bone], o = slot * 7, r = qri(X, o + 3, [v[0] - X[o], v[1] - X[o + 1], v[2] - X[o + 2]]); return [r[0] + J[0], r[1] + J[1], r[2] + J[2]]; }
}
