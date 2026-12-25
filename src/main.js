import * as THREE from 'three';
import { makeTextures, makePuffs, loadBitmap } from './render/textures.js';
import { Xforms, Field, chunkMaterials } from './render/chunks.js';
import { Particles, Shards } from './render/particles.js';
import { depthAt } from './shared/ground.js';
import { MAPS, nearRoad } from './shared/maps.js';
import { Ground } from './render/ground.js';
import { makeSky } from './render/sky.js';
import { Post } from './render/post.js';
import { Effects } from './render/effects.js';
import { carMesh, dentCar, burnCar, carLod } from './render/car.js';
import { craneMesh, Charges, rocketMesh, viewModels, medMesh, skyline } from './render/models.js';
import { Audio3 } from './audio.js';
import { People } from './shared/people.js';
import { PeopleView, Decals } from './render/people.js';
import { Blood } from './render/blood.js';
import { Guts } from './render/guts.js';
import { WarView } from './render/war.js';
import { WarUI } from './ui/war.js';

const $ = (i) => document.getElementById(i), qs = new URLSearchParams(location.search);
const VER = '14';
const Q = {
  low: { name: 'Низкое', px: 0.75, shadow: 1024, ao: false, bloom: true, msaa: 0, fxaa: true, fx: 0.45, bodies: 350, npc: 22, tex: 256, sh: 3 },
  mid: { name: 'Среднее', px: 1, shadow: 2048, ao: true, bloom: true, msaa: 2, fxaa: true, fx: 0.75, bodies: 600, npc: 34, tex: 1024, sh: 2 },
  high: { name: 'Высокое', px: 1, shadow: 4096, ao: true, bloom: true, msaa: 4, fxaa: true, fx: 1, bodies: 900, npc: 46, tex: 1024, sh: 1 },
};
let qk = Q[qs.get('q')] ? qs.get('q') : 'mid', q = Q[qk];
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: false, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: qs.has('test') });
renderer.info.autoReset = false; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
const scene = new THREE.Scene(), pscene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(72, 1, 0.07, 700); scene.add(cam);
const tex = makeTextures(renderer, q.tex), sky = await makeSky(renderer, scene).catch((e) => { document.getElementById('loadt').textContent = 'Не загрузились картинки: ' + e.message; throw e; }), xf = new Xforms(), ground = new Ground(tex, scene), mats = chunkMaterials(xf, tex);
const solid = new Field(scene, mats.solid, { shadow: mats.depth }), glass = new Field(scene, mats.glass, { order: 5, far: 2 });
const P = new Particles(6000, makePuffs(renderer), sky); pscene.add(P.mesh);
const audio = new Audio3(cam), post = new Post(renderer), fx = new Effects(scene, P, tex, cam, post, audio, q); const treesB = await loadBitmap('trees.webp'); let sky3 = null, mapN = null;
function setMap(n) { if (n === mapN) return; mapN = n; if (sky3) { scene.remove(sky3); sky3.traverse((o) => o.geometry?.dispose()); } ground.setMap(n); sky3 = skyline(scene, tex, treesB, MAPS[n]); st.needRefl = true; }

// люди и оружие: модели, анимации, текстуры
const buf = (f, k = 'arrayBuffer') => fetch(new URL('../assets/' + f, import.meta.url)).then((r) => { if (!r.ok) throw new Error('не загрузился ' + f); return r[k](); }), half = qk === 'low' ? 2 : 1;
Promise.all([buf('sounds.json', 'json'), buf('sounds.bin')]).then(([a, b]) => audio.load(a, b), () => 0);
const [pj, pb, gmeta, gbin] = await Promise.all([buf('people.json', 'json'), buf('people.bin'), buf('guns.json', 'json'), buf('guns.bin')]), gtex = {}; for (const n of ['service_pistol', 'machete']) gtex[n] = await Promise.all(['c', 'n', 'm'].map((k) => loadBitmap(`${n}_${k}.webp`)));
const people = new People(pj, pb), mkT = (b, srgb) => { const t = new THREE.Texture(b); t.flipY = false; t.anisotropy = 4; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; void srgb; return t; }, pmaps = await Promise.all(pj.people.map(async (_, i) => [mkT(await loadBitmap(`people/p${i}.webp`, half > 1 ? { resizeWidth: 1024, resizeHeight: 768 } : {})), mkT(await loadBitmap(`people/p${i}_n.webp`, { resizeWidth: 512, resizeHeight: 512 }))]));
const crowd = new PeopleView(renderer, scene, sky.sun, sky.dome, people, pmaps), decals = fx.decals = new Decals(scene, xf, P.u.uT, 3000), blood = fx.blood = new Blood(scene, xf, P.u.uT, await loadBitmap('blood.webp'), qk === 'low' ? 3000 : 6000); crowd.uT = P.u.uT; crowd.uMs = { value: q.msaa }; let npcOn = localStorage_('npc') !== '0'; crowd.on = true;
function localStorage_(k, v) { try { if (v !== undefined) localStorage.setItem('snos.' + k, v); return localStorage.getItem('snos.' + k); } catch { return null; } }

