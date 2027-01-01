// v0.16 anime-summer look (visual overhaul part 1): quality tiers, the clear-day colour grade, desktop bloom + god rays +
// sunburst/flare, a cheap DOM sun glow for phones, drifting pollen/petals, white seabird flocks (boids) and falls/ridge mist.
// Everything is built in code. three r171 is vendored without its WebGPU build, so this is the WebGL path (WebGPU: next step).
import * as THREE from 'three';

export const TIER_KEY = 'napali-rpg:tier';
export const TIER_NAMES = ['low', 'mid', 'high'];
// geo: which geometry budget the world builders use ('low' = the phone budget, 31 calls / 97k tris)
export const TIERS = {
  low: { geo: 'low', dpr: 1.5, aa: false, post: false, glow: true, pollen: 90, pollenBox: 22, flock: 12, mist: 10, fov: 72 },
  mid: { geo: 'high', dpr: 1.5, aa: true, post: false, glow: true, pollen: 220, pollenBox: 30, flock: 24, mist: 18, fov: 68 },
  high: { geo: 'high', dpr: 2, aa: false, post: true, glow: false, pollen: 380, pollenBox: 34, flock: 30, mist: 24, fov: 68 },
};
// auto pick: touch / narrow / <= 4 cores -> low; small laptops and 5-6 cores -> mid; otherwise high.
// Override: ?quality=low|mid|high, or a saved choice (the title screen's Graphics button) in localStorage.
export function pickTier(params, env) {
  const q = params.get('quality');
  if (TIER_NAMES.includes(q)) return { tier: q, auto: false, why: 'url' };
  let saved = null; try { saved = localStorage.getItem(TIER_KEY); } catch (e) { /* storage blocked */ }
  if (TIER_NAMES.includes(saved)) return { tier: saved, auto: false, why: 'saved' };
  if (env.coarse || env.narrow || env.cores <= 4) return { tier: 'low', auto: true, why: env.coarse ? 'touch' : env.narrow ? 'narrow' : 'cores' };
  if (env.cores <= 6 || env.width < 1100) return { tier: 'mid', auto: true, why: env.cores <= 6 ? 'cores' : 'width' };
  return { tier: 'high', auto: true, why: 'desktop' };
}
export function saveTier(t) { try { if (TIER_NAMES.includes(t)) localStorage.setItem(TIER_KEY, t); else localStorage.removeItem(TIER_KEY); } catch (e) { /* ignore */ } }

// ---------- colour grade (applied at the end of every world material; no extra pass, so it is free on phones) ----------
// uGrade: x saturation, y contrast, z emerald shift (yellow-greens -> emerald), w amount (1 clear day, 0 night / storm = moody)
export const LOOK = { uGrade: { value: new THREE.Vector4(1.32, 1.08, 0.85, 1) }, uLookRT: { value: 0 }, uWind: { value: 1 } };
export const GRADE_DAY = [1.32, 1.08, 0.85];
const GRADE_GLSL = 'uniform vec4 uGrade; uniform float uLookRT;\n' +
  'vec3 lookGrade(vec3 c){ float w = uGrade.w; if (w < 0.002) return c;\n' +
  '  float gm = clamp((c.g - max(c.r, c.b)) * 3.0, 0.0, 1.0) * uGrade.z * w;\n' +
  '  c = mix(c, vec3(c.r * 0.40, c.g * 0.74, c.b * 0.8 + c.g * 0.2), gm);\n' +
  '  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));\n' +
  '  c = mix(vec3(l), c, 1.0 + (uGrade.x - 1.0) * w);\n' +
  '  c = mix(c, (c - 0.5) * uGrade.y + 0.5, w);\n' +
  '  c += w * (vec3(-0.012, 0.0, 0.035) * (1.0 - smoothstep(0.0, 0.5, l)) + vec3(0.025, 0.015, -0.02) * smoothstep(0.62, 1.0, l));\n' +
  '  return max(c, 0.0); }\n';
