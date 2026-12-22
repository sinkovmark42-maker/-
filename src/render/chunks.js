// Все куски зданий — один вызов отрисовки: общий буфер вершин + текстура трансформаций.
import * as THREE from 'three';
import { MAX_CHUNKS } from '../shared/util.js';
const TW = 128, TH = MAX_CHUNKS / TW;

export const XF_GLSL = /* glsl */`
uniform highp sampler2D tXfA, tXfB; uniform highp sampler2D tState; uniform float uMix;
vec4 gXp, gXq; vec4 gSt;
vec3 qrot(vec4 q, vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void fetchXf(float id){ int i=int(id+.5); ivec2 c=ivec2((i%${TW})*2,i/${TW}); gXp=mix(texelFetch(tXfA,c,0),texelFetch(tXfB,c,0),uMix); c.x++; vec4 a=texelFetch(tXfA,c,0), b=texelFetch(tXfB,c,0); gXq=normalize(mix(a,dot(a,b)<0.?-b:b,uMix)); gSt=texelFetch(tState,ivec2(i%${TW},i/${TW}),0); }
`;

export class Xforms {
  constructor() {
    const mk = () => { const d = new Float32Array(TW * 2 * TH * 4), t = new THREE.DataTexture(d, TW * 2, TH, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
    this.A = mk(); this.B = mk(); this.a = this.A.image.data; this.b = this.B.image.data;
    this.st = new Uint8Array(MAX_CHUNKS * 4); this.S = new THREE.DataTexture(this.st, TW, TH, THREE.RGBAFormat); this.S.needsUpdate = true;
    this.u = { tXfA: { value: this.A }, tXfB: { value: this.B }, tState: { value: this.S }, uMix: { value: 1 } };
    this.live = new Set(); this.moved = false; this.maxId = 0;
  }
  set(id, s, o) { const i = id * 8; for (const d of [this.a, this.b]) { for (let k = 0; k < 8; k++) d[i + k] = s[o + 1 + k]; } if (id > this.maxId) this.maxId = id; this.dirty = true; }
  // новый снимок: предыдущее состояние = то, что сейчас на экране (без скачков)
  push(xf, mix) {
    const { a, b } = this;
    for (const id of this.live) { const i = id * 8; for (let k = 0; k < 8; k++) a[i + k] += (b[i + k] - a[i + k]) * mix; }
    const next = new Set();
    for (let o = 0; o < xf.length; o += 9) {
      const id = xf[o], i = id * 8;
      if (!this.live.has(id)) for (let k = 0; k < 8; k++) a[i + k] = b[i + k];
      const s = a[i + 4] * xf[o + 5] + a[i + 5] * xf[o + 6] + a[i + 6] * xf[o + 7] + a[i + 7] * xf[o + 8] < 0 ? -1 : 1;
      for (let k = 0; k < 4; k++) { b[i + k] = xf[o + 1 + k]; b[i + 4 + k] = xf[o + 5 + k] * s; }
      next.add(id);
    }
    for (const id of this.live) if (!next.has(id)) { const i = id * 8; for (let k = 0; k < 8; k++) a[i + k] = b[i + k]; }
    if (next.size || this.live.size) this.dirty = this.moved = true;
    this.live = next;
  }
  kill(id) { const i = id * 8; this.a[i + 3] = this.b[i + 3] = 0; this.live.delete(id); this.dirty = true; }
  state(id, det, burn) { const i = id * 4; if (det >= 0) this.st[i] = det; if (burn >= 0) this.st[i + 1] = burn; this.S.needsUpdate = true; }
  reset() { this.a.fill(0); this.b.fill(0); this.st.fill(0); this.live.clear(); this.maxId = 0; this.dirty = true; this.S.needsUpdate = true; }
  upload() { if (this.dirty) { this.A.needsUpdate = this.B.needsUpdate = true; this.dirty = false; } }
}

// Распределитель диапазонов: свободные соседи сливаются, поэтому память не дробится за долгую игру
class Pool {
  constructor(cap, q) { this.cap = cap; this.q = q; this.reset(); }
  reset() { this.top = 0; this.used = 0; this.at = new Map(); this.end = new Map(); this.bin = Array.from({ length: 96 }, () => new Set()); }
  cls(n) { const l = 31 - Math.clz32(n); return l < 2 ? n : l * 4 + ((n >> (l - 2)) & 3); }
  _add(o, n) { this.at.set(o, n); this.end.set(o + n, o); this.bin[this.cls(n)].add(o); }
  _del(o) { const n = this.at.get(o); this.at.delete(o); this.end.delete(o + n); this.bin[this.cls(n)].delete(o); return n; }
  get(n) {
    n = Math.ceil(n / this.q);
    for (let c = this.cls(n); c < 96; c++) { let t = 0; for (const o of this.bin[c]) { const m = this.at.get(o); if (m >= n) { this._del(o); if (m > n) this._add(o + n, m - n); this.used += n; return [o * this.q, n * this.q]; } if (++t > 12) break; } }
    if ((this.top / this.q + n) * this.q > this.cap) return null; const o = this.top / this.q; this.top += n * this.q; this.used += n; return [o * this.q, n * this.q];
  }
  put(o, n) {
    o /= this.q; n /= this.q; this.used -= n; const e = this.at.get(o + n); if (e !== undefined) { this._del(o + n); n += e; } const p = this.end.get(o); if (p !== undefined) { const m = this._del(p); o = p; n += m; }
    if ((o + n) * this.q === this.top) this.top = o * this.q; else this._add(o, n);
  }
}

export class Batch {
  constructor(maxV, maxI) {
    const g = this.g = new THREE.BufferGeometry(), at = (A, n, norm) => { const a = new THREE.BufferAttribute(new A(maxV * n), n, norm); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.at = { P: at(Float32Array, 3), N: at(Int8Array, 4, true), U: at(Float32Array, 2), C: at(Uint8Array, 4), K: at(Uint8Array, 4) }; this.id = at(Float32Array, 1);
    g.setAttribute('position', this.at.P); g.setAttribute('normal', this.at.N); g.setAttribute('aUv', this.at.U); g.setAttribute('aCol', this.at.C); g.setAttribute('aCrk', this.at.K); g.setAttribute('aId', this.id);
    this.ix = new THREE.BufferAttribute(new Uint32Array(maxI), 1); this.ix.setUsage(THREE.DynamicDrawUsage); g.setIndex(this.ix); g.setDrawRange(0, 0);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.pv = new Pool(maxV, 24); this.pi = new Pool(maxI, 36); this.slots = new Map(); this.tris = 0;
  }
  add(m, e) {
    const [id, , v0, nv, i0, ni] = e; this.remove(id);
    let V, I; while (!(V = this.pv.get(nv))) this.grow(true); while (!(I = this.pi.get(ni))) this.grow(false);
    for (const k in this.at) { const a = this.at[k], n = a.itemSize; a.array.set(m[k].subarray(v0 * n, (v0 + nv) * n), V[0] * n); a.addUpdateRange(V[0] * n, nv * n); a.needsUpdate = true; }
    this.id.array.fill(id, V[0], V[0] + nv); this.id.addUpdateRange(V[0], nv); this.id.needsUpdate = true;
    const x = this.ix.array; for (let k = 0; k < ni; k++) x[I[0] + k] = m.idx[i0 + k] + V[0]; x.fill(0, I[0] + ni, I[0] + I[1]);
    this.ix.addUpdateRange(I[0], I[1]); this.ix.needsUpdate = true; this.slots.set(id, [V, I, ni]); this.tris += ni / 3;
    this.g.setDrawRange(0, this.pi.top); return true;
  }
  // места не хватило — буфер растёт, кусок никогда не остаётся невидимым
  grow(vert) {
    const re = (a, cap) => { const n = new a.array.constructor(cap * a.itemSize); n.set(a.array); const b = new THREE.BufferAttribute(n, a.itemSize, a.normalized); b.setUsage(THREE.DynamicDrawUsage); return b; };
    this.g.dispose();
    if (vert) { const c = this.pv.cap = Math.ceil(this.pv.cap * 1.5 / 24) * 24, names = { P: 'position', N: 'normal', U: 'aUv', C: 'aCol', K: 'aCrk' }; for (const k in this.at) this.g.setAttribute(names[k], this.at[k] = re(this.at[k], c)); this.g.setAttribute('aId', this.id = re(this.id, c)); }
    else { this.pi.cap = Math.ceil(this.pi.cap * 1.5 / 36) * 36; this.ix = re(this.ix, this.pi.cap); this.g.setIndex(this.ix); }
  }
  remove(id) {
    const s = this.slots.get(id); if (!s) return; this.slots.delete(id); this.tris -= s[2] / 3;
    this.ix.array.fill(0, s[1][0], s[1][0] + s[1][1]); this.ix.addUpdateRange(s[1][0], s[1][1]); this.ix.needsUpdate = true; this.pv.put(...s[0]); this.pi.put(...s[1]);
  }
  reset() { this.slots.clear(); this.pv.reset(); this.pi.reset(); this.tris = 0; this.g.setDrawRange(0, 0); this.ix.array.fill(0); this.ix.clearUpdateRanges(); this.ix.needsUpdate = true; }
  flushed() { for (const k in this.at) this.at[k].clearUpdateRanges(); this.id.clearUpdateRanges(); this.ix.clearUpdateRanges(); }
}

// Карта разбита на клетки: рисуются только те, что в кадре, а мелочь вдали пропускается
const CELL = 44, FARD = 125;
export class Field {
  constructor(scene, mat, o = {}) { Object.assign(this, { scene, mat, o }); this.cells = new Map(); this.where = new Map(); this.tick = 0; }
  key(m, e, x, z) { const P = m.P, a = e[2] * 3, b = a + e[3] * 3; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = a; i < b; i += 3) { const u = P[i], v = P[i + 1], w = P[i + 2]; if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v; if (w < z0) z0 = w; if (w > z1) z1 = w; } const small = Math.hypot(x1 - x0, y1 - y0, z1 - z0) < 1.5 ? 1 : 0; return (Math.floor(x / CELL) + 50) * 2000 + (Math.floor(z / CELL) + 50) * 2 + small; }
  cell(k, v = 0, i = 0) { let c = this.cells.get(k); if (c) return c; const b = new Batch(Math.max(3000, v), Math.max(6000, i)), m = new THREE.Mesh(b.g, this.mat), x = Math.floor(k / 2000) - 50, z = Math.floor((k % 2000) / 2) - 50; b.g.boundingSphere = new THREE.Sphere(new THREE.Vector3((x + .5) * CELL, 11, (z + .5) * CELL), 48); if (this.o.shadow) { m.castShadow = m.receiveShadow = true; m.customDepthMaterial = this.o.shadow; } m.renderOrder = this.o.order || 0; this.scene.add(m); c = { b, m, small: k & 1, r: 48 }; this.cells.set(k, c); return c; }
  plan(o, glass) { // сразу выделить столько памяти, сколько нужно уровню
    const E = o.mesh.entries, V = new Map(), I = new Map(), K = []; for (let i = 0; i < E.length; i += 6) { if (E[i + 1] !== glass || o.rest[i / 6 * 9] < 0) continue; const k = this.key(o.mesh, E.subarray(i, i + 6), o.rest[i / 6 * 9 + 1], o.rest[i / 6 * 9 + 3]); K.push(k); V.set(k, (V.get(k) || 0) + Math.ceil(E[i + 3] / 24) * 24); I.set(k, (I.get(k) || 0) + Math.ceil(E[i + 5] / 36) * 36); } for (const [k, v] of V) this.cell(k, Math.ceil(v * (k & 1 ? 1.6 : 1.25) / 24) * 24, Math.ceil(I.get(k) * (k & 1 ? 1.6 : 1.25) / 36) * 36); }
  add(m, e, rest, o) { const k = this.key(m, e, rest[o + 1], rest[o + 3]), c = this.cell(k); this.where.get(e[0])?.b.remove(e[0]); c.b.add(m, e); this.where.set(e[0], c); }
  remove(id) { const c = this.where.get(id); if (c) { c.b.remove(id); this.where.delete(id); } }
  reset() { for (const c of this.cells.values()) { this.scene.remove(c.m); c.b.g.dispose(); } this.cells.clear(); this.where.clear(); }
  flushed() { for (const c of this.cells.values()) c.b.flushed(); }
  cull(cam, xf) { // улетевшие обломки расширяют свою клетку
    if (this.tick++ % 12 === 0) for (const id of xf.live) { const c = this.where.get(id); if (!c) continue; const i = id * 8, s = c.b.g.boundingSphere, p = s.center, d = Math.hypot(xf.b[i] - p.x, xf.b[i + 1] - p.y, xf.b[i + 2] - p.z) + 6; if (d > s.radius) s.radius = d; }
    for (const c of this.cells.values()) { const p = c.b.g.boundingSphere.center; c.m.visible = !c.small || Math.hypot(p.x - cam.position.x, p.y - cam.position.y, p.z - cam.position.z) < FARD * (this.o.far || 1); } }
}

const TANGENT = /* glsl */`
vec3 arrNormal(vec3 N, vec2 uv, vec3 n){ vec3 q0=dFdx(-vViewPosition), q1=dFdy(-vViewPosition); vec2 s0=dFdx(uv), s1=dFdy(uv); vec3 a=cross(q1,N), b=cross(N,q0); vec3 T=a*s0.x+b*s1.x, B=a*s0.y+b*s1.y; float d=max(dot(T,T),dot(B,B)); float k=d==0.?0.:inversesqrt(d); return normalize(T*(n.x*k)+B*(n.y*k)+N*n.z); }
`;
const VDECL = `#include <common>\n${XF_GLSL}\nattribute float aId; attribute vec2 aUv; attribute vec4 aCol, aCrk; varying vec2 vU; varying vec3 vTint; flat varying float vLay; varying vec3 vCrk; varying float vBurn; varying vec3 vRest;`;

export function chunkMaterials(xf, tex, quality) {
  const uni = { ...xf.u, tAlb: { value: tex.albedo }, tNor: { value: tex.normal } };
  const patch = (sh, glass) => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VDECL)
      .replace('#include <beginnormal_vertex>', 'fetchXf(aId); vec3 objectNormal=qrot(gXq,normal);')
      .replace('#include <begin_vertex>', `vec3 transformed=qrot(gXq,position*gXp.w)+gXp.xyz; vU=aUv; vTint=aCol.rgb/255.; vTint*=vTint; vLay=aCol.a; vCrk=vec3(aCrk.x*.002,aCrk.y/255.,mix(aCrk.z/255.,1.,gSt.r*.85)); vBurn=gSt.g; vRest=position;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray tAlb, tNor; varying vec2 vU; varying vec3 vTint; flat varying float vLay; varying vec3 vCrk; varying float vBurn; varying vec3 vRest; float gRough; vec3 gN; ${TANGENT}`)
      .replace('#include <map_fragment>', glass ? `gRough=.04; gN=vec3(0.,0.,1.); vec3 sm=texture(tNor,vec3(vU*.23,0.)).xyz*2.-1.; gN=normalize(vec3(sm.xy*.03,1.)); if(vLay!=17.){ vec4 t=texture(tAlb,vec3(vU,vLay)); diffuseColor=vec4(t.rgb*t.rgb*vTint,1.); gRough=t.a; } else { diffuseColor.rgb=vTint*vTint*.35; float ed=1.-smoothstep(.0,.012,vCrk.x); diffuseColor.a=mix(.34,.75,max(ed,vCrk.y)); diffuseColor.rgb+=ed*.25+vCrk.y*vec3(.15,.3,.26); }` : `
        vec4 t0=texture(tAlb,vec3(vU,vLay)); vec4 n0=texture(tNor,vec3(vU,vLay)); if(vLay==29.&&n0.a<.42) discard; vec3 alb=t0.rgb*t0.rgb; float macro=texture(tNor,vec3(vU*.21,17.)).a+texture(tNor,vec3(vU*.043+.3,17.)).a;
        alb*=mix(vTint,vec3(1.),vCrk.y)*(.80+.21*macro); gRough=t0.a; gN=n0.xyz*2.-1.;
        // подтёки и копоть на наружных стенах
        if((vLay<.5||vLay==2.||vLay==4.||(vLay>19.&&vLay<24.))&&vCrk.y<.5){ float s1=texture(tNor,vec3(vU.x*1.7,vU.y*.055,17.)).a, s2=texture(tNor,vec3(vU.x*.37+.4,vU.y*.11,17.)).a; float gr=smoothstep(.75,1.7,s1+s2)*smoothstep(.55,.9,vCrk.z); alb*=1.-gr*vec3(.20,.22,.25); gRough=mix(gRough,1.,gr*.5); }
        // у края скола лицевой слой отбит: неровная кромка и тёмная трещина
        float jn=texture(tNor,vec3(vU*1.7,1.)).a; float w=.004+.055*jn*jn; float chip=(1.-vCrk.y)*(1.-smoothstep(w*.8,w,vCrk.x)); 
        if(chip>0.){ vec2 u2=vU*1.9; float raw=(vLay==2.||vLay==23.)?3.:(vLay==5.||vLay==6.||vLay==7.||vLay==18.||vLay==24.)?6.:1.; vec4 t1=texture(tAlb,vec3(u2,raw)); alb=mix(alb,t1.rgb*t1.rgb*.8,chip*.85); gN=mix(gN,texture(tNor,vec3(u2,raw)).xyz*2.-1.,chip); gRough=mix(gRough,1.,chip); }
        float cw=.0005+.0085*texture(tNor,vec3(vU*.6,17.)).a; alb*=mix(1.,.14,(1.-vCrk.y)*(1.-smoothstep(cw*.4,cw,vCrk.x+(jn-.5)*.006)));
        alb=mix(alb,vec3(.018,.016,.015)*(.5+jn),vBurn*smoothstep(.1,.75,jn+vBurn*.5));
        diffuseColor.rgb=alb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gRough;')
      .replace('#include <normal_fragment_maps>', 'normal=arrNormal(normal,vU,gN);')
      .replace('#include <aomap_fragment>', 'if(vLay==29.) reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(.20,.24,.06)*vCrk.z; reflectedLight.indirectDiffuse*=vCrk.z; reflectedLight.indirectSpecular*=vCrk.z*vCrk.z;')
      .replace('#include <lights_physical_fragment>', glass ? '#include <lights_physical_fragment>\n if(vLay==17.) material.specularColor=vec3(.20,.215,.22);' : '#include <lights_physical_fragment>')
      .replace('#include <opaque_fragment>', glass ? `float fr=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.); if(vLay==17.) diffuseColor.a=clamp(diffuseColor.a+fr*.6,0.,.95);\n#include <opaque_fragment>` : '#include <opaque_fragment>');
  };
  const solid = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }); solid.onBeforeCompile = (s) => patch(s, false); solid.customProgramCacheKey = () => 'chunk';
  const glass = new THREE.MeshStandardMaterial({ roughness: 0.05, metalness: 0, transparent: true, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.9 }); glass.onBeforeCompile = (s) => patch(s, true); glass.customProgramCacheKey = () => 'glass';
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, xf.u); sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${XF_GLSL}\nattribute float aId; attribute vec2 aUv; attribute vec4 aCol; varying vec3 vLf;`).replace('#include <begin_vertex>', 'fetchXf(aId); vec3 transformed=qrot(gXq,position*gXp.w)+gXp.xyz; vLf=vec3(aUv,aCol.a);');
    sh.uniforms.tNor = uni.tNor; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray tNor; varying vec3 vLf;').replace('#include <map_fragment>', 'if(vLf.z>28.5&&texture(tNor,vLf).a<.42) discard;'); };
  depth.customProgramCacheKey = () => 'chunkdepth';
  void quality; return { solid, glass, depth };
}
export { TANGENT };
