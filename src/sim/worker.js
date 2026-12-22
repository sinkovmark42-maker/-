import R from '../../vendor/rapier.mjs';
import { Game } from './game.js';
import { People } from '../shared/people.js';
let game = null, cfg = null;
const bufs = (o) => { const a = []; if (o.xf) a.push(o.xf.buffer); if (o.npc) a.push(o.npc.buffer); if (o.rest) a.push(o.rest.buffer); if (o.mesh) for (const k in o.mesh) a.push(o.mesh[k].buffer); return a; };
function start() {
  game = new Game(R, cfg); const o = game.W.flush();
  postMessage({ t: 'level', o, spawn: game.pp, names: game.names, map: cfg.level || 'city', meta: game.meta, war: cfg.war || null, rects: game.rects, props: game.propInit?.() || [], npc: game.crowd?.flush() }, bufs(o));
}
onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.t === 'init') { cfg = m.cfg; cfg.people = new People(m.people, m.pbin); await R.init(); start(); }
    else if (m.t === 'reset') { if (m.cfg) cfg = { ...cfg, ...m.cfg }; game.W.w.free(); start(); }
    else if (m.t === 'tick') { const o = game.tick(m.dt, m.ts, m.inp); o.t = 'snap'; postMessage(o, bufs(o)); }
    else if (game) game.queue.push(m);
  } catch (err) { postMessage({ t: 'error', msg: String(err && err.stack || err) }); }
};
