import * as THREE from 'three';
import { makeBones, skinParts, M, segment, SpringBone } from './rig.js';

// The sidekick: a small, short-legged tan-and-white dog (white chest, white tail tip, perky ears).
// One skinned mesh with its outline baked in as an inverted hull = 1 draw call.
// Roosters: one instanced mesh (outline baked in too) = 1 draw call.

const T = '#d68f4a', W = '#f5efe4', K = '#1d1a19', PINK = '#d77a7a';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const DB = [
  ['root', -1, [0, 0.24, 0]], ['chest', 0, [0, 0.27, 0.13]], ['head', 1, [0, 0.35, 0.24]], ['earR', 2, [-0.045, 0.43, 0.25]], ['earL', 2, [0.045, 0.43, 0.25]],
  ['tail', 0, [0, 0.3, -0.19]], ['tailTip', 5, [0, 0.37, -0.24]],
  ['legFR', 1, [-0.065, 0.2, 0.14]], ['legFL', 1, [0.065, 0.2, 0.14]], ['legBR', 0, [-0.065, 0.2, -0.13]], ['legBL', 0, [0.065, 0.2, -0.13]],
].map(([name, parent, pos]) => ({ name, parent, pos }));
const DI = Object.fromEntries(DB.map((b, i) => [b.name, i]));
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function buildDog(gradientMap) {
  const root = new THREE.Group(), bones = makeBones(DB), parts = [];
  const add = (geo, color, m, bone, ink = 0.009) => parts.push({ geo, color, m, bone, ink });
  const S = () => new THREE.SphereGeometry(1, 7, 5);
  const body = (v) => { const t = sstep(-0.02, 0.1, v.z); return [[DI.chest, t], [DI.root, 1 - t]]; };
  add(S(), T, M(0, 0.25, 0, 0, 0, 0, 0.105, 0.098, 0.215), body);
  add(S(), W, M(0, 0.205, 0.05, 0, 0, 0, 0.08, 0.07, 0.15), body, 0.0);              // white belly
  add(S(), W, M(0, 0.27, 0.19, -0.3, 0, 0, 0.07, 0.085, 0.06), DI.chest, 0.007);     // white chest bib
  add(S(), T, M(0, 0.31, 0.18, -0.6, 0, 0, 0.068, 0.085, 0.07), DI.chest, 0.008);    // neck
  add(new THREE.SphereGeometry(0.085, 10, 7), T, M(0, 0.37, 0.265), DI.head);
  add(S(), W, M(0, 0.335, 0.335, 0, 0, 0, 0.048, 0.04, 0.065), DI.head, 0.007);       // muzzle
  add(S(), W, M(0, 0.415, 0.33, 0.4, 0, 0, 0.022, 0.05, 0.016), DI.head, 0.0);        // blaze
  add(new THREE.SphereGeometry(0.017, 8, 6), K, M(0, 0.352, 0.398), DI.head, 0.0);    // nose
  for (const sx of [-1, 1]) {
    add(new THREE.SphereGeometry(0.013, 8, 6), K, M(0.036 * sx, 0.39, 0.333), DI.head, 0);
    add(new THREE.ConeGeometry(0.036, 0.1, 5), T, M(0.045 * sx, 0.475, 0.25, -0.12, 0, -0.22 * sx), DI[sx < 0 ? 'earR' : 'earL'], 0.008);
    add(new THREE.ConeGeometry(0.02, 0.06, 4), PINK, M(0.044 * sx, 0.468, 0.262, -0.12, 0, -0.22 * sx), DI[sx < 0 ? 'earR' : 'earL'], 0);
  }
  for (const [n, x, z] of [['legFR', -0.065, 0.14], ['legFL', 0.065, 0.14], ['legBR', -0.065, -0.13], ['legBL', 0.065, -0.13]]) {
    const s = segment(V(x, 0.22, z), V(x, 0.035, z + 0.005), 0.034, 0.028, 7); add(s.geo, T, s.m, DI[n], 0.008);
    add(S(), W, M(x, 0.022, z + 0.018, 0, 0, 0, 0.032, 0.022, 0.045), DI[n], 0.007);  // white paws
  }
  const tl = segment(V(0, 0.3, -0.19), V(0, 0.39, -0.25), 0.024, 0.02, 7); add(tl.geo, T, tl.m, (v) => { const t = sstep(0.31, 0.37, v.y); return [[DI.tailTip, t], [DI.tail, 1 - t]]; }, 0.008);
  add(new THREE.SphereGeometry(0.026, 8, 6), W, M(0, 0.405, -0.262), DI.tailTip, 0.008); // white tail tip
  const { geo } = skinParts(parts, { bake: true });
  const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap }));
  root.add(bones[0]); root.add(mesh); root.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(bones)); mesh.frustumCulled = false; mesh.name = 'dog';
  root.userData = { bones, mesh, tris: geo.index.count / 3 };
  return root;
}

