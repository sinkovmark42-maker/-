import R from '../../vendor/rapier.mjs';
import { Game } from './game.js';
import { People } from '../shared/people.js';
let game = null, cfg = null, fails = 0, first = '';
const text = (e) => String(e && e.stack || e), broken = (e) => e instanceof WebAssembly.RuntimeError || /recursive use|unreachable|null pointer passed to rust/.test(text(e)); // движок сломан: дальше упадёт каждый шаг
const bufs = (o) => { const a = []; if (o.xf) a.push(o.xf.buffer); if (o.npc) a.push(o.npc.buffer); if (o.rest) a.push(o.rest.buffer); if (o.mesh) for (const k in o.mesh) a.push(o.mesh[k].buffer); return a; };
function start() {
  game = new Game(R, cfg); const o = game.W.flush();
  postMessage({ t: 'level', o, spawn: game.pp, names: game.names, map: cfg.level || 'city', meta: game.meta, war: cfg.war || null, rects: game.rects, props: game.propInit?.() || [], npc: game.crowd?.flush() }, bufs(o));
}
onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.t === 'init') { cfg = m.cfg; cfg.people = new People(m.people, m.pbin); await R.init(); start(); }
    else if (m.t === 'reset') { if (m.cfg) cfg = { ...cfg, ...m.cfg }; try { game.W.w.free(); } catch (err) { console.error(text(err)); } start(); }
    else if (m.t === 'tick') { let o; try { o = game.tick(m.dt, m.ts, m.inp); fails = 0; } catch (err) { if (!fails) first = text(err); if (broken(err) || ++fails > 20) { postMessage({ t: 'dead', msg: first }); return; } console.error('Сбой шага, игра продолжается: ' + text(err)); postMessage({ t: 'skip' }); return; } o.t = 'snap'; postMessage(o, bufs(o)); } // один сбойный шаг не должен останавливать всю игру
    else if (m.t === 'crash') { try { const b = game.W.w.bodies.raw; b.rbLinvel(1e-300); } catch (err) { console.error('проверка: ' + err.message); } } // для теста: настоящая поломка движка
    else if (game) game.queue.push(m);
  } catch (err) { postMessage({ t: 'error', msg: text(err) }); }
};
