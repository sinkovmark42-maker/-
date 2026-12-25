import { makeRng, clamp, MAX_CHUNKS, F_FRACT, L } from '../shared/util.js';
import { voronoi, massProps, clip, aabb, inside, contact, faceArea } from './poly.js';
import { MeshWriter, meshPoly, meshRebar, meshLeaves } from './mesher.js';
import { MATS } from './materials.js';
import { Stress, resetStress, patch, frameOf } from './stress.js';

const G_STATIC = 1, G_DEBRIS = 2, G_SMALL = 4, G_PLAYER = 8, G_BALL = 16;
const grp = (m, f) => ((m << 16) | f) >>> 0;
export const GROUPS = {
  static: grp(G_STATIC, 0xffff), /* 32 — жители, 64 — тела */ debris: grp(G_DEBRIS, 0xffff),
  small: grp(G_SMALL, G_STATIC | G_DEBRIS | G_BALL), player: grp(G_PLAYER, G_STATIC | G_DEBRIS | 32),
  ball: grp(G_BALL, G_DEBRIS | G_SMALL | G_STATIC | 32 | 64 | 128 | 256),
};
const H = 1 / 60, CUT = +(globalThis.process?.env?.CUT || 2), RES = +(globalThis.process?.env?.RES || 0.1), STR = +(globalThis.process?.env?.STR || 0.45);

function qrot(q, x, y, z) {
  const tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
  return [x + q.w * tx + q.y * tz - q.z * ty, y + q.w * ty + q.z * tx - q.x * tz, z + q.w * tz + q.x * ty - q.y * tx];
}
const qinv = (q) => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });

// Обращение к удалённому телу навсегда ломает движок: внутри него остаётся захваченный объект, и падает каждый следующий шаг.
// Поэтому удалённые тела и коллайдеры помечаются, а обращение к ним даёт обычную ошибку, которую можно пережить.
function guard(R) {
  if (R.RigidBody.prototype.guarded) return; R.RigidBody.prototype.guarded = true;
  for (const [K, name] of [[R.RigidBody, 'телу'], [R.Collider, 'коллайдеру']]) for (const k of Object.getOwnPropertyNames(K.prototype)) {
    const d = Object.getOwnPropertyDescriptor(K.prototype, k), f = d.value; if (typeof f !== 'function' || k === 'constructor' || k === 'isValid' || k === 'finalizeDeserialization') continue;
    K.prototype[k] = function (a, b, c, e) { if (this.gone) throw new Error('обращение к удалённому ' + name + ': ' + k); return f.call(this, a, b, c, e); };
  }
  const W = R.World.prototype, rb = W.removeRigidBody, rc = W.removeCollider, rj = W.removeImpulseJoint;
  W.removeRigidBody = function (b) { if (b.gone) return; const L = []; for (let i = 0, n = b.numColliders(); i < n; i++) L.push(b.collider(i)); rb.call(this, b); b.gone = true; for (const c of L) if (c) { c.gone = true; this.colliders.map.delete(c.handle); } };
  W.removeCollider = function (c, w) { if (c.gone) return; rc.call(this, c, w); c.gone = true; };
  W.removeImpulseJoint = function (j, w) { if (j.isValid()) rj.call(this, j, w); };
}
export class World {
  constructor(R, opts = {}) { resetStress(); guard(R);
    this.R = R; this.rnd = makeRng(opts.seed || 7);
    this.maxBodies = opts.maxBodies || 700;
    this.w = new R.World({ x: 0, y: -9.81, z: 0 }); this.w.mapNewSoftBodies = () => {}; // мягких тел нет, а без них движок зря перебирает все элементы города на каждом шаге
    this.views = null; this.farR = 105;
    this.w.numSolverIterations = opts.iters || 4;
    this.eq = new R.EventQueue(true);
    this.free = []; for (let i = MAX_CHUNKS - 1; i >= 0; i--) this.free.push(i);
    this.byId = new Array(MAX_CHUNKS).fill(null); this.pieces = new Set(); this.statics = new Set(); this.bodies = new Set();
    this.byCol = new Map(); this.byBody = new Map(); this.buildings = new Map();
    this.anchor = this.w.createRigidBody(R.RigidBodyDesc.fixed());
    this.mw = new MeshWriter(); this.events = []; this.removed = []; this.state = []; this.dying = []; this.joints = new Set();
    this.time = 0; this.frame = 0; this.hits = []; this.pre = new Map(); this.stats = {}; this.touched = new Set();
    this.cap = this.maxBodies; this.ema = 0; this.awake = 0; this.jobs = []; this.deadline = Infinity;
    // коллайдеры мы всегда снимаем сами, поэтому полный обход карты после каждого удаления тела не нужен
    this.w.colliders.unmapRemovedColliders = () => {};
  }

  // насколько мир близок к пределу того, что успевает считать процессор
  crowd() { return Math.max(this.awake / this.cap, this.bodies.size / (this.cap * 2.2)); }

