// Жители: ходят, разговаривают, пугаются выстрелов и убегают; ранения, тряпичная кукла, отсечение частей тела.
import { People, PARTS, PART_OF, PARENT, NB, SLOTS, CUT0, isBelow, qr, qri, qmul } from '../shared/people.js';
import { clamp } from '../shared/util.js';
import { fallPose } from './falls.js';
import { Wounds } from './wounds.js';
import { walkways } from '../shared/maps.js';
export const G_NPC = 32, G_RAG = 64;
const grp = (m, f) => ((m << 16) | f) >>> 0, NG = grp(G_NPC, 1 | 2 | 8 | 16), G_LIMB = 128, G_UP = 256, RG = [grp(G_RAG, 1 | 2 | 16 | G_RAG | G_LIMB), grp(G_LIMB, 1 | 2 | 16 | G_RAG), grp(G_UP, 1 | 2 | 16)], PG = [0, 0, 0, 2, 1, 2, 1, 2, 1, 2, 1], SOLID = grp(0xffff, 1 | 2); export { SOLID };
// Физика тела: момент инерции частей и пределы суставов (вектор поворота в осях родителя: x — сгибание, y — вокруг кости, z — вбок)
const INERT = [.42, .62, .055, .034, .03, .034, .03, .16, .1, .16, .1], G = 9.81;
const LIM = { 1: [-.35, .85, -.45, .45, -.4, .4], 2: [-.55, .7, -.9, .9, -.5, .5], 3: [-2.7, .8, -1.2, 1.2, -.8, 2.1], 5: [-2.7, .8, -1.2, 1.2, -2.1, .8], 7: [-1.95, .3, -.55, .55, -.3, .75], 9: [-1.95, .3, -.55, .55, -.75, .3] };
const segRay = (o, d, a, b, r) => { // ближайшее сближение луча с отрезком: t вдоль луча, s вдоль отрезка
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [o[0] - a[0], o[1] - a[1], o[2] - a[2]], B = d[0] * u[0] + d[1] * u[1] + d[2] * u[2], C = u[0] * u[0] + u[1] * u[1] + u[2] * u[2] || 1e-9, D = d[0] * w[0] + d[1] * w[1] + d[2] * w[2], E = u[0] * w[0] + u[1] * w[1] + u[2] * w[2], k = C - B * B;
  let s = k > 1e-6 ? clamp((E - B * D) / k, 0, 1) : 0, t = B * s - D; if (t < 0) { t = 0; s = clamp(E / C, 0, 1); }
  const x = w[0] + d[0] * t - u[0] * s, y = w[1] + d[1] * t - u[1] * s, z = w[2] + d[2] * t - u[2] * s, m = Math.sqrt(x * x + y * y + z * z); return m < r ? { t: Math.max(0, t - Math.sqrt(r * r - m * m)), s, m } : { t: 1e9, s, m, near: t };
};

