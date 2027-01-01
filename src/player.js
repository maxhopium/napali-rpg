import * as THREE from 'three';

const OUTLINE = new THREE.MeshBasicMaterial({ color: 0x14213a, side: THREE.BackSide });

function part(geo, color, gradientMap, outlineScale = 1.08) {
  const m = new THREE.Mesh(geo, new THREE.MeshToonMaterial({ color, gradientMap }));
  const o = new THREE.Mesh(geo, OUTLINE);
  o.scale.setScalar(outlineScale);
  m.add(o);
  return m;
}

// Merge several static primitives into one vertex-coloured mesh (+ one outline hull) to save draw calls.
function mergeParts(list, outline) {
  let nv = 0, ni = 0;
  for (const p of list) { nv += p.geo.attributes.position.count; ni += p.geo.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let vo = 0, io = 0;
  const v = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Matrix4(), nm = new THREE.Matrix3(), c = new THREE.Color();
  for (const p of list) {
    const s = outline ? p.os : 1;
    m.compose(p.pos, new THREE.Quaternion().setFromEuler(p.rot || new THREE.Euler()), new THREE.Vector3(s, s, s));
    nm.getNormalMatrix(m); c.set(p.color);
    const P = p.geo.attributes.position, N = p.geo.attributes.normal;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      const k = (vo + i) * 3;
      pos[k] = v.x; pos[k + 1] = v.y; pos[k + 2] = v.z; nor[k] = n.x; nor[k + 1] = n.y; nor[k + 2] = n.z;
      col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
    }
    const I = p.geo.index;
    for (let i = 0; i < I.count; i++) idx[io + i] = I.getX(i) + vo;
    vo += P.count; io += I.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

export function buildCharacter(gradientMap) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const parts = [
    { geo: new THREE.CapsuleGeometry(0.3, 0.55, 4, 10), color: '#f4f0e6', pos: V(0, 1.0, 0), os: 1.08 },
    { geo: new THREE.CylinderGeometry(0.31, 0.29, 0.28, 10), color: '#2a3d66', pos: V(0, 0.66, 0), os: 1.06 },
    { geo: new THREE.SphereGeometry(0.27, 14, 10), color: '#f2c9a0', pos: V(0, 1.66, 0), os: 1.08 },
    { geo: new THREE.SphereGeometry(0.29, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), color: '#2b2422', pos: V(0, 1.7, 0), rot: new THREE.Euler(-0.25, 0, 0), os: 1.05 },
    { geo: new THREE.TorusGeometry(0.22, 0.075, 6, 14), color: '#e2413b', pos: V(0, 1.42, 0), rot: new THREE.Euler(Math.PI / 2, 0, 0), os: 1.12 },
    { geo: new THREE.BoxGeometry(0.46, 0.55, 0.24), color: '#f2a33a', pos: V(0, 1.08, -0.33), os: 1.07 },
  ];
  const core = new THREE.Mesh(mergeParts(parts, false), new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap }));
  core.add(new THREE.Mesh(mergeParts(parts, true), OUTLINE));
  body.add(core);
  const tail = part(new THREE.BoxGeometry(0.14, 0.04, 0.5), '#e2413b', gradientMap, 1.15);
  tail.geometry.translate(0, 0, -0.25);
  tail.position.set(0.1, 1.42, -0.2); body.add(tail);
  const legGeo = new THREE.CapsuleGeometry(0.1, 0.36, 3, 6);
  legGeo.translate(0, -0.25, 0);
  const legL = part(legGeo, '#e8b98f', gradientMap, 1.15); legL.position.set(-0.14, 0.55, 0); body.add(legL);
  const legR = part(legGeo, '#e8b98f', gradientMap, 1.15); legR.position.set(0.14, 0.55, 0); body.add(legR);
  const armGeo = new THREE.CapsuleGeometry(0.075, 0.42, 3, 6);
  armGeo.translate(0, -0.26, 0);
  const armL = part(armGeo, '#f2c9a0', gradientMap, 1.18); armL.position.set(-0.38, 1.32, 0); armL.rotation.z = -0.12; body.add(armL);
  const armR = part(armGeo, '#f2c9a0', gradientMap, 1.18); armR.position.set(0.38, 1.32, 0); armR.rotation.z = 0.12; body.add(armR);
  root.userData = { body, legL, legR, armL, armR, tail };
  root.scale.setScalar(HIKER_SCALE); // modelled ~1.99 units tall -> 1.70 m
  return root;
}

