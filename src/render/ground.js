// Земля: дороги, тротуары, газоны (в шейдере) + настоящие воронки (плитки с уплотнённой сеткой).
import * as THREE from 'three';
import { TANGENT } from './chunks.js';
import { makeField, crater, baseAt, GSIZE, TILE, TN, TC, GN, GRES, HALF } from '../shared/ground.js';
import { MAPS } from '../shared/maps.js';
const NV = 5, NHR = 6, SD = 880;

const farMat = (tex) => { const m = new THREE.MeshStandardMaterial({ roughness: 1 }); m.onBeforeCompile = (sh) => { sh.uniforms.tAlb = { value: tex.albedo }; sh.uniforms.tNor = { value: tex.normal }; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vG=position.xz;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray tAlb,tNor; varying vec2 vG;').replace('#include <map_fragment>', `vec3 a=texture(tAlb,vec3(vG*.4,14.)).rgb, b=texture(tAlb,vec3(vG*.05+.3,14.)).rgb; float k=texture(tNor,vec3(vG*.004,17.)).a; a=a*a*mix(vec3(1.),b*b*8.,.4)*mix(vec3(.85,.95,.8),vec3(1.12,1.05,.85),k); float rd=1.-step(4.5,abs(vG.y)); a=mix(a,vec3(.085),rd); diffuseColor.rgb=a;`); }; return m; };
export class Ground {
  constructor(tex, scene) {
    this.f = makeField(); this.map = MAPS.city; this.group = new THREE.Group(); this.tiles = new Map(); scene.add(this.group);
    const m = this.mat = new THREE.MeshStandardMaterial({ roughness: 1 });
    this.uV = { value: Array.from({ length: NV }, () => new THREE.Vector3(1e4, 0, 0)) }; this.uH = { value: Array.from({ length: NHR }, () => new THREE.Vector3(1e4, 0, 0)) }; this.uCt = { value: [0, 1].map(() => new THREE.Vector4(1e4, 1e4, 1e4, 1e4)) };
    this.sd = new Uint8Array(SD * SD).fill(255); const T = this.tS = new THREE.DataTexture(this.sd, SD, SD, THREE.RedFormat); T.magFilter = T.minFilter = THREE.LinearFilter; T.needsUpdate = true; // расстояние до ближайшего дома
    m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, { uV: this.uV, uH: this.uH, uCt: this.uCt, tS: { value: this.tS } });
      sh.uniforms.tAlb = { value: tex.albedo }; sh.uniforms.tNor = { value: tex.normal };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aBurn,aDig; varying vec3 vW; varying float vB,vDg;').replace('#include <begin_vertex>', 'vec3 transformed=position; vW=position; vB=aBurn; vDg=aDig;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray tAlb,tNor; uniform vec3 uV[${NV}],uH[${NHR}]; uniform vec4 uCt[2]; uniform sampler2D tS; varying vec3 vW; varying float vB,vDg; float gR; vec3 gN; vec2 gU; ${TANGENT}
        void lay(inout vec4 c, inout vec4 n, float l, float w, vec2 u){ if(w<=0.) return; c=mix(c,texture(tAlb,vec3(u,l)),w); n=mix(n,texture(tNor,vec3(u,l)),w); }`)
        .replace('#include <map_fragment>', `vec2 p=vW.xz, u=p*.5, rp=vec2(1e3); gU=u;
        for(int i=0;i<${NV};i++){ vec3 r=uV[i]; float d=p.x-r.x; if(p.y>r.y-4.5&&p.y<r.z+4.5&&abs(d)<abs(rp.x)) rp.x=d; } for(int i=0;i<${NHR};i++){ vec3 r=uH[i]; float d=p.y-r.x; if(p.x>r.y-4.5&&p.x<r.z+4.5&&abs(d)<abs(rp.y)) rp.y=d; } vec2 a=abs(rp); float town=0., wild=1e3; for(int i=0;i<2;i++){ vec4 q=uCt[i]; vec2 e=max(q.xz-p,p-q.yw); town=max(town,step(max(e.x,e.y),0.)); wild=min(wild,length(max(e,0.))); } float big=texture(tNor,vec3(p*.013,17.)).a, mid=texture(tNor,vec3(p*.09,17.)).a;
        float road=max(step(a.y,4.5),step(a.x,4.5)); float walk=max(step(a.y,7.5),step(a.x,7.5))*(1.-road)*town; float yard=town;
        float bd=min(min(a.x,a.y)-7.4,(texture2D(tS,p/${GSIZE}.+.5).r-.5)*8.); float plaza=1.-smoothstep(2.6,2.62,bd), kerb=plaza*smoothstep(2.46,2.47,bd)*yard; vec4 c=texture(tAlb,vec3(u*.8,14.)), n=texture(tNor,vec3(u*.8,14.));
        lay(c,n,14.,smoothstep(.35,.65,texture(tNor,vec3(p*.021+.3,17.)).a)*.6,u.yx*.61+.37); lay(c,n,15.,(1.-town)*max(smoothstep(-.35,-.8,vW.y),smoothstep(.70,.86,texture(tNor,vec3(p*.031+.1,17.)).a)*.75*smoothstep(3.,26.,wild)),u*.9); lay(c,n,10.,(1.-road)*plaza*yard,u*1.33); lay(c,n,28.,walk,u*.91); lay(c,n,0.,kerb*(1.-road)*(1.-walk),u*.7); lay(c,n,11.,road,u*.67); lay(c,n,25.,road*smoothstep(.5,.62,texture(tNor,vec3(p*.017+.6,17.)).a),u.yx*.625); vec3 al=c.rgb*c.rgb; gR=c.a;
        if(road>.5){ al*=.85+.3*mid; float inX=step(a.y,4.5)*step(7.6,a.x), inZ=step(a.x,4.5)*step(7.6,a.y); vec2 q=inX>.5?vec2(a.x>99.?p.x+3e3:rp.x,rp.y):vec2(a.y>99.?p.y+3e3:rp.y,rp.x); float on=max(inX,inZ);
          float dash=step(abs(q.y),.075)*step(fract(q.x/6.),.5)*step(11.5,abs(q.x)), edge=step(abs(abs(q.y)-4.15),.06), stop=step(abs(abs(q.x)-11.2),.2)*step(0.,q.y*sign(q.x)), zeb=step(8.,abs(q.x))*step(abs(q.x),10.5)*step(fract(q.y/1.1+.25),.5);
          float wear=smoothstep(.2,.5,n.a+mid*.5); al=mix(al,vec3(.62,.61,.58),on*max(max(dash,edge),max(stop,zeb))*wear*.85);
          float pt=step(.72,fract(sin(dot(floor(p/vec2(7.,3.1)),vec2(12.99,78.23)))*4375.85)); vec2 pf=fract(p/vec2(7.,3.1)); pt*=step(.04,min(min(pf.x,1.-pf.x)*2.,min(pf.y,1.-pf.y))); al*=mix(1.,.78,pt*step(.55,big)); }
        float hol=smoothstep(-.03,-.11,vDg+.05*(n.a-.5)); float rim=smoothstep(.02,.09,vDg)*.8; vec4 sc=texture(tAlb,vec3(u*1.1,15.)), sn=texture(tNor,vec3(u*1.1,15.)); float so=max(hol,rim); al=mix(al,sc.rgb*sc.rgb,so); n=mix(n,sn,so); gR=mix(gR,1.,so);
        al*=mix(.82,1.12,big); al=mix(al,vec3(.02,.018,.016),smoothstep(.15,.95,vB*(.7+.6*n.a))*.86); diffuseColor.rgb=al; gN=n.xyz*2.-1.;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;').replace('#include <normal_fragment_maps>', 'normal=arrNormal(normal,gU,gN);');
    };
    this.flat = new THREE.Mesh(new THREE.BufferGeometry(), m); this.flat.receiveShadow = true; this.flat.frustumCulled = false; this.group.add(this.flat); this.rebuild();
    this.far = new THREE.Mesh(new THREE.BufferGeometry(), farMat(tex)); this.group.add(this.far);
    const wm = this.wm = new THREE.MeshStandardMaterial({ color: 0x1a2a2a, roughness: .06, metalness: 0, transparent: true, opacity: .86, envMapIntensity: 1.3 }); wm.onBeforeCompile = (sh) => { sh.uniforms.uT = this.uT; sh.uniforms.tNor = { value: tex.normal }; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vG=position.xz;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray tNor; uniform float uT; varying vec2 vG;').replace('#include <normal_fragment_maps>', 'vec2 w=(texture(tNor,vec3(vG*.11+vec2(uT*.02,uT*.05),17.)).xy+texture(tNor,vec3(vG*.27-vec2(uT*.03,uT*.02),17.)).xy-1.)*.16; normal=normalize((viewMatrix*vec4(normalize(vec3(w.x,1.,w.y)),0.)).xyz);'); };
    this.uT = { value: 0 }; this.water = new THREE.Mesh(new THREE.BufferGeometry(), wm); this.water.visible = false; this.water.receiveShadow = true; this.group.add(this.water);
  }
  setMap(name) {
    const m = this.map = MAPS[name]; this.reset(); m.v.forEach((r, i) => this.uV.value[i]?.set(...r)); for (let i = m.v.length; i < NV; i++) this.uV.value[i].set(1e4, 0, 0); m.h.forEach((r, i) => this.uH.value[i]?.set(...r)); for (let i = m.h.length; i < NHR; i++) this.uH.value[i].set(1e4, 0, 0); this.uCt.value.forEach((v, i) => { const c = m.cities[i]; c ? v.set(...c) : v.set(1e4, 1e4, 1e4, 1e4); });
    // рельеф за краем карты: крупная сетка, у границы чуть ниже основной
    const P = [], N = [], I = [], S = 20, n = 90, b = m.base || (() => 0), at = (i) => (i - n / 2) * S; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = at(i), z = at(j), in_ = Math.max(Math.abs(x), Math.abs(z)) < HALF - 1; P.push(x, b(x, z) - (in_ ? 2.5 : .12), z); const nx = b(x - 4, z) - b(x + 4, z), nz = b(x, z - 4) - b(x, z + 4), l = Math.hypot(nx, 8, nz); N.push(nx / l, 8 / l, nz / l); if (i < n && j < n && !(Math.max(Math.abs(x + S / 2), Math.abs(z + S / 2)) < HALF - S)) { const a = j * (n + 1) + i; I.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); } }
    const g = this.far.geometry; g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); g.computeBoundingSphere();
    this.water.visible = !!m.water; if (m.water) { const W = [], X = []; for (let k = 0; k <= 60; k++) { const z = -300 + k * 10, x = m.river(z); W.push(x - m.water.w, m.water.y, z, x + m.water.w, m.water.y, z); if (k < 60) X.push(k * 2, k * 2 + 2, k * 2 + 1, k * 2 + 1, k * 2 + 2, k * 2 + 3); } const wg = this.water.geometry; wg.setAttribute('position', new THREE.Float32BufferAttribute(W, 3)); wg.setAttribute('normal', new THREE.Float32BufferAttribute(W.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); wg.setIndex(X); wg.computeBoundingSphere(); }
  }
  yards(r) { // мощёные площадки вокруг домов, дальше газон
    const D = this.sd, k = GSIZE / SD; D.fill(255); for (const q of r) { const i0 = Math.max(0, Math.floor((q[0] - 5 + HALF) / k)), i1 = Math.min(SD - 1, Math.ceil((q[1] + 5 + HALF) / k)), j0 = Math.max(0, Math.floor((q[2] - 5 + HALF) / k)), j1 = Math.min(SD - 1, Math.ceil((q[3] + 5 + HALF) / k)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = (i + .5) * k - HALF, z = (j + .5) * k - HALF, a = Math.max(q[0] - x, x - q[1]), b = Math.max(q[2] - z, z - q[3]), d = Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(0, Math.max(a, b)), v = Math.max(0, Math.min(255, (d / 8 + .5) * 255)); if (v < D[j * SD + i]) D[j * SD + i] = v; } } this.tS.needsUpdate = true; }
  rebuild() {
    const P = [], N = [], B = [], I = [], f = this.f; let n = 0; const C = 5, S = TILE / C;
    for (let t = 0; t < TN * TN; t++) { if (this.tiles.has(t)) continue; const x = -HALF + (t % TN) * TILE, z = -HALF + ((t / TN) | 0) * TILE; if (!f.hilly[t]) { P.push(x, 0, z, x + TILE, 0, z, x + TILE, 0, z + TILE, x, 0, z + TILE); for (let k = 0; k < 4; k++) { N.push(0, 1, 0); B.push(0); } I.push(n, n + 2, n + 1, n, n + 3, n + 2); n += 4; continue; }
      for (let j = 0; j <= C; j++) for (let i = 0; i <= C; i++) { const X = x + i * S, Z = z + j * S, nx = baseAt(f, X - 1, Z) - baseAt(f, X + 1, Z), nz = baseAt(f, X, Z - 1) - baseAt(f, X, Z + 1), l = Math.hypot(nx, 2, nz); P.push(X, baseAt(f, X, Z), Z); N.push(nx / l, 2 / l, nz / l); B.push(0); if (i < C && j < C) { const a = n + j * (C + 1) + i; I.push(a, a + C + 1, a + 1, a + 1, a + C + 1, a + C + 2); } } n += (C + 1) * (C + 1); }
    const g = this.flat.geometry; g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aBurn', new THREE.Float32BufferAttribute(B, 1)); g.setAttribute('aDig', new THREE.Float32BufferAttribute(B, 1)); g.setIndex(I);
  }
  dig(x, z, R, d) {
    const ts = crater(this.f, x, z, R, d); let added = false;
    for (const t of ts) {
      let m = this.tiles.get(t); const S = TC + 1, h = this.f.h, i0 = (t % TN) * TC, j0 = ((t / TN) | 0) * TC;
      if (!m) { const g = new THREE.BufferGeometry(), I = []; for (let j = 0; j < TC; j++) for (let i = 0; i < TC; i++) { const a = j * S + i; I.push(a, a + S, a + 1, a + 1, a + S, a + S + 1); } g.setIndex(I); for (const [k, n] of [['position', 3], ['normal', 3], ['aBurn', 1], ['aDig', 1]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(S * S * n), n)); m = new THREE.Mesh(g, this.mat); m.receiveShadow = m.castShadow = true; m.frustumCulled = false; this.group.add(m); this.tiles.set(t, m); added = true; }
      const P = m.geometry.attributes.position, N = m.geometry.attributes.normal, B = m.geometry.attributes.aBurn, D = m.geometry.attributes.aDig, hill = this.f.hilly[t], ht = (i, j) => h[Math.min(GN - 1, Math.max(0, j)) * GN + Math.min(GN - 1, Math.max(0, i))] + (hill ? baseAt(this.f, i * GRES - HALF, j * GRES - HALF) : 0);
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const a = j * S + i, gi = i0 + i, gj = j0 + j, k = gj * GN + gi, x1 = ht(gi + 1, gj), x0 = ht(gi - 1, gj), z1 = ht(gi, gj + 1), z0 = ht(gi, gj - 1), nx = (x0 - x1) / (2 * GRES), nz = (z0 - z1) / (2 * GRES), l = Math.hypot(nx, 1, nz);
        P.setXYZ(a, gi * GRES - GSIZE / 2, ht(gi, gj), gj * GRES - GSIZE / 2); D.setX(a, h[k]); N.setXYZ(a, nx / l, 1 / l, nz / l); B.setX(a, this.f.burn[k]); }
      P.needsUpdate = N.needsUpdate = B.needsUpdate = D.needsUpdate = true;
    }
    if (added) this.rebuild();
  }
  reset() { for (const m of this.tiles.values()) { this.group.remove(m); m.geometry.dispose(); } this.tiles.clear(); if (this.fm !== this.map || !this.f) { this.f = makeField(this.map.base); this.fm = this.map; } else { this.f.h.fill(0); this.f.burn.fill(0); } this.rebuild(); }
}
