// Свой конвейер: HDR-сцена → SSAO (½) → частицы (½, мягкие) → bloom → тонмаппинг, виньетка, FXAA.
import * as THREE from 'three';
const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const mk = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
export class Post {
  constructor(r) {
    this.r = r; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.q.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(this.q);
    const v = (x) => ({ value: x });
    this.ao = mk(`varying vec2 vUv; uniform sampler2D tD; uniform mat4 uPI; uniform vec2 uPx; uniform vec2 uNF; uniform float uP11; 
      vec3 vp(vec2 uv){ float d=texture2D(tD,uv).r; vec4 c=uPI*vec4(vec3(uv,d)*2.-1.,1.); return c.xyz/c.w; }
      void main(){ vec3 p=vp(vUv); if(-p.z>120.){ gl_FragColor=vec4(1.); return; } vec3 l=p-vp(vUv-vec2(uPx.x,0.)), r=vp(vUv+vec2(uPx.x,0.))-p, d=p-vp(vUv-vec2(0.,uPx.y)), u=vp(vUv+vec2(0.,uPx.y))-p;
        vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(d.z)<abs(u.z)?d:u)); float ig=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); float R=.95, rs=min(.22,R*uP11*.5/-p.z), o=0.;
        for(int i=0;i<12;i++){ float a=(float(i)+ig)*2.39996, t=sqrt((float(i)+.5)/12.); vec3 s=vp(vUv+vec2(cos(a),sin(a))*vec2(uPx.x/uPx.y,1.)*rs*t)-p; float dd=dot(s,s), h=dot(s,n)/sqrt(dd+1e-4); o+=max(0.,h-.12-.004*-p.z)*clamp(1.-dd/(R*R*1.6),0.,1.); }
        gl_FragColor=vec4(pow(clamp(1.-o/12.*2.3,0.,1.),1.35)); }`, { tD: v(null), uPI: v(new THREE.Matrix4()), uPx: v(new THREE.Vector2()), uNF: v(new THREE.Vector2()), uP11: v(1) });
    this.blur = mk(`varying vec2 vUv; uniform sampler2D tA,tD; uniform vec2 uD; uniform vec2 uNF; float lz(float d){ return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); }
      void main(){ float z=lz(texture2D(tD,vUv).r), s=0., w=0.; for(int i=-3;i<=3;i++){ vec2 u=vUv+uD*float(i); float k=exp(-float(i*i)*.16)*max(0.,1.-abs(lz(texture2D(tD,u).r)-z)*3./(1.+z*.08)); s+=texture2D(tA,u).r*k; w+=k; } gl_FragColor=vec4(w>0.?s/w:1.); }`, { tA: v(null), tD: v(null), uD: v(new THREE.Vector2()), uNF: v(new THREE.Vector2()) });
    this.comb = mk(`varying vec2 vUv; uniform sampler2D tC,tA,tP; uniform float uAO; void main(){ vec4 c=texture2D(tC,vUv); float a=mix(1.,texture2D(tA,vUv).r,uAO); vec4 p=texture2D(tP,vUv); float l=dot(c.rgb,vec3(.3)); c.rgb*=mix(a,1.,smoothstep(1.2,4.,l)); gl_FragColor=vec4(min(c.rgb*(1.-p.a)+p.rgb,vec3(60.)),1.); }`, { tC: v(null), tA: v(null), tP: v(null), uAO: v(1) });
    this.down = mk(`varying vec2 vUv; uniform sampler2D tC; uniform vec2 uPx; uniform float uT; vec3 s(vec2 o){ return texture2D(tC,vUv+o*uPx).rgb; } void main(){ vec3 c=s(vec2(0.))*.25+(s(vec2(1.,1.))+s(vec2(-1.,1.))+s(vec2(1.,-1.))+s(vec2(-1.,-1.)))*.125+(s(vec2(2.,0.))+s(vec2(-2.,0.))+s(vec2(0.,2.))+s(vec2(0.,-2.)))*.0625; if(uT>0.){ float l=max(c.r,max(c.g,c.b)); c*=max(0.,l-uT)/max(l,1e-4); c/=1.+l*.03; } gl_FragColor=vec4(c,1.); }`, { tC: v(null), uPx: v(new THREE.Vector2()), uT: v(0) });
    this.up = mk(`varying vec2 vUv; uniform sampler2D tC,tB; uniform vec2 uPx; void main(){ vec3 c=vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) c+=texture2D(tC,vUv+vec2(x,y)*uPx).rgb*(x==0?2.:1.)*(y==0?2.:1.)/16.; gl_FragColor=vec4(c*.85+texture2D(tB,vUv).rgb,1.); }`, { tC: v(null), tB: v(null), uPx: v(new THREE.Vector2()) });
    this.fin = mk(`varying vec2 vUv; uniform sampler2D tC,tB; uniform float uExp,uSlow,uTime; uniform vec2 uPx;
      vec3 aces(vec3 v){ v=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*v; vec3 a=v*(v+.0245786)-.000090537, b=v*(.983729*v+.4329510)+.238081; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.); }
      void main(){ vec2 u=vUv;
        vec2 cv=vUv-.5; float ca=uSlow*.0022*dot(cv,cv)*4.; vec3 c=vec3(texture2D(tC,u+cv*ca).r,texture2D(tC,u).g,texture2D(tC,u-cv*ca).b); c+=texture2D(tB,u).rgb*.055; c*=uExp; c=aces(c);
        float g=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(g),c,mix(1.04,.72,uSlow)); c=mix(c,c*vec3(.93,1.,1.08),uSlow*.6); c*=1.-dot(cv,cv)*mix(.28,.8,uSlow); c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c)); c+=(fract(sin(dot(gl_FragCoord.xy+uTime,vec2(12.9898,78.233)))*43758.5)-.5)*.014; gl_FragColor=vec4(c,dot(c,vec3(.299,.587,.114))); }`,
      { tC: v(null), tB: v(null), uExp: v(1.12), uSlow: v(0), uTime: v(0), uPx: v(new THREE.Vector2()) });
    this.fxaa = mk(`varying vec2 vUv; uniform sampler2D tC; uniform vec2 uPx; void main(){ vec4 m=texture2D(tC,vUv); float a=texture2D(tC,vUv+vec2(-.5,-.5)*uPx).a,b=texture2D(tC,vUv+vec2(.5,-.5)*uPx).a,c=texture2D(tC,vUv+vec2(-.5,.5)*uPx).a,d=texture2D(tC,vUv+vec2(.5,.5)*uPx).a; float lo=min(m.a,min(min(a,b),min(c,d))),hi=max(m.a,max(max(a,b),max(c,d))); if(hi-lo<max(.03,hi*.1)){ gl_FragColor=vec4(m.rgb,1.); return; }
      vec2 D=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); float r=max((a+b+c+d)*.03125,.0078125); D=clamp(D/(min(abs(D.x),abs(D.y))+r),-8.,8.)*uPx; vec3 A=.5*(texture2D(tC,vUv+D*(1./3.-.5)).rgb+texture2D(tC,vUv+D*(2./3.-.5)).rgb); vec4 B1=texture2D(tC,vUv-D*.5),B2=texture2D(tC,vUv+D*.5); vec3 B=A*.5+.25*(B1.rgb+B2.rgb); float lb=dot(B,vec3(.299,.587,.114)); gl_FragColor=vec4(lb<lo||lb>hi?A:B,1.); }`, { tC: v(null), uPx: v(new THREE.Vector2()) });
    this.slow = 0; this.o = { ao: true, bloom: true, msaa: 0, fxaa: true, pscale: 0.5 };
  }
  setSize(w, h, o) {
    Object.assign(this.o, o); for (const t of this.rts || []) t.dispose(); this.w = w; this.h = h; const O = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    const rt = (a, b, x = {}) => { const t = new THREE.WebGLRenderTarget(Math.max(1, Math.floor(a)), Math.max(1, Math.floor(b)), { ...O, ...x }); this.rts.push(t); return t; }; this.rts = [];
    const dt = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); this.scene = rt(w, h, { depthBuffer: true, depthTexture: dt, samples: this.o.msaa }); this.hdr = rt(w, h); this.ao1 = rt(w / 2, h / 2, { type: THREE.UnsignedByteType }); this.ao2 = rt(w / 2, h / 2, { type: THREE.UnsignedByteType });
    this.part = rt(w * this.o.pscale, h * this.o.pscale); this.ldr = rt(w, h, { type: THREE.UnsignedByteType }); this.mips = []; let a = w / 2, b = h / 2; for (let i = 0; i < 6 && b > 8; i++) { this.mips.push([rt(a, b), rt(a, b)]); a /= 2; b /= 2; }
    this.empty ||= rt(1, 1);
  }
  pass(m, t) { this.q.material = m; this.r.setRenderTarget(t); this.r.render(this.sc, this.cam); }
  render(scene, cam, pscene, P, dt, time) {
    const r = this.r, nf = [cam.near, cam.far]; r.info.reset();
    r.setRenderTarget(this.scene); r.setClearColor(0, 1); r.clear(); r.render(scene, cam); this.info = { calls: r.info.render.calls, tris: r.info.render.triangles };
    const D = this.scene.depthTexture; P.u.tDepth.value = D; P.u.uRes.value.set(this.part.width, this.part.height); P.u.uNF.value.set(...nf); P.u.uPx.value = 0.9 / (cam.projectionMatrix.elements[5] * this.part.height);
    r.setRenderTarget(this.part); r.setClearColor(0, 0); r.clear(); r.render(pscene, cam);
    if (this.o.ao) { const u = this.ao.uniforms; u.tD.value = D; u.uPI.value.copy(cam.projectionMatrixInverse); u.uPx.value.set(1 / this.w, 1 / this.h); u.uP11.value = cam.projectionMatrix.elements[5]; this.pass(this.ao, this.ao1);
      const b = this.blur.uniforms; b.tD.value = D; b.uNF.value.set(...nf); b.tA.value = this.ao1.texture; b.uD.value.set(2 / this.w, 0); this.pass(this.blur, this.ao2); b.tA.value = this.ao2.texture; b.uD.value.set(0, 2 / this.h); this.pass(this.blur, this.ao1); }
    const c = this.comb.uniforms; c.tC.value = this.scene.texture; c.tA.value = this.ao1.texture; c.tP.value = this.part.texture; c.uAO.value = this.o.ao ? 1 : 0; this.pass(this.comb, this.hdr);
    if (this.o.bloom) { let src = this.hdr; const d = this.down.uniforms; this.mips.forEach((m, i) => { d.tC.value = src.texture; d.uPx.value.set(1 / src.width, 1 / src.height); d.uT.value = i ? 0 : 1.6; this.pass(this.down, m[0]); src = m[0]; });
      for (let i = this.mips.length - 2; i >= 0; i--) { const u = this.up.uniforms, s = i === this.mips.length - 2 ? this.mips[i + 1][0] : this.mips[i + 1][1]; u.tC.value = s.texture; u.tB.value = this.mips[i][0].texture; u.uPx.value.set(1 / s.width, 1 / s.height); this.pass(this.up, this.mips[i][1]); } }
    const f = this.fin.uniforms; f.tC.value = this.hdr.texture; f.tB.value = this.o.bloom ? this.mips[0][1].texture : this.empty.texture; f.uSlow.value = this.slow; f.uTime.value = time % 10;
    if (this.o.fxaa) { this.pass(this.fin, this.ldr); this.fxaa.uniforms.tC.value = this.ldr.texture; this.fxaa.uniforms.uPx.value.set(1 / this.w, 1 / this.h); this.pass(this.fxaa, null); } else this.pass(this.fin, null);
  }
}