  // ---------- куски ----------
  newPiece(poly, el, props) {
    const mp = massProps(poly);
    const p = {
      id: this.free.pop(), poly, el, c: mp.c, vol: mp.vol, mass: mp.vol * el.mat.dens, bb: aabb(poly), bonds: new Set(),
      body: null, col: null, dead: false, grounded: false, born: this.time, decor: null, k: 0, pts: null, u: null,
    };
    p.diag = Math.hypot(p.bb[3] - p.bb[0], p.bb[4] - p.bb[1], p.bb[5] - p.bb[2]);
    if (props) Object.assign(p, props);
    if (p.id === undefined) return null;
    this.pieces.add(p); this.byId[p.id] = p;
    return p;
  }
  mesh(p) {
    const el = p.el, w = this.mw;
    w.begin(p.id, el.mat === MATS.glass ? 1 : 0);
    if (el.leaves) { meshLeaves(w, p, this.rnd); w.end(); return; }
    meshPoly(w, p.poly, p.c, el.tint, el.grain, el.mat.rough, this.rnd, el.tint2);
    if (el.rebar) meshRebar(w, p.poly, p.c, el, this.rnd);
    if (p.decor) for (const d of p.decor) meshPoly(w, d.poly, p.c, d.tint, d.grain ?? 0);
    w.end();
  }
  collider(p, body) {
    const R = this.R, c = p.c, v = p.poly.v;
    if (!p.pts) {
      const k = Math.max(0.9, 1 - 0.012 / Math.max(0.05, Math.cbrt(p.vol))); // крошечный зазор, чтобы куски не клинило
      p.pts = new Float32Array(v.length);
      for (let i = 0; i < v.length; i += 3) { p.pts[i] = (v[i] - c[0]) * k; p.pts[i + 1] = (v[i + 1] - c[1]) * k; p.pts[i + 2] = (v[i + 2] - c[2]) * k; }
    }
    const small = body && p.vol < 0.03;
    let d;
    if (small) { // мелочи хватает коробки того же объёма: в разы дешевле выпуклой оболочки
      const b = p.bb, x = b[3] - b[0], y = b[4] - b[1], z = b[5] - b[2], k = Math.cbrt(p.vol / (x * y * z)) * 0.5;
      d = R.ColliderDesc.cuboid(x * k, y * k, z * k);
    } else d = R.ColliderDesc.convexHull(p.pts);
    if (!d) return false;
    d.setDensity(p.el.mat.dens).setFriction(p.el.mat.fric).setRestitution(0.04)
      .setCollisionGroups(body ? (small ? GROUPS.small : GROUPS.debris) : GROUPS.static);
    if (body) {
      d.setTranslation(c[0] - body.o[0], c[1] - body.o[1], c[2] - body.o[2]);
      if (!small) { d.setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS); d.setContactForceEventThreshold(p.mass * 100); }
    } else d.setTranslation(c[0], c[1], c[2]);
    p.col = this.w.createCollider(d, body ? body.rb : undefined);
    this.byCol.set(p.col.handle, p);
    return true;
  }
  dropCollider(p) { if (p.col) { this.byCol.delete(p.col.handle); this.w.removeCollider(p.col, true); p.col = null; } }
  bond(a, b, area, c, n, k = 1, parts, f = 1) { if (area < 0.0008) return null; 
    // механика площадки: моменты инерции, оси, жёсткость и прочность более слабого из двух материалов
    const o = { J: [0, 0, 0, 0, 0, 0] }, pts = []; for (const [v, idx] of parts) { patch(v, idx, c, n, o); for (const i of idx) pts.push([v[i * 3] - c[0], v[i * 3 + 1] - c[1], v[i * 3 + 2] - c[2]]); }
    const m1 = a.el.mat, m2 = b.el.mat, j = a.el === b.el ? 1 : Math.min(m1.jt, m2.jt), L = Math.max(0.25, Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1], a.c[2] - b.c[2]));
    const x = { a, b, area, c, n, k, f, J: o.J, F: frameOf(o.J, n, pts), K: 2e10 * Math.min(m1.E, m2.E) / L, T: Math.min(m1.T, m2.T) * j * 1e6 * STR, C: Math.min(m1.C, m2.C) * 1e6 * STR, S: Math.min(m1.S, m2.S) * j * 1e6 * STR, w: 0, r: 0 }; a.bonds.add(x); b.bonds.add(x); return x; }
  unbond(b) { b.gone = true; if (!b.a.body && b.a.el.bld) b.a.el.bld.dirty = true; b.a.bonds.delete(b); b.b.bonds.delete(b); }
  setStatic(p, on) { const S = p.el.bld?.ps; if (!on && S?.has(p)) p.el.bld.dirty = true; if (on) { this.statics.add(p); S?.add(p); } else { this.statics.delete(p); S?.delete(p); } }
  kill(p) { // удалить кусок совсем
    if (p.dead) return;
    p.dead = true; this.byId[p.id] = null; for (const b of [...p.bonds]) this.unbond(b);
    this.dropCollider(p); this.pieces.delete(p); this.setStatic(p, false);
    if (p.el.bld && !p.body) p.el.bld.dirty = true;
    if (p.joints) for (const j of [...p.joints]) this.dropJoint(j);
    if (p.body) { p.body.pieces.delete(p); if (!p.body.pieces.size) this.killBody(p.body); }
    this.removed.push(p.id); this.freeLater ||= []; this.freeLater.push(p.id);
  }

  // ---------- сборка уровня ----------
  build(elems) { // elems: [{poly, mat, tint, grain, thin, rebar, bld, grounded, decor}]
    const made = [];
    for (const e of elems) {
      const bb = aabb(e.poly), dim = [bb[3] - bb[0], bb[4] - bb[1], bb[5] - bb[2]];
      const el = { mat: e.mat, tint: e.tint || [255, 255, 255], tint2: e.tint2 || e.tint || [255, 255, 255], grain: e.grain ?? -1, thin: dim.indexOf(Math.min(...dim)), lo: bb.slice(0, 3), hi: bb.slice(3), rebar: e.rebar || 0, barR: e.barR, bld: e.bld || null, leaves: e.leaves, hp: e.hp || 0, gy: e.gy || 0, fuel: e.fuel };
      if (e.bld && !e.bld.ps) { e.bld.ps = new Set(); e.bld.S = new Stress(); }
      const p = this.newPiece(e.poly, el, { grounded: !!e.grounded, decor: e.decor || null, tag: e.tag });
      this.collider(p, null); this.setStatic(p, true); this.mesh(p); made.push(p);
      if (e.bld) { let b = e.bld; if (!this.buildings.has(b.id)) { this.buildings.set(b.id, b); b.dirty = false; b.next = 0; } }
    }
    // связи между соседними элементами — по реальной площади касания
    const cell = 3, grid = new Map();
    for (const p of made) {
      if (!p.el.bld) continue;
      const b = p.bb, seen = new Set();
      for (let x = Math.floor((b[0] - .02) / cell); x <= Math.floor((b[3] + .02) / cell); x++)
        for (let y = Math.floor((b[1] - .02) / cell); y <= Math.floor((b[4] + .02) / cell); y++)
          for (let z = Math.floor((b[2] - .02) / cell); z <= Math.floor((b[5] + .02) / cell); z++) {
            const k = (x + 200) * 1e6 + (y + 200) * 1e3 + z + 200; let g = grid.get(k); if (!g) grid.set(k, g = []);
            for (const q of g) if (q.el.bld === p.el.bld && !seen.has(q)) {
              seen.add(q); const a = q.bb;
              if (a[0] > b[3] + .02 || a[3] < b[0] - .02 || a[1] > b[4] + .02 || a[4] < b[1] - .02 || a[2] > b[5] + .02 || a[5] < b[2] - .02) continue;
              const c = contact(q.poly, p.poly); if (c) this.bond(q, p, c.area, c.c, c.n, 1, c.parts);
            }
            g.push(p);
          }
    }
    for (const b of this.buildings.values()) { // исходное равновесие: с него начинается любой пересчёт
      const arr = [...b.ps]; if (!arr.length) continue; const S = b.S; b.n0 = arr.length; b.act = false;
      const lost = S.build(arr); b.badLost = lost.length; for (const p of lost) p.floating = true;
      S.iterate(1500); S.eval((x, r) => { x.f = Math.max(1, r * 1.45) * (b.str || 1); }, 0); // целое здание стоит с запасом
    }
    return made;
  }

  // ---------- тела ----------
  xfOf(p) { if (!p.body) return { q: { x: 0, y: 0, z: 0, w: 1 }, o: [0, 0, 0], t: { x: 0, y: 0, z: 0 } }; const b = p.body; return { q: b.rb.rotation(), o: b.o, t: b.rb.translation() }; }
  toWorld(xf, c) { const r = qrot(xf.q, c[0] - xf.o[0], c[1] - xf.o[1], c[2] - xf.o[2]); return [r[0] + xf.t.x, r[1] + xf.t.y, r[2] + xf.t.z]; }
  toRest(xf, p) { const r = qrot(qinv(xf.q), p[0] - xf.t.x, p[1] - xf.t.y, p[2] - xf.t.z); return [r[0] + xf.o[0], r[1] + xf.o[1], r[2] + xf.o[2]]; }

  // новое динамическое тело из кусков (их старые коллайдеры снимаются)
  makeBody(ps, xf, lv, av) {
    let m = 0; const o = [0, 0, 0];
    for (const p of ps) { m += p.mass; o[0] += p.c[0] * p.mass; o[1] += p.c[1] * p.mass; o[2] += p.c[2] * p.mass; }
    if (!(m > 0)) { for (const p of ps) this.kill(p); return null; }
    o[0] /= m; o[1] /= m; o[2] /= m;
    const t = this.toWorld(xf, o), D = this.R.RigidBodyDesc.dynamic().setTranslation(t[0], t[1], t[2]).setRotation(xf.q)
      .setLinvel(lv[0], lv[1], lv[2]).setAngvel({ x: av[0], y: av[1], z: av[2] }).setAngularDamping(0.25).setLinearDamping(0.03);
    if (Math.hypot(lv[0], lv[1], lv[2]) > 14 && m > 40) D.setCcdEnabled(true);
    const rb = this.w.createRigidBody(D);
    const B = { rb, o, pieces: new Set(ps), mass: m, born: this.time, still: 0, joints: new Set(), pre: lv.slice() };
    this.bodies.add(B); this.byBody.set(rb.handle, B);
    for (const p of ps) {
      const was = p.body; this.dropCollider(p); this.setStatic(p, false);
      if (p.joints) for (const j of [...p.joints]) this.dropJoint(j); // подвес держится за неподвижный кусок
      if (was) was.pieces.delete(p); else { if (p.el.bld) p.el.bld.dirty = true; this.state.push(p.id, 1); }
      p.body = B; p.grounded = false;
      if (!this.collider(p, B)) { this.kill(p); }
    }
    return B.pieces.size ? B : null;
  }
  killBody(B) {
    if (!this.bodies.has(B)) return;
    for (const j of [...B.joints]) this.dropJoint(j);
    this.bodies.delete(B); this.byBody.delete(B.rb.handle); this.w.removeRigidBody(B.rb);
  }
  dropJoint(j) {
    if (!this.joints.has(j)) return;
    this.joints.delete(j); j.B.joints.delete(j); j.p.joints?.delete(j);
    if (this.bodies.has(j.B)) this.w.removeImpulseJoint(j.j, true);
  }
  // развалить тело на связные части
  splitBody(B) {
    if (!this.bodies.has(B) || B.pieces.size < 2) return;
    const comps = [], seen = new Set();
    for (const s of B.pieces) if (!seen.has(s)) {
      const c = [s]; seen.add(s); let m = s.mass;
      for (let i = 0; i < c.length; i++) for (const b of c[i].bonds) { const o = b.a === c[i] ? b.b : b.a; if (!seen.has(o) && o.body === B) { seen.add(o); c.push(o); m += o.mass; } }
      comps.push([m, c]);
    }
    if (comps.length < 2) return;
    comps.sort((a, b) => b[0] - a[0]);
    const xf = { q: B.rb.rotation(), o: B.o, t: B.rb.translation() }, v = B.rb.linvel(), w = B.rb.angvel(), com = B.rb.worldCom(), crowd = this.crowd(), rnd = this.rnd;
    for (let i = 1; i < comps.length; i++) {
      const c = comps[i][1]; let o = [0, 0, 0];
      if (c.length === 1 && comps[i][0] < (crowd - 0.6) * 260 && rnd() < crowd) { this.pulverize(c[0], [v.x, v.y, v.z], xf); continue; }
      for (const p of c) for (let k = 0; k < 3; k++) o[k] += p.c[k] * p.mass / comps[i][0];
      const x = this.toWorld(xf, o), r = [x[0] - com.x, x[1] - com.y, x[2] - com.z];
      this.makeBody(c, xf, [v.x + w.y * r[2] - w.z * r[1], v.y + w.z * r[0] - w.x * r[2], v.z + w.x * r[1] - w.y * r[0]], [w.x, w.y, w.z]);
    }
    if (this.bodies.has(B)) B.mass = comps[0][0];
  }

  // ---------- фрактура ----------
  // Зёрна Вороного: густо у точки удара, редко вдали. Возвращает ячейки-куски.
  fracture(p, pr, R, dens = 1) {
    const rnd = this.rnd, b = p.bb, m = p.el.mat, seeds = [], S = Math.min(b[3] - b[0], b[4] - b[1], b[5] - b[2]);
    const th = [0, 1, 2].map((k) => (b[k + 3] - b[k] <= S * 1.05 && S < R * 0.9 ? 1 : 0)); // тонкие оси
    const put = (x) => { if (inside(p.poly, x[0], x[1], x[2], 1e-3)) { for (const s of seeds) if (Math.hypot(s[0] - x[0], s[1] - x[1], s[2] - x[2]) < 0.05) return false; seeds.push(x); return true; } return false; };
    const pick = (r0, r1) => {
      const x = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        const lo = Math.max(b[k], pr[k] - r1), hi = Math.min(b[k + 3], pr[k] + r1);
        if (hi <= lo) return null;
        x[k] = th[k] ? (b[k] + b[k + 3]) / 2 + (rnd() - 0.5) * S * 0.55 : lo + (hi - lo) * rnd();
      }
      const d = Math.hypot(x[0] - pr[0], x[1] - pr[1], x[2] - pr[2]);
      return d >= r0 && d <= r1 ? x : null;
    };
    const big = Math.max(1, R / 1.6);
    let want = Math.round(m.inner * big * dens), tries = want * 4;
    while (want > 0 && tries-- > 0) { const r = R * (0.25 + 0.85 * Math.sqrt(rnd())), x = pick(0, r); if (x && put(x)) want--; }
    want = Math.round(7 * dens); tries = 28;
    while (want > 0 && tries-- > 0) { const x = pick(R, R * 2.1); if (x && put(x)) want--; }
    // дальняя часть — крупные куски
    want = Math.min(9, Math.round(p.diag / m.far)); tries = 30;
    while (want > 0 && tries-- > 0) { const x = pick(R * 2, 1e3); if (x && put(x)) want--; }
    if (seeds.length < 2) { tries = 40; while (seeds.length < 3 && tries-- > 0) { const x = pick(0, 1e3); if (x) put(x); } }
    if (seeds.length < 2) return null;
    let s = null; if (p.el.grain >= 0 && (m === MATS.wood)) { s = [1, 1, 1]; s[p.el.grain] = 0.2; }
    return this.replace(p, voronoi(p.poly, seeds, m.raw, s));
  }
  // заменить кусок набором ячеек, пересчитав связи
  replace(p, cells) {
    const body = p.body, made = new Array(cells.length).fill(null), out = [];
    if (this.free.length < cells.length + 64) return null;
    const outer = []; for (const b of p.bonds) outer.push([b.a === p ? b.b : b.a, b]);
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]; if (!c) continue;
      const q = this.newPiece(c, p.el, { gen: (p.gen || 0) + 1, tag: p.tag, body });
      if (p.u && !body) { const u = p.u, x = q.c[0] - p.c[0], y = q.c[1] - p.c[1], z = q.c[2] - p.c[2]; q.u = Float32Array.of(u[0] + u[4] * z - u[5] * y, u[1] + u[5] * x - u[3] * z, u[2] + u[3] * y - u[4] * x, u[3], u[4], u[5]); }
      if (q.vol < 2e-5) { this.pieces.delete(q); this.byId[q.id] = null; this.free.push(q.id); continue; }
      q.grounded = p.grounded && q.bb[1] < (p.el.gy || 0) + 0.03; made[i] = q; out.push(q);
    }
    const ctr = [0, 0, 0];
    for (let i = 0; i < cells.length; i++) {
      const q = made[i]; if (!q) continue;
      for (const f of q.poly.f) if (f.nb > i && made[f.nb]) { const a = faceArea(q.poly.v, f.i, ctr); this.bond(q, made[f.nb], a, ctr.slice(), f.n, 1, [[q.poly.v, f.i]]); }
      for (const [o, b] of outer) {
        const x = o.bb, y = q.bb;
        if (x[0] > y[3] + .02 || x[3] < y[0] - .02 || x[1] > y[4] + .02 || x[4] < y[1] - .02 || x[2] > y[5] + .02 || x[5] < y[2] - .02) continue;
        const c = contact(q.poly, o.poly); if (c) this.bond(q, o, c.area, c.c, c.n, b.k, c.parts, b.f);
      }
    }
    if (p.decor) { // накладные детали (рамы, карнизы, трубы) режутся по границам осколков: каждому — свой кусок
      const near = (c) => { let best = null, bd = 0.36; for (const q of out) { let s = 0; for (let k = 0; k < 3; k++) { const e = Math.max(q.bb[k] - c[k], 0, c[k] - q.bb[k + 3]); s += e * e; } if (s < bd) { bd = s; best = q; if (!s && inside(q.poly, c[0], c[1], c[2])) break; } } return best; };
      const give = (d, dep) => {
        const b = d.b ||= aabb(d.poly), c = [0, 1, 2].map((k) => (b[k] + b[k + 3]) / 2); let ax = 0; for (let k = 1; k < 3; k++) if (b[k + 3] - b[k] > b[ax + 3] - b[ax]) ax = k; const len = b[ax + 3] - b[ax];
        if (len > 0.3 && dep < 5) {
          const u = c.slice(), v = c.slice(); u[ax] = b[ax] + len * 0.12; v[ax] = b[ax + 3] - len * 0.12;
          if (near(u) !== near(v) || near(u) !== near(c)) { const n = [0, 0, 0]; n[ax] = 1; const t = d.poly.f[0].tag, l = clip(d.poly, n[0], n[1], n[2], c[ax], t), h = clip(d.poly, -n[0], -n[1], -n[2], -c[ax], t); for (const x of [l, h]) if (x && x.f.length > 3) give({ poly: x, tint: d.tint, grain: d.grain }, dep + 1); return; }
        }
        const q = near(c); if (q) (q.decor ||= []).push(d);
      };
      for (const d of p.decor) give(d, 0);
    }
    for (const q of out) { if (body) body.pieces.add(q); else this.setStatic(q, true); this.collider(q, body); this.mesh(q); if (body) this.state.push(q.id, 1); }
    this.kill(p);
    if (p.el.bld && !body) p.el.bld.dirty = true;
    this.touched.add(p.el.bld);
    return out;
  }
  // мелочь превращается в частицы и пыль
  pulverize(p, vel, xf) {
    const x = this.toWorld(xf || this.xfOf(p), p.c);
    this.events.push({ t: 'debris', p: x, v: vel || [0, 0, 0], vol: p.vol, m: p.el.mat.id, tint: p.el.tint, r: p.diag / 2, fl: this.floorUnder(x) });
    this.kill(p);
  }
  floorUnder(x) {
    if (this.frame !== this._ff) { this._ff = this.frame; this._fc = new Map(); }
    const k = Math.round(x[0]) * 7919 + Math.round(x[2]) * 104729 + Math.round(x[1] / 2) * 13;
    let y = this._fc.get(k); if (y !== undefined) return y;
    const ray = new this.R.Ray({ x: x[0], y: x[1], z: x[2] }, { x: 0, y: -1, z: 0 });
    const r = this.w.castRay(ray, 60, false, undefined, grp(0xffff, G_STATIC));
    y = r ? x[1] - r.timeOfImpact : 0; this._fc.set(k, y); return y;
  }

  // Удар по конкретному куску: pw — точка в мире, R — радиус разрушения
  breakPiece(p, pw, R, kick, o = {}) {
    if (p.dead) return;
    const m = p.el.mat, xf = this.xfOf(p), pr = this.toRest(xf, pw), rnd = this.rnd, body = p.body;
    if (m.whole) { // столбы и металл не колются, а срываются с основания
      if (!body) this.detach([p, ...this.kin(p)], kick); return;
    }
    if (p.diag < 0.42 || p.vol < 0.0035) {
      if (R > p.diag * 0.6 && rnd() < 0.6) return this.pulverize(p, kick && kick(this.toWorld(xf, p.c), p.mass), xf);
      if (!body) this.detach([p], kick); else { for (const b of [...p.bonds]) this.unbond(b); this.splitBody(body); }
      return;
    }
    const crowd = this.crowd(), cells = this.fracture(p, pr, R, (o.dens || 1) * clamp(1.5 - crowd, 0.35, 1)); if (!cells) return;
    const loose = [];
    for (const q of cells) {
      if (q.dead) continue;
      const d = Math.hypot(q.c[0] - pr[0], q.c[1] - pr[1], q.c[2] - pr[2]);
      if (d < R * (0.78 + 0.38 * rnd()) || m === MATS.glass) {
        const pv = m.pulv * (1.25 - d / (R + 0.01)) + (q.diag < 0.36 ? 0.4 : 0) + Math.max(0, crowd - 0.6) * 1.6;
        if (rnd() < pv && q.vol < Math.max(0.2, (crowd - 0.8) * 0.8)) { this.pulverize(q, kick && kick(this.toWorld(xf, q.c), q.mass), xf); continue; }
        loose.push(q);
      } else if (d < R * 1.9) for (const b of q.bonds) b.k *= 0.75 + 0.25 * rnd(); // трещины ослабляют связи
    }
    if (!loose.length) { if (body) this.splitBody(body); return; }
    if (body) {
      const set = new Set(loose);
      for (const q of loose) for (const b of [...q.bonds]) { const n = b.a === q ? b.b : b.a; if (!set.has(n) || rnd() < 0.85) this.unbond(b); }
      this.splitBody(body);
    } else for (const q of loose) if (!q.dead) {
      const near = m === MATS.concrete && rnd() < 0.55 ? this.hangSpot(q, set1(loose)) : null;
      const B = this.detach([q], near ? null : kick);
      if (near && B) this.hang(B, near, q);
    }
  }
  kin(p) { // весь столб целиком (все связанные металлические куски)
    const s = new Set([p]), a = [p]; for (let i = 0; i < a.length; i++) for (const b of a[i].bonds) { const o = b.a === a[i] ? b.b : b.a; if (!s.has(o) && !o.body && o.el.mat.whole) { s.add(o); a.push(o); } }
    a.shift(); return a;
  }
  hangSpot(q, loose) { let best = null; for (const b of q.bonds) { const o = b.a === q ? b.b : b.a; if (o.body || o.dead || loose.has(o) || o.el !== q.el || b.area < 0.02) continue; if (!best || b.area > best.b.area) best = { b, o }; } return best; }
  hang(B, s, q) { // обломок повисает на арматуре
    if (this.joints.size > 70) return;
    const c = s.b.c, J = this.R.JointData.spherical({ x: c[0], y: c[1], z: c[2] }, { x: c[0] - B.o[0], y: c[1] - B.o[1], z: c[2] - B.o[2] });
    const j = { j: this.w.createImpulseJoint(J, this.anchor, B.rb, true), B, p: s.o, until: this.time + 8 + this.rnd() * 60 };
    B.rb.setAngularDamping(1.1); B.joints.add(j); (s.o.joints ||= new Set()).add(j); this.joints.add(j);
  }
  detach(ps, kick) {
    ps = ps.filter((p) => !p.dead && !p.body); if (!ps.length) return null;
    const set = new Set(ps); let m = 0; const c = [0, 0, 0];
    for (const p of ps) { m += p.mass; for (let k = 0; k < 3; k++) c[k] += p.c[k] * p.mass; for (const b of [...p.bonds]) if (!set.has(b.a) || !set.has(b.b)) this.unbond(b); }
    for (let k = 0; k < 3; k++) c[k] /= m;
    const v = kick ? kick(c, m) : [0, 0, 0], r = this.rnd, s = Math.min(9, Math.hypot(v[0], v[1], v[2]) * 0.8);
    return this.makeBody(ps, this.xfOf(ps[0]), v, [(r() - .5) * s, (r() - .5) * s, (r() - .5) * s]);
  }

  // ---------- удары ----------
  distBB(b, x, y, z) { const dx = Math.max(b[0] - x, 0, x - b[3]), dy = Math.max(b[1] - y, 0, y - b[4]), dz = Math.max(b[2] - z, 0, z - b[5]); return Math.sqrt(dx * dx + dy * dy + dz * dz); }
  // Общий удар с энергией E (Дж). Радиус дыры зависит от энергии и материала.
  strike(pw, dir, E, o = {}) {
    const near = [], glassK = o.blast ? 6 : 0.6, rnd = this.rnd;
    const Rm = (m) => Math.cbrt(E / m.tough);
    for (const p of this.statics) {
      const m = p.el.mat, R = Rm(m) * (m === MATS.glass ? 1 : 1), d = this.distBB(p.bb, pw[0], pw[1], pw[2]);
      if (m === MATS.glass ? d < Math.min(R, Rm(MATS.concrete) * glassK) : d < R * (m.whole ? 2 : 0.96)) near.push([d, p, R]);
    }
    for (const B of this.bodies) {
      const t = B.rb.translation(); if (Math.hypot(t.x - pw[0], t.y - pw[1], t.z - pw[2]) > 9) continue;
      const x = this.toRest({ q: B.rb.rotation(), o: B.o, t }, pw);
      for (const p of B.pieces) { const R = Rm(p.el.mat), d = this.distBB(p.bb, x[0], x[1], x[2]); if (d < R * 0.8 && !p.el.mat.whole) near.push([d, p, R]); }
    }
    near.sort((a, b) => a[0] - b[0]);
    const V = o.v || 9;
    let glassN = 0;
    this.jobs.push({ i: 0, near, fn: (d, p, R) => {
      if (p.el.hp > 0) { p.el.hp -= E * (o.blast ? 1.4 : 1); if (p.el.hp > 0) return; } // столбы и стволы держат несколько ударов
      const kick = (x, m) => {
        const dx = x[0] - pw[0], dy = x[1] - pw[1], dz = x[2] - pw[2], l = Math.hypot(dx, dy, dz) || 1, f = V * (0.35 + 0.9 * rnd()) * clamp(1.3 - l / (R * 1.8), 0.15, 1.3) * clamp(Math.pow(60 / (m + 6), 0.22), 0.45, 1.5);
        const out = o.blast ? 0.75 : 0.25, th = o.blast ? 0.45 : 0.9;
        return [(dx / l * out + dir[0] * th + (rnd() - .5) * .5) * f, (dy / l * out + dir[1] * th + (rnd() - .3) * .5) * f, (dz / l * out + dir[2] * th + (rnd() - .5) * .5) * f];
      };
      if (p.el.mat === MATS.glass) {
        const fall = d / (Rm(MATS.concrete) * glassK); if (rnd() < fall * fall * 0.8) return;
        this.events.push({ t: 'glass', p: this.toWorld(this.xfOf(p), p.c), a: p.vol });
        if (glassN++ > 3) { this.pulverize(p, kick(p.c, 5)); return; }
        this.breakPiece(p, [clamp(pw[0], p.bb[0], p.bb[3]), clamp(pw[1], p.bb[1], p.bb[4]), clamp(pw[2], p.bb[2], p.bb[5])], 0.6, kick); return;
      }
      this.breakPiece(p, pw, R, kick, o);
    } });
    this.runJobs();
    return near.length;
  }
  // Раскол стоит миллисекунды, поэтому большие взрывы дорабатываются за несколько шагов: ближние куски первыми
  runJobs() {
    while (this.jobs.length) {
      const j = this.jobs[0];
      while (j.i < j.near.length) { if (performance.now() > this.deadline) return; const [d, p, R] = j.near[j.i++]; if (!p.dead) j.fn(d, p, R); }
      this.jobs.shift();
    }
  }
  // Тяжёлый заряд внутри здания: ударная волна надрывает соединения далеко за пределами воронки, дальше дом ломает собственный вес
  shock(pw, R, k) {
    for (const b of this.buildings.values()) { if (!b.S || !b.ps?.size) continue; let hit = false; for (const x of b.S.bonds) { if (x.gone || !x.c) continue; const d = Math.hypot(x.c[0] - pw[0], (x.c[1] - pw[1]) * .8, x.c[2] - pw[2]); if (d > R) continue; x.f *= 1 - k * (1 - (d / R) ** 2); hit = true; } if (hit) b.dirty = true; }
  }
  explode(pw, dir, E) {
    this.events.push({ t: 'boom', p: pw, E, d: dir });
    this.strike(pw, dir, E, { blast: true, v: 11 * Math.cbrt(E / 110000) });
    const Rs = 9 * Math.cbrt(E / 110000);
    for (const B of this.bodies) {
      if (B.born === this.time) continue;
      const c = B.rb.worldCom(), dx = c.x - pw[0], dy = c.y - pw[1], dz = c.z - pw[2], l = Math.hypot(dx, dy, dz); if (l > Rs) continue;
      const f = (1 - l / Rs) ** 2, dv = clamp(2600 * f * Math.cbrt(E / 110000) / Math.pow(B.mass + 20, 0.62), 0, 24);
      const v = B.rb.linvel(); B.rb.setLinvel({ x: v.x + dx / l * dv, y: v.y + (dy / l + 0.35) * dv, z: v.z + dz / l * dv }, true);
      const a = Math.min(8, dv), r = this.rnd; B.rb.setAngvel({ x: (r() - .5) * a, y: (r() - .5) * a, z: (r() - .5) * a }, true);
      for (const j of [...B.joints]) if (f > 0.15) this.dropJoint(j);
    }
    if (this.onBlast) this.onBlast(pw, E, Rs);
  }

  // ---------- обрушение ----------
  // Для каждого потревоженного здания: пересобрать граф, досчитать равновесие, сломать перегруженные связи, отпустить оторванное.
  structure() {
    const act = []; for (const b of this.buildings.values()) if (b.dirty || b.act) act.push(b);
    if (!act.length) return; const rnd = this.rnd, t0 = performance.now(), share = (this.rush ? 7 : 4.5) / act.length; this.rush = false;
    act.sort((a, b) => (a.last || 0) - (b.last || 0));
    for (const b of act) {
      const S = b.S; if (performance.now() - t0 > 8) break; let slow = false; if (act.length > 1 && this.views && b.ps.size) { const q = b.at ||= b.ps.values().next().value.c; slow = this.views.every((v) => Math.hypot(q[0] - v[0], q[2] - v[2]) > this.farR + 25); if (slow && (this.frame + (b.id || 0)) % 3) continue; } b.last = this.frame; // далёкие здания считаем реже
      if (b.dirty && this.time >= (b.next || 0) && (!b.act || b.judged || this.time > b.late)) {
        for (const p of S.nodes) if (p.body || p.dead) p.k = -1;
        for (const x of S.bonds) if (x.w < 1) x.w *= 0.7; // разгруженная связь отдыхает
        b.dirty = false; b.judged = false; b.next = this.time + 0.045; b.late = this.time + 0.3; if (!b.ps.size) { b.act = false; continue; }
        const lost = S.build([...b.ps]).filter((p) => !p.floating); b.act = true; if (lost.length) this.dropIsland(lost);
      }
      if (!b.act) continue;
      S.iterate(80, performance.now() + share); if (b.hot > 30) this.rush = true;
      if (S.res > RES && S.it < 160) continue; // пока нагрузка не разошлась, судить рано
      if ((this.frame + (b.id || 0)) % 3 && !slow) continue;
      const fail = []; let hot = 0; b.judged = true;
      const top = S.eval(), cut = Math.max(1, Math.min(top * 0.4, CUT));
      S.eval((x, ra, kind) => {
        if (x.gone || x.a.dead || x.b.dead || x.a.body || x.b.body) return; hot++; if (ra < cut) return; // сперва сдаются самые перегруженные
        const w = x.w; x.w += Math.min(0.8, (ra - 1) * 0.33 + 0.03);
        if (w < 0.3 && x.w >= 0.3 && rnd() < 0.3) this.events.push({ t: 'creak', p: x.c, m: x.a.el.mat.id, s: Math.min(1, x.area) });
        if (x.w >= 1) { x.kind = kind; x.r = ra; fail.push(x); }
      });
      b.hot = hot; if (!hot && S.res < 4e-4 && !b.dirty) { b.act = false; continue; }
      if (!fail.length) continue;
      fail.sort((x, y) => y.r - x.r); let n = 0;
      for (const x of fail) {
        if (x.gone || x.a.dead || x.b.dead) continue; if (n++ > 260) break; const quick = n > 14 || (n > 3 && performance.now() > this.deadline);
        b.dirty = true; const A = x.a, B = x.b, g = A.el.mat === MATS.glass ? A : B.el.mat === MATS.glass ? B : null;
        if (g) { this.events.push({ t: 'glass', p: g.c, a: g.vol }); if (quick) this.pulverize(g); else this.breakPiece(g, x.c, 0.6, null); continue; }
        const free = (p) => (p.gen || 0) < 2 && !p.el.mat.whole && p.diag > 2.3; let q = free(A) && (!free(B) || A.diag > B.diag) ? A : free(B) ? B : null;
        if (quick) { this.unbond(x); continue; }
        if (x.kind === 1 && !x.a.grounded) { const p = A.mass < B.mass ? A : B; if (p.vol > 0.004 && p.diag < 6) { this.crush(p); continue; } }
        if (q) { // крупный элемент трескается там, где не выдержал
          const t = 0.12 + 0.25 * rnd(), at = [0, 1, 2].map((i) => x.c[i] + (q.c[i] - x.c[i]) * t); this.events.push({ t: 'crack', p: x.c, m: q.el.mat.id, s: Math.min(1, x.area) });
          const cells = this.fracture(q, at, 0.45, 0.32); if (cells) { for (const c of cells) for (const y of c.bonds) if (Math.hypot(y.c[0] - x.c[0], y.c[1] - x.c[1], y.c[2] - x.c[2]) < 0.8) y.w = Math.max(y.w, 0.5); continue; }
        }
        if (rnd() < 0.4) this.events.push({ t: 'crack', p: x.c, m: A.el.mat.id, s: Math.min(1, x.area) }); this.unbond(x);
      }
    }
  }
  crush(p) { // перегруженная опора крошится
    const rnd = this.rnd, c = p.c.slice();
    this.events.push({ t: 'crush', p: c, m: p.el.mat.id, s: Math.min(1, p.vol) });
    if (p.el.mat.whole || p.diag < 0.5) { this.detach([p]); return; }
    this.breakPiece(p, [c[0] + (rnd() - .5) * .3, c[1] + (rnd() - .5) * p.diag * .3, c[2] + (rnd() - .5) * .3], clamp(p.diag * 0.35, 0.5, 1.3),
      (x) => [(x[0] - c[0]) * 2 + (rnd() - .5) * 2, rnd() * -1, (x[2] - c[2]) * 2 + (rnd() - .5) * 2], { dens: 0.75 });
  }
  // Оторванная часть здания: сначала трескается, потом разбивается на кластеры неправильной формы
  dropIsland(ps) {
    const rnd = this.rnd; if (!ps.length) return;
    const lowest = ps.slice().sort((a, b) => a.bb[1] - b.bb[1]); let cracks = 0; const all = new Set(ps), t0 = performance.now();
    for (const p of lowest) {
      if (cracks >= 26 || performance.now() > Math.max(this.deadline, t0 + 3)) break;
      if (p.diag < 2.4 || p.el.mat.whole || p.el.mat === MATS.glass || rnd() < 0.35) continue;
      const b = p.bb, x = [0, 1, 2].map((k) => b[k] + (b[k + 3] - b[k]) * (0.2 + 0.6 * rnd()));
      const c = this.fracture(p, x, 0.5, 0.3); if (c) { cracks++; all.delete(p); for (const q of c) all.add(q); }
    }
    const big = 1 + 2 * clamp(this.crowd() - 0.3, 0, 1), left = new Set(all); let mass = 0, cx = 0, cy = 0, cz = 0;
    while (left.size) {
      const s = left.values().next().value, comp = [s]; left.delete(s);
      for (let i = 0; i < comp.length; i++) for (const b of comp[i].bonds) { const o = b.a === comp[i] ? b.b : b.a; if (left.has(o)) { left.delete(o); comp.push(o); } }
      for (const p of comp) { mass += p.mass; cx += p.c[0] * p.mass; cy += p.c[1] * p.mass; cz += p.c[2] * p.mass; }
      // кластеры: случайный рост по графу связей
      const k = comp.length <= 40 ? 1 : Math.max(1, Math.round(comp.length / ((13 + rnd() * 12) * big))), lab = new Map(), q = [], groups = [];
      for (let i = 0; i < k; i++) { const p = comp[Math.floor(rnd() * comp.length)]; if (!lab.has(p)) { lab.set(p, groups.length); q.push(p); groups.push([p]); } }
      while (q.length) {
        const i = Math.floor(rnd() * q.length), p = q[i], opts = []; for (const b of p.bonds) { const o = b.a === p ? b.b : b.a; if (!o.body && !lab.has(o) && all.has(o)) opts.push(o); }
        if (!opts.length) { q[i] = q[q.length - 1]; q.pop(); continue; }
        const o = opts[Math.floor(rnd() * opts.length)]; lab.set(o, lab.get(p)); groups[lab.get(p)].push(o); q.push(o);
      }
      for (const g of groups) { // крайний бетонный кластер может повиснуть на арматуре
        let spot = null; const gs = new Set(g);
        if (g.length < 9) for (const p of g) if (p.el.mat === MATS.concrete && p.el.rebar) { spot = this.hangSpot(p, gs); if (spot && !all.has(spot.o)) break; spot = null; }
        const B = this.detach(g, null); if (B && spot && B.mass < 9000 && rnd() < 0.6) this.hang(B, spot);
      }
    }
    if (mass > 3000) this.events.push({ t: 'collapse', p: [cx / mass, cy / mass, cz / mass], mass, n: ps.length });
  }

  // ---------- соударения ----------
  contacts(dt) {
    const list = this.hits; list.length = 0;
    this.eq.drainContactForceEvents((e) => {
      const F = e.totalForceMagnitude(), h1 = e.collider1(), h2 = e.collider2(), a = this.byCol.get(h1), b = this.byCol.get(h2);
      const m1 = a?.body ? a.body.mass : this.extraMass?.(h1) || Infinity, m2 = b?.body ? b.body.mass : this.extraMass?.(h2) || Infinity;
      if (this.isNpc && (this.isNpc(h1) || this.isNpc(h2))) { const o = this.isNpc(h1) ? b : a; if (!o || o.body) list.push({ a: null, b: null, h1, h2, v: 0, E: 0, m: 0, npc: true }); return; } // люди стен не ломают
      const me = m1 === Infinity ? m2 : m2 === Infinity ? m1 : m1 * m2 / (m1 + m2); if (!(me < Infinity)) return;
      const J = F * dt, v = J / me; if (v < 0.9) return;
      list.push({ a, b, h1, h2, v, E: Math.min(J * J / (2 * me), 2.5e6), m: me });
    });
    list.sort((x, y) => y.E - x.E);
    let n = 0, snd = 0;
    for (const h of list) {
      const { a, b } = h; let pt = null; if (h.npc) { this.onHit?.(h); continue; }
      const at = () => { if (pt) return pt; const c1 = this.w.getCollider(h.h1), c2 = this.w.getCollider(h.h2);
        if (c1 && c2) this.w.contactPair(c1, c2, (m) => { if (!pt && m.numSolverContacts() > 0) { const s = m.solverContactPoint(0); if (s) pt = [s.x, s.y, s.z]; } });
        if (!pt) { const p = a && !a.dead ? a : b; if (p) pt = this.toWorld(this.xfOf(p), p.c); else { const c = c1 || c2, t = c ? c.translation() : { x: 0, y: -20, z: 0 }; pt = [t.x, t.y, t.z]; } } return pt; };
      if ((a && a.dead) || (b && b.dead)) continue;
      if (snd < 10 && h.v > 2 && h.E > 400) { snd++; const p = at(); this.events.push({ t: 'thud', p, E: h.E, m: (a && !a.body ? a : b || a)?.el.mat.id ?? 0, v: h.v }); }
      if (n > 9 || performance.now() > this.deadline) { if (snd >= 10) break; continue; }
      if (this.onHit) this.onHit(h, at);
      for (const p of [a, b]) {
        if (!p || p.dead) continue; const m = p.el.mat;
        if (h.v < m.vBreak || this.time - p.born < 0.12 || m.whole) continue;
        const half = p.body ? 0.5 : 0.8; // часть энергии уходит во второй кусок
        const R = Math.min(Math.cbrt(h.E * half / m.tough), 2.4);
        if (R < 0.24 && m !== MATS.glass) continue;
        const x = at(), other = p === a ? b : a, st = !p.body; n++;
        if (m === MATS.glass) this.events.push({ t: 'glass', p: x, a: p.vol });
        if (p.body && p.diag > 0.42) { // удар передаётся соседям по кластеру — он растрескивается
          const xr = this.toRest(this.xfOf(p), x), B = p.body;
          for (const q of B.pieces) if (q !== p) { const d = this.distBB(q.bb, xr[0], xr[1], xr[2]); if (d < R * 1.6) for (const bd of [...q.bonds]) if (Math.hypot(bd.c[0] - xr[0], bd.c[1] - xr[1], bd.c[2] - xr[2]) < R * 1.6 && this.rnd() < 0.75) this.unbond(bd); }
        }
        if (p.body && p.body.pieces.size > 3 && h.v > 3.5) { // жёсткий удар растрескивает весь кусок здания, а не только точку касания
          const pb = clamp((h.v - 3) / 16, 0, 0.6); for (const q of p.body.pieces) for (const bd of [...q.bonds]) if (bd.a === q && this.rnd() < pb * (bd.a.el === bd.b.el ? 0.35 : 1) * (q.el.mat === MATS.wood ? 0.5 : 1)) this.unbond(bd);
        }
        this.breakPiece(p, x, R, st ? () => [0, -h.v * 0.3, 0] : null, { dens: 0.6 });
        // пробив перекрытие, масса сохраняет часть скорости, а не замирает на каждом этаже
        if (st && other && other.body && this.bodies.has(other.body)) { const B = other.body, v = B.rb.linvel(), k = 0.62; B.rb.setLinvel({ x: v.x + (B.pre[0] - v.x) * k, y: v.y + (B.pre[1] - v.y) * k, z: v.z + (B.pre[2] - v.z) * k }, true); }
      }
    }
  }

  // ---------- шаг ----------
  step(dt) {
    this.frame++; this.time += dt;
    const T0 = performance.now();
    for (const B of this.bodies) if (!B.rb.isSleeping()) { const v = B.rb.linvel(); B.pre[0] = v.x; B.pre[1] = v.y; B.pre[2] = v.z; }
    this.w.timestep = dt; this.w.step(this.eq);
    const T1 = performance.now(); this.deadline = T1 + (this.ema > 14 ? 3.5 : 6);
    this.runJobs(); this.contacts(dt); const T2 = performance.now();
    this.structure(); const T3 = performance.now();
    this.cleanup(dt);
    const s = this.stats, k = 0.1; s.phys = (s.phys || 0) * (1 - k) + (T1 - T0) * k; s.hit = (s.hit || 0) * (1 - k) + (T2 - T1) * k; s.str = (s.str || 0) * (1 - k) + (T3 - T2) * k;
    const T4 = performance.now(); this.deadline = T4 + 6; // запас для ударов, которые придут до следующего шага
    // предел числа тел подстраивается под реальную скорость процессора
    this.ema += (T4 - T0 - this.ema) * 0.08;
    if (this.ema > 12.5) this.cap = Math.max(140, this.cap * 0.985); else if (this.ema < 9 && this.cap < this.maxBodies) this.cap *= 1.006;
    this.cap = Math.min(this.cap, this.maxBodies);
    const it = this.ema > 12 ? 2 : this.ema > 9 ? 3 : 4; if (it !== this.iters && this.frame % 20 === 0) { this.iters = it; this.w.numSolverIterations = it; }
    s.maxStep = Math.max(s.maxStep || 0, T4 - T0); s.cap = this.cap;
  }
  cleanup(dt) {
    let awake = 0; const crowd = this.crowd(), over = crowd > 0.8;
    for (const j of this.joints) if (this.time > j.until || j.p.dead) this.dropJoint(j);
    for (const B of this.bodies) {
      const sl = B.sl = B.rb.isSleeping();
      if (sl) B.still += dt; else {
        awake++; const v = B.pre, s2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2]; // почти замершие обломки усыпляем сами: куча затихает быстрее
        if (s2 < 0.03) { B.calm = (B.calm || 0) + dt; if (B.calm > 0.9) { const w = B.rb.angvel(); if (w.x * w.x + w.y * w.y + w.z * w.z < 0.06) B.rb.sleep(); B.calm = 0.4; } } else B.calm = 0;
      }
      if (sl && (this.frame + B.rb.handle * 7) % 45 < 1 && !B.joints.size && !this.touching(B)) { B.rb.wakeUp(); B.still = 0; } // опору убрали — падаем
      if (B.dying) continue;
      const small = B.mass < 45 && B.pieces.size === 1; // мелкая крошка со временем исчезает
      const age = this.time - B.born;
      if (small && !B.joints.size && (B.still > (over ? 1 : 9) || age > (over ? 5 : 30))) this.fade(B);
      else if (this.views && !B.joints.size && B.pieces.size === 1 && B.mass < 500 && age > 2 && (this.frame + B.rb.handle) % 12 < 1 && this.distant(B)) this.fade(B); // далёкую мелочь не видно, а физику она грузит
      else if (over && B.mass < 220 && B.still > 6 && this.rnd() < 0.02) this.fade(B);
      else if (this.frame % 30 === 0 && B.rb.translation().y < -8) this.fade(B);
    }
    this.awake = awake;
    let ex = Math.max(awake - this.cap, this.bodies.size - this.cap * 2.2);
    if (ex > 0 && this.frame % 4 === 0) { // жёсткий предел: самые лёгкие рассыпаются в пыль и осколки-частицы
      const lim = 500 * (1 + ex / this.cap), a = []; for (const b of this.bodies) if (!b.dying && !b.joints.size && b.pieces.size === 1 && b.mass < lim && this.time - b.born > 0.25) a.push(b);
      a.sort((x, y) => x.mass - y.mass); ex = Math.min(a.length, Math.ceil(ex * 0.25), 40);
      for (let i = 0; i < ex; i++) { const p = a[i].pieces.values().next().value; if (p) this.pulverize(p, a[i].pre.slice()); }
    }
    for (let i = this.dying.length - 1; i >= 0; i--) { const d = this.dying[i]; d.s -= dt / 0.7; if (!this.bodies.has(d.B)) this.dying.splice(i, 1); else if (d.s <= 0.02) { this.dying.splice(i, 1); for (const p of [...d.B.pieces]) this.kill(p); } else d.B.scale = d.s; }
    this.stats.awake = awake;
  }
  distant(B) { const t = B.rb.translation(); return this.views.every((v) => Math.hypot(t.x - v[0], t.z - v[2]) > this.farR); }
  touching(B) { let n = 0; for (const p of B.pieces) if (p.col) { this.w.contactPairsWith(p.col, (o) => { if (!n) this.w.contactPair(p.col, o, (m) => { if (m.numContacts() > 0) n++; }); }); if (n) return true; } return false; }
  fade(B) { if (B.dying) return; B.dying = true; this.dying.push({ B, s: 1 }); }

  // ---------- выдача данных рендеру ----------
  flush() {
    let xf = this.xfb ||= new Float32Array(9 * 4096), n9 = 0;
    for (const B of this.bodies) {
      const sl = B.sl ?? false; if (sl && B.sent && !B.dying) continue; B.sent = sl;
      const q = B.rb.rotation(), t = B.rb.translation(), s = B.scale ?? 1;
      if (n9 + B.pieces.size * 9 > xf.length) { const g = new Float32Array(Math.max(xf.length * 2, n9 + B.pieces.size * 9)); g.set(xf); xf = this.xfb = g; }
      const qx = q.x, qy = q.y, qz = q.z, qw = q.w, X = t.x, Y = t.y, Z = t.z, o = B.o;
      for (const p of B.pieces) {
        const c = p.c, x = c[0] - o[0], y = c[1] - o[1], z = c[2] - o[2], a = 2 * (qy * z - qz * y), b = 2 * (qz * x - qx * z), d = 2 * (qx * y - qy * x);
        xf[n9] = p.id; xf[n9 + 1] = x + qw * a + qy * d - qz * b + X; xf[n9 + 2] = y + qw * b + qz * a - qx * d + Y; xf[n9 + 3] = z + qw * d + qx * b - qy * a + Z; xf[n9 + 4] = s; xf[n9 + 5] = qx; xf[n9 + 6] = qy; xf[n9 + 7] = qz; xf[n9 + 8] = qw; n9 += 9;
      }
    }
    const out = { xf: xf.slice(0, n9), mesh: null, rest: null, removed: this.removed, state: this.state, events: this.events };
    if (this.mw.entries.length) {
      const m = out.mesh = this.mw.take(), n = m.entries.length / 6, rest = new Float32Array(n * 9);
      // начальные позиции новых кусков
      const byId = this.byId;
      for (let i = 0; i < n; i++) { const p = byId[m.entries[i * 6]]; rest[i * 9] = m.entries[i * 6]; if (!p) { rest[i * 9] = -1; continue; } const x = this.xfOf(p), c = this.toWorld(x, p.c); rest.set([c[0], c[1], c[2], 1, x.q.x, x.q.y, x.q.z, x.q.w], i * 9 + 1); }
      out.rest = rest;
    }
    this.removed = []; this.state = []; this.events = [];
    if (this.freeLater) { this.free = this.freeLater.concat(this.free); this.freeLater = null; }
    return out;
  }
}
const set1 = (a) => new Set(a);