export class Dog {
  constructor(scene, gradientMap, { ground, waterAt, bounds, obstacles = [] }) {
    this.mesh = buildDog(gradientMap); scene.add(this.mesh);
    this.b = this.mesh.userData.bones; this.ground = ground; this.waterAt = waterAt; this.bounds = bounds; this.obstacles = obstacles;
    this.pos = new THREE.Vector3(); this.yaw = 0; this.v = 0; this.phase = 0; this.t = 0;
    this.state = 'follow'; this.side = 1; this.sideT = 6; this.heroIdle = 0; this.sniffSpot = null; this.sniffT = 0;
    this.barkT = 0; this.barkCd = 2; this.barkAt = null; this.paddling = false; this.progress = { d: 0, t: 0 };
    this.stats = { teleports: 0, barks: 0, sniffs: 0, maxFollow: 0, waits: 0 }; this.onBark = null; this.waitAt = null;
    const sp = (n, o) => new SpringBone(this.b[DI[n]], o);
    this.ears = [sp('earR', { dir: [0, 1, 0], len: 0.08, k: 120, c: 7, max: 0.6 }), sp('earL', { dir: [0, 1, 0], len: 0.08, k: 120, c: 7, max: 0.6 })];
    this.tail = sp('tailTip', { dir: [0, 0.8, -0.6], len: 0.08, k: 70, c: 5, max: 0.8 });
  }
  place(x, z) { this.pos.set(x, this.ground(x, z), z); this.v = 0; this.progress = { d: 0, t: 0 }; }
  // v0.16 the breeze flicks the ears
  wind(dt, t, w) { const a = 2.6 * w * dt; this.ears.forEach((s, i) => { const ph = t * 3.1 + i * 2.2; s.kick(a * (0.8 + 0.7 * Math.sin(ph)), 0, a * 0.5 * Math.cos(ph * 1.4)); }); }
  teleportNear(h) {
    const fx = Math.sin(h.facing), fz = Math.cos(h.facing);
    for (const [b, s] of [[3, 0.8], [3, -0.8], [2, 1.5], [1.5, -1.5], [0.5, 1.2]]) {
      const x = h.x - fx * b + fz * s, z = h.z - fz * b - fx * s;
      if (this.waterAt(x, z).depth < 0.25) { this.place(x, z); this.stats.teleports++; return; }
    }
    this.place(h.x, h.z); this.stats.teleports++;
  }
  update(dt, h, env = {}) {
    this.t += dt; const p = this.pos, dx = h.x - p.x, dz = h.z - p.z, d = Math.hypot(dx, dz);
    this.heroIdle = h.speed < 0.25 && !env.swing ? this.heroIdle + dt : 0;
    if (d > 40) { this.teleportNear(h); return this.pose(dt, 0); }
    // stuck: far away and not closing in for a while
    this.progress.t += dt; if (this.progress.t > 2.5) { if (d > 5 && d > this.progress.d - 0.5 && !env.swing) { this.teleportNear(h); return this.pose(dt, 0); } this.progress = { d, t: 0 }; }
    if ((this.sideT -= dt) < 0) { this.side = -this.side; this.sideT = 5 + Math.random() * 6; }
    if (this.barkCd > 0) this.barkCd -= dt;
    let tx = p.x, tz = p.z, cap = 1.6, face = null;
    const fx = Math.sin(h.facing), fz = Math.cos(h.facing);
    // roosters: bark at one that's close
    if (this.barkT <= 0 && this.barkCd <= 0 && env.roosters && !this.paddling && !env.swing && !env.ride) {
      const r = env.roosters.nearest(p.x, p.z, 7);
      if (r) { this.barkT = 0.75; this.barkCd = 4; this.barkAt = r; this.barked = false; }
    }
    if (this.barkT > 0) {
      this.state = 'bark'; this.barkT -= dt; face = Math.atan2(this.barkAt.x - p.x, this.barkAt.z - p.z);
      if (!this.barked && this.barkT < 0.62) { this.barked = true; this.stats.barks++; env.roosters.scare(this.barkAt, p.x, p.z); if (this.onBark) this.onBark(this); }
      cap = 0;
    } else if (env.ride) {
      // v0.12 hog rider: gallop alongside the hog, barking the whole way
      const R = env.ride, s = this.side, rx = Math.cos(R.yaw), rz = -Math.sin(R.yaw);
      this.state = 'run'; tx = R.x + rx * 1.9 * s - Math.sin(R.yaw) * 0.4; tz = R.z + rz * 1.9 * s - Math.cos(R.yaw) * 0.4;
      cap = Math.min(10, Math.max(3, R.v * 1.3 + 2.5)); this.sideT = Math.max(this.sideT, 2);
      this.rideBarkT = (this.rideBarkT ?? 0.8) - dt;
      if (this.rideBarkT <= 0 && !this.paddling) { this.rideBarkT = 1.7 + Math.random() * 0.9; this.yap = 0.35; this.stats.barks++; this.stats.rideBarks = (this.stats.rideBarks || 0) + 1; if (this.onBark) this.onBark(this); }
    } else if (env.swing) {
      // wait at the launch deck while the hero swings
      this.state = 'wait'; const g = env.swing.grabAt, u = env.swing.u; tx = g.x - u.x * 1.4; tz = g.z - u.z * 1.4; cap = Math.max(2, Math.min(7, Math.hypot(tx - p.x, tz - p.z) * 1.5));
      face = Math.atan2(u.x, u.z); this.waitAt = { x: tx, z: tz };
    } else if (this.heroIdle > 2.5 && d < 9) {
      // sniff around near the hero
      if (this.sniffSpot && Math.hypot(this.sniffSpot.x - h.x, this.sniffSpot.z - h.z) > 6) this.sniffSpot = null;   // the hero moved (or teleported) away
      if (!this.sniffSpot || (this.sniffT <= 0 && Math.hypot(this.sniffSpot.x - p.x, this.sniffSpot.z - p.z) < 0.5 && this.sniffDone)) {
        const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 2.5;
        const x = h.x + Math.cos(a) * r, z = h.z + Math.sin(a) * r;
        if (this.waterAt(x, z).depth < 0.1) { this.sniffSpot = { x, z }; this.sniffT = 2 + Math.random() * 1.5; this.sniffDone = false; }
      }
      tx = this.sniffSpot ? this.sniffSpot.x : p.x; tz = this.sniffSpot ? this.sniffSpot.z : p.z; cap = 1.1;
      const at = Math.hypot(tx - p.x, tz - p.z) < 0.5;
      this.state = at ? 'sniff' : 'follow';
      if (at) { if (!this.sniffDone && this.sniffT > 0) { this.sniffT -= dt; if (this.sniffT <= 0) { this.sniffDone = true; this.stats.sniffs++; } } }
    } else {
      this.sniffSpot = null; this.state = 'follow';
      tx = h.x - fx * 2.7 + fz * 0.9 * this.side; tz = h.z - fz * 2.7 - fx * 0.9 * this.side;
      cap = d > 6 ? 7.5 : Math.max(1.5, h.speed * 1.12 + 0.5);
      if (d < 2.2) cap = Math.min(cap, 0.6);
    }
    const ex = tx - p.x, ez = tz - p.z, el = Math.hypot(ex, ez);
    const want = el < 0.35 ? 0 : Math.min(cap, el * 1.8);
    this.v += (want - this.v) * Math.min(1, dt * (want > this.v ? 4 : 7));
    if (el > 0.05 && this.v > 0.05) {
      let nx = p.x + ex / el * this.v * dt, nz = p.z + ez / el * this.v * dt;
      for (const o of this.obstacles) { const ox = nx - o.x, oz = nz - o.z, ol = Math.hypot(ox, oz), r = o.r + 0.25; if (ol < r && ol > 1e-4) { nx = o.x + ox / ol * r; nz = o.z + oz / ol * r; } }
      const B = this.bounds; nx = Math.max(B.x0, Math.min(B.x1, nx)); nz = Math.max(B.z0, Math.min(B.z1, nz));
      p.x = nx; p.z = nz;
      face = face ?? Math.atan2(ex, ez);
    } else if (face === null && this.state !== 'sniff') face = Math.atan2(dx, dz);
    if (face !== null) { let a = face - this.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); this.yaw += a * Math.min(1, dt * 8); }
    const w = this.waterAt(p.x, p.z); this.paddling = w.depth > 0.28;
    p.y = this.paddling ? w.level - 0.2 : this.ground(p.x, p.z);
    if (this.paddling) this.v = Math.min(this.v, 1.4);
    this.stats.maxFollow = Math.max(this.stats.maxFollow, d);
    if (this.state === 'wait' && el < 0.6) this.stats.waits++;
    return this.pose(dt, this.v);
  }
  pose(dt, v) {
    const b = this.b, t = this.t, m = this.mesh;
    m.position.copy(this.pos); m.rotation.set(0, this.yaw, 0);
    const gallop = v > 3.2, sit = this.state === 'wait' && v < 0.3, sniff = this.state === 'sniff', bark = this.state === 'bark';
    this.phase += (this.paddling ? 11 : v < 0.05 ? 0 : Math.min(16, 6 + v * 3.2)) * dt;
    const ph = this.phase, A = this.paddling ? 0.7 : Math.min(0.75, v * 0.42);
    let fr = Math.sin(ph) * A, fl = -fr, br = -fr, bl = fr, rootY = 0, rootX = 0, headX = 0, chestX = 0;
    if (gallop) { fr = Math.sin(ph) * 0.8; fl = Math.sin(ph + 0.5) * 0.8; br = Math.sin(ph + 2.2) * 0.85; bl = Math.sin(ph + 2.7) * 0.85; rootX = 0.1 * Math.sin(ph + 1); rootY = 0.025 * Math.abs(Math.sin(ph)); }
    else rootY = 0.012 * Math.abs(Math.cos(ph)) * Math.min(1, v);
    if (sit) { rootX = -0.5; rootY = -0.04; br = bl = -1.1; fr = fl = 0.5; headX = -0.15; }
    if (sniff) { headX = 0.55 + Math.sin(t * 15) * 0.07; chestX = 0.15; }
    if (bark) { const k = Math.max(0, Math.sin((0.75 - this.barkT) / 0.75 * Math.PI * 3)); headX = -0.35 * k; chestX = -0.08 * k; rootY = 0.01 * k; }
    if (this.yap > 0) { this.yap -= dt; const k = Math.max(0, Math.sin((0.35 - this.yap) / 0.35 * Math.PI * 2)); headX -= 0.4 * k; }
    if (this.paddling) { headX = -0.35; }
    if (!sit && !sniff && !bark && v < 0.05) headX = -0.1 + Math.sin(t * 0.7) * 0.05;
    b[DI.root].position.y = 0.24 + rootY; b[DI.root].rotation.x = rootX;
    b[DI.chest].rotation.x = chestX; b[DI.head].rotation.set(headX, sniff ? Math.sin(t * 2.2) * 0.3 : 0, 0);
    b[DI.legFR].rotation.x = fr; b[DI.legFL].rotation.x = fl; b[DI.legBR].rotation.x = br; b[DI.legBL].rotation.x = bl;
    const wag = sniff || this.state === 'wait' || v < 0.1 ? 14 : 8;
    b[DI.tail].rotation.set(-0.2, Math.sin(t * wag) * 0.55, 0);
    m.updateMatrixWorld(true);
    for (const s of this.ears) s.update(dt); this.tail.update(dt);
  }
  headWorld(out = new THREE.Vector3()) { return this.b[DI.head].getWorldPosition(out); }
}