// m.userData.noGrade: keep the material's own colours (the cel-shaded hero and dog) but still encode it for the post target
export function hookMaterial(m) {
  if (!m || m.userData.look || m.userData.noLook) return false;
  m.userData.look = true;
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey, builtin = !m.isShaderMaterial, grade = !m.userData.noGrade;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(m, sh, r);
    sh.uniforms.uGrade = LOOK.uGrade; sh.uniforms.uLookRT = LOOK.uLookRT;
    let f = GRADE_GLSL + sh.fragmentShader;
    // rendering into the desktop post target: built-in materials come out linear there, so encode them the same way as on screen
    if (builtin) f = f.replace('#include <colorspace_fragment>', '#include <colorspace_fragment>\n if (uLookRT > 0.5) gl_FragColor = sRGBTransferOETF(gl_FragColor);');
    const i = f.lastIndexOf('}');
    sh.fragmentShader = grade ? f.slice(0, i) + '\n gl_FragColor.rgb = lookGrade(gl_FragColor.rgb);\n' + f.slice(i) : f;
  };
  m.customProgramCacheKey = () => (prevKey ? prevKey.call(m) : '') + (grade ? '|look' : '|lookN');
  m.needsUpdate = true;
  return true;
}
export function hookScene(scene, skip = new Set()) {
  let n = 0;
  scene.traverse((o) => { if (skip.has(o) || !o.material) return; for (const m of (Array.isArray(o.material) ? o.material : [o.material])) if (hookMaterial(m)) n++; });
  return n;
}

// ---------- fullscreen helpers ----------
const FS_V = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
function fsMat(frag, uniforms) { return new THREE.ShaderMaterial({ vertexShader: FS_V, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false }); }

