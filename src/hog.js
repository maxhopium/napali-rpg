import * as THREE from 'three';

// v0.12 wild boars + the hog rider. Feral pigs root through the valley's alien (non-native) forest.
// Sneak up (hold C), feed a guava or mountain apple from your pouch (camp at the Shack or better), then ride (E).
// One InstancedMesh (one draw call, hidden when empty) draws at most 3 boars; legs and head swing in the vertex shader.
export const RIDE_V = 6.0, CHARGE_V = 7.2, FLEE_V = 5.5;
export const HOG_MAX_V = 9.0;   // anti-cheat: a mounted stretch can't beat len / 9 m/s (charge 7.2 m/s + downhill margin)
export const TAME_CAMP = 2;      // camp level 2 = the Shack
export const FEED_R = 2.6, MOUNT_R = 2.8, ACTIVE = 3;
// how far (m) each thing the hiker does can be heard
export const NOISE = { Riding: 18, Running: 13, Sliding: 10, Skidding: 9, Wading: 8, Walking: 7, Climbing: 6, Swimming: 5, Blocked: 4, Idle: 2.5, Sneaking: 1.4, Crouching: 1.2 };
export const HOG_SLOPE = 28, HOG_WADE = 0.15, HOG_BAIL = 0.9;
const SIGHT = 10, SIGHT_SNEAK = 3.5, SIGHT_COS = Math.cos(1.05), WAKE_R = 90, TAU = Math.PI * 2;
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// ---------- one merged, vertex-coloured boar (+z forward, ~0.85 m at the shoulder, ~1.5 m long) ----------
function hogGeometry() {
  const parts = [];
  const M = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  const add = (geo, color, part, pivot, m) => { const g = geo.index ? geo.toNonIndexed() : geo; g.applyMatrix4(m); parts.push({ g, c: new THREE.Color(color), part, pivot }); };
  const NECK = [0, 0.68, 0.5];
  add(new THREE.IcosahedronGeometry(1, 1), '#3b2c25', 0, [0, 0, 0], M(0, 0.6, -0.05, 0.34, 0.33, 0.72));          // barrel body
  add(new THREE.IcosahedronGeometry(1, 0), '#241a16', 0, [0, 0, 0], M(0, 0.8, 0.22, 0.22, 0.19, 0.42, -0.15));    // bristly shoulder ridge
  add(new THREE.CylinderGeometry(0.09, 0.23, 0.56, 7), '#46352d', 5, NECK, M(0, 0.6, 0.78, 1, 1, 1, Math.PI / 2 + 0.3));   // wedge head
  add(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 7), '#9b7468', 5, NECK, M(0, 0.52, 1.05, 1, 1, 1, Math.PI / 2 + 0.3));    // snout disc
  for (const s of [-1, 1]) {
    add(new THREE.ConeGeometry(0.025, 0.15, 4), '#efe4c8', 5, NECK, M(0.085 * s, 0.53, 0.98, 1, 1, 1, 0.35, 0, -0.25 * s));  // tusks
    add(new THREE.TetrahedronGeometry(0.085), '#1e1512', 5, NECK, M(0.12 * s, 0.8, 0.62, 1, 1.5, 0.7));                  // ears
    add(new THREE.TetrahedronGeometry(0.03), '#0b0807', 5, NECK, M(0.115 * s, 0.68, 0.8));                                // eyes
  }
  // legs: 1 front-left, 2 front-right, 3 back-left, 4 back-right; hips at y 0.52 (trot: 1+4 together, 2+3 together)
  [[0.17, 0.4, 1], [-0.17, 0.4, 2], [0.17, -0.48, 3], [-0.17, -0.48, 4]].forEach(([x, z, p]) => add(new THREE.BoxGeometry(0.12, 0.52, 0.14), '#2b201b', p, [x, 0.52, z], M(x, 0.27, z)));
  add(new THREE.ConeGeometry(0.03, 0.3, 4), '#241a16', 0, [0, 0, 0], M(0, 0.62, -0.8, 1, 1, 1, -2.3));             // tail
  let nv = 0; for (const p of parts) nv += p.g.attributes.position.count;
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), A = new Float32Array(nv), V = new Float32Array(nv * 3); let o = 0;
  for (const p of parts) { const g = p.g, n = g.attributes.position.count; if (!g.attributes.normal) g.computeVertexNormals();
    P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3);
    for (let i = 0; i < n; i++) { C[(o + i) * 3] = p.c.r; C[(o + i) * 3 + 1] = p.c.g; C[(o + i) * 3 + 2] = p.c.b; A[o + i] = p.part; V.set(p.pivot, (o + i) * 3); }
    o += n; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
  geo.setAttribute('aPart', new THREE.BufferAttribute(A, 1)); geo.setAttribute('aPivot', new THREE.BufferAttribute(V, 3));
  geo.computeBoundingSphere();
  return geo;
}
function hogMaterial(grad) {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: grad });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute float aPart; attribute vec3 aPivot; attribute vec3 iGait;\n' +
      'vec3 hogRot(vec3 p, vec3 pv, float a) { vec3 q = p - pv; float c = cos(a), s = sin(a); return pv + vec3(q.x, c * q.y - s * q.z, s * q.y + c * q.z); }\n' +
      sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position;\n' +
        'if (aPart > 0.5 && aPart < 4.5) { float off = (aPart < 1.5 || aPart > 3.5) ? 0.0 : 3.14159; transformed = hogRot(position, aPivot, iGait.y * sin(iGait.x + off)); }\n' +
        'else if (aPart > 4.5) transformed = hogRot(position, aPivot, iGait.z);');
  };
  m.customProgramCacheKey = () => 'hog-v012';
  return m;
}

