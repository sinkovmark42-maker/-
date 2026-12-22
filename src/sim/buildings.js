// Генератор зданий: каркас/несущие стены, перекрытия, перегородки, проёмы, лестницы, мебель.
// Элементы стыкуются гранями без наложения — связи прочности считаются по площади касания.
import { L, F_INSIDE as IN, makeRng } from '../shared/util.js';
import { box, prism, aabb } from './poly.js';
import { MATS as M } from './materials.js';
import { faces, band, drain, aircon, dish, quoins, cornice, surround, portal, chimney, antenna, vent, chiller, seams, awning, rail, bench, bin, hydrant, traffic, busStop, fb, up, on } from './details.js';

const PASTEL = [[226, 214, 190], [196, 208, 196], [214, 196, 180], [188, 200, 214], [228, 222, 206], [220, 200, 160], [205, 190, 205]];

export class Builder {
  constructor(id, name, seed) { this.b = { id, name }; this.out = []; this.r = makeRng(seed); this.q = makeRng(seed * 7 + 3); this.dec = []; this.wins = []; this.doors = []; }
  deco(poly, tint, grain) { this.dec.push({ poly, tint: tint || [255, 255, 255], grain }); }
  finish() { // накладка крепится к ближайшему несущему элементу
    const E = this.out.filter((e) => e.mat !== M.glass && !e.mat.whole && !e.furn && e.mat !== M.leaves).map((e) => [e, aabb(e.poly)]);
    for (const d of this.dec) { const b = d.b = aabb(d.poly), c = [0, 1, 2].map((k) => (b[k] + b[k + 3]) / 2); let best = null, bd = 9; for (const [e, q] of E) { let s = 0; for (let k = 0; k < 3; k++) { const x = Math.max(q[k] - c[k], 0, c[k] - q[k + 3]); s += x * x; if (s >= bd) break; } if (s < bd) { bd = s; best = e; } } if (best) (best.decor ||= []).push(d); }
    this.dec = []; return this;
  }
  add(poly, mat, o = {}) { const e = { poly, mat, bld: this.b, ...o }; this.out.push(e); return e; }
  dbox(x0, y0, z0, x1, y1, z1, layer, tint, grain) { return { poly: box(x0, y0, z0, x1, y1, z1, layer), tint: tint || [255, 255, 255], grain }; }
}
// Бокс, заданный вдоль стены: axis 0 — стена тянется по x, 2 — по z. a — вдоль, t — поперёк.
function wb(axis, a0, a1, y0, y1, t0, t1, tags) { // tags: {out, in, end, top}, outSide: -1|1
  const lo = tags.s < 0 ? tags.out : tags.in, hi = tags.s < 0 ? tags.in : tags.out, e = tags.end, tp = tags.top ?? e;
  return axis === 0 ? box(a0, y0, t0, a1, y1, t1, [e, e, tp, tp, lo, hi]) : box(t0, y0, a0, t1, y1, a1, [lo, hi, tp, tp, e, e]);
}

// Стена с проёмами. holes: [{a0,a1,y0,y1,glass,frame,door}] отсортированы по a
export function wall(B, axis, a0, a1, y0, y1, t0, t1, mat, tags, holes, o = {}) {
  const parts = []; let at = a0;
  const put = (x0, x1, h0, h1) => { if (x1 - x0 < 0.01 || h1 - h0 < 0.01) return null; const e = B.add(wb(axis, x0, x1, h0, h1, t0, t1, tags), mat, { tint: o.tint, tint2: o.tint2, grain: o.grain, rebar: o.rebar, decor: [] }); parts.push(e); return e; };
  for (const h of holes) {
    const left = put(at, h.a0, y0, y1), sill = put(h.a0, h.a1, y0, h.y0), top = put(h.a0, h.a1, h.y1, y1);
    at = h.a1; const tm = (t0 + t1) / 2, s = tags.s;
    const db = (x0, x1, h0, h1, q0, q1, l, c) => axis === 0 ? B.dbox(x0, h0, q0, x1, h1, q1, l, c) : B.dbox(q0, h0, x0, q1, h1, x1, l, c);
    if (h.glass) {
      const g = B.add(wb(axis, h.a0, h.a1, h.y0, h.y1, tm - 0.012, tm + 0.012, { out: L.GLASS, in: L.GLASS, end: L.GLASS, s }), M.glass, { tint: h.tint || [205, 225, 228] });
      const f = 0.055, c = h.frame || [236, 236, 232], fl = h.frameLayer ?? L.METAL;
      if (!(tags.in & IN) || !(tags.out & IN)) B.wins.push({ axis, s, line: s < 0 ? t0 : t1, a0: h.a0, a1: h.a1, y0: h.y0, y1: h.y1 });
      const own = sill || top || left;
      if (own) {
        own.decor.push(db(h.a0, h.a1, h.y0, h.y0 + f, tm - 0.04, tm + 0.04, fl, c));
        (top || own).decor.push(db(h.a0, h.a1, h.y1 - f, h.y1, tm - 0.04, tm + 0.04, fl, c));
        (left || own).decor.push(db(h.a0, h.a0 + f, h.y0 + f, h.y1 - f, tm - 0.04, tm + 0.04, fl, c));
        own.decor.push(db(h.a1 - f, h.a1, h.y0 + f, h.y1 - f, tm - 0.04, tm + 0.04, fl, c));
        const w = h.a1 - h.a0, n = h.mull ?? (w > 1.2 ? 1 : 0), inn = s < 0 ? t1 : t0, di = (o0, o1) => [Math.min(inn - s * o0, inn - s * o1), Math.max(inn - s * o0, inn - s * o1)];
        if (n && fl !== L.GLASS && h.sash !== false) { const a = h.a0 + f, b = h.a0 + w / (n + 1) - f / 2, y = h.y0 + f, z = h.y1 - f, g_ = .05, S = (x0, x1, h0, h1) => (top || own).decor.push(db(x0, x1, h0, h1, tm - .055, tm + .055, fl, c)); S(a, a + g_, y, z); S(b - g_, b, y, z); S(a + g_, b - g_, y, y + g_); S(a + g_, b - g_, z - g_, z); }
        if (o.home && B.q() < .85) { // шторы складками или рулонная штора
          const T = B.q.pick([[214, 206, 190], [176, 150, 120], [150, 164, 172], [196, 120, 96], [226, 222, 214], [120, 140, 116]]), base = top || own, y1c = h.y1 + .12, y0c = Math.max(y0 + .06, h.y0 - .5);
          if (B.q() < .7) { const cw = Math.min(.55, w * (.2 + .2 * B.q())), m = Math.max(3, Math.round(cw / .1)); for (const e of [0, 1]) for (let k = 0; k < m; k++) { const x = e ? h.a1 + .08 - cw * (k + 1) / m : h.a0 - .08 + cw * k / m; base.decor.push(db(x, x + cw / m, y0c, y1c, ...di(.05 + (k % 2) * .03, .075 + (k % 2) * .03), L.FABRIC | IN, k % 2 ? T : T.map((v) => v * .82))); } base.decor.push(db(h.a0 - .15, h.a1 + .15, y1c, y1c + .03, ...di(.05, .09), L.METAL | IN, [120, 104, 80])); }
          else base.decor.push(db(h.a0 + .02, h.a1 - .02, h.y1 - (h.y1 - h.y0) * (.2 + .6 * B.q()), h.y1, ...di(.015, .025), L.FABRIC | IN, T));
        }
        if (sill && h.sill !== false && (tags.out & IN) === 0) { const [q0, q1] = di(-.02, .16); sill.decor.push(db(h.a0 - .06, h.a1 + .06, h.y0 - .035, h.y0, q0, q1, L.PLASTER | IN, [246, 246, 242])); if (h.y0 - y0 > .6) { const rw = Math.min(.9, w * .7), m = (h.a0 + h.a1) / 2, k = Math.round(rw / .09); for (let i = 0; i < k; i++) sill.decor.push(db(m - rw / 2 + rw * i / k + .008, m - rw / 2 + rw * (i + 1) / k - .008, y0 + .12, h.y0 - .14, ...di(.03, .11), L.METAL | IN, [236, 236, 230])); } }
        for (let k = 1; k <= n; k++) (top || own).decor.push(db(h.a0 + w * k / (n + 1) - f / 2, h.a0 + w * k / (n + 1) + f / 2, h.y0 + f, h.y1 - f, tm - 0.035, tm + 0.035, fl, c));
      }
      if (sill && h.sill !== false) { // подоконник и отлив
        const out = s < 0 ? t0 : t1; sill.decor.push(db(h.a0 - 0.06, h.a1 + 0.06, h.y0 - 0.06, h.y0, Math.min(out, out + s * 0.09), Math.max(out, out + s * 0.09), o.trimLayer ?? L.CONCRETE, o.trim || [225, 220, 208]));
      }
      if (h.lintel && top) { const out = s < 0 ? t0 : t1; top.decor.push(db(h.a0 - 0.12, h.a1 + 0.12, h.y1, h.y1 + 0.2, Math.min(out, out + s * 0.05), Math.max(out, out + s * 0.05), L.CONCRETE, o.trim || [225, 220, 208])); }
    }
    if (!h.glass && !(tags.out & IN)) B.doors.push({ axis, s, line: s < 0 ? t0 : t1, a0: h.a0, a1: h.a1, y0: h.y0, y1: h.y1, leaf: !!h.door });
    if (h.door) { // полотно двери — деревянный элемент, стоит в проёме
      B.add(wb(axis, h.a0, h.a1, h.y0, h.y1, tm - 0.025, tm + 0.025, { out: L.WOOD_RAW | (tags.in & IN), in: L.WOOD_RAW | IN, end: L.WOOD_RAW, s }), M.wood, { tint: h.doorTint || [150, 100, 66], tint2: h.doorTint || [170, 125, 86], grain: 1 });
    }
  }
  put(at, a1, y0, y1);
  return parts;
}
export function windows(a0, a1, n, w, y0, y1, o = {}) {
  const r = [], L_ = a1 - a0, g = L_ / n;
  for (let k = 0; k < n; k++) { const c = a0 + g * (k + 0.5); r.push({ a0: c - w / 2, a1: c + w / 2, y0, y1, glass: true, ...o }); }
  return r;
}