const st = { ready: false, yaw: 0, pitch: 0, fly: false, ts: 1, tsT: 1, pos: new THREE.Vector3(0, 1, 17), a: [0, 1, 17], b: [0, 1, 17], tSnap: 0, snapInt: 17, inflight: false, acc: 0, simT: 0, weapon: 0, cool: 0, keys: {}, stats: {}, snaps: 0, rockets: new Map(), locked: false, recoil: 0 };
const guts = new Guts(scene); const wv = new WarView(scene, P, fx, audio, crowd); let mode = 'city', diff = 'normal';
let worker = null, boot = null, onSim = null; const deaths = [];
function hire() { worker?.terminate(); worker = new Worker(new URL('./sim/worker.js', import.meta.url), { type: 'module' }); worker.onmessage = (ev) => onSim(ev); worker.onerror = (e) => fail('Воркер физики не запустился: ' + (e.message || 'неизвестная ошибка')); }
hire();
const send = (m) => worker.postMessage(m), wui = new WarUI({ st, send, cam, view: wv, audio, crowd, play: () => play() });
// Физический движок сломался: запускаем его заново с тем же уровнем, а не показываем чёрный экран
function revive(why, info, plain) {
  report(info + '. ' + why); if (!plain) { localStorage_('plain', VER); boot.plain = true; } // дальше на этом компьютере работает обычный движок, без ускорения
  console.error('Физика перезапущена: ' + why); const t = performance.now(); while (deaths.length && t - deaths[0] > 120000) deaths.shift(); deaths.push(t); if (deaths.length > 3) return fail('Физика несколько раз остановилась. Обновите страницу и выберите в меню низкое качество. Причина: ' + why);
  $('loadt').textContent = 'Физика сбилась, строим город заново…'; $('load').hidden = false; st.ready = false; st.inflight = false; if (st.warOn && st.started && !st.ended) st.wantMap = true; st.revived = true; boot.cfg = { ...boot.cfg, maxBodies: q.bodies }; hire(); send({ t: 'init', ...boot });
}
function report(m) { m = `Версия ${VER}. ` + m.replace(/https?:\/\/[^\s)]*\//g, '').replace(/\s+/g, ' ').slice(0, 700); if (m.length > 5) { localStorage_('crash', m); showCrash(); } }
function showCrash() { const m = localStorage_('crash'); $('crash').hidden = !m; $('crasht').textContent = m || ''; }
$('ver').textContent = 'Версия ' + VER; showCrash();
function fail(m) { $('load').hidden = false; $('loadt').textContent = m; console.error(m); }

function applyMesh(o) {
  if (!o.mesh) return; const E = o.mesh.entries;
  for (let i = 0; i < E.length; i += 6) { const id = E[i]; if (o.rest[i / 6 * 9] < 0) continue; xf.set(id, o.rest, i / 6 * 9); xf.state(id, 0, 0); (E[i + 1] ? glass : solid).add(o.mesh, E.subarray(i, i + 6), o.rest, i / 6 * 9); }
}
function applySnap(o, now) {
  if (o.n) { const mix = xf.u.uMix.value; xf.push(o.xf, mix); }
  applyMesh(o);
  for (let i = 0; i < o.state.length; i += 2) xf.state(o.state[i], o.state[i + 1] ? 255 : 0, -1);
  for (const id of o.removed) { solid.remove(id); glass.remove(id); xf.kill(id); decals.remove(id); blood.remove(id); }
  if (o.mesh || o.removed.length) xf.moved = true;
  for (const e of o.events) if (e.t === 'crater') ground.dig(e.x, e.z, e.R, e.d);
  fx.handle(o.events);
}
onSim = (ev) => {
  const o = ev.data, now = performance.now();
  if (o.t === 'skip') { st.inflight = false; return; }
  if (o.t === 'dead') return revive(o.msg, o.info, o.plain);
  if (o.t === 'error') { report(o.msg); return fail('Ошибка симуляции: ' + o.msg); }
  if (o.t === 'level') { Shards.rects = o.rects; Shards.soil = (x, z) => depthAt(ground.f, x, z); { const mp = MAPS[o.map]; Shards.road = (x, z) => nearRoad(mp, x, z); } solid.reset(); glass.reset(); xf.reset(); if (o.map !== mapN) setMap(o.map); else ground.reset(); solid.plan(o.o, 0); glass.plan(o.o, 1); ground.yards(o.rects); fx.clear(); applyMesh(o.o); loadProps(o.props); crowd.clear(); guts.clear(); st.kills = 0; npcEvents(o.o.events); st.a = [...o.spawn]; st.b = [...o.spawn]; wv.clear(); st.ended = false; st.warOn = o.map === 'war' && !!o.war; if (st.warOn) { wui.start(o); wui.show = diff === 'easy'; st.yaw = -Math.PI / 2; st.pitch = 0; } else { wui.stop(); wui.startSand(); } st.ready = true; st.inflight = false; xf.moved = true; $('load').hidden = !!st.photos; window.__ready = true; ui(); if (st.warOn && st.wantMap) { st.wantMap = false; st.started = true; document.body.classList.add('play'); wui.openMap(); } if (st.revived) { st.revived = false; wui.msg('Физика сбилась, поэтому город построен заново', 1); } return; }
  st.inflight = false; if (!o.n) return;
  st.snaps++; const gap = now - st.tSnap; st.snapInt += (Math.min(120, Math.max(o.n * 14, gap)) - st.snapInt) * 0.2;
  const m = xf.u.uMix.value; for (let k = 0; k < 3; k++) st.a[k] += (st.b[k] - st.a[k]) * m; st.b = o.player; st.tSnap = now; st.stats = o.stats; st.grounded = o.grounded; if (st.jump || Math.hypot(st.b[0] - st.a[0], st.b[2] - st.a[2]) > 12) { st.jump = false; st.a = [...st.b]; }
  if (o.war) { if (wv.snap(o.war)) xf.moved = true; wui.snap(o.war); const wt = o.events.filter((e) => e.t === 'over' || e.t === 'msg' || e.t === 'pfrom' || e.t === 'respawn' || e.t === 'pdead'); wui.events(wt); wv.events(o.events, st); }
  npcEvents(o.events); if (o.npc) { crowd.snap(o.npc, m); guts.on = st.gore; guts.snap(o.guts, m); } applySnap(o, now); applyProps(o, m); gameEvents(o.events); xf.u.uMix.value = 0;
  const seen = new Set(); for (const r of o.rockets) { seen.add(r[0]); let k = st.rockets.get(r[0]); const p = r.slice(1, 4); if (!k) { k = { m: rocketMesh(), a: p, b: p }; scene.add(k.m); st.rockets.set(r[0], k); } k.a = k.b; k.b = p; k.m.lookAt(p[0] + r[4] * 9, p[1] + r[5] * 9, p[2] + r[6] * 9); k.m.position.set(...k.a); k.m.lookAt(k.a[0] + r[4], k.a[1] + r[5], k.a[2] + r[6]); fx.trail(k.a, k.b); }
  for (const [id, k] of st.rockets) if (!seen.has(id)) { scene.remove(k.m); st.rockets.delete(id); }
};
const vm = new THREE.Group(); cam.add(vm); const guns = viewModels({ meta: gmeta, bin: gbin, tex: gtex }); guns.forEach((g) => vm.add(g)); const medG = medMesh(); medG.visible = false; vm.add(medG);
const cars = new Map(), charges = new Charges(scene); let crane = null;
const lerpX = (g, a, b, m) => { g.position.set(a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m, a[2] + (b[2] - a[2]) * m); qa.set(a[3], a[4], a[5], a[6]); qb.set(b[3], b[4], b[5], b[6]); g.quaternion.slerpQuaternions(qa, qb, m); }, qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
function npcEvents(ev) { for (const e of ev) { if (e.t === 'npcAdd') crowd.add(e.id, e.type, e.u); else if (e.t === 'npcDel') { crowd.del(e.id); guts.del(e.id); } else if (e.t === 'guts') { audio.play('rip', e.p, .8, .8, { ref: 6 }); audio.play('cut', e.p, .7, .75, { ref: 6 }); } else if (e.t === 'gib') { audio.play('rip', e.p, 1, .7, { ref: 12 }); audio.play('cut', e.p, 1, .7, { ref: 12 }); } else if (e.t === 'npcCut') { crowd.cut(e); const q = e.wp || crowd.at(e.id); if (q) { audio.play('cut', q, .9, .95, { gap: 40, ref: 6 }); audio.play('rip', q, .5, 1.1, { gap: 60, ref: 5 }); } if (e.bone === 4 || e.bone === 5) audio.hush(e.id); } else if (e.t === 'wound') { if (st.gore) crowd.wound(e); } else if (e.t === 'scream' || e.t === 'pain') { const beg = e.t === 'scream' && e.f && e.k < .9 && Math.random() < .4, d = e.t === 'pain' ? audio.human('pain', e, .75 * Math.min(1.2, e.k)) : audio.human(beg ? 'plead' : 'scream', e, beg ? .6 : .8 * e.k); if (d || e.t === 'pain' || !audio.ctx) crowd.say(e.s, e.t === 'pain' || beg ? .55 : .75 + .25 * e.k, d || .6); } else if (e.t === 'npcDie') { st.kills = (st.kills || 0) + 1; crowd.die(e.id); if (e.hp === 2 || e.why === 'head' || /^(boom|blast|explode)/.test(e.why || '')) audio.hush(e.id); else audio.human('die', e, .75); } } if (!st.gore) for (let i = ev.length - 1; i >= 0; i--) if (/^(blood|splat|spray|gib)$/.test(ev[i].t)) ev.splice(i, 1); }
function gameEvents(ev) {
  for (const e of ev) {
    if (e.t === 'launch') audio.play('launch', e.p, .7, 1); else if (e.t === 'stick' || e.t === 'click') audio.play('click', null, .5);
    else if (e.t === 'melee') { audio.play(e.m === 5 ? 'metal' : 'thud', e.p, .8, 1.3); if (e.m !== 4) for (let i = 0; i < 8; i++) P.emit(2, e.p, [(Math.random() - .5) * 7 - e.d[0] * 3, Math.random() * 4, (Math.random() - .5) * 7 - e.d[2] * 3], .35, .006, .004, [1, .7, .35], 9, .6, -9.8, 0); fx.dust(e.p, e.m === 5 ? 1 : e.m, 2, .45); }
    else if (e.t === 'ballhit') { audio.play('thud', e.p, 1.4, .6, { ref: 40 }); fx.shake(e.p, .55); }
    else if (e.t === 'shot') { if (!e.me) { const far = cam.position.distanceTo(v3.set(...e.p)) > 38; audio.play(e.k === 1 && far ? 'rifleFar' : SHOT[e.k || 0], e.p, .8, 1, { ref: 24, gap: 35 }); fx.muzzle(e.p, [0, 0, 0]); } } else if (e.t === 'tracer') fx.tracer(e.a, e.b);
    else if (e.t === 'flesh') { const n = audio.B?.hit ? 'hit' : 'flesh'; if (e.k === 2) { audio.play('slash', e.p, .4, 1); audio.play(n, e.p, .8, .9, { ref: 7 }); } else { audio.play(n, e.p, e.k ? 1.1 : .7, e.k ? .75 : 1, { ref: 8 }); if (e.k) audio.play('cut', e.p, .5, .8, { ref: 7 }); } }
    else if (e.t === 'swing') audio.play('whoosh', null, .5, .6); else if (e.t === 'pmaim') audio.play('painM', null, .7, .95, { pri: 1 }); else if (e.t === 'healed' || e.t === 'saved') audio.play('click', e.t === 'saved' ? e.p : null, .5, .8);
    else if (e.t === 'dent') { const c = cars.get(e.id); if (c) { if (dentCar(c.g, e.l, e.r)) fx.handle([{ t: 'glass', p: [c.g.position.x, c.g.position.y + .5, c.g.position.z], a: 1 }]); xf.moved = true; } audio.play('metal', e.p, Math.min(1, .3 + e.r * .6), 1, { gap: 70 }); }
    else if (e.t === 'burn' || e.t === 'carboom') { const c = cars.get(e.id); if (c) { if (e.t === 'carboom') burnCar(c.g); fx.fire(null, e.t === 'burn' ? .6 : 1, e.t === 'burn' ? 3 : 26, () => (cars.get(e.id) === c ? [c.g.position.x, c.g.position.y + .5, c.g.position.z] : null)); } }
  }
}
function applyProps(o, m) {
  for (const p of o.props) { const c = cars.get(p[0]); if (!c) continue; c.a = c.a.map((x, i) => x + (c.b[i] - x) * m); c.b = p.slice(1); c.live = 2; xf.moved = true; }
  for (const c of cars.values()) if (c.live && !o.props.some((p) => cars.get(p[0]) === c)) { c.a = c.b; c.live--; }
  if (o.crane) { if (!crane) { crane = { g: craneMesh() }; scene.add(crane.g); } if (crane.id !== o.crane.id) { crane.id = o.crane.id; crane.g.userData.place(o.crane); crane.b = o.crane.x; } crane.a = crane.b; crane.b = o.crane.x; crane.g.visible = true; xf.moved = true; }
  if ((o.charges.length || charges.n) && charges.set(o.charges)) xf.moved = true; if (st.nCharge !== o.charges.length) { st.nCharge = o.charges.length; ui(); }
}
function loadProps(list) {
  for (const c of cars.values()) scene.remove(c.g); cars.clear(); if (crane) { crane.g.visible = false; crane.id = -1; } charges.set([]); for (const r of st.rockets.values()) scene.remove(r.m); st.rockets.clear(); st.nCharge = -1;
  for (const p of list) { const g = carMesh(p.c, p.type, p.id); scene.add(g); const c = { g, a: p.x, b: p.x, live: 2 }; lerpX(g, p.x, p.x, 1); cars.set(p.id, c); } carEnv();
}

function carEnv() { if (st.refl) for (const c of cars.values()) c.g.traverse((o) => { for (const m of o.isMesh ? [o.material].flat() : []) if (m.envMap !== st.refl) { m.envMap = st.refl; m.envMapIntensity = 1.1; m.needsUpdate = true; } }); }
// пробоина в машине: точка уточняется по настоящей поверхности кузова и едет вместе с ней
const holeG = new THREE.CircleGeometry(1, 10), holeM = [new THREE.MeshStandardMaterial({ color: 0x060606, roughness: .9, polygonOffset: true, polygonOffsetFactor: -4 }), new THREE.MeshStandardMaterial({ color: 0xb8bcc2, roughness: .35, metalness: .9, polygonOffset: true, polygonOffsetFactor: -2 })], rc = new THREE.Raycaster();
fx.carHole = (e) => { const c = cars.get(e.car); if (!c || (c.holes = (c.holes || 0) + 1) > 60) return; c.g.updateMatrixWorld(); rc.set(new THREE.Vector3(...e.p).addScaledVector(new THREE.Vector3(...e.d), -.8), new THREE.Vector3(...e.d)); rc.far = 3; const h = rc.intersectObject(c.g, true).find((x) => x.object.geometry !== holeG && x.face); if (!h) return; const n = h.face.normal.clone().transformDirection(h.object.matrixWorld); if (n.dot(rc.ray.direction) > 0) n.negate(); e.p = h.point.toArray(); e.n = n.toArray();
  for (const [m, s, o] of [[0, .009, .004], [1, .016, .002]]) { const d = new THREE.Mesh(holeG, holeM[m]); d.scale.setScalar(s); d.position.copy(h.point).addScaledVector(n, o); d.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); c.g.attach(d); } };
