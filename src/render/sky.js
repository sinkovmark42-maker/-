import * as THREE from 'three';
import { loadBitmap } from './textures.js';
// Небо — HDR-снимок (Poly Haven, CC0): верхняя полусфера, яркость до 4, гамма 2.2. Диск солнца рисуется отдельно.
export async function makeSky(renderer, scene) {
  const elev = 47.9 * Math.PI / 180, az = 0.752, dir = new THREE.Vector3(Math.cos(elev) * Math.cos(az), Math.sin(elev), Math.cos(elev) * Math.sin(az));
  const t = new THREE.Texture(await loadBitmap('sky.webp')); t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
  const u0 = 214.19 / 360, mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { uSun: { value: dir }, uEnv: { value: 0 }, tS: { value: t } },
    vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: `precision highp float; varying vec3 vD; uniform vec3 uSun; uniform float uEnv; uniform sampler2D tS;
    vec3 sky(vec2 u){ vec3 c=pow(textureLod(tS,u,0.).rgb,vec3(2.2))*4.; float g=dot(c,vec3(.2126,.7152,.0722)); return mix(vec3(g),c,.86)*1.28; }
    void main(){ vec3 d=normalize(vD); float m=max(0.,dot(d,uSun)), a=atan(d.z,d.x)-${az.toFixed(4)}, el=asin(clamp(d.y,-1.,1.)); vec2 u=vec2(${u0.toFixed(5)}+a/6.2831853,clamp(1.-el/1.5707963,.001,.997));
      vec3 c=sky(u); if(uEnv>.5) c=min(c,vec3(2.2)); else c+=vec3(26.,23.,18.)*smoothstep(.99962,.9999,m)+vec3(1.,.9,.72)*(pow(m,900.)*1.5+pow(m,60.)*.25);
      if(d.y<0.) c=mix(sky(vec2(u.x,.985)),uEnv>.5?vec3(.26,.245,.22):vec3(.20,.22,.19),smoothstep(0.,.07,-d.y)); gl_FragColor=vec4(c,1.); }` });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat); dome.frustumCulled = false; dome.renderOrder = -10;
  const es = new THREE.Scene(); es.add(dome); mat.uniforms.uEnv.value = 1; const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(es, 0, 0.1, 10).texture; mat.uniforms.uEnv.value = 0; scene.add(dome);
  scene.environmentIntensity = 1.55; scene.fog = new THREE.FogExp2(0xb4c3d6, 0.0024);
  const sun = new THREE.DirectionalLight(0xfff0d8, 5); sun.castShadow = true; sun.position.copy(dir).multiplyScalar(140); scene.add(sun, sun.target);
  const S = 78, c = sun.shadow.camera; c.left = c.bottom = -S; c.right = c.top = S; c.near = 20; c.far = 290; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.045;
  // отражения квартала для стёкол и машин: снимок с перекрёстка
  const reflect = (mats, hide, at) => { const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }), cc = new THREE.CubeCamera(.5, 600, rt); cc.position.set(...(at || [0, 5, 0])); hide(false); cc.update(renderer, scene); hide(true); const e = pm.fromCubemap(rt.texture).texture; rt.dispose(); for (const m of mats) { m.envMap = e; m.needsUpdate = true; } return e; };
  // тени следуют за камерой: шаг в целые тексели, чтобы края не дрожали
  const R = new THREE.Matrix4().lookAt(dir, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)), Ri = R.clone().invert(), w = new THREE.Vector3(), follow = (p, fx, fz) => { const step = 2 * S / sun.shadow.mapSize.x * 64; w.set(p.x + fx * 34, 0, p.z + fz * 34).applyMatrix4(Ri); w.x = Math.round(w.x / step) * step; w.y = Math.round(w.y / step) * step; w.z = Math.round(w.z / step) * step; w.applyMatrix4(R); if (Math.abs(w.x - sun.target.position.x) + Math.abs(w.z - sun.target.position.z) < .01) return false; sun.target.position.copy(w); sun.position.copy(dir).multiplyScalar(140).add(w); sun.target.updateMatrixWorld(); sun.updateMatrixWorld(); return true; };
  return { dir, sun, dome, reflect, follow };
}