function furniture(B, x0, z0, x1, z1, y, kind, r) {
  const w = x1 - x0, d = z1 - z0; if (w < 2.2 || d < 2.2) return;
  const put = (x, z, sx, sy, sz, layer, tint, mat, decor) => B.add(box(x, y, z, x + sx, y + sy, z + sz, layer | IN), mat, { tint, tint2: tint, grain: 1, decor, furn: 1 });
  const gap = 0.12, col = r.pick([[120, 78, 50], [170, 130, 90], [215, 205, 190], [84, 64, 50]]);
  const fab = r.pick([[150, 60, 50], [70, 90, 120], [110, 120, 80], [150, 130, 105]]);
  if (kind === 'home') {
    put(x0 + gap, z0 + gap, 0.6, 1.9 + r() * .3, Math.min(1.6, d * .4), L.WOOD_RAW, col, M.wood);
    const sx = x1 - gap - 0.95, sz = z0 + d * 0.45;
    if (r() < .5) put(sx, sz, 0.95, 0.42, 1.9, L.FABRIC, fab, M.plaster, [B.dbox(sx + 0.72, y + 0.42, sz, sx + 0.95, y + 0.85, sz + 1.9, L.FABRIC | IN, fab), B.dbox(sx, y + 0.42, sz, sx + 0.72, y + 0.62, sz + 0.2, L.FABRIC | IN, fab), B.dbox(sx, y + 0.42, sz + 1.7, sx + 0.72, y + 0.62, sz + 1.9, L.FABRIC | IN, fab)]);
    else put(sx - .4, sz, 1.35, 0.45, 1.95, L.FABRIC, [225, 220, 212], M.plaster, [B.dbox(sx - .4, y + .45, sz + 1.5, sx + .95, y + .58, sz + 1.9, L.FABRIC | IN, [245, 245, 245]), B.dbox(sx - .4, y + .45, sz, sx + .95, y + .5, sz + 1.3, L.FABRIC | IN, fab)]);
    if (d > 3.4) put(x0 + w * .4, z1 - gap - .75, 1.2, 0.74, .7, L.WOOD_RAW, col, M.wood);
  } else if (kind === 'office') {
    const nx = Math.floor((w - 1) / 2.3);
    for (let i = 0; i < nx; i++) {
      const x = x0 + 0.9 + i * 2.3, z = z0 + d * (0.3 + 0.35 * (i % 2));
      put(x, z, 1.4, 0.72, .7, L.WOOD_RAW, [205, 190, 168], M.wood, [B.dbox(x + .4, y + .8, z + .3, x + .95, y + 1.15, z + .34, L.METAL, [26, 28, 32]), B.dbox(x + .62, y + .72, z + .28, x + .72, y + .82, z + .36, L.METAL, [40, 42, 46]), B.dbox(x + .4, y + .72, z + .05, x + .9, y + .74, z + .2, L.METAL, [50, 52, 56])]);
    }
    put(x0 + gap, z1 - gap - .5, .9, 1.4, .5, L.METAL, [120, 126, 132], M.wood);
  }
}

