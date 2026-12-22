// проверка настоящего интерфейса: меню, захват мыши, клавиши, сброс
import { createRequire } from 'node:module'; let pw; for (const b of ['/opt/', process.execPath + '/../../lib/node_modules/']) try { pw = createRequire(b)('playwright'); break; } catch {}
const out = (process.argv[2] || "/tmp"), b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), pg = await b.newPage({ viewport: { width: 900, height: 520 } });
let err = 0; pg.on('console', (m) => { if (m.type() === 'error') { err++; console.log('[err]', m.text().slice(0, 200)); } }); pg.on('pageerror', (e) => { err++; console.log('[pageerror]', e.message); });
await pg.goto('http://localhost:8080/?q=low&level=all'); await pg.waitForFunction('window.__ready', null, { timeout: 60000 }); await pg.waitForTimeout(1500); await pg.screenshot({ path: out + '/ui0.png' });
const S = () => pg.evaluate(() => ({ locked: G.st.locked, started: G.st.started, w: G.st.weapon, ts: G.st.tsT, fly: G.st.fly, pos: G.st.b.map((x) => +x.toFixed(2)), nCh: G.st.nCharge, bodies: G.st.stats.bodies, statics: G.st.stats.statics }));
await pg.click('#play'); await pg.waitForTimeout(1500); console.log('start', JSON.stringify(await S()));
await pg.evaluate(() => { G.st.noRender = true; });
await pg.keyboard.down('KeyW'); await pg.waitForTimeout(2500); await pg.keyboard.up('KeyW'); console.log('walk', JSON.stringify(await S()));
await pg.keyboard.press('Space'); await pg.waitForTimeout(250); console.log('jump', JSON.stringify(await S())); await pg.waitForTimeout(800);
await pg.mouse.move(500, 250); await pg.mouse.down(); await pg.waitForTimeout(100); await pg.mouse.up(); await pg.waitForTimeout(2500); console.log('rocket', JSON.stringify(await S()));
for (const k of [2, 3, 4, 5, 6, 7, 8, 9]) { await pg.keyboard.press('Digit' + k); await pg.waitForTimeout(500); await pg.mouse.down(); await pg.waitForTimeout(150); await pg.mouse.up(); await pg.waitForTimeout(1200); console.log('weapon', k, JSON.stringify(await S())); }
await pg.keyboard.press('KeyT'); await pg.waitForTimeout(300); console.log('slow', JSON.stringify(await S())); await pg.keyboard.press('KeyT'); await pg.keyboard.press('KeyE'); await pg.waitForTimeout(1500);
await pg.keyboard.press('KeyF'); await pg.keyboard.down('KeyW'); await pg.waitForTimeout(800); await pg.keyboard.up('KeyW'); console.log('fly', JSON.stringify(await S())); await pg.keyboard.press('KeyF');
await pg.evaluate(() => { G.st.noRender = false; }); await pg.waitForTimeout(1200); await pg.screenshot({ path: out + '/ui1.png' });
await pg.keyboard.press('KeyR'); await pg.waitForTimeout(500); await pg.waitForFunction('G.st.ready', null, { timeout: 30000 }); await pg.waitForTimeout(1200); console.log('reset', JSON.stringify(await S()));
await pg.evaluate(() => document.exitPointerLock()); await pg.waitForTimeout(700); await pg.screenshot({ path: out + '/ui2.png' });
for (const q of ['mid', 'high', 'low']) { await pg.selectOption('#qual', q); await pg.waitForTimeout(1500); console.log('quality', q, await pg.evaluate(() => G.post.w + 'x' + G.post.h + ' ' + G.renderer.shadowMap.type)); }
await pg.uncheck('#npc'); await pg.waitForTimeout(400); await pg.waitForFunction('G.st.ready', null, { timeout: 30000 }); await pg.waitForTimeout(1500); console.log('без жителей', await pg.evaluate(() => G.crowd.map.size)); await pg.check('#npc'); await pg.waitForTimeout(400); await pg.waitForFunction('G.st.ready', null, { timeout: 30000 }); await pg.waitForTimeout(3000); console.log('с жителями', await pg.evaluate(() => G.crowd.map.size));
console.log('errors', err); await b.close();