function resize() { const w = innerWidth, h = innerHeight, s = Math.min(devicePixelRatio || 1, qk === 'high' ? 1.5 : 1) * q.px * (st.res || 1); renderer.setPixelRatio(1); renderer.setSize(Math.round(w * s), Math.round(h * s), false); cam.aspect = w / h; cam.updateProjectionMatrix(); post.setSize(Math.round(w * s), Math.round(h * s), q); }
function setQuality(k) { qk = k; q = Q[k]; fx.scale = q.fx; crowd.uMs.value = q.msaa; const s = sky.sun.shadow; s.mapSize.set(q.shadow, q.shadow); if (s.map) { s.map.dispose(); s.map = null; } resize(); send({ t: 'opts', maxBodies: q.bodies }); xf.moved = true; }
addEventListener('resize', resize);

// ---------- оружие ----------
const dirV = new THREE.Vector3(), WEAP = 10;
const aim = () => { cam.getWorldDirection(dirV); return { o: cam.position.toArray(), d: dirV.toArray() }; };
function select(i) { if (i === st.weapon) return; st.weapon = i; st.tap = 0; st.swap = 1; st.charge = 0; ui(); }
function trigger(dt) { // удерживаемая кнопка
  if (!st.ready) return; wui.trigger(dt); if (wui.busy) { st.med = 0; return; } if (st.med > 0) { if ((st.med -= dt) <= 0) { st.med = 0; wui.cmd({ c: 'med', ...aim() }); } st.charge = 0; return; } const k = st.keys.fire || (st.tap && performance.now() - st.tap < 400); // щелчок короче кадра тоже считается
  if (st.weapon === 3) { st.tap = 0; if (k) st.charge = Math.min(1, (st.charge || 0) + dt / .9); else if (st.charge > 0) { if (st.cool <= 0) { send({ t: 'ball', ...aim(), k: st.charge }); st.cool = .8; } st.charge = 0; } $('pow').style.width = (st.charge || 0) * 100 + '%'; return; }
  if (!k) st.semi = false; if (!k || st.cool > 0) return; st.tap = 0;
  if (st.weapon === 4 || st.weapon === 5) { // пистолеты: одиночный бьёт точнее, два стреляют по очереди
    if (st.weapon === 4 && st.semi) return; st.semi = true; const two = st.weapon === 5, h = two ? (st.hand = 1 - (st.hand || 0)) : 0, g = guns[st.weapon].userData.g[h]; shot(g, [0, .062, -.155], [.03, .075, 0], 0, two ? .017 : st.zoom > .5 ? .003 : .006, h ? -1 : 1);
    g.userData.kick = 1; st.cool = two ? .11 : .13; st.recoil = Math.min(1, st.recoil + .5); st.pitch = Math.min(1.55, st.pitch + (two ? .005 : .008)); st.yaw += (Math.random() - .5) * .006; return;
  }
  if (st.weapon === 7) { // автомат: очередь, магазин на 30
    if (st.rel > 0) return; if (st.mag === undefined) st.mag = 30; const u = guns[7].userData.w.userData; shot(guns[7].userData.w, u.muzzle, u.eject, 1, (st.zoom > .5 ? .004 : .009) + Math.min(.014, (st.heat || 0) * .003)); u.kick = 1; st.heat = Math.min(6, (st.heat || 0) + 1); st.cool = .1; st.recoil = Math.min(1, st.recoil + .35); st.pitch = Math.min(1.55, st.pitch + .0045 + Math.random() * .003); st.yaw += (Math.random() - .5) * .008; if (--st.mag <= 0) reload(); ui(); return;
  }
  if (st.weapon === 8) { if (st.semi) return; st.semi = true; const u = guns[8].userData.w.userData; shot(guns[8].userData.w, u.muzzle, null, 2, st.zoom > .5 ? .028 : .04); u.kick = 1; u.pt = 0; st.cool = .78; st.recoil = 1; st.pitch = Math.min(1.55, st.pitch + .03); st.yaw += (Math.random() - .5) * .012; return; }
  if (st.weapon === 9) { if (st.semi) return; st.semi = true; st.cool = .42; st.stabT = 0; audio.play('whoosh', null, .35, 1.9); return; }
  if (st.weapon === 6) { st.cool = .5; st.cutT = 0; audio.play('whoosh', null, .5, 1.5); return; }
  if (st.weapon === 0) { cam.getWorldDirection(dirV); const r = new THREE.Vector3(.22, -.14, -.9).applyQuaternion(cam.quaternion).add(cam.position), d = cam.position.clone().addScaledVector(dirV, 60).sub(r).normalize(); send({ t: 'fire', o: r.toArray(), d: d.toArray() }); st.cool = .55; st.recoil = 1; }
  else if (st.weapon === 1) { send({ t: 'place', ...aim() }); st.cool = .28; st.recoil = .6; }
  else { st.cool = .62; st.swingT = 0; audio.play('whoosh', null, .45); }
}
const SHOT = ['pistol', 'rifle', 'shotgun'], jit = (d, sp) => new THREE.Vector3(...d).add(v3.set(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(sp * 2)).normalize().toArray();
function shot(g, mz, ej, k, sp, side = 1) { // звук и вспышка — сразу, не дожидаясь физики
  if (wui.w?.pw?.[1]) sp = sp * 2.2 + .012; const a = aim(), m = g.localToWorld(new THREE.Vector3(...mz)).toArray(); audio.play(SHOT[k], null, k === 2 ? 1.25 : k ? .85 : .95, 1, { pri: 1 }); const d = k === 2 ? Array.from({ length: 9 }, () => jit(a.d, sp)) : jit(a.d, sp); send({ t: 'shoot', o: a.o, d, m, k }); fx.muzzle(m, k === 2 ? a.d : d);
  if (ej) casing(g, ej, side); if (st.warOn) st.noise = 1; }
function casing(g, ej, side = 1) { fx.casing(g.localToWorld(new THREE.Vector3(...ej)).toArray(), new THREE.Vector3(side, .9, .25).applyQuaternion(cam.quaternion).multiplyScalar(2 + Math.random()).toArray(), st.grounded ? st.b[1] - .85 : -50); }
function reload() { if (st.weapon !== 7 || st.rel > 0 || st.mag === 30) return; st.rel = 1.7; audio.play('reload', null, .6, 1); ui(); }
function animLong(g, dt) { // отдача, затвор, перезарядка, помпа
  const w = g.userData.w, u = w.userData, k = u.kick = (u.kick || 0) * Math.exp(-dt * (st.weapon === 8 ? 9 : 18)); w.position.z = k * (st.weapon === 8 ? .07 : .022); w.rotation.x = k * (st.weapon === 8 ? .10 : .018);
  if (u.bolt) u.bolt.position.z = Math.min(1, k * 1.4) * .05; if (st.rel > 0) { const t = 1 - st.rel / 1.7, s = Math.sin(Math.min(1, Math.max(0, t)) * Math.PI) ** .6; g.rotation.x += s * .35; g.rotation.z += s * .5; g.position.y -= s * .05; u.mag.position.y = t > .12 && t < .5 ? -.35 * Math.min(1, (t - .12) / .15) : t >= .5 && t < .62 ? -.35 * (1 - (t - .5) / .12) : 0; st.rel -= dt; if (st.rel <= 0) { st.mag = 30; u.mag.position.y = 0; ui(); } }
  if (u.pump && u.pt !== undefined && u.pt < 1) { const o = u.pt; u.pt += dt / .72; const t = u.pt; if (o < .32 && t >= .32) { audio.play('pump', null, .75, 1, { pri: 1 }); } if (o < .5 && t >= .5) casing(w, u.eject); const p = t < .32 ? 0 : t < .55 ? (t - .32) / .23 : t < .85 ? 1 - (t - .55) / .3 : 0; u.pump.position.z = p * .09; g.rotation.x += p * .06; g.rotation.z -= p * .08; } }
function animGuns(dt) {
  const zm = [4, 5, 7, 8].includes(st.weapon) && st.keys.alt && !(st.rel > 0) ? 1 : 0; st.zoom = (st.zoom || 0) + (zm - (st.zoom || 0)) * (1 - Math.exp(-dt * 14)); const fov = 72 - st.zoom * (st.weapon === 7 ? 34 : 20); if (!st.fovLock && Math.abs(cam.fov - fov) > .02) { cam.fov = fov; cam.updateProjectionMatrix(); } st.heat = Math.max(0, (st.heat || 0) - dt * 9);
  st.recoil *= Math.exp(-dt * 7); st.swap = Math.max(0, (st.swap || 0) - dt * 4.5);
  guns.forEach((g, i) => { g.visible = i === st.weapon && !(st.med > 0); const [p, r] = g.userData.home; g.position.copy(p); g.rotation.copy(r); });
  medG.visible = st.med > 0; if (st.med > 0) { const t = 1 - st.med / 1.4, e = Math.min(1, t * 6, (1 - t) * 6); medG.position.y = -.17 - .35 * (1 - e); medG.userData.roll.rotation.y = t * 14; medG.userData.roll.position.x = .20 - .05 * Math.sin(t * 14); }
  const g = guns[st.weapon], bob = st.locked && !st.fly ? Math.min(1, Math.hypot(st.b[0] - st.a[0], st.b[2] - st.a[2]) * 14) : 0; st.bob = (st.bob || 0) + dt * bob * 10; g.position.x += Math.sin(st.bob) * .008 * bob; g.position.y += Math.abs(Math.cos(st.bob)) * .012 * bob - st.swap * .5;
  if (st.weapon === 4 || st.weapon === 5) animPistols(g, dt); else if (st.weapon === 6) animBlade(g, dt); else if (st.weapon === 9) animKnife(g, dt); else if (st.weapon > 6) animLong(g, dt); if (wui.w?.pw?.[1]) { const t = performance.now() * .001; g.position.x += Math.sin(t * 7.3) * .006; g.position.y += Math.sin(t * 9.1 + 1) * .006 - .02; g.rotation.z += .08 + Math.sin(t * 5.7) * .03; }
  if ((st.weapon === 7 || st.weapon === 8) && st.zoom > .01) { const z = st.zoom; g.position.x += (0 - g.position.x) * z; g.position.y += ((st.weapon === 7 ? -.1165 : -.080) - g.position.y) * z; g.position.z -= .03 * z; g.rotation.y *= 1 - z; g.rotation.x *= 1 - z; }
  if (st.weapon === 0) { g.position.z += st.recoil * .16; g.rotation.x += st.recoil * .1; } else if (st.weapon === 1) g.position.z -= st.recoil * .12;
  else if (st.weapon === 2 && st.swingT !== undefined && st.swingT < 1) { const o = st.swingT; st.swingT += dt / .5; const t = st.swingT, a = t < .35 ? -t / .35 * .75 : t < .55 ? -.75 + (t - .35) / .2 * 2.5 : 1.75 * (1 - (t - .55) / .45); g.rotation.x -= a * .95; g.rotation.z += a * .25; g.position.z -= Math.max(0, a) * .16; if (o < .52 && t >= .52) send({ t: 'melee', ...aim() }); }
}
function animBlade(g, dt) { // мачете: замах вправо, рубящее движение влево
  if (st.cutT === undefined || st.cutT >= 1) return; const o = st.cutT; st.cutT += dt / .42; const t = Math.min(1, st.cutT), w = t < .25 ? t / .25 : 1, s = t < .25 ? 0 : t < .55 ? (t - .25) / .3 : 1, e = t < .55 ? 0 : (t - .55) / .45, S = s * s * (3 - 2 * s) * (1 - e), W = w * (1 - s) * (1 - e);
  g.position.x += W * .10 - S * .42; g.position.y += W * .16 + S * .06; g.position.z -= S * .16; g.rotation.x -= W * -.25 + S * 1.05; g.rotation.y += W * -.5 + S * .9; g.rotation.z += W * -.55 + S * 1.25; if (o < .4 && t >= .4) send({ t: 'slash', ...aim() });
}
function animKnife(g, dt) { // короткий замах назад и укол вперёд
  if (st.stabT === undefined || st.stabT >= 1) return; const o = st.stabT; st.stabT += dt / .36; const t = Math.min(1, st.stabT), w = t < .28 ? Math.sin(t / .28 * 1.571) : t < .45 ? 1 - (t - .28) / .17 : 0, s = t < .28 ? 0 : t < .48 ? (t - .28) / .2 : 1 - (t - .48) / .52, S = s * s * (3 - 2 * s); g.position.z += w * .10 - S * .20; g.position.x += w * .03 - S * .05; g.position.y += w * -.02 + S * .015; g.rotation.x -= S * .12 - w * .2; g.rotation.z += S * .22; if (o < .42 && t >= .42) send({ t: 'stab', ...aim() });
}
function animPistols(g, dt) { for (const p of g.userData.g) { const k = p.userData.kick = (p.userData.kick || 0) * Math.exp(-dt * 16); p.position.z = k * .035; p.rotation.x = k * .13; p.userData.slide.position.x = -Math.min(1, k * 1.3) * .034 * (k > .12 ? 1 : k / .12); } }
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'SELECT') return; st.keys[e.code] = true; if (['Space', 'Tab'].includes(e.code)) e.preventDefault(); if (e.repeat) return; if ((st.locked || st.warOn) && wui.key(e.code)) return; if (!st.locked) return;
  if (/^Digit\d$/.test(e.code)) select((+e.code[5] + 9) % 10); if (e.code === 'KeyN') medkit(); if (e.code === 'KeyT') { st.tsT = st.tsT < 1 ? 1 : .18; ui(); } if (e.code === 'KeyR') reset(); if (e.code === 'KeyF') { st.fly = !st.fly; ui(); } if (e.code === 'KeyE') detonate(); if (e.code === 'KeyV') reload(); if (e.code === 'KeyH') document.body.classList.toggle('clean');
});
const medkit = () => { if (st.med > 0 || wui.busy || !st.ready) return; st.med = 1.4; audio.play('whoosh', null, .3, .7); };
const detonate = () => { if (st.nCharge) send({ t: 'detonate' }); };
addEventListener('keyup', (e) => { st.keys[e.code] = false; }); addEventListener('blur', () => { st.keys = {}; });
addEventListener('mousemove', (e) => { if (!st.locked) return; const k = .0021 * cam.fov / 72; st.yaw -= Math.max(-200, Math.min(200, e.movementX)) * k; st.pitch = Math.max(-1.55, Math.min(1.55, st.pitch - Math.max(-200, Math.min(200, e.movementY)) * k)); });
addEventListener('mousedown', (e) => { if (!st.locked) return; if (e.button === 0) { st.keys.fire = true; st.semi = false; st.tap = performance.now(); } if (e.button === 2) { if (st.weapon === 1) detonate(); else st.keys.alt = true; } });
addEventListener('mouseup', (e) => { if (e.button === 0) st.keys.fire = false; if (e.button === 2) st.keys.alt = false; }); addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('wheel', (e) => { if (st.locked && wui.wheel(e.deltaY)) return; if (st.locked) select((st.weapon + (e.deltaY > 0 ? 1 : WEAP - 1)) % WEAP); }, { passive: true });
function lock(v) { st.locked = v; if (v) st.started = true; else st.keys = {}; document.body.classList.toggle('play', v); menu(); }
async function play() { audio.start(); try { await $('c').requestPointerLock(); if (document.pointerLockElement !== $('c')) setTimeout(() => { if (!document.pointerLockElement) st.soft = true, lock(true); }, 300); } catch { st.soft = true; lock(true); } } // без захвата мыши играем по её движению; Esc — пауза
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement === $('c')) { st.soft = false; lock(true); } else if (st.mapOpen || st.ended) { st.locked = false; st.keys = {}; } else if (!st.soft) lock(false); });
addEventListener('keydown', (e) => { if (e.code !== 'Escape') return; if (st.ended && !$('end').hidden) { $('end').hidden = true; lock(false); return; } if (st.mapOpen) { st.mapOpen = false; $('map').hidden = true; lock(false); } else if (st.soft && st.locked) lock(false); });
// меню: режим и сложность. «Продолжить» — только если идёт тот же режим
let pick = 'city'; const modes = () => [...document.querySelectorAll('[name=mode]')], cur = () => (st.warOn ? 'war' : 'city');
function menu() { const same = st.started && pick === cur() && !st.ended; $('play').textContent = same ? 'Продолжить' : pick === 'war' ? 'Начать войну' : 'Начать снос'; $('again').hidden = !same; $('again').textContent = pick === 'war' ? 'Начать войну заново' : 'Восстановить город'; $('dif').disabled = pick !== 'war'; for (const m of modes()) m.checked = m.value === pick; document.body.dataset.pick = pick; }
for (const m of modes()) m.onchange = () => { pick = m.value; menu(); }; for (const r of document.querySelectorAll('[name=dif]')) r.onchange = () => { diff = r.value; localStorage_('dif', diff); }; { const d = localStorage_('dif'), r = d && document.querySelector(`[name=dif][value=${CSS.escape(d)}]`); if (r) { r.checked = true; diff = d; } }
function begin() { mode = pick; $('loadt').textContent = mode === 'war' ? 'Строим два города…' : 'Строим город…'; $('load').hidden = false; audio.start(); st.fly = false; st.tsT = 1; st.started = true; if (mode === 'war') { st.wantMap = true; st.weapon = 7; reset(); } else { reset(); play(); } }
$('play').onclick = () => { if (st.started && (pick !== cur() || st.ended)) begin(); else if (!st.started && pick === 'war') begin(); else if (st.warOn) { play(); } else play(); }; $('again').onclick = begin; $('eagain').onclick = begin; $('emenu').onclick = () => { $('end').hidden = true; lock(false); }; menu();
$('qual').value = qs.has('q') ? qk : 'auto'; $('qual').onchange = (e) => { st.auto = e.target.value === 'auto'; st.res = 1; setQuality(st.auto ? 'mid' : e.target.value); }; $('shk').onchange = (e) => { fx.shakeOn = e.target.checked; }; $('vol').oninput = (e) => { audio.vol = +e.target.value; if (audio.out) audio.out.gain.value = audio.vol; };
function ui() { const wh = wui.hint(); document.querySelectorAll('#bar li').forEach((l, i) => l.classList.toggle('on', i === st.weapon)); $('hint').textContent = wh || ['ЛКМ: выстрел', 'ЛКМ: установить заряд · ПКМ или E: подрыв', 'ЛКМ: удар', 'Удерживайте ЛКМ: размах, отпустите: удар по прицелу', 'ЛКМ: выстрел · ПКМ: прицелиться', 'Удерживайте ЛКМ: огонь с двух рук', 'ЛКМ: рубящий удар', 'Удерживайте ЛКМ: очередь · ПКМ: прицелиться', 'ЛКМ: выстрел дробью · ПКМ: прицелиться', 'ЛКМ: удар ножом туда, куда смотрит прицел'][st.weapon] + (st.weapon === 7 ? (st.rel > 0 ? ' · перезарядка' : ` · патронов ${st.mag ?? 30}`) : ''); $('mode').textContent = [st.tsT < 1 ? 'Замедление' : '', st.fly && !wui.fpv ? 'Свободная камера' : ''].filter(Boolean).join(' · '); $('powb').hidden = st.weapon !== 3; $('nch').textContent = st.nCharge > 0 ? `Заложено зарядов: ${st.nCharge} · взорвать: E` : ''; }
// авторазрешение: держим 60 кадров, меняя число пикселей, а не физику
st.auto = !qs.has('q'); st.res = 1; let okT = 0, badT = 0, ceil = 1.01;
function autoRes(dt) {
  if (!st.auto || document.hidden || !st.ready) return; if (ema > 18.6) { badT += dt; okT = 0; } else { okT += dt; badT = Math.max(0, badT - dt); }
  if (badT > .7) { badT = 0; if (st.res > .56) { ceil = Math.max(.6, st.res); st.res = Math.max(.55, st.res * .87); resize(); } else if (qk !== 'low') { st.res = .8; setQuality('low'); } }
  else if (okT > 12 && st.res < 1 && st.res * 1.1 < ceil) { okT = 0; st.res = Math.min(1, st.res * 1.1); resize(); } else if (okT > 60) { ceil = 1.01; okT = 0; }
}
function reset() { st.ready = false; st.inflight = false; const cfg = { npc: npcOn || mode === 'war' ? Math.round(q.npc * (mode === 'war' ? .6 : 1)) : 0, level: mode === 'war' ? 'war' : base0, war: mode === 'war' ? { diff } : null }; if (boot) boot.cfg = { ...boot.cfg, ...cfg }; send({ t: 'reset', cfg }); }
const base0 = qs.get('level') && qs.get('level') !== 'war' ? qs.get('level') : 'city';
$('npc').checked = npcOn; $('npc').onchange = (e) => { npcOn = e.target.checked; localStorage_('npc', npcOn ? '1' : '0'); reset(); }; st.gore = localStorage_('gore') !== '0'; $('gore').checked = st.gore; $('gore').onchange = (e) => { st.gore = e.target.checked; localStorage_('gore', st.gore ? '1' : '0'); };

