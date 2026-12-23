// Переводит события симуляции в частицы, свет, тряску и звук.
import * as THREE from 'three';
import { P_PUFF, P_FIRE, P_SPARK, P_GLOW, P_DROP, Shards } from './particles.js';
import { L } from '../shared/util.js';
const R = Math.random, rr = (a, b) => a + (b - a) * R();
const ball = () => { let x, y, z, l; do { x = R() * 2 - 1; y = R() * 2 - 1; z = R() * 2 - 1; l = x * x + y * y + z * z; } while (l > 1 || l < .01); l = Math.sqrt(l); return [x / l, y / l, z / l]; };
// цвет пыли по материалу: бетон, кирпич, штукатурка, стекло, дерево, металл, плитка, кровля
const DUST = [[.60, .575, .535], [.58, .44, .36], [.74, .72, .68], [.8, .85, .86], [.52, .42, .31], [.4, .4, .4], [.56, .54, .50], [.42, .35, .30]];
export class Effects {
  constructor(scene, P, tex, camera, post, audio, q) {
    Object.assign(this, { scene, P, cam: camera, post, audio, q }); const uT = P.u.uT;
    this.sh = { chunk: new Shards('chunk', 5000, tex, uT), brick: new Shards('brick', 4000, tex, uT), splinter: new Shards('splinter', 3000, tex, uT), glass: new Shards('glass', 4000, tex, uT), meat: new Shards('chunk', 700, tex, uT) }; this.sh.meat.mat.roughness = .24; for (const k in this.sh) scene.add(this.sh[k].mesh);
    this.lights = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xffa04d, 0, 45, 1.8); scene.add(l); return { l, t: 9, I: 0 }; }); this.li = 0; this.trauma = 0; this.fires = []; this.scale = 1; this.budget = 0;
  }
  dist(p) { const c = this.cam.position; return Math.hypot(c.x - p[0], c.y - p[1], c.z - p[2]); }
  shake(p, k) { if (!this.shakeOn) return; const d = this.dist(p); this.trauma = Math.min(1, this.trauma + k * Math.min(1, 14 / (d + 4))); }
  puff(p, v, life, s0, s1, c, a, drag, g, delay = 0) { this.P.emit(P_PUFF, p, v, life, s0, s1, c, a, drag, g, 1, -50, delay); }
  boom(p, E) {
    const P = this.P, k = Math.cbrt(E / 110000), n = this.scale, at = (s) => { const b = ball(); return [p[0] + b[0] * s, p[1] + b[1] * s, p[2] + b[2] * s]; };
    P.emit(P_GLOW, p, [0, 0, 0], .16, 5 * k, 11 * k, [1, .75, .4], 9, 1, 0, 0); P.emit(P_GLOW, p, [0, 0, 0], .7, 6 * k, 8 * k, [1, .42, .12], 1.3, 1, 0, 0);
    for (let i = 0; i < 30 * n; i++) { const b = ball(), v = rr(3, 13) * k; P.emit(P_FIRE, at(.5 * k), [b[0] * v, b[1] * v + 2, b[2] * v], rr(.5, 1.25), .5 * k, rr(1.5, 3.1) * k, [.13, .115, .10], rr(.85, 1.15), 3.4, 3); }
    for (let i = 0; i < 24 * n; i++) { const b = ball(), v = rr(2, 8) * k, g = rr(.07, .17); this.puff(at(.8 * k), [b[0] * v, Math.abs(b[1]) * v + rr(1, 4), b[2] * v], rr(4, 9), .7 * k, rr(2.6, 5) * k, [g, g * .95, g * .9], .85, 1.5, .7, rr(.05, .25)); }
    for (let i = 0; i < 70 * n; i++) { const b = ball(), v = rr(8, 34) * k; P.emit(P_SPARK, p, [b[0] * v, b[1] * v + 5, b[2] * v], rr(.4, 1.7), .014, .01, [1, .55, .18], rr(6, 22), .7, -9.8, 0, .02); }
    const l = this.lights[this.li++ % 3]; l.l.position.set(p[0], p[1] + .4, p[2]); l.t = 0; l.I = 1500 * k * k;
    this.shake(p, 1.0 * k); this.audio?.boom(p, k);
  }
  handle(ev) {
    this.budget = 60;
    for (const e of ev) {
      const d = e.p ? this.dist(e.p) : 0;
      switch (e.t) {
        case 'boom': this.hot = this.P.u.uT.value + .5; this.boom(e.p, e.E); this.dustBall(e.p, 26, DUST[0], Math.cbrt(e.E / 110000)); break;
        case 'debris': this.debris(e); break;
        case 'glass': this.audio?.glass(e.p); { const h = this.sh.glass; for (let i = 0; i < 6; i++) h.emit([e.p[0] + rr(-.4, .4), e.p[1] + rr(-.5, .5), e.p[2] + rr(-.4, .4)], [rr(-2, 2), rr(-1, 2), rr(-2, 2)], 18, [rr(.05, .2), rr(.05, .2), 1], 0, [1, 1, 1], 17); } break;
        case 'thud': if (e.E > 2500 && this.budget > 0) { this.budget--; const s = Math.min(3, Math.cbrt(e.E / 9000)); this.dust(e.p, e.m, 1 + (s | 0), s); } if (e.E > 40000) this.shake(e.p, Math.min(.35, e.E / 1.5e6)); this.audio?.thud(e.p, e.E, e.m); break;
        case 'crush': this.dust(e.p, e.m, 5, 1.3); this.audio?.crack(e.p, 1, e.m); this.shake(e.p, .1); break;
        case 'crack': this.dust(e.p, e.m, 3, .9); this.audio?.crack(e.p, e.s, e.m); break;
        case 'creak': if (this.budget > 0) { this.budget -= 2; for (let i = 0; i < 2; i++) this.puff([e.p[0] + rr(-1, 1), e.p[1] - .3, e.p[2] + rr(-1, 1)], [0, -1.2, 0], 2.4, .12, .8, DUST[e.m], .5, .8, -.5); } this.audio?.creak(e.p, e.s, e.m); break;
        case 'collapse': { const s = Math.min(1, e.mass / 200000); this.audio?.collapse(e.p, s); this.shake(e.p, .3 + s * .5); break; }
        case 'blood': { const s = .6 + Math.min(1.8, e.a) * .5; for (let i = 0; i < 5; i++) this.puff(e.p, [e.d[0] * rr(1, 5) * s + rr(-.7, .7), e.d[1] * 3 * s + rr(-.4, .7), e.d[2] * rr(1, 5) * s + rr(-.7, .7)], rr(.16, .42), .02, rr(.07, .2) * s, [.15, .006, .005], rr(.25, .5), 5, -2.5); break; }
        case 'spray': { const D = e.D; for (let i = 0; i < D.length; i += 8) { const r = D[i + 6]; this.P.emit(P_DROP, [D[i], D[i + 1], D[i + 2]], [D[i + 3], D[i + 4], D[i + 5]], D[i + 7], r * .8, r * .7, [.20, .0045, .0035], .97, .001, -9.81, 0); } break; }
        case 'gib': { const h = this.sh.meat; for (let i = 0; i < 46; i++) { const b = ball(), v = rr(1.5, 8) * Math.min(1.5, e.k), z = .018 + .075 * R() ** 2.4, w = R(), c = w < .7 ? [rr(.34, .55), rr(.015, .04), rr(.012, .03)] : w < .9 ? [.16, .008, .006] : [.95, .72, .5]; h.emit([e.p[0] + b[0] * .2, e.p[1] + b[1] * .3, e.p[2] + b[2] * .2], [b[0] * v + e.d[0] * 3, Math.abs(b[1]) * v * .8 + rr(1, 5), b[2] * v + e.d[2] * 3], 60, w < .9 ? [z, z * rr(.4, .8), z * rr(.6, 1.2)] : [z * .4, z * .4, z * 1.6], 0, c, L.PLASTER); }
          for (let i = 0; i < 16; i++) { const b = ball(); this.puff([e.p[0] + b[0] * .3, e.p[1] + b[1] * .5, e.p[2] + b[2] * .3], [b[0] * 4 + e.d[0] * 2, b[1] * 3 + 1.5, b[2] * 4 + e.d[2] * 2], rr(.35, .9), .12, rr(.5, 1.1), [.17, .008, .006], rr(.3, .5), 4, -2); } break; }
        case 'splat': this.blood?.add(e); break;
        case 'hole': { if (e.car !== undefined) this.carHole?.(e); else this.decals?.add(e.id, e.r || e.p, e.rn || e.n, e.m === 5 ? .028 : e.m === 4 ? .05 : .085, e.m === 5 ? 3 : e.m === 4 ? 2 : e.m === 1 ? 1 : 0); const q = [e.p[0] + e.n[0] * .05, e.p[1] + e.n[1] * .05, e.p[2] + e.n[2] * .05], c = DUST[e.m] || DUST[0]; if (e.m === 5) for (let i = 0; i < 9; i++) { const b = ball(); this.P.emit(P_SPARK, q, [e.n[0] * rr(2, 7) + b[0] * 3, e.n[1] * rr(2, 7) + b[1] * 3, e.n[2] * rr(2, 7) + b[2] * 3], rr(.12, .4), .006, .004, [1, .7, .35], 10, .6, -9.8, 0); }
          else { for (let i = 0; i < 4; i++) this.puff(q, [e.n[0] * rr(.8, 3) + rr(-.5, .5), e.n[1] * rr(.8, 3) + rr(-.2, .7), e.n[2] * rr(.8, 3) + rr(-.5, .5)], rr(.6, 1.7), .06, rr(.25, .6), c, .8, 3, -.2); const h = e.m === 4 ? this.sh.splinter : e.m === 1 ? this.sh.brick : this.sh.chunk; for (let i = 0; i < 4; i++) { const z = rr(.012, .035), g = rr(.8, 1); h.emit(q, [e.n[0] * rr(1, 4) + rr(-1, 1), e.n[1] * rr(1, 4) + rr(0, 2), e.n[2] * rr(1, 4) + rr(-1, 1)], 12, [z, z, z], 0, [g, g, g], e.m === 1 ? L.BRICK_RAW : e.m === 4 ? L.WOOD_RAW : L.CONCRETE_RAW); } } this.audio?.play(e.m === 5 ? 'metal' : 'crack', e.p, e.m === 5 ? .22 : .3, 1.9, { gap: 30 }); break; }
        case 'crater': { const g = [e.x, .1, e.z]; for (let i = 0; i < 40 * this.scale; i++) { const a = R() * 6.283, v = rr(3, 11), u = rr(5, 15); this.sh.chunk.emit([g[0] + Math.cos(a) * .6, .2, g[2] + Math.sin(a) * .6], [Math.cos(a) * v, u, Math.sin(a) * v], 25, [rr(.05, .2), rr(.05, .16), rr(.05, .2)], 0, [1, 1, 1], R() < .5 ? L.SOIL : L.ASPHALT); }
          for (let i = 0; i < 16 * this.scale; i++) { const a = R() * 6.283, v = rr(1, 4); this.puff([g[0], .3, g[2]], [Math.cos(a) * v, rr(5, 14), Math.sin(a) * v], rr(2.5, 5), .5, rr(1.6, 3), [.27, .21, .16], .8, 1.6, -2); } break; }
      }
      void d;
    }
  }
  dust(p, m, n, s) { const c = DUST[m] || DUST[0]; for (let i = 0; i < n * this.scale; i++) this.puff([p[0] + rr(-.4, .4) * s, p[1] + rr(-.2, .3), p[2] + rr(-.4, .4) * s], [rr(-2.4, 2.4) * s, rr(.1, 1.3) * s, rr(-2.4, 2.4) * s], rr(3, 7), .35 * s, rr(1.4, 2.6) * s, c, rr(.4, .75), 1.7, .05); }
  dustBall(p, n, c, k) { for (let i = 0; i < n * this.scale; i++) { const b = ball(), v = rr(5, 17) * k; this.puff(p, [b[0] * v, b[1] * v * .6 + 1, b[2] * v], rr(3.5, 8), .6 * k, rr(2.2, 4.4) * k, c, rr(.45, .75), 2.6, .06, rr(0, .1)); } }
  debris(e) {
    let q; const m = e.m, v = e.v, n0 = Math.min(9, Math.max(2, Math.round(e.vol * 260 + 1.5))), n = Math.max(1, Math.round(n0 * this.scale * (m === 4 ? .45 : 1))), k = m === 1 ? 'brick' : m === 4 ? 'splinter' : m === 3 ? 'glass' : 'chunk', h = this.sh[k], r = Math.min(e.r, 1);
    const lay = m === 1 ? L.BRICK_RAW : m === 4 ? L.WOOD_RAW : m === 2 ? L.PLASTER : m === 7 ? L.SHINGLE : L.CONCRETE_RAW, life = m === 3 ? 20 : 34;
    for (let i = 0; i < n; i++) {
      const s = k === 'brick' ? rr(.06, .24) : k === 'splinter' ? .07 + .6 * R() ** 2.2 : k === 'glass' ? rr(.05, .3) : rr(.035, .15), sz = k === 'splinter' ? [s, rr(.15, .9), rr(.2, 1)] : k === 'brick' ? [s, .13, .24] : k === 'glass' ? [s, s * rr(.6, 1.4), 1] : [s, s * rr(.5, 1), s * rr(.6, 1.1)];
      h.emit([e.p[0] + rr(-r, r) * .6, e.p[1] + rr(-r, r) * .5, e.p[2] + rr(-r, r) * .6], [v[0] * rr(.5, 1.3) + rr(-2, 2), v[1] * rr(.5, 1.3) + rr(-1, 2.5), v[2] * rr(.5, 1.3) + rr(-2, 2)], life * rr(.7, 1), sz, e.fl, m === 4 ? [(q = rr(.55, 1.05)), q * rr(.88, 1), q * rr(.72, .95)] : [(q = rr(.78, 1.05)), q, q], lay);
    }
    if (m === 4 && this.hot > this.P.u.uT.value && R() < .1) this.fire([e.p[0], Math.max(e.fl, 0) + .1, e.p[2]], .55, 14);
    if (m !== 3 && this.budget > 0 && R() < .5) { this.budget--; const s = Math.min(1.5, .45 + e.vol * 14); this.puff(e.p, [v[0] * .4, v[1] * .3 + .3, v[2] * .4], rr(2.5, 6), .3 * s, 2.0 * s, DUST[m] || DUST[0], .6, 1.8, .05); }
  }
  muzzle(p, d, side) { this.P.emit(P_GLOW, p, [d[0] * 2, d[1] * 2, d[2] * 2], .05, .10, .22, [1, .72, .35], 14, 1, 0, 0); this.P.emit(P_GLOW, p, [0, 0, 0], .06, .5, .8, [1, .6, .25], .9, 1, 0, 0); for (let i = 0; i < 5; i++) this.P.emit(P_SPARK, p, [d[0] * rr(6, 16) + rr(-2, 2), d[1] * rr(6, 16) + rr(-2, 2), d[2] * rr(6, 16) + rr(-2, 2)], rr(.03, .1), .004, .003, [1, .7, .35], 9, 2, 0, 0); for (let i = 0; i < 2; i++) this.puff([p[0] + d[0] * .3, p[1] + d[1] * .3, p[2] + d[2] * .3], [d[0] * 2 + rr(-.2, .2), d[1] * 2 + .3, d[2] * 2 + rr(-.2, .2)], rr(.5, 1), .05, .4, [.6, .6, .6], .35, 3, .2); const l = this.lights[this.li++ % 3]; l.l.position.set(p[0], p[1], p[2]); l.t = 0; l.I = 26;
    void side; }
  casing(p, v, fl) { const g = .75; this.sh.brick.emit(p, v, 20, [.019, .012, .018], fl, [1.3 * g, .95 * g, .42 * g], L.PLASTER); }
  tracer(a, b) { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d); if (l < 4) return; const v = 260, t = Math.min(.3, l / v * .92); this.P.emit(P_SPARK, a, d.map((x) => x / l * v), t, .009, .009, [1, .8, .5], 5, 0, 0, 0); }
  trail(a, b) { const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.min(40, Math.ceil(d / .32)); for (let i = 0; i < n; i++) { const t = i / n, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], g = rr(.5, .72); this.puff(p, [rr(-.35, .35), rr(-.2, .4), rr(-.35, .35)], rr(1.4, 3), .1, rr(.5, .95), [g, g, g * .98], .62, 1, .1); if (i % 2) this.P.emit(P_FIRE, p, [0, 0, 0], .12, .16, .22, [.2, .2, .2], 1.4, 1, 0); } }
  update(dt) {
    for (const x of this.lights) { x.t += dt; x.l.intensity = x.I * Math.exp(-x.t * 9) + (x.t < .9 ? x.I * .06 * (1 - x.t / .9) : 0); }
    this.trauma = Math.max(0, this.trauma - dt * 1.15);
    for (const f of this.fires) { f.t -= dt; f.a += dt; const c = f.at ? f.at() : f.p; if (!c) { f.t = 0; continue; } while (f.a > .055) { f.a -= .055; const q = [c[0] + rr(-f.r, f.r), c[1] + rr(-.1, .2), c[2] + rr(-f.r, f.r)], fade = Math.min(1, f.t / 4); this.P.emit(P_FIRE, q, [rr(-.3, .3), rr(1, 2.4), rr(-.3, .3)], rr(.4, .9), .22 * f.r, rr(.5, .95) * f.r * fade + .1, [.12, .11, .1], 1.05, .6, 2); if (R() < .3) { const g = rr(.05, .1); this.puff(q, [0, rr(1.5, 3), 0], rr(4, 8), .4 * f.r, rr(1.6, 3) * f.r, [g, g, g], .6 * fade, .5, .5, .3); } } }
    this.fires = this.fires.filter((f) => f.t > 0);
  }
  flush() { this.P.flush(); for (const k in this.sh) this.sh[k].flush(); }
  fire(p, r, t, at) { if (this.fires.length < 14) this.fires.push({ p, r, t, a: 0, at }); }
  clear() { this.decals?.clear(); this.blood?.clear(); this.fires = []; this.trauma = 0; this.P.clear(); for (const k in this.sh) this.sh[k].clear(); }
}