// ---------- desktop post: bloom on bright whites, god rays through the canopy, sunburst + lens flare ----------
export class Post {
  constructor(renderer) {
    this.r = renderer; this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false;
    this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const rt = (s) => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, ...s });
    this.main = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.a = rt(); this.b = rt(); this.c = rt(); this.d = rt(); this.g = rt();
    this.bright = fsMat('uniform sampler2D t; uniform vec2 px; uniform float thr; varying vec2 vUv;\n' +
      'vec3 s(vec2 o){ vec3 c = texture2D(t, vUv + o * px).rgb; float l = max(c.r, max(c.g, c.b)); return c * smoothstep(thr, thr + 0.22, l); }\n' +
      'void main(){ gl_FragColor = vec4((s(vec2(-1.0,-1.0)) + s(vec2(1.0,-1.0)) + s(vec2(-1.0,1.0)) + s(vec2(1.0,1.0))) * 0.25, 1.0); }',
    { t: { value: null }, px: { value: new THREE.Vector2() }, thr: { value: 0.86 } });
    this.down = fsMat('uniform sampler2D t; uniform vec2 px; varying vec2 vUv; void main(){ gl_FragColor = (texture2D(t, vUv + vec2(-px.x,-px.y)) + texture2D(t, vUv + vec2(px.x,-px.y)) + texture2D(t, vUv + vec2(-px.x,px.y)) + texture2D(t, vUv + px)) * 0.25; }',
      { t: { value: null }, px: { value: new THREE.Vector2() } });
    this.blur = fsMat('uniform sampler2D t; uniform vec2 dir; varying vec2 vUv;\n' +
      'void main(){ vec4 c = texture2D(t, vUv) * 0.2270; c += (texture2D(t, vUv + dir * 1.3846) + texture2D(t, vUv - dir * 1.3846)) * 0.3162; c += (texture2D(t, vUv + dir * 3.2308) + texture2D(t, vUv - dir * 3.2308)) * 0.0703; gl_FragColor = c; }',
    { t: { value: null }, dir: { value: new THREE.Vector2() } });
    // god rays: radial blur of the bright sky seen through gaps, toward the sun's screen position
    this.rays = fsMat('uniform sampler2D t; uniform vec2 sun; uniform float amt; varying vec2 vUv;\n' +
      'void main(){ vec2 d = (vUv - sun) * (1.0 / 40.0) * 0.9; vec2 p = vUv; float w = 1.0; vec3 c = vec3(0.0);\n' +
      '  for (int i = 0; i < 40; i++){ p -= d; vec3 s = texture2D(t, clamp(p, 0.001, 0.999)).rgb; c += s * w; w *= 0.955; }\n' +
      '  gl_FragColor = vec4(c * amt / 14.0, 1.0); }',
    { t: { value: null }, sun: { value: new THREE.Vector2() }, amt: { value: 0 } });
    this.comp = fsMat('uniform sampler2D tMain, tB1, tB2, tRays; uniform vec2 sun; uniform float sunOn, bloomK, aspect, t; varying vec2 vUv;\n' +
      'float disc(vec2 p, vec2 c, float r, float s){ return 1.0 - smoothstep(r * (1.0 - s), r, length((p - c) * vec2(aspect, 1.0))); }\n' +
      'void main(){ vec3 c = texture2D(tMain, vUv).rgb;\n' +
      '  c += texture2D(tB1, vUv).rgb * 0.52 * bloomK + texture2D(tB2, vUv).rgb * 0.74 * bloomK; // v0.16: a touch stronger\n' +
      '  c += texture2D(tRays, vUv).rgb * vec3(1.0, 0.96, 0.85);\n' +
      '  if (sunOn > 0.001) {\n' +
      '    vec3 sb = texture2D(tB2, sun).rgb; float vis = clamp(max(sb.r, max(sb.g, sb.b)) * 1.6, 0.0, 1.0) * sunOn;\n' +
      '    vec2 dv = (vUv - sun) * vec2(aspect, 1.0); float r = length(dv), a = atan(dv.y, dv.x);\n' +
      '    float burst = pow(abs(sin(a * 7.0 + 0.4)), 16.0) * 0.5 + pow(abs(sin(a * 11.0 + 1.3)), 24.0) * 0.35;\n' +
      '    c += vec3(1.0, 0.97, 0.88) * (burst * exp(-r * 5.0) * 0.9 + exp(-r * 14.0) * 0.55 + exp(-r * 3.0) * 0.10) * vis;\n' +
      '    vec2 ax = vec2(0.5) - sun;\n' +
      '    c += vec3(0.55, 0.85, 1.0) * disc(vUv, sun + ax * 0.7, 0.035, 0.6) * 0.10 * vis;\n' +
      '    c += vec3(1.0, 0.8, 0.55) * disc(vUv, sun + ax * 1.25, 0.06, 0.35) * 0.08 * vis;\n' +
      '    c += vec3(0.6, 1.0, 0.75) * disc(vUv, sun + ax * 1.6, 0.025, 0.7) * 0.12 * vis;\n' +
      '    c += vec3(0.75, 0.7, 1.0) * disc(vUv, sun + ax * 2.0, 0.11, 0.15) * 0.05 * vis;\n' +
      '    float ring = smoothstep(0.02, 0.0, abs(r - 0.32)) * 0.05; c += vec3(0.8, 0.9, 1.0) * ring * vis; }\n' +
      '  gl_FragColor = vec4(c, 1.0); }',
    { tMain: { value: null }, tB1: { value: null }, tB2: { value: null }, tRays: { value: null }, sun: { value: new THREE.Vector2() }, sunOn: { value: 0 }, bloomK: { value: 1 }, aspect: { value: 1 }, t: { value: 0 } });
    this.w = 0; this.h = 0; this.calls = 0;
  }
  setSize(w, h) {
    if (w === this.w && h === this.h) return; this.w = w; this.h = h;
    const q = (k) => [Math.max(1, Math.round(w / k)), Math.max(1, Math.round(h / k))];
    this.main.setSize(w, h); this.a.setSize(...q(4)); this.b.setSize(...q(4)); this.c.setSize(...q(8)); this.d.setSize(...q(8)); this.g.setSize(...q(4));
  }
  pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.qs, this.qc); }
  // o: { sun: Vector2 uv (0..1) or null, sunOn 0..1, rays 0..1, bloom 0..1 }
  render(scene, camera, o) {
    const r = this.r, s = r.getDrawingBufferSize(_v2); this.setSize(s.x, s.y);
    LOOK.uLookRT.value = 1; r.setRenderTarget(this.main); r.clear(); r.render(scene, camera); LOOK.uLookRT.value = 0;
    const B = this.bright.uniforms; B.t.value = this.main.texture; B.px.value.set(1 / s.x, 1 / s.y); this.pass(this.bright, this.a);
    const bl = (src, dst, tmp) => { const U = this.blur.uniforms; U.t.value = src.texture; U.dir.value.set(1 / src.width, 0); this.pass(this.blur, tmp); U.t.value = tmp.texture; U.dir.value.set(0, 1 / src.height); this.pass(this.blur, dst); };
    bl(this.a, this.a, this.b);
    const D = this.down.uniforms; D.t.value = this.a.texture; D.px.value.set(1 / this.a.width, 1 / this.a.height); this.pass(this.down, this.c);
    bl(this.c, this.c, this.d); bl(this.c, this.c, this.d);
    const C = this.comp.uniforms; let rays = false;
    if (o.sun && o.rays > 0.01) { const R = this.rays.uniforms; R.t.value = this.a.texture; R.sun.value.copy(o.sun); R.amt.value = o.rays; this.pass(this.rays, this.g); rays = true; }
    C.tMain.value = this.main.texture; C.tB1.value = this.a.texture; C.tB2.value = this.c.texture; C.tRays.value = rays ? this.g.texture : BLACK;
    C.sun.value.copy(o.sun || _zero); C.sunOn.value = o.sun ? o.sunOn : 0; C.bloomK.value = o.bloom; C.aspect.value = s.x / s.y;
    this.pass(this.comp, null);
  }
}
const _v2 = new THREE.Vector2(), _zero = new THREE.Vector2(-9, -9);
const BLACK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat); BLACK.needsUpdate = true;