export const HIKER_HEIGHT = 1.7, HIKER_SCALE = HIKER_HEIGHT / 1.99;
// real-world speeds, m/s
export const WALK = 1.4, SPRINT = 3.8, SWIM = 0.9;
export const SNEAK = 0.85;        // v0.12 crouch-sneak (hold C): quiet, slow
export const SPRINT_SWIM = 1.5;   // v0.12 hold sprint while swimming: a faster stroke (x1.5, stacks with the dive mask), drains like running
export const SLOPE_CLIMB = 33;  // degrees: above this, uphill movement becomes climbing
export const SLOPE_BLOCK = 56;  // Lv1 climbing limit; above it you can't go further uphill
export const SLOPE_BLOCK_MAX = 66;
export const SLOPE_SLIDE = 63;  // above this (or 4° past your climb limit) you slide down
export const SEA_DEPTH = -0.9;  // ground below this is swimmable water
export const STAMINA_MAX = 100;
export const xpNeeded = (lv) => 40 * lv;
export const maxClimbDeg = (lv) => Math.min(SLOPE_BLOCK_MAX, SLOPE_BLOCK + 2.5 * (lv - 1));
export const climbDrainFactor = (lv) => Math.max(0.5, 1 - 0.1 * (lv - 1));
export const swimLimit = (lv) => Math.min(140, 40 + 20 * (lv - 1));

// stamina per second
// v0.13.1 stamina retune: walking and jogging never drain; sprint ~50 s, climb ~40 s, swim a few minutes, sprint-swim ~30 s (from full, base gear)
const DRAIN = { Running: 100 / 46, Climbing: 2.5, Swimming: 0.5, SprintSwim: 10 / 3 };
const REGEN_RATE = 100 / 9; // empty -> full in ~9 s
const REGEN = { Idle: REGEN_RATE, Walking: REGEN_RATE, Blocked: REGEN_RATE, Wading: REGEN_RATE, Sneaking: REGEN_RATE, Crouching: REGEN_RATE };
const REGEN_DELAY = 1.0; // seconds after the last drain before regen starts
export const SWIM_AT = 0.9, WADE_AT = 0.15; // water depth (m): wade above 0.15, swim above ~waist depth
const EXHAUST_RECOVER = 30; // stamina needed before you can sprint/climb hard again

