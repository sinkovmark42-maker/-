// Командир противника: прячется в доме, замечает врага, убегает через двери и по улицам, отстреливается и ищет новое укрытие.
// U.lt — когда в последний раз видел угрозу или был ранен, U.T — где она, U.st — сколько ещё стоять и стрелять, U.ns — через сколько остановиться для стрельбы
const hyp = Math.hypot, S = .3, PAD = 2.4;
const HIDE = (b) => b.side === 1 && b.f > .8 && b.t !== 'waterTower' && b.t !== 'gasStation';
export const Boss = {
  inside(p, pad = 0) { return this.bld.find((b) => p[0] > b.r[0] - pad && p[0] < b.r[1] + pad && p[2] > b.r[2] - pad && p[2] < b.r[3] + pad); },
  // путь от точки внутри дома до улицы: волна по сетке, потом спрямление. avoid — место врага, мимо него не идём
  wayOut(b, p, avoid) {
    const C = this.g.crowd, r = b.r, x0 = r[0] - PAD, z0 = r[2] - PAD, nx = Math.ceil((r[1] - r[0] + PAD * 2) / S), nz = Math.ceil((r[3] - r[2] + PAD * 2) / S), from = new Int32Array(nx * nz).fill(-2), at = (i) => [x0 + (i % nx) * S, z0 + Math.floor(i / nx) * S], i0 = Math.round((p[2] - z0) / S) * nx + Math.round((p[0] - x0) / S), Q = [i0]; let end = -1; if (!(i0 >= 0 && i0 < from.length)) return null; from[i0] = -1;
    const bad = (x, z) => (avoid && hyp(x - avoid[0], z - avoid[2]) < 1.8) || C.blocked(x, p[1], z, .25);
    for (let i = 0; i < Q.length; i++) { const c = Q[i], [x, z] = at(c); if (x < r[0] - 1.1 || x > r[1] + 1.1 || z < r[2] - 1.1 || z > r[3] + 1.1) { end = c; break; } const u = c % nx, v = Math.floor(c / nx); for (const [a, e] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = u + a, Z = v + e, k = Z * nx + X; if (X < 0 || Z < 0 || X >= nx || Z >= nz || from[k] !== -2) continue; from[k] = -3; const q = at(k); if (bad(q[0], q[1])) continue; from[k] = c; Q.push(k); } }
    if (end < 0) return null; const L = []; for (let c = end; c >= 0; c = from[c]) L.unshift(at(c)); const free = (a, c) => { const l = hyp(c[0] - a[0], c[1] - a[1]), n = Math.ceil(l / .2); for (let i = 1; i < n; i++) if (bad(a[0] + (c[0] - a[0]) * i / n, a[1] + (c[1] - a[1]) * i / n)) return false; return true; };
    const P = []; for (let i = 0; i < L.length - 1;) { let k = Math.min(L.length - 1, i + 14); while (k > i + 1 && !free(L[i], L[k])) k--; P.push({ x: L[k][0], z: L[k][1], in: 1 }); i = k; } return P;
  },
  // место в доме, откуда есть выход на улицу; way — путь от этого места наружу
  lair(b, tries = 5) {
    for (let i = 0; i < tries; i++) { const p = this.indoor(b), way = p && this.wayOut(b, p); b.lf = b.f; if (way && way.length) return (b.lair = { p, way }); b.lair = null; b.none = (b.none || 0) + (p ? 1 : 6); if (!p) break; } return null; },
  scout() { // укрытия ищутся заранее, по одному дому за раз: поиск недешёвый. Дом повредили — ищем заново
    const L = this.bld, b = L[this.si = ((this.si ?? -1) + 1) % L.length]; if (!HIDE(b)) { b.lair = null; return; } if (b.lf !== undefined && b.f < b.lf - .015) { b.lair = null; b.none = 0; } if (!b.lair && !(b.none >= 8)) this.lair(b, 1); },
  // бегство по тротуарам: подальше от угрозы и не мимо неё
  escape(a, T) {
    const N = this.g.crowd.N.filter((n) => n.c === 1 && !n.br), pen = (x, z, X, Z) => { let m = 1e9; for (const k of [.35, .7, 1]) m = Math.min(m, hyp(x + (X - x) * k - T[0], z + (Z - z) * k - T[2])); return m < 6 ? 70 : m < 13 ? 22 : 0; }, D = new Map(), F = new Map(), done = new Set();
    for (const n of N) { const l = hyp(n.x - a[0], n.z - a[2]); if (l < 26) D.set(n, l * 1.2 + pen(a[0], a[2], n.x, n.z) + (this.g.crowd.blocked((a[0] + n.x) / 2, .2, (a[2] + n.z) / 2, .3) ? 25 : 0)); } if (!D.size) { const n = this.g.crowd.nearNode(a); return [{ x: n.x, z: n.z }]; }
    for (;;) { let c = null; for (const [n, d] of D) if (!done.has(n) && (!c || d < D.get(c))) c = n; if (!c) break; done.add(c); for (const e of c.to) { if (e.br || e.c !== 1) continue; const d = D.get(c) + hyp(e.x - c.x, e.z - c.z) + pen(c.x, c.z, e.x, e.z); if (d < (D.get(e) ?? 1e9)) { D.set(e, d); F.set(e, c); } } }
    let b = null, bs = -1e9; for (const [n, d] of D) { if (hyp(n.x - a[0], n.z - a[2]) < 9) continue; const s = Math.min(75, hyp(n.x - T[0], n.z - T[2])) - d * .4 + this.rnd() * 8; if (s > bs) { bs = s; b = n; } } if (!b) return null; const P = []; for (let n = b; n; n = F.get(n)) P.unshift({ x: n.x, z: n.z }); return P;
  },
  flee(n) { // план бегства: из дома через дверь, дальше по улице
    const U = n.unit, T = U.T, b = this.inside(n.p); U.plan = this.t; U.hiding = false; let W = [], a = n.p; if (b) { W = this.wayOut(b, n.p, T) || null; if (!W) return false; a = [W[W.length - 1].x, 0, W[W.length - 1].z]; } const E = this.escape(a, T); if (!E) return false; U.path = [...W, ...E]; n.stuck = 0; return true;
  },
  hide(n) { // новое укрытие в другом доме
    const U = n.unit, L = this.bld.filter((b) => HIDE(b) && b.lair && b !== U.b).map((b) => ({ b, k: (U.T ? Math.min(60, hyp((b.r[0] + b.r[1]) / 2 - U.T[0], (b.r[2] + b.r[3]) / 2 - U.T[2])) : 0) - .7 * hyp((b.r[0] + b.r[1]) / 2 - n.p[0], (b.r[2] + b.r[3]) / 2 - n.p[2]) + this.rnd() * 30 })).sort((x, y) => y.k - x.k); U.hiding = true; U.plan = this.t;
    for (const { b } of L) { const H = b.lair, o = H.way[H.way.length - 1], i = this.inside(n.p), W = i ? this.wayOut(i, n.p) : []; if (!W) return false; const a = W.length ? [W[W.length - 1].x, 0, W[W.length - 1].z] : n.p; U.b = b; U.home = H.p; U.path = [...W, ...this.path(a, [o.x, 0, o.z], 1), ...H.way.slice(0, -1).reverse().map((q) => ({ ...q })), { x: H.p[0], z: H.p[2], in: 1 }]; n.stuck = 0; return true; }
    const N = this.g.crowd.N.filter((q) => q.c === 1 && !q.br), q = N[this.rnd() * N.length | 0]; if (!this.inside(n.p)) U.path = this.path(n.p, [q.x, 0, q.z], 1); return false; // целых домов нет: перебегает с места на место
  },
  alert(n, T, hurt) { const U = n.unit; if (!(this.t - U.lt < 9)) { U.path = null; U.ns = .15 + this.rnd() * .3; U.t0 = this.t; U.st = 0; } U.lt = this.t; U.T = [...T]; if (hurt) U.hit = this.t; },
  follow(n) { // шаг по пути
    const U = n.unit, w = U.path[0], dx = w.x - n.p[0], dz = w.z - n.p[2], l = hyp(dx, dz); if (l < (w.in ? .32 : 1.4)) { U.path.shift(); return [n.run * .6, n.dir ?? n.yaw]; }
    if (n.stuck > (w.in ? .9 : 2)) { n.stuck = 0; if ((U.jam = (U.jam || 0) + 1) > 2 || w.in) { if (U.hiding && U.b && this.inside(n.p, 6) === U.b && !this.inside(n.p)) { U.b.lair = null; U.b.none = 9; } U.path = null; U.plan = -9; U.hiding = false; } else U.path.shift(); return [0, n.yaw]; }
    if (w.in) { n.dir = Math.atan2(dx, dz); return [Math.min(n.run, l < 1 ? 2.2 : 3.4), n.dir]; } if (l > 3) U.jam = 0; if (n.think <= 0) { n.think = .2; n.dir = this.g.crowd.steer(n, Math.atan2(dx, dz), 1.7); } return [n.run, n.dir ?? n.yaw];
  },
  brainCmd(n, dt) {
    const U = n.unit, e = this.eye(n); n.think -= dt; if (this.fr % 10 === 3) this.scout(); if (U.look <= 0) { U.look = .2; const g = this.find(n); U.tgt = g && !g.u ? g : null; const T = U.tgt && this.pos(U.tgt); if (T) { const fresh = !(this.t - U.lt < 9); this.alert(n, T); if (fresh && U.tgt.pl && !(this.t - U.told < 25)) { U.told = this.t; this.seenC = Math.max(this.seenC, this.t + 15); this.say('Вражеский командир заметил вас и убегает!'); } } }
    const T = U.tgt && this.pos(U.tgt), b = this.inside(n.p), hot = this.t - U.lt < 9; U.mv ??= -99;
    if (U.out && !(U.mv > this.t)) { this.flush1(n); return [0, n.yaw]; } // взрыв или обвал прямо над ним
    if (b && b.f < .72 && !hot) { if (!(U.mv > this.t)) { U.mv = this.t + 20; if (!this.hide(n)) this.flush1(n); } else if (U.mv < this.t + 9) { this.flush1(n); } } // дом разрушают: уходит, а если завалило — выбирается
    if (hot) {
      const l = U.T ? hyp(U.T[0] - n.p[0], U.T[2] - n.p[2]) : 99, hold = b && !U.path && T && l > 14 && this.t - U.t0 < 5 && !(this.t - U.hit < 3); // далёкого врага сначала встречает огнём из окна
      if (T && (hold || U.st > 0)) { U.st -= dt; return this.fight(n, T, e, dt); } U.st = 0; U.low = Math.min(.75, U.low + dt * 3); U.pitch *= .9;
      const w = U.path && U.path[0], to = w && !w.in && l < 16 && Math.cos(Math.atan2(w.x - n.p[0], w.z - n.p[2]) - Math.atan2(U.T[0] - n.p[0], U.T[2] - n.p[2])) > .5;
      if ((!U.path || !U.path.length || U.hiding || to) && this.t - (U.plan ?? -9) > .8) { if (!this.flee(n)) { U.path = null; U.st = 1.5; } } // бежать некуда — отбивается
      if ((U.ns -= dt) < 0 && T && l > 3.5) { U.st = this.t - U.t0 < 1.5 ? .7 : 1.3 + this.rnd(); U.ns = 2.4 + this.rnd() * 2; }
      return U.path && U.path.length ? this.follow(n) : [0, T ? Math.atan2(T[0] - n.p[0], T[2] - n.p[2]) : n.yaw];
    }
    U.low = Math.min(1, U.low + dt * 1.6); U.pitch *= .9; if (U.path && U.path.length) return this.follow(n); U.path = null;
    if (!b && this.t - (U.plan ?? -9) > 2) this.hide(n); else if (b && this.phase === 'war' && (U.rt = (U.rt ?? 40 + this.rnd() * 40) - dt) < 0) { U.rt = 55 + this.rnd() * 50; this.hide(n); } // время от времени сам меняет укрытие
    return [0, n.yaw];
  },
  fight(n, T, e, dt) { // стоит, целится и стреляет
    const U = n.unit, D = T.map((x, i) => x - e[i]), l = hyp(...D), q = Math.atan2(D[0], D[2]); U.pitch = Math.atan2(D[1] - .1, hyp(D[0], D[2])); let da = q - n.yaw; da = Math.abs(Math.atan2(Math.sin(da), Math.cos(da))); U.low = Math.max(0, U.low - dt * 5); if (da < .22 && U.low < .15 && U.cool <= 0) { this.fireAt(n, U, T, l); this.seenC = Math.max(this.seenC, this.t + 10); } return [0, q];
  },
};