// Каркасное здание по сетке. См. поля в level() ниже.
export function frame(B, c) {
  const { xs, zs, floors: N, H, ts, tw, col = 0 } = c, nx = xs.length - 1, nz = zs.length - 1, r = B.r;
  const X0 = xs[0], X1 = xs[nx], Z0 = zs[0], Z1 = zs[nz], g = c.ground ?? 0.15, node = col || c.nodePost || 0;
  const per = col && c.perCols !== false ? col : 0;
  const slabMat = c.slabMat || M.concrete, rebar = slabMat === M.concrete ? 0.32 : 0;
  // фундаментная плита
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++)
    B.add(box(xs[i], 0, zs[j], xs[i + 1], g, zs[j + 1], [L.CONCRETE, L.CONCRETE, L.SOIL, (c.floor0 ?? L.TILE) | IN, L.CONCRETE, L.CONCRETE]), M.concrete, { grounded: true, tint2: c.floorTint0 || [200, 196, 188], rebar: 0.4 });
  for (let f = 0; f < N; f++) {
    const y0 = f === 0 ? g : f * H, y1 = (f + 1) * H - ts, top = (f + 1) * H, roof = f === N - 1;
    const room = (i, j) => { const k = (i * 7 + j * 13 + f * 5 + B.b.id * 3) % PASTEL.length; return PASTEL[k]; };
    // колонны
    if (node) for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const ex = i === 0 || i === nx, ez = j === 0 || j === nz; if ((ex || ez) && !per) continue;
      if (c.noCol && c.noCol(i, j, f)) continue;
      const cx = i === 0 ? X0 + tw + node / 2 : i === nx ? X1 - tw - node / 2 : xs[i], cz = j === 0 ? Z0 + tw + node / 2 : j === nz ? Z1 - tw - node / 2 : zs[j], h = node / 2;
      const T = (c.colLayer ?? L.CONCRETE) | IN;
      B.add(box(cx - h, y0, cz - h, cx + h, y1, cz + h, T), c.colMat || M.concrete, { tint: c.colTint, tint2: c.colTint || [214, 212, 206], rebar: (c.colMat || M.concrete) === M.concrete ? 0.14 : 0, barR: 0.013, grain: 1 });
    }
    // наружные стены
    const side = (axis, line, s) => {
      const arr = axis === 0 ? xs : zs, n = arr.length - 1;
      for (let k = 0; k < n; k++) {
        const a0 = axis === 0 ? arr[k] : Math.max(arr[k], Z0 + tw), a1 = axis === 0 ? arr[k + 1] : Math.min(arr[k + 1], Z1 - tw);
        const st = c.side(axis, s, k, f, a0, a1, y0, y1); if (!st) continue;
        const t0 = s < 0 ? line : line - (st.t || tw), t1 = s < 0 ? line + (st.t || tw) : line;
        const ii = axis === 0 ? k : s < 0 ? 0 : nx - 1, jj = axis === 0 ? (s < 0 ? 0 : nz - 1) : k;
        wall(B, axis, a0, a1, y0, y1, t0, t1, st.mat || c.wallMat, { out: st.layer ?? c.wallLayer, in: (c.inLayer ?? L.PLASTER) | IN, end: st.layer ?? c.wallLayer, s }, st.holes || [], { tint: st.tint || c.wallTint, tint2: room(ii, jj), grain: c.wallGrain, rebar: (st.mat || c.wallMat) === M.concrete ? 0.3 : 0, trim: c.trim, trimLayer: c.trimLayer, home: c.furn === 'home' });
      }
    };
    side(0, Z0, -1); side(0, Z1, 1); side(2, X0, -1); side(2, X1, 1);
    // внутренние стены: вдоль z по линиям xs[i] и вдоль x по линиям zs[j]
    const inner = (axis, li, k, lines, arr, E0, E1) => {
      const w = c.inner && c.inner(axis, li, k, f); if (!w) return;
      const n = arr.length - 1, a0 = k === 0 ? E0 + tw + per : arr[k] + node / 2, a1 = k === n - 1 ? E1 - tw - per : arr[k + 1] - node / 2, t = w.t || 0.12, x = lines[li];
      const holes = w.door ? [{ a0: a0 + (a1 - a0) * w.door - 0.5, a1: a0 + (a1 - a0) * w.door + 0.5, y0, y1: Math.min(y1 - 0.2, y0 + 2.15), door: w.leaf }] : [];
      wall(B, axis, a0, a1, y0, y1, x - t / 2, x + t / 2, w.mat || M.plaster, { out: (w.layer ?? L.PLASTER) | IN, in: (w.layer ?? L.PLASTER) | IN, end: (w.layer ?? L.PLASTER) | IN, s: -1 }, holes, { tint2: w.tint || room(li, k), rebar: w.mat === M.concrete ? 0.3 : 0, grain: w.grain });
    };
    for (let i = 1; i < nx; i++) for (let k = 0; k < nz; k++) inner(2, i, k, xs, zs, Z0, Z1);
    for (let j = 1; j < nz; j++) for (let k = 0; k < nx; k++) inner(0, j, k, zs, xs, X0, X1);
    // перекрытие
    if (!(roof && c.noRoof)) for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const flTag = roof ? (c.roofLayer ?? L.BITUMEN) : (c.floorLayer ?? L.PARQUET) | IN, e = c.edgeLayer ?? L.CONCRETE;
      const tags = [i === 0 ? e : L.CONCRETE, i === nx - 1 ? e : L.CONCRETE, (c.ceilLayer ?? L.PLASTER) | IN, flTag, j === 0 ? e : L.CONCRETE, j === nz - 1 ? e : L.CONCRETE];
      const sl = (x0, z0, x1, z1) => {
        if (x1 - x0 < .02 || z1 - z0 < .02) return;
        const d = []; const bt = c.belt;
        if (bt) { // межэтажный поясок
          if (z0 === Z0) d.push(B.dbox(x0 - (x0 === X0 ? bt : 0), y1 + .02, Z0 - bt, x1 + (x1 === X1 ? bt : 0), top - .02, Z0, L.CONCRETE, c.trim)); if (z1 === Z1) d.push(B.dbox(x0 - (x0 === X0 ? bt : 0), y1 + .02, Z1, x1 + (x1 === X1 ? bt : 0), top - .02, Z1 + bt, L.CONCRETE, c.trim));
          if (x0 === X0) d.push(B.dbox(X0 - bt, y1 + .02, z0, X0, top - .02, z1, L.CONCRETE, c.trim)); if (x1 === X1) d.push(B.dbox(X1, y1 + .02, z0, X1 + bt, top - .02, z1, L.CONCRETE, c.trim));
        }
        B.add(box(x0, y1, z0, x1, top, z1, tags), slabMat, { tint: c.edgeTint, tint2: slabMat === M.wood ? [190, 150, 110] : [222, 216, 204], rebar, grain: c.slabGrain ?? -1, decor: d.length ? d : null });
      };
      const st = c.stairs; const isSt = st && st.i === i && st.j === j;
      if (isSt && !(roof && !st.roof)) {
        const hx0 = xs[i] + st.x, hx1 = hx0 + st.w, hz0 = zs[j] + st.z, hz1 = hz0 + st.run;
        sl(xs[i], zs[j], hx0, zs[j + 1]); sl(hx1, zs[j], xs[i + 1], zs[j + 1]); sl(hx0, zs[j], hx1, hz0); sl(hx0, hz1, hx1, zs[j + 1]);
        const pts = [[y0, hz0 - .55], [y0, hz0 - .05], [y1, hz1], [top, hz1], [y0 + .12, hz0 - .55]].map(([y, z]) => [y, z]); // оси призмы по x: (y,z)
        const steps = []; const ns = 15; for (let q = 0; q < ns; q++) { const y = y0 + (top - y0) * (q + 1) / ns, z = hz0 - .55 + (st.run + .55) * q / ns; steps.push(B.dbox(hx0, y - (top - y0) / ns - .05, z, hx1, y - .02, z + (st.run + .55) / ns, L.CONCRETE | IN, [205, 200, 190])); }
        B.add(prism(pts, 0, hx0, hx1, { lo: L.CONCRETE | IN, hi: L.CONCRETE | IN, side: L.CONCRETE | IN }), M.concrete, { tint2: [205, 200, 190], rebar: 0.3, decor: steps });
      } else {
        const big = Math.max(xs[i + 1] - xs[i], zs[j + 1] - zs[j]) > 5.6; // большие пролёты — двумя плитами
        if (big) { const m = (xs[i] + xs[i + 1]) / 2; sl(xs[i], zs[j], m, zs[j + 1]); sl(m, zs[j], xs[i + 1], zs[j + 1]); } else sl(xs[i], zs[j], xs[i + 1], zs[j + 1]);
      }
      if (c.furn && !(isSt) && (!c.noFurn || !c.noFurn(i, j, f))) furniture(B, xs[i] + tw + per + .05, zs[j] + tw + per + .05, xs[i + 1] - tw - per - .05, zs[j + 1] - tw - per - .05, y0, c.furn, r);
    }
  }
  // парапет
  if (c.parapet) {
    const y = N * H, h = c.parapet, t = c.parT || tw, tg = { out: c.wallLayer, in: c.wallLayer, end: L.CONCRETE, s: -1 }, mt = c.parMat || c.wallMat, cap = (x0, z0, x1, z1) => [B.dbox(x0 - .05, y + h, z0 - .05, x1 + .05, y + h + .07, z1 + .05, L.CONCRETE, c.trim)];
    for (let i = 0; i < nx; i++) for (const [t0, t1] of [[Z0, Z0 + t], [Z1 - t, Z1]]) B.add(wb(0, xs[i], xs[i + 1], y, y + h, t0, t1, tg), mt, { tint: c.wallTint, decor: cap(xs[i], t0, xs[i + 1], t1), rebar: mt === M.concrete ? .3 : 0 });
    for (let j = 0; j < nz; j++) for (const [t0, t1] of [[X0, X0 + t], [X1 - t, X1]]) { const a = Math.max(zs[j], Z0 + t), b = Math.min(zs[j + 1], Z1 - t); B.add(wb(2, a, b, y, y + h, t0, t1, tg), mt, { tint: c.wallTint, decor: cap(t0, a, t1, b), rebar: mt === M.concrete ? .3 : 0 }); }
  }
  return B;
}

export function brickHouse(id, x, z, o = {}) {
  const B = new Builder(id, 'Кирпичный дом', 11 + id), w = 15, d = 11, X = x - w / 2, Z = z - d / 2, N = o.floors || 4;
  const xs = [X, X + 5, X + 10, X + 15], zs = [Z, Z + 5.5, Z + 11], H = 3.1;
  B.b.str = 2;
  frame(B, {
    xs, zs, floors: N, H, ts: 0.2, tw: 0.38, nodePost: 0.3, colMat: M.brick, colLayer: L.PLASTER, colTint: [220, 210, 190],
    wallMat: M.brick, wallLayer: L.BRICK, wallTint: o.tint || [255, 244, 236], trim: [222, 212, 190], belt: 0.07, parapet: 0.7, floor0: L.TILE, furn: 'home',
    side: (axis, s, k, f, a0, a1, y0, y1) => {
      if (axis === 0 && s === (o.front || 1) && f === 0 && k === 1) return { holes: [{ a0: (a0 + a1) / 2 - 1, a1: (a0 + a1) / 2 + 1, y0, y1: y0 + 2.4, door: false }] };
      const wide = axis === 0 ? 2 : 1;
      return { holes: windows(a0, a1, wide, 1.25, y0 + 0.85, y0 + 2.45, { frame: [240, 238, 230] }) };
    },
    inner: (axis, li, k, f) => axis === 0 ? { mat: M.brick, t: 0.3, door: k === 1 ? 0.75 : 0.35, layer: L.PLASTER } : { mat: M.plaster, t: 0.12, door: 0.6, leaf: (k + f) % 2 === 0 },
    stairs: { i: 1, j: 0, x: 0.12, w: 1.3, z: 0.95, run: 3.6 },
  });
  const Y = N * H, st = [222, 212, 190], F = faces(X, X + 15, Z, Z + 11), base = [150, 142, 130]; // лепнина, цоколь, водостоки, трубы
  for (const f of F) { band(B, f, .0, .62, .07, L.STUCCO, base, .07); band(B, f, .62, .70, .11, L.STUCCO, st, .11); quoins(B, f, .72, Y - .3, st); cornice(B, f, Y, st); band(B, f, H - .32, H + .02, .10, L.STUCCO, st, .10); }
  for (const w of B.wins) { surround(B, w, st, { key: w.y0 < H * 2 }); if (w.y0 > H && B.q() < .16) aircon(B, w, w.a1 + .75, w.y0 - .1); }
  for (const d of B.doors) portal(B, d, { out: 1.4, cw: .5, door: [84, 46, 34], ctint: st });
  for (const f of [F[0], F[1]]) for (const a of [f.a0 + .75, f.a1 - .75]) drain(B, f, a, .1, Y - .32); dish(B, F[2], Z + 2.75, 7.7); dish(B, F[1], X + 5, 10.7);
  chimney(B, X + 3, Z + 5.5, Y, 1.7); chimney(B, X + 12, Z + 5.5, Y, 1.7); antenna(B, X + 6.5, Z + 3, Y, 2.6); antenna(B, X + 10, Z + 8, Y, 2.2); vent(B, X + 5, Z + 8.4, Y); vent(B, X + 9, Z + 2.4, Y, .13, .6);
  return B.finish();
}


