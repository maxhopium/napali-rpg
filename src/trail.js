import * as THREE from 'three';
import { makeNoise } from './noise.js';

// Trail markers (cairns) along the valley floor plus one ridge-top lookout.
// Placement is procedural: a flood fill from the spawn point over a 2 m grid keeps every
// marker reachable at climbing Lv 1 (each step and each cell must be below ~50°).
const STEP = 4, MAX_EDGE_DEG = 46, MAX_CELL_DEG = 50;

export function planTrail(ground, spawn, region = { x0: -600, x1: 600, z0: -900, z1: 300 }, waterAt = null) {
  const W = Math.floor((region.x1 - region.x0) / STEP) + 1, H = Math.floor((region.z1 - region.z0) / STEP) + 1;
  const hx = (i) => region.x0 + i * STEP, hz = (j) => region.z0 + j * STEP;
  const h = new Float32Array(W * H), ok = new Uint8Array(W * H), dry = new Uint8Array(W * H);
  const tanE = Math.tan(MAX_EDGE_DEG * Math.PI / 180) * STEP, tanC = Math.tan(MAX_CELL_DEG * Math.PI / 180);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = hx(i), z = hz(j), g = ground(x, z), k = j * W + i;
    h[k] = g;
    const sx = (ground(x + 0.8, z) - ground(x - 0.8, z)) / 1.6, sz = (ground(x, z + 0.8) - ground(x, z - 0.8)) / 1.6;
    const wd = waterAt ? waterAt(x, z).depth : (g < 0 ? -g : 0);
    dry[k] = wd <= 0.05 ? 1 : 0;
    // walkable: dry ground or wadeable water (deep pools and the sea block the flood fill)
    ok[k] = g > -0.5 && wd < 0.85 && Math.hypot(sx, sz) < tanC ? 1 : 0;
  }
  const reach = new Uint8Array(W * H);
  const si = Math.round((spawn.x - region.x0) / STEP), sj = Math.round((spawn.z - region.z0) / STEP);
  const q = [sj * W + si]; reach[q[0]] = 1;
  while (q.length) {
    const k = q.pop(), i = k % W, j = (k - i) / W;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      const nk = nj * W + ni;
      if (reach[nk] || !ok[nk] || Math.abs(h[nk] - h[k]) > tanE) continue;
      reach[nk] = 1; q.push(nk);
    }
  }
  // cairns: near the valley floor at a few points between the beach and the head of the valley
  const markers = [];
  for (const zt of [175, 40, -120, -290, -480]) {
    let best = null;
    for (let j = 0; j < H; j++) {
      const z = hz(j); if (Math.abs(z - zt) > 16) continue;
      for (let i = 0; i < W; i++) {
        const x = hx(i), k = j * W + i; if (!reach[k] || !dry[k] || Math.abs(x) > 200) continue;
        const score = h[k] + Math.abs(z - zt) * 0.1 + Math.abs(x) * 0.01;
        if (!best || score < best.score) best = { x, z, score };
      }
    }
    if (best) markers.push({ x: best.x + 3, z: best.z, kind: 'cairn' });
  }
  // lookout: highest reachable point on the west ridge near the coast (toward the next valley), else anywhere
  let look = null;
  for (const pass of [(x, z) => x < -150 && z > -250, (x, z) => z > -250, () => true]) {
    for (let k = 0; k < W * H; k++) {
      if (!reach[k] || !dry[k]) continue;
      const i = k % W, x = hx(i), z = hz((k - i) / W); if (!pass(x, z)) continue;
      if (!look || h[k] > look.h) look = { x, z, h: h[k] };
    }
    if (look && look.h > 60) break;
  }
  if (look) markers.push({ x: look.x, z: look.z, kind: 'lookout' });
  let reachable = 0; for (let k = 0; k < W * H; k++) reachable += reach[k];
  const isReachable = (x, z) => { const i = Math.round((x - region.x0) / STEP), j = Math.round((z - region.z0) / STEP); return i >= 0 && j >= 0 && i < W && j < H && reach[j * W + i] === 1; };
  return { markers, reachable, isReachable };
}

