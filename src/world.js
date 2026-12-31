import * as THREE from 'three';
import { makeNoise } from './noise.js';

export const SUN = new THREE.Vector3(-0.58, 0.52, 0.78).normalize();
export const FOG_COLOR = new THREE.Color('#cdeef2');
export const FOG_DENSITY = 0.00042;
// World units are metres. The v0 layout is drawn at 1/5 scale in "layout units" and blown up by
// WORLD_SCALE so the valley, ridges and beach land near real Hanakāpīʻai proportions (see README).
export const WORLD_SCALE = 5;
export const BOUNDS = { x0: -1275, x1: 1275, z0: -1100, z1: 650 };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------- Height field: ridge-and-valley "pali" coast ----------
export function makeHeightFn(seed) {
  const n = makeNoise(seed);
  const S = WORLD_SCALE;
  const P = 170; // valley spacing in layout units (valley at x=0, ridges at +-85 => 850 m ridge to ridge)
  function sample(X, Z) {
    const x = X / S, z = Z / S; // layout units
    const meander = (7 * Math.sin(z * 0.017 + 1.3) + 5 * n.noise(z * 0.008, 3.7)) * clamp((70 - z) / 60, 0, 1);
    const xm = x - meander;
    const u = (((xm % P) + P * 1.5) % P) - P / 2;
    const d = Math.abs(u) / (P / 2);               // 0 valley centre .. 1 knife-edge crest
    const inland = clamp((60 - z) / 290, 0, 1);
    const crest = S * (46 + 135 * Math.pow(inland, 0.55) + 20 * n.fbm(x * 0.004 + 7, z * 0.007, 3) + 9 * n.noise(x * 0.02, z * 0.05));
    // valley floor in metres: a few metres above the sea at the mouth, climbing to the headwall
    const floor = 1.6 + S * (34 * Math.pow(inland, 1.7) + Math.max(0, -175 - z) * 1.5) + 1.2 * n.fbm(x * 0.03, z * 0.03, 2);
    const s = clamp((d - 0.14) / 0.86, 0, 1);
    let prof = Math.pow(1.6 * s * s - 0.6 * s * s * s, 0.8);      // V-shaped crest (non-zero slope at s=1)
    prof = clamp(prof + 0.12 * n.fbm(x * 0.013, z * 0.022, 3) * Math.sin(Math.PI * s), 0, 1.1);
    let h = floor + (crest - floor) * prof;
    // fluted grooves running down the cliff faces
    const fl = 1 - Math.abs(n.noise(x * 0.012 + 11, z * 0.06));
    const fl2 = 1 - Math.abs(n.noise(x * 0.02 - 5, z * 0.13));
    const A = S * (22 * (0.45 + inland)) * Math.pow(Math.sin(Math.PI * Math.min(1, prof)), 0.7);
    h += A * (fl * fl * 0.8 + fl2 * fl2 * 0.45 - 0.7);
    // stream down the valley floor: ~5-6 m wide, ~1 m deep
    const um = u * S;
    const stream = Math.exp(-(um * um) / 8) * (d < 0.12 ? 1 : 0);
    h -= 0.9 * stream;
    // coastline: ridges run out as headland sea cliffs, valley floor becomes a beach
    const zc = 46 + 46 * Math.pow(d, 1.5) + 9 * n.noise(x * 0.02, 9.1) + 4 * n.noise(x * 0.09, 2.3);
    const wdt = 15 - 12 * d;
    const tc = sstep(zc - wdt, zc + wdt * 0.4, z);
    const hs = -2.5 - Math.max(0, Z - zc * S) * 0.09;   // seabed in metres
    h = h + (hs - h) * tc;
    return { h, stream: stream * (1 - tc), d };
  }
  return sample;
}