export function highrise(id, x, z) { // бетонная многоэтажка: колонны, ядро, панели, балконы
  const B = new Builder(id, 'Бетонная многоэтажка', 21 + id), xs = [-9, -4.5, 0, 4.5, 9].map((v) => v + x), zs = [-7, -2.2, 2.2, 7].map((v) => v + z), H = 3.0, N = 9, T = [208, 206, 200], T2 = [186, 160, 132];
  frame(B, {
    xs, zs, floors: N, H, ts: 0.22, tw: 0.2, col: 0.5, wallMat: M.concrete, wallLayer: L.STUCCO, wallTint: T, trim: [178, 174, 166], belt: 0.05, parapet: 0.9, furn: 'home', noFurn: (i, j) => j === 1, floorLayer: L.PARQUET, floor0: L.TILE,
    side: (axis, s, k, f, a0, a1, y0, y1) => {
      const fr = axis === 0 && s === 1, tint = (k + (axis ? 1 : 0)) % 2 ? T : T2;
      if (fr && f === 0) return k === 1 || k === 2 ? { tint, holes: [{ a0: a0 + 1.1, a1: a1 - 1.1, y0, y1: y0 + 2.45 }] } : { tint, holes: windows(a0, a1, 1, 3.0, y0 + 0.5, y0 + 2.45, { mull: 2, frame: [60, 62, 66], tint: [170, 195, 200] }) };
      if (axis === 0 && (k === 0 || k === 3) && f > 0) return { tint, holes: [{ a0: a0 + 0.9, a1: a0 + 1.8, y0, y1: y0 + 2.2, glass: true, sill: false }, { a0: a0 + 1.8, a1: a0 + 3.3, y0: y0 + 0.8, y1: y0 + 2.2, glass: true }] };
      if (axis === 2 && k === 1) return { tint, holes: windows(a0, a1, 1, 1.0, y0 + 0.9, y0 + 2.2) };
      return { tint, holes: windows(a0, a1, 1, 1.9, y0 + 0.8, y0 + 2.25) };
    },
    inner: (axis, li, k, f) => axis === 2 ? (li === 2 ? { mat: M.concrete, t: 0.2, door: k === 1 ? 0 : 0.5, layer: L.PLASTER } : k === 1 ? (li === 1 ? { mat: M.plaster, door: .5 } : { mat: M.plaster, door: .5 }) : (k + f) % 2 ? { door: 0.7, leaf: true, layer: L.WALLPAPER } : null) : { mat: M.plaster, t: 0.14, door: 0.28 + 0.4 * (k % 2), leaf: (k + f) % 3 === 0, layer: L.WALLPAPER },
    stairs: { i: 1, j: 1, x: 0.6, w: 1.25, z: 0.72, run: 3.3, roof: false },
  });
  for (let f = 1; f < N; f++) for (const i of [0, 3]) for (const s of [1, -1]) { // балконы: часть застеклена, часть с решёткой
    const y = f * H, a = xs[i] + .5, b = xs[i + 1] - .5, w0 = s > 0 ? z + 7 : z - 8.2, w1 = w0 + 1.2, out = s > 0 ? w1 : w0, F = { axis: 0, line: s > 0 ? z + 7 : z - 7, s };
    B.add(box(a, y - .2, w0, b, y - .04, w1, L.STUCCO), M.concrete, { tint: T, rebar: .3, decor: [B.dbox(a - .02, y - .06, w0 - .02, b + .02, y - .03, w1 + .02, L.METAL, [120, 122, 120])] });
    const p0 = s > 0 ? out - .07 : out, q = B.q(), tt = B.q.pick([[166, 88, 62], [92, 122, 134], [196, 182, 146], [206, 204, 196], [112, 132, 108]]), glz = q < .5 && f < N - 1;
    if (q < .78) {
      const fr = [B.dbox(a - .02, y + .95, p0 - .02, b + .02, y + 1.0, p0 + .09, L.METAL, [96, 98, 102])]; B.add(box(a, y - .04, p0, b, y + .95, p0 + .07, L.RIBBED), M.plaster, { tint: tt, decor: fr }); for (const e of [a, b - .06]) B.add(box(e, y - .04, s > 0 ? w0 : w0 + .07, e + .06, y + .95, s > 0 ? w1 - .07 : w1, L.RIBBED), M.plaster, { tint: tt });
      if (glz) { const c = [236, 236, 232], gz = p0 + .025, n = 4, yt = y + H - .2, W = (b - a) / n; for (let k = 0; k < n; k++) { fr.push(B.dbox(a + W * k, y + 1, p0 + .005, a + W * k + .05, yt, p0 + .065, L.METAL, c)); B.add(box(a + W * k + .02, y + .95, gz, a + W * (k + 1) - (k === n - 1 ? .02 : -.02) + (k === n - 1 ? 0 : -.04), yt, gz + .02, L.GLASS), M.glass, { tint: [196, 216, 220] }); } fr.push(B.dbox(b - .05, y + 1, p0 + .005, b, yt, p0 + .065, L.METAL, c), B.dbox(a, yt - .06, p0 + .005, b, yt, p0 + .065, L.METAL, c), B.dbox(a, y + 1, p0 + .005, b, y + 1.06, p0 + .065, L.METAL, c)); for (const e of [a + .02, b - .04]) B.add(box(e, y + .95, (s > 0 ? w0 : w0 + .07) + .02, e + .02, yt, (s > 0 ? w1 - .07 : w1) - .02, L.GLASS), M.glass, { tint: [196, 216, 220] }); }
    } else rail(B, F, a + .02, b - .02, y - .04, y + 1.0, 1.15, [58, 62, 66]);
  }
  const F = faces(xs[0], xs[4], zs[0], zs[3]), Y = N * H, lv = Array.from({ length: N + 1 }, (_, k) => k * H);
  for (const f of F) { band(B, f, 0, .7, .06, L.MOSAIC, [126, 112, 100], .06); band(B, f, .7, .76, .09, L.STUCCO, [186, 180, 170], .09); seams(B, f, f.axis ? zs.slice(1, 3) : xs.slice(1, 4), lv, 0, Y, [118, 112, 102]); band(B, f, Y + .84, Y + .98, .08, L.METAL, [126, 130, 130], .08); }
  for (const w of B.wins) if (w.y0 > H && w.a1 - w.a0 > 1.6 && B.q() < .26) aircon(B, w, (w.a0 + w.a1) / 2 + .1, w.y0 - .78);
  const dr = B.doors.filter((d) => d.s === 1); for (const d of dr) portal(B, d, { out: 1.9, cw: .55, posts: true, tint: [52, 56, 60], door: [70, 82, 92] }); for (const a of [xs[2] - .1]) drain(B, F[0], a, .1, Y, [186, 186, 180]);
  for (const [a, y] of [[xs[1] + .6, 8.4], [xs[3] - .5, 14.4], [xs[3] - .5, 20.4]]) dish(B, F[1], a, y); antenna(B, x - 6.5, z + 3, Y, 3.4); antenna(B, x + 6.8, z - 3.4, Y, 2.8); for (const [a, b] of [[-7.4, -4.6], [-5.8, -4.6], [5.4, 4.4], [7.2, 3.2]]) vent(B, x + a, z + b, Y, .18, .9);
  roofStuff(B, x, z, N * H, 5, 3); return B.finish();
}
export function roofStuff(B, x, z, y, w, d) { // будка, вентиляция, антенны
  B.add(box(x - w / 2, y, z - d / 2, x + w / 2, y + 2.2, z + d / 2, [L.CONCRETE, L.CONCRETE, L.CONCRETE, L.BITUMEN, L.CONCRETE, L.CONCRETE]), M.plaster, { tint: [200, 196, 186], decor: [B.dbox(x - .5, y, z + d / 2, x + .5, y + 1.95, z + d / 2 + .04, L.METAL, [90, 96, 102])] });
  for (const [a, b] of [[-w * .5 - 1.6, 1.4], [w * .5 + 1.1, -1.2], [w * .5 + 1.5, 1.8]]) B.add(box(x + a - .5, y, z + b - .45, x + a + .5, y + .95, z + b + .45, L.METAL), M.metal, { tint: [176, 180, 182], decor: [B.dbox(x + a - .4, y + .95, z + b - .35, x + a + .4, y + 1.03, z + b + .35, L.METAL, [60, 62, 64])] });
}
export function office(id, x, z) { // стеклянный офис
  const B = new Builder(id, 'Стеклянный офис', 31 + id), xs = [-10, -5, 0, 5, 10].map((v) => v + x), zs = [-7.5, -2.5, 2.5, 7.5].map((v) => v + z), H = 3.5, N = 6, MT = [58, 64, 72];
  const pane = (a0, a1, y0, y1, door) => { const n = 3, w = (a1 - a0) / n, r = []; for (let k = 0; k < n; k++) r.push(door && k === 1 ? { a0: a0 + w, a1: a0 + 2 * w, y0, y1: y0 + 2.5 } : { a0: a0 + w * k, a1: a0 + w * (k + 1), y0: y0 + .22, y1: y1 - .2, glass: true, sill: false, mull: 0, frame: MT, tint: [128, 176, 190] }); return r; };
  frame(B, {
    xs, zs, floors: N, H, ts: 0.26, tw: 0.14, col: 0.5, wallMat: M.concrete, wallLayer: L.METAL, inLayer: L.METAL, wallTint: MT, trim: [205, 208, 210], belt: 0.05, edgeLayer: L.METAL, edgeTint: [205, 208, 210], parapet: 0.8, parT: .14, floorLayer: L.FABRIC, floor0: L.TILE, ceilLayer: L.PLASTER, furn: 'office', noFurn: (i, j) => j === 1 && (i === 1 || i === 2),
    side: (axis, s, k, f, a0, a1, y0, y1) => ({ holes: pane(a0, a1, y0, y1, axis === 0 && s === 1 && f === 0 && (k === 1 || k === 2)) }),
    inner: (axis, li, k, f) => axis === 2 ? (k === 1 && li >= 1 && li <= 3 ? { mat: M.concrete, t: .25, door: li === 2 ? .7 : 0, layer: L.CONCRETE } : k !== 1 && (li + f) % 3 === 0 ? { door: .5 } : null) : (k === 1 || k === 2 ? { mat: M.concrete, t: .25, door: li === 2 ? .5 : 0, layer: L.CONCRETE } : null),
    stairs: { i: 1, j: 1, x: 0.9, w: 1.35, z: 0.9, run: 3.4 },
  });
  const F = faces(xs[0], xs[4], zs[0], zs[3]), Y = N * H, al = [150, 156, 162], dk = [40, 46, 52]; // рёбра, межэтажные экраны, козырёк, вывеска
  for (const f of F) {
    const A = f.axis ? zs : xs; for (let i = 0; i < A.length - 1; i++) for (let k = 0; k < 3; k++) { const a = A[i] + (A[i + 1] - A[i]) * k / 3; if (a - f.a0 < .1) continue; for (let l = 1; l < N; l++) B.deco(fb(f, a - .03, a + .03, l * H, (l + 1) * H, 0, k ? .09 : .20, L.METAL), k ? al : [196, 200, 204]); }
    for (let l = 1; l <= N; l++) { band(B, f, l * H - .50, l * H - .02, .035, L.METAL, dk, .035, 1.66); band(B, f, l * H - .02, l * H + .05, .24, L.METAL, al, .24); band(B, f, l * H - .54, l * H - .50, .10, L.METAL, al, .10); }
    band(B, f, Y + .3, Y + .82, .06, L.METAL, [196, 200, 204], .06); band(B, f, 0, .36, .05, L.TILE, [60, 62, 66], .05);
    for (const c of [f.a0, f.a1]) for (let l = 0; l < N; l++) B.deco(fb(f, c === f.a0 ? c - .06 : c - .22, c === f.a0 ? c + .22 : c + .06, l * H + .02, (l + 1) * H, 0, .06, L.METAL), [196, 200, 204]);
  }
  const cz = zs[3]; B.add(box(x - 4.6, 2.98, cz, x + 4.6, 3.2, cz + 2.6, [L.METAL, L.METAL, L.METAL, L.BITUMEN, L.METAL, L.METAL]), M.concrete, { tint: [196, 200, 204], rebar: .3, decor: [B.dbox(x - 4.64, 2.94, cz + .02, x + 4.64, 3.24, cz + 2.64, L.METAL, [196, 200, 204]), ...[-3, -1, 1, 3].map((q) => B.dbox(x + q - .12, 2.92, cz + 1.2, x + q + .12, 2.94, cz + 1.44, L.PLASTER, [255, 252, 240]))] });
  for (const q of [-4.3, 4.3]) B.add(up(x + q, cz + 2.3, .11, 0, 2.98, L.METAL, 12), M.metal, { grounded: true, hp: 14000, tint: [176, 182, 188] }); for (const d of B.doors) if (d.s === 1) portal(B, d, { canopy: false, tint: [60, 66, 72], door: [150, 176, 182] });
  for (const d of word(B, 'БИЗНЕС-ЦЕНТР', x, 3.24, cz + 2.5, .062, .09, [236, 240, 244])) B.dec.push(d);
  chiller(B, x - 6.6, z + 4.6, Y); chiller(B, x - 6.6, z + 2.6, Y); chiller(B, x + 6.6, z - 4.4, Y); vent(B, x + 4.5, z + 5, Y, .3, 1.1); vent(B, x + 6, z + 5, Y, .3, 1.1);
  roofStuff(B, x, z, N * H, 6, 4); return B.finish();
}
export function panelHouse(id, x, z) { // панельная пятиэтажка на несущих поперечных стенах
  const B = new Builder(id, 'Панельная пятиэтажка', 41 + id), xs = [-10.5, -7, -3.5, 0, 3.5, 7, 10.5].map((v) => v + x), zs = [-5, 0, 5].map((v) => v + z), H = 2.8, N = 5, T = [226, 220, 204];
  B.b.str = 1.1; frame(B, {
    xs, zs, floors: N, H, ts: 0.18, tw: 0.26, nodePost: 0.16, colMat: M.concrete, colLayer: L.PLASTER, wallMat: M.concrete, wallLayer: L.MOSAIC, wallTint: T, trim: [196, 190, 176], edgeTint: [196, 190, 176], parapet: 0.35, furn: 'home', noFurn: (i, j, f) => (i + j + f) % 2 === 1,
    side: (axis, s, k, f, a0, a1, y0) => { const tint = f === 0 ? [168, 150, 134] : (k % 2 ? T : [206, 188, 156]); if (axis === 2) return { tint: T, holes: [] };
      if (s === -1 && f === 0 && (k === 1 || k === 4)) return { tint, holes: [{ a0: (a0 + a1) / 2 - .6, a1: (a0 + a1) / 2 + .6, y0, y1: y0 + 2.15, door: true, doorTint: [96, 70, 52] }] }; return { tint, holes: windows(a0, a1, 1, 1.7, y0 + .8, y0 + 2.2) }; },
    inner: (axis, li, k, f) => axis === 2 ? { mat: M.concrete, t: .16, door: (li + f) % 2 ? .5 : 0, layer: L.WALLPAPER } : { mat: M.plaster, t: .12, door: .5, leaf: li % 2 === 0, layer: L.WALLPAPER },
    stairs: { i: 1, j: 1, x: .25, w: 1.2, z: .95, run: 3.0 },
  });
  for (let f = 1; f < N; f++) for (const i of [0, 2, 3, 5]) for (const s of [-1, 1]) { const y = f * H, a = xs[i] + .35, b = xs[i + 1] - .35, F = { axis: 0, line: z + 5 * s, s }, q = B.q(), tt = B.q.pick([[176, 112, 80], [112, 142, 150], [204, 192, 158], [142, 156, 120], [210, 208, 200]]);
    if (s > 0 && (i === 2 || i === 3)) continue; B.add(fb(F, a, b, y - .17, y - .03, 0, 1, L.STUCCO), M.concrete, { tint: T, rebar: .3 }); if (q > .8) { rail(B, F, a + .02, b - .02, y - .03, y + 1, .96, [70, 76, 80]); continue; }
    const fr = [{ poly: fb(F, a - .02, b + .02, y + .95, y + 1, .92, 1.02, L.METAL), tint: [110, 112, 114] }]; B.add(fb(F, a, b, y - .03, y + .95, .94, 1, q < .4 ? L.RIBBED : L.SIDING), M.plaster, { tint: tt, decor: fr }); for (const e of [a, b - .05]) B.add(fb(F, e, e + .05, y - .03, y + .95, 0, .94, q < .4 ? L.RIBBED : L.SIDING), M.plaster, { tint: tt });
    if (q < .45 && f < N - 1) { const yt = y + H - .17, c = q < .22 ? [238, 238, 234] : [150, 104, 66], n = 3, W = (b - a) / n; for (let k = 0; k < n; k++) { fr.push({ poly: fb(F, a + W * k, a + W * k + .055, y + 1, yt, .94, 1, L.METAL), tint: c }); B.add(fb(F, a + W * k + .02, a + W * (k + 1) - .02, y + .95, yt, .96, .98, L.GLASS), M.glass, { tint: [200, 218, 220] }); } fr.push({ poly: fb(F, b - .055, b, y + 1, yt, .94, 1, L.METAL), tint: c }, { poly: fb(F, a, b, yt - .06, yt, .94, 1, L.METAL), tint: c }, { poly: fb(F, a, b, y + 1.0, y + 1.06, .94, 1, L.METAL), tint: c }, { poly: fb(F, a, b, yt - .55, yt - .50, .945, .995, L.METAL), tint: c }); } }
  const F = faces(xs[0], xs[6], zs[0], zs[2]), Y = N * H, lv = Array.from({ length: N + 1 }, (_, k) => k * H);
  for (const f of F) { band(B, f, 0, .55, .05, L.STUCCO, [120, 112, 104], .05); seams(B, f, f.axis ? [zs[1]] : xs.slice(1, 6), lv, 0, Y, [96, 90, 82]); band(B, f, Y + .30, Y + .42, .07, L.METAL, [128, 132, 130], .07); }
  for (const d of B.doors) portal(B, d, { out: 1.5, cw: .7, posts: true, tint: [84, 88, 90], door: [98, 70, 52] }); band(B, F[1], 2.52, 2.57, .09, L.METAL, [214, 170, 44]); for (const a of [xs[1] + .3, xs[4] + .3]) B.deco(fb(F[1], a - .025, a + .025, .6, 2.55, .03, .08, L.METAL), [214, 170, 44]); // газовая труба
  for (const w of B.wins) if (w.y0 > H && B.q() < .14) aircon(B, w, w.a0 - .1, w.y0 - .75); for (const a of [xs[2], xs[5]]) drain(B, F[1], a + .25, .1, Y, [170, 172, 168]); dish(B, F[0], xs[2] - .3, 9.6); dish(B, F[1], xs[4] - .25, 6.8); dish(B, F[1], xs[1] - .2, 12.3);
  for (const [a, b] of [[-8.6, 0], [-1.8, 0], [5.2, 0]]) B.add(box(x + a - .6, Y, z + b - .3, x + a + .6, Y + .9, z + b + .3, L.STUCCO), M.brick, { tint: [204, 198, 186], decor: [B.dbox(x + a - .7, Y + .95, z + b - .4, x + a + .7, Y + 1.03, z + b + .4, L.METAL, [120, 124, 124]), B.dbox(x + a - .05, Y + .9, z + b - .05, x + a + .05, Y + .95, z + b + .05, L.METAL, [90, 90, 90])] }); antenna(B, x - 5, z - 2, Y, 3); antenna(B, x + 2.4, z + 2, Y, 2.6); antenna(B, x + 8, z - 2.4, Y, 3);
  return B.finish();
}
export function shop(id, x, z) { // кирпичный магазин с витринами
  const B = new Builder(id, 'Магазин', 51 + id), xs = [-7.5, -2.5, 2.5, 7.5].map((v) => v + x), zs = [-5.5, 0, 5.5].map((v) => v + z), H = 3.7;
  B.b.str = 1.6; frame(B, {
    xs, zs, floors: 2, H, ts: 0.24, tw: 0.34, nodePost: 0.36, colMat: M.concrete, wallMat: M.brick, wallLayer: L.BRICK2, wallTint: [255, 232, 206], trim: [240, 236, 226], belt: .1, parapet: 1.0, furn: 'office', floorLayer: L.TILE,
    side: (axis, s, k, f, a0, a1, y0) => axis === 0 && s === 1 && f === 0 ? { holes: k === 1 ? [{ a0: a0 + .8, a1: a0 + 1.9, y0: y0 + .35, y1: y0 + 2.9, glass: true, frame: [50, 54, 58] }, { a0: a0 + 2.2, a1: a0 + 3.8, y0, y1: y0 + 2.6 }] : windows(a0, a1, 1, 3.7, y0 + .35, y0 + 2.9, { mull: 2, frame: [50, 54, 58] }) } : { holes: windows(a0, a1, 2, 1.3, y0 + .95, y0 + 2.75, { lintel: true }) },
    inner: (axis, li, k, f) => axis === 0 ? (f || k !== 1 ? { mat: M.brick, t: .25, door: .5 } : null) : f ? { door: .4, leaf: true } : null, stairs: { i: 0, j: 0, x: .6, w: 1.3, z: 1.0, run: 3.8 },
  });
  const zf = z + 5.5, y = 3.35; B.add(box(x - 6.6, y, zf, x + 6.6, y + .16, zf + 1.5, [L.METAL, L.METAL, L.METAL, L.METAL, L.METAL, L.METAL]), M.wood, { tint: [160, 44, 38], grain: 0 }); // козырёк
  B.add(box(x - 3.2, y + .16, zf + 1.0, x + 3.2, y + 1.05, zf + 1.12, L.METAL), M.wood, { tint: [238, 236, 228], grain: 0, decor: letters(B, x, y + .3, zf + 1.12) });
  const F = faces(xs[0], xs[3], zs[0], zs[2]), Y = 2 * H, st = [232, 224, 206]; for (const f of F) { band(B, f, 0, .3, .06, L.TILE, [92, 88, 84], .06); cornice(B, f, Y, st, .9); quoins(B, f, .3, Y - .3, st); }
  for (const w of B.wins) if (w.y0 > .7) surround(B, w, st, { key: true }); for (const w of B.wins) if (w.y0 > H && w.s === 1 && w.axis === 0) awning(B, w, w.a0 - .15, w.a1 + .15, w.y1 + .12, .75, [178, 48, 40], [240, 236, 226]);
  for (const d of B.doors) portal(B, d, { canopy: false, tint: [50, 54, 58], door: [168, 190, 194] }); drain(B, F[1], xs[0] + .3, .1, Y - .3); drain(B, F[1], xs[3] - .3, .1, Y - .3); for (const a of [xs[1] - .02, xs[2] + .02]) { B.deco(fb(F[1], a - .05, a + .05, 2.3, 2.6, .02, .2, L.METAL), [36, 38, 40]); B.deco(fb(F[1], a - .035, a + .035, 2.34, 2.5, .2, .21, L.PLASTER), [255, 246, 214]); }
  chiller(B, x - 4, z, Y); vent(B, x + 3, z - 2, Y, .25, .9); vent(B, x + 5, z + 1, Y); antenna(B, x + 6, z - 3.5, Y, 2.4); aircon(B, F[3], z - 2.8, 4.2); aircon(B, F[2], z + 2.6, 4.2); return B.finish();
}
const FONT = { Ш: ['10101', '10101', '10101', '10101', '11111'], К: ['10001', '10010', '11100', '10010', '10001'], О: ['01110', '10001', '10001', '10001', '01110'], Л: ['00111', '01001', '01001', '01001', '10001'], П: ['11111', '10001', '10001', '10001', '10001'], Ф: ['01110', '10101', '10101', '01110', '00100'], В: ['11110', '10001', '11110', '10001', '11110'], Д: ['00110', '01010', '01010', '11111', '10001'], Б: ['11111', '10000', '11110', '10001', '11110'], Е: ['11111', '10000', '11110', '10000', '11111'], С: ['01111', '10000', '10000', '10000', '01111'], Ц: ['10010', '10010', '10010', '11111', '00001'], Т: ['11111', '00100', '00100', '00100', '00100'], Р: ['11110', '10001', '11110', '10000', '10000'], '-': ['00000', '00000', '01110', '00000', '00000'], М: ['10001', '11011', '10101', '10001', '10001'], А: ['01110', '10001', '11111', '10001', '10001'], Г: ['11111', '10000', '10000', '10000', '10000'], З: ['11110', '00001', '01110', '00001', '11110'], И: ['10001', '10011', '10101', '11001', '10001'], Н: ['10001', '10001', '11111', '10001', '10001'] };
function letters(B, x, y, z) { const w = 'МАГАЗИН', o = [], s = .115; let cx = x - w.length * 6 * s / 2; for (const ch of w) { FONT[ch].forEach((r, j) => { let k = 0; while (k < 5) { if (r[k] === '1') { let e = k; while (r[e] === '1') e++; o.push(B.dbox(cx + k * s, y + (4 - j) * s, z, cx + e * s, y + (5 - j) * s, z + .05, L.METAL, [168, 40, 34])); k = e; } else k++; } }); cx += 6 * s; } return o; }
export function word(B, w, x, y, z, s, dy, col) { const o = []; let cx = x - w.length * 6 * s / 2; for (const ch of w) { FONT[ch].forEach((r, j) => { let k = 0; while (k < 5) { if (r[k] === '1') { let e = k; while (r[e] === '1') e++; o.push(B.dbox(cx + k * s, y + (4 - j) * dy, z, cx + e * s, y + (5 - j) * dy, z + .05, L.METAL, col)); k = e; } else k++; } }); cx += 6 * s; } return o; }
export function woodHouse(id, x, z, o = {}) {
  const B = new Builder(id, 'Деревянный дом', 61 + id), xs = [-5, 0, 5].map((v) => v + x), zs = [-4.2, 0, 4.2].map((v) => v + z), H = 2.8, N = 2, T = o.tint || [196, 214, 220];
  frame(B, {
    xs, zs, floors: N, H, ts: 0.2, tw: 0.16, nodePost: 0.16, colMat: M.wood, colLayer: L.WOOD_RAW, colTint: [230, 200, 160], slabMat: M.wood, slabGrain: 0, floorLayer: L.PARQUET, ceilLayer: L.WOOD_RAW, edgeLayer: L.WOOD_RAW, roofLayer: L.WOOD_RAW, wallMat: M.wood, wallLayer: L.SIDING, inLayer: L.WALLPAPER, wallTint: T, wallGrain: 0, trim: [246, 244, 238], trimLayer: L.METAL, furn: 'home', floor0: L.PARQUET,
    side: (axis, s, k, f, a0, a1, y0) => axis === 0 && s === -1 && f === 0 && k === 0 ? { holes: [{ a0: a0 + .7, a1: a0 + 1.7, y0, y1: y0 + 2.1, door: true, doorTint: [130, 60, 44] }, { a0: a0 + 2.6, a1: a0 + 4.0, y0: y0 + .85, y1: y0 + 2.15, glass: true }] } : { holes: windows(a0, a1, 1, 1.4, y0 + .85, y0 + 2.15, { frame: [248, 246, 240] }) },
    inner: (axis, li, k) => axis === 0 ? { mat: M.wood, t: .12, door: .6, layer: L.WALLPAPER, grain: 0 } : { mat: M.wood, t: .12, door: k ? .4 : 0, layer: L.WALLPAPER, grain: 2 },
    stairs: { i: 1, j: 1, x: .3, w: 1.1, z: .8, run: 2.7, roof: false },
  });
  const y = N * H, X0 = xs[0], X1 = xs[2], Z0 = zs[0], Z1 = zs[2], hr = 3.1, zc = z, sl = hr / (zc - Z0), ov = .55, th = .16;
  for (const [a, b] of [[X0, X0 + .16], [x - .06, x + .06], [X1 - .16, X1]]) B.add(prism([[y, Z0], [y, Z1], [y + hr, zc]], 0, a, b, { lo: L.SIDING, hi: L.SIDING, side: L.WOOD_RAW }), M.wood, { tint: T, grain: 2 });
  for (const s of [1, -1]) for (const [a, b] of [[X0 - .45, X0 + 2.5], [X0 + 2.5, x], [x, x + 2.5], [x + 2.5, X1 + .45]]) { const ze = s > 0 ? Z1 + ov : Z0 - ov, ye = y - ov * sl; B.add(prism([[ye, ze], [y + hr, zc], [y + hr + th, zc], [ye + th, ze]], 0, a, b, { lo: L.WOOD_RAW, hi: L.WOOD_RAW, side: (k, n) => (n[1] > .4 ? L.SHINGLE : L.WOOD_RAW) }), M.shingle, { grain: 0 }); }
  // веранда
  const zf = Z0, d = 1.9; B.add(box(X0, 0, zf - d, x, .15, zf, [L.WOOD_RAW, L.WOOD_RAW, L.WOOD_RAW, L.PARQUET, L.WOOD_RAW, L.WOOD_RAW]), M.wood, { grounded: true, grain: 0 });
  for (const px of [X0 + .08, x - .2]) B.add(box(px, .15, zf - d + .08, px + .12, 2.42, zf - d + .2, L.METAL), M.wood, { tint: [246, 244, 238], grain: 1 });
  B.add(box(X0 - .1, 2.42, zf - d - .1, x + .1, 2.55, zf, [L.WOOD_RAW, L.WOOD_RAW, L.WOOD_RAW, L.SHINGLE, L.WOOD_RAW, L.WOOD_RAW]), M.wood, { grain: 0 });
  const F = faces(X0, X1, Z0, Z1), wh = [246, 244, 238], bl = [72, 100, 112]; for (const f of F) { band(B, f, 0, .42, .05, L.PAVING, [170, 164, 156], .05); for (const a of [f.a0 - .03, f.a1 - .12]) for (let l = 0; l < N; l++) B.deco(fb(f, a, a + .15, l * H + (l ? 0 : .42), (l + 1) * H, 0, .035, L.PLASTER), wh); band(B, f, H - .22, H - .02, .04, L.PLASTER, wh, .04); }
  for (const w of B.wins) { for (const [a, b] of [[w.a0 - .10, w.a0], [w.a1, w.a1 + .10]]) B.deco(fb(w, a, b, w.y0 - .06, w.y1 + .1, 0, .04, L.PLASTER), wh); B.deco(fb(w, w.a0 - .16, w.a1 + .16, w.y1, w.y1 + .13, 0, .07, L.PLASTER), wh); for (const e of [w.a0 - .56, w.a1 + .12]) { B.deco(fb(w, e, e + .44, w.y0 - .02, w.y1 + .02, 0, .035, L.PLASTER), bl); for (let k = 0; k < 9; k++) B.deco(fb(w, e + .05, e + .39, w.y0 + .06 + k * .135, w.y0 + .14 + k * .135, .035, .05, L.PLASTER), bl.map((v) => v * .86)); } }
  for (const s of [-1, 1]) { const f = { axis: 0, line: s > 0 ? Z1 + ov : Z0 - ov, s }, ye = y - ov * sl; for (let k = 0; k < 4; k++) { const a = X0 - .45 + (X1 - X0 + .9) * k / 4, b = X0 - .45 + (X1 - X0 + .9) * (k + 1) / 4; B.deco(fb(f, a, b, ye + .02, ye + .14, 0, .12, L.METAL), wh); } }
  for (const [px, pz] of [[X0 + .14, zf - d + .14]]) void px, void pz; const R0 = { axis: 0, line: zf - d + .1, s: -1 }; rail(B, { axis: 2, line: X0 + .1, s: -1 }, zf - d + .14, zf - .05, .15, 1.05, 0, wh, .14); rail(B, R0, X0 + .14, X0 + 2.0, .15, 1.05, 0, wh, .14); chimney(B, x + 2.4, zc + .9, y, 3.7, .7, .6); return B.finish();
}
export function construction(id, x, z) { // недостроенный каркас: голые колонны и плиты
  const B = new Builder(id, 'Недострой', 71 + id), xs = [-8, -2.7, 2.7, 8].map((v) => v + x), zs = [-5.5, 0, 5.5].map((v) => v + z), H = 3.3;
  B.b.str = 2.2; frame(B, { xs, zs, floors: 5, H, ts: 0.24, tw: 0.1, col: 0.42, wallMat: M.brick, wallLayer: L.BRICK2, inLayer: L.BRICK_RAW, floorLayer: L.CONCRETE, floor0: L.CONCRETE, ceilLayer: L.CONCRETE, roofLayer: L.CONCRETE, wallTint: [255, 226, 200],
    side: (axis, s, k, f, a0, a1, y0) => f < 3 && (axis === 0 ? s === 1 && k !== 1 : k === 0) ? { t: .1, holes: f === 1 ? [{ a0: a0 + 1.2, a1: a0 + 2.6, y0: y0 + .9, y1: y0 + 2.3 }] : [] } : null, stairs: { i: 1, j: 1, x: .8, w: 1.4, z: 1.0, run: 3.6 } });
  const y = 5 * H; for (const px of xs) for (const pz of zs) { const cx = px === xs[0] ? px + .31 : px === xs[3] ? px - .31 : px, cz = pz === zs[0] ? pz + .31 : pz === zs[2] ? pz - .31 : pz; const d = []; for (const a of [-.14, .1]) for (const b of [-.14, .1]) d.push(B.dbox(cx + a, y + .5, cz + b, cx + a + .03, y + 1.5, cz + b + .03, L.METAL, [150, 92, 66])); B.add(box(cx - .21, y, cz - .21, cx + .21, y + .5, cz + .21, L.CONCRETE_RAW), M.concrete, { rebar: .14, decor: d }); }
  for (let k = 0; k < 3; k++) B.add(box(x - 6 + k * 1.6, y, z - 3.6, x - 4.9 + k * 1.6, y + .8, z - 2.6, L.BRICK), M.brick, { tint: [255, 226, 200] }); // поддоны кирпича
  const F = faces(xs[0], xs[3], zs[0], zs[2]), pipe = [176, 122, 52], sf = F[3]; // строительные леса вдоль торца
  for (let i = 0; i <= 4; i++) { const a = zs[0] + .3 + (zs[2] - zs[0] - .6) * i / 4; for (const o of [.35, 1.25]) for (let l = 0; l < 4; l++) B.deco(up(sf.line + o, a, .025, l * H + (l ? 0 : .1), (l + 1) * H, L.METAL, 6), pipe); for (let l = 1; l <= 4; l++) { B.deco(fb(sf, a - .02, a + .02, l * H - .06, l * H - .02, 0, 1.3, L.METAL), pipe); if (i < 4) { const b = zs[0] + .3 + (zs[2] - zs[0] - .6) * (i + 1) / 4; B.deco(fb(sf, a, b, l * H - .02, l * H + .03, .38, 1.22, L.WOOD_RAW), [196, 160, 112], 2); for (const h of [.5, 1.0]) if (l < 4) B.deco(fb(sf, a, b, l * H + h, l * H + h + .035, 1.235, 1.27, L.METAL), pipe); } } }
  for (const f of [F[0], F[2]]) for (let l = 1; l < 5; l++) { const n = 6; for (let k = 0; k < n; k++) { const a = f.a0 + (f.a1 - f.a0) * k / n, b = f.a0 + (f.a1 - f.a0) * (k + 1) / n; for (const h of [.45, 1.0]) B.deco(fb(f, a, b, l * H + h, l * H + h + .10, -.1, -.075, L.WOOD_RAW), [206, 172, 120], f.axis); B.deco(fb(f, a - .03, a + .03, l * H, l * H + 1.12, -.075, -.03, L.WOOD_RAW), [196, 160, 112], 1); } }
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) B.deco(up(x - 6.4 + i * 2.5, z - 4 + j * 2.6, .03, 3 * H + .0, 4 * H - .24, L.METAL, 6), [170, 60, 44]); return B.finish();
}