// ---------- sun screen position + a cheap terrain occlusion check (for the phone glow and the desktop rays) ----------
export function sunScreen(camera, dir, ground, out) {
  const p = _v3.copy(camera.position).addScaledVector(dir, 5000).project(camera);
  const front = camera.getWorldDirection(_v3b).dot(dir);
  out.front = front; out.x = (p.x + 1) / 2; out.y = (p.y + 1) / 2;
  out.on = front > 0.05 && p.z < 1 && Math.abs(p.x) < 1.6 && Math.abs(p.y) < 1.6;
  let occ = 0; if (out.on && ground) { const c = camera.position; for (const t of [6, 18, 45, 110, 260, 600, 1400, 3000]) { const x = c.x + dir.x * t, y = c.y + dir.y * t, z = c.z + dir.z * t; if (ground(x, z) > y) { occ = 1; break; } } }
  out.occ = occ; return out;
}
const _v3 = new THREE.Vector3(), _v3b = new THREE.Vector3();

// ---------- DOM sun glow + flare for low/mid (no draw calls) ----------
export class SunGlow {
  constructor() {
    const el = document.createElement('div'); el.id = 'sunglow'; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<i class="core"></i><i class="burst"></i><i class="g g1"></i><i class="g g2"></i><i class="g g3"></i>';
    document.body.appendChild(el); this.el = el; this.parts = [...el.children]; this.vis = 0; this.shown = false;
  }
  update(dt, s, day) {
    const target = s.on && !s.occ ? day * Math.min(1, (s.front - 0.05) * 3) : 0;
    this.vis += (target - this.vis) * Math.min(1, dt * 6);
    const show = this.vis > 0.02; if (show !== this.shown) { this.shown = show; this.el.style.display = show ? 'block' : 'none'; }
    if (!show) return;
    const W = innerWidth, H = innerHeight, x = s.x * W, y = (1 - s.y) * H, cx = W / 2, cy = H / 2;
    const [core, burst, g1, g2, g3] = this.parts;
    core.style.transform = 'translate(' + x + 'px,' + y + 'px)'; burst.style.transform = 'translate(' + x + 'px,' + y + 'px) rotate(' + (s.x * 40).toFixed(1) + 'deg)';
    const at = (el, k) => { el.style.transform = 'translate(' + (x + (cx - x) * k) + 'px,' + (y + (cy - y) * k) + 'px)'; };
    at(g1, 0.7); at(g2, 1.3); at(g3, 1.75);
    this.el.style.opacity = this.vis.toFixed(3);
  }
}

