// Кишки: верёвка из 30 точек симуляции рисуется гладкой влажной трубкой с перетяжками.
import * as THREE from 'three';
const N = 30, SUB = 4, RINGS = (N - 1) * SUB + 1, K = 9, V = RINGS * K;
export class Guts {
  constructor(scene) {
    this.scene = scene; this.map = new Map(); this.on = true; const I = []; for (let i = 0; i < RINGS - 1; i++) for (let k = 0; k < K; k++) { const a = i * K + k, b = i * K + (k + 1) % K; I.push(a, a + K, b, b, a + K, b + K); } this.ix = new THREE.BufferAttribute(new Uint16Array(I), 1);
    this.mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .36, vertexColors: true, envMapIntensity: .55, side: THREE.DoubleSide });
  }
  make(id) {
    const g = new THREE.BufferGeometry(), at = (n) => { const a = new THREE.BufferAttribute(new Float32Array(V * 3), 3); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }, e = { id, g, P: at('position'), N: at('normal'), a: null, b: null, live: 2, r: new Float32Array(RINGS) }, C = new Float32Array(V * 3), s = id * 7.3; g.setIndex(this.ix); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    for (let i = 0; i < RINGS; i++) { const t = i / SUB, lump = Math.abs(Math.sin(t * 2.35 + s + .6 * Math.sin(t * .7 + s))); e.r[i] = .0128 + .0042 * lump + .0012 * Math.sin(t * 5.1 + s); for (let k = 0; k < K; k++) { const a = k / K * 6.283, v = .5 + .5 * Math.sin(t * 1.9 + Math.sin(a + s) * 1.6 + s), bl = Math.max(0, Math.sin(t * .83 + a * .5 + s * 2)) ** 3 * .8, q = (1 - .45 * (1 - lump)), L = [[.46, .115, .08], [.33, .05, .04], [.10, .005, .004]]; for (let c = 0; c < 3; c++) C[(i * K + k) * 3 + c] = ((L[0][c] * v + L[1][c] * (1 - v)) * (1 - bl) + L[2][c] * bl) * q; } }
    g.setAttribute('color', new THREE.BufferAttribute(C, 3)); e.m = new THREE.Mesh(g, this.mat); e.m.frustumCulled = false; e.m.receiveShadow = true; this.scene.add(e.m); this.map.set(id, e); return e;
  }
  snap(o, m) {
    const seen = new Set(); if (o) for (let i = 0; i < o.length; i += N * 3 + 1) { const id = o[i], p = o.slice(i + 1, i + 1 + N * 3); let e = this.map.get(id); if (!e) { e = this.make(id); e.a = p.slice(); e.b = p; } else { for (let k = 0; k < p.length; k++) e.a[k] += (e.b[k] - e.a[k]) * m; e.b = p; } e.live = 3; seen.add(id); }
    for (const e of this.map.values()) if (!seen.has(e.id) && e.live > 0) { e.a.set(e.b); e.live--; }
  }
  update(m) {
    const T = [0, 0, 0], U = [0, 1, 0], W = [0, 0, 0]; for (const e of this.map.values()) { e.m.visible = this.on; if (!e.live || !this.on) continue; const { a, b, P, N: Nn } = e, at = (i, k) => { i = Math.min(N - 1, Math.max(0, i)) * 3 + k; return a[i] + (b[i] - a[i]) * m; }; U[0] = .1; U[1] = 1; U[2] = .2;
      for (let r = 0; r < RINGS; r++) { const i = Math.min(N - 2, r / SUB | 0), t = r / SUB - i, t2 = t * t, t3 = t2 * t, c = [0, 0, 0]; for (let k = 0; k < 3; k++) { const p0 = at(i - 1, k), p1 = at(i, k), p2 = at(i + 1, k), p3 = at(i + 2, k); c[k] = .5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3); T[k] = (p2 - p0) + 2 * (2 * p0 - 5 * p1 + 4 * p2 - p3) * t + 3 * (3 * p1 - p0 - 3 * p2 + p3) * t2; }
        const l = Math.hypot(...T) || 1; for (let k = 0; k < 3; k++) T[k] /= l; const d = U[0] * T[0] + U[1] * T[1] + U[2] * T[2]; for (let k = 0; k < 3; k++) U[k] -= T[k] * d; const u = Math.hypot(...U); if (u < 1e-3) { U[0] = T[1]; U[1] = -T[0]; U[2] = .01; } else for (let k = 0; k < 3; k++) U[k] /= u; W[0] = T[1] * U[2] - T[2] * U[1]; W[1] = T[2] * U[0] - T[0] * U[2]; W[2] = T[0] * U[1] - T[1] * U[0];
        for (let k = 0; k < K; k++) { const an = k / K * 6.283, x = Math.cos(an), y = Math.sin(an), o = (r * K + k) * 3; for (let q = 0; q < 3; q++) { const n = U[q] * x + W[q] * y; Nn.array[o + q] = n; P.array[o + q] = c[q] + n * e.r[r]; } } }
      P.needsUpdate = Nn.needsUpdate = true; }
  }
  del(id) { const e = this.map.get(id); if (!e) return; this.scene.remove(e.m); e.g.dispose(); this.map.delete(id); }
  clear() { for (const id of [...this.map.keys()]) this.del(id); }
}
