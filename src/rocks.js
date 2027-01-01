// v0.9 rocks + river boulders: mossy basalt in the stream bed, boulder fields at the crossings and the falls pool,
// rounded stones in the shallows, talus under the cliffs, a few big boulders at the stream mouth.
// Placement: real lidar bumps (data/dem/rock-relief.json: 1 m DEM minus a ~12 m Gaussian blur) in and near the
// channel, filled in by slope / elevation / stream-distance rules. Everything keeps off the trail tread, the
// crossings, the rope-swing arcs and the markers.
// Draw: one displaced icosphere per LOD, instanced (per-instance scale, yaw, colour, moss, wet line) with a cheap
// foam ring baked into the same draw; phones get a single LOD, capped and nearest-first.
// Physics: each boulder is a rounded bump on top of the ground (steep-sided for the big ones): hop onto it, or climb
// the lower ones; shallows stones stay walkable.
import * as THREE from 'three';

const NOISE = `
float rh(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float rn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(rh(i), rh(i + vec3(1,0,0)), f.x), mix(rh(i + vec3(0,1,0)), rh(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(rh(i + vec3(0,0,1)), rh(i + vec3(1,0,1)), f.x), mix(rh(i + vec3(0,1,1)), rh(i + vec3(1,1,1)), f.x), f.y), f.z); }`;

