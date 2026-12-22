// Поле высот земли. Одинаково считается в воркере (коллайдеры) и в рендере (сетка). Рельеф карты (b, шаг 1 м) + воронки (h, шаг 0,25 м).
export const GSIZE = 440, GRES = 0.25, GN = GSIZE / GRES + 1, TILE = 10, TN = GSIZE / TILE, TC = TILE / GRES, BN = GSIZE + 1, HALF = GSIZE / 2;
export const makeField = (base) => { const b = new Float32Array(BN * BN), hilly = new Uint8Array(TN * TN); if (base) for (let j = 0; j < BN; j++) for (let i = 0; i < BN; i++) { const v = b[j * BN + i] = base(i - HALF, j - HALF); if (v) for (const di of [0, -1]) for (const dj of [0, -1]) { const ti = Math.floor((i + di) / TILE), tj = Math.floor((j + dj) / TILE); if (ti >= 0 && tj >= 0 && ti < TN && tj < TN) hilly[tj * TN + ti] = 1; } } return { h: new Float32Array(GN * GN), burn: new Float32Array(GN * GN), b, hilly }; };
export const baseAt = (f, x, z) => { const u = Math.min(BN - 1.001, Math.max(0, x + HALF)), v = Math.min(BN - 1.001, Math.max(0, z + HALF)), i = Math.floor(u), j = Math.floor(v), a = u - i, c = v - j, b = f.b, k = j * BN + i; return (b[k] * (1 - a) + b[k + 1] * a) * (1 - c) + (b[k + BN] * (1 - a) + b[k + BN + 1] * a) * c; };
export const digAt = (f, x, z) => { // только воронки
  const u = (x + HALF) / GRES, v = (z + HALF) / GRES, i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= GN - 1 || j >= GN - 1) return 0;
  const a = u - i, b = v - j, h = f.h, k = j * GN + i;
  return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + GN] * (1 - a) + h[k + GN + 1] * a) * b;
};
export const depthAt = (f, x, z) => digAt(f, x, z) + baseAt(f, x, z);
const hash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
export function noise2(x, y) {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}
// Воронка: чаша с рваным краем и валом. Возвращает список затронутых тайлов.
export function crater(f, x, z, R, depth) {
  const M = R * 2.6, tiles = new Set(), i0 = Math.max(1, Math.floor((x - M + GSIZE / 2) / GRES)), i1 = Math.min(GN - 2, Math.ceil((x + M + GSIZE / 2) / GRES));
  const j0 = Math.max(1, Math.floor((z - M + GSIZE / 2) / GRES)), j1 = Math.min(GN - 2, Math.ceil((z + M + GSIZE / 2) / GRES));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const wx = i * GRES - GSIZE / 2, wz = j * GRES - GSIZE / 2, dx = wx - x, dz = wz - z;
    const a = Math.atan2(dz, dx), q = R * (0.85 + 0.3 * noise2(Math.cos(a) * 2 + x, Math.sin(a) * 2 + z)), d = Math.hypot(dx, dz) / q, k = j * GN + i;
    const n = noise2(wx * 2.3, wz * 2.3) - 0.5;
    if (d < 1) { f.h[k] = Math.max(-3, f.h[k] - depth * (1 - d * d) * (0.85 + 0.5 * n)); }
    else if (d < 1.7) { const t = (d - 1) / 0.7; f.h[k] = Math.min(0.35, f.h[k] + 0.13 * depth * Math.sin(Math.PI * t) * (0.7 + n)); }
    if (d < 2.6) f.burn[k] = Math.min(1, f.burn[k] + Math.max(0, 1 - d / 2.6) * (0.9 + n * 0.8));
    if (d < 2.6) for (const di of [0, -1]) for (const dj of [0, -1]) { const ti = Math.floor((i + di) / TC), tj = Math.floor((j + dj) / TC); if (ti >= 0 && tj >= 0 && ti < TN && tj < TN) tiles.add(tj * TN + ti); }
  }
  return [...tiles];
}