export class Player {
  constructor(mesh, ground, bounds) {
    this.mesh = mesh; this.ground = ground; this.bounds = bounds;
    this.pos = new THREE.Vector3(0, 0, 0);
    this.facing = 0; this.state = 'Idle'; this.phase = 0; this.speed = 0;
    this.distance = 0; this.slopeDeg = 0;
    this.skills = { Hiking: { lv: 1, xp: 0 }, Climbing: { lv: 1, xp: 0 }, Swimming: { lv: 1, xp: 0 } };
    this.activeSkill = 'Hiking';
    this.stamina = STAMINA_MAX; this.exhausted = false; this.gear = { staminaMax: STAMINA_MAX, drainMul: 1, grabR: 3.2, swimMul: 1 };
    this.shore = 0; this.currentHint = false; this.sneak = false; this.sprintSwim = false;
    this.onLevel = null;
    this.vel = new THREE.Vector3();          // horizontal velocity of the last step (m/s)
    this.carry = { x: 0, z: 0, v: 0 };       // momentum carried out of a swing, jump or slide
    this.carryRun = false;
    this.xpMult = 1;                          // combo multiplier
    this.obstacles = []; // solid circles {x, z, r} the hiker walks around (swing trees, launch decks)
    this.water = { depth: 0, level: 0, kind: 'none' };
    // default water: the sea only. main.js swaps in the river-aware query.
    this.waterAt = (x, z) => { const g = this.ground(x, z); return g < 0 ? { depth: -g, level: 0, kind: 'sea', cur: 0, fx: 0, fz: 0, bx: 0, bz: -1 } : { depth: 0, level: g, kind: 'none', cur: 0, fx: 0, fz: 0, bx: 0, bz: 0 }; };
  }
  spawn(x, z) {
    this.pos.set(x, this.ground(x, z), z);
    const w = this.waterAt(x, z); if (w.depth > SWIM_AT) this.pos.y = w.level - 0.95;
    this.water = { ...w };
  }
  grad(x, z) {
    const e = 0.8, g = this.ground;
    return { gx: (g(x + e, z) - g(x - e, z)) / (2 * e), gz: (g(x, z + e) - g(x, z - e)) / (2 * e) };
  }
  get maxClimb() { return maxClimbDeg(this.skills.Climbing.lv); }
  get swimLimit() { return swimLimit(this.skills.Swimming.lv); }
  // keep horizontal momentum (m/s) after a landing: hold a direction to run it out, let go to skid to a stop
  setCarry(vx, vz) {
    const v = Math.hypot(vx, vz);
    if (v < 0.3) { this.carry.v = 0; return; }
    this.carry.x = vx / v; this.carry.z = vz / v; this.carry.v = Math.min(9, v);
  }
  addXP(sk, amount) {
    const s = this.skills[sk];
    s.xp += amount * (this.xpMult || 1);
    let need = xpNeeded(s.lv);
    while (s.xp >= need) { s.xp -= need; s.lv++; need = xpNeeded(s.lv); if (this.onLevel) this.onLevel(sk, s.lv); }
  }
  // distance to the nearest land (8 directions, 2 m steps) and the unit direction toward it
  shoreInfo(x, z) {
    let best = 999, dx = 0, dz = -1;
    for (let a = 0; a < 8; a++) {
      const cx = Math.sin(a * Math.PI / 4), cz = Math.cos(a * Math.PI / 4);
      for (let r = 3; r < Math.min(best, 240); r += 3) {
        if (this.ground(x + cx * r, z + cz * r) > SEA_DEPTH) { best = r; dx = cx; dz = cz; break; }
      }
    }
    return { dist: best === 999 ? 240 : best, dx, dz };
  }
  // move: {x, z} desired world direction (length 0..1), sprint bool
  update(dt, move, sprint) {
    const p = this.pos;
    let mx = move.x, mz = move.z;
    const mag = Math.min(1, Math.hypot(mx, mz));
    const { gx, gz } = this.grad(p.x, p.z);
    const gl = Math.hypot(gx, gz);
    const slopeDeg = Math.atan(gl) * 180 / Math.PI;
    this.slopeDeg = slopeDeg;
    const gnx = gl > 1e-5 ? gx / gl : 0, gnz = gl > 1e-5 ? gz / gl : 0;
    const gh = this.ground(p.x, p.z);
    const w = this.waterAt(p.x, p.z);
    const depth = w.depth, kind = w.kind, cur = w.cur, fx = w.fx, fz = w.fz, bx = w.bx, bz = w.bz;
    const swimming = depth > SWIM_AT, wading = !swimming && depth > WADE_AT;
    if (wading) sprint = false; // no sprinting through water
    const maxClimb = this.maxClimb, slideDeg = Math.max(SLOPE_SLIDE, maxClimb + 4);
    if (this.exhausted) sprint = false;
    const sneak = this.sneak && !swimming; if (sneak) sprint = false;
    const sprintSwim = swimming && sprint, swimK = this.gear.swimMul * (sprintSwim ? SPRINT_SWIM : 1);
    let speed = (sneak ? SNEAK : sprint ? SPRINT : WALK) * mag;
    let state = mag > 0.05 ? (sneak ? 'Sneaking' : sprint ? 'Running' : 'Walking') : (sneak ? 'Crouching' : 'Idle');
    let pushX = 0, pushZ = 0; // involuntary motion (slide, current)
    this.currentHint = false;
    if (mag > 0.05) { const n = Math.hypot(move.x, move.z); mx = move.x / n; mz = move.z / n; } else { mx = 0; mz = 0; }
    // downstream current in the river (full strength once you float, partial while wading)
    if (cur > 0 && depth > WADE_AT) { const k = cur * Math.min(1, depth / SWIM_AT); pushX += fx * k; pushZ += fz * k; }
    if (swimming && kind === 'river') {
      state = 'Swimming'; speed = SWIM * mag * swimK; this.shore = 0;
      if (this.exhausted) { speed *= 0.5; pushX += bx * 0.5; pushZ += bz * 0.5; }
    } else if (swimming) {
      state = 'Swimming'; speed = SWIM * mag * swimK;
      const sh = this.shoreInfo(p.x, p.z); this.shore = sh.dist;
      const limit = this.swimLimit;
      if (sh.dist > limit) {
        // the current turns you back: drop the outward part of your stroke and drift shoreward
        const out = -(mx * sh.dx + mz * sh.dz);
        if (out > 0) { mx += sh.dx * out; mz += sh.dz * out; }
        const k = Math.min(1, (sh.dist - limit) / 6);
        pushX += sh.dx * (0.5 + 1.0 * k); pushZ += sh.dz * (0.5 + 1.0 * k);
        this.currentHint = true;
      }
      if (this.exhausted) { speed *= 0.5; pushX += sh.dx * 0.5; pushZ += sh.dz * 0.5; }
    } else {
      this.shore = 0;
      if (mag > 0.05) {
        const uphill = mx * gnx + mz * gnz; // >0 means moving up the slope
        if (slopeDeg > maxClimb && uphill > 0) {
          // too steep: strip the uphill component, slide along the contour
          mx -= gnx * uphill; mz -= gnz * uphill;
          speed *= 0.35; state = 'Blocked';
        } else if (slopeDeg > SLOPE_CLIMB && uphill > 0.25) {
          if (this.exhausted) { speed = 0; state = 'Sliding'; }
          else { speed *= 0.42 + 0.25 * (1 - uphill); state = 'Climbing'; }
        }
        if (wading && state !== 'Climbing' && state !== 'Blocked') {
          // water drags at the legs: slower the deeper it gets
          speed *= Math.max(0.4, 1 - 0.65 * depth / SWIM_AT); state = 'Wading';
        }
      }
      if (this.exhausted && slopeDeg > SLOPE_CLIMB && state !== 'Walking' && state !== 'Running' && state !== 'Idle' && state !== 'Sneaking' && state !== 'Crouching' || state === 'Sliding') {
        // out of stamina on a climbable face: lose grip and slide back down
        pushX -= gnx * 1.6; pushZ -= gnz * 1.6; state = 'Sliding';
      }
      if (slopeDeg > slideDeg) { pushX -= gnx * 3; pushZ -= gnz * 3; state = 'Sliding'; }
    }
    // momentum carried out of a swing / jump / slide: holding a direction turns it into a run burst
    this.carryRun = false;
    if (this.carry.v > 0.05) {
      const cv = this.carry.v;
      if (swimming || wading) this.carry.v = Math.max(0, cv - 9 * dt);
      else if (mag > 0.05 && state !== 'Blocked' && state !== 'Climbing') {
        if (cv > speed) { speed = cv; state = cv > WALK * 1.6 ? 'Running' : state === 'Idle' ? 'Walking' : state; this.carryRun = true; }
        this.carry.v = Math.max(0, cv - 1.6 * dt);
      } else {
        pushX += this.carry.x * cv; pushZ += this.carry.z * cv;
        if (state === 'Idle') state = 'Skidding';
        this.carry.v = Math.max(0, cv - 7 * dt);
      }
    }
    let nx = p.x + (mx * speed + pushX) * dt, nz = p.z + (mz * speed + pushZ) * dt;
    const b = this.bounds;
    nx = Math.min(b.x1 - 6, Math.max(b.x0 + 6, nx));
    nz = Math.min(b.z1 - 6, Math.max(b.z0 + 6, nz));
    for (const o of this.obstacles) {
      const ox = nx - o.x, oz = nz - o.z, od = Math.hypot(ox, oz);
      if (od < o.r && od > 1e-6) { nx = o.x + ox / od * o.r; nz = o.z + oz / od * o.r; }
    }
    // don't step onto a wall in one frame (prevents tunnelling into cliffs)
    const nh = this.ground(nx, nz);
    const stepLen = Math.hypot(nx - p.x, nz - p.z);
    if (state !== 'Sliding' && stepLen > 1e-4 && (nh - gh) / stepLen > Math.tan(maxClimb * Math.PI / 180) * 1.25) {
      nx = p.x; nz = p.z; state = 'Blocked';
    }
    const moved = Math.hypot(nx - p.x, nz - p.z);
    this.vel.set((nx - p.x) / Math.max(dt, 1e-4), 0, (nz - p.z) / Math.max(dt, 1e-4));
    { const vl = Math.hypot(this.vel.x, this.vel.z); if (vl > 10) this.vel.multiplyScalar(10 / vl); } // collision push-outs are not a sprint
    p.x = nx; p.z = nz;
    const w2 = this.waterAt(p.x, p.z);
    p.y = w2.depth > SWIM_AT ? w2.level - 0.95 : w2.ground !== undefined ? w2.ground : this.ground(p.x, p.z);
    if (w2.depth > SWIM_AT) state = 'Swimming';
    else if (state === 'Swimming') state = w2.depth > WADE_AT ? 'Wading' : (mag > 0.05 ? 'Walking' : 'Idle');
    this.water = { depth: w2.depth, level: w2.level, kind: w2.kind, cur: w2.cur };
    this.state = state; this.speed = moved / Math.max(dt, 1e-4);
    this.distance += moved;
    // stamina
    const swimMoving = state === 'Swimming' && mag > 0.05;
    this.sprintSwim = swimMoving && sprintSwim;
    let ds = 0;
    if (state === 'Running' && !this.carryRun) ds = -DRAIN.Running;
    else if (state === 'Climbing') ds = -DRAIN.Climbing * climbDrainFactor(this.skills.Climbing.lv);
    else if (this.sprintSwim) ds = -DRAIN.SprintSwim;
    else if (swimMoving) ds = -DRAIN.Swimming * Math.max(0.5, 1 - 0.08 * (this.skills.Swimming.lv - 1));
    else if (REGEN[state]) ds = REGEN[state];
    if (ds < 0) { ds *= this.gear.drainMul; this.restT = 0; }
    else if (ds > 0) { this.restT = (this.restT || 0) + dt; if (this.restT < REGEN_DELAY) ds = 0; }
    if (ds > 0 && this.regenMul != null) ds *= this.regenMul; // v0.15 thirst/hunger
    const cap15 = this.gear.staminaMax * (this.stamCapMul != null ? this.stamCapMul : 1);
    this.stamina = Math.min(this.stamina > cap15 ? this.stamina : cap15, Math.max(0, this.stamina + ds * dt));
    if (this.stamina <= 0) this.exhausted = true;
    else if (this.exhausted && this.stamina >= EXHAUST_RECOVER) this.exhausted = false;
    // XP for the activity you're doing
    const voluntary = Math.min(moved, speed * dt);           // no XP for drifting on a current
    if (voluntary > 0 && state !== 'Sliding' && !this.currentHint) {
      const sk = state === 'Climbing' ? 'Climbing' : state === 'Swimming' ? 'Swimming' : 'Hiking';
      this.activeSkill = sk;
      // XP per metre at real speeds: ~0.7 XP/s walking, ~1 XP/s climbing, ~0.45 XP/s swimming
      this.addXP(sk, voluntary * (sk === 'Hiking' ? 0.5 : sk === 'Climbing' ? 1.5 : 0.5));
    }
    this.animate(dt, mx, mz, moved, state);
  }
  animate(dt, mx, mz, moved, state) {
    if (moved > 1e-3 && (Math.abs(mx) + Math.abs(mz)) > 1e-3) {
      const target = Math.atan2(mx, mz);
      let d = target - this.facing; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.facing += d * Math.min(1, dt * 10);
    }
    const u = this.mesh.userData, k = Math.min(1, dt * 8), lerp = (a, b) => a + (b - a) * k;
    const t = performance.now() * 0.001;
    const swim = state === 'Swimming', climb = state === 'Climbing';
    // ~0.75 m per step => 2π per 1.5 m of travel
    this.phase += (swim ? (this.sprintSwim ? 5.6 : 3.2) : this.speed * (climb ? 7 : 4.2)) * dt;
    const ph = this.phase, sw = Math.min(1, this.speed / 1.6) * 0.7;
    let legL = Math.sin(ph) * sw, legR = -Math.sin(ph) * sw;
    let armL = -legL * 0.8, armR = -legR * 0.8, armZL = -0.12, armZR = 0.12;
    let lean = state === 'Running' ? 0.15 : 0, by = Math.abs(Math.sin(ph)) * 0.06 * Math.min(1, this.speed / 1.4), bz = 0;
    if (climb || (state === 'Blocked' && this.slopeDeg > SLOPE_CLIMB)) {
      // hand over hand: arms reach up the face, alternating
      lean = 0.38;
      const r = Math.sin(ph * 0.5);
      armL = -2.55 + r * 0.45; armR = -2.55 - r * 0.45; armZL = -0.25; armZR = 0.25;
      legL = 0.35 + Math.max(0, r) * 0.5; legR = 0.35 + Math.max(0, -r) * 0.5;
    } else if (state === 'Wading') {
      // high knees, arms out for balance
      lean = 0.12; armZL = -0.45; armZR = 0.45; armL = -0.3 + Math.sin(ph) * 0.2; armR = -0.3 - Math.sin(ph) * 0.2;
      legL = Math.sin(ph) * sw * 1.3; legR = -legL;
    } else if (state === 'Sliding') {
      lean = -0.25; armL = -1.2; armR = -1.2; armZL = -0.6; armZR = 0.6; legL = -0.3; legR = 0.2;
    } else if (swim) {
      // front crawl: body flat at the surface, arms windmill, legs flutter, gentle bob
      const moving = this.speed > 0.2;
      lean = moving ? (this.sprintSwim ? 1.42 : 1.3) : 0.35;
      by = (moving ? 0.85 : 0.15) + Math.sin(t * 2.6) * 0.07; bz = moving ? -0.45 : 0;
      if (moving) { armL = -ph * 1.0; armR = -ph * 1.0 + Math.PI; armZL = -0.15; armZR = 0.15; legL = Math.sin(ph * 4) * 0.25; legR = -legL; }
      else { armL = -0.9 + Math.sin(t * 2.2) * 0.4; armR = -0.9 - Math.sin(t * 2.2) * 0.4; armZL = -0.9; armZR = 0.9; legL = Math.sin(t * 3) * 0.3; legR = -legL; }
    }
    // keep windmill angles continuous for the lerp
    const wrap = (cur, tgt) => cur + Math.atan2(Math.sin(tgt - cur), Math.cos(tgt - cur));
    u.armL.rotation.x = swim && this.speed > 0.2 ? wrap(u.armL.rotation.x, armL) : lerp(u.armL.rotation.x, armL);
    u.armR.rotation.x = swim && this.speed > 0.2 ? wrap(u.armR.rotation.x, armR) : lerp(u.armR.rotation.x, armR);
    u.armL.rotation.z = lerp(u.armL.rotation.z, armZL); u.armR.rotation.z = lerp(u.armR.rotation.z, armZR);
    u.legL.rotation.x = lerp(u.legL.rotation.x, legL); u.legR.rotation.x = lerp(u.legR.rotation.x, legR);
    u.body.position.y = lerp(u.body.position.y, by); u.body.position.z = lerp(u.body.position.z, bz);
    u.body.rotation.x = lerp(u.body.rotation.x, lean);
    u.tail.rotation.y = Math.sin(t * 6) * 0.25 + 0.15;
    u.tail.rotation.x = -0.2 - Math.min(0.9, this.speed * 0.25);
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.y = this.facing;
  }
}