function rockGeometry(detail, ringSegs) {
  const ico = new THREE.IcosahedronGeometry(1, detail); // non-indexed: flat facets
  const P = ico.attributes.position.array, N = ico.attributes.normal.array, nv = P.length / 3, nr = ringSegs * 6;
  const pos = new Float32Array((nv + nr) * 3), nrm = new Float32Array((nv + nr) * 3), ring = new Float32Array(nv + nr);
  pos.set(P); nrm.set(N);
  let v = nv;
  for (let s = 0; s < ringSegs; s++) {
    const a0 = s / ringSegs * Math.PI * 2, a1 = (s + 1) / ringSegs * Math.PI * 2, R0 = 1.0, R1 = 1.3;
    const q = [[a0, R0], [a0, R1], [a1, R0], [a1, R0], [a0, R1], [a1, R1]];
    for (const [a, r] of q) { pos[v * 3] = Math.cos(a) * r; pos[v * 3 + 1] = 0; pos[v * 3 + 2] = Math.sin(a) * r; nrm[v * 3 + 1] = 1; ring[v] = 1; v++; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setAttribute('aRing', new THREE.BufferAttribute(ring, 1));
  return g;
}

function rockMaterial(gradientMap, uTime) {
  const m = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = 'attribute float aRing; attribute vec4 aRock; attribute vec4 aFoam; varying vec3 vWP; varying float vRing; varying float vWetY; varying float vMoss; varying vec2 vRU;\n' + NOISE + '\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n if (aRing < 0.5) { float n = rn(position * 1.9 + aRock.x * 17.0) * 0.65 + rn(position * 4.3 + aRock.x * 5.0) * 0.35; transformed += normal * (n - 0.5) * 2.0 * aRock.y; }')
      .replace('#include <project_vertex>', `#include <project_vertex>
  vRing = aRing; vWetY = aFoam.x; vMoss = aRock.z; vRU = vec2(0.0);
  vWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  if (aRing > 0.5) {
    vec3 c = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec2 d = vec2(sin(aFoam.y), cos(aFoam.y)), lp = position.xz; float al = dot(lp, d); vec2 pp = lp - d * al;
    al *= al > 0.0 ? 1.9 : 0.9; vec2 w = (d * al + pp) * aFoam.z;
    vec3 world = aFoam.w > 0.5 ? vec3(c.x + w.x, aFoam.x + 0.05, c.z + w.y) : c;
    vRU = vec2(atan(lp.y, lp.x), length(lp)); vWP = world;
    mvPosition = viewMatrix * vec4(world, 1.0); gl_Position = projectionMatrix * mvPosition;
  }`);
    sh.fragmentShader = 'uniform float uTime; varying vec3 vWP; varying float vRing; varying float vWetY; varying float vMoss; varying vec2 vRU;\n' + sh.fragmentShader
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); // faceted rock')
      .replace('#include <color_fragment>', `#include <color_fragment>
  { vec3 fn = normalize(cross(dFdx(vWP), dFdy(vWP))); if (dot(fn, cameraPosition - vWP) < 0.0) fn = -fn;
    float moss = smoothstep(0.05, 0.6, fn.y) * min(1.0, vMoss * 1.25 + 0.12) * (0.7 + 0.3 * sin(vWP.x * 3.1 + vWP.z * 2.3)) * (0.8 + 0.2 * sin(vWP.x * 7.7 - vWP.z * 5.3)); // v0.14: thicker moss caps
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.42, 0.12), clamp(moss * 1.1, 0.0, 1.0));
    float wet = vWetY > -500.0 ? 1.0 - smoothstep(vWetY + 0.02, vWetY + 0.5, vWP.y) : 0.0;
    diffuseColor.rgb *= 1.0 - 0.5 * wet; diffuseColor.rgb *= mix(vec3(1.0), vec3(0.85, 0.93, 1.0), wet); }`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
  if (vRing > 0.5) { float r = vRU.y, band = smoothstep(1.0, 1.06, r) * (1.0 - smoothstep(1.16, 1.3, r));
    float dash = step(0.58, fract(vRU.x * 1.6 + uTime * 0.6 - r * 1.3)); if (band * dash < 0.4) discard;
    gl_FragColor = vec4(vec3(0.92, 0.98, 1.0) * (0.85 + 0.15 * band), 1.0); }`);
  };
  m.customProgramCacheKey = () => 'napali-rock-v1';
  return m;
}

export function buildRocks(o) {
  const { demW, ground, waterAt, quality, grad, acts = [], swingSites = [], markers = [], relief = null } = o;
  const high = quality === 'high';
  const S = demW.stream, HW = S.HW, slopeAt = demW.slopeAt, ext = demW.extent;
  let seed = 90210; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const lerp = (a, b, t) => a + (b - a) * t;
  // ---- keep-outs ----
  const TC = 8, tgrid = new Map(), tkey = (i, j) => i * 100003 + j;
  for (const tr of demW.trails) for (const [x, z] of tr.pts) { const k = tkey(Math.floor(x / TC), Math.floor(z / TC)); if (!tgrid.has(k)) tgrid.set(k, []); tgrid.get(k).push(x, z); }
  const trailD = (x, z, maxD) => { let d = Infinity; const r = Math.ceil(maxD / TC), ci = Math.floor(x / TC), cj = Math.floor(z / TC);
    for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) { const l = tgrid.get(tkey(i, j)); if (l) for (let q = 0; q < l.length; q += 2) { const e = Math.hypot(l[q] - x, l[q + 1] - z); if (e < d) d = e; } } return d; };
  const segD = (x, z, a, b) => { const ex = b.x - a.x, ez = b.z - a.z, ll = ex * ex + ez * ez || 1, t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / ll)); return Math.hypot(x - a.x - ex * t, z - a.z - ez * t); };
  const keep = [];
  for (const s of swingSites) { const p = s.pool, dk = s.deck || p, dx = p.x - dk.x, dz = p.z - dk.z, dl = Math.hypot(dx, dz) || 1;
    keep.push({ seg: [{ x: dk.x, z: dk.z }, { x: p.x + dx / dl * (p.r + 5), z: p.z + dz / dl * (p.r + 5) }], r: 6 }, { x: p.x, z: p.z, r: p.r + 4 });
    if (s.trunk) keep.push({ x: s.trunk.x, z: s.trunk.z, r: 6 }); }
  for (const a of acts) { if (/cairn|slide|uncle|aunty|beach|falls-view/.test(a.kind)) keep.push({ x: a.x, z: a.z, r: a.kind === 'slide' ? 14 : 6 }); }
  for (const m of markers) keep.push({ x: m.x, z: m.z, r: 5 });
  for (const c of o.clear || []) keep.push({ x: c.x, z: c.z, r: c.r });
  for (const h of demW.rocks || []) keep.push({ x: h.x, z: h.z, r: h.r + 1.4 });
  const swimPools = demW.pools.filter((p) => p.kind === 'pool');
  const cross = demW.crossings;
  // ---- placement ----
  const rocks = [], RC = 6, rgrid = new Map();
  const near = (x, z, R) => { const out = []; const r = Math.ceil((R + 3) / RC), ci = Math.floor(x / RC), cj = Math.floor(z / RC);
    for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) { const l = rgrid.get(tkey(i, j)); if (l) for (const k of l) out.push(rocks[k]); } return out; };
  const counts = { bed: 0, relief: 0, crossing: 0, falls: 0, stones: 0, talus: 0, beach: 0 }, rejected = { trail: 0, keep: 0, overlap: 0, pool: 0, slope: 0 };
  function add(kind, x, z, R, H, opt = {}) {
    if (x < 25 || z < 25 || x > ext - 25 || z > ext - 25) return false;
    const clr = opt.clr ?? 2.6;
    if (trailD(x, z, R + clr + 2) < R + clr) { rejected.trail++; return false; }
    for (const c of cross) if (Math.hypot(c.x - x, c.z - z) < 14 && trailD(x, z, R + 6) < R + 3.6) { rejected.trail++; return false; }
    for (const k of keep) { const d = k.seg ? segD(x, z, k.seg[0], k.seg[1]) : Math.hypot(k.x - x, k.z - z); if (d < k.r + R * 0.6) { rejected.keep++; return false; } }
    for (const p of swimPools) if (Math.hypot(p.x - x, p.z - z) < p.r - 1.5) { rejected.pool++; return false; }
    const pl = demW.pools.find((p) => p.kind === 'plunge'); if (pl && Math.hypot(pl.x - x, pl.z - z) < pl.r - 2.5) { rejected.pool++; return false; }
    for (const q of near(x, z, R)) if (Math.hypot(q.x - x, q.z - z) < (q.R + R) * 0.62) { rejected.overlap++; return false; }
    const g = ground(x, z), w = waterAt(x, z), wet = w.depth > 0.02; let gm = g; for (let a = 0; a < 6; a++) gm = Math.min(gm, ground(x + Math.cos(a * 1.047) * R * 0.75, z + Math.sin(a * 1.047) * R * 0.75)); const yb = Math.min(g - 0.12 * H, gm - 0.05); if (g - 0.12 * H - yb > Math.max(0.45 * H, 0.3)) { rejected.slope++; return false; } H += g - 0.12 * H - yb; // sink into gentle slopes; steep banks get none
    // downstream direction for the foam tail
    let flow = 0; const sn = S.nearest(x, z, HW + 12); if (sn) { const k = sn.k, a = Math.max(0, k - 2), b = Math.min(S.n - 1, k + 3); flow = Math.atan2(S.SX[b] - S.SX[a], S.SZ[b] - S.SZ[a]); }
    if (w.kind === 'sea' || (kind === 'beach' && g < 0.5)) flow = rnd() * 6.28;
    const tint = opt.tint || [0.2, 0.2, 0.21], j = 0.85 + rnd() * 0.3;
    const r = { kind, x, z, R, H, yb, top: yb + H, wy: wet ? w.level : -999, foam: wet && w.level > yb + 0.05 && w.level < yb + H - 0.05, flow,
      yaw: rnd() * 6.283, sx: lerp(0.82, 1.12, rnd()), seed: rnd() * 50, amp: opt.amp ?? 0.12, moss: opt.moss ?? 0.8, col: tint.map((c) => c * j) };
    rocks.push(r); const kk = tkey(Math.floor(x / RC), Math.floor(z / RC)); if (!rgrid.has(kk)) rgrid.set(kk, []); rgrid.get(kk).push(rocks.length - 1);
    counts[kind]++; return true;
  }
  const BASALT = [0.12, 0.12, 0.13], WETBASALT = [0.1, 0.105, 0.11], GREY = [0.26, 0.25, 0.23], STONE = [0.3, 0.28, 0.25];
  // 1) real lidar bumps in / beside the channel
  if (relief) for (const [x, z, rel, hw] of relief.bumps) {
    const sn = S.nearest(x, z, HW + 7); if (!sn) continue;
    const inC = sn.d < HW + 1, R = Math.min(2.7, Math.max(1.0, hw * 0.42)) * (inC ? 1 : 0.85), H = Math.min(2.5, Math.max(0.8, rel * 0.85));
    if (add('relief', x, z, R, Math.min(H, R * 1.15), { moss: 0.95, tint: BASALT, amp: 0.14 })) rocks[rocks.length - 1].kind = 'bed';
  }
  // 2) rule fill along the bed: more boulders where the stream is steeper
  for (let k = 2; k < S.n - 2; k++) {
    const gr = Math.max(0, (S.L[Math.max(0, k - 4)] - S.L[Math.min(S.n - 1, k + 4)]) / Math.max(1, S.SS[Math.min(S.n - 1, k + 4)] - S.SS[Math.max(0, k - 4)]));
    if (rnd() > 0.3 + Math.min(0.5, gr * 3)) continue;
    const tx = S.SX[k + 1] - S.SX[k - 1], tz = S.SZ[k + 1] - S.SZ[k - 1], tl = Math.hypot(tx, tz) || 1, o = (rnd() * 2 - 1) * (HW + 0.5);
    const R = lerp(0.8, 2.2, rnd() ** 1.3);
    add('bed', S.SX[k] - tz / tl * o, S.SZ[k] + tx / tl * o, R, R * lerp(0.6, 0.95, rnd()), { moss: 0.85, tint: BASALT, amp: 0.13 });
  }
  // 3) boulder fields up and downstream of every crossing (the ford itself stays open)
  for (const c of cross) for (let n = 0; n < 40; n++) {
    const along = (rnd() < 0.5 ? -1 : 1) * lerp(5, 20, rnd()), acr = (rnd() * 2 - 1) * (HW + 3);
    const tx = -c.nz, tz = c.nx; // along-stream direction is perpendicular to the crossing line normal
    const R = lerp(0.6, 1.7, rnd() ** 1.2);
    add('crossing', c.x + tx * along + c.nx * acr, c.z + tz * along + c.nz * acr, R, R * lerp(0.6, 0.95, rnd()), { moss: 0.7, tint: BASALT, amp: 0.13 });
  }
  // 4) the falls pool: a ring of big boulders round the plunge pool
  const plunge = demW.pools.find((p) => p.kind === 'plunge');
  if (plunge) for (let n = 0; n < 70; n++) {
    const a = rnd() * 6.283, rr = plunge.r + lerp(-1.5, 9, rnd() ** 1.4), R = lerp(1.1, 2.8, rnd());
    add('falls', plunge.x + Math.cos(a) * rr, plunge.z + Math.sin(a) * rr, R, R * lerp(0.6, 0.9, rnd()), { moss: 1, tint: WETBASALT, amp: 0.13 });
  }
  // 5) smooth rounded stones in the shallows along both banks
  for (let k = 1; k < S.n - 1; k += 1) {
    const tx = S.SX[k + 1] - S.SX[k - 1], tz = S.SZ[k + 1] - S.SZ[k - 1], tl = Math.hypot(tx, tz) || 1;
    for (const side of [-1, 1]) { if (rnd() > 0.55) continue; const o = side * lerp(HW - 1.6, HW + 0.8, rnd()), R = lerp(0.28, 0.6, rnd());
      add('stones', S.SX[k] - tz / tl * o + (rnd() - 0.5), S.SZ[k] + tx / tl * o + (rnd() - 0.5), R, R * lerp(0.45, 0.65, rnd()), { moss: 0.15, tint: STONE, amp: 0.05, clr: 1.8 }); }
  }
  // 6) talus / scree on the gentle ground under steep cliffs, within sight of the trail
  { const T = demW.trail; for (let k = 0; k < T.TX.length; k += 2) for (let t = 0; t < 8; t++) {
    const a = rnd() * 6.283, d = lerp(8, 90, rnd()), x = T.TX[k] + Math.cos(a) * d, z = T.TZ[k] + Math.sin(a) * d;
    const sl = slopeAt(x, z, 2); if (sl > 30 || waterAt(x, z).depth > 0) continue;
    const e = 3, gx = ground(x + e, z) - ground(x - e, z), gz = ground(x, z + e) - ground(x, z - e), gl = Math.hypot(gx, gz) || 1;
    const ux = x + gx / gl * 9, uz = z + gz / gl * 9; if (slopeAt(ux, uz, 3) < 48) continue;
    const n = 1 + Math.floor(rnd() * 3);
    for (let q = 0; q < n; q++) { const R = lerp(0.35, 1.2, rnd() ** 1.6); add('talus', x + (rnd() - 0.5) * 4, z + (rnd() - 0.5) * 4, R, R * lerp(0.55, 0.9, rnd()), { moss: 0.25, tint: GREY, amp: 0.26 }); }
  } }
  // 7) a few big boulders where the stream meets the beach
  { const mx = S.SX[S.n - 1], mz = S.SZ[S.n - 1]; let placed = 0;
    for (let n = 0; n < 200 && placed < 9; n++) { const a = rnd() * 6.283, d = lerp(8, 55, rnd()), x = mx + Math.cos(a) * d, z = mz + Math.sin(a) * d, g = ground(x, z);
      if (g < -0.6 || g > 5) continue; const R = lerp(1.4, 2.6, rnd()); if (add('beach', x, z, R, R * lerp(0.65, 0.9, rnd()), { moss: 0.05, tint: WETBASALT, amp: 0.12 })) placed++; } }

  // ---- physics: a cosine bump per boulder on top of the ground ----
  const topAt = (x, z) => { let t = -Infinity; const ci = Math.floor(x / RC), cj = Math.floor(z / RC);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) { const l = rgrid.get(tkey(i, j)); if (!l) continue;
      for (const k of l) { const r = rocks[k], d = Math.hypot(x - r.x, z - r.z); if (d < r.R) { const u = d / r.R, h = r.yb + r.H * 0.5 * (1 + Math.cos(Math.PI * (r.H > 0.45 ? u * Math.sqrt(u) : u))); if (h > t) t = h; } } }
    return t; };
  const groundP = (x, z) => { const g = ground(x, z), t = topAt(x, z); return t > g ? t : g; };
  const wo = {};
  const waterP = (x, z) => { const w = waterAt(x, z), t = topAt(x, z); if (!(t > w.ground)) return w;
    Object.assign(wo, w); wo.ground = t; wo.depth = w.depth > 0 ? Math.max(0, w.level - t) : 0; if (wo.depth < 0.15) wo.cur = 0; return wo; };

  // ---- draw: instanced LODs, nearest first ----
  const uTime = { value: 0 }, mat = rockMaterial(grad, uTime), group = new THREE.Group(); group.name = 'rocks';
  const mkLayer = (detail, ringSegs, cap, name) => {
    const g = rockGeometry(detail, ringSegs);
    const aRock = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), aFoam = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    aRock.setUsage(THREE.DynamicDrawUsage); aFoam.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aRock', aRock); g.setAttribute('aFoam', aFoam);
    const m = new THREE.InstancedMesh(g, mat, cap); m.name = name; m.frustumCulled = false; m.count = 0; m.visible = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, new THREE.Color(1, 1, 1)); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    group.add(m); return { m, cap, aRock, aFoam, tris: g.attributes.position.count / 3 };
  };
  const LAY = high ? [mkLayer(2, 12, 170, 'rocks-near'), mkLayer(1, 0, 420, 'rocks-far')] : [mkLayer(1, 8, 52, 'rocks')];
  const RAD = high ? [45, 220] : [85];
  const mtx = new THREE.Matrix4(), qq = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), yAx = new THREE.Vector3(0, 1, 0), col = new THREE.Color(), fwd = new THREE.Vector3();
  let last = { x: 1e9, z: 1e9, yaw: 9, t: -9 }, drawnTris = 0; const drawn = LAY.map(() => 0);
  const order = new Float64Array(rocks.length);
  function refresh(camera) {
    camera.getWorldDirection(fwd); const fl = Math.hypot(fwd.x, fwd.z) || 1, fx = fwd.x / fl, fz = fwd.z / fl, cx = camera.position.x, cz = camera.position.z;
    const halfV = camera.fov * Math.PI / 360, halfH = Math.atan(Math.tan(halfV) * camera.aspect), cosA = Math.cos(Math.min(1.5, halfH + 0.45 + Math.max(0, -fwd.y) * 0.6));
    let n = 0; const RMAX = RAD[RAD.length - 1];
    for (let k = 0; k < rocks.length; k++) { const r = rocks[k], dx = r.x - cx, dz = r.z - cz, d = Math.hypot(dx, dz); if (d > RMAX) continue;
      if (d > r.R * 2 + 6 && (dx * fx + dz * fz) / d < cosA) continue; if ((r.kind === 'stones' && d > RMAX * 0.45) || (r.kind === 'talus' && d > 70)) continue; /* small stuff and cliff-foot scree only up close, where the terrain is at full detail */ order[n++] = Math.floor(d * 16) * 65536 + k; }
    const lst = order.subarray(0, n).sort(); let q = 0; drawnTris = 0;
    LAY.forEach((L, li) => { let c = 0; const lim = RAD[li];
      while (q < lst.length && c < L.cap) { const d = Math.floor(lst[q] / 65536) / 16; if (d > lim && li < LAY.length - 1) break; const r = rocks[lst[q] % 65536]; q++;
        const hv = r.H * 0.85, rv = r.R * 0.78; ps.set(r.x, r.top - hv, r.z); qq.setFromAxisAngle(yAx, r.yaw); sc.set(rv * r.sx, hv, rv); mtx.compose(ps, qq, sc); L.m.setMatrixAt(c, mtx);
        col.setRGB(r.col[0], r.col[1], r.col[2]); L.m.setColorAt(c, col);
        L.aRock.setXYZW(c, r.seed, r.amp, r.moss, 0); L.aFoam.setXYZW(c, r.wy, r.flow, rv * 0.98, r.foam ? 1 : 0); c++; }
      L.m.count = c; L.m.visible = true; // v0.13: empty instanced mesh = no draw call; avoids one-frame call spikes on the phone L.m.instanceMatrix.needsUpdate = true; L.m.instanceColor.needsUpdate = true; L.aRock.needsUpdate = true; L.aFoam.needsUpdate = true;
      drawn[li] = c; drawnTris += c * L.tris; });
    last = { x: cx, z: cz, yaw: Math.atan2(fx, fz), t: uTime.value };
  }
  function update(dt, camera, t) {
    uTime.value = t; const cx = camera.position.x, cz = camera.position.z; camera.getWorldDirection(fwd); const yaw = Math.atan2(fwd.x, fwd.z); let dy = Math.abs(yaw - last.yaw); if (dy > Math.PI) dy = 2 * Math.PI - dy;
    if (Math.hypot(cx - last.x, cz - last.z) > 2.5 || dy > 0.12 || t - last.t > 1.0) refresh(camera);
  }
  // test introspection: how close does any boulder come to the trail tread, a crossing ford, a swing arc or a marker?
  function clearance() {
    let trail = Infinity, ford = Infinity, swing = Infinity, marker = Infinity, inChannel = 0;
    for (const r of rocks) {
      trail = Math.min(trail, trailD(r.x, r.z, r.R + 8) - r.R);
      for (const c of cross) if (Math.hypot(c.x - r.x, c.z - r.z) < 14) ford = Math.min(ford, trailD(r.x, r.z, r.R + 8) - r.R);
      for (const s of swingSites) { const p = s.pool, dk = s.deck || p; swing = Math.min(swing, segD(r.x, r.z, dk, p) - r.R); }
      for (const m of markers) marker = Math.min(marker, Math.hypot(m.x - r.x, m.z - r.z) - r.R);
      if ((r.kind === 'bed' || r.kind === 'crossing' || r.kind === 'falls') && S.nearest(r.x, r.z, HW + 0.5)) inChannel++;
    }
    return { trail, ford, swing, marker, inChannel };
  }
  const stats = () => ({ total: rocks.length, counts: { ...counts }, rejected: { ...rejected }, drawn: [...drawn], drawnTris, layers: LAY.map((L) => ({ name: L.m.name, cap: L.cap, tris: L.tris })) });
  return { group, rocks, clearance, ground: groundP, waterAt: waterP, topAt, update, refresh, stats, get drawnTris() { return drawnTris; }, trailD };
}