// ---------------- roosters ----------------
function roosterGeo() {
  const parts = [], add = (geo, color, m, ink = 0.008) => parts.push({ geo, color, m, bone: 0, ink });
  const S = () => new THREE.SphereGeometry(1, 6, 4);
  add(S(), '#b4462a', M(0, 0.25, 0, -0.25, 0, 0, 0.1, 0.11, 0.14));
  add(S(), '#d9852b', M(0, 0.37, 0.085, 0, 0, 0, 0.058, 0.066, 0.06));
  for (let i = 0; i < 3; i++) add(new THREE.SphereGeometry(0.022, 5, 3), '#d8262b', M(0, 0.435 - i * 0.004, 0.06 + i * 0.026), 0.005);
  add(new THREE.SphereGeometry(0.02, 6, 4), '#d8262b', M(0, 0.325, 0.13), 0.004);
  add(new THREE.ConeGeometry(0.016, 0.045, 5), '#f0c23a', M(0, 0.37, 0.155, Math.PI / 2, 0, 0), 0.004);
  for (const sx of [-1, 1]) {
    add(new THREE.SphereGeometry(0.009, 5, 4), '#111111', M(0.04 * sx, 0.385, 0.118), 0);
    add(S(), '#7d2f1c', M(0.088 * sx, 0.25, -0.01, 0.2, 0, 0, 0.03, 0.07, 0.1), 0.006);
    const l = segment(V(0.03 * sx, 0.16, 0), V(0.032 * sx, 0.0, 0.01), 0.008, 0.007, 4); add(l.geo, '#e0a72c', l.m, 0.004);
  }
  for (let i = 0; i < 3; i++) add(S(), i === 1 ? '#1f4a3a' : '#152a24', M((i - 1) * 0.03, 0.36 + i * 0.012, -0.13, -0.9 + i * 0.15, 0, (i - 1) * 0.3, 0.025, 0.13, 0.04), 0.006);
  return skinParts(parts, { bake: true }).geo;
}
export class Roosters {
  constructor(scene, gradientMap, spots, ground) {
    const geo = roosterGeo(); ['skinIndex', 'skinWeight'].forEach((a) => geo.deleteAttribute(a));
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap }), Math.max(1, spots.length));
    this.mesh.name = 'roosters'; this.mesh.frustumCulled = false; scene.add(this.mesh);
    this.ground = ground; this.list = spots.map((s, i) => ({ i, x: s.x, z: s.z, y: ground(s.x, s.z), yaw: Math.random() * 6.28, state: 'idle', t: Math.random() * 5, scared: 0, flights: 0, from: null, to: null }));
    this.mesh.count = this.list.length; this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.s = new THREE.Vector3(1, 1, 1); this.v = new THREE.Vector3();
    this.tris = geo.index.count / 3; this.update(0);
  }
  nearest(x, z, r) { let best = null, bd = r; for (const c of this.list) { if (c.state !== 'idle' || c.scared > 0) continue; const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = c; } } return best; }
  scare(c, fx, fz) {
    const dx = c.x - fx, dz = c.z - fz, dl = Math.hypot(dx, dz) || 1, a = Math.atan2(dx / dl, dz / dl) + (Math.random() - 0.5) * 0.8, L = 6 + Math.random() * 3;
    c.state = 'flee'; c.t = 0; c.from = { x: c.x, z: c.z, y: c.y }; c.to = { x: c.x + Math.sin(a) * L, z: c.z + Math.cos(a) * L }; c.to.y = this.ground(c.to.x, c.to.z); c.yaw = a; c.flights++;
  }
  // only roosters within 70 m of the camera target are drawn (instance slots are packed nearest-first)
  update(dt, near = null) {
    let slot = 0;
    for (const c of this.list) {
      c.t += dt; if (c.scared > 0) c.scared -= dt;
      let pitch = 0, roll = 0, lift = 0, sy = 1;
      if (c.state === 'flee') {
        const k = Math.min(1, c.t / 1.3); c.x = c.from.x + (c.to.x - c.from.x) * k; c.z = c.from.z + (c.to.z - c.from.z) * k;
        c.y = c.from.y + (c.to.y - c.from.y) * k; lift = Math.sin(k * Math.PI) * 1.5; roll = Math.sin(c.t * 40) * 0.35; pitch = -0.3; sy = 1 + Math.sin(c.t * 40) * 0.08;
        if (k >= 1) { c.state = 'idle'; c.scared = 12; c.t = 0; }
      } else {
        const pk = (c.t % 3.2); pitch = pk < 0.5 ? Math.sin(pk / 0.5 * Math.PI) * 0.7 : 0;          // peck at the ground
        if (pk > 3.1) c.yaw += (Math.random() - 0.5) * 1.5 * dt * 10;
        c.y = this.ground(c.x, c.z);
      }
      this.e.set(pitch, c.yaw, roll, 'YXZ'); this.q.setFromEuler(this.e); this.s.set(1, sy, 1);
      if (near && Math.hypot(c.x - near.x, c.z - near.z) > 70) continue;
      this.m4.compose(this.v.set(c.x, c.y + lift, c.z), this.q, this.s); this.mesh.setMatrixAt(slot++, this.m4);
    }
    this.mesh.count = slot; this.mesh.visible = slot > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
