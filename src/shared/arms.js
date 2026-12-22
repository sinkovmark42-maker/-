// Солдат держит автомат двумя руками: обратная кинематика рук и положение оружия по правой кисти.
import { qmul, qr } from './people.js';
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], nrm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const conj = (q) => [-q[0], -q[1], -q[2], q[3]], mul = (a, b) => qmul([0, 0, 0, 0], a, 0, b, 0);
export function frameQ(a, b) { // поворот, переводящий x → a, y → b (b выравнивается)
  a = nrm(a); b = nrm(mad(b, a, -dot(a, b))); const c = cross(a, b), t = a[0] + b[1] + c[2]; let q; if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(b[2] - c[1]) / s, (c[0] - a[2]) / s, (a[1] - b[0]) / s, s / 4]; } else if (a[0] > b[1] && a[0] > c[2]) { const s = Math.sqrt(1 + a[0] - b[1] - c[2]) * 2; q = [s / 4, (b[0] + a[1]) / s, (c[0] + a[2]) / s, (b[2] - c[1]) / s]; } else if (b[1] > c[2]) { const s = Math.sqrt(1 + b[1] - a[0] - c[2]) * 2; q = [(b[0] + a[1]) / s, s / 4, (c[1] + b[2]) / s, (c[0] - a[2]) / s]; } else { const s = Math.sqrt(1 + c[2] - a[0] - b[1]) * 2; q = [(c[0] + a[2]) / s, (c[1] + b[2]) / s, s / 4, (a[1] - b[0]) / s]; } return q; }
// в осях оружия: −z вперёд, y вверх, +x вправо. Кисть: куда смотрит ладонь и пальцы, где запястье
const HR = { d: [-.22, -.18, -.85], n: [-1, .05, 0], w: [.028, -.032, .078] }, HL = { d: [.42, .22, -.72], n: [.12, 1, .1], w: [-.045, -.045, -.165] };
const RTR = conj(frameQ(HR.d, HR.n)), RTL = frameQ(HL.d, HL.n);
function rest(p) { // постоянные углы для пропорций этого человека
  if (p.grip) return p.grip; const J = p.J, E = p.E, H = (b) => { const d = nrm(sub(E[b], J[b])); let n = cross([0, 0, 1], d); if (n[1] > 0) n = n.map((x) => -x); return frameQ(d, n); }, A = (u) => { const a = sub(J[u + 1], J[u]), f = sub(J[u + 2], J[u + 1]); return { u: conj(frameQ(a, cross(a, f))), f: conj(frameQ(f, cross(a, f))), l1: Math.hypot(...a), l2: Math.hypot(...f) }; };
  return p.grip = { r: H(13), l: H(9), R: A(11), L: A(7) };
}
export function weaponAt(p, X) { const g = rest(p), o = 13 * 7, q = mul(mul([X[o + 3], X[o + 4], X[o + 5], X[o + 6]], g.r), RTR), w = qr(q, 0, HR.w); return { q, p: [X[o] - w[0], X[o + 1] - w[1], X[o + 2] - w[2]] }; }
function arm(X, u, A, T, pole, hq) {
  const s = [X[u * 7], X[u * 7 + 1], X[u * 7 + 2]], v = sub(T, s), D = Math.min(Math.hypot(...v), (A.l1 + A.l2) * .995), d = nrm(v), k = (A.l1 * A.l1 - A.l2 * A.l2 + D * D) / (2 * D), h = Math.sqrt(Math.max(0, A.l1 * A.l1 - k * k)), pp = nrm(mad(pole, d, -dot(pole, d))), e = [0, 1, 2].map((i) => s[i] + d[i] * k + pp[i] * h), w = mad(s, d, D), a = sub(e, s), f = sub(w, e), n = cross(a, f), put = (b, P, q) => { const o = b * 7; X[o] = P[0]; X[o + 1] = P[1]; X[o + 2] = P[2]; for (let i = 0; i < 4; i++) X[o + 3 + i] = q[i]; };
  put(u, s, mul(frameQ(a, n), A.u)); put(u + 1, e, mul(frameQ(f, n), A.f)); put(u + 2, w, hq);
}
// yaw — куда смотрит тело, pitch — наклон ствола, low: 0 — целится, 1 — оружие опущено
export function holdRifle(p, X, yaw, pitch, low) {
  const g = rest(p), sc = p.s || 1, y = yaw + low * .75, pt = pitch * (1 - low) - low * .62, f = [Math.sin(y) * Math.cos(pt), Math.sin(pt), Math.cos(y) * Math.cos(pt)], r = nrm(cross(f, [0, 1, 0])), up = cross(r, f), Q = frameQ(r, up); // x — вправо, y — вверх, z — назад
  const F = [Math.sin(yaw), 0, Math.cos(yaw)], Rr = [-Math.cos(yaw), 0, Math.sin(yaw)], S = [X[77], X[78], X[79]], G = [0, 1, 2].map((i) => S[i] + F[i] * (.315 - .10 * low) * sc - Rr[i] * (.055 + .07 * low) * sc + (i === 1 ? (-.045 - .20 * low) * sc : 0) + (low ? 0 : f[i] * .0)), at = (o) => { const v = qr(Q, 0, o); return [G[0] + v[0], G[1] + v[1], G[2] + v[2]]; };
  arm(X, 11, g.R, at(HR.w), [Rr[0] * .55, -1, Rr[2] * .55], mul(mul(Q, conj(RTR)), conj(g.r))); arm(X, 7, g.L, at(HL.w), [-Rr[0] * .35, -1, -Rr[2] * .35], mul(mul(Q, RTL), conj(g.l)));
  return { q: Q, p: G };
}
