// Процедурные PBR-текстуры, нарисованные на GPU в два текстурных массива (альбедо+шероховатость, нормаль+высота).
import * as THREE from 'three';
import { LAYERS } from '../shared/util.js';

export const NOISE = /* glsl */`
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float vn(vec2 p, vec2 per){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); vec2 a=mod(i,per), b=mod(i+1.,per);
  return mix(mix(h21(a),h21(vec2(b.x,a.y)),f.x), mix(h21(vec2(a.x,b.y)),h21(b),f.x), f.y); }
float fbm(vec2 uv, vec2 fr, int oct){ float s=0., a=.5, t=0.; for(int i=0;i<8;i++){ if(i>=oct) break; s+=a*vn(uv*fr,fr); t+=a; a*=.5; fr*=2.; } return s/t; }
vec3 vor(vec2 p, vec2 per){ vec2 i=floor(p), f=fract(p); float d1=9., d2=9., id=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y), c=mod(i+g,per), o=h22(c+7.); vec2 r=g+o-f; float d=dot(r,r); if(d<d1){ d2=d1; d1=d; id=h21(c+3.); } else if(d<d2) d2=d; } return vec3(sqrt(d1), sqrt(d2), id); }
`;
const FS = /* glsl */`
precision highp float; varying vec2 vUv; uniform int L; uniform int MODE; uniform float PX;
${NOISE}
struct S { vec3 c; float r; float h; };
float line(float x, float w){ return smoothstep(0., w, x); }
S mat(vec2 u){
  S s; s.c=vec3(.5); s.r=.8; s.h=.5;
  float n1=fbm(u,vec2(4.),6), n2=fbm(u+.37,vec2(16.),5), n3=fbm(u+.71,vec2(64.),4), n4=vn(u*256.,vec2(256.));
  if(L==0){ float st=fbm(u*vec2(1.,1.),vec2(6.,2.),6); s.c=mix(vec3(.50,.49,.465),vec3(.66,.65,.62),n1*.6+n3*.4)*(.88+.2*st); float pit=smoothstep(.78,.86,vn(u*70.,vec2(70.)))*smoothstep(.45,.7,n2); s.c*=1.-.22*pit; s.h=.6+.12*n3-.22*pit+.05*n1; s.r=.88; }
  else if(L==1){ vec3 v=vor(u*46.,vec2(46.)), w=vor(u*19.+3.,vec2(19.)); float st=smoothstep(.05,.22,v.y-v.x), big=smoothstep(.06,.2,w.y-w.x)*step(.5,w.z);
    vec3 ce=mix(vec3(.47,.46,.44),vec3(.60,.585,.555),n2); vec3 sc=mix(vec3(.40,.37,.34),vec3(.66,.62,.57),fract(v.z*7.3)); s.c=mix(ce,sc,st*step(.45,v.z)*.75); s.c=mix(s.c,mix(vec3(.42,.40,.385),vec3(.68,.64,.58),fract(w.z*13.)),big*.8); s.h=.25*n1+.35*n2+.3*st*step(.45,v.z)+.35*big*(1.-w.x); s.r=.95; }
  else if(L==2){ vec2 g=u*vec2(8.,26.); float row=floor(g.y); g.x+=.5*mod(row,2.); vec2 id=vec2(mod(floor(g.x),8.),row), f=fract(g); vec2 e=min(f,1.-f)*vec2(.25,.0769); float jag=.0016*(n3-.5)*3.; float m=smoothstep(.0035,.0065,min(e.x,e.y)+jag);
    float r=h21(id+11.), r2=h21(id+37.); vec3 bc=mix(vec3(.36,.165,.115),vec3(.52,.27,.19),r); bc=mix(bc,vec3(.25,.13,.105),step(.88,r2)*.55); bc=mix(bc,vec3(.58,.39,.28),step(.9,r)*.4); bc*=.78+.42*n2; bc*=.9+.2*n4; vec3 mo=vec3(.60,.57,.52)*(.75+.4*n3); s.c=mix(mo,bc,m); s.c*=.86+.28*n1; s.h=mix(.25+.12*n3,.62+.18*n3+.08*r,m); s.r=mix(.95,.82,m); }
  else if(L==3){ vec3 v=vor(u*vec2(13.,26.)+n2*.7,vec2(13.,26.)); float mo=step(.7,v.z)*smoothstep(.02,.1,v.y-v.x); vec3 bc=mix(vec3(.50,.19,.115),vec3(.68,.33,.21),n2)*(.75+.5*n3); s.c=mix(bc,vec3(.62,.59,.54)*(.8+.35*n3),mo*.85+.12*n1); s.h=.3*n1+.35*n2+.25*smoothstep(0.,.3,v.y-v.x)+.2*n3; s.r=.96; }
  else if(L==4){ s.c=vec3(.86,.85,.83)*(.93+.1*n1)*(.97+.05*n3); s.h=.5+.08*n2+.1*n3; s.r=.93; }
  else if(L==5){ float g=u.y*14., row=floor(g), f=fract(g); float off=h11(row+3.)*2.; float jx=fract(u.x+off); float jn=1.-smoothstep(.0,.0018,min(jx,1.-jx)); float gr=fbm(vec2(u.x,u.y+row*.31),vec2(3.,90.),4); float gap=smoothstep(0.,.05,f)*(1.-jn); s.c=vec3(.84)*(.80+.28*gr)*(.93+.12*h11(row)); float wear=smoothstep(.62,.8,gr*.6+n2*.5); s.c=mix(s.c,vec3(.52,.44,.36),wear*.45); s.c*=mix(.35,1.,gap); s.h=mix(.05,.45+.4*f+.12*gr,gap); s.r=.72; }
  else if(L==6){ float w=fbm(u,vec2(2.,8.),3)*.12; float gr=fbm(vec2(u.x,u.y+w),vec2(3.,120.),4), ri=sin((u.y*2.+w*3.)*6.2832*9.)*.5+.5; s.c=mix(vec3(.50,.33,.19),vec3(.78,.60,.40),gr*.75+ri*.2); s.c*=.85+.25*n1; s.h=.2+.75*gr; s.r=.85; }
  else if(L==7){ float g=u.y*20., row=floor(g); float x=u.x*2.+h11(row)*2.; float pl=mod(floor(x),2.); vec2 f=vec2(fract(x),fract(g)); float e=min(min(f.x,1.-f.x)*1.,min(f.y,1.-f.y)*.1); float gap=smoothstep(.0,.004,e); float gr=fbm(u+vec2(h11(row+pl*31.),0.),vec2(4.,140.),4); s.c=mix(vec3(.42,.25,.13),vec3(.66,.45,.27),gr*.6+h11(row*3.+pl*17.)*.45)*mix(.4,1.,gap); s.h=.6*gap+.12*gr; s.r=.42+.2*n2; }
  else if(L==8){ float g=u.y*10., row=floor(g), f=fract(g); float x=u.x*10.+.5*mod(row,2.); float cx=mod(floor(x),10.), fx=fract(x); float e=smoothstep(.0,.04,min(fx,1.-fx)); float r=h21(vec2(cx,row)); s.c=mix(vec3(.24,.13,.10),vec3(.42,.23,.17),r)*(.7+.5*n3)*(.8+.3*n1); float sh=smoothstep(0.,.12,f); s.c*=mix(.4,1.,e*sh); s.h=mix(.1,.35+.5*(1.-f)+.1*r,e); s.r=.9; }
  else if(L==9){ vec2 g=u*6., f=fract(g); vec2 id=floor(g); float e=min(min(f.x,1.-f.x),min(f.y,1.-f.y)); float t=smoothstep(.008,.02,e); s.c=mix(vec3(.5,.48,.45),vec3(.80,.78,.74)*(.92+.12*h21(id))*(.92+.14*n1),t); s.h=.3+.4*t; s.r=mix(.9,.32+.15*n2,t); }
  else if(L==10){ vec2 g=u*vec2(10.,20.); float row=floor(g.y); g.x+=.5*mod(row,2.); vec2 id=vec2(mod(floor(g.x),10.),row), f=fract(g); float e=min(min(f.x,1.-f.x)*2.,min(f.y,1.-f.y)); float t=smoothstep(.03,.14,e); float r=h21(id); s.c=mix(vec3(.30,.28,.25),mix(vec3(.50,.49,.475),vec3(.62,.60,.57),r),t)*(.75+.4*n2)*(.88+.22*n1); s.h=.15+.55*t+.12*n3+.1*r; s.r=.92; }
  else if(L==11){ vec3 v=vor(u*110.,vec2(110.)); float a=smoothstep(.0,.35,v.y-v.x); s.c=mix(vec3(.085,.085,.09),mix(vec3(.13,.13,.135),vec3(.30,.29,.28),v.z*v.z),a*.75)*(.75+.5*n1); s.h=.3*n2+.6*a*(.5+.5*v.z); s.r=.88+.1*n1; }
  else if(L==12){ float sc=smoothstep(.8,.86,fbm(u,vec2(40.,8.),4)); s.c=vec3(.88)*(.93+.1*n1); s.c=mix(s.c,vec3(.45),sc*.3); s.h=.5+.05*n2; s.r=.38+.2*n1; }
  else if(L==13){ float e=min(fract(u.x*2.),1.-fract(u.x*2.)); s.c=vec3(.17,.17,.175)*(.7+.5*n1)*(.8+.4*n4); s.c*=mix(.6,1.,smoothstep(.0,.02,e)); s.h=.4+.3*n4+.3*smoothstep(0.,.02,e); s.r=.95; }
  else if(L==14){ float b=fbm(u,vec2(90.,60.),3), c2=fbm(u+.2,vec2(120.,100.),2); s.c=mix(vec3(.10,.16,.045),vec3(.27,.35,.11),b*.7+n1*.4)*(.6+.7*c2); s.c=mix(s.c,vec3(.36,.32,.17),smoothstep(.55,.8,n1)*.45); s.h=b*.9; s.r=1.; }
  else if(L==15){ vec3 v=vor(u*24.+n2,vec2(24.)); s.c=mix(vec3(.17,.115,.075),vec3(.34,.245,.165),n2*.7+v.z*.3)*(.7+.5*n3); s.c=mix(s.c,vec3(.45,.40,.34),step(.86,v.z)*.7); s.h=.4*n1+.35*n2+.3*smoothstep(0.,.3,v.y-v.x); s.r=1.; }
  else if(L==16){ float st=step(.5,fract(u.x*10.)); s.c=vec3(.84)*mix(.9,1.,st)*(.95+.08*n2); s.h=.5+.05*n3; s.r=.9; }
  else if(L==17){ s.c=vec3(1.); s.r=.06; s.h=smoothstep(.2,.8,n1); }
  else if(L==18){ float b=fbm(u,vec2(26.,4.),5), c2=abs(b-.5)*2.; s.c=mix(vec3(.12,.09,.07),vec3(.36,.29,.23),c2+.25*n3); s.h=c2; s.r=1.; }
  else if(L==19){ vec2 f=sin(u*6.2832*150.); s.c=vec3(.85)*(.85+.1*f.x*f.y+.12*n2); s.h=.5+.2*f.x*f.y; s.r=1.; }
  else if(L==20){ float a=fbm(u+.13,vec2(120.),3), b=fbm(u+.5,vec2(230.),2); s.c=vec3(.86,.85,.82)*(.86+.12*n1+.08*a)*(.96+.06*n4); float ck=1.-smoothstep(.0,.012,abs(fbm(u,vec2(5.),6)-.5)); ck*=smoothstep(.55,.7,n1); s.c*=1.-.35*ck; s.h=.3+.45*a+.2*b-.3*ck; s.r=.95; }
  else if(L==21){ vec2 g=u*40., f=fract(g), id=floor(g); float e=min(min(f.x,1.-f.x),min(f.y,1.-f.y)), t=smoothstep(.03,.09,e), r=h21(id); s.c=mix(vec3(.50,.48,.44),vec3(.84,.83,.80)*(.84+.22*r)*(.93+.12*n1),t); float lost=step(.992,h21(id+91.)); s.c=mix(s.c,vec3(.42,.40,.37),lost); s.h=.2+.55*t*(1.-lost)+.06*r; s.r=mix(.92,.34+.2*r,t*(1.-lost)); }
  else if(L==22){ float w=sin(u.x*6.2832*26.)*.5+.5; s.c=vec3(.84)*(.78+.24*w)*(.9+.14*n1); float ru=smoothstep(.62,.8,n2*.7+n1*.3); s.c=mix(s.c,vec3(.42,.24,.14),ru*.55); s.h=w; s.r=mix(.45,.9,ru); }
  return s;
}
void main(){
  S s=mat(vUv);
  if(MODE==0){ gl_FragColor=vec4(sqrt(clamp(s.c,0.,1.)), s.r); return; }
  float e=PX, hx=mat(vUv+vec2(e,0.)).h, hy=mat(vUv+vec2(0.,e)).h;
  float k=2.2*(1./512.)/e*.6; if(L==1||L==3||L==15) k*=1.7; if(L==12||L==9||L==7) k*=.5; if(L==22) k*=2.2; if(L==20) k*=.8; if(L==17) k=0.;
  vec3 n=normalize(vec3((s.h-hx)*k,(s.h-hy)*k,.35));
  gl_FragColor=vec4(n*.5+.5, s.h);
}`;