const oct = (cx, cz, r, n = 8) => Array.from({ length: n }, (_, k) => [cz + Math.sin(k / n * 6.2832) * r, cx + Math.cos(k / n * 6.2832) * r]); // (z,x) — плоскость оси y
export function lamp(id, x, z, dx, dz) {
  const B = new Builder(id, 'Фонарь', id), c = [70, 76, 80], h = 6.2, y = .12;
  B.add(prism(oct(x, z, .09), 1, y, h, L.METAL, .6), M.metal, { tint: c, hp: 14000, grounded: true, decor: [{ poly: prism(oct(x, z, .15), 1, y, y + .7, L.METAL, .7), tint: c }] });
  const L_ = 1.7, a = (k, w) => [Math.min(x + dx * k, x + dx * k) , w];void a;
  const x0 = Math.min(x - .05, x + dx * L_), x1 = Math.max(x + .05, x + dx * L_), z0 = Math.min(z - .05, z + dz * L_), z1 = Math.max(z + .05, z + dz * L_);
  const hx = x + dx * (L_ - .25), hz = z + dz * (L_ - .25), lx = dx ? .45 : .14, lz = dz ? .45 : .14;
  B.add(box(x0, h, z0, x1, h + .08, z1, L.METAL), M.metal, { tint: c, hp: 14000, decor: [B.dbox(hx - lx, h - .1, hz - lz, hx + lx, h, hz + lz, L.METAL, c), B.dbox(hx - lx * .8, h - .13, hz - lz * .8, hx + lx * .8, h - .1, hz + lz * .8, L.PLASTER, [255, 250, 230])] }); return B;
}
export function tree(id, x, z, r) {
  const B = new Builder(id, 'Дерево', id), h = r.range(2.3, 3.1), R = r.range(1.7, 2.5), hh = r.range(1.9, 2.6), t = r.pick([[235, 245, 215], [250, 250, 220], [255, 240, 190], [215, 235, 205]]);
  B.add(prism(oct(x, z, r.range(.13, .19), 7), 1, 0, h, L.BARK, .75), M.wood, { grounded: true, hp: 15000, grain: 1, tint: [255, 255, 255] });
  const pts = oct(x, z, R, 8), f = prism(pts, 1, h, h + hh * 2, L.PLASTER, .55); B.add(f, M.leaves, { tint: t, leaves: 150 }); return B;
}

