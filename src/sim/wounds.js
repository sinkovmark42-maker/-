// Ранения по частям тела: раненый падает, хромает, истекает кровью, и его можно спасти. Здесь же вспоротый живот, кишки и разрыв тела взрывом.
import { People, PARTS, NB, qr, qri, qmul } from '../shared/people.js';
import { clamp } from '../shared/util.js';
import { fallPose, setArms } from './falls.js';
// руки: [вперёд, в сторону, внутрь, локоть] левая и правая
const BELLY = [.42, .16, 1.15, 1.75, .5, .18, 1.1, 1.65], LAID = [.12, .12, 1.0, 1.25, .18, .14, .95, 1.2], THIGH = [.75, .12, .5, .55, .75, .12, .5, .55], NG = 30, GAP = .043, GR = .0155, PIN = [0, 9, 19, 29];

export const Wounds = {
  // куда попали: head, chest, belly, arm, leg
  zone(n, h) { const p = h.s.part; if (p === 2) return 'head'; if (p > 6) return 'leg'; if (p > 2) return 'arm'; return p === 1 && (h.s.b === 3 || this.bindAt(n, h)[1] > n.q.J[3][1] + .06) ? 'chest' : 'belly'; },
  bindAt(n, h) { const b = h.s.b, s = this.slotFor(n, b, h.s.a.map((x, i) => x + (h.s.c[i] - x) * h.f)); return this.P.toBind(n.q, n.X, s, b, h.at); },
  pose0(n) { // нынешняя поза в осях тела: с неё начинается падение
    const X = n.X, S = new Float32Array(83), al = n.q.al, iy = [0, -Math.sin(n.yaw / 2), 0, Math.cos(n.yaw / 2)], q = [0, 0, 0, 0], z = [0, 0, 0, 0], b0 = [n.p[0], n.gy ?? n.p[1], n.p[2]];
    for (let b = 0; b < NB; b++) { qmul(q, X, b * 7 + 3, [-al[b * 4], -al[b * 4 + 1], -al[b * 4 + 2], al[b * 4 + 3]], 0); qmul(z, iy, 0, q, 0); S.set(z, b * 4); } const h = qri([0, -iy[1], 0, iy[3]], 0, [X[0] - b0[0], X[1] - b0[1], X[2] - b0[2]]), J = n.q.J[0]; for (let k = 0; k < 3; k++) S[80 + k] = (h[k] - J[k]) / n.q.hip;
    return { S, b: b0, feet: [16, 19].map((b) => qri([0, -iy[1], 0, iy[3]], 0, [X[b * 7] - b0[0], X[b * 7 + 1] - b0[1], X[b * 7 + 2] - b0[2]])) };
  },
  maim(n, z, h) { if (n.unit?.cmd) return; if (z === 'leg') n.leg = h.s.part < 9 ? 14 : 17; else if (z === 'arm') n.arm = h.s.part < 5 ? 7 : 11; },
  mortal(n, z, T) { if (n.unit?.cmd || n.dead) return; n.dying = z; n.bleed = Math.max(n.bleed || 0, n.hp / T); n.bq = 1e9; },
  // живой человек падает: z — отчего, hold — сколько лежит, d — направление удара
  fell(n, z, hold, d) {
    if (n.dead || n.unit?.cmd) return; n.aid = null; n.kneel = false; n.pal = null; const D = n.down; if (D) { D.hold = Math.max(D.hold, (D.lt || 0) + hold); if (D.ph === 'up') D.ph = 'fall'; return; }
    const sp = Math.hypot(n.v[0], n.v[2]), r = this.rnd(), Y = n.yaw, fr = d ? d[0] * Math.sin(Y) + d[2] * Math.cos(Y) : 0, m = z === 'leg' ? n.leg === 14 : this.rnd() < .5, W = [['knees', 0, 1.9], ['side', m ? 1.571 : -1.571, 1.5], ['dropback', 3.142, 1.5]];
    let k; if (sp > 2.2) k = ['trip', 0, 2.1]; else { const want = n.guts ? 2 : z === 'blast' ? (fr < 0 ? 2 : 0) : z === 'chest' && fr < -.3 ? (r < .6 ? 2 : 1) : z === 'leg' ? (r < .65 ? 1 : 0) : r < .55 ? 1 : 0; k = W[want]; let bs = this.clear(n, Y + k[1], k[2]) / k[2]; if (bs < .98) for (const w of W) { const c = this.clear(n, Y + w[1], w[2]) / w[2]; if (c > bs + .1) { bs = c; k = w; } } } // не падать сквозь стену
    const P0 = this.pose0(n); n.down = { k: k[0], m, t: 0, lt: 0, ph: 'fall', hold, z, sp: z === 'chest' ? 1.05 : .92, S0: P0.S, feet: P0.feet, j: Array.from({ length: 15 }, () => this.rnd() * 2 - 1), w: Array.from({ length: 15 }, () => .7 + this.rnd() * 1.9), v: sp > 2.2 ? [n.v[0], n.v[2]] : [0, 0] };
  },
  poseDown(n, dt) {
    const D = n.down, S = this.S, lie = D.ph === 'lie', C = this.P.anim.clips; D.lt = lie ? D.lt + dt : D.lt; if (D.ph === 'fall') D.t += dt * D.sp; else if (D.ph === 'up') D.t -= dt * (D.t > .75 ? .48 : .66);
    const A = (lie ? Math.min(1, D.lt * 1.5) : 0) * (n.dying ? .12 + .75 * clamp(n.hp / 60, 0, 1) : .5), T0 = this.time, calm = D.z === 'belly' || n.guts || n.dying ? .3 : 1, j = D.j.map((x, i) => (x + A * Math.sin(T0 * D.w[i] + i * 2.1) * (i < 5 ? .5 : .75)) * (i > 8 && D.ph !== 'up' ? calm : 1)), u = clamp(D.t / .24, 0, 1), arms = D.z === 'belly' || n.guts || n.dying ? (D.k === 'dropback' ? LAID : BELLY) : D.z === 'leg' ? THIGH : null, aw = clamp(D.t * 2.5, 0, 1) * (D.ph === 'up' ? .6 : 1) * (n.dying ? .35 + .65 * clamp(n.hp / 40, 0, 1) : 1);
    const T = fallPose(S, n.q, D.k, D.t, j, D.m, D.ph === 'up' ? null : D.feet, arms, aw); if (D.ph === 'fall' && D.t >= T - .02) { D.t = T - .02; D.ph = 'lie'; if (n.dying || n.bleed) this.pool(this.slotPos(n, n.bs ?? 0), n.guts ? 1.25 : .7); }
    if (D.ph === 'fall' && u < 1) { const e = u * u * (3 - 2 * u); People.blend(S, D.S0, 1 - e); }
    if (D.ph === 'up' && D.t < .4) { n.t += dt; People.blend(S, this.P.sample(this.S2, 'idle', n.t), 1 - clamp(D.t / .4, 0, 1)); }
    this.P.world(n.X, n.q, S, [n.p[0], n.gy ?? n.p[1], n.p[2]], n.yaw, n.act); void C;
    if (lie && !n.dying && D.lt > D.hold && !n.cuts.some((c) => c.part > 6)) D.ph = 'up'; if (D.ph === 'up' && D.t <= .02) { n.down = null; n.cur = 'idle'; n.prev = null; n.bl = 1; if (n.lk) { n.lk.k = n.lk.y = n.lk.p = 0; } if (!n.unit && !n.home && n.mode !== 'flee' && n.mode !== 'idle') { n.from = null; this.walkTo(n, this.nearNode(n.p)); } }
  },
  hurtPose(n, S, c) { // стоя: хромота, рука на ране, повисшая рука
    if (n.leg && n.sp > .3) { const b = n.leg, s = b === 14 ? 1 : -1, x = clamp(S[b * 4] * 3, -1, 1); People.blend(S, this.P.sample(this.S2, 'idle', 0), .42, b, b + 3); const a = s * (.055 + .075 * Math.max(0, x)) * -.5, q = [Math.sin(.05), 0, Math.sin(a), Math.cos(a)], l = Math.hypot(...q); for (let k = 0; k < 4; k++) q[k] /= l; for (let i = 1; i < 14; i++) { const v = S.slice(i * 4, i * 4 + 4); qmul(S.subarray(i * 4, i * 4 + 4), q, 0, v, 0); } }
    if (n.gc || n.weak) setArms(S, S.subarray(12, 16), BELLY, .92); else if (n.arm) { const L = n.arm === 7, dn = [.08, .13, .35, .45], h = [.62, .12, 1.3, 1.6]; setArms(S, S.subarray(12, 16), L ? [...dn, ...h] : [...h, ...dn], .85); } void c;
  },
  // ---------- помощь ----------
  stepHelp() { // к раненому подбегает кто-то смелый (к солдату — свой солдат) и перевязывает
    for (const n of this.list) { if (n.dead || !n.dying || n.guts || n.down?.ph !== 'lie') continue; const o = n.helper; if (o && o.aid === n && !o.dead && !o.down) continue; n.helper = null; let b = null, bd = n.unit ? 26 : 24;
      for (const e of this.list) { if (e === n || e.dead || e.down || e.aid || e.gc || e.leg || e.calmOnly || e.cuts.length || Math.abs(e.p[1] - n.p[1]) > 1.6) continue; if (n.unit ? !e.unit || e.unit.side !== n.unit.side || e.unit.cmd || e.unit.tgt : e.unit || e.home || (/flee|cower/.test(e.mode) && !(e.brave > .6 && this.time - (this.last ?? -99) > 5))) continue; const l = Math.hypot(e.p[0] - n.p[0], e.p[2] - n.p[2]); if (l < bd) { bd = l; b = e; } }
      if (b) { b.aid = n; b.at2 = 0; b.kneel = false; b.pal = null; b.dir = undefined; n.helper = b; } }
  },
  aidBrain(n, dt) {
    const T = n.aid, c = this.slotPos(T, 1), dx = c[0] - n.p[0], dz = c[2] - n.p[2], l = Math.hypot(dx, dz), a = Math.atan2(dx, dz); if (n.react > 0 && (n.react -= dt) <= 0 && !n.unit && n.brave < .75) { n.aid = null; n.kneel = false; this.panic(n); return [0, n.yaw]; }
    if (T.dead || !T.dying || !T.down || (n.at2 += dt) > 30 || n.unit?.tgt && n.at2 > .5 && l > 3) { n.aid = null; n.kneel = false; if (!n.unit) { n.from = null; this.walkTo(n, this.nearNode(n.p)); } return [0, n.yaw]; }
    if (l > (n.kneel ? 1.25 : .95)) { n.kneel = false; n.think -= dt; if (n.think <= 0) { n.think = .22; n.dir = this.steer(n, a, Math.min(1.4, l)); } return [n.unit ? n.run : 3.6, n.dir ?? a]; }
    n.kneel = true; T.help = (T.help || 0) + dt; if (T.help > 5) this.save(T); return [0, a];
  },
  save(n) { n.dying = null; n.bleed = 0; n.help = 0; n.helper = null; n.hp = Math.max(n.hp, 55); n.weak = true; n.gc = 0; n.fear = 0; n.react = 0; if (n.down) n.down.hold = n.down.lt + 2.5; this.ev({ t: 'saved', id: n.id, p: this.slotPos(n, 1) }); },
  wounded(o, d, R = 3.4) { let b = null, bs = .55; for (const n of this.list) { if (n.dead || n.unit?.cmd || !(n.dying || n.down || n.bleed || n.gc)) continue; const c = this.slotPos(n, 1), v = c.map((x, i) => x - o[i]), l = Math.hypot(...v); if (l > R) continue; const k = (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / l; if (k > bs) { bs = k; b = n; } } return b; },
  // ---------- нож и живот ----------
  stab(h, d) {
    const n = h.n, z = this.zone(n, h), alive = !n.dead, r = [d[2], .25 - this.rnd() * .5, -d[0]]; this.wound(n, h, alive ? .03 : .062, d, alive ? 1 : .7, 2, alive && z !== 'head' ? [r[0] * .4, 1, r[2] * .4] : r);
    if (!alive) { if (z === 'belly') this.gash(n, h, 1.5); this.push(n, h.s.part, d, 3, h.at); return; } if (n.unit?.cmd && this.tough(n)) return; n.hc = 'hitc'; n.hurt = .36;
    if (z === 'head') { this.die(n, { part: 2, d, J: 3, at: h.at }, n.v); if (h.s.b === 4) this.jet(n, 4, 4, this.P.toBind(n.q, n.X, 4, 4, h.at), qri(n.X, 31, [-d[0], .2, -d[2]]), 4, .7); return; }
    if (z === 'belly') this.gash(n, h, 1); else { n.hp -= z === 'chest' ? 30 : 14; n.bs = h.s.b; n.bleed = Math.max(n.bleed || 0, z === 'chest' ? 1.6 : .8); n.bq = z === 'chest' ? 1e9 : 9; this.maim(n, z, h); if (z === 'leg') this.fell(n, z, 3.5, d); else if (z === 'chest' && n.hp < 45) { this.mortal(n, z, 20); this.fell(n, z, 9, d); } }
    if (n.hp <= 0) this.die(n, { part: h.s.part, d, J: 4, at: h.at }, n.v); else { this.scare(n, this.g.pp, 3, .02); this.pain(n, 1.2); }
  },
  gash(n, h, k) { // удары в живот копятся: с третьего удара ножом (мачете рубит за два) живот раскрыт
    n.gc = (n.gc || 0) + k; const open = n.gc >= 3 && !n.guts; if (open) this.spill(n, h); if (n.dead) return; n.hp -= 15 * k; n.bs = 1; if (open || n.guts) { n.hp = clamp(n.hp, 12, 42); this.mortal(n, 'belly', 20); this.fell(n, 'belly', 99); } else { n.bleed = Math.max(n.bleed || 0, 1.1 * k); n.bq = 1e9; }
  },
  front(q) { // передняя точка живота на настоящей поверхности тела
    if (q.fr) return q.fr; const V = q.lod[0], F = new Float32Array(this.P.bin, V.v, V.nv * 7), y = q.J[1][1] - .01, r = [0, 0, 0].map(() => q.J[1][2] + .1), X = [-.05, 0, .05]; let m = 0; for (let i = 0; i < V.nv; i++) { const o = i * 7; if (Math.abs(F[o]) < .09 && F[o + 1] > q.J[0][1] - .04 && F[o + 1] < q.J[2][1] + .1) m = Math.max(m, F[o + 2]); if (Math.abs(F[o + 1] - y) > .035) continue; for (let k = 0; k < 3; k++) if (Math.abs(F[o] - X[k]) < .03 && F[o + 2] > r[k]) r[k] = F[o + 2]; } return (q.fr = { y, z: r, m });
  },
  spill(n, h) {
    const f = this.front(n.q), bx = h ? clamp(this.bindAt(n, h)[0], -.045, .045) : 0, sl = this.slotFor(n, 1, [bx, f.y, 0]), at = (x, z) => this.P.toWorld(n.q, n.X, sl, 1, [bx + x, f.y, z]), zf = f.z[1]; this.W.events.push({ t: 'wound', id: n.id, b: 1, p: [bx, f.y, zf], r: .082, k: 2.3, d: [0, 0, -1], g: [1, .12, 0], dn: qri(n.X, 10, [0, -1, 0]) });
    const G = n.guts = { id: n.id, n, sl, x: bx, y: f.y, z: zf, m: f.m, P: new Float32Array(NG * 3), Q: new Float32Array(NG * 3), gy: new Float32Array(NG).fill(-99), t: 0, i: 0, calm: 0, live: true }; for (let i = 0; i < NG; i++) { const p = at((this.rnd() - .5) * .07, zf - .015 + this.rnd() * .02); G.P.set(p, i * 3); G.Q.set(p, i * 3); }
    this.ropes.push(G); if (this.ropes.filter((g) => g.live).length > 7) this.ropes.find((g) => g.live).live = false; this.spray(at(0, zf + .02), qr(n.X, 10, [0, .1, 1]), 16, { v: 1.6, sp: .8, r: 1.6 }); this.ev({ t: 'guts', id: n.id, p: at(0, zf) }); n.ws = sl; n.wb = 1; n.wp = [bx, f.y, zf];
  },
  stepGuts(dt) { // верёвка из точек: тяжесть, длина звеньев, тело, пол. Петли держатся за рану
    for (const G of this.ropes) { if (!G.live) continue; const { P, Q, n } = G, at = PIN.map((_, i) => this.P.toWorld(n.q, n.X, G.sl, 1, [G.x + [-.05, -.018, .02, .05][i], G.y, G.z + .004])); if (G.still) { if (Math.hypot(P[0] - at[0][0], P[1] - at[0][1], P[2] - at[0][2]) < .012) continue; G.still = false; G.calm = 0; }
      G.t += dt; const L = GAP * (.3 + .7 * clamp(G.t / 2.4, 0, 1) ** .7), dr = .985, g = 9.81 * dt * dt; let mx = 0; for (let i = 0; i < NG * 3; i += 3) for (let k = 0; k < 3; k++) { const v = clamp((P[i + k] - Q[i + k]) * dr, -.09, .09); Q[i + k] = P[i + k]; P[i + k] += v - (k === 1 ? g : 0); }
      const caps = n.q.seg.filter((s) => s.part < 2 || s.part === 7 || s.part === 9).map((s) => [...this.segWorld(n, s), s.r + GR + (s.part < 2 ? .012 : .008)]); { const J = n.q.J, zc = J[1][2] + .01, w = (y) => this.P.toWorld(n.q, n.X, G.sl, 1, [0, y, zc]); caps.push([w(J[0][1] - .04), w(J[2][1] + .08), G.m - zc + GR]); } for (let c = 0; c < 5; c++) { const i = G.i = (G.i + 7) % NG, o = i * 3, h = this.g.ray([P[o], P[o + 1] + .25, P[o + 2]], [0, -1, 0], 3, SOLID_); G.gy[i] = h && h.normal.y > .3 ? P[o + 1] + .25 - h.timeOfImpact : G.gy[i]; }
      for (let it = 0; it < 7; it++) {
        PIN.forEach((p, i) => { for (let k = 0; k < 3; k++) P[p * 3 + k] = at[i][k]; });
        for (let i = 0; i < NG - 1; i++) { const a = i * 3, b = a + 3, x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], l = Math.hypot(x, y, z) || 1e-5, f = (l - L) / l * .5; P[a] += x * f; P[a + 1] += y * f; P[a + 2] += z * f; P[b] -= x * f; P[b + 1] -= y * f; P[b + 2] -= z * f; }
        if (it % 3 === 2) for (let i = 0; i < NG; i++) for (let j = i + 3; j < NG; j++) { const a = i * 3, b = j * 3, x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], q = x * x + y * y + z * z; if (q > .00085 || q < 1e-9) continue; const l = Math.sqrt(q), f = (.0292 - l) / l * .35; P[a] -= x * f; P[a + 1] -= y * f; P[a + 2] -= z * f; P[b] += x * f; P[b + 1] += y * f; P[b + 2] += z * f; }
        for (let i = 0; i < NG; i++) { if (PIN.includes(i)) continue; const o = i * 3; for (const [a, b, r] of caps) { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], s = clamp(((P[o] - a[0]) * ux + (P[o + 1] - a[1]) * uy + (P[o + 2] - a[2]) * uz) / (ux * ux + uy * uy + uz * uz || 1e-9), 0, 1), x = P[o] - a[0] - ux * s, y = P[o + 1] - a[1] - uy * s, z = P[o + 2] - a[2] - uz * s, l = Math.hypot(x, y, z) || 1e-5; if (l < r) { const f = (r - l) / l; P[o] += x * f; P[o + 1] += y * f; P[o + 2] += z * f; if (it === 6) for (let k = 0; k < 3; k++) Q[o + k] += (P[o + k] - Q[o + k]) * .35; } } const y = (G.gy[i] > -90 ? G.gy[i] : G.gy.reduce((m, v) => Math.max(m, v), -99)) + GR * .9; if (P[o + 1] < y) { P[o + 1] = y; if (it === 6) { Q[o] += (P[o] - Q[o]) * .7; Q[o + 2] += (P[o + 2] - Q[o + 2]) * .7; Q[o + 1] = y; } } }
      }
      for (let i = 0; i < NG * 3; i++) mx = Math.max(mx, Math.abs(P[i] - Q[i])); G.calm = mx < .0009 && G.t > 3 ? G.calm + dt : 0; if (G.calm > .5 || (G.t > 12 && n.dead && n.sleep)) G.still = true; G.move = true; if (!Number.isFinite(P[0] + P[45])) { G.live = false; G.move = false; } }
  },
  flushGuts() { const L = this.ropes.filter((g) => g.move); if (!L.length) return null; const o = new Float32Array(L.length * (NG * 3 + 1)); L.forEach((g, i) => { g.move = false; o[i * (NG * 3 + 1)] = g.id; o.set(g.P, i * (NG * 3 + 1) + 1); }); return o; },
  // ---------- взрыв вплотную: тело разрывает на куски ----------
  gib(n, p, k) {
    const c = this.slotPos(n, 1), a = c.map((x, i) => x - p[i]), l = Math.hypot(...a) || 1, dir = () => [a[0] / l * .8 + (this.rnd() - .5) * 1.6, .35 + this.rnd() * .7, a[2] / l * .8 + (this.rnd() - .5) * 1.6]; this.nsp += 900;
    for (const [b, t] of [[4, .5], [2, .4], [14, .45], [17, .5], [7, .55], [11, .5], [15, .45], [12, .5]]) this.cut(n, b, t, dir(), (4 + this.rnd() * 4) * Math.min(1.5, k)); for (const e of n.bodies || []) { const d = dir(), v = (1.5 + this.rnd() * 3) * Math.min(1.5, k); e.rb.applyImpulse({ x: d[0] * v * e.m, y: d[1] * v * e.m, z: d[2] * v * e.m }, true); }
    this.ev({ t: 'gib', p: c, d: a.map((x) => x / l), k }); this.spray(c, [a[0] / l * .5, .6, a[2] / l * .5], 46, { v: 7.5, sp: 1.1, r: 2 }); for (let i = 0; i < 7; i++) { const q = dir(); this.burst(c, [q[0], q[1] - .75, q[2]].map((x, _, L) => x / Math.hypot(...L)), 1.7); } this.pool(c, 1.3); if (!n.guts && this.rnd() < .6) this.spill(n, null);
  },
};
const SOLID_ = ((0xffff << 16) | 3) >>> 0; void PARTS;