export function makeTextures(renderer, size = 512) {
  const opt = { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, colorSpace: THREE.NoColorSpace };
  const mk = () => { const t = new THREE.WebGLArrayRenderTarget(size, size, LAYERS, opt); t.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t; };
  const A = mk(), N = mk();
  const mat = new THREE.ShaderMaterial({ uniforms: { L: { value: 0 }, MODE: { value: 0 }, PX: { value: 1 / size } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: FS, depthTest: false, depthWrite: false });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), sc = new THREE.Scene(), cam = new THREE.Camera(); q.frustumCulled = false; sc.add(q);
  for (let m = 0; m < 2; m++) { const rt = m ? N : A; mat.uniforms.MODE.value = m; for (let l = 0; l < LAYERS; l++) { if (PHOTO.includes(l)) continue; // эти слои займут фотографии
    mat.uniforms.L.value = l; renderer.setRenderTarget(rt, l); renderer.render(sc, cam); } }
  renderer.setRenderTarget(null); mat.dispose();
  return { albedo: A.texture, normal: N.texture, photos: (onStep) => photos(renderer, A, N, size, onStep) };
}

// Фотоматериалы (Poly Haven, CC0) поверх процедурных слоёв. Лист NN_n: nx | ny сверху, шероховатость | высота снизу.
const PHOTO = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29];
export async function loadBitmap(url, o = {}) { const r = await fetch(new URL('../../assets/' + url, import.meta.url)); if (!r.ok) throw new Error('не загрузился ' + url); return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', ...o }); }
async function photos(renderer, A, N, size, onStep) {
  const mat = new THREE.ShaderMaterial({ uniforms: { tC: { value: null }, tN: { value: null }, MODE: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', depthTest: false, depthWrite: false,
    fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D tC, tN; uniform int MODE;
      vec2 at(vec2 u, vec2 o, float w){ float e=1.5/2048.; u=clamp(vec2(u.x,1.-u.y)*vec2(w/2048.,w/1536.),vec2(e),vec2(w/2048.-e,w/1536.-e)); return o+u; }
      void main(){ float r=texture2D(tN,at(vUv,vec2(0.,1024./1536.),512.)).r, h=texture2D(tN,at(vUv,vec2(.25,1024./1536.),512.)).r;
        if(MODE==0){ vec3 c=texture2D(tC,vec2(vUv.x,1.-vUv.y)).rgb; gl_FragColor=vec4(pow(c,vec3(1.1)),r); return; }
        vec2 n=vec2(texture2D(tN,at(vUv,vec2(0.),1024.)).r,texture2D(tN,at(vUv,vec2(.5,0.),1024.)).r)*2.-1.; float z=sqrt(max(.05,1.-dot(n,n))); gl_FragColor=vec4(vec3(n,z)*.5+.5,h); }` });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), sc = new THREE.Scene(), cam = new THREE.Camera(); q.frustumCulled = false; sc.add(q);
  const tx = (b) => { const t = new THREE.Texture(b); t.flipY = false; t.generateMipmaps = size < 1024; t.minFilter = size < 1024 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; return t; };
  A.texture.generateMipmaps = N.texture.generateMipmaps = false; let done = 0;
  const one = async (l) => {
    const n = String(l).padStart(2, '0'), [c, m] = await Promise.all([loadBitmap(`tex/${n}_c.webp`), loadBitmap(`tex/${n}_n.webp`)]), tc = tx(c), tn = tx(m);
    mat.uniforms.tC.value = tc; mat.uniforms.tN.value = tn;
    for (let k = 0; k < 2; k++) { mat.uniforms.MODE.value = k; renderer.setRenderTarget(k ? N : A, l); renderer.render(sc, cam); }
    renderer.setRenderTarget(null); tc.dispose(); tn.dispose(); c.close(); m.close(); onStep?.(++done / PHOTO.length);
  };
  const Q = [...PHOTO]; await Promise.all(Array.from({ length: 4 }, async () => { while (Q.length) await one(Q.shift()); }));
  // пирамида уменьшенных копий — один раз, когда готовы все слои
  const gl = renderer.getContext(); for (const t of [A, N]) { t.texture.generateMipmaps = true; renderer.initTexture(t.texture); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(t.texture).__webglTexture); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); } renderer.resetState(); mat.dispose();
}

// Атлас клубов дыма 4x4: rg — нормаль, b — плотность, a — рваность для «выгорания»
export function makePuffs(renderer, size = 1024) {
  const rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true });
  const mat = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: `precision highp float; varying vec2 vUv; ${NOISE}
    float dn(vec2 p, float s){ float r=length(p); vec2 w=vec2(fbm(p*.5+s*3.1+10.,vec2(8.),4),fbm(p*.5+s*5.7+20.,vec2(8.),4))-.5; float a=0.,am=.55; vec2 q=p*1.5+w*1.3+s*17.; for(int i=0;i<5;i++){ vec3 v=vor(q+64.,vec2(999.)); a+=am*(1.-min(1.,v.x*1.05)); q=q*2.03+3.7; am*=.52; }
      return clamp((a*1.55-.12)*smoothstep(1.,.25,r+ (w.x)*.45),0.,1.); }
    void main(){ vec2 g=vUv*4., id=floor(g), p=fract(g)*2.-1.; float s=id.x+id.y*4.+1.; float e=.035, d=dn(p,s), dx=dn(p+vec2(e,0.),s)-d, dy=dn(p+vec2(0.,e),s)-d; float r=length(p);
      vec2 n=p*.8-vec2(dx,dy)*2.6; gl_FragColor=vec4(clamp(n*.5+.5,0.,1.), d*smoothstep(1.,.8,r), fbm(p*.5+s*2.3+5.,vec2(16.),5)); }` });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), sc = new THREE.Scene(); q.frustumCulled = false; sc.add(q);
  renderer.setRenderTarget(rt); renderer.render(sc, new THREE.Camera()); renderer.setRenderTarget(null); mat.dispose();
  return rt.texture;
}
