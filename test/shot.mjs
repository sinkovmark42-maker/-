// node test/shot.mjs <outdir> <script.json|->: сценарий [{do,args}] и снимки
import fs from 'node:fs'; import { createRequire } from 'node:module'; const require = createRequire('/opt/'); let pw; try { pw = require('playwright'); } catch { pw = createRequire(process.execPath + '/../../lib/node_modules/')('playwright'); }
const [, , out, js, url = 'http://localhost:8080/?q=mid&test', W = 1100, Hh = 620] = process.argv;
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), pg = await b.newPage({ viewport: { width: +W, height: +Hh } });
pg.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/ReadPixels|not valid\s*$/.test(t) && (pg.nerr = (pg.nerr || 0) + 1) < 5) { const i = t.indexOf('ERROR:'); console.log('[' + m.type() + ']', t.slice(0, 200), i > 0 ? t.slice(i, i + 700) : ''); } }); pg.on('pageerror', (e) => console.log('[pageerror]', e.message, e.stack?.slice(0, 400)));
const t0 = Date.now(); await pg.goto(url); await pg.waitForFunction('window.__ready && G.st.photos', null, { timeout: 60000 }); console.log('ready', Date.now() - t0);
await pg.evaluate(() => { G.st.fly = true; G.st.noRender = true; document.body.classList.add('play'); });
for (const s of JSON.parse(js)) {
  if (s.cam) await pg.evaluate((c) => { G.st.pos.set(c[0], c[1], c[2]); const d = new G.THREE.Vector3(c[3] - c[0], c[4] - c[1], c[5] - c[2]).normalize(); G.st.yaw = Math.atan2(-d.x, -d.z); G.st.pitch = Math.asin(d.y); }, s.cam);
  if (s.boom) await pg.evaluate((p) => G.send({ t: 'boom', p: p.slice(0, 3), d: p.slice(3, 6), E: p[6] || 110000 }), s.boom);
  if (s.send) await pg.evaluate((m) => G.send(m), s.send);
  if (s.eval) console.log(JSON.stringify(await pg.evaluate(s.eval)));
  if (s.sim) await pg.evaluate(async (n) => { const e = G.st.snaps + n; while (G.st.snaps < e) await new Promise((r) => setTimeout(r, 15)); }, s.sim); // подождать n снимков симуляции
  if (s.shot) { const d = await pg.evaluate(async () => { G.st.forceShadow = true; G.st.noRender = false; const ac = G.st.ready; G.st.ready = false; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); const d = G.renderer.domElement.toDataURL('image/jpeg', .9); G.st.ready = ac; G.st.noRender = true; return d; }); fs.writeFileSync(`${out}/${s.shot}.jpg`, Buffer.from(d.split(',')[1], 'base64')); console.log(s.shot, await pg.evaluate(() => document.getElementById('stat').textContent)); }
}
await b.close();
