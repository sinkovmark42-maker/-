// Новые типы зданий и сборка карты: дома из списка, тротуары, фонари, деревья, скамейки и машины вдоль всех улиц.
import { L, F_INSIDE as IN, makeRng } from '../shared/util.js';
import { box, prism, aabb } from './poly.js';
import { MATS as M } from './materials.js';
import * as BB from './buildings.js';
import { Builder, frame, windows, word, roofStuff, lamp, tree, level } from './buildings.js';
import { faces, band, drain, aircon, dish, cornice, surround, portal, antenna, vent, chiller, seams, rail, bench, bin, hydrant, traffic, busStop, fb, up } from './details.js';
import { MAPS } from '../shared/maps.js';

function school(id, x, z) {
  const B = new Builder(id, 'Школа', 81 + id), xs = [-12.6, -8.4, -4.2, 0, 4.2, 8.4, 12.6].map((v) => v + x), zs = [-6.4, -1.3, 1.3, 6.4].map((v) => v + z), H = 3.4, N = 3, T = [255, 222, 168], st = [240, 236, 224], fs = z > 0 ? -1 : 1;
  B.b.str = 1.7; frame(B, { xs, zs, floors: N, H, ts: .22, tw: .34, nodePost: .3, colMat: M.concrete, colLayer: L.PLASTER, wallMat: M.brick, wallLayer: L.STUCCO, wallTint: T, trim: st, belt: .08, parapet: .8, furn: 'office', noFurn: (i, j) => j === 1, floorLayer: L.TILE, floor0: L.TILE,
    side: (axis, s, k, f, a0, a1, y0) => axis === 0 && s === fs && f === 0 && (k === 2 || k === 3) ? { holes: [{ a0: (a0 + a1) / 2 - .9, a1: (a0 + a1) / 2 + .9, y0, y1: y0 + 2.4 }] } : axis === 2 && k === 1 ? { holes: windows(a0, a1, 1, 1.1, y0 + .9, y0 + 2.5) } : { holes: windows(a0, a1, 1, axis ? 2.6 : 2.7, y0 + .85, y0 + 2.65, { mull: 2 }) },
    inner: (axis, li, k, f) => axis === 0 ? { mat: M.brick, t: .25, door: (k + f) % 2 ? .3 : .7, leaf: true, layer: L.PLASTER } : k === 1 ? null : (li % 2 === 0 || f) ? { mat: M.plaster, t: .14, layer: L.PLASTER } : null, stairs: { i: 2, j: 2, x: .5, w: 1.4, z: .8, run: 3.6 } });
  const F = faces(xs[0], xs[6], zs[0], zs[3]), Y = N * H; for (const f of F) { band(B, f, 0, .7, .07, L.STUCCO, [132, 120, 110], .07); band(B, f, H - .3, H, .08, L.STUCCO, st, .08); cornice(B, f, Y, st, .8); }
  for (const w of B.wins) if (w.a1 - w.a0 > 2) surround(B, w, st, {}); for (const d of B.doors) portal(B, d, { out: 1.7, cw: .5, posts: true, door: [92, 60, 44], ctint: st });
  const zf = fs > 0 ? zs[3] : zs[0]; B.add(box(x - 2.6, Y + .8, fs > 0 ? zf - .3 : zf, x + 2.6, Y + 2, fs > 0 ? zf : zf + .3, L.STUCCO), M.brick, { tint: st }); if (fs > 0) for (const d of word(B, 'ШКОЛА', x, Y + 1.05, zf + .0, .15, .14, [150, 40, 34])) B.dec.push(d);
  for (const a of [xs[0] + .4, xs[6] - .4]) { drain(B, F[0], a, .1, Y - .3); drain(B, F[1], a, .1, Y - .3); } vent(B, x - 6, z, Y, .3, 1); vent(B, x + 6, z - 1, Y, .3, 1); chiller(B, x + 9, z + 2, Y); antenna(B, x - 10, z + 3, Y, 2.6); return B.finish();
}
function warehouse(id, x, z, o = {}) { // цех: колонны, фермы, рифлёные стены, ворота
  const B = new Builder(id, 'Склад', 91 + id), xs = [-10.4, -5.2, 0, 5.2, 10.4].map((v) => v + x), zs = [-6.6, 0, 6.6].map((v) => v + z), H = 6.4, T = o.tint || [150, 162, 148], g = z > 0 ? -1 : 1;
  B.b.str = 1.7; frame(B, { xs, zs, floors: 1, H, ts: .22, tw: .22, col: .42, wallMat: M.concrete, wallLayer: L.RIBBED, wallTint: T, inLayer: L.CONCRETE, trim: [110, 114, 118], parapet: .6, floor0: L.CONCRETE, ceilLayer: L.CONCRETE,
    side: (axis, s, k, f, a0, a1, y0, y1) => axis === 0 && s === g && (k === 1 || k === 2) ? { tint: T, holes: [{ a0: a0 + .7, a1: a1 - .7, y0, y1: y0 + 4.2 }] } : { tint: T, holes: windows(a0, a1, 1, axis ? 4.2 : 3.4, y1 - 1.9, y1 - .7, { mull: 3, frame: [70, 74, 78], sill: false }) }, inner: () => null });
  const r = B.r, crate = (cx, y, cz, s, h) => B.add(box(cx - s / 2, y, cz - s / 2, cx + s / 2, y + h, cz + s / 2, L.WOOD_RAW | IN), M.wood, { tint: [200, 160, 108], furn: 1, grain: 1 });
  for (const [cx, cz] of [[-8, -4.6], [-6.4, -4.7], [-8.1, 3.6], [7.4, -4.4], [8.6, -2.8], [8.2, 4.6], [3, -4.8], [-2.6, -4.6]]) { const h = 1 + r() * .3; crate(x + cx, .15, z + cz, 1.25, h); if (r() < .5) crate(x + cx + .05, .15 + h, z + cz, 1.05, .9); }
  const F = faces(xs[0], xs[4], zs[0], zs[2]), Y = H; for (const f of F) { band(B, f, 0, 1, .06, L.CONCRETE, [140, 138, 134], .06); band(B, f, Y + .5, Y + .64, .07, L.METAL, [90, 94, 98], .07); }
  for (const d of B.doors) { const q = { ...d }; B.deco(fb(q, d.a0 - .16, d.a0, .15, d.y1 + .1, 0, .12, L.METAL), [214, 170, 40]); B.deco(fb(q, d.a1, d.a1 + .16, .15, d.y1 + .1, 0, .12, L.METAL), [214, 170, 40]); B.deco(fb(q, d.a0 - .2, d.a1 + .2, d.y1, d.y1 + .5, 0, .22, L.RIBBED), [104, 110, 116]); }
  for (const a of [-7, 0, 7]) vent(B, x + a, z, Y, .45, .9); chiller(B, x + 4, z - 3, Y); for (const a of [xs[1], xs[3]]) for (const f of [F[0], F[1]]) drain(B, f, a, .1, Y); return B.finish();
}
function gasStation(id, x, z) { // навес на колоннах, колонки с топливом, магазинчик
  const B = new Builder(id, 'Заправка', 101 + id), s = z > 0 ? -1 : 1, wh = [238, 238, 234], rd = [196, 44, 34], fz = z + s * 3.4; B.b.str = 1.5;
  for (const a of [-5, 5]) for (const b of [-2.2, 2.2]) B.add(box(x + a - .2, 0, fz + b - .2, x + a + .2, 4.5, fz + b + .2, L.CONCRETE), M.concrete, { grounded: true, tint: wh, rebar: .14 });
  for (const a of [-4.8, -1.6, 1.6, 4.8]) for (const b of [-2.1, 2.1]) B.add(box(x + a - 1.6 - (a < -4 ? .9 : 0), 4.5, fz + Math.min(0, b * 1.62), x + a + 1.6 + (a > 4 ? .9 : 0), 4.75, fz + Math.max(0, b * 1.62), [L.METAL, L.METAL, L.METAL, L.BITUMEN, L.METAL, L.METAL]), M.concrete, { tint: wh, rebar: .3, decor: [B.dbox(x + a - .5, 4.46, fz + b * .8 - .3, x + a + .5, 4.5, fz + b * .8 + .3, L.PLASTER, [255, 252, 236])] });
  for (const f of faces(x - 7.3, x + 7.3, fz - 3.4, fz + 3.4)) { band(B, f, 4.42, 5.0, .06, L.METAL, rd, .06); band(B, f, 4.62, 4.80, .075, L.METAL, wh, .075); }
  for (const a of [-2.6, 2.6]) { B.add(box(x + a - 1.7, 0, fz - .5, x + a + 1.7, .15, fz + .5, L.CONCRETE), M.concrete, { grounded: true }); for (const b of [-.9, .9]) B.add(box(x + a + b - .36, .15, fz - .24, x + a + b + .36, 1.85, fz + .24, L.METAL), M.metal, { fuel: true, hp: 2500, tint: wh, decor: [B.dbox(x + a + b - .37, .15, fz - .25, x + a + b + .37, .5, fz + .25, L.METAL, rd), B.dbox(x + a + b - .24, 1.2, fz - .26, x + a + b + .24, 1.62, fz + .26, L.METAL, [18, 22, 26]), B.dbox(x + a + b - .37, 1.7, fz - .26, x + a + b + .37, 1.86, fz + .26, L.METAL, rd), B.dbox(x + a + b + .36, .7, fz - .05, x + a + b + .42, 1.3, fz + .05, L.METAL, [24, 24, 26])] }); }
  const zc = z - s * 5.2, xs = [-5, 0, 5].map((v) => v + x), zs = [zc - 2.6, zc + 2.6]; frame(B, { xs, zs, floors: 1, H: 3.4, ts: .2, tw: .25, nodePost: 0, wallMat: M.brick, wallLayer: L.STUCCO, wallTint: wh, trim: rd, parapet: .5, floor0: L.TILE, furn: 'office',
    side: (axis, q, k, f, a0, a1, y0) => axis === 0 && q === s ? { holes: k ? windows(a0, a1, 1, 3.6, y0 + .4, y0 + 2.5, { mull: 2, frame: [50, 54, 58] }) : [{ a0: a0 + .8, a1: a0 + 2, y0, y1: y0 + 2.3 }, { a0: a0 + 2.5, a1: a0 + 4.4, y0: y0 + .4, y1: y0 + 2.5, glass: true, frame: [50, 54, 58] }] } : { holes: axis ? [] : windows(a0, a1, 1, .9, y0 + 1.6, y0 + 2.4) }, inner: () => null });
  for (const f of faces(xs[0], xs[2], zs[0], zs[1])) { band(B, f, 0, .4, .05, L.TILE, [96, 92, 88], .05); band(B, f, 2.9, 3.3, .07, L.METAL, rd, .07); } chiller(B, x + 2, zc, 3.4); vent(B, x - 3, zc, 3.4); return B.finish();
}
function waterTower(id, x, z) {
  const B = new Builder(id, 'Водонапорная башня', 111 + id), ring = (r0, r1, y0, y1, n, mat, o) => { for (let k = 0; k < n; k++) { const a = k / n * 6.28319, b = (k + 1) / n * 6.28319, P = (r, t) => [z + Math.sin(t) * r, x + Math.cos(t) * r]; B.add(prism([P(r0, a), P(r1, a), P(r1, b), P(r0, b)], 1, y0, y1, o.l), mat, { tint: o.tint, rebar: o.rebar || 0, grounded: !!o.g }); } }, br = [255, 220, 196];
  B.b.str = 2; for (let k = 0; k < 5; k++) ring(1.25, 1.75, k * 2.5, (k + 1) * 2.5, 8, M.brick, { l: L.BRICK2, tint: br, g: k === 0 });
  const dk = (r, y0, y1, l, t) => { for (let k = 0; k < 8; k++) { const a = k / 8 * 6.28319, b = (k + 1) / 8 * 6.28319; B.add(prism([[z, x], [z + Math.sin(a) * r, x + Math.cos(a) * r], [z + Math.sin(b) * r, x + Math.cos(b) * r]], 1, y0, y1, l), M.concrete, { tint: t, rebar: .3 }); } };
  dk(2.9, 12.5, 12.85, L.CONCRETE, [210, 206, 198]); ring(2.55, 2.8, 12.85, 16.2, 8, M.concrete, { l: L.RIBBED, tint: [150, 172, 182], rebar: .3 }); dk(3, 16.2, 16.45, L.METAL, [120, 80, 62]);
  for (let k = 0; k < 26; k++) B.deco(box(x + 1.75, .8 + k * .45, z - .25, x + 1.82, .84 + k * .45, z + .25, L.METAL), [90, 94, 96]); for (const q of [-.25, .22]) B.deco(box(x + 1.78, .6, z + q, x + 1.83, 12.5, z + q + .03, L.METAL), [90, 94, 96]); antenna(B, x, z, 16.45, 3); return B.finish();
}
function bunker(id, x, z) { // командный пункт: толстый бетон, узкие бойницы
  const B = new Builder(id, 'Командный пункт', 121 + id), xs = [-6, 0, 6].map((v) => v + x), zs = [-4.5, 4.5].map((v) => v + z), s = z > 0 ? -1 : 1, T = [150, 152, 138]; B.b.str = 2.6; B.b.hq = true;
  frame(B, { xs, zs, floors: 1, H: 3.6, ts: .7, tw: .6, col: .5, wallMat: M.concrete, wallLayer: L.CONCRETE, wallTint: T, trim: T, parapet: .5, floor0: L.CONCRETE, ceilLayer: L.CONCRETE, roofLayer: L.CONCRETE,
    side: (axis, q, k, f, a0, a1, y0) => axis === 0 && q === s && k === 0 ? { holes: [{ a0: a0 + 2.2, a1: a0 + 3.5, y0, y1: y0 + 2.2 }] } : { holes: windows(a0, a1, axis ? 2 : 2, 1.1, y0 + 1.5, y0 + 1.85, { mull: 0, frame: [60, 64, 60], sill: false }) },
    inner: (axis, li, k) => axis === 2 ? { mat: M.concrete, t: .3, door: .75, layer: L.CONCRETE } : null });
  const y = .15, tb = (a, b, w, d, h, l, t) => B.add(box(x + a, y, z + b, x + a + w, y + h, z + b + d, l | IN), M.wood, { tint: t, furn: 1 }); tb(2, -1, 2.4, 1.2, .8, L.WOOD_RAW, [120, 90, 60]); tb(4.4, 2.4, .7, .7, 1.7, L.METAL, [90, 100, 90]); tb(3.4, 2.6, .8, .5, 1.3, L.METAL, [70, 78, 74]);
  for (const f of faces(xs[0], xs[2], zs[0], zs[1])) band(B, f, 0, .5, .1, L.CONCRETE, [120, 122, 110], .1); antenna(B, x - 4, z, 3.6, 6); antenna(B, x + 4, z + 2, 3.6, 4.5); dish(B, faces(xs[0], xs[2], zs[0], zs[1])[1], x + 3, 3.2); vent(B, x + 2, z - 1, 3.6, .3, .9); return B.finish();
}
function bridge(id) {
  const B = new Builder(id, 'Мост', 131), c = [196, 192, 184]; B.b.str = 2; for (let k = 0; k < 6; k++) { const a = -21 + k * 7, e = k === 0 || k === 5; for (const [q0, q1] of [[-6, 0], [0, 6]]) B.add(box(a, -.42, q0, a + 7, .03, q1, [L.CONCRETE, L.CONCRETE, L.CONCRETE, L.ASPHALT, L.CONCRETE, L.CONCRETE]), M.concrete, { rebar: .3, grounded: e, gy: -.42, tint: c, tint2: [255, 255, 255] }); }
  for (const a of [-14, -7, 0, 7, 14]) for (const q of [-4.4, 0, 4.4]) B.add(box(a - .5, -2.4, q - .7, a + .5, -.42, q + .7, L.CONCRETE), M.concrete, { grounded: true, gy: -2.4, rebar: .14, tint: c });
  for (const s of [-1, 1]) for (let k = 0; k < 12; k++) B.add(box(-21 + k * 3.5, .03, s > 0 ? 5.7 : -6, -17.5 + k * 3.5, .95, s > 0 ? 6 : -5.7, L.CONCRETE), M.concrete, { tint: c, rebar: .3 }); return B.finish();
}
const TYPES = { ...BB, school, warehouse, gasStation, waterTower, bunker, bridge };
export function buildMap(name) {
  const m = MAPS[name]; if (m.old) return level(name); const bs = [], cars = [], r = makeRng(17), old = !m.war; let id = 1; const meta = [];
  for (const [t, x, z, o] of m.build) { const b = TYPES[t](id, x, z, o); bs.push(b); meta.push({ id, t, x, z, name: b.b.name, side: x < 0 ? 0 : 1 }); id++; }
  const rects = bs.map((b) => { const q = [1e9, -1e9, 1e9, -1e9]; for (const e of b.out) if (e.grounded) { const k = aabb(e.poly); q[0] = Math.min(q[0], k[0]); q[1] = Math.max(q[1], k[3]); q[2] = Math.min(q[2], k[2]); q[3] = Math.max(q[3], k[5]); } return q; }), free = (x, z, p) => !rects.some((q) => x > q[0] - p && x < q[1] + p && z > q[2] - p && z < q[3] + p), names = bs.map((b) => b.b.name);
  id = 200; const S = new Builder(199, 'Улица', 9); S.b = null; const T = () => { const k = 225 + r() * 30; return [k, k, k * .98]; }, tag = [L.CONCRETE, L.CONCRETE, L.SOIL, L.PAVING, L.CONCRETE, L.CONCRETE], U = (n) => { const b = new Builder(id++, n, id); bs.push(b); return b; };
  const put = (x0, x1, z0, z1) => S.add(box(x0, 0, z0, x1, .12, z1, tag), M.paving, { tint: T(), grounded: true });
  const C = [0x8e1510, 0xd9dad6, 0x14181c, 0x16365e, 0x8f9498, 0x24382b, 0xe8b010, 0x5c6a72, 0x7a4a26, 0xb8bcc0];
  for (const c of m.cities) {
    const V = m.v.filter((q) => q[0] > c[0] && q[0] < c[1]).map((q) => q[0]).sort((a, b) => a - b), Hh = m.h.filter((q) => q[0] > c[2] && q[0] < c[3] && q[2] > c[0] && q[1] < c[1]).map((q) => q[0]).sort((a, b) => a - b);
    const lane = (cs, a0, a1, f) => { // участки между перекрёстками
      const E = [a0 - 4.5, ...cs, a1 + 4.5]; for (let i = 0; i < E.length - 1; i++) { const a = E[i] + 4.5, b = E[i + 1] - 4.5; if (b - a > 6) f(a, b, i > 0, i < E.length - 2); } };
    const street = (ax, line, cs, a0, a1) => lane(cs, a0, a1, (a, b, j0, j1) => {
      const P = (u, w) => (ax ? [line + w, u] : [u, line + w]); for (const s of [1, -1]) { const st = ax ? a + (j0 ? 3 : 0) : a, en = ax ? b - (j1 ? 3 : 0) : b, n = Math.round((en - st) / 3.2), w = (en - st) / n, l0 = line + Math.min(4.5 * s, 7.5 * s), l1 = line + Math.max(4.5 * s, 7.5 * s); for (let k = 0; k < n; k++) { const u0 = st + w * k, u1 = u0 + w - .03; if (ax) put(l0, l1, u0, u1); else put(u0, u1, l0, l1); }
        if (old && line === 0 && a > -62 && b < 62) continue; // центр обставлен вручную
        const at = (d, w0) => P(d, w0 * s); let k = 0; for (let u = a + 9; u < b - 6; u += 19) { const [x, z] = at(u + (s > 0 ? 0 : 8), 5.1); if (u + 8 < b - 2) bs.push(lamp(id++, x, z, ax ? -s : 0, ax ? 0 : -s)); k++; }
        for (let u = a + 5; u < b - 4; u += 7.5 + r() * 6) { const [x, z] = at(u, 9.3 + r() * .8); if (r() < .75 && free(x, z, 3.1)) bs.push(tree(id++, x, z, r)); }
        if (r() < .7) { const u = a + 12 + r() * (b - a - 20), [x, z] = at(u, 7); if (free(x, z, .8)) { bench(U('Скамейка'), x, z, ax ? 2 : 0, -s); const [bx, bz] = at(u + 1.5, 7); bin(U('Урна'), bx, bz); } } if (r() < .35) hydrant(U('Гидрант'), ...at(a + 3 + r() * 4, 5.2)); if (!ax && r() < .3 && b - a > 24) busStop(U('Остановка'), (a + b) / 2 + 6 * s, line + 6.6 * s, -s);
        for (let u = a + 6 + r() * 14; u < b - 5; u += 16 + r() * 30) { const [x, z] = at(u, 3.3); if (Math.hypot(x - m.spawn[0], z - m.spawn[2]) < 7) continue; cars.push({ x, z, a: ax ? (s > 0 ? Math.PI : 0) : (s > 0 ? 1.57 : -1.57), c: C[r() * C.length | 0], t: r() * 4 | 0 }); }
      } });
    for (const z of Hh) street(0, z, V, c[0], c[1]); for (const x of V) street(2, x, Hh, c[2], c[3]);
    for (const x of V) for (const z of Hh) if (!(old && !x && !z)) for (const [a, b, dx, dz] of [[5.1, 5.1, 0, 1], [-5.1, -5.1, 0, -1], [5.1, -5.1, 1, 0], [-5.1, 5.1, -1, 0]]) traffic(U('Светофор'), x + a, z + b, dx, dz);
    // скверы внутри кварталов
    for (let i = 0, n = 0; i < 300 && n < (m.war ? 12 : 26); i++) { const x = c[0] + r() * (c[1] - c[0]), z = c[2] + r() * (c[3] - c[2]); if (V.some((v) => Math.abs(v - x) < 11) || Hh.some((v) => Math.abs(v - z) < 11) || !free(x, z, 3.4)) continue; bs.push(tree(id++, x, z, r)); n++; }
  }
  if (old) { // центральный перекрёсток: прежняя обстановка
    for (const x of [-50, -34, -12, 12, 30, 48]) { bs.push(lamp(id++, x, 5.1, 0, -1)); bs.push(lamp(id++, x + 5, -5.1, 0, 1)); } for (const z of [-34, 30]) { bs.push(lamp(id++, 5.1, z, -1, 0)); bs.push(lamp(id++, -5.1, z + 5, 1, 0)); }
    for (const [x, z] of [[-5.9, 9.2], [8.2, 26], [9.2, -32], [-9.4, -31], [-33, 9.6], [-52, 11], [-50, 21], [30, 9.2], [53, -8.6], [-33.5, -9.4], [-40, -13], [-47, -10], [-44, -21], [-35, -24], [27, 27], [-12, 28], [-26, 28]]) bs.push(tree(id++, x, z, r));
    for (const [x, z, a, k] of [[-10, 7.0, 0, -1], [11, -7.0, 0, 1], [28, 7.0, 0, -1], [-7.0, 12, 2, 1], [7.0, -12, 2, -1], [-44, 7, 0, -1]]) bench(U('Скамейка'), x, z, a, k); for (const [x, z] of [[-8.4, 7.0], [9.4, -7.0], [26.4, 7.0], [-7, 10.4], [7, -10.4], [-30, -7], [44, -7]]) bin(U('Урна'), x, z);
    hydrant(U('Гидрант'), -27, -5.2); hydrant(U('Гидрант'), 23, 5.2); for (const [x, z, a, b] of [[5.1, 5.1, 0, 1], [-5.1, -5.1, 0, -1], [5.1, -5.1, 1, 0], [-5.1, 5.1, -1, 0]]) traffic(U('Светофор'), x, z, a, b); busStop(U('Остановка'), -41, -6.6, 1); busStop(U('Остановка'), 21.5, 6.6, -1);
    for (const [x, z, a, c, t] of [[-24, 3.3, 1.57, 0, 0], [-13.5, 3.3, 1.57, 1, 1], [14, 3.3, 1.57, 2, 0], [24, -3.3, -1.57, 3, 2], [36, 3.3, 1.57, 1, 3], [-34, -3.3, -1.57, 5, 1], [3.3, 17, 3.14, 6, 0], [-3.3, -20, 0, 7, 2], [3.3, -36, 3.14, 2, 1], [31.4, -21, .1, 4, 0], [-33.4, 17, 0, 0, 2], [-3.3, 27, 0, 4, 3], [-19, -3.3, -1.57, 1, 0]]) cars.push({ x, z, a, c: C[c], t });
  }
  void aircon, void seams, void rail, void up; let k = 0; while (cars.length > (m.war ? 26 : 32)) cars.splice(old ? (k += 5) % (cars.length - 13) : (k += 7) % cars.length, 1); // не больше, чем потянет видеокарта
  return { elems: [...bs.flatMap((b) => b.out), ...S.out], names, spawn: m.spawn, cars, meta, rects };
}
