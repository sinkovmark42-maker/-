// Кровь на стенах, полу и обломках: прямоугольники с картой толщины (assets/blood.webp). Лужи и потёки растут порогом по толщине, свежая кровь блестит, со временем сохнет.
import * as THREE from 'three';
import { XF_GLSL } from './chunks.js';
export class Blood {
  constructor(scene, xf, uT, bmp, max = 6000) {
    this.max = max; this.i = 0; this.by = new Map(); this.uT = uT; const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = ['aP', 'aN', 'aD', 'aI'].map((n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); this.lo = 1e9; this.hi = -1;
    const t = new THREE.Texture(bmp); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; t.needsUpdate = true; const m = this.mat = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, side: THREE.DoubleSide, envMapIntensity: 1.25 });
    m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, xf.u, { tBl: { value: t }, uT });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${XF_GLSL}\nattribute vec4 aP,aN,aD,aI; uniform float uT; varying vec2 vQ; varying vec4 vJ; varying vec3 vDu,vDv;`)
        .replace('#include <beginnormal_vertex>', 'vec3 dn=normalize(aN.xyz), dv=aD.xyz-dn*dot(aD.xyz,dn); dv=dot(dv,dv)>1e-8?normalize(dv):normalize(cross(dn,vec3(.3,.1,.9))); vec3 du=cross(dv,dn); vec3 objectNormal=dn; vec3 wu=du, wv=dv; if(aI.x>=0.){ fetchXf(aI.x); objectNormal=qrot(gXq,dn); wu=qrot(gXq,du); wv=qrot(gXq,dv); } vDu=normalize((viewMatrix*vec4(wu,0.)).xyz); vDv=normalize((viewMatrix*vec4(wv,0.)).xyz);')
        .replace('#include <begin_vertex>', 'float age=uT-aI.z; vec3 transformed=aP.xyz+(du*position.x+dv*position.y*aN.w)*aP.w+dn*(.0025+aD.w*.0015); if(aI.x>=0.) transformed=qrot(gXq,transformed*gXp.w)+gXp.xyz; if(aP.w<=0.||age<0.) transformed=vec3(0.,-99.,0.); vQ=position.xy; vJ=vec4(aI.y,age,aI.w,aD.w);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D tBl; varying vec2 vQ; varying vec4 vJ; varying vec3 vDu,vDv; float gT, gTh; vec2 gUv; vec2 cell(vec2 q){ float ti=floor(vJ.x+.5); return (vec2(mod(ti,4.),floor(ti/4.))+clamp(q,-1.,1.)*.496+.5)/4.; } float hb(vec2 q){ return smoothstep(gTh,gTh+.3,texture2D(tBl,cell(q)).r); }`)
        .replace('#include <map_fragment>', `gTh=.05; if(vJ.z>0.){ float u=vJ.x>14.5?1.-exp(-vJ.y*vJ.z)*(1.-.0):1.-exp(-vJ.y*vJ.z); gTh=mix(.98,.06,u); }
          float h=texture2D(tBl,cell(vQ)).r, aw=max(.035,fwidth(h)*1.1), a=smoothstep(gTh,gTh+aw,h); if(a<.02) discard; gT=clamp((h-gTh)*1.7,0.,1.); float dry=smoothstep(35.,170.,vJ.y);
          vec3 bc=mix(vec3(.105,.0034,.0024),vec3(.040,.0011,.0009),smoothstep(.0,.38,gT)); bc=mix(bc,bc*vec3(.52,.75,.7)+vec3(.012,.004,.002),dry*(1.-.5*gT)); diffuseColor=vec4(bc,a*mix(.80,.985,smoothstep(0.,.35,gT))); float gR=mix(mix(.24,.13,gT),mix(.62,.34,gT),dry);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;')
        .replace('#include <normal_fragment_maps>', 'float e=.022; float hx=hb(vQ+vec2(e,0.))-hb(vQ-vec2(e,0.)), hy=hb(vQ+vec2(0.,e))-hb(vQ-vec2(0.,e)); normal=normalize(normal-(normalize(vDu)*hx+normalize(vDv)*hy)*.85);'); }; m.customProgramCacheKey = () => 'blood2';
    this.mesh = new THREE.Mesh(g, m); this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; scene.add(this.mesh);
  }
  add(e) {
    const i = this.i; this.i = (i + 1) % this.max; this.off(i); const [P, N, D, I] = this.at.map((a) => a.array), o = i * 4; P.set([...e.r, e.s], o); N.set([...e.n, e.a || 1], o); D.set([...e.d, Math.random()], o); I.set([e.id, e.k, this.uT.value + (e.dl || 0), e.g || 0], o);
    if (e.id >= 0) { let s = this.by.get(e.id); if (!s) this.by.set(e.id, s = new Set()); s.add(i); } this.g.instanceCount = Math.max(this.g.instanceCount, i + 1); this.touch(i);
  }
  touch(i) { if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i; }
  off(i) { const id = this.at[3].array[i * 4]; if (id >= 0) { const s = this.by.get(id); if (s) { s.delete(i); if (!s.size) this.by.delete(id); } } this.at[0].array[i * 4 + 3] = 0; }
  remove(id) { const s = this.by.get(id); if (!s) return; for (const i of s) { this.at[0].array[i * 4 + 3] = 0; this.touch(i); } this.by.delete(id); }
  clear() { this.by.clear(); this.at[0].array.fill(0); this.at[3].array.fill(0); this.i = 0; this.g.instanceCount = 0; this.lo = 0; this.hi = this.max - 1; }
  flush() { if (this.hi < 0) return; for (const a of this.at) { a.clearUpdateRanges(); a.addUpdateRange(this.lo * 4, (this.hi - this.lo + 1) * 4); a.needsUpdate = true; } this.lo = 1e9; this.hi = -1; }
}
