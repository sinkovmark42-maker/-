// Карты: дороги, кварталы, рельеф, вода и список зданий. Общие данные для симуляции и рендера.
import { noise2, HALF } from './ground.js';
import { makeRng } from './util.js';
const S = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const out = (r, x, z) => Math.hypot(Math.max(r[0] - x, 0, x - r[1]), Math.max(r[2] - z, 0, z - r[3])); // расстояние до прямоугольника
const hills = (x, z, amp, seed) => amp * (.25 + 1.1 * noise2(x * .017 + seed, z * .017 + seed * 2) + .35 * noise2(x * .06, z * .06 + seed));
// v: дороги вдоль z [x, z0, z1]; h: дороги вдоль x [z, x0, x1]
const city = {
  name: 'Город', v: [[-64, -96, 96], [0, -96, 96], [64, -96, 96]], h: [[-50, -112, 112], [0, -219, 219], [50, -112, 112]], cities: [[-112, 112, -96, 96]], spawn: [0, 1.1, 9.5], look: [0, 7, 0, 58], water: null,
  base(x, z) { const d = out([-122, 122, -106, 106], x, z); if (d <= 0) return 0; const v = S((Math.abs(z) - 9) / 26); return S(d / 55) * hills(x, z, 13, 3) * v; },
  build: [
    ['highrise', -18, -17.5], ['office', 19.5, -17.5], ['brickHouse', 17, 15.5, { front: -1 }], ['panelHouse', -19.5, 15.8], ['shop', 41, -15.5], ['woodHouse', -42, 14.8], ['construction', 40, 15.2],
    ['panelHouse', 22, -64.5], ['brickHouse', -18, -65, { floors: 5, tint: [255, 226, 190] }], ['woodHouse', -44, -64, { tint: [222, 206, 168] }], ['shop', 46, -64], ['school', -24, 66], ['brickHouse', 20, 65, { front: -1, floors: 3, tint: [240, 214, 204] }], ['woodHouse', 43, 64, { tint: [186, 204, 178] }],
    ['warehouse', -90, -18], ['brickHouse', -86, 17, { front: -1 }], ['gasStation', -86, -66], ['warehouse', 90, 18, { tint: [120, 150, 170] }], ['panelHouse', 88, -17], ['waterTower', 90, -70], ['woodHouse', 88, 64], ['shop', -46, 66]],
};
// Война: два одинаковых по силе города через реку
const mir = (cx, s) => [
  ['highrise', cx - 12 * s, -17.5], ['office', cx + 11.5 * s, -17.5], ['panelHouse', cx - 11.2 * s, 16.4], ['brickHouse', cx + 12.5 * s, 16.4, { front: -1 }],
  ['shop', cx - 48 * s, -16], ['woodHouse', cx - 47 * s, 15.6], ['warehouse', cx + 50 * s, -18, s > 0 ? { tint: [150, 132, 104] } : {}], ['brickHouse', cx + 48 * s, 16, { front: -1, floors: 3, tint: [255, 226, 196] }],
  ['school', cx, -66], ['woodHouse', cx - 47 * s, -64, { tint: [222, 206, 168] }], ['waterTower', cx + 48 * s, -64], ['gasStation', cx - 48 * s, 64], ['brickHouse', cx + 1, 65, { front: -1, floors: 4, tint: [240, 214, 204] }], ['bunker', cx + 47 * s, 64]];
