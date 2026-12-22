// Дым, пыль, огонь, искры и мелкие осколки. Всё движение — аналитическое, в вершинном шейдере: CPU только рождает частицы.
import * as THREE from 'three';
import { TANGENT } from './chunks.js';
import { L } from '../shared/util.js';

export const P_PUFF = 0, P_FIRE = 1, P_SPARK = 2, P_GLOW = 3, P_DROP = 4;

export class Particles {
  constructor(max, puffTex, sun) {
    this.max = max; this.head = 0; this.used = 0;
    const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = ['a0', 'a1', 'a2', 'a3', 'a4'].map((n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; });
    for (let i = 0; i < max; i++) this.at[0].array[i * 4 + 3] = -1e6;
    g.instanceCount = 0;
    this.u = { uT: { value: 0 }, tPuff: { value: puffTex }, tDepth: { value: null }, uRes: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2() }, uSun: { value: sun.dir }, uSunC: { value: new THREE.Color(3.0, 2.6, 2.05) }, uAmb: { value: new THREE.Color(0.50, 0.58, 0.70) }, uPx: { value: 1 } };
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 a0,a1,a2,a3,a4; uniform float uT,uPx; varying vec2 vP; varying vec2 vUv; varying vec4 vC; varying vec4 vI; varying float vZ; varying vec2 vRot;
      void main(){ float age=uT-a0.w, life=a1.w, t=age/life; if(t<0.||t>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
        float type=floor(a2.w), seed=fract(a2.w); float k=max(a4.x,.001); vec3 p=a0.xyz+a1.xyz*(1.-exp(-k*age))/k; p.y+=.5*a4.y*age*age/(1.+k*age*.5); p.xz+=vec2(.35,.18)*age*a4.z; if(p.y<a4.w) p.y=a4.w+ (type==2.?0.:(a4.w-p.y)*.05);
        float sz=mix(a2.x,a2.y,1.-pow(1.-t,2.2)); vec4 mv=viewMatrix*vec4(p,1.); vec2 c=position.xy; vP=c; vC=a3; vI=vec4(t,type,seed,age);
        if(type==2.||type==4.){ vec3 v=a1.xyz*exp(-k*age)+vec3(0.,a4.y*age,0.); vec4 mv2=viewMatrix*vec4(p-v*(type==4.?.011:.028)-(type==4.?normalize(v+1e-5)*sz*1.5:vec3(0.)),1.); vec2 d=mv.xy/-mv.z-mv2.xy/-mv2.z; float l=length(d); d=l>1e-5?d/l:vec2(0.,1.); mv=mix(mv2,mv,c.y*.5+.5); mv.xy+=vec2(-d.y,d.x)*c.x*max(sz,-mv.z*uPx); vUv=c*.5+.5; }
        else { float r=seed*6.283+a4.z*0.+(seed-.5)*age*.7*(type==1.?2.:1.); vec2 cs=vec2(cos(r),sin(r)); vRot=cs; mv.xy+=mat2(cs.x,cs.y,-cs.y,cs.x)*c*sz; float f=floor(seed*15.99); vUv=(vec2(mod(f,4.),floor(f/4.))+c*.49+.5)/4.; }
        vZ=-mv.z; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D tPuff,tDepth; uniform vec2 uRes,uNF; uniform vec3 uSun,uSunC,uAmb; varying vec2 vP; varying vec2 vUv; varying vec4 vC; varying vec4 vI; varying float vZ; varying vec2 vRot;
      float lz(float d){ return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); }
      vec3 fire(float h){ return h<=0.?vec3(0.):vec3(1.,.36,.07)*smoothstep(0.,.35,h)*2.4+vec3(1.,.72,.26)*smoothstep(.3,.8,h)*7.+vec3(.9,1.,1.)*smoothstep(.8,1.5,h)*13.; }
      void main(){ float sz=lz(texture2D(tDepth,gl_FragCoord.xy/uRes).r); float dz=sz-vZ; if(dz<=0.) discard; float t=vI.x;
        if(vI.y==2.){ float a=(1.-abs(vP.x))*smoothstep(0.,.5,vUv.y)*(1.-t*t); gl_FragColor=vec4(vC.rgb*vC.a*a*mix(1.,.3,t),0.); return; }
        if(vI.y==4.){ vec2 e=vec2(vP.x,vUv.y*2.-1.); float w=mix(.55,1.,vUv.y), a=smoothstep(1.,.7,length(vec2(e.x/w,e.y)))*vC.a; vec3 c=vC.rgb*(uSunC*.4+uAmb*.6)+smoothstep(.42,.12,length((e-vec2(-.25,.35))*vec2(1.,1.6)))*(uAmb*.35+uSunC*.12); gl_FragColor=vec4(c*a,a); return; }
        if(vI.y==3.){ float r=length(vP); float a=pow(max(0.,1.-r),2.5)*(1.-t)*(1.-t)*clamp(dz*1.5,0.,1.); gl_FragColor=vec4(vC.rgb*vC.a*a,0.); return; }
        vec4 x=texture2D(tPuff,vUv); vec2 n2=x.rg*2.-1.; n2=mat2(vRot.x,vRot.y,-vRot.y,vRot.x)*n2; vec3 n=normalize(vec3(n2,sqrt(max(.05,1.-dot(n2,n2)))));
        float soft=clamp(dz/ (vI.y==1.?.7:1.4),0.,1.)*smoothstep(.25,1.6,vZ); vec3 L=normalize((viewMatrix*vec4(uSun,0.)).xyz); float d=x.b;
        if(vI.y==1.){ float er=t*1.15; float a=smoothstep(er-.25,er+.25,d*1.15+x.a*.25-.08); float heat=(d*1.35+x.a*.5)-t*2.1-.12; heat*=vC.a; float sm=a*(1.-t)*smoothstep(.12,.4,t)*.75; vec3 sc=vC.rgb*(uSunC*.33*max(0.,dot(n,L)*.6+.4)+uAmb*.6); gl_FragColor=vec4((fire(heat)*a+sc*sm)*soft,(max(sm,a*clamp(heat*1.2,0.,1.)*.55))*soft); return; }
        float er=mix(-.1,.62,t); float a=smoothstep(er,er+.42,d)*vC.a*smoothstep(0.,.05,t)*(1.-smoothstep(.55,1.,t))*soft;
        float wrap=max(0.,dot(n,L)*.62+.38); float th=1.-d*.35; vec3 c=vC.rgb*(uSunC*.36*wrap*th+uAmb*(.62+.25*n.y)); gl_FragColor=vec4(c*a,a); }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.lo = 1e9; this.hi = -1; this.wrapd = false;
  }
  emit(type, p, v, life, s0, s1, col, alpha, drag = 1, grav = 0, wind = 1, floor = -50, delay = 0) {
    const i = this.head, o = i * 4, [A, B, C, D, E] = this.at; this.head = (i + 1) % this.max; if (this.used < this.max) this.used++;
    A.array[o] = p[0]; A.array[o + 1] = p[1]; A.array[o + 2] = p[2]; A.array[o + 3] = this.u.uT.value + delay;
    B.array[o] = v[0]; B.array[o + 1] = v[1]; B.array[o + 2] = v[2]; B.array[o + 3] = life;
    C.array[o] = s0; C.array[o + 1] = s1; C.array[o + 2] = 0; C.array[o + 3] = type + Math.random() * 0.999;
    D.array[o] = col[0]; D.array[o + 1] = col[1]; D.array[o + 2] = col[2]; D.array[o + 3] = alpha;
    E.array[o] = drag; E.array[o + 1] = grav; E.array[o + 2] = wind; E.array[o + 3] = floor;
    if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i;
  }
  flush() {
    this.g.instanceCount = this.used; if (this.hi < 0) return;
    for (const a of this.at) { a.clearUpdateRanges(); a.addUpdateRange(this.lo * 4, (this.hi - this.lo + 1) * 4); a.needsUpdate = true; }
    this.lo = 1e9; this.hi = -1;
  }
  clear() { for (let i = 0; i < this.max; i++) this.at[0].array[i * 4 + 3] = -1e6; this.used = this.head = 0; this.lo = 0; this.hi = this.max - 1; }
}