export function buildMarkers(ground, markers, gradientMap, rocks = []) {
  const group = new THREE.Group();
  const n = makeNoise(31);
  const stones = [];
  for (const m of markers) {
    const y0 = ground(m.x, m.z), count = m.kind === 'lookout' ? 6 : 4, base = m.kind === 'lookout' ? 0.75 : 0.5;
    let y = y0 - 0.1;
    for (let s = 0; s < count; s++) {
      const r = base * (1 - s / (count + 1.5));
      stones.push({ x: m.x + (n.rnd() - 0.5) * 0.15, y: y + r * 0.55, z: m.z + (n.rnd() - 0.5) * 0.15, r, rot: n.rnd() * 6 });
      y += r * 1.05;
    }
    m.top = y; m.y0 = y0; m.stoneStart = stones.length - count; m.stoneCount = count;
  }
  // river boulders share this instanced mesh (no extra draw calls)
  const rockStart = stones.length;
  for (const r of rocks) stones.push({ x: r.x, y: r.y, z: r.z, r: r.r, rot: n.rnd() * 6 });
  const geo = new THREE.IcosahedronGeometry(1, 0);
  const mat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap });
  const out = new THREE.MeshBasicMaterial({ color: 0x14213a, side: THREE.BackSide });
  const im = new THREE.InstancedMesh(geo, mat, stones.length), om = new THREE.InstancedMesh(geo, out, stones.length);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), E = new THREE.Euler();
  const stoneCol = new THREE.Color('#b9b2a4'), doneCol = new THREE.Color('#ffd86b'), rockCol = new THREE.Color('#8f8a86');
  stones.forEach((s, i) => {
    Q.setFromEuler(E.set(0, s.rot, 0)); P.set(s.x, s.y, s.z);
    S.set(s.r, s.r * 0.55, s.r); im.setMatrixAt(i, M.compose(P, Q, S));
    S.multiplyScalar(1.12); om.setMatrixAt(i, M.compose(P, Q, S));
    im.setColorAt(i, i >= rockStart ? rockCol : stoneCol);
  });
  im.computeBoundingSphere(); om.computeBoundingSphere();
  group.add(im, om);
  // lookout post with a pennant (one merged-ish mesh: post + flag share a toon material via groups is overkill; two tiny meshes)
  const look = markers.find((m) => m.kind === 'lookout');
  if (look) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.4, 6), new THREE.MeshToonMaterial({ color: '#7a4b2a', gradientMap }));
    post.position.set(look.x + 0.9, look.y0 + 1.2, look.z);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.45), new THREE.MeshBasicMaterial({ color: '#e2413b', side: THREE.DoubleSide }));
    flag.position.set(0.42, 0.9, 0); post.add(flag);
    group.add(post); group.userData.flag = flag;
  }
  // sparkle burst (one Points draw, only visible right after a pickup)
  const N = 48, sp = new Float32Array(N * 3), vel = new Float32Array(N * 3);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  // 4-point star sprite drawn in code (16x16 alpha)
  const SZ = 16, px = new Uint8Array(SZ * SZ * 4);
  for (let y = 0; y < SZ; y++) for (let x = 0; x < SZ; x++) {
    const u = (x + 0.5) / SZ * 2 - 1, v = (y + 0.5) / SZ * 2 - 1, r = Math.hypot(u, v);
    const a = Math.max(0, 1 - r * 1.6) + Math.max(0, 1 - Math.abs(u) * 9) * Math.max(0, 1 - Math.abs(v)) + Math.max(0, 1 - Math.abs(v) * 9) * Math.max(0, 1 - Math.abs(u));
    const k = (y * SZ + x) * 4; px[k] = px[k + 1] = px[k + 2] = 255; px[k + 3] = Math.min(255, Math.round(a * 255));
  }
  const star = new THREE.DataTexture(px, SZ, SZ, THREE.RGBAFormat); star.needsUpdate = true;
  const sparkle = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#fff3a8', map: star, size: 0.5, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  sparkle.visible = false; sparkle.frustumCulled = false; group.add(sparkle);
  let life = 0;
  function burst(x, y, z) {
    for (let i = 0; i < N; i++) {
      sp[i * 3] = x; sp[i * 3 + 1] = y; sp[i * 3 + 2] = z;
      const a = n.rnd() * Math.PI * 2, u = n.rnd();
      vel[i * 3] = Math.cos(a) * (1 + u * 2); vel[i * 3 + 1] = 2.5 + n.rnd() * 3; vel[i * 3 + 2] = Math.sin(a) * (1 + u * 2);
    }
    sg.attributes.position.needsUpdate = true; life = 1.3; sparkle.visible = true; sparkle.material.opacity = 1;
  }
  function markDone(m) {
    for (let i = 0; i < m.stoneCount; i++) im.setColorAt(m.stoneStart + i, doneCol);
    im.instanceColor.needsUpdate = true;
  }
  function update(dt, time) {
    if (group.userData.flag) group.userData.flag.rotation.y = Math.sin(time * 3) * 0.35;
    if (life <= 0) return;
    life -= dt;
    for (let i = 0; i < N; i++) {
      vel[i * 3 + 1] -= 6 * dt;
      sp[i * 3] += vel[i * 3] * dt; sp[i * 3 + 1] += vel[i * 3 + 1] * dt; sp[i * 3 + 2] += vel[i * 3 + 2] * dt;
    }
    sg.attributes.position.needsUpdate = true;
    sparkle.material.opacity = Math.max(0, life / 1.3);
    if (life <= 0) sparkle.visible = false;
  }
  return { group, burst, markDone, update, get sparkling() { return life > 0; } };
}