const CX = 132, cr = (c) => [c - 62, c + 62, -78, 78], war = {
  name: 'Два города', v: [[-CX - 30, -78, 78], [-CX + 30, -78, 78], [CX - 30, -78, 78], [CX + 30, -78, 78]], h: [[0, -219, 219], [-50, -CX - 62, -CX + 62], [50, -CX - 62, -CX + 62], [-50, CX - 62, CX + 62], [50, CX - 62, CX + 62]], cities: [cr(-CX), cr(CX)], spawn: [-CX, 1.1, 5.4], look: [-CX, 10, 0, 66], war: true, cx: CX, water: { y: -.75, w: 17 },
  base(x, z) {
    const rv = 8 * Math.sin(z * .021) * S((Math.abs(z) - 14) / 30), r = Math.abs(x - rv), bank = S((r - 9) / 12), bed = -2.1 * (1 - bank); const d = Math.min(out([-CX - 74, -CX + 72, -88, 88], x, z), out([CX - 72, CX + 74, -88, 88], x, z)), v = S((Math.abs(z) - 9) / 24), mid = Math.abs(x) < 62 ? .34 : 1;
    return (d > 0 ? S(d / 40) * hills(x, z, 14 * mid, 9) * v * S((r - 14) / 22) : 0) + bed; },
  river: (z) => 8 * Math.sin(z * .021) * S((Math.abs(z) - 14) / 30),
  build: [...mir(-CX, 1), ...mir(CX, -1), ['bridge', 0, 0]],
};
const all = { name: 'Квартал', v: [[0, -60, 60]], h: [[0, -60, 60]], cities: [[-60, 60, -60, 60]], spawn: [0, 1.1, 9.5], look: [0, 7, 0, 52], base: null, water: null, old: true }; // прежний квартал: для проверок
export const MAPS = { city, war, all, one: all };
export const inCity = (m, x, z, pad = 0) => m.cities.some((c) => x > c[0] - pad && x < c[1] + pad && z > c[2] - pad && z < c[3] + pad);
export const nearRoad = (m, x, z) => { let d = 1e9; for (const [c, a, b] of m.v) if (z > a - 4 && z < b + 4) d = Math.min(d, Math.abs(x - c)); for (const [c, a, b] of m.h) if (x > a - 4 && x < b + 4) d = Math.min(d, Math.abs(z - c)); return d; };
// Граф тротуаров: по нему ходят жители. Узлы — углы перекрёстков и концы улиц
export function walkways(m) {
  const N = [], W = 6.1; m.cities.forEach((C, ci) => {
    const V = m.v.filter((r) => r[0] > C[0] && r[0] < C[1]), Hh = m.h.filter((r) => r[0] > C[2] && r[0] < C[3] && r[2] > C[0] && r[1] < C[1]), at = new Map(), node = (x, z, end) => { const k = x.toFixed(1) + '|' + z.toFixed(1); let n = at.get(k); if (!n) { at.set(k, n = { x, z, to: [], c: ci, end: !!end }); N.push(n); } return n; }, join = (L) => { for (let i = 1; i < L.length; i++) { L[i - 1].to.push(L[i]); L[i].to.push(L[i - 1]); } };
    for (const [x] of V) for (const s of [W, -W]) join([node(x + s, C[2] + 4, 1), ...Hh.map((h) => h[0]).sort((a, b) => a - b).flatMap((z) => [node(x + s, z - W), node(x + s, z + W)]), node(x + s, C[3] - 4, 1)]);
    for (const [z] of Hh) for (const s of [W, -W]) join([node(C[0] + 4, z + s, 1), ...V.map((h) => h[0]).sort((a, b) => a - b).flatMap((x) => [node(x - W, z + s), node(x + W, z + s)]), node(C[1] - 4, z + s, 1)]);
  });
  if (m.river) for (const z of [W, -W]) { const L = [-24, 24].map((x) => ({ x, z: Math.sign(z) * 4.5, to: [], c: x < 0 ? 0 : 1, br: 1 })), E = [-1, 1].map((s) => N.filter((n) => n.end && Math.abs(n.z - z) < .1 && n.x * s > 0).sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0]), C = [E[0], ...L, E[1]]; N.push(...L); for (let i = 1; i < 4; i++) { C[i - 1].to.push(C[i]); C[i].to.push(C[i - 1]); } } // мост
  return N;
}
// Лес на холмах и берегах: [x, z, высота, вид 0–1]. Деревья-картинки, пулям не мешают
export function forest(m, n = 900) {
  const r = makeRng(41), o = []; for (let i = 0; i < n * 7 && o.length < n; i++) { const x = (r() - .5) * 2 * (HALF + 150), z = (r() - .5) * 2 * (HALF + 150); if (inCity(m, x, z, 13) || nearRoad(m, x, z) < 13 || Math.abs(z) < 13) continue; if (m.river && Math.abs(x - m.river(z)) < 17) continue; if (noise2(x * .022 + 5, z * .022) < .42 && r() < .8) continue; o.push([x, z, 6 + r() * 6.5, r() * .999]); } return o;
}