// Grid warp: dense cells around the playable valley mouth, coarser toward the far ridges and sea.
// Separable (x depends only on i, z only on j), so every cell is still an axis-aligned rectangle.
function makeWarp(c, Ln, Lp, kn, kp) {
  const sn = Math.sinh(kn), sp = Math.sinh(kp);
  return {
    at(t) { return t < 0 ? c + Ln * Math.sinh(kn * t) / sn : c + Lp * Math.sinh(kp * t) / sp; },
    inv(v) { const r = v - c; return r < 0 ? Math.asinh((r / Ln) * sn) / kn : Math.asinh((r / Lp) * sp) / kp; },
  };
}
const WARP_X = makeWarp(0, 1275, 1275, 2.4, 2.4);
const WARP_Z = makeWarp(0, 1100, 650, 2.5, 1.5);

// ---------- Terrain mesh + ground query that matches the triangles ----------
export function buildTerrain(sample, quality) {
  const NX = quality === 'high' ? 280 : 150;
  const NZ = quality === 'high' ? 230 : 124;
  const { x0, x1, z0, z1 } = BOUNDS;
  const W = NX + 1, Hn = NZ + 1;
  const XS = new Float64Array(W), ZS = new Float64Array(Hn);
  for (let i = 0; i < W; i++) XS[i] = WARP_X.at((i / NX) * 2 - 1);
  for (let j = 0; j < Hn; j++) ZS[j] = WARP_Z.at((j / NZ) * 2 - 1);
  XS[0] = x0; XS[NX] = x1; ZS[0] = z0; ZS[NZ] = z1;
  const heights = new Float32Array(W * Hn);
  const pos = new Float32Array(W * Hn * 3);
  const aStream = new Float32Array(W * Hn);
  const aVar = new Float32Array(W * Hn);
  const vn = makeNoise(99);
  for (let j = 0; j < Hn; j++) for (let i = 0; i < W; i++) {
    const x = XS[i], z = ZS[j], k = j * W + i;
    const r = sample(x, z);
    heights[k] = r.h; aStream[k] = r.stream;
    aVar[k] = vn.noise(x * 0.012, z * 0.044) * 0.6 + vn.noise(x * 0.002, z * 0.002) * 0.4;
    pos[k * 3] = x; pos[k * 3 + 1] = r.h; pos[k * 3 + 2] = z;
  }
  const idx = new Uint32Array(NX * NZ * 6);
  let t = 0;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1; // a(i,j) b(i+1,j) c(i,j+1) d(i+1,j+1)
    idx[t++] = a; idx[t++] = c; idx[t++] = b;   // tri 1: fx+fz<1
    idx[t++] = b; idx[t++] = c; idx[t++] = d;   // tri 2
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aStream', new THREE.BufferAttribute(aStream, 1));
  geo.setAttribute('aVar', new THREE.BufferAttribute(aVar, 1));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();

  function cell(v, lo, hi, warp, N, A) {
    v = clamp(v, lo, hi - 1e-3);
    let i = clamp(Math.floor((warp.inv(v) + 1) * 0.5 * N), 0, N - 1);
    while (i > 0 && A[i] > v) i--;
    while (i < N - 1 && A[i + 1] <= v) i++;
    return [i, (v - A[i]) / (A[i + 1] - A[i])];
  }
  function ground(x, z) {
    const [i, u] = cell(x, x0, x1, WARP_X, NX, XS), [j, v] = cell(z, z0, z1, WARP_Z, NZ, ZS);
    const k = j * W + i;
    const ha = heights[k], hb = heights[k + 1], hc = heights[k + W], hd = heights[k + W + 1];
    if (u + v < 1) return ha + (hb - ha) * u + (hc - ha) * v;
    return hd + (hc - hd) * (1 - u) + (hb - hd) * (1 - v);
  }

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uSun: { value: SUN }, uFog: { value: FOG_COLOR }, uFogD: { value: FOG_DENSITY }, uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aStream; attribute float aVar;
      varying vec3 vW; varying vec3 vN; varying float vStream; varying float vVar;
      void main(){
        vec4 w = modelMatrix * vec4(position,1.0);
        vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vStream = aStream; vVar = aVar;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSun; uniform vec3 uFog; uniform float uFogD; uniform float uTime;
      varying vec3 vW; varying vec3 vN; varying float vStream; varying float vVar;
      void main(){
        vec3 N = normalize(vN);
        float slope = 1.0 - N.y;
        float h = vW.y;
        // palette (display-space colours)
        vec3 grassL = vec3(0.50,0.82,0.30), grassS = vec3(0.17,0.50,0.43);
        vec3 mossL  = vec3(0.33,0.68,0.27), mossS  = vec3(0.13,0.40,0.41);
        vec3 rockL  = vec3(0.58,0.44,0.32), rockS  = vec3(0.22,0.24,0.30);
        vec3 sandL  = vec3(0.97,0.89,0.66), sandS  = vec3(0.76,0.70,0.62);
        float steep = smoothstep(0.25, 0.40, slope + vVar*0.10);
        float rock  = smoothstep(0.66, 0.72, slope + vVar*0.30);
        float sand  = 1.0 - smoothstep(1.6, 2.6, h + vVar*0.6);
        vec3 L = mix(grassL, mossL, steep); vec3 S = mix(grassS, mossS, steep);
        L = mix(L, rockL, rock); S = mix(S, rockS, rock);
        L = mix(L, sandL, sand); S = mix(S, sandS, sand);
        // cel bands
        float ndl = dot(N, uSun);
        float lit = smoothstep(0.26, 0.30, ndl + vVar*0.05);
        vec3 col = mix(S, L, lit);
        col = mix(S*0.84, col, smoothstep(-0.12, -0.08, ndl));     // deep core shadow band
        col *= 1.0 + 0.07*smoothstep(0.80, 0.84, ndl);              // tiny highlight band
        // stream + wet sand + foam at waterline
        col = mix(col, vec3(0.36,0.78,0.86), smoothstep(0.35,0.6,vStream));
        float wet = smoothstep(0.9, 0.2, h);
        col = mix(col, col*vec3(0.85,0.86,0.82), wet*sand);
        float foam = smoothstep(0.35, 0.05, abs(h - 0.12 - 0.12*sin(uTime*1.3 + vW.x*0.08)));
        col = mix(col, vec3(0.97,1.0,1.0), foam*0.9);
        // aerial perspective
        float dist = length(vW - cameraPosition);
        float f = 1.0 - exp(-pow(uFogD*dist, 2.0));
        col = mix(col, uFog, clamp(f,0.0,1.0));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.matrixAutoUpdate = false;
  return { mesh, ground, heights, NX, NZ };
}

// ---------- Cel-shaded tree clumps (instanced) ----------
export function makeToonGradient() {
  const data = new Uint8Array([70, 70, 70, 255, 150, 150, 150, 255, 255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter; tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export function buildTrees(ground, quality, gradientMap) {
  const COUNT = quality === 'high' ? 700 : 320;
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const mat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap });
  const outMat = new THREE.MeshBasicMaterial({ color: 0x173b33, side: THREE.BackSide });
  // trees between the camera and the player get cut away so they never hide the hero
  const playerU = { value: new THREE.Vector3() };
  // a whole tree clump that sits between the camera and the hiker is collapsed in the vertex shader,
  // so the hero (and the view down the boom) is never hidden; trunk + outline hide together
  const addCutaway = (m, hullScale) => {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uPlayer = playerU;
      sh.vertexShader = 'uniform vec3 uPlayer;\n' + sh.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\n  { vec3 tc = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; float tr = length(instanceMatrix[0].xyz) / ' + hullScale.toFixed(3) + ';\n' +
        '    vec3 ab = uPlayer - cameraPosition; float t = clamp(dot(tc - cameraPosition, ab) / dot(ab, ab), 0.0, 1.0);\n' +
        '    if (length(tc - (cameraPosition + ab * t)) < tr + 1.2) gl_Position = vec4(0.0, 0.0, 2.0, 1.0); }');
    };
  };
  addCutaway(mat, 1.0); addCutaway(outMat, 1.07);
  const trees = new THREE.InstancedMesh(geo, mat, COUNT);
  const outl = new THREE.InstancedMesh(geo, outMat, COUNT);
  const n = makeNoise(7);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const palette = ['#3f9e43', '#52b84a', '#2f8a48', '#69c24f', '#2a7a52'].map((c) => new THREE.Color(c));
  let placed = 0, tries = 0;
  while (placed < COUNT && tries < COUNT * 60) {
    tries++;
    const lx = -150 + n.rnd() * 300, lz = -230 + n.rnd() * 285; // layout units
    const x = lx * WORLD_SCALE, z = lz * WORLD_SCALE;
    const h = ground(x, z);
    if (h < 2.8 || h > 750) continue;
    const e = 3;
    const gx = (ground(x + e, z) - ground(x - e, z)) / (2 * e), gz = (ground(x, z + e) - ground(x, z - e)) / (2 * e);
    const sl = Math.hypot(gx, gz);
    if (sl > 1.1) continue;
    const dens = n.fbm(lx * 0.03, lz * 0.03, 2) + 0.15 - sl * 0.25;
    if (n.rnd() > dens + 0.35) continue;
    if (Math.abs(x) < 22 && z > -750) continue; // keep the valley-floor trail open
    if (Math.abs(x) < 60 && z > -750 && n.rnd() < 0.6) continue;
    const r = 3 + n.rnd() * 4.5; // canopy 6-15 m across
    p.set(x, h + r * 0.35, z);
    q.setFromEuler(new THREE.Euler(0, n.rnd() * 6.28, 0));
    s.set(r, r * (0.7 + n.rnd() * 0.25), r);
    m.compose(p, q, s); trees.setMatrixAt(placed, m);
    s.multiplyScalar(1.07); m.compose(p, q, s); outl.setMatrixAt(placed, m);
    trees.setColorAt(placed, palette[Math.floor(n.rnd() * palette.length)]);
    placed++;
  }
  trees.count = placed; outl.count = placed;
  trees.instanceMatrix.needsUpdate = true; outl.instanceMatrix.needsUpdate = true;
  if (trees.instanceColor) trees.instanceColor.needsUpdate = true;
  const g = new THREE.Group(); g.add(outl); g.add(trees);
  g.userData.player = playerU.value;
  return g;
}

// ---------- shared GLSL noise ----------
const GLSL_NOISE = /* glsl */ `
  float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
  float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
    return mix(mix(hash21(i),hash21(i+vec2(1,0)),u.x), mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),u.x), u.y); }
  float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<4;i++){ s+=a*vnoise(p); p*=2.07; a*=0.5; } return s; }
`;

// ---------- Sky dome: strong vertical gradient + sun glow ----------
export function buildSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false,
    uniforms: { uSun: { value: SUN } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position);
      vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: `uniform vec3 uSun; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir); float y = d.y;
        vec3 warm = vec3(0.97,0.96,0.89), cyan = vec3(0.70,0.91,0.96), mid = vec3(0.27,0.60,0.93), top = vec3(0.07,0.25,0.72);
        vec3 c = mix(warm, cyan, smoothstep(-0.02, 0.05, y));
        c = mix(c, mid, smoothstep(0.04, 0.22, y));
        c = mix(c, top, smoothstep(0.18, 0.6, y));
        float s = max(dot(d, uSun), 0.0);
        c += vec3(1.0,0.93,0.75) * (pow(s, 12.0)*0.25 + pow(s, 90.0)*0.5);
        c = mix(c, vec3(1.0), smoothstep(0.9985, 0.9992, s));
        gl_FragColor = vec4(c,1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), mat);
  mesh.renderOrder = -10; mesh.frustumCulled = false;
  return mesh;
}

// ---------- Anime cumulus: crisp outer edge, soft interior shading ----------
export function buildClouds(seed = 3) {
  const n = makeNoise(seed);
  const group = new THREE.Group();
  const geo = new THREE.PlaneGeometry(2, 1);
  const specs = [];
  for (let i = 0; i < 13; i++) {
    const ang = (i / 13) * Math.PI * 2 + n.rnd() * 0.4;
    const big = i % 4 === 0;
    specs.push({ ang, r: 5200 + n.rnd() * 2800, y: (big ? 680 : 920) + n.rnd() * 1040, w: (big ? 3600 : 1680) + n.rnd() * 1520, tall: big ? 0.75 : 0.5 });
  }
  // a towering one over the sea, in the default view
  specs.push({ ang: 0.08, r: 6000, y: 920, w: 4600, tall: 0.8 });
  specs.push({ ang: -0.55, r: 4800, y: 1440, w: 2240, tall: 0.5 });
  for (const [i, sp] of specs.entries()) {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uSeed: { value: i * 1.37 + 0.3 }, uTall: { value: sp.tall }, uSunX: { value: -0.4 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: GLSL_NOISE + `
        uniform float uSeed; uniform float uTall; uniform float uSunX; varying vec2 vUv;
        float h1(float x){ return fract(sin(x*91.17 + uSeed*13.7)*43758.5453); }
        void main(){
          vec2 uv = vec2(vUv.x*2.0-1.0, vUv.y*2.0-1.0); uv.x *= 2.0;      // x in [-2,2], y in [-1,1]
          float best = -9.0; vec2 bc = vec2(0.0); float br = 1.0;
          for (int i=0;i<8;i++){
            float fi = float(i);
            float t = fi/7.0;
            float r = mix(0.28, 0.62, h1(fi*3.1)) * (1.0 + uTall*1.1*(1.0 - abs(t-0.5)*2.0));
            vec2 c = vec2(mix(-1.55, 1.55, t) + (h1(fi*7.7)-0.5)*0.35, -0.62 + r*0.75 + (h1(fi*5.3)-0.5)*0.12);
            float v = r - length((uv - c)*vec2(1.0, 1.08));
            if (v > best){ best = v; bc = c; br = r; }
          }
          float nn = fbm(uv*2.6 + uSeed*9.0) - 0.5;
          best += nn*0.10;
          best = min(best, (uv.y + 0.72)*0.9);            // flat-ish base
          float a = smoothstep(0.0, 0.012, best);            // crisp painted edge
          if (a < 0.01) discard;
          vec2 ln = (uv - bc) / br;
          float up = ln.y*0.85 + ln.x*uSunX*0.45 + nn*0.9 + 0.3;
          float lit = 0.45*smoothstep(-0.7, 0.3, up) + 0.55*smoothstep(-0.22, -0.08, up);   // soft gradient + painted terminator
          vec3 shade = vec3(0.68,0.78,0.94), lite = vec3(1.0,1.0,0.98);
          vec3 col = mix(shade, lite, lit);
          col = mix(col*vec3(0.86,0.9,0.98), col, smoothstep(-0.75, -0.25, uv.y));
          col += vec3(0.05,0.05,0.04) * smoothstep(0.05, 0.0, best) * lit;   // bright rim on lit side
          gl_FragColor = vec4(col, a);
        }`,
    });
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(sp.w, sp.w * 0.5, 1);
    m.position.set(Math.sin(sp.ang) * sp.r, sp.y, Math.cos(sp.ang) * sp.r);
    m.renderOrder = -5;
    group.add(m);
  }
  group.userData.face = (cam) => { for (const c of group.children) { c.quaternion.copy(cam.quaternion); } };
  return group;
}

// ---------- Sea: teal gradient, shallow turquoise, foam, silver glints ----------
export function buildSea(ground) {
  const R = 256, { x0, x1, z0, z1 } = BOUNDS;
  const data = new Uint8Array(R * R * 4);
  for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
    const x = x0 + (i + 0.5) / R * (x1 - x0), z = z0 + (j + 0.5) / R * (z1 - z0);
    const h = ground(x, z);
    const v = Math.round(clamp((h + 16) / 32, 0, 1) * 255);
    const k = (j * R + i) * 4; data[k] = v; data[k + 1] = v; data[k + 2] = v; data[k + 3] = 255;
  }
  const hm = new THREE.DataTexture(data, R, R, THREE.RGBAFormat);
  hm.magFilter = THREE.LinearFilter; hm.minFilter = THREE.LinearFilter; hm.needsUpdate = true;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uSun: { value: SUN }, uHM: { value: hm },
      uB: { value: new THREE.Vector4(x0, z0, x1 - x0, z1 - z0) }, uFog: { value: FOG_COLOR },
    },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: GLSL_NOISE + `
      uniform float uTime; uniform vec3 uSun; uniform sampler2D uHM; uniform vec4 uB; uniform vec3 uFog;
      varying vec3 vW;
      void main(){
        vec2 p = vW.xz; float t = uTime;
        vec3 toC = cameraPosition - vW; float dist = length(toC); vec3 V = toC/dist;
        // depth from code-generated heightmap
        vec2 huv = (p - uB.xy)/uB.zw;
        float inside = step(0.0,huv.x)*step(huv.x,1.0)*step(0.0,huv.y)*step(huv.y,1.0);
        vec2 ed = min(huv, 1.0 - huv); float edge = smoothstep(0.0, 0.08, min(ed.x, ed.y)) * inside;
        float h = mix(-30.0, texture2D(uHM, clamp(huv,0.0,1.0)).r*32.0 - 16.0, edge);
        float depth = max(-h, 0.0);
        // small procedural wave normal
        float e = 0.6;
        vec2 q = p*0.15 + vec2(t*0.12, t*0.05);
        float n0 = fbm(q), nx = fbm(q+vec2(e*0.15,0.0)), nz = fbm(q+vec2(0.0,e*0.15));
        vec3 N = normalize(vec3((n0-nx)*1.4, 1.0, (n0-nz)*1.4));
        vec3 R = reflect(-V, N);
        float sd = max(dot(R, uSun), 0.0);
        // colour: shallow turquoise -> teal -> deep blue, then horizon haze
        vec3 shallow = vec3(0.30,0.86,0.80), teal = vec3(0.06,0.62,0.66), deep = vec3(0.05,0.38,0.62);
        vec3 col = mix(shallow, teal, smoothstep(0.3, 3.5, depth));
        col = mix(col, deep, smoothstep(6.0, 22.0, depth) * 0.75 + smoothstep(500.0, 3000.0, dist)*0.25);
        // anime wave streaks: hard-edged lighter patches
        float st = vnoise(vec2(p.x*0.035 + t*0.03, p.y*0.16 - t*0.18));
        col += vec3(0.06,0.09,0.08) * smoothstep(0.70, 0.73, st) * (1.0 - smoothstep(900.0, 2200.0, dist));
        // broad sun sheen
        col += vec3(0.55,0.60,0.55) * pow(sd, 8.0) * 0.35;
        // silver glints: sparse shimmering cells, scaled with distance so they stay pixel-crisp
        float sc = 1.6 / (1.0 + dist*0.006);
        vec2 g = p*sc;
        float a1 = vnoise(g + vec2(t*0.9, -t*0.6)), a2 = vnoise(g*1.73 - vec2(t*0.7, t*1.1));
        float sp = a1*a2;
        float glint = smoothstep(0.62, 0.70, sp);
        float band = 0.12 + 2.6*pow(sd, 5.0);
        col = mix(col, vec3(0.94,0.97,1.0), clamp(glint*band, 0.0, 1.0));
        // shore foam
        float fw = smoothstep(0.55, 0.0, depth + 0.25*sin(t*1.6 + depth*5.0 + p.x*0.08)) * inside;
        float fn = smoothstep(0.35, 0.55, vnoise(p*0.6 + t*0.3));
        col = mix(col, vec3(0.96,1.0,1.0), fw*mix(0.5,1.0,fn));
        // horizon haze
        float f = 1.0 - exp(-pow(0.00032*dist, 2.0));
        col = mix(col, uFog, clamp(f,0.0,0.85));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const geo = new THREE.PlaneGeometry(36000, 36000, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, 0, 0);
  return mesh;
}
