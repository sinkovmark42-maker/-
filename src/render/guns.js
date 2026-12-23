// Автомат и дробовик: модели из простых тел. Ствол смотрит в −z, начало координат у рукояти. Те же модели носят солдаты.
import * as THREE from 'three';
const std = (c, r, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }), X = Math.PI / 2;
// рисунок древесины и потёртость воронения рисуются на холсте
const tx = (f, rx, ry, srgb) => { const c = document.createElement('canvas'); c.width = c.height = 256; f(c.getContext('2d'), Math.random); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const grain = (x, R) => { x.fillStyle = '#6b3d20'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 260; i++) { const y = R() * 256, a = 2 + R() * 7, d = R(); x.strokeStyle = d < .6 ? `rgba(36,16,6,${.06 + R() * .22})` : `rgba(168,104,58,${.05 + R() * .16})`; x.lineWidth = .5 + R() * 2.2; x.beginPath(); for (let k = 0; k <= 16; k++) x.lineTo(k * 16, y + Math.sin(k * .39 + i * .07) * a); x.stroke(); } for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(24,10,4,${R() * .35})`; x.fillRect(R() * 256, R() * 256, 3 + R() * 12, 1); } };
const wear = (x, R) => { x.fillStyle = '#8c8c8c'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 2600; i++) { const v = 90 + R() * 130 | 0; x.fillStyle = `rgba(${v},${v},${v},.28)`; x.fillRect(R() * 256, R() * 256, 1 + R() * 3, 1 + R() * 3); } for (let i = 0; i < 60; i++) { x.strokeStyle = `rgba(230,230,230,${R() * .3})`; x.lineWidth = .6; const a = R() * 256, b = R() * 256; x.beginPath(); x.moveTo(a, b); x.lineTo(a + (R() - .5) * 70, b + (R() - .5) * 22); x.stroke(); } };
const W1 = tx(grain, 3.2, 9, true), W2 = tx(wear, 5, 5);
export const GM = { st: std(0x24262a, .42, .75), bl: std(0x17181a, .55, .5), wd: new THREE.MeshStandardMaterial({ map: W1, roughness: .46, color: 0xb9a498 }), po: std(0x1c1d1f, .75, .05), br: std(0xb48a3c, .3, .8), sh: std(0x9a9da0, .25, .95) };
const box = (x, y, z, m, p, r) => { const o = new THREE.Mesh(new THREE.BoxGeometry(x, y, z), m); o.position.set(...p); if (r) o.rotation.set(...r); return o; }, cyl = (r0, r1, h, m, p, n = 14) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, n), m); o.rotation.x = X; o.position.set(...p); return o; };
// плоский контур (z, y) с фаской, толщина w по x
export const plate = (pts, w, m, bev = .004) => { const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(-z, y))), g = new THREE.ExtrudeGeometry(s, { depth: w - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 4 }); g.translate(0, 0, -(w - bev * 2) / 2); g.rotateY(X); return new THREE.Mesh(g, m); };
const curve = (f, n = 9) => Array.from({ length: n }, (_, i) => f(i / (n - 1)));
GM.st.roughnessMap = GM.bl.roughnessMap = W2; GM.st.roughness = .62; GM.bl.roughness = .75; GM.st.bumpMap = GM.bl.bumpMap = W2; GM.st.bumpScale = GM.bl.bumpScale = .12; GM.st.color.set(0x33363b); GM.po.bumpMap = W2; GM.po.bumpScale = .5;
export function rifle() {
  const g = new THREE.Group(), { st, bl, wd, po } = GM, mag = new THREE.Group(), bolt = new THREE.Group();
  g.add(plate([[.13, .012], [.13, .058], [.10, .070], [-.13, .070], [-.15, .06], [-.15, .012]], .034, st), cyl(.0165, .0165, .22, bl, [0, .070, .0]), box(.026, .012, .20, st, [0, .083, 0])); // коробка и крышка
  for (const z of [-.08, -.05, -.02, .01, .04]) g.add(box(.030, .006, .006, bl, [0, .090, z]));
  g.add(cyl(.0085, .0095, .40, bl, [0, .052, -.35]), cyl(.0115, .0115, .16, bl, [0, .083, -.29]), cyl(.013, .013, .035, st, [0, .052, -.545]), cyl(.0155, .012, .02, bl, [0, .052, -.565]), box(.014, .05, .022, st, [0, .068, -.375])); // ствол, газовая трубка, дульник
  g.add(plate([[-.15, .030], [-.155, .066], [-.30, .064], [-.31, .032], [-.23, .024]], .042, wd, .008), plate([[-.155, .072], [-.155, .098], [-.29, .096], [-.29, .074]], .032, wd, .007)); // цевьё и накладка
  g.add(box(.004, .036, .008, st, [0, .095, -.51]), box(.016, .012, .02, st, [0, .072, -.51]), box(.022, .016, .05, st, [0, .098, -.135]), box(.016, .01, .008, bl, [0, .110, -.115]), box(.002, .010, .004, GM.sh, [0, .114, -.51])); // мушка и прицел
  g.add(plate([[.125, .056], [.15, .060], [.36, .040], [.37, .030], [.37, -.078], [.355, -.084], [.17, -.004], [.125, .014]], .038, wd, .009), box(.040, .118, .012, po, [0, -.022, .372], [.02, 0, 0])); // приклад
  g.add(plate([[.055, .014], [.095, .014], [.128, -.088], [.090, -.098]], .030, po, .007), plate([[.055, .012], [.050, -.022], [-.012, -.022], [-.018, .012], [-.012, .012], [-.007, -.016], [.044, -.016], [.049, .012]], .008, bl, .001), plate([[.030, .012], [.024, -.006], [.012, -.014], [.010, -.010], [.018, .012]], .006, st, .001)); // рукоять, скоба, крючок
  mag.add(plate([...curve((t) => [-.028 - .075 * t * t, .014 - .205 * t]), ...curve((t) => [-.108 + (.075 - .062) * 0 + .070 * t - .0 - (1 - t) * (.0) + (t < 1 ? 0 : 0) + (-.045) * (1 - t) ** 2 * 1.0 + .0, -.185 + .199 * t]).slice(1)], .024, bl, .004)); for (const t of [.35, .6, .85]) mag.add(box(.027, .003, .05, st, [0, .014 - .205 * t, -.050 - .07 * t * t], [-.35 * t, 0, 0])); g.add(mag);
  bolt.add(box(.012, .012, .07, GM.sh, [.013, .058, -.02]), cyl(.005, .005, .035, st, [.030, .058, .0], 8)); bolt.children[1].rotation.set(0, 0, X); g.add(bolt); g.userData = { mag, bolt, muzzle: [0, .052, -.58], eject: [.025, .062, -.02] }; return g;
}
export function shotgun() {
  const g = new THREE.Group(), { st, bl, po, sh, wd } = GM, pump = new THREE.Group();
  g.add(plate([[.09, .010], [.10, .050], [.07, .066], [-.12, .066], [-.13, .055], [-.13, .008]], .036, st), cyl(.0125, .0125, .56, bl, [0, .054, -.40], 18), cyl(.0105, .0105, .004, po, [0, .054, -.682], 14), cyl(.0135, .0135, .42, bl, [0, .023, -.33], 18), cyl(.0145, .0145, .02, st, [0, .023, -.545]), box(.018, .045, .014, st, [0, .038, -.525]), cyl(.0025, .0025, .006, GM.br, [0, .069, -.675], 8)); g.children[g.children.length - 1].rotation.x = 0;
  pump.add(cyl(.0225, .0225, .15, wd, [0, .024, -.30], 18)); for (let i = 0; i < 7; i++) pump.add(cyl(.0232, .0232, .005, po, [0, .024, -.355 + i * .018], 18)); g.add(pump);
  g.add(plate([[.085, .048], [.12, .050], [.355, .028], [.365, .020], [.365, -.088], [.35, -.094], [.20, -.042], [.13, -.058], [.105, -.050], [.085, .006]], .038, wd, .010), box(.040, .114, .016, po, [0, -.034, .370], [.02, 0, 0]));
  g.add(plate([[.060, .010], [.054, -.026], [-.004, -.026], [-.010, .010], [-.004, .010], [0, -.020], [.048, -.020], [.054, .010]], .010, st, .001), plate([[.034, .010], [.028, -.008], [.016, -.016], [.014, -.012], [.022, .010]], .006, sh, .001), box(.002, .018, .055, sh, [.018, .048, -.03]));
  g.userData = { pump, muzzle: [0, .054, -.69], eject: [.03, .05, -.03] }; return g;
}