export class Crowd {
  constructor(game, people, count = 22) {
    this.g = game; this.N = walkways(game.map); this.C = game.map.cities; this.W = game.W; this.R = game.R; this.P = people; this.count = count; this.list = []; this.byCol = new Map(); this.uid = 1; this.spawnT = 0; this.time = 0; this.S = new Float32Array(83); this.S2 = new Float32Array(83); this.kills = 0; this.fr = 0; this.ropes = [];
  }
  rnd() { return this.W.rnd(); }
  ev(e) { this.W.events.push(e); if (e.t === 'blood') this.spray(e.p, e.d, Math.round(10 + 15 * Math.min(2.6, e.a)), { v: 2.2 + Math.min(2.5, e.a) * 1.7, sp: .55 }); }
  // Капли: путь каждой считается сразу, поэтому пятно ложится туда и тогда, куда и когда капля долетит. o: v — скорость, sp — разброс, r — размер
  spray(p, d, n, o = {}) {
    const l = Math.hypot(...d) || 1, D = [], r = () => this.rnd(), dt = .07; for (let i = 0; i < n; i++) {
      const u = [0, 1, 2].map((k) => d[k] / l + (r() + r() - 1) * (o.sp ?? .5) * 1.4), v = (o.v ?? 4) * (.3 + 1.1 * r() ** 1.4), V = u.map((x) => x * v), R = (o.r ?? 1) * (.0018 + .0064 * r() ** 2.4), P = [...p]; let T = 0, hit = null; const V0 = [...V];
      for (let s = 0; s < 14 && this.nsp > 0; s++) { this.nsp--; const m = [V[0] * dt, V[1] * dt - .5 * G * dt * dt, V[2] * dt], q = Math.hypot(...m) || 1e-6, w = m.map((x) => x / q), h = this.g.ray(P, w, q, SOLID); if (h) { T += dt * h.timeOfImpact / q; hit = { h, at: P.map((x, k) => x + w[k] * h.timeOfImpact), V: [...V] }; break; } T += dt; for (let k = 0; k < 3; k++) P[k] += m[k]; V[1] -= G * dt; }
      if (!T) T = .5; D.push(...p, ...V0, R, T); if (!hit) continue; const N = [hit.h.normal.x, hit.h.normal.y, hit.h.normal.z], S = Math.hypot(...hit.V), dn = hit.V[0] * N[0] + hit.V[1] * N[1] + hit.V[2] * N[2], sin = clamp(Math.abs(dn) / S, .2, 1), asp = clamp(1 / sin, 1, 4.5);
      this.stain(hit.h, hit.at, N, hit.V.map((x, k) => x - dn * N[k]), clamp(R * (3 + S * .75), .005, .06), asp > 1.5 ? 4 + (r() * 2 | 0) : (r() * 4 | 0), asp > 1.5 ? asp * .75 : 1, 0, T); if (Math.abs(N[1]) < .4 && R > .0045 && r() < .6) this.drip(hit.h, hit.at, N, .05 + r() * .3, T + .1);
    }
    if (D.length) this.W.events.push({ t: 'spray', D: new Float32Array(D) });
  }
  drip(h, at, N, len, dl) { const w = .008 + this.rnd() * .007; this.stain(h, [at[0], at[1] - len * .48, at[2]], N, [0, -1, 0], w, 15, len / 2 / w, .9 + this.rnd() * .8, dl); }
  // пятно остаётся на том куске, на который попало; dir — куда вытянуто
  stain(h, at, n, dir, s, k, a, g, dl = 0) {
    const pc = this.W.byCol.get(h.collider.handle); if (!pc && this.g.propByCol.has(h.collider.handle)) return; if (pc && pc.diag < s * a * .8) return; const E = { t: 'splat', id: -1, r: at, n, d: dir, s, k, a, g, dl };
    if (pc) { const xf = this.W.xfOf(pc), A = this.W.toRest(xf, at), b = this.W.toRest(xf, at.map((x, q) => x + n[q])), c = this.W.toRest(xf, at.map((x, q) => x + dir[q])); E.id = pc.id; E.r = A.map((x, q) => x - pc.c[q]); E.n = b.map((x, q) => x - A[q]); E.d = c.map((x, q) => x - A[q]); } this.W.events.push(E);
  }
  burst(p, d, k = 1) { // выходное отверстие: кровь веером на стену или пол позади
    let h = this.g.ray(p, d, 3.2, SOLID); if (!h || h.normal.y > .8) { const m = 1.1 + this.rnd() * .8, l = Math.hypot(d[0], d[2], m * .75) || 1; d = [d[0] / l, -m * .75 / l, d[2] / l]; h = this.g.ray(p, d, 4, SOLID); } const t = h ? h.timeOfImpact : 9; if (h && t > .05) { const at = p.map((x, i) => x + d[i] * t), n = [h.normal.x, h.normal.y, h.normal.z], dn = d[0] * n[0] + d[1] * n[1] + d[2] * n[2], flat = Math.abs(dn) < .75, s = (.14 + .11 * t) * k * (.8 + this.rnd() * .4); this.stain(h, at, n, d.map((x, i) => x - dn * n[i]), s, flat ? 6 + (this.rnd() * 4 | 0) : 10 + (this.rnd() * 2 | 0), flat ? 1.5 : 1, 0, t / 14); if (Math.abs(n[1]) < .4) for (let i = 0, m = 2 + this.rnd() * 4 | 0; i < m; i++) { const a = [at[0] - n[2] * (this.rnd() - .5) * s, at[1] + (this.rnd() - .6) * s * .5, at[2] + n[0] * (this.rnd() - .5) * s]; this.drip(h, a, n, .12 + this.rnd() * .5, t / 14 + this.rnd() * .5); } }
  }
  pool(p, k = 1) { // лужа растекается, если под телом ровно
    const h = this.g.ray([p[0], p[1] + .15, p[2]], [0, -1, 0], 1.6, SOLID); if (!h || h.normal.y < .8) return; const y = p[1] + .15 - h.timeOfImpact; let s = (.42 + this.rnd() * .3) * k; for (let i = 0; i < 6; i++) { const a = i * 1.047, q = this.g.ray([p[0] + Math.cos(a) * s * .7, y + .3, p[2] + Math.sin(a) * s * .7], [0, -1, 0], .5, SOLID); if (!q || Math.abs(q.timeOfImpact - .3) > .04) s *= .82; } if (s < .12) return; this.stain(h, [p[0], y, p[2]], [0, 1, 0], [this.rnd() - .5, 0, this.rnd() - .5], s, 12 + (this.rnd() * 2 | 0), 1, .07 + this.rnd() * .05);
  }
  jet(n, slot, bone, p, nn, T, k) { (n.jets ||= []).push({ slot, bone, p, n: nn, t: 0, T, k, a: 0 }); }
  stepJets(n, dt) { // толчки крови из среза, слабеющие с каждой секундой
    for (const j of n.jets) { j.t += dt; j.a += dt; if (j.a < .034 || j.t > j.T) continue; j.a = 0; const pr = (1 - j.t / j.T) ** 1.3 * j.k, w = Math.max(0, Math.sin(j.t * 10.5)) ** 2, a = this.P.toWorld(n.q, n.X, j.slot, j.bone, j.p), b = this.P.toWorld(n.q, n.X, j.slot, j.bone, j.p.map((x, i) => x + j.n[i])), d = b.map((x, i) => x - a[i]); this.spray(a.map((x, i) => x + d[i] * .01 + (this.rnd() - .5) * .02), d, w > .3 ? 3 : 1, { v: .5 + 3.6 * pr * (.25 + .75 * w), sp: .13 + .15 * (1 - w), r: 1.25 }); }
    n.jets = n.jets.filter((j) => j.t < j.T); }
  // ---------- появление ----------
  populate() {
    const g = this.g, inside = Math.round(this.count * .32); for (let i = 0, k = 0; i < 400 && k < inside; i++) { const r = g.rects[Math.floor(this.rnd() * g.rects.length)]; const x = r[0] + 1 + this.rnd() * (r[1] - r[0] - 2), z = r[2] + 1 + this.rnd() * (r[3] - r[2] - 2), y0 = 1.6 + Math.floor(this.rnd() * 5) * 3; const h = g.ray([x, y0, z], [0, -1, 0], 2.4, SOLID); if (!h || h.timeOfImpact < 1 || h.normal.y < .95) continue; const y = y0 - h.timeOfImpact; if (this.list.some((n) => Math.hypot(n.p[0] - x, n.p[1] - y, n.p[2] - z) < 1.2) || !this.roof(x, y, z) || this.blocked(x, y, z, .42)) continue; const n = this.add([x, y, z]); n.home = true; n.mode = 'idle'; n.clip = this.rnd() < .5 ? 'talk' : 'idle'; k++; }
    for (let g0 = 0; this.list.length < this.count && g0 < 4000; g0++) { const c = this.N[Math.floor(this.rnd() * this.N.length)], e = c.to[Math.floor(this.rnd() * c.to.length)]; if (this.C.length > 1 ? c.c !== this.list.length % 2 : g0 % 3 && Math.hypot(c.x - g.pp[0], c.z - g.pp[2]) > 58) continue; const u = .05 + this.rnd() * .9, n = this.add([c.x + (e.x - c.x) * u, .2, c.z + (e.z - c.z) * u]); if (Math.hypot(n.p[0] - g.pp[0], n.p[2] - g.pp[2]) < 5) { this.drop(n); continue; } n.from = c; this.walkTo(n, e); }
    for (let k = 0; k < 2; k++) { const a = this.list.find((n) => !n.home && !n.pal), b = a && this.list.find((n) => n !== a && !n.home && !n.pal); if (!b) break; const y = a.p[1]; b.p = [a.p[0] + (Math.abs(a.p[2]) > 7 ? 0 : 1.05), y, a.p[2] + (Math.abs(a.p[2]) > 7 ? 1.05 : 0)]; b.b.setTranslation({ x: b.p[0], y: y + 1, z: b.p[2] }, true); a.pal = b; b.pal = a; for (const [n, m] of [[a, b], [b, a]]) { n.mode = 'talk'; n.clip = 'talk'; n.at = 25 + this.rnd() * 60; n.yaw = Math.atan2(m.p[0] - n.p[0], m.p[2] - n.p[2]); } }
  }
  roof(x, y, z) { return !!this.g.ray([x, y + 1.9, z], [0, 1, 0], 4, SOLID); }
  blocked(x, y, z, r) { return !!this.W.w.intersectionWithShape({ x, y: y + 1, z }, { x: 0, y: 0, z: 0, w: 1 }, new this.R.Capsule(.4, r), undefined, SOLID); }
  add(p, type, unit) {
    const R = this.R, w = this.W.w, T = this.P.list, r = () => this.rnd(); if (type === undefined) { const used = new Map(); for (const n of this.list) used.set(n.type, (used.get(n.type) || 0) + 1); let best = 1e9; for (let i = 0; i < T.length; i++) { const s = (used.get(i) || 0) + r() * .9; if (s < best) { best = s; type = i; } } }
    const b = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p[0], p[1] + 1, p[2]).lockRotations().setGravityScale(0).setCanSleep(false)), q = T[type], col = w.createCollider(R.ColliderDesc.capsule(.42, .24).setTranslation(0, .1, 0).setMass(72).setFriction(0).setCollisionGroups(NG).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(2500), b);
    const n = { id: this.uid++, type, q, b, col, p: [...p], v: [0, 0, 0], yaw: r() * 6.28, hp: 100, dead: false, mode: 'idle', clip: 'idle', prev: null, bl: 1, t: r() * 5, tp: 0, walk: 1.05 + r() * .5, run: 4.3 + r() * 1.3, X: new Float32Array(SLOTS * 7), act: new Uint8Array(SLOTS), cuts: [], bodies: null, off: [(r() - .5) * 1.5], phase: 0, air: 0, think: r() * .4, fear: 0, threat: null, sk: 1, nz: r() * 9, brave: r() };
    for (let i = 0; i < NB; i++) n.act[i] = 1; this.byCol.set(col.handle, n); this.list.push(n); this.ev({ t: 'npcAdd', id: n.id, type, u: unit ? { side: unit.side, cmd: !!unit.cmd } : null }); this.pose(n, 0); return n;
  }
  freeBodies(n) { const w = this.W.w; if (n.b) { this.byCol.delete(n.col.handle); w.removeRigidBody(n.b); n.b = null; } for (const c of n.bodies || []) { for (const k of c.cols) this.byCol.delete(k.handle); w.removeRigidBody(c.rb); } n.bodies = null; }
  drop(n) { const i = this.list.indexOf(n); if (i < 0) return; this.freeBodies(n); if (n.guts) this.ropes.splice(this.ropes.indexOf(n.guts), 1); this.list.splice(i, 1); this.ev({ t: 'npcDel', id: n.id }); }

  // ---------- поведение ----------
  walkTo(n, node) { n.mode = 'walk'; n.node = node; n.pal = null; n.home = false; }
  scare(n, at, k = 1, delay) { // k — сила испуга
    if (n.calmOnly) return; if (n.dead || n.mode === 'flee' && n.fear > 6 && k < 2) { if (!n.dead) n.threat = [...at]; return; } n.threat = [...at]; n.fear = Math.max(n.fear, 9 + 9 * k * this.rnd() + 4 * k);
    if (n.mode !== 'flee' && n.mode !== 'cower' && !(n.react > 0)) n.react = delay ?? .12 + this.rnd() * .5;
  }
  // кто слышит и видит событие
  alarm(p, R, k) { this.last = this.time; for (const n of this.list) { if (n.dead) continue; const d = Math.hypot(n.p[0] - p[0], n.p[1] - p[1], n.p[2] - p[2]); if (d < R) this.scare(n, p, k * (1.3 - d / R), .1 + this.rnd() * .35 + d / 90); } }
  panic(n) { n.pal = null; const out = this.roof(n.p[0], n.p[1], n.p[2]); n.mode = n.brave < .1 || (out && n.brave < .3) ? 'cower' : 'flee'; n.think = 0; if (this.rnd() < .75) this.scream(n); n.nz = 3 + this.rnd() * 6; }
  scream(n, k = 1) { this.ev({ t: 'scream', p: [n.p[0], n.p[1] + 1.6, n.p[2]], f: n.q.f, k, s: n.id }); }
  clear(n, a, max) { const d = [Math.sin(a), 0, Math.cos(a)]; let m = max; for (const y of [.45, 1.25]) { const h = this.g.ray([n.p[0], n.p[1] + y, n.p[2]], d, max, SOLID); if (h) m = Math.min(m, h.timeOfImpact); } return m; }
  steer(n, want, look) { // обход препятствий: ближайшее к желаемому свободное направление
    if (this.clear(n, want, look) > look * .98) { n.side = 0; return want; } let best = want, bs = -1e9;
    for (let i = 1; i <= 5; i++) for (const s of [1, -1]) { const a = want + s * i * .42, c = this.clear(n, a, look) / look, k = c * 2.2 - i * .3 + (n.side === s ? .35 : 0); if (k > bs) { bs = k; best = a; n.ss = s; } } n.side = n.ss; return best;
  }
  brain(n, dt) {
    if (n.unit) return this.g.war.brain(n, dt); let sp = 0, dir = n.yaw; n.think -= dt; n.fear -= dt; n.nz -= dt;
    if (n.react > 0) { n.react -= dt; if (n.react <= 0) this.panic(n); }
    if (n.mode === 'walk') {
      const e = n.node, F = n.from && n.from !== e ? n.from : { x: n.p[0], z: n.p[2] }, alongX = Math.abs(F.z - e.z) < Math.abs(F.x - e.x), tx = e.x + (alongX ? 0 : n.off[0]), tz = e.z + (alongX ? n.off[0] : 0), dx = tx - n.p[0], dz = tz - n.p[2], l = Math.hypot(dx, dz);
      if (l < 1.6 || (n.stuck > 4 && (n.stuck = 0, true))) { const o = e.to.filter((x) => !x.br && (x !== n.from || e.to.filter((y) => !y.br).length === 1)); n.from = e; n.node = o[Math.floor(this.rnd() * o.length)]; if (!e.end && this.rnd() < .25) { n.mode = 'idle'; n.clip = 'idle'; n.at = 2 + this.rnd() * 7; } }
      if (n.think <= 0) { n.think = .3 + this.rnd() * .15; n.dir = this.steer(n, Math.atan2(dx, dz), 1.6); } dir = n.dir ?? n.yaw; sp = n.walk;
    } else if (n.mode === 'idle' || n.mode === 'talk') { if (n.at !== undefined && (n.at -= dt) < 0) { if (n.home) n.at = 9; else { n.from = null; this.walkTo(n, this.nearNode(n.p)); } } if (n.pal && (n.pal.dead || n.pal.mode !== 'talk')) { n.pal = null; n.at = 1; } }
    else if (n.mode === 'flee') {
      const T = n.threat, ax = n.p[0] - T[0], az = n.p[2] - T[2], away = Math.atan2(ax, az), d = Math.hypot(ax, az);
      if (n.think <= 0) { n.think = .28 + this.rnd() * .2; let bs = -1e9; const base = n.dir ?? away; for (let i = 0; i < 12; i++) { const a = away + (i - 5.5) * .5236 + (this.rnd() - .5) * .2, c = this.clear(n, a, 7), s = Math.cos(a - away) * (d < 25 ? 1.5 : .9) + c * .32 + Math.cos(a - base) * .55 + (c < 1.4 ? -4 : 0) - this.edge(n.p[0] + Math.sin(a) * 9, n.p[2] + Math.cos(a) * 9); if (s > bs) { bs = s; n.dir = a; } } }
      dir = n.dir ?? n.yaw; n.puff = Math.min(1, (n.puff || 0) + dt / 14); sp = n.run * (1 - .22 * n.puff); if (this.edge(n.p[0], n.p[2]) > 3) { const c = this.home(n.p); dir = n.dir = Math.atan2(c[0] - n.p[0], c[1] - n.p[2]); } if (n.nz < 0) { if (this.rnd() < .6 && d < 60) this.scream(n, .8); n.nz = 4 + this.rnd() * 8; }
      if (n.fear < 0 || d > 75) { n.dir = undefined; n.puff = 0; n.from = null; this.walkTo(n, this.nearNode(n.p)); }
    } else if (n.mode === 'cower') { if (n.fear < 0) { n.mode = 'idle'; n.clip = 'idle'; n.at = 2; } else if (n.threat && Math.hypot(n.threat[0] - n.p[0], n.threat[2] - n.p[2]) < 4 && n.think <= 0) { n.think = 1; if (this.rnd() < .5) { n.mode = 'flee'; n.think = 0; } } }
    return [sp, dir];
  }
  // край города: чем дальше за него, тем сильнее тянет назад
  edge(x, z) { let m = 1e9; for (const c of this.C) m = Math.min(m, Math.max(c[0] + 5 - x, x - c[1] + 5, c[2] + 5 - z, z - c[3] + 5)); return m > 0 ? 1.2 + m * .55 : 0; }
  home(p) { let b = null, m = 1e9; for (const c of this.C) { const x = (c[0] + c[1]) / 2, z = (c[2] + c[3]) / 2, d = Math.hypot(x - p[0], z - p[2]); if (d < m) { m = d; b = [x, z]; } } return b; }
  nearNode(p) { let b = null, m = 1e9; for (const n of this.N) { const d = Math.hypot(n.x - p[0], n.z - p[2]); if (d < m) { m = d; b = n; } } return b; }
  far(n) { const p = this.g.pp; return Math.hypot(n.p[0] - p[0], n.p[2] - p[2]) > 26; }
  setClip(n, c, k = 5) { if (n.cur === c) return; n.prev = n.cur; n.tp = n.t; n.cur = c; n.bl = n.prev ? 0 : 1; n.bk = k; if (!(n.prev && /walk|jog|run|sneak/.test(n.prev + c) && /walk|jog|run|sneak/.test(c))) n.t = this.rnd() * 2; else n.t = n.tp / this.P.anim.clips[n.prev].d * this.P.anim.clips[c].d; }
  pose(n, dt) {
    if (n.down) { (n.Xp ||= new Float32Array(SLOTS * 7)).set(n.X); n.dtp = dt; this.poseDown(n, dt); return; }
    const v = n.sp || 0, C = this.P.anim.clips, leg = n.q.hip; let c, rate = 1;
    if (n.mode === 'cower' || n.kneel) c = v > .3 ? 'sneak' : 'crouch'; else if (v < .15) c = n.clip === 'talk' && n.mode !== 'flee' ? 'talk' : 'idle'; else c = v < 2.3 ? (n.id & 1 ? 'walk' : 'walkf') : v < 5.9 ? 'jog' : 'run';
    this.setClip(n, c); if (C[c].v > .2) rate = clamp(v / (C[c].v * leg), .55, 1.7); n.t += dt * rate; n.tp += dt * rate; n.bl = Math.min(1, n.bl + dt * n.bk);
    this.P.sample(this.S, n.cur, n.t); if (n.bl < 1 && n.prev) People.blend(this.S, this.P.sample(this.S2, n.prev, n.tp), 1 - n.bl);
    (n.Xp ||= new Float32Array(SLOTS * 7)).set(n.X); n.dtp = dt; if (n.hurt > 0) { n.hurt -= dt; const k = clamp(n.hurt / .25, 0, 1) * .75; People.blend(this.S, this.P.sample(this.S2, n.hc, .36 - n.hurt, false), k, 1, 14); }
    this.gaze(n, dt, c); if (n.leg || n.arm || n.gc || n.weak) this.hurtPose(n, this.S, c); this.P.world(n.X, n.q, this.S, n.p, n.yaw, n.act);
  }
  gaze(n, dt, c) { // осанка и взгляд: спина прямее, голова смотрит на собеседника, на игрока или по сторонам
    const L = n.lk ||= { y: 0, p: 0, ty: 0, tp: 0, t: 0, k: 0 }, low = c === 'crouch' || c === 'sneak' || c === 'sit', fast = c === 'jog' || c === 'run', pp = this.g.pp, S = this.S; let T = null;
    if (n.mode === 'talk' && n.pal) T = [n.pal.p[0], n.pal.p[1] + n.pal.q.h * .92, n.pal.p[2]]; else if (n.mode !== 'flee' && Math.hypot(pp[0] - n.p[0], pp[2] - n.p[2]) < (n.id % 3 ? 5.5 : 9)) T = [pp[0], pp[1] + .7, pp[2]];
    if (T) { const dx = T[0] - n.p[0], dz = T[2] - n.p[2]; let a = Math.atan2(dx, dz) - n.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); if (Math.abs(a) < 1.7) { L.ty = clamp(a, -1.15, 1.15); L.tp = clamp(Math.atan2(T[1] - n.p[1] - n.q.h * .93, Math.hypot(dx, dz)), -.5, .45); L.t = .4; } else T = null; }
    if (!T && (L.t -= dt) < 0) { L.t = 1.2 + this.rnd() * 4; const r = this.rnd(); L.ty = r < .45 ? 0 : (this.rnd() - .5) * (fast ? .5 : 1.5); L.tp = (this.rnd() - .6) * .16; if (n.mode === 'cower') L.ty *= .5; }
    const s = 1 - Math.exp(-dt * (fast ? 7 : 4.5)); L.y += (L.ty - L.y) * s; L.p += (L.tp - L.p) * s; L.k += ((low ? 0 : 1) - L.k) * s; n.br = (n.br || n.id) + dt * (fast || n.fear > 0 ? 5.5 : 1.7); const b = Math.sin(n.br) * (fast || n.fear > 0 ? .022 : .011);
    for (const [i, y, p, f] of [[2, .06, 0, fast ? .05 : .11], [3, .12, 0, (fast ? .10 : .19) + b], [4, .5, .4, (fast ? .24 : .22) + b * .6], [5, 1, 1, fast ? .40 : .33]]) { const a = L.y * y * .5, e = -(L.p * p + f * L.k) * .5, q = [Math.cos(a) * Math.sin(e), Math.sin(a) * Math.cos(e), -Math.sin(a) * Math.sin(e), Math.cos(a) * Math.cos(e)], x = S.slice(i * 4, i * 4 + 4); qmul(S.subarray(i * 4, i * 4 + 4), q, 0, x, 0); }
  }
  stepLive(n, dt) {
    const t = n.b.translation(), lv = n.b.linvel(); if (!Number.isFinite(t.x + t.y + t.z + lv.x + lv.y + lv.z)) { this.drop(n); return; } n.p[0] = t.x; n.p[2] = t.z; const m = n.down ? [0, n.yaw] : n.aid ? this.aidBrain(n, dt) : this.brain(n, dt); if (!m) return; let [sp, dir] = m; if (n.leg) sp *= .4; else if (n.gc || n.weak) sp *= .5; else if (n.arm) sp *= .8;
    // опора под ногами
    const h = (n.gt = (n.gt || 0) - 1) <= 0 || n.air ? (n.gt = 2, n.gh = this.g.ray([n.p[0], t.y + .1, n.p[2]], [0, -1, 0], 2.2, SOLID)) : n.gh, gy = h ? (n.gt === 2 ? (n.gy = t.y + .1 - h.timeOfImpact) : n.gy) : -9;
    const feet = t.y - 1; let vy; if (feet - gy > .5) { n.air += dt; vy = lv.y - 9.81 * dt; if (n.air > .3) { n.p[1] = feet; this.die(n, null, [lv.x, vy, lv.z], 'fall'); return; } } else { if (n.air) n.air = 0; vy = clamp((gy - feet) * 12, -4, 3.2); }
    n.p[1] = feet; let da = dir - n.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); n.yaw += da * (1 - Math.exp(-dt * (n.mode === 'flee' || n.unit ? 9 : 5))); n.sk += ((Math.abs(da) > 1.6 ? .35 : 1) - n.sk) * Math.min(1, dt * 8);
    let vx = Math.sin(n.yaw) * sp * n.sk, vz = Math.cos(n.yaw) * sp * n.sk;
    if (sp > 0) for (const o of this.list) { if (o === n || o.dead) continue; const x = n.p[0] - o.p[0], z = n.p[2] - o.p[2], d = Math.hypot(x, z); if (d < .75 && d > .01 && Math.abs(n.p[1] - o.p[1]) < 1) { const k = (.75 - d) * 3.5; vx += x / d * k; vz += z / d * k; } }
    if (n.down) { const D = n.down, f = Math.exp(-dt * 2.6); vx = D.v[0] *= f; vz = D.v[1] *= f; }
    const k = 1 - Math.exp(-dt * 9); vx = lv.x + (vx - lv.x) * k; vz = lv.z + (vz - lv.z) * k; n.b.setLinvel({ x: vx, y: vy, z: vz }, true); const real = Math.hypot(lv.x, lv.z); n.sp = (n.sp || 0) + (Math.min(real, sp + .3) - (n.sp || 0)) * Math.min(1, dt * 10); n.v = [lv.x, lv.y, lv.z]; n.stuck = sp > 0 && real < sp * .3 ? (n.stuck || 0) + dt : 0; if (n.stuck > .7 && n.mode === 'flee') { n.dir = n.yaw + 1.6 + this.rnd() * 3; n.think = .7; n.stuck = 0; }
    if (n.bleed && !n.dying && n.bq !== undefined && (n.bq -= dt) < 0) n.bleed = 0; if (n.down?.ph === 'lie' && (n.moan = (n.moan ?? 1) - dt) < 0) { n.moan = 2.2 + this.rnd() * 3.5; this.pain(n, n.dying ? .75 : .6); }
    if (n.bleed) { n.hp -= n.bleed * dt; n.bt = (n.bt || 0) - dt; if (n.bt < 0) { n.bt = .35 + this.rnd() * .3; { const q = this.slotPos(n, n.bs || 2); this.spray([q[0], q[1], q[2]], [n.v[0] * .15, -1, n.v[2] * .15], 2, { v: .8, sp: .35, r: 1.5 }); } } if (n.hp <= 0) { this.die(n, null, n.v); return; } }
    // дальних людей двигаем с полной частотой, а позу считаем реже
    const fr = Math.hypot(n.p[0] - this.view[0], n.p[2] - this.view[2]) > 70 ? 3 : 1; n.pd = (n.pd || 0) + dt; if ((this.fr + n.id) % fr === 0) { this.pose(n, n.pd); n.pd = 0; if (n.unit) this.g.war.hold(n); }
  }
  slotPos(n, s) { return [n.X[s * 7], n.X[s * 7 + 1], n.X[s * 7 + 2]]; }

  // ---------- попадания ----------
  // куда движется отрезок сейчас: ячейка кости с учётом отрезанных частей
  segWorld(n, s) { const at = (v) => this.P.toWorld(n.q, n.X, this.slotFor(n, s.b, v), s.b, v); return [at(s.a), at(s.c)]; }
  slotFor(n, b, v) { let s = b; for (const c of n.cuts) if (c.bone === b && c.of === s && (v[0] - c.p[0]) * c.n[0] + (v[1] - c.p[1]) * c.n[1] + (v[2] - c.p[2]) * c.n[2] > 0) s = c.slot; return s; }
  hit(o, d, max, pad = 0, skip, skip2) {
    let best = null; for (const n of this.list) { if (n === skip || n === skip2) continue; const c = n.dead || n.down ? this.slotPos(n, 0) : [n.p[0], n.p[1] + .9, n.p[2]], w = [c[0] - o[0], c[1] - o[1], c[2] - o[2]], t = clamp(w[0] * d[0] + w[1] * d[1] + w[2] * d[2], 0, max); if (!n.cuts.length && Math.hypot(w[0] - d[0] * t, w[1] - d[1] * t, w[2] - d[2] * t) > 1.7) continue;
      for (const s of n.q.seg) { const [a, b] = this.segWorld(n, s), h = segRay(o, d, a, b, s.r + pad); if (h.t < max && (!best || h.t < best.t)) best = { n, s, t: h.t, f: h.s, at: [o[0] + d[0] * h.t, o[1] + d[1] * h.t, o[2] + d[2] * h.t] }; } }
    if (best && best.s.part > 2 && best.s.part < 7) { const n = best.n; let b = null; for (const s of n.q.seg) if (s.part < 2) { const [a, c] = this.segWorld(n, s), h = segRay(o, d, a, c, s.r * .92); if (h.t < max && h.t < best.t + .34 && (!b || h.t < b.t)) b = { n, s, t: h.t, f: h.s, at: [o[0] + d[0] * h.t, o[1] + d[1] * h.t, o[2] + d[2] * h.t] }; } if (b) return b; } // рука поверх корпуса его не заслоняет
    return best;
  }
  near(o, d, max) { for (const n of this.list) if (!n.dead) { const w = [n.p[0] - o[0], n.p[1] + 1.2 - o[1], n.p[2] - o[2]], t = clamp(w[0] * d[0] + w[1] * d[1] + w[2] * d[2], 0, max); if (Math.hypot(w[0] - d[0] * t, w[1] - d[1] * t, w[2] - d[2] * t) < 3) this.scare(n, o, 2, .08 + this.rnd() * .2); } }
  // k: 0 — пуля, 1 — выход пули, 2 — порез, 3 — удар; g — направление пореза, dn — куда течёт кровь (всё в осях исходной позы)
  wound(n, h, r, d, a, k = 0, g) {
    const shot = k === 4; if (shot) k = 0;
    const b = h.s.b, s = this.slotFor(n, b, h.s.a.map((x, i) => x + (h.s.c[i] - x) * h.f)), o = s * 7 + 3, v = this.P.toBind(n.q, n.X, s, b, h.at), dl = qri(n.X, o, d), dn = qri(n.X, o, [0, -1, 0]); this.W.events.push({ t: 'wound', id: n.id, b, p: v, r, k: k === 0 && h.s.part === 2 ? 6 : k, d: dl, g: g ? qri(n.X, o, g) : null, dn });
    n.ws = s; n.wb = b; n.wp = v; if (shot) { this.spray(h.at, [-d[0], -d[1] + .3, -d[2]], 3, { v: 1.4, sp: .9, r: .7 }); if (this.rnd() < .4) this.ev({ t: 'blood', p: h.at, d, a }); } else if (k === 0) { const R = h.s.r * 2, q = h.at.map((x, i) => x + d[i] * R); this.W.events.push({ t: 'wound', id: n.id, b, p: this.P.toBind(n.q, n.X, s, b, q), r: r * (h.s.part === 2 ? 2.2 : 1.6), k: h.s.part === 2 ? 7 : 1, d: dl, dn }); this.ev({ t: 'blood', p: q, d: [d[0], d[1] + .12, d[2]], a }); this.spray(h.at, [-d[0], -d[1] + .3, -d[2]], 5, { v: 1.6, sp: .9, r: .7 }); this.burst(q, d, h.s.part === 2 ? 1.25 : h.s.part < 2 ? 1 : .6); } else this.ev({ t: 'blood', p: h.at, d, a });
    return v;
  }
  bullet(h, d, k = 0, by = null) {
    const n = h.n, part = h.s.part, x = PARTS[part], z = this.zone(n, h); this.wound(n, h, k === 2 ? .0052 : z === 'head' ? .0095 : k ? .0085 : .0075, d, (part === 2 ? 1.5 : 1) * (k === 2 ? .5 : k ? 1.25 : 1), k === 2 ? 4 : 0); if (n.dead) { this.push(n, part, d, k === 2 ? 2.4 : 4.5, h.at); return; }
    const F = [1, 1.15, .62][k], dm = (z === 'head' ? (k === 2 ? 55 : 160) : z === 'chest' ? 44 + this.rnd() * 14 : z === 'belly' ? 32 + this.rnd() * 10 : 17) * F * (n.armor && part < 2 ? .55 : 1), cmd = n.unit?.cmd; n.hc = z === 'head' ? 'hith' : 'hitc'; n.hurt = .36; n.bs = part > 2 ? h.s.b : x.b;
    if (cmd) this.g.war.harm(n, dm, 'shot'); else if (z === 'head') n.hp = 0; else { n.hp -= dm; this.maim(n, z, h); } // голова — сразу смерть
    if (n.hp <= 0) { this.die(n, { part, d, J: (part === 2 ? 4.5 : 7) * [1, 1.2, .9][k], at: h.at }, n.v); return; } this.scare(n, by ? by.p : this.g.pp, 3, .02); this.pain(n); if (cmd) return;
    if (part > 2) { n.bleed = Math.max(n.bleed || 0, .8); n.bq = 10; this.fell(n, z, z === 'leg' ? 1.8 + this.rnd() * 2 : .7 + this.rnd(), d); return; } // рука и нога: падает, потом встаёт и хромает
    if (n.armor && z === 'chest' && n.hp > 62) { n.bleed = Math.max(n.bleed || 0, .6); n.bq = 8; return; } this.mortal(n, z, z === 'chest' ? 18 + this.rnd() * 8 : 38 + this.rnd() * 16); this.fell(n, z, 9, d); // корпус: лежит и истекает кровью, пока не спасут
  }
  pain(n, k = 1) { if (this.time - (n.pt ?? -9) < .5) return; n.pt = this.time; n.nz = 2 + this.rnd() * 4; this.ev({ t: 'pain', p: [n.p[0], n.p[1] + 1.6, n.p[2]], f: n.q.f, k, s: n.id }); }
  slash(h, d) { // мачете: конечность отсекается в точке удара, шея — голова, корпус — глубокая рана
    const n = h.n, s = h.s, part = s.part; let b = s.b, f = h.f; if ([9, 13].includes(b)) { b = PARENT[b]; f = .92; } if ([16, 19].includes(b)) { b = PARENT[b]; f = .93; } const alive = !n.dead; if (part < 2 || part === 2) this.wound(n, h, part === 2 ? .06 : .13, d, 1.8, 2, [d[0], d[1] - .35, d[2]]); else { n.ws = b; n.wb = b; n.wp = null; this.ev({ t: 'blood', p: h.at, d, a: 1.6 }); }
    if (alive && n.unit?.cmd && this.tough(n)) return;
    if (part === 2) { this.cut(n, 4, .45, d); if (alive) this.die(n, { part: 2, d, J: 5, at: h.at }, n.v); return; }
    if (part < 2) { const z = this.zone(n, h); if (!alive) { if (z === 'belly') this.gash(n, h, 3); this.push(n, part, d, 6, h.at); return; } n.hc = 'hitc'; n.hurt = .36; if (z === 'belly') this.gash(n, h, 1.5); else { n.hp -= 46; n.bs = 2; n.bleed = 2.5; n.bq = 1e9; if (n.hp < 60) { this.mortal(n, z, 16); this.fell(n, z, 9, d); } } if (n.hp <= 0) { this.die(n, { part: 1, d, J: 8, at: h.at }, n.v); return; } this.scare(n, this.g.pp, 3, .02); this.pain(n, 1.3); return; } // корпус больше не разрубается
    this.cut(n, b, clamp(f, .16, .93), d); if (!alive) return; n.hp -= part >= 7 ? 200 : 48; n.bs = b; if (n.hp > 0) { this.mortal(n, 'arm', 26); this.fell(n, 'arm', 9, d); } if (n.hp <= 0) this.die(n, { part: PARTS[part].up, d, J: 7, at: h.at }, n.v); else { n.hc = 'hitc'; n.hurt = .36; this.scare(n, this.g.pp, 3, .02); this.pain(n, 1.4); }
  }
  tough(n) { this.g.war.harm(n, 1e3, 'hand'); if (n.hp <= 0) return false; n.hc = 'hitc'; n.hurt = .36; this.pain(n, 1.3); return true; } // командир выдержал удар кувалды или мачете
  smash(h, d, J = 120) { const n = h.n; this.wound(n, h, .07, d, 1.6, 3); if (!n.dead && n.unit?.cmd && this.tough(n)) return; if (!n.dead && h.s.part > 2 && n.hp > 50) { const z = this.zone(n, h); n.hp -= 42; this.maim(n, z, h); this.fell(n, z, 6, d); this.scare(n, this.g.pp, 3, .02); this.pain(n, 1.3); return; } if (n.dead) this.push(n, h.s.part, d, J, h.at); else this.die(n, { part: h.s.part, d: [d[0], d[1] + .25, d[2]], J, at: h.at }, n.v); }
  contact(h) { // удар обломком, машиной или шаром
    const n = this.byCol.get(h.h1) || this.byCol.get(h.h2); if (!n || n.dead || n.unit?.cmd) return; const oh = this.byCol.has(h.h1) ? h.h2 : h.h1, pc = this.byColPiece(oh); let v = null, m = 0; if (pc) { if (!pc.body) return; v = pc.body.pre; m = pc.body.mass; } else { const e = this.g.propByCol.get(oh); if (!e) return; const b = e.ball ? this.g.crane?.ball : e.b; if (!b) return; const l = b.linvel(); v = [l.x, l.y, l.z]; m = e.mass; }
    const rx = v[0] - n.v[0], ry = v[1] - n.v[1], rz = v[2] - n.v[2], s = Math.hypot(v[0], v[1], v[2]), rs = Math.hypot(rx, ry, rz); if (s < 2.2 || rs < 2) return; const dm = .5 * Math.min(m, 160) * rs * rs / 9; if (dm < 8) return; n.hp -= dm; const d = [rx / rs, ry / rs, rz / rs], at = [n.p[0] - d[0] * .2, n.p[1] + 1.1, n.p[2] - d[2] * .2]; this.ev({ t: 'blood', p: at, d, a: Math.min(2, dm / 60) });
    if (n.hp <= 0) this.die(n, { part: ry < -Math.abs(rs) * .7 ? 2 : 1, d, J: Math.min(150, Math.min(m, 70) * rs * .5), at }, [n.v[0] + rx * Math.min(.8, m / 90), n.v[1], n.v[2] + rz * Math.min(.8, m / 90)]); else { n.hc = 'hitc'; n.hurt = .36; if (dm > 28) this.fell(n, 'blast', 2 + this.rnd() * 2, d); this.scare(n, at, 2, .05); this.pain(n); }
  }
  byColPiece(h) { return this.W.byCol.get(h); }
  blast(p, E, Rs) {
    const k = Math.cbrt(E / 110000); let gibs = 5; this.bE = E; this.alarm(p, 105, 1.6);
    for (const n of [...this.list]) { const c = n.dead ? this.slotPos(n, 0) : [n.p[0], n.p[1] + 1, n.p[2]], dx = c[0] - p[0], dy = c[1] - p[1], dz = c[2] - p[2], l = Math.hypot(dx, dy, dz) || 1; if (l > Rs * 1.15) continue; const d = [dx / l, dy / l + .35, dz / l], cover = l > 1 && this.g.ray(p, [dx / l, dy / l, dz / l], l - .3, grp(0xffff, 1)) ? .45 : 1, f = (1 - l / (Rs * 1.15)) ** 1.5 * cover;
      if (!n.dead) { const dm = 320 * f * Math.max(1, k); if (n.unit?.cmd) this.g.war.harm(n, dm, 'blast'); else n.hp -= dm; if (n.hp > 0) { if (f > .05) { n.hc = 'hitc'; n.hurt = .36; } if (f > .09 && !n.unit?.cmd) { if (n.hp < 50) this.mortal(n, 'belly', 30); this.fell(n, 'blast', 2 + this.rnd() * 3, d); this.pain(n); } continue; } const v = 13 * f * k; this.die(n, null, [n.v[0] + d[0] * v, n.v[1] + d[1] * v, n.v[2] + d[2] * v], 'blast'); if (!n.dead) continue; this.ev({ t: 'blood', p: c, d, a: 3 }); } else this.pushAll(n, d, 11 * f * k);
      if (l < 2.9 * k && cover === 1 && gibs-- > 0) this.gib(n, p, k); else if (l < 4.2 * k && cover === 1) { const pool = [[7, .5], [8, .3], [11, .5], [12, .3], [14, .5], [15, .3], [17, .5], [18, .3], [4, .45]].sort(() => this.rnd() - .5); for (const [b, t] of pool.slice(0, l < 2.9 * k ? 4 : 2)) this.cut(n, b, t, [this.rnd() - .5, this.rnd() - .3, this.rnd() - .5], 5 * k); } }
  }

  // ---------- тряпичная кукла ----------
  die(n, hit, v = [0, 0, 0], why) { if (n.unit?.cmd && this.g.war.safe(n, why)) return;
    if (n.dead) return; n.dead = true; n.aid = n.dying = n.helper = null; n.hp = 0; n.diedAt = this.time; this.kills++; this.byCol.delete(n.col.handle); this.W.w.removeRigidBody(n.b); n.b = null; const had = n.bodies || []; n.bodies = had;
    PARTS.forEach((q, i) => { if (n.bodies.some((e) => e.slots.some((s) => s.s === q.b))) return; if (!this.attached(n, i)) return; const c = this.body(n, i, v); this.inherit(n, c, v); });
    for (const c of n.cuts) if (c.whole && !n.bodies.some((e) => e.slots.some((s) => s.s === c.bone))) { const par = n.bodies.find((e) => e.part === PARTS[c.part].up && e.slots.some((s) => s.s === PARTS[e.part].b)) || n.bodies.find((e) => e.part === PARTS[c.part].up); if (par) this.glue(n, par, c.bone); }
    for (const c of n.bodies) this.joint(n, c); this.fallKind(n, hit, v, why); if (hit) this.push(n, hit.part, hit.d, hit.J, hit.at); this.ev({ t: 'npcDie', hp: hit?.part, id: n.id, p: [...n.p], f: n.q.f, why }); for (const o of this.list) if (!o.dead && Math.hypot(o.p[0] - n.p[0], o.p[2] - n.p[2]) < 16 && this.rnd() < .85) this.scare(o, this.g.pp, 1.2);
  }
  prune() { const M = this.maxDead || 26, D = this.list.filter((e) => e.dead); if (D.length > M) { D.sort((a, b) => a.diedAt - b.diedAt); while (D.length > M) this.drop(D.shift()); } } // лишние тела убираются только между шагами: посреди взрыва по ним ещё идёт расчёт
  inherit(n, c, v) { // тело продолжает движение, которое было в анимации
    if (!n.Xp || !n.dtp) return; const o = PARTS[c.part].b * 7, X = n.X, Y = n.Xp, k = 1 / n.dtp, l = [0, 1, 2].map((e) => clamp((X[o + e] - Y[o + e]) * k - n.v[e] * (e !== 1), -5, 5)), q = [0, 0, 0, 0]; qmul(q, X, o + 3, [-Y[o + 3], -Y[o + 4], -Y[o + 5], Y[o + 6]], 0); const s = q[3] < 0 ? -2 : 2, w = [0, 1, 2].map((e) => clamp(q[e] * s * k, -7, 7) * .8); if (![...l, ...w].every(Number.isFinite)) return;
    c.rb.setLinvel({ x: v[0] + l[0] * .8, y: v[1] + l[1] * .8, z: v[2] + l[2] * .8 }, true); c.rb.setAngvel({ x: w[0], y: w[1], z: w[2] }, true);
  }
  fallKind(n, hit, v, why) { // выбор падения: куда попали, с какой стороны, бежал ли человек
    const sp = Math.hypot(v[0], v[2]), r = this.rnd(), F = n.fall = { k: null, t: 0, w: .34, sp: 1, m: this.rnd() < .5, j: Array.from({ length: 15 }, () => this.rnd() * 2 - 1) }; n.settled = 0;
    if (n.down || why === 'blast' || why === 'fall' || Math.abs(v[1]) > 2 || hit?.J > 30 || !this.attached(n, 1) || !this.attached(n, 0)) return; const run = sp > 2.2, fx = Math.sin(n.yaw), fz = Math.cos(n.yaw), front = hit ? hit.d[0] * fx + hit.d[2] * fz : 0, side = hit ? hit.d[0] * fz - hit.d[2] * fx : 0; // front < 0: удар в грудь
    if (run) F.k = 'trip'; else if (!hit) { F.k = r < .6 ? 'knees' : 'side'; F.sp = .72; } else if (hit.part === 2) { F.k = front < .2 ? 'dropback' : r < .5 ? 'knees' : 'side'; F.sp = F.k === 'dropback' ? 1.05 : 1.25; F.w = .26; if (F.k === 'side') F.m = side > 0; }
    else if (Math.abs(side) > .75 && r < .75) { F.k = 'side'; F.m = side > 0; } else if (front < -.4) F.k = r < .4 ? 'death' : r < .7 ? 'dropback' : r < .85 ? 'knees' : 'side'; else F.k = r < .6 ? 'knees' : 'side';
    F.k0 = F.k; F.sp *= .9 + this.rnd() * .22; F.v = run ? [v[0], v[2]] : [0, 0]; F.yaw = n.yaw; const Q = this.pose0(n); F.S0 = Q.S; F.b = Q.b; F.feet = Q.feet; F.h0 = [Q.S[80], Q.S[82]];
  }
  // Мышцы: тело догоняет кадр падения и при этом сталкивается с миром. К концу кадра сила уходит, дальше человек — просто груз
  drive(n, F, dt) {
    F.t += dt * F.sp; const P = this.P, C = P.anim.clips, S = this.S, T = F.k === 'death' ? (P.sample(S, 'death', .12 + F.t, false), C.death.d - .75) : fallPose(S, n.q, F.k, F.t, F.j, F.m, F.feet), u = clamp(F.t / .24, 0, 1), e = u * u * (3 - 2 * u); if (F.t > T) { F.k = null; return; }
    if (F.k !== 'trip') { S[80] += F.h0[0] * (1 - e); S[82] += F.h0[1] * (1 - e); } if (e < 1) { const h = [S[80], S[81], S[82]]; People.blend(S, F.S0, 1 - e); if (F.k !== 'death') S[80] = h[0], S[82] = h[2]; } const f = Math.exp(-dt * 1.5); F.b[0] += F.v[0] * dt; F.b[2] += F.v[1] * dt; F.v[0] *= f; F.v[1] *= f;
    const Y = F.X || null, X = P.world(this.XT ||= new Float32Array(SLOTS * 7), n.q, S, F.b, F.yaw); if (!Y) { F.X = X.slice(); return; } const w0 = F.w * Math.min(1, dt * 60) * Math.min(1, F.t / .07) * (1 - clamp((F.t - T * .74) / (T * .26), 0, 1)) ** .8, k = 13, id = 1 / dt;
    for (const c of n.bodies) { let r = c; while (r && r.part && r.par && r.j) r = r.par; if (!r || r.part || c.free) continue; const o = PARTS[c.part].b * 7, t = c.rb.translation(), lim = c.part > 2 && c.part < 7 ? .6 : c.part === 2 ? .75 : 1, q = [0, 0, 0, 0], z = [0, 0, 0, 0];
      const D = [X[o] - t.x, X[o + 1] - t.y, X[o + 2] - t.z], far = Math.hypot(...D); if (c.part === 0 && far > .55) { F.k = null; return; } const g = w0 * lim * clamp(1.5 - far * 2.5, 0, 1); if (g < .004) continue; const v = c.rb.linvel(), lv = [v.x, v.y, v.z].map((x, i) => x + (clamp(D[i] * k, -5, 5) + (X[o + i] - Y[o + i]) * id - x) * g * (c.part < 2 ? 1 : .5));
      qmul(q, X, o + 3, [-c.q[0], -c.q[1], -c.q[2], c.q[3]], 0); qmul(z, X, o + 3, [-Y[o + 3], -Y[o + 4], -Y[o + 5], Y[o + 6]], 0); const s = q[3] < 0 ? -2 : 2, m = z[3] < 0 ? -2 : 2, a = [0, 1, 2].map((i) => c.w[i] + (clamp(q[i] * s * k + z[i] * m * id, -14, 14) - c.w[i]) * g); if (![...lv, ...a].every(Number.isFinite)) continue; c.rb.setLinvel({ x: lv[0], y: lv[1], z: lv[2] }, true); c.rb.setAngvel({ x: a[0], y: a[1], z: a[2] }, true); c.w = a; }
    F.X.set(X);
  }
  // держится ли часть тела на туловище
  attached(n, i) { for (let k = i; k >= 0; k = PARTS[k].up) for (const c of n.cuts) if (c.part === k && (k !== i || c.whole)) return false; return true; }
  body(n, part, v, o = {}) { // тело с началом в суставе главной кости и поворотом относительно исходной позы
    const R = this.R, w = this.W.w, P = PARTS[part], J = n.q.J[P.b], sl = o.slot ?? P.b, X = n.X, i = sl * 7, rb = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(X[i], X[i + 1], X[i + 2]).setRotation({ x: X[i + 3], y: X[i + 4], z: X[i + 5], w: X[i + 6] }).setLinvel(v[0], v[1], v[2]).setLinearDamping(.05).setAngularDamping(.35).setCcdEnabled(true).setCanSleep(false)); // засыпает только вся кукла сразу (n.sleep): по частям движок копит скорость и потом «стреляет»
    const c = { part, rb, m: 1, I: .03, cols: [], slots: [], j: null, cut: o.from, stub: !!o.stub, w0: this.time }; const own = o.slots || [P.b, ...P.more].filter((b) => !n.cuts.some((e) => e.kids.has(b) && (e.bone !== b)));
    for (const s of own) { const e = s * 7, q = [0, 0, 0, 0], p = qri(X, i + 3, [X[e] - X[i], X[e + 1] - X[i + 1], X[e + 2] - X[i + 2]]); qmul(q, [-X[i + 3], -X[i + 4], -X[i + 5], X[i + 6]], 0, X, e + 3); c.slots.push({ s, p, q }); n.act[s] = 1; }
    this.shape(n, c); n.bodies.push(c); return c;
  }
  shape(n, c) { // капсулы из отрезков исходной позы, обрезанные плоскостями отсечения
    const R = this.R, w = this.W.w, J = n.q.J; for (const k of c.cols) { this.byCol.delete(k.handle); w.removeCollider(k, false); } c.cols = []; let W0 = 0, W1 = 0; const M = [0, 0, 0], ss = n.q.seg.filter((s) => s.part === c.part);
    for (const s of ss) { let a = [...s.a], b = [...s.c], skip = false; const has = (v) => c.slots.some((e) => e.s === this.slotFor(n, s.b, v)); const ia = has(a), ib = has(b); if (!ia && !ib) skip = true; else if (ia !== ib) { let lo = 0, hi = 1; for (let k = 0; k < 7; k++) { const t = (lo + hi) / 2, m = a.map((x, e) => x + (b[e] - x) * t); if (has(m) === ia) lo = t; else hi = t; } const m = a.map((x, e) => x + (b[e] - x) * lo); if (ia) b = m; else a = m; } if (skip) continue;
      // положение кости s.b внутри тела
      const e = c.slots.find((x) => x.s === this.slotFor(n, s.b, ia ? a : b)), tr = (v) => { const r = qr(e.q, 0, v.map((x, k) => x - J[s.b][k])); return r.map((x, k) => x + e.p[k]); }, A = tr(a), Bq = tr(b), d = Bq.map((x, k) => x - A[k]), l = Math.hypot(...d), u = l > 1e-4 ? d.map((x) => x / l) : [0, 1, 0], q = [u[2], 0, -u[0], 1 + u[1]], ql = Math.hypot(...q); const rot = ql < 1e-3 ? { x: 1, y: 0, z: 0, w: 0 } : { x: q[0] / ql, y: q[1] / ql, z: q[2] / ql, w: q[3] / ql }, hh = Math.max(.005, l / 2 - s.r * .5);
      const col = w.createCollider(R.ColliderDesc.capsule(hh, s.r).setTranslation((A[0] + Bq[0]) / 2, (A[1] + Bq[1]) / 2, (A[2] + Bq[2]) / 2).setRotation(rot).setMass(0).setFriction(c.part > 6 ? .8 : .95).setRestitution(0).setCollisionGroups(RG[PG[c.part]]), c.rb); c.cols.push(col); const L0 = Math.hypot(...s.c.map((x, k) => x - s.a[k])) || .05, wt = (L0 + s.r) * s.r * s.r, k = clamp(l / L0, .15, 1); W0 += wt; W1 += wt * k; for (let i = 0; i < 3; i++) M[i] += wt * k * (A[i] + Bq[i]) / 2; }
    if (!c.cols.length) { const col = w.createCollider(R.ColliderDesc.ball(.05).setMass(0).setFriction(.9).setCollisionGroups(RG[1]), c.rb); c.cols.push(col); W0 = 5; W1 = 1; }
    const f = W1 / W0; c.m = Math.max(.5, PARTS[c.part].m * f); c.I = Math.max(.012, INERT[c.part] * f ** 1.6); c.rb.setAdditionalMassProperties(c.m, { x: M[0] / W1, y: M[1] / W1, z: M[2] / W1 }, { x: c.I, y: c.I, z: c.I }, { x: 0, y: 0, z: 0, w: 1 }, true);
  }
  joint(n, c) { // сустав с родительским телом
    if (c.j || c.free) return; const P = PARTS[c.part]; if (P.up < 0) return; const R = this.R, par = n.bodies.find((e) => e.part === P.up && e !== c && e.slots.some((s) => s.s === this.slotFor(n, this.jb(P.b), n.q.J[P.b]))); if (!par) return; if (!c.slots.some((s) => s.s === P.b)) return;
    const pt = par.rb.translation(), pq = par.rb.rotation(), t = c.rb.translation(), l = qri([pq.x, pq.y, pq.z, pq.w], 0, [t.x - pt.x, t.y - pt.y, t.z - pt.z]), a1 = { x: l[0], y: l[1], z: l[2] }, z = { x: 0, y: 0, z: 0 }; let D;
    if ([4, 6, 8, 10].includes(c.part)) { const J = n.q.J, a = J[P.b], b = n.q.E[P.b], d = b.map((x, k) => x - a[k]), knee = c.part >= 8, ax = knee ? [1, 0, 0] : (() => { const y = [d[1], -d[0], 0], L = Math.hypot(...y); return y.map((x) => x / L); })(); D = R.JointData.revolute(a1, z, { x: ax[0], y: ax[1], z: ax[2] }); D.limitsEnabled = true; D.limits = [-.06, knee ? 2.35 : 2.45]; } else D = R.JointData.spherical(a1, z);
    c.j = this.W.w.createImpulseJoint(D, par.rb, c.rb, true); c.j.setContactsEnabled(false); c.par = par;
  }
  jb(b) { return PARENT[b]; }
  push(n, part, d, J, at) { const c = n.bodies?.find((e) => e.part === part) || n.bodies?.[0]; if (!c) return; c.rb.applyImpulseAtPoint({ x: d[0] * J, y: d[1] * J, z: d[2] * J }, { x: at[0], y: at[1], z: at[2] }, true); if (J > 20) for (const e of n.bodies) if (e !== c) { const k = J * .6 / 85 * e.m; e.rb.applyImpulse({ x: d[0] * k, y: d[1] * k, z: d[2] * k }, true); } n.calm = 0; }
  pushAll(n, d, v) { for (const e of n.bodies || []) { const k = e.m * v * (.7 + this.rnd() * .6); e.rb.applyImpulse({ x: d[0] * k, y: d[1] * k, z: d[2] * k }, true); e.rb.applyTorqueImpulse({ x: (this.rnd() - .5) * k * .05, y: (this.rnd() - .5) * k * .05, z: (this.rnd() - .5) * k * .05 }, true); } n.calm = 0; }
  // ---------- отсечение ----------
  // bone — кость, f — доля длины; всё, что дальше плоскости, становится отдельным телом с собственной ячейкой
  cut(n, bone, f, dir, kick = 2.2) {
    const slot = CUT0 + n.cuts.length; if (slot >= SLOTS || n.cuts.some((c) => c.bone === bone && f > c.f - .15)) return false;
    const J = n.q.J, a = J[bone], b = n.q.E[bone], p = a.map((x, k) => x + (b[k] - x) * f), l = Math.hypot(...b.map((x, k) => x - a[k])), ax = b.map((x, k) => (x - a[k]) / l), dl = qri(n.X, bone * 7 + 3, dir), dn = dl[0] * ax[0] + dl[1] * ax[1] + dl[2] * ax[2], tilt = ax.map((x, k) => x + (this.rnd() - .5) * .35 + (dl[k] - dn * x) * .0), tl = Math.hypot(...tilt), nn = tilt.map((x) => x / tl);
    const kids = new Set(); for (let i = 0; i < NB; i++) if (isBelow(i, bone)) kids.add(i); const part = PART_OF[bone], whole = bone === 2 || bone === 4, c = { bone, f, p, n: nn, slot, of: bone, kids, part, whole }; const X = n.X; for (let k = 0; k < 7; k++) X[slot * 7 + k] = X[bone * 7 + k];
    const under = n.cuts.filter((e) => e.bone === bone && e.f > f); if (under.length) { c.of = bone; for (const e of under) e.of = slot; n.cuts.unshift(c); } else n.cuts.push(c); n.act[slot] = 1; this.ev({ t: 'npcCut', id: n.id, bone, slot, p, n: nn });
    if (!n.bodies) n.bodies = []; const P0 = this.P.toWorld(n.q, X, bone, bone, p), wn = qr(X, bone * 7 + 3, nn), v = n.dead ? null : n.v; let D;
    if (n.dead || n.act[bone] === 2) { const C = n.bodies.find((e) => e.slots.some((s) => s.s === bone)); if (!C) return true; const lv = C.rb.linvel(); D = this.split(n, C, c, [lv.x, lv.y, lv.z]); }
    else { // живой: отрезанное сразу становится физическим, остальное двигает анимация
      const sl = [slot, ...[PARTS[part].b, ...PARTS[part].more].filter((b2) => kids.has(b2) && b2 !== bone && n.act[b2] !== 2)]; D = this.body(n, part, v, { slots: sl, slot, from: c }); D.free = true; const own = (x) => n.bodies.some((e) => e.slots.some((s) => s.s === x)), add = (pp) => PARTS.forEach((q, i) => { if (q.up === pp && kids.has(q.b) && !own(q.b)) { const e = this.body(n, i, v, { slots: [q.b, ...q.more].filter((x) => !own(x)) }); this.jointTo(n, e, i === pp ? null : n.bodies.find((x) => x.part === pp && x.slots.some((s) => s.s === slot || kids.has(s.s)))); add(i); } }); add(part); for (const e of n.bodies) for (const s of e.slots) n.act[s.s] = 2; }
    if (D) { const k = D.m * kick * .5; D.rb.applyImpulse({ x: (dir[0] * .6 + wn[0]) * k, y: (dir[1] * .6 + wn[1] + .5) * k, z: (dir[2] * .6 + wn[2]) * k }, true); D.rb.applyTorqueImpulse({ x: (this.rnd() - .5) * k * .06, y: (this.rnd() - .5) * k * .06, z: (this.rnd() - .5) * k * .06 }, true); }
    const big = whole || [7, 11, 14, 17].includes(bone); this.jet(n, bone, bone, p, nn, big ? 8 : 5.5, big ? 1.15 : .85); this.jet(n, slot, bone, p, nn.map((x) => -x), 1.6, .5); n.ws = bone; n.wb = bone; n.wp = p; void P0; return true;
  }
  jointTo(n, c, par) { if (!par) return; const s = PARTS[c.part].up; void s; const R = this.R, pt = par.rb.translation(), pq = par.rb.rotation(), t = c.rb.translation(), l = qri([pq.x, pq.y, pq.z, pq.w], 0, [t.x - pt.x, t.y - pt.y, t.z - pt.z]); const old = c.j; if (old) this.W.w.removeImpulseJoint(old, true); c.j = null; const a1 = { x: l[0], y: l[1], z: l[2] }, z = { x: 0, y: 0, z: 0 }; let D; if ([4, 6, 8, 10].includes(c.part)) { const a = n.q.J[PARTS[c.part].b], b = n.q.E[PARTS[c.part].b], d = b.map((x, k) => x - a[k]), knee = c.part >= 8, L = Math.hypot(d[0], d[1]); D = R.JointData.revolute(a1, z, knee ? { x: 1, y: 0, z: 0 } : { x: d[1] / L, y: -d[0] / L, z: 0 }); D.limitsEnabled = true; D.limits = [-.06, 2.4]; } else D = R.JointData.spherical(a1, z); c.j = this.W.w.createImpulseJoint(D, par.rb, c.rb, true); c.j.setContactsEnabled(false); c.par = par; }
  glue(n, par, bone) { const X = n.X, m = par.slots[0].s * 7, o = bone * 7, q = [0, 0, 0, 0], a = [0, 0, 0, 0], e = par.slots[0]; /* начало тела = ячейка 0 без её сдвига */ qmul(a, X, m + 3, [-e.q[0], -e.q[1], -e.q[2], e.q[3]], 0); const g = qr(a, 0, e.p), O = [X[m] - g[0], X[m + 1] - g[1], X[m + 2] - g[2]], p = qri(a, 0, [X[o] - O[0], X[o + 1] - O[1], X[o + 2] - O[2]]); qmul(q, [-a[0], -a[1], -a[2], a[3]], 0, X, o + 3); par.slots.push({ s: bone, p, q }); n.act[bone] = 1; }
  split(n, C, c, v) { // разделить тело куклы
    const w = this.W.w, kidsOf = n.bodies.filter((e) => e.par === C); const far = C.slots.filter((s) => c.kids.has(s.s) && s.s !== c.bone).map((s) => s.s); for (const e of n.cuts) if (e !== c && e.bone === c.bone && C.slots.some((s) => s.s === e.slot) && e.f > c.f) far.push(e.slot);
    if (c.whole) { // шея или поясница: сустав просто разрывается, остаток кости уходит родителю
      const par = C.par; if (C.j) { w.removeImpulseJoint(C.j, true); C.j = null; C.par = null; } C.free = true; const e = C.slots.find((s) => s.s === c.bone); e.s = c.slot; if (par) this.glue(n, par, c.bone); this.shape(n, C); return C;
    }
    const D = this.body(n, C.part, v, { slots: [c.slot, ...far], slot: c.slot, from: c }); D.free = true; C.slots = C.slots.filter((s) => !far.includes(s.s)); this.shape(n, C); for (const e of kidsOf) this.jointTo(n, e, D); return D;
  }
  stepRag(n, dt) {
    let mx = 0; const X = n.X; if (!n.bodies.length) return; if (n.sleep) { if (n.bodies.every((c) => c.rb.isSleeping())) return; n.sleep = false; n.calm = 0; for (const c of n.bodies) c.rb.wakeUp(); }
    const F = n.fall;
    for (const c of n.bodies) {
      const t = c.rb.translation(), r = c.rb.rotation(), q = c.q = [r.x, r.y, r.z, r.w]; if (!(t.y > -8 && Math.abs(t.x) < 500 && Math.abs(t.z) < 500)) { this.drop(n); return; } for (const s of c.slots) { const o = s.s * 7, p = qr(q, 0, s.p), z = [0, 0, 0, 0]; qmul(z, q, 0, s.q, 0); X[o] = t.x + p[0]; X[o + 1] = t.y + p[1]; X[o + 2] = t.z + p[2]; for (let k = 0; k < 4; k++) X[o + 3 + k] = z[k]; }
      const v = c.rb.linvel(), a = c.rb.angvel(); c.w = [a.x, a.y, a.z]; mx = Math.max(mx, Math.hypot(v.x, v.y, v.z) + Math.hypot(a.x, a.y, a.z) * .1);
    }
    // шея гнётся плавно: её кость берёт половину поворота головы
    const hd = n.bodies.find((c) => c.part === 2 && c.par && c.j); if (hd && !n.cuts.some((c) => c.bone === 4)) { const a = 3 * 7 + 3, b = 4 * 7 + 3, s = X[a] * X[b] + X[a + 1] * X[b + 1] + X[a + 2] * X[b + 2] + X[a + 3] * X[b + 3] < 0 ? -1 : 1; let l = 0; for (let k = 0; k < 4; k++) { X[b + k] = X[b + k] * s * .55 + X[a + k] * .45; l += X[b + k] ** 2; } l = Math.sqrt(l); for (let k = 0; k < 4; k++) X[b + k] /= l; }
    if (F?.k) this.drive(n, F, dt); const h = dt * 60;
    for (const c of n.bodies) { // суставы: пределы, тонус и вязкость. Коэффициенты меньше единицы, поэтому раскачки быть не может
      const p = c.par; if (!p || !c.j) continue; const pq = p.q, e = [0, 0, 0, 0]; qmul(e, [-pq[0], -pq[1], -pq[2], pq[3]], 0, c.q, 0); if (e[3] < 0) for (let k = 0; k < 4; k++) e[k] = -e[k]; const sn = Math.hypot(e[0], e[1], e[2]), an = 2 * Math.atan2(sn, e[3]), f = sn > 1e-5 ? an / sn : 2, r = [e[0] * f, e[1] * f, e[2] * f], w = qri(pq, 0, [c.w[0] - p.w[0], c.w[1] - p.w[1], c.w[2] - p.w[2]]);
      const I = 1 / (1 / c.I + 1 / p.I), L = LIM[c.part], visc = (n.calm > .15 ? .4 : c.part === 2 ? .2 : .12) * Math.min(1, h), d = [0, 0, 0];
      for (let k = 0; k < 3; k++) { d[k] = -w[k] * visc; if (L) { const x = r[k] < L[k * 2] ? L[k * 2] - r[k] : r[k] > L[k * 2 + 1] ? L[k * 2 + 1] - r[k] : 0; if (x) { const want = clamp(x * 9, -5, 5), dv = want - w[k]; if (dv * x > 0) d[k] = clamp(dv, -14, 14) * .85; } } }
      const j = qr(pq, 0, d.map((x) => x * I)); if (Number.isFinite(j[0] + j[1] + j[2]) && Math.abs(j[0]) + Math.abs(j[1]) + Math.abs(j[2]) > 1e-6) { c.rb.applyTorqueImpulse({ x: j[0], y: j[1], z: j[2] }, false); p.rb.applyTorqueImpulse({ x: -j[0], y: -j[1], z: -j[2] }, false); }
    }
    n.move = true; n.calm = mx < .4 ? (n.calm || 0) + dt : 0; const D = n.calm > .25 ? 5 : this.time - n.diedAt > 2.5 ? 1.2 : .35; if (D !== n.damp) { n.damp = D; for (const c of n.bodies) { c.rb.setAngularDamping(D); c.rb.setLinearDamping(D > 2 ? 3 : .05); } } if (n.calm > .8 || (mx < 1.2 && this.time - n.diedAt > 7 && !n.calm && this.rnd() < .02)) { n.sleep = true; for (const c of n.bodies) c.rb.sleep(); }
    if (!n.wet && n.calm > .3 && n.dead) { n.wet = true; const w = (s, b, v) => (v ? this.P.toWorld(n.q, X, s, b, v) : this.slotPos(n, s)); if (n.ws !== undefined) this.pool(w(n.ws, n.wb, n.wp), n.cuts.length ? 1.25 : 1); else this.pool(this.slotPos(n, 2), .8); for (const c of n.cuts.slice(0, 3)) this.pool(w(c.slot, c.bone, c.p), .55); }
    // тело скользит — за ним остаётся мазок
    const C = n.bodies.find((c) => c.part === 1) || n.bodies[0], ct = C.rb.translation(), cv = C.rb.linvel(), cs = Math.hypot(cv.x, cv.z); if (n.dead && n.ws !== undefined && cs > .7 && (n.sm || 0) < 16 && ct.y - (n.gy ?? 0) < .4 && Math.hypot(ct.x - (n.sx ?? 1e9), ct.z - (n.sz ?? 1e9)) > .11) { n.sm = (n.sm || 0) + 1; n.sx = ct.x; n.sz = ct.z; const h = this.g.ray([ct.x, ct.y, ct.z], [0, -1, 0], .6, SOLID); if (h && h.normal.y > .8) this.stain(h, [ct.x, ct.y - h.timeOfImpact, ct.z], [0, 1, 0], [cv.x, 0, cv.z], .13, 14, 1.3, 0); }
  }
  wake(p, R) { for (const n of this.list) if (n.dead && n.sleep) { const c = this.slotPos(n, 0); if (Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]) < R) { n.sleep = false; n.calm = 0; for (const e of n.bodies) e.rb.wakeUp(); } } }
  step(dt) {
    if (!this.time && this.count) { this.time = 1e-6; return; } if (this.count && !this.ready) { this.ready = true; this.populate(); } // лучи работают только после первого шага физики
    this.prune(); this.time += dt; this.fr++; this.nsp = 420; this.view = this.g.war?.fpv ? this.g.war.fpv.p : this.g.pp; for (const n of [...this.list]) { if (n.jets?.length) this.stepJets(n, dt); if (!n.dead) { this.stepLive(n, dt); if (n.dead) continue; if (n.bodies) this.stepRag(n, dt); } else if (n.bodies) this.stepRag(n, dt); }
    if (this.ropes.length) this.stepGuts(dt); if (this.fr % 30 === 7) this.stepHelp();
    this.spawnT -= dt; if (this.count && this.spawnT <= 0) { this.spawnT = 1.6; const live = this.list.filter((n) => !n.dead).length; if (live < this.count * .8 && this.time - (this.last ?? -99) > 9) { const e = this.N.filter((n) => n.end && Math.hypot(n.x - this.g.pp[0], n.z - this.g.pp[2]) > 48), s = e[Math.floor(this.rnd() * e.length)]; if (s && (!this.g.war || this.g.war.sand)) { const n = this.add([s.x, .2, s.z]); n.from = s; this.walkTo(n, s.to[0]); } } }
  }
  // снимок: id, маска ячеек, затем по 7 чисел на ячейку
  flush() {
    let len = 0; const L = []; for (const n of this.list) { if (n.dead && !n.move) continue; n.move = false; const k = CUT0 + n.cuts.length; L.push([n, k]); len += 2 + k * 7; } const o = new Float32Array(len); let i = 0; for (const [n, k] of L) { o[i++] = n.id; o[i++] = k; o.set(n.X.subarray(0, k * 7), i); i += k * 7; } return o;
  }
}
Object.assign(Crowd.prototype, Wounds);
