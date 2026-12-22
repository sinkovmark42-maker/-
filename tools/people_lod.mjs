// Упрощает людей до двух уровней детализации и складывает в один файл. node tools/people_lod.mjs <папка из people.py> <assets>
import fs from 'node:fs'; import { MeshoptSimplifier as M, MeshoptEncoder as En } from 'meshoptimizer'; await M.ready; await En.ready;
const [, , D, O] = process.argv, bufs = [], head = []; let off = 0; const put = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), o = off; bufs.push(b); off += b.length; const p = (4 - off % 4) % 4; if (p) { bufs.push(Buffer.alloc(p)); off += p; } return o; };
for (let n = 0; fs.existsSync(`${D}/p${n}.v`); n++) {
  const rd = (e, T) => { const b = fs.readFileSync(`${D}/p${n}.${e}`); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }, v = rd('v', Float32Array), w = rd('w', Uint8Array), I = rd('i', Uint32Array), mo = rd('m', Int8Array), nv = v.length / 8, meta = JSON.parse(fs.readFileSync(`${D}/p${n}.json`));
  const s = meta.s = +((1.9 + (meta.h - 1.77) * .72) / meta.h).toFixed(4); meta.h *= s; for (const k of ['J', 'E']) meta[k] = meta[k].map((q) => q.map((x) => +(x * s).toFixed(4))); // в игре люди чуть крупнее, самые низкие подрастают сильнее
  const P = new Float32Array(nv * 3), A = new Float32Array(nv * 5); for (let i = 0; i < nv; i++) { P.set(v.subarray(i * 8, i * 8 + 3).map((x) => x * s), i * 3); A.set(v.subarray(i * 8 + 3, i * 8 + 8), i * 5); }
  meta.lod = [10500, 2400, 750].map((T, k) => {
    // голова и волосы заслуживают больше треугольников, чем подошвы
    const teeth = [], rest = []; for (let t = 0; t < I.length; t += 3) (w[I[t] * 9 + 8] === 5 ? teeth : rest).push(I[t], I[t + 1], I[t + 2]);
    let [J, err] = M.simplifyWithAttributes(Uint32Array.from(rest), P, 3, A, 5, [.25, .25, .25, k ? .6 : 1.2, k ? .6 : 1.2], null, T * 3, k > 1 ? .6 : k ? .2 : .03, k ? ['Permissive'] : []); if (!k) { const [K] = M.simplifyWithAttributes(Uint32Array.from(teeth), P, 3, A, 5, [.1, .1, .1, .3, .3], null, 700 * 3, 1, []); J = Uint32Array.from([...J, ...K]); }
    const [re, un] = En.reorderMesh(J, true, false), V = new ArrayBuffer(un * 28), F = new Float32Array(V), S = new Uint16Array(V), B = new Uint8Array(V), N = new Int8Array(V), MM = new Int8Array(un * 8);
    for (let i = 0; i < nv; i++) { const t = re[i]; if (t === 0xffffffff) continue; for (let c = 0; c < 3; c++) { F[t * 7 + c] = P[i * 3 + c]; N[t * 28 + 12 + c] = Math.round(A[i * 5 + c] * 127); } N[t * 28 + 15] = w[i * 9 + 8]; S[t * 14 + 8] = Math.round(A[i * 5 + 3] * 65535); S[t * 14 + 9] = Math.round(A[i * 5 + 4] * 65535); for (let c = 0; c < 8; c++) B[t * 28 + 20 + c] = w[i * 9 + c]; for (let c = 0; c < 3; c++) { MM[t * 8 + c] = mo[i * 6 + c]; MM[t * 8 + 4 + c] = mo[i * 6 + 3 + c]; } }
    return { v: put(new Uint8Array(V)), nv: un, i: put(Uint16Array.from(J)), ni: J.length, ...(k ? {} : { m: put(MM) }), e: +err.toFixed(4) };
  });
  head.push(meta); console.log(n, meta.lod.map((l) => `${l.nv} вершин ${l.ni / 3} треуг. ошибка ${l.e}`).join(' | '));
}
const an = JSON.parse(fs.readFileSync(`${D}/anim.json`)); an.o = put(new Uint8Array(fs.readFileSync(`${D}/anim.bin`))); fs.writeFileSync(`${O}/people.bin`, Buffer.concat(bufs)); fs.writeFileSync(`${O}/people.json`, JSON.stringify({ people: head, anim: an })); console.log('people.bin', off >> 10, 'КБ');
