import * as THREE from 'three';

const OUTLINE = new THREE.MeshBasicMaterial({ color: 0x14213a, side: THREE.BackSide });

function part(geo, color, gradientMap, outlineScale = 1.08) {
  const m = new THREE.Mesh(geo, new THREE.MeshToonMaterial({ color, gradientMap }));
  const o = new THREE.Mesh(geo, OUTLINE);
  o.scale.setScalar(outlineScale);
  m.add(o);
  return m;
}

export function buildCharacter(gradientMap) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const torso = part(new THREE.CapsuleGeometry(0.3, 0.55, 4, 10), '#f4f0e6', gradientMap);
  torso.position.y = 1.0; body.add(torso);
  const shorts = part(new THREE.CylinderGeometry(0.31, 0.29, 0.28, 10), '#2a3d66', gradientMap, 1.06);
  shorts.position.y = 0.66; body.add(shorts);
  const head = part(new THREE.SphereGeometry(0.27, 14, 10), '#f2c9a0', gradientMap);
  head.position.y = 1.66; body.add(head);
  const hair = part(new THREE.SphereGeometry(0.29, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), '#2b2422', gradientMap, 1.05);
  hair.position.y = 1.7; hair.rotation.x = -0.25; body.add(hair);
  const scarf = part(new THREE.TorusGeometry(0.22, 0.075, 6, 14), '#e2413b', gradientMap, 1.12);
  scarf.position.y = 1.42; scarf.rotation.x = Math.PI / 2; body.add(scarf);
  const tail = part(new THREE.BoxGeometry(0.14, 0.04, 0.5), '#e2413b', gradientMap, 1.15);
  tail.geometry.translate(0, 0, -0.25);
  tail.position.set(0.1, 1.42, -0.2); body.add(tail);
  const pack = part(new THREE.BoxGeometry(0.46, 0.55, 0.24), '#f2a33a', gradientMap, 1.07);
  pack.position.set(0, 1.08, -0.33); body.add(pack);
  const legGeo = new THREE.CapsuleGeometry(0.1, 0.36, 3, 6);
  legGeo.translate(0, -0.25, 0);
  const legL = part(legGeo, '#e8b98f', gradientMap, 1.15); legL.position.set(-0.14, 0.55, 0); body.add(legL);
  const legR = part(legGeo, '#e8b98f', gradientMap, 1.15); legR.position.set(0.14, 0.55, 0); body.add(legR);
  root.userData = { body, legL, legR, tail };
  return root;
}

export const SLOPE_CLIMB = 33;  // degrees: above this, uphill movement becomes climbing
export const SLOPE_BLOCK = 56;  // above this you can't go further uphill
export const SLOPE_SLIDE = 63;  // above this you slide down

export class Player {
  constructor(mesh, ground, bounds) {
    this.mesh = mesh; this.ground = ground; this.bounds = bounds;
    this.pos = new THREE.Vector3(0, 0, 0);
    this.facing = 0; this.state = 'Idle'; this.phase = 0; this.speed = 0;
    this.distance = 0; this.slopeDeg = 0;
    this.skills = { Hiking: { lv: 1, xp: 0 }, Climbing: { lv: 1, xp: 0 }, Swimming: { lv: 1, xp: 0 } };
    this.activeSkill = 'Hiking';
    this.onLevel = null;
  }
  spawn(x, z) { this.pos.set(x, this.ground(x, z), z); }
  grad(x, z) {
    const e = 0.8, g = this.ground;
    return { gx: (g(x + e, z) - g(x - e, z)) / (2 * e), gz: (g(x, z + e) - g(x, z - e)) / (2 * e) };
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
    const swimming = gh < -0.9;
    let speed = (sprint ? 10.5 : 5.5) * mag;
    let state = mag > 0.05 ? (sprint ? 'Running' : 'Walking') : 'Idle';
    if (mag > 0.05) {
      mx /= Math.hypot(mx, mz); mz /= Math.hypot(mx, mz) || 1;
      const n = Math.hypot(move.x, move.z); mx = move.x / n; mz = move.z / n;
      const uphill = mx * gnx + mz * gnz; // >0 means moving up the slope
      if (swimming) { state = 'Swimming'; speed *= 0.5; }
      else if (slopeDeg > SLOPE_BLOCK && uphill > 0) {
        // too steep: strip the uphill component, slide along the contour
        mx -= gnx * uphill; mz -= gnz * uphill;
        speed *= 0.35; state = 'Blocked';
      } else if (slopeDeg > SLOPE_CLIMB && uphill > 0.25) {
        speed *= 0.42 + 0.25 * (1 - uphill); state = 'Climbing';
      }
    }
    let nx = p.x + mx * speed * dt, nz = p.z + mz * speed * dt;
    if (!swimming && slopeDeg > SLOPE_SLIDE) {
      nx -= gnx * 6 * dt; nz -= gnz * 6 * dt; state = 'Sliding';
    }
    const b = this.bounds;
    nx = Math.min(b.x1 - 6, Math.max(b.x0 + 6, nx));
    nz = Math.min(b.z1 - 6, Math.max(b.z0 + 6, nz));
    // don't step onto a wall in one frame (prevents tunnelling into cliffs)
    const nh = this.ground(nx, nz);
    const stepLen = Math.hypot(nx - p.x, nz - p.z);
    if (state !== 'Sliding' && stepLen > 1e-4 && (nh - gh) / stepLen > Math.tan(SLOPE_BLOCK * Math.PI / 180) * 1.25) {
      nx = p.x; nz = p.z; state = 'Blocked';
    }
    const moved = Math.hypot(nx - p.x, nz - p.z);
    p.x = nx; p.z = nz;
    const g2 = this.ground(p.x, p.z);
    p.y = g2 < -0.9 ? -0.95 : g2;
    if (g2 < -0.9 && state !== 'Idle') state = 'Swimming';
    this.state = state; this.speed = moved / Math.max(dt, 1e-4);
    this.distance += moved;
    // XP teaser
    if (moved > 0) {
      const sk = state === 'Climbing' ? 'Climbing' : state === 'Swimming' ? 'Swimming' : 'Hiking';
      this.activeSkill = sk;
      const s = this.skills[sk];
      s.xp += moved * (sk === 'Hiking' ? 0.5 : 1.2);
      const need = 40 * s.lv;
      if (s.xp >= need) { s.xp -= need; s.lv++; if (this.onLevel) this.onLevel(sk, s.lv); }
    }
    // facing + animation
    if (moved > 1e-3) {
      const target = Math.atan2(mx, mz);
      let d = target - this.facing; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.facing += d * Math.min(1, dt * 10);
    }
    const u = this.mesh.userData;
    this.phase += this.speed * dt * (state === 'Climbing' ? 2.4 : 1.6);
    const sw = Math.min(1, this.speed / 5) * 0.7;
    u.legL.rotation.x = Math.sin(this.phase) * sw;
    u.legR.rotation.x = -Math.sin(this.phase) * sw;
    u.body.position.y = Math.abs(Math.sin(this.phase)) * 0.06 * Math.min(1, this.speed / 4);
    const lean = state === 'Climbing' ? 0.38 : state === 'Running' ? 0.15 : 0;
    u.body.rotation.x += (lean - u.body.rotation.x) * Math.min(1, dt * 8);
    u.tail.rotation.y = Math.sin(performance.now() * 0.006) * 0.25 + 0.15;
    u.tail.rotation.x = -0.2 - Math.min(0.9, this.speed * 0.08);
    this.mesh.position.copy(p);
    this.mesh.rotation.y = this.facing;
  }
}
