// Игровая логика поверх физики: игрок, снаряды, взрывчатка, шар, машины, земля.
import { World, GROUPS } from './world.js';
import { MATS } from './materials.js';
import { Crowd } from './npc.js';
import { buildMap } from './city.js';
import { MAPS } from '../shared/maps.js';
import { War } from './war.js';
import { makeField, crater, depthAt, baseAt, GSIZE, TILE, TN, TC, GN, GRES } from '../shared/ground.js';
import { qr } from '../shared/people.js';
import { clamp } from '../shared/util.js';
const H = 1 / 60, RAYG = ((0xffff << 16) | 1 | 2 | 4) >>> 0, RAYS = ((0xffff << 16) | 1 | 2) >>> 0;

export class Game {
  constructor(R, cfg) {
    this.R = R; this.cfg = cfg; const W = this.W = new World(R, { seed: cfg.seed || 7, maxBodies: cfg.maxBodies || 700, iters: cfg.iters || 4 });
    this.acc = 0; this.rockets = []; this.charges = []; this.props = []; this.propByCol = new Map(); this.uid = 1; this.queue = [];
    const map = this.map = MAPS[cfg.level || 'city']; this.field = makeField(map.base); this.tiles = new Array(TN * TN);
    for (let t = 0; t < TN * TN; t++) this.tiles[t] = this.field.hilly[t] ? this.tile(t, 10) : W.w.createCollider(R.ColliderDesc.cuboid(TILE / 2, 1.5, TILE / 2).setTranslation(-GSIZE / 2 + (t % TN + .5) * TILE, -1.5, -GSIZE / 2 + ((t / TN | 0) + .5) * TILE).setFriction(0.9).setCollisionGroups(GROUPS.static));
    const L = buildMap(cfg.level || 'city'); W.build(L.elems); this.names = L.names; this.meta = L.meta || []; this.rects = L.rects || [...W.buildings.values()].filter((b) => b.id < 100).map((b) => { const r = [1e9, -1e9, 1e9, -1e9]; for (const p of b.ps) if (p.grounded) { r[0] = Math.min(r[0], p.bb[0]); r[1] = Math.max(r[1], p.bb[3]); r[2] = Math.min(r[2], p.bb[2]); r[3] = Math.max(r[3], p.bb[5]); } return r; }); this.initProps(L.cars || []);
    W.onBlast = (p, E, Rs) => this.blast(p, E, Rs);
    W.extraMass = (h) => this.propByCol.get(h)?.mass; W.isNpc = (h) => this.crowd?.byCol.has(h);
    W.onHit = (h, at) => this.propHit(h, at);
    // игрок
    const s = cfg.spawn || L.spawn || [0, 1, 14];
    this.pb = W.w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(s[0], s[1], s[2]));
    this.pc = W.w.createCollider(R.ColliderDesc.capsule(0.5, 0.35).setCollisionGroups(GROUPS.player).setFriction(0), this.pb);
    this.cc = W.w.createCharacterController(0.03); this.cc.enableAutostep(0.45, 0.15, true); this.cc.enableSnapToGround(0.35); this.cc.setMaxSlopeClimbAngle(0.95); this.cc.setMinSlopeSlideAngle(1.1); this.cc.setApplyImpulsesToDynamicBodies(true); this.cc.setCharacterMass(90);
    this.pp = [...s]; this.pv = [0, 0, 0]; this.vy = 0; this.ground = false; this.inp = {}; if (cfg.people) this.crowd = new Crowd(this, cfg.people, cfg.npc ?? 22); this.war = new War(this, cfg.war && this.crowd ? cfg.war : { sand: true });
  }
  // ---------- машины ----------
  initProps(cars) {
    const R = this.R, w = this.W.w;
    for (const c of cars) {
      const tall = [0, .2, .04, .5][c.t] || 0, b = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(c.x, 0.76, c.z).setRotation({ x: 0, y: Math.sin(c.a / 2), z: 0, w: Math.cos(c.a / 2) }).setAngularDamping(0.5).setLinearDamping(0.05).setSleeping(true));
      const p = { id: this.uid++, b, c: c.c, type: c.t, mass: 1300, hp: 100, cols: [], fuse: 0, dead: false, sent: false };
      const add = (d, m) => { const k = w.createCollider(d.setMass(m).setFriction(0.75).setRestitution(0.08).setCollisionGroups(GROUPS.debris).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(60000), b); p.cols.push(k); this.propByCol.set(k.handle, p); };
      add(R.ColliderDesc.cuboid(0.86, 0.42, 2.12).setTranslation(0, -0.33, 0), 1100); add(R.ColliderDesc.cuboid(0.66, 0.27 + tall / 2, 1.05 + tall).setTranslation(0, 0.36 + tall / 2, -0.15), 200);
      this.props.push(p);
    }
  }
  propInit() { return this.props.map((p) => ({ id: p.id, c: p.c, type: p.type, x: this.propX(p) })); }
  propX(p) { const t = p.b.translation(), q = p.b.rotation(); return [t.x, t.y, t.z, q.x, q.y, q.z, q.w]; }
  propLocal(p, w) { const t = p.b.translation(), q = p.b.rotation(), x = w[0] - t.x, y = w[1] - t.y, z = w[2] - t.z, a = -q.x, b = -q.y, c = -q.z, d = q.w, tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); return [x + d * tx + b * tz - c * ty, y + d * ty + c * tx - a * tz, z + d * tz + a * ty - b * tx]; }
  dent(p, at, E) { // вмятина + урон
    const r = clamp(Math.cbrt(E / 60000), 0.15, 1.3); this.W.events.push({ t: 'dent', id: p.id, l: this.propLocal(p, at), r, p: at }); p.hp -= E / 900;
    if (p.hp <= 0 && !p.dead && !p.fuse) { p.fuse = 0.5 + this.W.rnd() * 2.2; this.W.events.push({ t: 'burn', id: p.id, p: at }); }
  }
  propHit(h, at) { if (h.npc) return this.crowd.contact(h); for (const c of [h.h1, h.h2]) { const p = this.propByCol.get(c); if (p && !p.ball && h.v > 3.5 && h.E > 5000) this.dent(p, at(), h.E * 0.6); } }

  // ---------- земля ----------
  tile(t, n) { // плитка земли с рельефом: heightfield в Rapier хранит столбцы по x, строки по z
    const i = t % TN, j = (t / TN) | 0, hs = new Float32Array((n + 1) * (n + 1)), S = TILE / n, x0 = -GSIZE / 2 + i * TILE, z0 = -GSIZE / 2 + j * TILE, f = this.field, hl = f.hilly[t], k = TC / n;
    for (let a = 0; a <= n; a++) for (let b = 0; b <= n; b++) hs[a * (n + 1) + b] = f.h[(j * TC + b * k) * GN + i * TC + a * k] + (hl ? baseAt(f, x0 + a * S, z0 + b * S) : 0);
    return this.W.w.createCollider(this.R.ColliderDesc.heightfield(n, n, hs, { x: TILE, y: 1, z: TILE }).setTranslation(x0 + TILE / 2, 0, z0 + TILE / 2).setFriction(0.95).setCollisionGroups(GROUPS.static));
  }
  dig(x, z, E) {
    const k = Math.cbrt(E / 110000), R = 1.75 * k, d = 0.75 * k, tiles = crater(this.field, x, z, R, d), w = this.W.w;
    for (const t of tiles) { w.removeCollider(this.tiles[t], true); this.tiles[t] = this.tile(t, TC); }
    this.W.events.push({ t: 'crater', x, z, R, d });
  }
  blast(p, E, Rs) {
    this.crowd?.blast(p, E, Rs); this.war?.blast(p, E, Rs); this.crowd?.wake(p, Rs + 3);
    const g = depthAt(this.field, p[0], p[2]);
    if (p[1] - g < 1.0 * Math.cbrt(E / 110000)) this.dig(p[0], p[2], E * clamp(1.15 - (p[1] - g) * .8, .15, 1));
    for (const c of this.charges) if (!c.fuse && Math.hypot(c.p[0] - p[0], c.p[1] - p[1], c.p[2] - p[2]) < 2.5) c.fuse = 0.06;
    for (const c of this.props) {
      const t = c.b.translation(), dx = t.x - p[0], dy = t.y - p[1], dz = t.z - p[2], l = Math.hypot(dx, dy, dz) || 1; if (l > Rs) continue;
      const f = (1 - l / Rs) ** 2, dv = 11.5 * f * Math.cbrt(E / 110000), v = c.b.linvel(), r = this.W.rnd; c.b.setLinvel({ x: v.x + dx / l * dv, y: v.y + (dy / l * .5 + .75) * dv, z: v.z + dz / l * dv }, true); c.b.setAngvel({ x: (r() - .5) * dv * .8, y: (r() - .5) * dv * .5, z: (r() - .5) * dv * .8 }, true);
      const n = Math.max(0, l - 1.2) / l; this.dent(c, [p[0] + dx * n, p[1] + dy * n, p[2] + dz * n], E * 1.6 * f);
    }
    // отбросить игрока
    const dx = this.pp[0] - p[0], dy = this.pp[1] + .3 - p[1], dz = this.pp[2] - p[2], l = Math.hypot(dx, dy, dz) || 1;
    if (l < Rs * .8) { const f = (1 - l / (Rs * .8)) * 11; this.pv[0] += dx / l * f; this.pv[2] += dz / l * f; this.vy = Math.max(this.vy, f * .6); this.ground = false; }
  }

  // ---------- команды ----------
  cmd(m) {
    const W = this.W;
    if (m.t === 'fire') { this.rockets.push({ id: this.uid++, p: m.o, d: m.d, v: 38, life: 5 }); W.events.push({ t: 'launch', p: m.o, d: m.d }); this.crowd?.alarm(m.o, 40, 1); }
    else if (m.t === 'shoot') this.shoot(m.o, m.d, m.m, m.k || 0, true);
    else if (m.t === 'war') this.war?.command(m);
    else if (m.t === 'slash') this.slash(m.o, m.d);
    else if (m.t === 'stab') this.stab(m.o, m.d);
    else if (m.t === 'melee') this.melee(m.o, m.d);
    else if (m.t === 'place') this.place(m.o, m.d);
    else if (m.t === 'npc') { const n = this.crowd?.add(m.p, m.type); if (n) { n.yaw = m.yaw || 0; n.mode = 'idle'; n.at = 1e9; n.hp = m.hp ?? 100; n.calmOnly = true; } } // поставить жителя (для проверок)
    else if (m.t === 'detonate') { this.charges.forEach((c, i) => { if (!c.fuse) c.fuse = 0.02 + i * 0.09; }); W.events.push({ t: 'click', p: this.pp }); }
    else if (m.t === 'ball') this.swing(m.o, m.d, m.k || 1);
    else if (m.t === 'opts') { W.maxBodies = Math.round(m.maxBodies * (this.war && !this.war.sand ? .7 : 1)); }
    else if (m.t === 'boom') W.explode(m.p, m.d || [0, 0, 0], m.E || 110000);
  }
  ray(o, d, max, g = RAYG) {
    return this.W.w.castRayAndGetNormal(new this.R.Ray({ x: o[0], y: o[1], z: o[2] }, { x: d[0], y: d[1], z: d[2] }), max, true, undefined, g);
  }

  stepRockets(dt) {
    const W = this.W;
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i]; r.v = Math.min(95, r.v + 120 * dt); r.life -= dt;
      let left = r.v * dt, boom = false, guard = 0;
      while (left > 1e-4 && guard++ < 6) {
        const h = this.ray(r.p, r.d, left), nh = this.crowd?.hit(r.p, r.d, h ? h.timeOfImpact : left); if (nh) { r.p = nh.at; boom = true; break; }
        if (!h) { r.p = r.p.map((x, k) => x + r.d[k] * left); break; }
        const t = h.timeOfImpact, at = r.p.map((x, k) => x + r.d[k] * t), pc = W.byCol.get(h.collider.handle);
        if (pc && pc.el.mat === MATS.glass) { // стекло взрыватель не останавливает
          W.events.push({ t: 'glass', p: at, a: pc.vol }); const d = r.d;
          W.breakPiece(pc, at, 0.5, () => [d[0] * 6 + (W.rnd() - .5) * 3, d[1] * 6 + W.rnd() * 2, d[2] * 6 + (W.rnd() - .5) * 3]);
          // осколки только что созданы, поэтому шагаем чуть дальше плоскости стекла
          r.p = at.map((x, k) => x + r.d[k] * 0.08); left -= t + 0.08; continue;
        }
        r.p = at.map((x, k) => x - r.d[k] * 0.06); boom = true; break;
      }
      if (boom || r.life <= 0) { this.rockets.splice(i, 1); W.explode(r.p, r.d, 110000); W.events.push({ t: 'rocketEnd', id: r.id }); }
    }
  }
  stepPlayer(dt) {
    const i = this.war?.dead > 0 ? {} : this.inp, pw = this.war?.pw, sp = pw && this.war.fallT > 0 ? 0 : (i.run ? 8.5 : 4.6) * (pw?.leg ? .42 : pw?.belly ? .6 : 1);
    if (i.fly) { if (i.pos) { this.pp = [...i.pos]; this.pb.setNextKinematicTranslation({ x: 0, y: -40, z: 0 }); this.flew = true; } return; }
    if (this.flew) { this.flew = false; this.vy = 0; this.pb.setTranslation({ x: this.pp[0], y: this.pp[1], z: this.pp[2] }, true); return; }
    const s = Math.sin(i.yaw || 0), c = Math.cos(i.yaw || 0), mx = i.x || 0, mz = i.z || 0, l = Math.max(1, Math.hypot(mx, mz));
    const wx = (mx * c + mz * s) / l * sp, wz = (-mx * s + mz * c) / l * sp, k = 1 - Math.exp(-(this.ground ? 14 : 2.5) * dt);
    this.pv[0] += (wx - this.pv[0]) * k; this.pv[2] += (wz - this.pv[2]) * k;
    if (this.ground && i.jump && !(pw && (pw.leg || this.war.fallT > 0))) { this.vy = 5.6; this.ground = false; }
    this.vy = Math.max(-40, this.vy - 15 * dt);
    this.cc.computeColliderMovement(this.pc, { x: this.pv[0] * dt, y: this.vy * dt, z: this.pv[2] * dt }, undefined, GROUPS.player);
    const m = this.cc.computedMovement(); this.ground = this.cc.computedGrounded();
    if (this.ground && this.vy < 0) this.vy = -1; else if (this.vy > 0 && m.y < this.vy * dt * .3) this.vy = 0;
    this.pp = [this.pp[0] + m.x, this.pp[1] + m.y, this.pp[2] + m.z];
    const lim = GSIZE / 2 - 2; this.pp[0] = clamp(this.pp[0], -lim, lim); this.pp[2] = clamp(this.pp[2], -lim, lim); const gy = depthAt(this.field, this.pp[0], this.pp[2]); if (this.pp[1] < gy - 1.5) { this.pp[1] = gy + 1.5; this.vy = 0; }
    this.pb.setNextKinematicTranslation({ x: this.pp[0], y: this.pp[1], z: this.pp[2] });
  }
  melee(o, d) {
    const h = this.ray(o, d, 3.1), nh = this.crowd?.hit(o, d, h ? h.timeOfImpact : 3.1, .12); if (nh) { this.W.events.push({ t: 'flesh', p: nh.at, k: 1 }); this.crowd.smash(nh, d); return; } if (!h) return; const W = this.W, at = o.map((x, k) => x + d[k] * h.timeOfImpact), pc = W.byCol.get(h.collider.handle), pr = this.propByCol.get(h.collider.handle);
    W.events.push({ t: 'melee', p: at, m: pc ? pc.el.mat.id : pr ? 5 : 0, d });
    if (pr) { if (pr.ball) return; this.dent(pr, at, 9000); pr.b.applyImpulseAtPoint({ x: d[0] * 900, y: d[1] * 900 + 200, z: d[2] * 900 }, { x: at[0], y: at[1], z: at[2] }, true); return; }
    if (!pc) return; // земля
    const B = pc.body; W.strike(at, d, 950, { v: 4.5, dens: 0.75 });
    if (B && W.bodies.has(B)) { const j = Math.min(500, B.mass * 5); B.rb.applyImpulseAtPoint({ x: d[0] * j, y: d[1] * j, z: d[2] * j }, { x: at[0], y: at[1], z: at[2] }, true); }
  }
  // пуля: люди, стекло насквозь, стены и машины получают отметину
  // k: 0 — пистолет, 1 — автомат, 2 — дробь (d — список направлений); me — стрелял игрок
  shoot(o, d, from, k = 0, me = false, by = null) {
    const W = this.W; W.events.push({ t: 'shot', p: from || o, k, me }); if (me) this.noise = 2.5; this.crowd?.alarm(o, 48, 1);
    if (k === 2) d.forEach((e, i) => this.pellet(o, e, from, k, i === 0, by)); else this.pellet(o, d, from, k, true, by);
  }
  pellet(o, d, from, k, first, by) {
    const W = this.W; let p = [...o], left = k === 2 ? 90 : 320, end = null, thru = null;
    for (let g = 0; g < 5 && left > 0; g++) {
      const h = this.ray(p, d, left), t = h ? h.timeOfImpact : left, nh = this.crowd?.hit(p, d, t, 0, by, thru); if (this.war && k) { const dh = this.war.shotAt(p, d, nh ? nh.t : t, k, by); if (dh) { end = dh; break; } } if (first) { this.crowd?.near(o, d, nh ? nh.t : t); first = false; }
      if (nh) { W.events.push({ t: 'flesh', p: nh.at, k: 0 }); this.crowd.bullet(nh, d, k, by); end = nh.at; if (k === 2 || thru || (nh.s.part < 2 && W.rnd() < .5)) break; const q = nh.s.r * 2 + .03; thru = nh.n; p = nh.at.map((x, i) => x + d[i] * q); left -= nh.t + q; continue; } // пуля прошла насквозь и летит дальше
      if (!h) break; const at = p.map((x, k) => x + d[k] * t), n = [h.normal.x, h.normal.y, h.normal.z], pc = W.byCol.get(h.collider.handle), pr = this.propByCol.get(h.collider.handle); end = at;
      if (pc && pc.el.mat === MATS.glass) { W.events.push({ t: 'glass', p: at, a: pc.vol }); W.breakPiece(pc, at, .22, () => [d[0] * 3 + (W.rnd() - .5) * 2, W.rnd(), d[2] * 3 + (W.rnd() - .5) * 2]); p = at.map((x, k) => x + d[k] * .06); left -= t + .06; continue; }
      if (pc) { const xf = W.xfOf(pc), a = W.toRest(xf, at), b = W.toRest(xf, at.map((x, k) => x + n[k])); if (k === 1 && (pc.el.mat === MATS.wood || pc.el.mat === MATS.plaster || pc.el.mat === MATS.brick)) pc.shots = (pc.shots || 0) + 1; W.events.push({ t: 'hole', id: pc.id, m: pc.el.mat.id, r: a.map((x, k) => x - pc.c[k]), rn: b.map((x, k) => x - a[k]), p: at, n, d }); if (pc.body) pc.body.rb.applyImpulseAtPoint({ x: d[0] * 5, y: d[1] * 5, z: d[2] * 5 }, { x: at[0], y: at[1], z: at[2] }, true); if (pc.body && pc.diag < .3) W.breakPiece(pc, at, .3, () => [d[0] * 3, 1, d[2] * 3]); }
      else if (pr) { W.events.push({ t: 'hole', id: -2, car: pr.id, m: 5, p: at, n, d }); if (!pr.ball) { pr.hp -= 2.2; if (pr.hp <= 0) this.dent(pr, at, 700); pr.b.applyImpulseAtPoint({ x: d[0] * 30, y: 0, z: d[2] * 30 }, { x: at[0], y: at[1], z: at[2] }, true); } }
      else if (this.war?.bulletUnit(h.collider.handle, k, by)) W.events.push({ t: 'spark', p: at, n }); else W.events.push({ t: 'hole', id: -1, m: 0, r: at, rn: n, p: at, n, d }); break;
    }
    W.events.push({ t: 'tracer', a: from || o, b: end || o.map((x, k) => x + d[k] * 90) });
  }
  stab(o, d) { // нож: колет точно туда, куда смотрит прицел
    const wall = this.ray(o, d, 2.2), h = this.crowd?.hit(o, d, wall ? wall.timeOfImpact + .1 : 2.2, .05); if (h) { this.W.events.push({ t: 'flesh', p: h.at, k: 2 }); this.crowd.stab(h, d); this.crowd.alarm(o, 11, 1.3); return; }
    if (!wall) return; const at = o.map((x, k) => x + d[k] * wall.timeOfImpact), pc = this.W.byCol.get(wall.collider.handle), pr = this.propByCol.get(wall.collider.handle); this.W.events.push({ t: 'melee', p: at, m: pc ? pc.el.mat.id : pr ? 5 : 0, d }); if (pc && pc.el.mat === MATS.glass) this.W.strike(at, d, 300, { v: 2.5 });
  }
  slash(o, d) { // взмах справа налево: веер лучей, рубит первого, кого достанет
    const W = this.W, r = [-d[2], 0, d[0]], l = Math.hypot(r[0], r[2]) || 1; let best = null; const wall = this.ray(o, d, 2.3);
    for (let i = -4; i <= 4; i++) { const a = i * .1, e = d.map((x, k) => x * Math.cos(a) + r[k] / l * Math.sin(a)); e[1] -= i * .035; const m = Math.hypot(...e), u = e.map((x) => x / m), h = this.crowd?.hit(o, u, 2.25, .05); if (h && (!best || h.t + Math.abs(i) * .3 < best.k)) best = { ...h, k: h.t + Math.abs(i) * .3 }; }
    if (best && !(wall && wall.timeOfImpact < best.t - .3)) { W.events.push({ t: 'flesh', p: best.at, k: 2 }); const sw = [-r[0] / l * .8 + d[0] * .5, -.15, -r[2] / l * .8 + d[2] * .5]; this.crowd.slash(best, sw); this.crowd.alarm(o, 14, 1.4); return; }
    if (!wall) return; const at = o.map((x, k) => x + d[k] * wall.timeOfImpact), pc = W.byCol.get(wall.collider.handle), pr = this.propByCol.get(wall.collider.handle); W.events.push({ t: 'melee', p: at, m: pc ? pc.el.mat.id : pr ? 5 : 0, d }); if (pr && !pr.ball) this.dent(pr, at, 1500); else if (pc && (pc.el.mat === MATS.glass || pc.el.mat === MATS.wood)) W.strike(at, d, pc.el.mat === MATS.glass ? 300 : 90, { v: 2.5 });
  }
  place(o, d) { // заряд липнет к поверхности и следует за куском, на котором висит
    const h = this.ray(o, d, 7); const id = this.uid++;
    if (!h) { this.charges.push({ id, p: o.map((x, k) => x + d[k] * .6), n: [0, 1, 0], v: d.map((x) => x * 9), pc: null }); return; }
    const p = o.map((x, k) => x + d[k] * h.timeOfImpact), n = [h.normal.x, h.normal.y, h.normal.z]; const c = { id, p, n, v: null }; this.stick(c, h.collider.handle); this.charges.push(c); this.W.events.push({ t: 'stick', p });
  }
  stick(c, handle) { const pc = this.W.byCol.get(handle); c.pc = pc || null; c.pr = null; c.fixed = !pc; const pr = this.propByCol.get(handle); if (pr?.b && !pr.ball) { const t = pr.b.translation(), q = pr.b.rotation(), Q = [-q.x, -q.y, -q.z, q.w]; c.pr = pr; c.r = qr(Q, 0, [c.p[0] - t.x, c.p[1] - t.y, c.p[2] - t.z]); c.rn = qr(Q, 0, c.n); } if (pc) { const xf = this.W.xfOf(pc); c.r = this.W.toRest(xf, c.p); const q = this.W.toRest(xf, c.p.map((x, k) => x + c.n[k])); c.rn = q.map((x, k) => x - c.r[k]); } c.v = null; }
  stepCharges(dt) {
    const W = this.W;
    for (let i = this.charges.length - 1; i >= 0; i--) {
      const c = this.charges[i];
      if (c.fuse) { c.fuse -= dt; if (c.fuse <= 0) { this.charges.splice(i, 1); W.explode(c.p.map((x, k) => x + c.n[k] * .08), c.n.map((x) => -x), 190000); continue; } }
      if (c.pc && !c.pc.dead) { if (c.pc.body) { const xf = W.xfOf(c.pc); c.p = W.toWorld(xf, c.r); const q = W.toWorld(xf, c.r.map((x, k) => x + c.rn[k])); c.n = q.map((x, k) => x - c.p[k]); } }
      else if (c.pr) { const t = c.pr.b.translation(), q = c.pr.b.rotation(), Q = [q.x, q.y, q.z, q.w], a = qr(Q, 0, c.r); c.p = [a[0] + t.x, a[1] + t.y, a[2] + t.z]; c.n = qr(Q, 0, c.rn); } // едет вместе с машиной
      else if (!c.fixed) { // опору выбили: ищем новую или падаем
        if (!c.v) { const h = this.ray(c.p.map((x, k) => x + c.n[k] * .15), c.n.map((x) => -x), .3); if (h && W.byCol.has(h.collider.handle)) { this.stick(c, h.collider.handle); continue; } c.v = [0, 0, 0]; }
        c.v[1] -= 9.81 * dt; const l = Math.hypot(...c.v) * dt, d = c.v.map((x) => x * dt / (l || 1)), h = l > 0 && this.ray(c.p, d, l + .04);
        if (h) { c.n = [h.normal.x, h.normal.y, h.normal.z]; c.p = c.p.map((x, k) => x + d[k] * h.timeOfImpact); this.stick(c, h.collider.handle); } else c.p = c.p.map((x, k) => x + c.v[k] * dt);
        const gy = depthAt(this.field, c.p[0], c.p[2]); if (c.p[1] < gy - 1.5) { c.p[1] = gy + .05; c.v = null; c.fixed = true; c.n = [0, 1, 0]; }
      }
    }
  }
  // ---------- шар-кран ----------
  swing(o, d, k) {
    const R = this.R, w = this.W.w, h = this.ray(o, d, 70, RAYS), t = h ? Math.max(2, h.timeOfImpact) : 22, T = o.map((x, i) => x + d[i] * t); T[1] = Math.max(1.2, T[1]);
    let dx = d[0], dz = d[2]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const Lr = 11, tip = [T[0] - dx * .6, T[1] + Lr, T[2] - dz * .6], th = 0.85 + 0.35 * k;
    const b0 = [tip[0] - dx * Lr * Math.sin(th), tip[1] - Lr * Math.cos(th), tip[2] - dz * Lr * Math.sin(th)];
    if (this.crane) { const c = this.crane; w.removeRigidBody(c.ball); w.removeRigidBody(c.tipB); this.propByCol.delete(c.ch); }
    const tipB = w.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(...tip)), v = 4 + 9 * k, mass = 3800;
    const ball = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...b0).setLinvel(dx * Math.cos(th) * v, -Math.sin(th) * v, dz * Math.cos(th) * v).setCcdEnabled(true).setLinearDamping(0.06).setAngularDamping(0.6));
    const col = w.createCollider(R.ColliderDesc.ball(0.78).setMass(mass).setFriction(0.5).setRestitution(0.1).setCollisionGroups(GROUPS.ball).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(2e5), ball);
    w.createImpulseJoint(R.JointData.rope(Lr, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }), tipB, ball, true);
    this.crane = { tip, tipB, ball, ch: col.handle, base: [T[0] - dx * 17 + dz * 8, 0, T[2] - dz * 17 - dx * 8], cool: 0, sh: new R.Ball(0.8), id: this.uid++ };
    this.propByCol.set(col.handle, { mass, ball: true, hp: 1e9 }); this.W.events.push({ t: 'swing', p: b0 });
  }
  stepBall(dt) {
    const c = this.crane; if (!c) return; c.cool -= dt; if (c.ball.isSleeping()) return;
    const v = c.ball.linvel(), s = Math.hypot(v.x, v.y, v.z); if (s < 3 || c.cool > 0) return;
    const p = c.ball.translation(), hit = this.W.w.castShape(p, { x: 0, y: 0, z: 0, w: 1 }, v, c.sh, 0, dt * 1.6, true, undefined, GROUPS.ball); if (!hit) return;
    const pc = this.W.byCol.get(hit.collider.handle); if (!pc || pc.body) return; const d = [v.x / s, v.y / s, v.z / s], at = [p.x + d[0] * .8, p.y + d[1] * .8, p.z + d[2] * .8], E = Math.min(130000, 0.5 * 3800 * s * s * 0.42);
    this.crowd?.wake(at, 5); c.cool = 0.05; this.W.events.push({ t: 'ballhit', p: at, E }); this.W.strike(at, d, E, { v: s * .6 }); const k = pc.el.mat === MATS.glass ? 0.98 : 0.8; c.ball.setLinvel({ x: v.x * k, y: v.y * k, z: v.z * k }, true);
  }
  stepProps(dt) {
    for (const p of this.props) if (p.fuse > 0) { p.fuse -= dt; if (p.fuse <= 0) { p.dead = true; p.fuse = 0; const t = p.b.translation(), x = [t.x, Math.max(.4, t.y), t.z]; this.W.events.push({ t: 'carboom', id: p.id, p: x }); this.W.explode(x, [0, 0, 0], 42000); } }
  }
  stepExtra(d) { this.W.views = this.war?.fpv ? [this.pp, this.war.fpv.p] : [this.inp.fly && this.inp.pos ? this.inp.pos : this.pp]; this.crowd?.step(d); this.war?.step(d); this.stepCharges(d); this.stepBall(d); this.stepProps(d); }

  tick(dt, ts, inp) {
    this.inp = inp || this.inp; this.acc = Math.min(this.acc + dt, 2.01 * H); let n = 0; const t0 = performance.now();
    while (this.acc >= H * 0.999 && n < 2) {
      if (n && performance.now() - t0 > 11) { this.acc = 0; break; } // не успеваем — лучше замедлить мир, чем кадры
      this.acc -= H; n++; const d = H * ts;
      for (let m; (m = this.queue.shift());) this.cmd(m); // команда уходит из очереди до выполнения: ошибка в ней не повторится
      this.stepPlayer(H * Math.max(ts, .35)); this.stepRockets(d); this.stepExtra(d); this.W.step(d);
    }
    if (!n) return { n: 0 };
    const o = this.W.flush(), s = this.W.stats;
    o.n = n; o.player = [...this.pp]; o.grounded = this.ground; o.rockets = this.rockets.map((r) => [r.id, ...r.p, ...r.d]);
    if (this.crowd) { o.npc = this.crowd.flush(); o.guts = this.crowd.flushGuts(); } if (this.war) o.war = this.war.flush(); o.props = this.propState(); o.charges = this.charges.map((c) => [c.id, ...c.p, ...c.n]);
    if (this.crane) { const t = this.crane.ball.translation(), q = this.crane.ball.rotation(); o.crane = { id: this.crane.id, tip: this.crane.tip, base: this.crane.base, x: [t.x, t.y, t.z, q.x, q.y, q.z, q.w] }; }
    o.stats = { cap: s.cap, bodies: this.W.bodies.size, awake: s.awake, statics: this.W.statics.size, ms: performance.now() - t0, phys: s.phys, str: s.str, hit: s.hit };
    return o;
  }
  propState() { const o = []; for (const p of this.props) { const s = p.b.isSleeping(); if (s && p.sent) continue; p.sent = s; o.push([p.id, ...this.propX(p)]); } return o; }
}