// ---------- drifting pollen, motes and petals: one Points draw, wrapped around the camera in the shader ----------
export function buildPollen(n, box) {
  const g = new THREE.BufferGeometry(), P = new Float32Array(n * 3), K = new Float32Array(n * 2);
  let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < n; i++) { P[i * 3] = rnd(); P[i * 3 + 1] = rnd(); P[i * 3 + 2] = rnd(); const k = rnd(); K[i * 2] = k < 0.55 ? 0 : k < 0.8 ? 1 : 2; K[i * 2 + 1] = rnd(); }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aK', new THREE.BufferAttribute(K, 2));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uBox: { value: box }, uPx: { value: 800 }, uDay: { value: 1 }, uWind: LOOK.uWind },
    vertexShader: 'uniform float uTime, uBox, uPx, uWind; uniform vec3 uCam; attribute vec2 aK; varying float vK, vA, vR;\n' +
      'void main(){ float k = aK.x, sd = aK.y; vK = k;\n' +
      '  vec3 p = position * uBox;\n' +
      '  p += vec3(uTime * (0.55 + sd * 0.5) * uWind + sin(uTime * 0.7 + sd * 40.0) * 0.8, (k < 0.5 ? 0.10 : k < 1.5 ? -0.32 : 0.05) * uTime + sin(uTime * 1.3 + sd * 17.0) * 0.35, uTime * 0.22 * uWind + cos(uTime * 0.5 + sd * 23.0) * 0.8);\n' +
      '  vec3 w = uCam + mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5;\n' +
      '  vec3 rel = (w - uCam) / (uBox * 0.5); float edge = 1.0 - smoothstep(0.7, 1.0, max(abs(rel.x), max(abs(rel.y), abs(rel.z))));\n' +
      '  vec4 mv = viewMatrix * vec4(w, 1.0); gl_Position = projectionMatrix * mv; float d = max(-mv.z, 0.1);\n' +
      '  float size = k < 0.5 ? 0.05 : k < 1.5 ? 0.11 : 0.035;\n' +
      '  gl_PointSize = clamp(size * uPx / d, 1.5, 30.0);\n' +
      '  vA = edge * smoothstep(0.8, 2.5, d) * (0.55 + 0.45 * sin(uTime * 2.0 + sd * 50.0) * (k > 1.5 ? 1.0 : 0.3));\n' +
      '  vR = uTime * (0.8 + sd) + sd * 6.28; }',
    fragmentShader: 'uniform float uDay; varying float vK, vA, vR;\n' +
      'void main(){ vec2 q = gl_PointCoord - 0.5; float a;\n' +
      '  vec3 col;\n' +
      '  if (vK > 0.5 && vK < 1.5) { float c = cos(vR), s = sin(vR); q = mat2(c, -s, s, c) * q; q.x *= 1.9; a = smoothstep(0.5, 0.36, length(q)); col = mix(vec3(1.0, 0.78, 0.88), vec3(1.0, 0.97, 0.98), step(0.5, fract(vR * 3.1))); }\n' +
      '  else { float r = length(q); a = smoothstep(0.5, 0.0, r); a *= a; col = vK < 0.5 ? vec3(1.15, 1.08, 0.78) : vec3(1.3, 1.3, 1.25); }\n' +
      '  a *= vA * mix(0.25, 1.0, uDay); if (a < 0.01) discard;\n' +
      '  gl_FragColor = vec4(col * mix(0.45, 1.0, uDay), a); }',
  });
  mat.userData.noLook = true;
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 5; pts.name = 'pollen';
  return pts;
}

