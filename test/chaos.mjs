// хаос: толпа, взрывы и всё оружие вперемешку, игра не должна падать: node test/chaos.mjs [city|war] [зерно] [секунд игры]
import fs from 'node:fs'; import R from '@dimforge/rapier3d-simd-compat'; import { Game } from '../src/sim/game.js'; import { People } from '../src/shared/people.js'; await R.init();
const [, , mode = 'city', seed = '1', sec = '40'] = process.argv, js = JSON.parse(fs.readFileSync('assets/people.json')), b = fs.readFileSync('assets/people.bin'), people = new People(js, b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
let s = +seed * 7919 + 1; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648, pick = (a) => a[Math.floor(rnd() * a.length)];
const g = new Game(R, mode === 'war' ? { level: 'war', war: pick(['easy', 'normal', 'hard']), people, npc: 28, seed: +seed } : { level: 'all', people, npc: 28, seed: +seed }), C = g.crowd, ev = {}; g.W.flush(); let bad = 0, peak = 0, most = 0; const t0 = performance.now(), f = (why, x) => { if (bad++ < 4) console.log('ОШИБКА', why, x || ''); };
for (let i = 0; i < +sec * 60 && performance.now() - t0 < 70000; i++) {
  if (i > 5 && C.list.length < 45 && i % 6 === 0) { const c = pick(C.list); if (c) C.add([c.p[0] + rnd() * 3 - 1.5, c.p[1] + .1, c.p[2] + rnd() * 3 - 1.5]); }
  if (i > 30 && i % 5 === 0 && C.list.length) {
    const n = pick(C.list), q = C.slotPos(n, pick([0, 1, 4])), a = rnd() * 6.283, D = 1.1, o = [q[0] + Math.sin(a) * D, q[1] + (n.dead ? 1 : .1), q[2] + Math.cos(a) * D], v = q.map((x, k) => x - o[k]), l = Math.hypot(...v), d = v.map((x) => x / l), t = pick(['shoot', 'shoot', 'stab', 'stab', 'slash', 'slash', 'sledge', 'boom', 'boom', 'big', 'med']);
    if (t === 'boom') g.queue.push({ t, p: [q[0] + rnd() * 3 - 1.5, q[1] + .3, q[2] + rnd() * 3 - 1.5], d: [0, 0, 0], E: 110000 }); else if (t === 'big') { if (i % 25 === 0) g.queue.push({ t: 'boom', p: q, d: [0, 0, 0], E: 1.2e6 }); } else if (t === 'med') g.queue.push({ t: 'war', c: 'med', o, d }); else g.queue.push({ t, o, d, k: Math.floor(rnd() * 3) });
  }
  if (mode === 'war' && i === 120) g.queue.push({ t: 'war', c: 'start' });
  let r; try { r = g.tick(1 / 60, 1, { x: 0, z: 0, yaw: 0 }); } catch (e) { f('падение на ' + (i / 60).toFixed(1) + ' с', e.stack.split('\n').slice(0, 4).join(' | ')); if (bad > 3) break; continue; }
  for (const e of r.events || []) ev[e.t] = (ev[e.t] || 0) + 1; for (const k of ['npc', 'guts']) if (r[k]?.some((x) => !Number.isFinite(x))) f('NaN ' + k);
  const dead = C.list.filter((n) => n.dead).length; peak = Math.max(peak, dead); most = Math.max(most, C.list.length); for (const n of C.list) if (n.dead ? !n.bodies || n.b : !n.b) f('тело без частей'); for (const n of C.list) if (n.unit?.cmd && !n.dead && n.cuts.length) f('живой командир разорван');
}
console.log(mode, seed, 'игра', g.W.time?.toFixed?.(0) ?? '', 'людей до', most, 'тел до', peak, JSON.stringify(Object.fromEntries(['npcAdd', 'npcDie', 'npcDel', 'gib', 'guts', 'npcCut', 'boom', 'saved'].map((k) => [k, ev[k] || 0]))), bad ? 'плохих ' + bad : 'всё верно', ((performance.now() - t0) / 1000).toFixed(0) + ' с'); process.exit(bad ? 1 : 0);
