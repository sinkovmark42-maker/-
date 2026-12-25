import { Game } from './game.js';
import { People } from '../shared/people.js';
let R = null, plain = false, game = null, cfg = null, fails = 0, first = '', steps = 0, chain = Promise.resolve(); const mems = [], last = [];
{ const o = WebAssembly.instantiate; WebAssembly.instantiate = async (...a) => { const r = await o.apply(WebAssembly, a), m = (r.instance || r).exports?.memory; if (m) mems.push(m); return r; }; } // чтобы в отчёте о сбое было видно, сколько памяти занял движок
const text = (e) => String(e && e.stack || e), broken = (e) => e instanceof WebAssembly.RuntimeError || /recursive use|unreachable|null pointer passed to rust|out of bounds/.test(text(e)); // движок сломан: дальше упадёт каждый шаг
const info = () => `${plain ? 'обычный' : 'быстрый'} движок, ${cfg.level || 'city'}, шаг ${steps}, тел ${game?.W.bodies.size ?? '-'}, память ${mems.reduce((a, m) => a + m.buffer.byteLength / 1048576, 0).toFixed(0)} МБ, до этого: ${last.join(' ') || 'ничего'}`;
const bufs = (o) => { const a = []; if (o.xf) a.push(o.xf.buffer); if (o.npc) a.push(o.npc.buffer); if (o.rest) a.push(o.rest.buffer); if (o.mesh) for (const k in o.mesh) a.push(o.mesh[k].buffer); return a; };
async function load(p) { // два варианта движка: быстрый (SIMD) и обычный — для компьютеров, где быстрый ломается
  plain = !!p; R = (await (plain ? import('../../vendor/rapier-plain.mjs') : import('../../vendor/rapier.mjs'))).default; await R.init();
  try { R.reserveMemory(64 * 1048576); } catch (e) { console.warn('память не зарезервирована: ' + e); } // сразу, чтобы не просить память посреди боя
}
function start() {
  steps = 0; last.length = 0; game = new Game(R, cfg); const o = game.W.flush();
  postMessage({ t: 'level', o, spawn: game.pp, names: game.names, map: cfg.level || 'city', meta: game.meta, war: cfg.war || null, rects: game.rects, props: game.propInit?.() || [], npc: game.crowd?.flush() }, bufs(o));
}
const dead = (e) => postMessage({ t: 'dead', msg: text(e), info: info(), plain });
function tick(m) {
  let o; try { o = game.tick(m.dt, m.ts, m.inp); steps += o.n || 0; fails = 0; } catch (err) { // один сбойный шаг не должен останавливать всю игру
    if (!fails) first = err; if (broken(err) || ++fails > 20) return dead(first); console.error('Сбой шага, игра продолжается: ' + text(err)); return postMessage({ t: 'skip' });
  }
  o.t = 'snap'; postMessage(o, bufs(o));
}
async function handle(m) {
  try {
    if (m.t === 'init') { cfg = m.cfg; cfg.people = new People(m.people, m.pbin); await load(m.plain); start(); }
    else if (m.t === 'reset') { if (m.cfg) cfg = { ...cfg, ...m.cfg }; try { game?.W.w.free(); } catch (err) { console.error(text(err)); } start(); }
    else if (m.t === 'crash') { try { game.W.w.bodies.raw.rbLinvel(1e-300); } catch (err) { console.error('проверка: ' + err.message); } } // для теста: настоящая поломка движка
    else if (game) { game.queue.push(m); last.push(m.t + (m.c ? ':' + m.c : '')); if (last.length > 6) last.shift(); }
  } catch (err) { if (broken(err)) dead(err); else postMessage({ t: 'error', msg: text(err) }); }
}
// сообщения выполняются строго по очереди: сброс не начнётся, пока движок ещё загружается
let busy = 0; onmessage = (e) => { const m = e.data; if (m.t === 'tick' && !busy) return tick(m); busy++; chain = chain.then(() => m.t === 'tick' ? tick(m) : handle(m)).finally(() => { busy--; }); };
