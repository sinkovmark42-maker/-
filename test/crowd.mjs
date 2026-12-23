// один взрыв убивает людей рядом со старыми телами, когда тел уже предельное число: node test/crowd.mjs
import fs from 'node:fs'; import R from '@dimforge/rapier3d-simd-compat'; import { Game } from '../src/sim/game.js'; import { People } from '../src/shared/people.js'; await R.init();
const js = JSON.parse(fs.readFileSync('assets/people.json')), b = fs.readFileSync('assets/people.bin'), people = new People(js, b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); let bad = 0;
for (const E of [110000, 1.2e6]) for (const after of [0, 30]) {
  const g = new Game(R, { level: 'all', people, npc: 0, seed: 3 }), C = g.crowd; C.count = 0; C.maxDead = 12; g.W.flush(); const T = () => g.tick(1 / 60, 1, { x: 0, z: 0, yaw: 0 }); T(); T();
  const L = []; for (let i = 0; i < 20; i++) L.push(C.add([(i % 5) * .7 - 1.4, .1, Math.floor(i / 5) * .7 + 6], i % 6)); for (let i = 0; i < 20; i++) T();
  try { for (let i = 19; i >= 8; i--) C.die(L[i], null, [0, 0, 0]); for (let i = 0; i < after; i++) T(); g.queue.push({ t: 'boom', p: [0, .6, 7], d: [0, 0, 0], E }); for (let i = 0; i < 120; i++) T(); const dead = C.list.filter((n) => n.dead); if (dead.length > 12 || dead.some((n) => !n.bodies)) throw new Error('тел ' + dead.length); console.log('да  взрыв', E, 'тел', dead.length, 'живых', C.list.length - dead.length); } catch (e) { bad++; console.log('НЕТ взрыв', E, e.stack.split('\n').slice(0, 3).join(' | ')); }
}
console.log(bad ? 'плохих ' + bad : 'всё верно'); process.exit(bad ? 1 : 0);
