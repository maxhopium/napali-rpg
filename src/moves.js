import * as THREE from 'three';
import { SWIM_AT, WADE_AT, WALK } from './player.js';

// Movement moves layered over the hiker: grass slides, jumps, dives and stumbles.
// While a move is active it owns the hiker (main.js skips Player.update), like the rope swing does.

export const G = 9.8;
export const SLIDE_MIN = 12, SLIDE_MAX = 40;   // degrees of grassy slope where a slide can start
export const SLIDE_MU = 0.07;                  // grass: low friction while sliding downhill
export const SLIDE_FLAT_MU = 0.5;              // the slide scrubs off fast once the ground flattens
export const SLIDE_MAXV = 14; 
export const RUN_SLIDE_V = 3.5, RUN_SLIDE_MIN = 6; // running into a slide: from 3.5 m/s, gentle downhill grass (6°+) is enough                 // m/s
export const DIVE_MIN = 1.1;                   // m of water needed to dive in head-first
export const JUMP_V = 4.2;                     // m/s up for a hop
export const SLIDE_JUMP_V = 4.6;               // m/s up when jumping off a slide

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Moves {
  constructor(player, waterAt, bounds) {
    this.p = player; this.waterAt = waterAt; this.bounds = bounds;
    this.mode = 'none';          // none | slide | air | stumble
    this.kind = '';              // air: hop | slidejump | dive
    this.vel = new THREE.Vector3(); this.feet = new THREE.Vector3();
    this.t = 0; this.diving = false; this.slideDist = 0; this.slowT = 0; this.peak = 0;
    this.onEvent = null;         // (name, data) => void : slideStart, slideLand, slideJump, jump, diveLaunch, dive, splash, land, stumble, noSlide
    this.last = null;            // last event { name, ... }
    this.slideSpeed = 0;
  }
  get active() { return this.mode !== 'none'; }
  emit(name, data = {}) { this.last = { name, ...data, t: performance.now() }; if (this.onEvent) this.onEvent(name, data); }
  cancel() { if (this.mode === 'none') return; this.mode = 'none'; this.diving = false; this.p.mesh.rotation.set(0, this.p.facing, 0); }
  slopeAt(x, z) {
    const { gx, gz } = this.p.grad(x, z), gl = Math.hypot(gx, gz);
    return { deg: Math.atan(gl) * 180 / Math.PI, dx: gl > 1e-6 ? -gx / gl : 0, dz: gl > 1e-6 ? -gz / gl : 0, gl };
  }
  // can a slide start here? (dry grassy slope between 12 and 40 degrees)
  canSlide() {
    const p = this.p;
    if (this.mode !== 'none' || p.water.depth > WADE_AT) return false;
    const s = this.slopeAt(p.pos.x, p.pos.z);
    if (s.deg >= SLIDE_MIN && s.deg <= SLIDE_MAX) return true;
    // a running slide: already moving fast and heading downhill, gentler grass is enough
    const sp = Math.hypot(p.vel.x, p.vel.z);
    return sp >= RUN_SLIDE_V && s.deg >= RUN_SLIDE_MIN && s.deg <= SLIDE_MAX && (p.vel.x * s.dx + p.vel.z * s.dz) > 0.02 * sp;
  }
  // slide input: start a slide, or stop the current one
  slide() {
    if (this.mode === 'slide') { this.endSlide('stop'); return true; }
    if (!this.canSlide()) { this.emit('noSlide'); return false; }
    const p = this.p, s = this.slopeAt(p.pos.x, p.pos.z);
    // start downhill, keeping any speed you already had in that direction
    const along = Math.max(0, (p.vel.x * s.dx + p.vel.z * s.dz));
    const v0 = Math.max(3.5, along, p.carry.v * 0.85);
    this.vel.set(s.dx * v0, 0, s.dz * v0);
    this.feet.copy(p.pos); this.mode = 'slide'; this.t = 0; this.slideDist = 0; this.slowT = 0; this.p.carry.v = 0;
    p.state = 'Slide'; p.activeSkill = 'Hiking';
    this.emit('slideStart', { deg: s.deg });
    return true;
  }
  endSlide(how) {
    const p = this.p, sp = Math.hypot(this.vel.x, this.vel.z);
    this.mode = 'none'; this.slideSpeed = 0;
    p.spawn(this.feet.x, this.feet.z);
    if (sp > 0.3) p.setCarry(this.vel.x, this.vel.z);
    p.state = 'Idle'; p.mesh.rotation.set(0, p.facing, 0);
    this.emit('slideLand', { how, dist: this.slideDist, speed: sp });
  }
  // deep enough water to dive into, a few metres ahead (or under you)?
  scanWater(dx, dz) {
    const p = this.p;
    for (let d = 0.5; d <= 5; d += 0.5) {
      const x = p.pos.x + dx * d, z = p.pos.z + dz * d, w = this.waterAt(x, z);
      if (w.depth > 0.05) {
        // judge where a running dive actually enters: 1.5-5.5 m past the edge
        let best = null;
        for (const e of [1.5, 2.5, 3.5, 4.5, 5.5]) {
          const w2 = this.waterAt(x + dx * e, z + dz * e);
          if (!best || w2.depth > best.depth) best = { e, depth: w2.depth };
          if (w2.depth >= DIVE_MIN) { best = { e, depth: w2.depth }; break; }
        }
        return { d, e: best.e, depth: best.depth, level: w.level, x: x + dx * best.e, z: z + dz * best.e };
      }
    }
    return null;
  }
  diveDir() {
    const p = this.p, sp = Math.hypot(p.vel.x, p.vel.z);
    return sp > 0.3 ? { x: p.vel.x / sp, z: p.vel.z / sp } : { x: Math.sin(p.facing), z: Math.cos(p.facing) };
  }
  diveAvailable() {
    if (this.mode === 'air') return true;
    if (this.mode === 'slide') { const sp = Math.hypot(this.vel.x, this.vel.z); if (sp < 0.5) return false; const w = this.scanWater(this.vel.x / sp, this.vel.z / sp); return !!w && w.depth >= DIVE_MIN; }
    if (this.mode !== 'none' || this.p.water.depth > SWIM_AT) return false;
    const d = this.diveDir(), w = this.scanWater(d.x, d.z);
    return !!w && w.depth >= DIVE_MIN;
  }
  // jump / dive input
  jump() {
    const p = this.p;
    if (this.mode === 'slide') {
      const sp = Math.hypot(this.vel.x, this.vel.z), dx = this.vel.x / Math.max(sp, 1e-6), dz = this.vel.z / Math.max(sp, 1e-6);
      const w = sp > 0.5 ? this.scanWater(dx, dz) : null, toWater = !!w && w.depth >= DIVE_MIN;
      // sliding at deep water: the jump becomes a dive aimed past the shallow lip
      if (toWater) this.diveLaunch(dx, dz, w, sp, 'slidedive');
      else this.launch(this.vel.x, SLIDE_JUMP_V + 0.15 * sp, this.vel.z, 'slidejump');
      this.emit('slideJump', { speed: sp, dive: toWater });
      return true;
    }
    if (this.mode === 'air') { if (!this.diving) { this.diving = true; this.emit('diveTuck'); } return true; }
    if (this.mode !== 'none') return false;
    if (p.water.depth > SWIM_AT) return false;                      // already swimming
    if (p.water.depth > WADE_AT) return this.stumble('Too shallow to dive!');
    const d = this.diveDir(), w = this.scanWater(d.x, d.z);
    if (w) {
      if (w.depth < DIVE_MIN) return this.stumble('Too shallow to dive!');
      // a running dive: arc out to ~1.5 m past the water's edge
      this.diveLaunch(d.x, d.z, w, 0, 'dive');
      this.emit('diveLaunch', { depth: w.depth });
      return true;
    }
    this.launch(p.vel.x, JUMP_V, p.vel.z, 'hop'); this.emit('jump');
    return true;
  }
  // a dive arc that clears the shallow lip: horizontal speed picked so the flight ends at the deep spot
  diveLaunch(dx, dz, w, minHs, kind) {
    const p = this.p, vy = 3.4, drop = Math.max(0, p.pos.y - w.level);
    const t = (vy + Math.sqrt(vy * vy + 2 * G * drop)) / G, reach = w.d + w.e;
    const hs = clamp(Math.max(minHs, reach / t), 2.5, 8);
    this.launch(dx * hs, vy, dz * hs, kind); this.diving = true;
  }
  launch(vx, vy, vz, kind) {
    const p = this.p;
    this.mode = 'air'; this.kind = kind; this.t = 0; this.diving = false;
    this.vel.set(vx, vy, vz); this.feet.copy(p.pos); this.feet.y += 0.05; this.peak = this.feet.y;
    p.carry.v = 0; p.state = 'Airborne';
  }
  stumble(msg) {
    const p = this.p;
    this.mode = 'stumble'; this.t = 0; this.feet.copy(p.pos);
    const d = this.diveDir(); this.vel.set(d.x * 0.9, 0, d.z * 0.9);
    p.state = 'Stumble'; p.carry.v = 0;
    this.emit('stumble', { msg });
    return false;
  }
  collide(x, z) {
    const b = this.bounds;
    x = clamp(x, b.x0 + 6, b.x1 - 6); z = clamp(z, b.z0 + 6, b.z1 - 6);
    for (const o of this.p.obstacles) {
      const ox = x - o.x, oz = z - o.z, od = Math.hypot(ox, oz);
      if (od < o.r && od > 1e-6) { x = o.x + ox / od * o.r; z = o.z + oz / od * o.r; }
    }
    return [x, z];
  }
  update(dt, move) {
    const p = this.p;
    if (this.mode === 'slide') this.updateSlide(dt, move);
    else if (this.mode === 'air') this.updateAir(dt);
    else if (this.mode === 'stumble') {
      this.t += dt;
      const k = Math.max(0, 1 - this.t / 0.7);
      const [x, z] = this.collide(this.feet.x + this.vel.x * k * dt, this.feet.z + this.vel.z * k * dt);
      this.feet.set(x, 0, z); p.pos.set(x, p.ground(x, z), z);
      const w = this.waterAt(x, z); if (w.depth > 0) p.pos.y = w.ground;
      p.speed = 0.9 * k;
      this.pose(dt, 'stumble');
      if (this.t >= 0.7) { this.mode = 'none'; p.spawn(x, z); p.state = 'Idle'; p.mesh.rotation.set(0, p.facing, 0); }
    }
    return this.mode !== 'none';
  }
  updateSlide(dt, move) {
    const p = this.p, n = 3, h = dt / n;
    let deg = 0;
    for (let i = 0; i < n && this.mode === 'slide'; i++) {
      const s = this.slopeAt(this.feet.x, this.feet.z); deg = s.deg;
      const th = Math.atan(s.gl), sinT = Math.sin(th), cosT = Math.cos(th);
      // gravity along the slope, then friction against the motion (low on grass, high once it flattens)
      this.vel.x += s.dx * G * sinT * h; this.vel.z += s.dz * G * sinT * h;
      let sp = Math.hypot(this.vel.x, this.vel.z);
      const mu = deg < 7 ? SLIDE_FLAT_MU : SLIDE_MU;
      if (sp > 1e-4) {
        const ns = Math.max(0, sp - mu * G * cosT * h - 0.012 * sp * sp * h);
        this.vel.multiplyScalar(ns / sp); sp = ns;
      }
      if (sp > SLIDE_MAXV) { this.vel.multiplyScalar(SLIDE_MAXV / sp); sp = SLIDE_MAXV; }
      // steer: the sideways part of your input turns the slide; a forward push helps a little when slow
      if (sp > 0.2) {
        const fx = this.vel.x / sp, fz = this.vel.z / sp, side = move.x * -fz + move.z * fx, fwd = move.x * fx + move.z * fz;
        const a = clamp(side, -1, 1) * 1.7 * h, c = Math.cos(a), sn = Math.sin(a);
        const vx = this.vel.x * c - this.vel.z * sn, vz = this.vel.x * sn + this.vel.z * c;
        this.vel.x = vx; this.vel.z = vz;
        if (fwd > 0.3 && sp < 4) { this.vel.x += fx * 0.8 * h; this.vel.z += fz * 0.8 * h; }
      }
      const ox = this.feet.x, oz = this.feet.z;
      let [nx, nz] = this.collide(ox + this.vel.x * h, oz + this.vel.z * h);
      const stepLen = Math.hypot(nx - ox, nz - oz), rise = p.ground(nx, nz) - p.ground(ox, oz);
      if (stepLen > 1e-4 && rise / stepLen > Math.tan(p.maxClimb * Math.PI / 180)) { this.vel.set(0, 0, 0); this.endSlide('bonk'); break; }
      this.slideDist += stepLen;
      this.feet.set(nx, 0, nz);
      const w = this.waterAt(nx, nz);
      if (w.depth > WADE_AT) {
        this.feet.y = w.ground;
        if (w.depth > SWIM_AT) { this.mode = 'none'; p.spawn(nx, nz); p.state = 'Swimming'; p.mesh.rotation.set(0, p.facing, 0); this.emit('splash', { big: sp > 5, speed: sp }); }
        else this.endSlide('water');
        break;
      }
      if (sp < 0.7) this.slowT += h; else this.slowT = 0;
      if ((deg < 7 && sp < 1.0) || this.slowT > 0.5) { this.endSlide('land'); break; }
    }
    if (this.mode === 'slide') {
      p.pos.set(this.feet.x, p.ground(this.feet.x, this.feet.z), this.feet.z);
      const sp = Math.hypot(this.vel.x, this.vel.z);
      p.speed = sp; p.vel.set(this.vel.x, 0, this.vel.z); this.slideSpeed = sp; p.slopeDeg = deg;
      if (sp > 0.3) { const tgt = Math.atan2(this.vel.x, this.vel.z); let d = tgt - p.facing; d = Math.atan2(Math.sin(d), Math.cos(d)); p.facing += d * Math.min(1, dt * 8); }
      p.state = 'Slide';
      this.pose(dt, 'slide');
    }
  }
  updateAir(dt) {
    const p = this.p, n = 4, h = dt / n;
    this.t += dt;
    for (let i = 0; i < n && this.mode === 'air'; i++) {
      this.vel.y -= G * h;
      const [nx, nz] = this.collide(this.feet.x + this.vel.x * h, this.feet.z + this.vel.z * h);
      this.feet.set(nx, this.feet.y + this.vel.y * h, nz);
      this.peak = Math.max(this.peak, this.feet.y);
      const w = this.waterAt(nx, nz);
      if (w.depth > SWIM_AT && this.feet.y <= w.level) {
        const imp = -this.vel.y, hs = Math.hypot(this.vel.x, this.vel.z);
        this.mode = 'none'; p.spawn(nx, nz); p.state = 'Swimming'; p.mesh.rotation.set(0, p.facing, 0);
        if (this.diving) this.emit('dive', { depth: w.depth, impact: imp, speed: hs, height: this.peak - w.level });
        else this.emit('splash', { big: imp > 5, impact: imp, speed: hs });
        this.diving = false;
      } else if (this.feet.y <= w.ground + Math.max(0, Math.min(w.depth, SWIM_AT))) {
        const imp = -this.vel.y;
        if (this.diving && w.depth > 0.05) { this.feet.y = w.ground; p.pos.set(nx, w.ground, nz); this.diving = false; this.stumble('Too shallow to dive!'); return; }
        this.mode = 'none'; this.diving = false;
        p.spawn(nx, nz); p.setCarry(this.vel.x, this.vel.z);
        p.state = 'Idle'; p.mesh.rotation.set(0, p.facing, 0);
        this.emit('land', { impact: imp, speed: Math.hypot(this.vel.x, this.vel.z), kind: this.kind });
      } else if (this.t > 10) { this.mode = 'none'; p.spawn(nx, nz); }
    }
    if (this.mode === 'air') {
      p.pos.copy(this.feet); p.speed = Math.hypot(this.vel.x, this.vel.z); p.vel.set(this.vel.x, 0, this.vel.z);
      if (p.speed > 0.3) p.facing = Math.atan2(this.vel.x, this.vel.z);
      p.state = this.diving ? 'Diving' : 'Airborne';
      this.pose(dt, this.diving ? 'dive' : 'air');
    }
  }
  pose(dt, phase) {
    const p = this.p, u = p.mesh.userData, k = Math.min(1, dt * 12), lerp = (a, b) => a + (b - a) * k;
    const t = performance.now() * 0.001;
    let lean = 0, aL = -0.3, aR = -0.3, zL = -0.4, zR = 0.4, lL = 0, lR = 0, by = 0, pitch = 0;
    if (phase === 'slide') { lean = -0.55; aL = -0.6; aR = -0.6; zL = -1.1; zR = 1.1; lL = -1.25; lR = -1.15; by = -0.35; }
    else if (phase === 'air') { lean = 0.1; aL = -2.4; aR = -2.4; zL = -0.5; zR = 0.5; lL = -0.6; lR = 0.3; }
    else if (phase === 'dive') { pitch = clamp(0.4 + this.t * 2.2, 0.4, 1.9); aL = -3.05; aR = -3.05; zL = 0.15; zR = -0.15; lL = 0.1; lR = 0.1; }
    else if (phase === 'stumble') { lean = 0.55 * Math.sin(Math.min(1, this.t / 0.7) * Math.PI); aL = -1.5 + Math.sin(t * 18) * 0.8; aR = -1.5 - Math.sin(t * 18) * 0.8; zL = -0.9; zR = 0.9; lL = 0.4; lR = -0.2; }
    u.armL.rotation.x = lerp(u.armL.rotation.x, aL); u.armR.rotation.x = lerp(u.armR.rotation.x, aR);
    u.armL.rotation.z = lerp(u.armL.rotation.z, zL); u.armR.rotation.z = lerp(u.armR.rotation.z, zR);
    u.legL.rotation.x = lerp(u.legL.rotation.x, lL); u.legR.rotation.x = lerp(u.legR.rotation.x, lR);
    u.body.rotation.x = lerp(u.body.rotation.x, lean); u.body.position.y = lerp(u.body.position.y, by); u.body.position.z = lerp(u.body.position.z, 0);
    u.tail.rotation.x = -0.2 - Math.min(0.9, p.speed * 0.25);
    p.mesh.position.copy(p.pos);
    p.mesh.rotation.set(pitch, p.facing, 0, 'YXZ');
  }
}