let last = performance.now(), fN = 0, ema = 16.7, cpu = 0;
const tmpO = new THREE.Object3D(), v3 = new THREE.Vector3(), e3 = new THREE.Euler(0, 0, 0, 'YXZ');
function frame(now) {
  requestAnimationFrame(frame); step(now);
}
function step(now) {
  const t0 = performance.now(), raw = (now - last) / 1000, dt = Math.min(1 / 28, raw); last = now; ema += (Math.min(500, raw * 1000) - ema) * .05; fN++;
  st.ts += (st.tsT - st.ts) * (1 - Math.exp(-dt * 7)); st.simT += dt * st.ts; P.u.uT.value = st.simT; post.slow += ((st.tsT < 1 ? 1 : 0) - post.slow) * (1 - Math.exp(-dt * 6));
  st.cool -= dt; trigger(dt); autoRes(raw); audio.ts = st.ts;
  const k = st.keys, mx = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0), mz = (k.KeyS ? 1 : 0) - (k.KeyW ? 1 : 0);
  if (st.fly && !wui.fpv) { v3.set(mx, (k.Space ? 1 : 0) - (k.KeyC || k.ControlLeft ? 1 : 0), mz).applyEuler(e3.set(st.pitch, st.yaw, 0, 'YXZ')); st.pos.addScaledVector(v3, dt * (k.ShiftLeft ? 34 : 12)); }
  st.acc = Math.min(st.acc + dt, .05);
  if (st.ready && !st.inflight && !(st.warOn && !st.locked && !st.mapOpen && !st.ended && !qs.has('test'))) { st.inflight = true; const inp = { x: mx, z: mz, jump: !!k.Space, run: !!k.ShiftLeft, yaw: st.yaw, fly: st.fly, pos: st.fly ? [st.pos.x, st.pos.y - .75, st.pos.z] : null }; if (st.mapOpen) inp.x = inp.z = 0; send({ t: 'tick', dt: st.acc, ts: st.ts, inp: wui.input(inp, k) }); st.acc = 0; }
  const mix = Math.min(1, (now - st.tSnap) / st.snapInt); xf.u.uMix.value = Math.max(0, mix);
  if (!st.fly) { st.pos.set(...[0, 1, 2].map((i) => st.a[i] + (st.b[i] - st.a[i]) * xf.u.uMix.value)); st.pos.y += .75; }
  for (const r of st.rockets.values()) r.m.position.set(...[0, 1, 2].map((i) => r.a[i] + (r.b[i] - r.a[i]) * xf.u.uMix.value));
  const tr = fx.trauma ** 2, n = now * .021; cam.position.copy(st.pos); cam.position.x += Math.sin(n * 2.1) * tr * .16; cam.position.y += Math.sin(n * 2.7 + 1) * tr * .16;
  cam.rotation.set(st.pitch + Math.sin(n * 1.9) * tr * .045, st.yaw + Math.sin(n * 2.3 + 2) * tr * .045, Math.sin(n * 1.7 + 4) * tr * .05, 'YXZ'); cam.updateMatrixWorld();
  vm.visible = !st.hideVm && (st.started || qs.has('test')); animGuns(dt); { wui.camera(dt, vm); wv.frame(xf.u.uMix.value, dt * st.ts, wui.fpv, cam); if (fN % 15 === 0) ui(); } const mx1 = xf.u.uMix.value; for (const c of cars.values()) { if (c.live) lerpX(c.g, c.a, c.b, mx1); if ((fN + c.g.id) % 8 === 0) { const d = c.g.position.distanceTo(cam.position); carLod(c.g, d > (c.g.userData.far ? 20 : 24)); } } if (crane && crane.g.visible) { lerpX(tmpO, crane.a, crane.b, mx1); crane.g.userData.ball(tmpO.position, tmpO.quaternion); } charges.lm.uniforms.on.value = now % 900 < 420 ? 1 : .22; charges.lm.uniforms.h.value = renderer.domElement.height;
  if (!st.started && !qs.has('test')) { const a = now * .00004 + 2.3, L = MAPS[mapN || 'city'].look; cam.position.set(L[0] + Math.cos(a) * L[3], 19, L[2] + Math.sin(a) * L[3]); cam.lookAt(L[0], L[1], L[2]); cam.updateMatrixWorld(); }
  crowd.faces(dt * st.ts); crowd.update(xf.u.uMix.value, cam); guts.update(xf.u.uMix.value); if (st.warOn) wv.gear.update();
  fx.update(dt * st.ts); xf.upload();
  solid.cull(cam, xf); glass.cull(cam, xf); cam.getWorldDirection(dirV); ground.uT.value = st.simT; if (sky.follow(cam.position, dirV.x, dirV.z)) xf.moved = true;
  if (!st.noRender && xf.moved && fN % q.sh === 0 || fN < 5 || st.forceShadow) { renderer.shadowMap.needsUpdate = true; crowd.fresh = true; xf.moved = false; }
  if (st.needRefl && st.ready && st.photos) { st.needRefl = false; crowd.on = false; renderer.shadowMap.needsUpdate = true; const lk = MAPS[mapN].spawn; st.refl = sky.reflect([mats.glass], (v) => { vm.visible = v; for (const c of glass.cells.values()) c.m.visible = v; }, [lk[0], 5, lk[2] - 9.5]); crowd.on = true; crowd.fresh = true; carEnv(); xf.moved = true; }
  if (!st.noRender) { fx.flush(); blood.flush(); post.render(scene, cam, pscene, P, dt, now / 1000); solid.flushed(); glass.flushed(); }
  wui.frame(dt); cpu += (performance.now() - t0 - cpu) * .05;
  if (fN % 20 === 0) $('stat').textContent = `${(1000 / ema).toFixed(0)} FPS · физика ${(st.stats.ms || 0).toFixed(1)} мс · обломков ${st.stats.bodies || 0} (движется ${st.stats.awake || 0}) · элементов ${st.stats.statics || 0} · ${((post.info?.tris || 0) / 1e3) | 0} тыс. треуг. · ${post.w}×${post.h}`;
}
window.G = { guts, medkit, wui, wv, begin: (m, d) => { pick = m; diff = d || diff; begin(); }, blood, crowd, people, decals, st, select, audio, cars, cam, fx, post, xf, solid, glass, send, renderer, scene, step, Q, setQuality, THREE, cpu: () => cpu };
setQuality(qk); st.ready = false; boot = { plain: localStorage_('plain') === VER || qs.has('plain'), cfg: { maxBodies: q.bodies, level: qs.get('level') || 'city', npc: npcOn ? +(qs.get('npc') ?? q.npc) : 0, war: qs.get('level') === 'war' && qs.has('war') ? { diff: qs.get('war') || 'normal' } : null }, people: pj, pbin: pb }; send({ t: 'init', ...boot }); tex.photos((k) => { if (!st.ready) $('loadt').textContent = `Материалы: ${Math.round(k * 100)} %`; }).then(() => { st.photos = true; st.needRefl = true; xf.moved = true; if (st.ready) $('load').hidden = true; }, (e) => fail('Не загрузились материалы: ' + e.message)); requestAnimationFrame(frame);