export function level(which = 'all') {
  const bs = [], cars = [], r = makeRng(5);
  if (which === 'one') { bs.push(brickHouse(1, 0, 0)); return { elems: bs.flatMap((b) => b.out), names: ['Кирпичный дом'], spawn: [0, 1, 17], cars }; }
  bs.push(highrise(1, -18, -17.5), office(2, 19.5, -17.5), brickHouse(3, 17, 15.5, { front: -1 }), panelHouse(4, -19.5, 15.8), shop(5, 41, -15.5), woodHouse(6, -42, 14.8), construction(7, 40, 15.2));
  const names = bs.map((b) => b.b.name); let id = 100; const S = new Builder(99, 'Улица', 9); S.b = null;
  // тротуарные плиты
  const T = () => { const k = 225 + r() * 30; return [k, k, k * .98]; }, tag = [L.CONCRETE, L.CONCRETE, L.SOIL, L.PAVING, L.CONCRETE, L.CONCRETE];
  for (const sg of [1, -1]) for (const sd of [1, -1]) for (let q = 0; q < 17; q++) { const a = 4.5 + q * 3.2, b = a + 3.17; if (b > 60) break;
    const put = (x0, x1, z0, z1) => S.add(box(Math.min(x0, x1), 0, Math.min(z0, z1), Math.max(x0, x1), .12, Math.max(z0, z1), tag), M.paving, { tint: T(), grounded: true });
    put(sd * a, sd * b, sg * 4.5, sg * 7.5); if (q) put(sg * 4.5, sg * 7.5, sd * (q === 0 ? a : a - .2), sd * (b - .2)); }
  for (const x of [-50, -34, -12, 12, 30, 48]) { bs.push(lamp(id++, x, 5.1, 0, -1)); bs.push(lamp(id++, x + 5, -5.1, 0, 1)); }
  for (const z of [-46, -30, 30, 44]) { bs.push(lamp(id++, 5.1, z, -1, 0)); bs.push(lamp(id++, -5.1, z + 5, 1, 0)); }
  for (const [x, z] of [[-5.9, 9.2], [8.2, 26], [9.2, -32], [-9.4, -31], [-33, 9.6], [-52, 11], [-50, 21], [30, 9.2], [53, -8.6], [-33.5, -9.4], [-40, -13], [-47, -10], [-44, -21], [-35, -24], [27, 27], [-12, 28], [-26, 28]]) bs.push(tree(id++, x, z, r));
  { const U = (n) => { const b = new Builder(id++, n, id); bs.push(b); return b; };
    for (const [x, z, a, k] of [[-10, 7.0, 0, -1], [11, -7.0, 0, 1], [28, 7.0, 0, -1], [-7.0, 12, 2, 1], [7.0, -12, 2, -1], [-44, 7, 0, -1]]) bench(U('Скамейка'), x, z, a, k); for (const [x, z] of [[-8.4, 7.0], [9.4, -7.0], [26.4, 7.0], [-7, 10.4], [7, -10.4], [-30, -7], [44, -7]]) bin(U('Урна'), x, z);
    hydrant(U('Гидрант'), -27, -5.2); hydrant(U('Гидрант'), 23, 5.2); hydrant(U('Гидрант'), 5.2, 34); for (const [x, z, a, b] of [[5.1, 5.1, 0, 1], [-5.1, -5.1, 0, -1], [5.1, -5.1, 1, 0], [-5.1, 5.1, -1, 0]]) traffic(U('Светофор'), x, z, a, b); busStop(U('Остановка'), -41, -6.6, 1); busStop(U('Остановка'), 21.5, 6.6, -1); }
  // машины: [x, z, угол, цвет, тип]
  const C = [0x8e1510, 0xd9dad6, 0x14181c, 0x16365e, 0x8f9498, 0x24382b, 0xe8b010, 0x5c6a72];
  for (const [x, z, a, c, t] of [[-24, 3.3, 1.57, 0, 0], [-13.5, 3.3, 1.57, 1, 1], [14, 3.3, 1.57, 2, 0], [24, -3.3, -1.57, 3, 2], [36, 3.3, 1.57, 1, 3], [-34, -3.3, -1.57, 5, 1], [3.3, 17, 3.14, 6, 0], [-3.3, -20, 0, 7, 2], [3.3, -36, 3.14, 2, 1], [31.4, -21, .1, 4, 0], [-33.4, 17, 0, 0, 2], [-3.3, 27, 0, 4, 3], [-19, -3.3, -1.57, 1, 0]]) cars.push({ x, z, a, c: C[c], t });
  return { elems: [...bs.flatMap((b) => b.out), ...S.out], names, spawn: [0, 1.1, 9.5], cars };
}