// ---------- white seabird flocks circling the cliffs: a cheap boids update, one instanced draw ----------
export class Flocks {
  constructor(scene, anchors, n) {
    const geo = new THREE.BufferGeometry();
    // body + two wings + tail, ~1.9 m wingspan (white-tailed tropicbirds / boobies read as white specks at range)
    const V = [0, 0, 0.42, -0.06, 0.02, -0.1, 0.06, 0.02, -0.1, /* L wing */ -0.05, 0, 0.12, -0.95, 0.05, -0.12, -0.05, 0, -0.12, /* R wing */ 0.05, 0, 0.12, 0.05, 0, -0.12, 0.95, 0.05, -0.12, /* tail */ -0.05, 0, -0.1, 0.05, 0, -0.1, 0, 0, -0.55];
    geo.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); geo.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({ color: 0xf4f8ff, side: THREE.DoubleSide, fog: true });
    this.U = { uTime: { value: 0 } };
    mat.onBeforeCompile = (sh) => { sh.uniforms.uTime = this.U.uTime; sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n float fl = sin(uTime * 7.0 + float(gl_InstanceID) * 1.7); transformed.y += fl * abs(position.x) * 0.55; transformed.x *= 1.0 - 0.15 * abs(fl);'); };
    mat.customProgramCacheKey = () => 'flock';
    this.mesh = new THREE.InstancedMesh(geo, mat, n); this.mesh.frustumCulled = false; this.mesh.name = 'flocks';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(this.mesh);
    this.anchors = anchors; this.n = n; this.b = [];
    let s = 11; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < n; i++) { const f = i % anchors.length, A = anchors[f], a = rnd() * 6.28;
      this.b.push({ f, p: new THREE.Vector3(A.x + Math.cos(a) * A.r, A.y + rnd() * 20, A.z + Math.sin(a) * A.r), v: new THREE.Vector3(-Math.sin(a) * 10, 0, Math.cos(a) * 10) }); }
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.sc = new THREE.Vector3(1.15, 1.15, 1.15); this.t = 0;
    this.update(0);
  }
  target(f, t, out) { const A = this.anchors[f], w = A.w || 0.07, ph = f * 2.1; return out.set(A.x + Math.cos(t * w + ph) * A.r, A.y + Math.sin(t * 0.23 + ph) * 12, A.z + Math.sin(t * w + ph) * A.r); }
  update(dt) {
    this.t += dt; this.U.uTime.value = this.t; const T = _fT, acc = _fA, tmp = _fB;
    for (const a of this.b) {
      this.target(a.f, this.t + 2.2, T); acc.subVectors(T, a.p).multiplyScalar(0.09);
      let na = 0; tmp.set(0, 0, 0); const al = _fC.set(0, 0, 0);
      for (const o of this.b) { if (o === a || o.f !== a.f) continue; const dx = a.p.x - o.p.x, dy = a.p.y - o.p.y, dz = a.p.z - o.p.z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 36 && d2 > 1e-4) { const k = (36 - d2) / 36 * 2.2; tmp.x += dx * k; tmp.y += dy * k; tmp.z += dz * k; }
        if (d2 < 400) { al.add(o.v); na++; } }
      acc.add(tmp); if (na) acc.addScaledVector(al.multiplyScalar(1 / na).sub(a.v), 0.6);
      a.v.addScaledVector(acc, dt); const sp = a.v.length(), cl = Math.min(15, Math.max(8, sp)); if (sp > 1e-3) a.v.multiplyScalar(cl / sp);
      a.p.addScaledVector(a.v, dt);
    }
    for (let i = 0; i < this.b.length; i++) { const a = this.b[i], h = Math.hypot(a.v.x, a.v.z);
      const turn = a.prevYaw === undefined ? 0 : ((Math.atan2(a.v.x, a.v.z) - a.prevYaw + Math.PI * 3) % (Math.PI * 2) - Math.PI) / Math.max(dt, 1e-3);
      a.prevYaw = Math.atan2(a.v.x, a.v.z); a.bank = (a.bank || 0) + ((-turn * 0.9) - (a.bank || 0)) * Math.min(1, dt * 3);
      this.e.set(-Math.atan2(a.v.y, h), a.prevYaw, Math.max(-0.7, Math.min(0.7, a.bank))); this.q.setFromEuler(this.e);
      this.m.compose(a.p, this.q, this.sc); this.mesh.setMatrixAt(i, this.m); }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