export class Hogs {
  constructor(o) {
    Object.assign(this, o); // scene, grad, demW, ground, waterAt, rocks, jungle, quality, player, sfx, obstacles
    this.time = 0;
    this.homes = this.planHomes();
    this.boars = this.homes.map((h, i) => ({ i, home: h, x: h.x, z: h.z, y: this.ground(h.x, h.z), yaw: h.yaw, mode: 'root', aware: 0, phase: i * 1.7, amp: 0, head: 0.45, v: 0, fleeT: 0,
      wT: 0, wx: h.x, wz: h.z, gruntT: 2 + i, lastDry: { x: h.x, z: h.z }, bob: 0, pitch: 0, active: false, d: 1e9, align: 1 }));
    this.tame = null; this.riding = false; this.chargeT = 0; this.chargeCd = 0; this.sprintPrev = false; this.squealCd = 0; this.blockCd = 0;
    this.context = ''; this.target = null; this.hint = false; this.lastCrash = null; this.hidden = false; this.drawn = 0;
    this.stats = { tamed: 0, feeds: 0, crashes: 0, bails: 0, flees: 0, mounts: 0, dismounts: 0, maxSpeed: 0, blocked: 0, charges: 0, squeals: 0, rideTime: 0, rideDist: 0 };
    this.geo = hogGeometry(); this.tris = this.geo.attributes.position.count / 3;
    this.gait = new THREE.InstancedBufferAttribute(new Float32Array(ACTIVE * 3), 3); this.gait.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute('iGait', this.gait);
    this.mesh = new THREE.InstancedMesh(this.geo, hogMaterial(this.grad), ACTIVE); this.mesh.name = 'hogs'; this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.visible = false;
    this.scene.add(this.mesh);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1);
    this._f = new THREE.Frustum(); this._pm = new THREE.Matrix4(); this._sp = new THREE.Sphere();
  }
  // homes 7-13 m off the trail on dry, gentle ground in alien forest / shrubland (falls back to any dry flat spot)
  planHomes() {
    const t = this.demW.trail, L = t.TS[t.TS.length - 1], out = [], N = 7;
    const lcOk = (x, z) => { const lc = this.jungle && this.jungle.lcAt ? this.jungle.lcAt(x, z) : null; return !lc || !lc.group || lc.group === 'alienForest' || lc.group === 'alienShrub'; };
    for (let i = 0; i < N; i++) {
      const s = 160 + (L - 520) * i / (N - 1); let k = 0; while (k < t.TS.length - 2 && t.TS[k] < s) k++;
      const tx = t.TX[k + 1] - t.TX[k], tz = t.TZ[k + 1] - t.TZ[k], tl = Math.hypot(tx, tz) || 1, g0 = this.ground(t.TX[k], t.TZ[k]);
      for (const strict of [true, false]) {
        let got = null;
        for (const off of [9, -9, 11, -11, 7.5, -7.5, 13, -13]) {
          const x = t.TX[k] - tz / tl * off, z = t.TZ[k] + tx / tl * off;
          if (this.waterAt(x, z).depth > 0 || this.slopeDeg(x, z) > 14 || Math.abs(this.ground(x, z) - g0) > 4 || this.rockAt(x, z)) continue;
          if (strict && !lcOk(x, z)) continue;
          got = { x, z, s, k, yaw: (i * 2.4) % TAU, lc: lcOk(x, z) }; break;
        }
        if (got) { out.push(got); break; }
      }
    }
    return out;
  }
  slopeDeg(x, z) { const g = this.ground; return Math.atan(Math.hypot(g(x + 1, z) - g(x - 1, z), g(x, z + 1) - g(x, z - 1)) / 2) * 180 / Math.PI; }
  rockAt(x, z) { return this.rocks ? this.rocks.topAt(x, z) > this.ground(x, z) + 0.3 : false; }
  squeal() { if (this.squealCd > 0) return; this.squealCd = 0.8; this.stats.squeals++; this.sfx('squeal'); }

  // c: { pos, facing, state, sneak, camp, fruit, time, riding }
  update(dt, c) {
    const P = c.pos; this.time = c.time; this.squealCd -= dt; this.hint = false;
    for (const b of this.boars) b.d = Math.hypot(b.x - P.x, b.z - P.z);
    const order = this.boars.filter((b) => b !== this.tame).sort((a, b) => a.d - b.d), nWild = this.tame ? ACTIVE - 1 : ACTIVE;
    order.forEach((b, i) => { b.active = i < nWild && b.d < WAKE_R; });
    for (const b of order) if (b.active) this.wild(b, dt, c);
    if (this.tame) { this.tame.active = true; if (!this.riding) this.follow(this.tame, dt, c); }
    this.context = ''; this.target = null;
    if (!this.riding) {
      if (this.tame && this.tame.d < MOUNT_R) { this.context = 'ride'; this.target = this.tame; }
      else {
        const b = order.find((q) => q.active && q.mode !== 'flee' && q.d < FEED_R);
        if (b) { this.target = b; this.context = c.camp < TAME_CAMP ? 'locked' : c.fruit > 0 ? 'feed' : 'nofruit'; }
      }
      if (c.camp < TAME_CAMP && order.some((q) => q.active && q.d < 12)) this.hint = true;
    }
  }
  wild(b, dt, c) {
    const P = c.pos, dx = P.x - b.x, dz = P.z - b.z, d = b.d;
    const r = NOISE[c.riding ? 'Riding' : c.state] ?? 6, heard = d < r;
    const cosA = d > 1e-3 ? (dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw)) / d : 1, seen = cosA > SIGHT_COS && d < (c.sneak ? SIGHT_SNEAK : SIGHT);
    let gain = 0;
    if (heard) gain += 1.6 + 3 * (1 - d / r);
    if (seen) gain += c.sneak ? 0.3 : 1.4;
    if (c.sneak && c.fruit > 0 && d < 4) gain *= 0.5; // a ripe guava in your hand buys you a moment
    if (b.mode !== 'flee') b.aware = gain > 0 ? b.aware + gain * dt : Math.max(0, b.aware - 0.35 * dt);
    if (b.mode !== 'flee' && b.aware >= 1) { b.mode = 'flee'; b.fleeT = 4.5; this.stats.flees++; this.squeal(); }
    else if (b.mode === 'root' && b.aware > 0.35) b.mode = 'alert';
    else if (b.mode === 'alert' && b.aware < 0.2) b.mode = 'root';
    let want = 0, ty = b.yaw, turn = 2.5;
    if (b.mode === 'flee') {
      b.fleeT -= dt; ty = Math.atan2(-dx, -dz); want = FLEE_V; turn = 5;
      if ((b.fleeT <= 0 && d > 18) || b.fleeT < -6) { b.mode = 'root'; b.aware = 0.2; b.wT = 0; }
    } else if (b.mode === 'alert') { ty = Math.atan2(dx, dz); turn = 3; }
    else {
      b.wT -= dt;
      if (b.wT <= 0) { const a = Math.random() * TAU, rr = 1 + Math.random() * 4; b.wx = b.home.x + Math.cos(a) * rr; b.wz = b.home.z + Math.sin(a) * rr; b.wT = 3 + Math.random() * 4; }
      const ex = b.wx - b.x, ez = b.wz - b.z, el = Math.hypot(ex, ez);
      if (el > 0.4) { ty = Math.atan2(ex, ez); want = el > 8 ? 1.4 : 0.5; }
      if ((b.gruntT -= dt) <= 0) { b.gruntT = 3 + Math.random() * 4; if (d < 16) this.sfx('grunt', 1 - d / 16); }
    }
    this.steer(b, ty, want, dt, turn);
    b.phase += b.v * (b.mode === 'flee' ? 3.2 : 4) * dt; b.amp = Math.min(0.75, b.v * 0.22); b.bob = 0; b.pitch = 0;
    const headT = b.mode === 'root' ? 0.45 + 0.12 * Math.sin(c.time * 5 + b.i) : b.mode === 'alert' ? -0.25 : -0.1;
    b.head += (headT - b.head) * Math.min(1, dt * 6);
  }
  follow(b, dt, c) {
    const P = c.pos, f = c.facing, tx = P.x - Math.sin(f) * 2.4 - Math.cos(f) * 1.2, tz = P.z - Math.cos(f) * 2.4 + Math.sin(f) * 1.2;
    const ex = tx - b.x, ez = tz - b.z, el = Math.hypot(ex, ez);
    if (b.d > 45 && this.okStep(b, tx, tz, true)) { b.x = tx; b.z = tz; this.settle(b); b.v = 0; return; }
    this.steer(b, el > 0.4 ? Math.atan2(ex, ez) : Math.atan2(P.x - b.x, P.z - b.z), el > 0.6 ? Math.min(6, el * 1.6) : 0, dt, 5);
    b.phase += b.v * 4 * dt; b.amp = Math.min(0.75, b.v * 0.22); b.head += (-0.05 - b.head) * Math.min(1, dt * 6); b.bob = 0; b.pitch = 0;
  }
  steer(b, ty, want, dt, turn) {
    b.yaw = wrapA(b.yaw + Math.max(-turn * dt, Math.min(turn * dt, wrapA(ty - b.yaw))));
    b.v += (want - b.v) * Math.min(1, dt * (want > b.v ? 3 : 5));
    if (b.v < 0.01) { b.v = 0; this.settle(b); return; }
    const step = b.v * dt; let nx = b.x + Math.sin(b.yaw) * step, nz = b.z + Math.cos(b.yaw) * step;
    if (!this.okStep(b, nx, nz)) {
      let done = false;
      for (const da of [0.6, -0.6, 1.2, -1.2]) { const a = b.yaw + da, x = b.x + Math.sin(a) * step, z = b.z + Math.cos(a) * step; if (this.okStep(b, x, z)) { nx = x; nz = z; b.yaw = wrapA(b.yaw + da * 0.3); done = true; break; } }
      if (!done) { b.v *= 0.3; b.wT = 0; this.settle(b); return; }
    }
    b.x = nx; b.z = nz; this.settle(b);
  }
  okStep(b, x, z, jump) {
    const B = this.demW.bounds; if (x < B.x0 + 8 || x > B.x1 - 8 || z < B.z0 + 8 || z > B.z1 - 8) return false;
    if (this.waterAt(x, z).depth > 0.3 || this.rockAt(x, z)) return false;
    if (jump) return true;
    const rise = this.ground(x, z) - this.ground(b.x, b.z), run = Math.hypot(x - b.x, z - b.z) || 1e-4; return rise / run < Math.tan(32 * Math.PI / 180);
  }
  settle(b) { b.y = this.ground(b.x, b.z); }

  // ---------- actions ----------
  feed(kind) {
    const b = this.target; if (!b || this.context !== 'feed') return false;
    if (this.tame && this.tame !== b) { this.tame.mode = 'root'; this.tame.aware = 0; } // the old friend wanders home
    b.mode = 'tame'; b.aware = 0; b.v = 0; b.yaw = Math.atan2(this.player.pos.x - b.x, this.player.pos.z - b.z); this.tame = b;
    this.stats.tamed++; this.stats.feeds++; this.sfx('grunt', 1); if (this.onTame) this.onTame(b, kind); return true;
  }
  mount() { if (this.context !== 'ride' || !this.tame) return false; this.riding = true; this.stats.mounts++; this.chargeT = 0; this.chargeCd = 0; this.tame.v = 0; this.tame.yaw = this.player.facing; this.squeal(); return true; }
  dismount() {
    if (!this.riding) return false; const b = this.tame, P = this.player; this.riding = false; this.stats.dismounts++;
    const rx = Math.cos(b.yaw), rz = -Math.sin(b.yaw); let spot = null;
    for (const s of [1.3, -1.3, 2, -2]) { const x = b.x + rx * s, z = b.z + rz * s; if (this.waterAt(x, z).depth < 0.3 && !this.rockAt(x, z) && Math.abs(this.ground(x, z) - b.y) < 1) { spot = { x, z }; break; } }
    if (!spot) spot = { x: b.x - Math.sin(b.yaw) * 1.5, z: b.z - Math.cos(b.yaw) * 1.5 };
    P.spawn(spot.x, spot.z); P.facing = b.yaw; P.state = 'Idle'; P.speed = 0; P.vel.set(0, 0, 0); b.v = 0; b.bob = 0; b.pitch = 0; return true;
  }
  bail() {
    const b = this.tame, P = this.player; this.riding = false; this.stats.bails++;
    const vx = Math.sin(b.yaw) * b.v, vz = Math.cos(b.yaw) * b.v;
    P.spawn(b.x, b.z); P.setCarry(vx * 0.5, vz * 0.5); P.state = P.water.depth > 0.9 ? 'Swimming' : 'Wading';
    b.x = b.lastDry.x; b.z = b.lastDry.z; this.settle(b); b.v = 0; b.bob = 0; b.pitch = 0; this.squealCd = 0; this.squeal();
    if (this.onBail) this.onBail(b);
  }
  // mounted movement: the hog carries the hiker (player.update is skipped while riding)
  ride(dt, mv, sprint) {
    const b = this.tame, P = this.player; if (!b) { this.riding = false; return; }
    const mag = Math.min(1, Math.hypot(mv.x, mv.z));
    if (mag > 0.05) { const da = wrapA(Math.atan2(mv.x, mv.z) - b.yaw), turn = (b.v < 2 ? 4.5 : 3.2) * dt; b.yaw = wrapA(b.yaw + Math.max(-turn, Math.min(turn, da))); b.align = Math.max(0.25, Math.cos(da)); } else b.align = 1;
    if (sprint && !this.sprintPrev && this.chargeCd <= 0 && mag > 0.05) { this.chargeT = 1.4; this.chargeCd = 3.5; this.stats.charges++; this.squealCd = 0; this.squeal(); if (this.onCharge) this.onCharge(b); }
    this.sprintPrev = !!sprint; this.chargeT -= dt; this.chargeCd -= dt;
    const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw), g0 = this.ground(b.x, b.z);
    let target = mag > 0.05 ? (this.chargeT > 0 ? CHARGE_V : RIDE_V) * mag * b.align : 0, blocked = false;
    const upDeg = Math.atan((this.ground(b.x + fx * 1.2, b.z + fz * 1.2) - g0) / 1.2) * 180 / Math.PI;
    if (upDeg > HOG_SLOPE) { target = 0; blocked = true; } else if (upDeg > 12) target *= 1 - 0.35 * Math.min(1, (upDeg - 12) / 16); // ~0.65x near the limit
    const w0 = this.waterAt(b.x, b.z); if (w0.depth > HOG_WADE) target *= Math.max(0.45, 1 - 0.6 * w0.depth / HOG_BAIL);
    b.v += (target - b.v) * Math.min(1, dt * (target > b.v ? 2.2 : 3.5));
    let nx = b.x + fx * b.v * dt, nz = b.z + fz * b.v * dt;
    const B = this.demW.bounds; nx = Math.min(B.x1 - 8, Math.max(B.x0 + 8, nx)); nz = Math.min(B.z1 - 8, Math.max(B.z0 + 8, nz));
    for (const o of this.obstacles || []) { const ox = nx - o.x, oz = nz - o.z, od = Math.hypot(ox, oz), r = o.r + 0.4; if (od < r && od > 1e-6) { nx = o.x + ox / od * r; nz = o.z + oz / od * r; } }
    const stepL = Math.hypot(nx - b.x, nz - b.z);
    if (stepL > 1e-4 && ((this.ground(nx, nz) - g0) / stepL > Math.tan(HOG_SLOPE * Math.PI / 180) || this.rockAt(nx, nz) || this.rockAt(nx + fx * 0.7, nz + fz * 0.7))) blocked = true;
    this.blockCd -= dt;
    if (blocked) { nx = b.x; nz = b.z; b.v *= 0.25; this.stats.blocked++; if (this.blockCd <= 0 && mag > 0.05) { this.blockCd = 1.2; if (this.onBlock) this.onBlock(b); } }
    const moved = Math.hypot(nx - b.x, nz - b.z); b.x = nx; b.z = nz;
    const w = this.waterAt(b.x, b.z);
    if (w.depth > HOG_BAIL) { this.bail(); return; }
    if (w.depth < 0.05) b.lastDry = { x: b.x, z: b.z };
    this.settle(b);
    if (this.jungle && this.jungle.brushHit && b.v > 1.5) {
      const hits = this.jungle.brushHit(b.x + fx * 0.7, b.z + fz * 0.7, 0.9, this.time);
      if (hits.length) { const before = b.v; b.v *= 0.8; this.stats.crashes += hits.length; this.lastCrash = { t: this.time, n: hits.length, before, after: b.v }; if (this.onCrash) this.onCrash(hits, b); }
    }
    b.phase += b.v * 2.4 * dt; b.amp = Math.min(0.95, b.v * 0.16); b.head += (-0.15 - b.head) * Math.min(1, dt * 6);
    const vk = Math.min(1, b.v / 3); b.bob = Math.abs(Math.sin(b.phase)) * 0.07 * vk; b.pitch = Math.sin(b.phase * 2) * 0.04 * vk;
    const spd = moved / Math.max(dt, 1e-4); this.stats.maxSpeed = Math.max(this.stats.maxSpeed, spd); this.stats.rideTime += dt; this.stats.rideDist += moved;
    P.pos.set(b.x, b.y, b.z); P.facing = b.yaw; P.state = 'Riding'; P.speed = spd; P.vel.set(fx * spd, 0, fz * spd); P.distance += moved; P.carry.v = 0; P.sprintSwim = false;
    P.water = { depth: w.depth, level: w.level, kind: w.kind, cur: w.cur };
    P.stamina = Math.min(P.gear.staminaMax, P.stamina + 6 * dt); if (P.stamina >= 30) P.exhausted = false;
    b.d = 0;
  }
  get speed() { return this.tame ? this.tame.v : 0; }
  get charging() { return this.chargeT > 0; }
  // ---------- draw: nearest visible boars, frustum-tested, into one instanced mesh ----------
  draw(camera) {
    this._pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this._f.setFromProjectionMatrix(this._pm);
    const vis = this.quality === 'low' ? 60 : 110; let n = 0;
    const list = this.boars.filter((b) => b.active && b.d < vis).sort((a, b) => a.d - b.d);
    for (const b of list) {
      if (n >= ACTIVE) break;
      if (this.hidden && b !== this.tame) continue; // phone frame governor: over the call budget, only your own hog is drawn
      this._sp.center.set(b.x, b.y + 0.6, b.z); this._sp.radius = 1.3; if (!this._f.intersectsSphere(this._sp)) continue;
      this._p.set(b.x, b.y + b.bob, b.z); this._q.setFromEuler(this._e.set(b.pitch, b.yaw, 0, 'YXZ')); this._m.compose(this._p, this._q, this._s); this.mesh.setMatrixAt(n, this._m);
      this.gait.array[n * 3] = b.phase; this.gait.array[n * 3 + 1] = b.amp; this.gait.array[n * 3 + 2] = b.head; n++;
    }
    this.mesh.count = n; this.mesh.visible = n > 0; this.drawn = n; this.mesh.instanceMatrix.needsUpdate = true; this.gait.needsUpdate = true;
  }
}
