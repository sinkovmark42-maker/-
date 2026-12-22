// настоящие клики: ракета по стене, пистолет и мачете по людям, «Кровь» выключена
import { createRequire } from 'node:module'; let pw; for (const b of ['/opt/', process.execPath + '/../../lib/node_modules/']) try { pw = createRequire(b)('playwright'); break; } catch {}
const mode = process.argv[2] || 'wall', b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), pg = await b.newPage({ viewport: { width: 900, height: 520 } });
let err = 0; pg.on('console', (m) => { if (m.type() === 'error') { err++; console.log('[err]', m.text().slice(0, 200)); } }); pg.on('pageerror', (e) => { err++; console.log('[pageerror]', e.message); });
await pg.goto('http://localhost:8080/?q=low&level=all'); await pg.waitForFunction('window.__ready', null, { timeout: 60000 }); await pg.click('#play'); await pg.waitForTimeout(800);
await pg.evaluate(() => { G.st.noRender = true; G.st.fly = true; window.aim = (p) => { const v = new G.THREE.Vector3(...p).sub(G.st.pos).normalize(); G.st.yaw = Math.atan2(-v.x, -v.z); G.st.pitch = Math.asin(v.y); }; });
const click = async (ms = 120) => { await pg.mouse.down(); await pg.waitForTimeout(ms); await pg.mouse.up(); }, stat = () => pg.evaluate(() => ({ тел: G.st.stats.bodies, статика: G.st.stats.statics, убито: G.st.kills || 0, людей: G.crowd.map.size }));
console.log(mode, 'до', JSON.stringify(await stat()));
if (mode === 'wall') { await pg.evaluate(() => { G.st.pos.set(21, 4.6, 0); aim([21, 4.6, 9.5]); window.tr = setInterval(() => aim([21, 4.6, 9.5]), 8); }); await pg.waitForTimeout(1500); await click(); await pg.waitForTimeout(5000); await pg.evaluate(() => clearInterval(window.tr)); }
else { const W = { pistol: 5, dual: 6, blade: 7 }[mode]; await pg.keyboard.press('Digit' + W); await pg.waitForTimeout(500);
  // каждый раз встаём перед ближайшим живым и целимся в грудь по свежему снимку
  await pg.evaluate((D) => { window.tr = setInterval(() => { const L = [...G.crowd.map.values()].filter((e) => !e.dead && e.b); let e = window.tgt; if (!L.includes(e)) e = window.tgt = L[0]; if (!e) return; const p = [e.b[14], e.b[15], e.b[16]]; G.st.pos.set(p[0] + D, p[1] + .25, p[2]); aim(p); }, 8); }, W === 7 ? 1 : 3);
  for (let i = 0; i < 9; i++) { await click(W === 6 ? 700 : 100); await pg.waitForTimeout(W === 7 ? 700 : 250); } await pg.evaluate(() => clearInterval(window.tr)); await pg.waitForTimeout(1500); }
console.log(mode, 'после', JSON.stringify(await stat()), 'ошибок', err); await b.close();