const _fT = new THREE.Vector3(), _fA = new THREE.Vector3(), _fB = new THREE.Vector3(), _fC = new THREE.Vector3();

// ---------- mist: soft camera-facing puffs at the falls plunge and along the ridges (one instanced draw) ----------
export function buildMist(spots) {
  const n = spots.length, geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
  const C = new Float32Array(n * 4), S = new Float32Array(n * 2);
  spots.forEach((p, i) => { C[i * 4] = p.x; C[i * 4 + 1] = p.y; C[i * 4 + 2] = p.z; C[i * 4 + 3] = p.s; S[i * 2] = p.a; S[i * 2 + 1] = p.k || 0; });
  geo.setAttribute('aC', new THREE.InstancedBufferAttribute(C, 4)); geo.setAttribute('aS', new THREE.InstancedBufferAttribute(S, 2));
  geo.instanceCount = n; geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) }, uFog: { value: 1 } },
    vertexShader: 'uniform float uTime; attribute vec4 aC; attribute vec2 aS; varying vec2 vUv; varying float vA, vSeed, vNear;\n' +
      'void main(){ vUv = position.xy; vSeed = fract(aC.x * 0.013 + aC.z * 0.007); float rise = aS.y > 0.5 ? mod(uTime * 2.2 + vSeed * 30.0, 30.0) : 0.0;\n' +
      '  vec3 c = aC.xyz + vec3(sin(uTime * 0.2 + vSeed * 9.0) * aC.w * 0.08, rise, cos(uTime * 0.17 + vSeed * 7.0) * aC.w * 0.08);\n' +
      '  float sz = aC.w * (aS.y > 0.5 ? 0.7 + rise / 30.0 : 1.0);\n' +
      '  vec4 mv = viewMatrix * vec4(c, 1.0); mv.xy += position.xy * sz; gl_Position = projectionMatrix * mv;\n' +
      '  vNear = smoothstep(sz * 0.3, sz * 1.4, -mv.z); vA = aS.x * (aS.y > 0.5 ? 1.0 - rise / 30.0 : 1.0); }',
    fragmentShader: 'uniform float uTime; uniform vec3 uTint; varying vec2 vUv; varying float vA, vSeed, vNear;\n' +
      'float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n' +
      'float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }\n' +
      'void main(){ float r = length(vUv); if (r > 1.0) discard; vec2 q = vUv * 2.2 + vSeed * 17.0 + vec2(uTime * 0.05, -uTime * 0.03);\n' +
      '  float n = n2(q) * 0.6 + n2(q * 2.3) * 0.4; float a = smoothstep(1.0, 0.15, r) * (0.45 + 0.75 * n) * vA * vNear;\n' +
      '  if (a < 0.005) discard; gl_FragColor = vec4(uTint, a); }',
  });
  mat.userData.noLook = true;
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.name = 'mist';
  return mesh;
}