// ---------- мелкие осколки ----------
function shardGeo(kind, seed) {
  let g; const r = (i) => { const s = Math.sin(seed * 91.7 + i * 47.3) * 43758.5; return s - Math.floor(s); };
  if (kind === 'brick') g = new THREE.BoxGeometry(1, 0.55, 0.5); else if (kind === 'splinter') g = new THREE.CylinderGeometry(0.02, 0.13, 1, 4, 1).rotateZ(Math.PI / 2);
  else if (kind === 'glass') { const s = new THREE.Shape(); s.moveTo(-.5, -.35); s.lineTo(.5, -.1); s.lineTo(.12, .5); g = new THREE.ShapeGeometry(s); } else g = new THREE.IcosahedronGeometry(0.55, 0);
  g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, seen = new Map();
  if (kind !== 'glass') for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((x) => x.toFixed(2)).join(); let o = seen.get(k); if (!o) { const n = seen.size; o = [r(n * 3), r(n * 3 + 1), r(n * 3 + 2)]; seen.set(k, o); } const a = kind === 'brick' ? 0.12 : kind === 'splinter' ? 0.06 : 0.42; p.setXYZ(i, p.getX(i) + (o[0] - .5) * a, p.getY(i) + (o[1] - .5) * a, p.getZ(i) + (o[2] - .5) * a); }
  g.computeVertexNormals(); g.deleteAttribute('uv'); return g;
}
export class Shards {
  constructor(kind, max, tex, uT) {
    this.max = max; this.head = 0; this.used = 0; const b = shardGeo(kind, 3), g = this.g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', b.attributes.position); g.setAttribute('normal', b.attributes.normal);
    this.at = ['b0', 'b1', 'b2', 'b3'].map((n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; });
    for (let i = 0; i < max; i++) this.at[0].array[i * 4 + 3] = -1e6;
    const m = this.mat = new THREE.MeshStandardMaterial(kind === 'glass' ? { transparent: true, opacity: 0.5, roughness: 0.05, side: THREE.DoubleSide, color: 0xcfe6e2, depthWrite: false } : { roughness: 0.95 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uT = uT; sh.uniforms.tAlb = { value: tex.albedo };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nuniform float uT; attribute vec4 b0,b1,b2,b3; varying vec3 vCol; varying vec3 vL; flat varying float vLay; vec3 rot(vec3 v,vec3 k,float a){ float c=cos(a),s=sin(a); return v*c+cross(k,v)*s+k*dot(k,v)*(1.-c); }`)
        .replace('#include <beginnormal_vertex>', `float age=uT-b0.w, life=b1.w; vec3 ax=normalize(fract(vec3(b0.w*7.13+b0.x,b0.y*5.1+b1.x,b0.z*3.7+b1.y))-.5+1e-3); float fl=b2.w; float dh=max(0.,b0.y-fl); float t1=(b1.y+sqrt(b1.y*b1.y+19.62*dh))/9.81; float vh=max(0.,9.81*t1-b1.y); float v2=vh*.28; float t2=v2/4.905; 
          vec3 q; float ta=min(age,t1+t2); if(age<t1) q=vec3(b0.xyz)+b1.xyz*age-vec3(0.,4.905*age*age,0.); else { vec3 l=vec3(b0.x+b1.x*t1,fl,b0.z+b1.z*t1); float a=min(age-t1,t2); q=l+vec3(b1.x*.35*a,v2*a-4.905*a*a,b1.z*.35*a); }
          float sc=step(0.,age)*(1.-smoothstep(life-.8,life,age)); float ang=ta*(6.+10.*fract(b0.x*9.7+b1.z)); vec3 objectNormal=rot(normal,ax,ang);`)
        .replace('#include <begin_vertex>', `vec3 transformed=rot(position*b2.xyz,ax,ang)*sc+q; transformed.y+=min(b2.y,b2.z)*.3; vCol=b3.rgb; vLay=b3.w; vL=position*b2.xyz;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray tAlb; varying vec3 vCol; varying vec3 vL; flat varying float vLay;')
        .replace('#include <map_fragment>', kind === 'glass' ? '' : 'vec4 tx=texture(tAlb,vec3(vL.xz*.9+vL.y,vLay)); diffuseColor.rgb=tx.rgb*tx.rgb*vCol;');
    };
    m.customProgramCacheKey = () => 'shard' + (kind === 'glass'); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = kind !== 'glass'; this.uT = uT; this.lo = 1e9; this.hi = -1;
  }
  emit(p, v, life, s, floor, col, layer) {
    // Осколок ложится на этаж, только если действительно упал внутри здания; вылетевший за стену летит до земли.
    floor = Math.min(floor, p[1]); const land = (f) => { const t = (v[1] + Math.sqrt(v[1] * v[1] + 19.62 * Math.max(0, p[1] - f))) / 9.81, k = t + 0.35 * 0.56 * Math.max(0, 9.81 * t - v[1]) / 9.81; return [p[0] + v[0] * k, p[2] + v[2] * k, t]; };
    if (floor > 0.4) { const [x, z, t] = land(floor); if (Shards.rects.some((r) => x > r[0] && x < r[1] && z > r[2] && z < r[3])) life = Math.min(life, t + 4 + 3 * Math.random()); else floor = 0; }
    if (floor <= 0.4 && floor > -0.05) { let [x, z] = land(0), h = Shards.soil(x, z); if (Math.abs(h) > .5) { [x, z] = land(h); h = Shards.soil(x, z); } const a = Shards.road(x, z); floor = Math.abs(h) > .03 ? h : a > 4.5 && a < 7.5 ? 0.12 : 0; }
    const i = this.head, o = i * 4, [A, B, C, D] = this.at; this.head = (i + 1) % this.max; if (this.used < this.max) this.used++;
    A.array.set([p[0], p[1], p[2], this.uT.value], o); B.array.set([v[0], v[1], v[2], life], o); C.array.set([s[0], s[1], s[2], Math.min(floor, p[1])], o); D.array.set([col[0], col[1], col[2], layer], o);
    if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i;
  }
  flush() { this.g.instanceCount = this.used; if (this.hi < 0) return; for (const a of this.at) { a.clearUpdateRanges(); a.addUpdateRange(this.lo * 4, (this.hi - this.lo + 1) * 4); a.needsUpdate = true; } this.lo = 1e9; this.hi = -1; }
  clear() { for (let i = 0; i < this.max; i++) this.at[0].array[i * 4 + 3] = -1e6; this.used = this.head = 0; this.lo = 0; this.hi = this.max - 1; }
}
Shards.soil = () => 0; Shards.road = () => 99; Shards.rects = []; // основания зданий [x0, x1, z0, z1]
void TANGENT; void L;
