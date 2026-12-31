import * as THREE from 'three';
import { SWIM_AT, WADE_AT } from './player.js';
import { banyanParts, between, at } from './banyan.js';

// Rope swings over the deep river pools. Each site is a big cel-shaded tree on one bank with a thick
// limb reaching out over the water, a rope tied round the limb, and a small plank launch deck at the
// trunk. The rope rests hooked to the deck; grab it to swing out on a real pendulum, let go to fly
// as a projectile. Far bank = success (+Climbing XP); let go too early and you drop into the pool.

export const G = 9.8;
export const ROPE_L = 12;          // m, knot to limb
export const HANG = 1.64;          // m, hands (rope end) to feet when hanging, arms up
export const DECK_H = 3.0;         // m, launch deck above the bank
export const RUN_START = 3.0;      // m/s, the little run-and-jump off the deck when you grab
export const PUMP = 0.55;          // rad/s^2 of pumping with forward/back input
export const DAMP = 0.02;          // per-second angular damping (air drag)
export const KICK_UP = 1.0;        // m/s push-off when you let go
export const SWING_XP = 12;        // Climbing XP per landed swing
export const GRAB_R = 3.2;         // m beyond the deck's footprint to get the prompt
const DECK_R = 2.1;                // deck + ladder footprint (solid)
const MAX_THETA = 1.25;            // rope goes slack past ~72 degrees
const CLEAR = 0.35;                // feet clear the pool surface at the bottom of the arc

const OUTLINE = new THREE.MeshBasicMaterial({ color: 0x14213a, side: THREE.BackSide });

// merge transformed primitives into one vertex-coloured geometry (outline: grown copy for the ink hull;
// parts flagged noHull are skipped there, parts with hullGeo use that geometry untransformed by grow)
function merge(list, outline) {
  const geoOf = (p) => (outline && p.hullGeo ? p.hullGeo : p.geo);
  const use = (p) => !(outline && p.noHull);
  for (const p of list) for (const g of [p.geo, p.hullGeo]) if (g && !g.index) { const n = g.attributes.position.count; g.setIndex([...Array(n).keys()]); }
  let nv = 0, ni = 0;
  for (const p of list) if (use(p)) { nv += geoOf(p).attributes.position.count; ni += geoOf(p).index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let vo = 0, io = 0;
  const v = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color(), nm = new THREE.Matrix3();
  const offsets = [];
  for (const p of list) {
    offsets.push(vo);
    if (!use(p)) continue;
    const geo = geoOf(p), m = p.m.clone();
    if (outline && !p.hullGeo) { const s = new THREE.Vector3(), q = new THREE.Quaternion(), t = new THREE.Vector3(); m.decompose(t, q, s); s.addScalar(p.grow ?? 0.12); m.compose(t, q, s); }
    nm.getNormalMatrix(m); c.set(p.color);
    const P = geo.attributes.position, N = geo.attributes.normal;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      const k = (vo + i) * 3;
      pos[k] = v.x; pos[k + 1] = v.y; pos[k + 2] = v.z; nor[k] = n.x; nor[k + 1] = n.y; nor[k + 2] = n.z; col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
    }
    const I = geo.index;
    for (let i = 0; i < I.count; i++) idx[io + i] = I.getX(i) + vo;
    vo += P.count; io += I.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  g.userData.offsets = offsets;
  return g;
}
const UP = new THREE.Vector3(0, 1, 0);

// Lay out the swing sites over the river pools. side: +1 launches from the +x bank, -1 from the -x bank.
export function planSwings(river, ground, waterAt, picks = [{ z: -160, side: 1 }, { z: -470, side: -1 }, { z: -660, side: 1 }]) {
  const sites = [];
  for (const pk of picks) {
    if (pk.limit && sites.length >= pk.limit) break;
    const b = pk.basin || river.basins.find((q) => q.z === pk.z); if (!b) continue;
    const W = b.level;
    // river direction: from the procedural centreline, or given directly (real stream data)
    const t = pk.t || (() => { const dxdz = (river.riverX(b.z + 2) - river.riverX(b.z - 2)) / 4, tl = Math.hypot(dxdz, 1); return { x: dxdz / tl, z: 1 / tl }; })();
    // u: horizontal, across the river, from the launch bank toward the far bank
    const u = { x: -pk.side * t.z, z: pk.side * t.x };
    const c = { x: b.x, z: b.z };
    const P = (o) => ({ x: c.x + u.x * o, z: c.z + u.z * o });   // o < 0: launch side
    // launch deck: first dry spot standing clearly above the water, scanning out from the pool
    let D = 10;
    for (; D < 18; D += 0.5) { const p = P(-D), w = waterAt(p.x, p.z); if (w.depth === 0 && ground(p.x, p.z) - W > 1.1) break; }
    D += 0.6;
    let F = 10;
    for (; F < 18; F += 0.5) { const p = P(F), w = waterAt(p.x, p.z); if (w.depth === 0 && ground(p.x, p.z) - W > 0.6) break; }
    const deckP = P(-D), deckG = ground(deckP.x, deckP.z), deckTop = deckG + DECK_H;
    const Ay = W + CLEAR + HANG + ROPE_L;
    const handsY = deckTop + HANG;
    const dh = Math.sqrt(Math.max(1, ROPE_L * ROPE_L - (Ay - handsY) * (Ay - handsY)));
    const aOff = -D + dh;                       // anchor offset along u from the pool centre
    const A = new THREE.Vector3(c.x + u.x * aOff, Ay, c.z + u.z * aOff);
    const theta0 = -Math.asin(Math.min(0.99, dh / ROPE_L));
    // trunk stands beside the deck (upstream), leaving the ladder side open to walk up to
    const vv = { x: -u.z, z: u.x }; let vs = vv.z >= 0 ? -1 : 1;
    const trunkAt = (vs) => ({ x: deckP.x - u.x * 0.8 + vv.x * vs * 4.6, z: deckP.z - u.z * 0.8 + vv.z * vs * 4.6 });
    // real terrain: keep the deck and the trunk off the trail (pk.clear says whether a spot leaves it walkable)
    if (pk.clear) { if (!pk.clear(deckP.x, deckP.z, 2.2)) continue; if (!pk.clear(trunkAt(vs).x, trunkAt(vs).z, 3.4)) { vs = -vs; if (!pk.clear(trunkAt(vs).x, trunkAt(vs).z, 3.4)) continue; } }
    const trunkP = trunkAt(vs), trunkG = ground(trunkP.x, trunkP.z);
    sites.push({ id: 'swing' + sites.length, pool: { x: c.x, z: c.z, r: b.r, level: W, depth: b.depth }, side: pk.side, u, W, D, farEdge: F,
      deck: { x: deckP.x, z: deckP.z, ground: deckG, top: deckTop }, anchor: A, theta0, aOff, vv: { x: vv.x * vs, z: vv.z * vs },
      trunk: { x: trunkP.x, z: trunkP.z, ground: trunkG },
      // the hiker stands here to grab (on the land side of the deck)
      grabAt: { x: P(-D - 2.9).x - vv.x * vs * 1.0, z: P(-D - 2.9).z - vv.z * vs * 1.0 },
      // at rest the rope is tied off to a short post on the river edge of the deck
      hookTh: -Math.asin(Math.min(0.99, (dh - 1.05) / ROPE_L)),
      rope: { th: -Math.asin(Math.min(0.99, (dh - 1.05) / ROPE_L)), w: 0, hooked: true, freeT: 0, back: 0 } });
  }
  return sites;
}

// a few more banyans scattered on the valley floor (simpler LOD: fewer columns, roots and no hero limb)
export function planBanyans(river, ground) {
  const out = [];
  [[-55, 1], [-330, -1], [-560, 1], [-770, -1]].forEach(([z, side], i) => {
    for (let off = 30; off < 46; off += 2) {
      const x = river.riverX(z) + side * off, e = 3;
      const sl = Math.hypot(ground(x + e, z) - ground(x - e, z), ground(x, z + e) - ground(x, z - e)) / (2 * e);
      if (sl < 0.3 && river.edgeDist(x, z) > 14) { out.push({ x, z, seed: 900 + i * 17 }); break; }
    }
  });
  return out;
}

export function buildSwings(sites, gradientMap, env = {}) {
  const { ground, waterAt, river, quality = 'low' } = env;
  const parts = [], obstacles = [];
  const plank = '#c89a5e', plankD = '#9c7442', rope = '#d6b076', ropeD = '#b88f55';
  const dry = waterAt ? (x, z) => waterAt(x, z).depth === 0 : null;
  for (const s of sites) {
    const u = new THREE.Vector3(s.u.x, 0, s.u.z), A = s.anchor, yaw = Math.atan2(s.u.x, s.u.z);
    const vhat = new THREE.Vector3(-u.z, 0, u.x);
    // keep roots out of the swing's flight path, the deck, the ladder and where you stand to grab
    const avoid = (x, z) => Math.abs((x - A.x) * vhat.x + (z - A.z) * vhat.z) < 2.2 || Math.hypot(x - s.deck.x, z - s.deck.z) < 3.0 || Math.hypot(x - (s.grabAt.x - u.x * 3), z - (s.grabAt.z - u.z * 3)) < 5.5;
    const limb = { anchor: A };
    const bt = banyanParts({ x: s.trunk.x, z: s.trunk.z, ground, seed: 31 + sites.indexOf(s) * 101, hero: true, detail: quality, limb, avoid, dry });
    parts.push(...bt.parts); obstacles.push(...bt.obstacles);
    s.limb = limb.out;
    // rope lashing wrapped round the limb right above the anchor
    const lash = new THREE.TorusGeometry(0.4, 0.1, 4, 8);
    const lm = new THREE.Matrix4().compose(new THREE.Vector3(A.x, A.y + 0.4, A.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.atan2(limb.out.dir.x, limb.out.dir.z), 0)), new THREE.Vector3(1, 1, 1));
    parts.push({ geo: lash, m: lm, color: rope, grow: 0.15 });
    // launch deck at the trunk: plank top, four posts, a tie-off post and a short ladder on the land side
    const d = s.deck, deckC = new THREE.Vector3(d.x, d.top - 0.12, d.z);
    parts.push({ geo: new THREE.BoxGeometry(1, 1, 1), m: at(deckC.x, deckC.y, deckC.z, 2.4, 0.24, 2.2, yaw), color: plank, grow: 0.08 });
    const v = vhat;
    for (const [a, b2] of [[-0.95, -0.85], [-0.95, 0.85], [0.95, -0.85], [0.95, 0.85]]) {
      const p = deckC.clone().addScaledVector(u, a).addScaledVector(v, b2);
      parts.push({ geo: new THREE.BoxGeometry(1, 1, 1), m: between(new THREE.Vector3(p.x, d.ground - 0.6, p.z), new THREE.Vector3(p.x, d.top - 0.2, p.z), 0.22, 0.22), color: plankD, grow: 0.06 });
    }
    for (const sgn of [-1, 1]) {
      const r0 = deckC.clone().addScaledVector(u, -1.35).addScaledVector(v, sgn * 0.45);
      parts.push({ geo: new THREE.BoxGeometry(1, 1, 1), m: between(new THREE.Vector3(r0.x - u.x * 0.6, d.ground - 0.3, r0.z - u.z * 0.6), new THREE.Vector3(r0.x, d.top + 0.6, r0.z), 0.12, 0.12), color: plankD, grow: 0.05 });
    }
    { const hp = deckC.clone().addScaledVector(u, 1.05);
      parts.push({ geo: new THREE.BoxGeometry(1, 1, 1), m: between(new THREE.Vector3(hp.x, d.top - 0.1, hp.z), new THREE.Vector3(hp.x, d.top + 0.55, hp.z), 0.16, 0.16), color: plankD, grow: 0.05 }); }
    for (let k = 1; k <= 4; k++) {
      const t = k / 5, b = deckC.clone().addScaledVector(u, -1.35 - 0.6 * (1 - t)); b.y = d.ground + (d.top - d.ground) * t;
      parts.push({ geo: new THREE.BoxGeometry(1, 1, 1), m: at(b.x, b.y, b.z, 0.95, 0.09, 0.14, yaw + Math.PI / 2), color: plank, grow: 0.05 });
    }
  }
  // scattered valley banyans (LOD: no vines at low quality, fewer roots and canopy blobs)
  const extra = env.banyans || (river && ground ? planBanyans(river, ground) : []);
  for (const b of extra) { const bt = banyanParts({ x: b.x, z: b.z, ground, seed: b.seed, hero: false, detail: quality, dry }); parts.push(...bt.parts); obstacles.push(...bt.obstacles); }
  // ropes live in the same merged mesh (their vertices are rewritten each frame) so they get the ink outline for free.
  // A thick tan rope with a stopper knot and a frayed tassel, built at its true length (top at the anchor, -y down).
  const ropeGeo = ropeGeometry(0.085, true), ropeHull = ropeGeometry(0.135, false);
  const ropeParts = sites.map(() => { parts.push({ geo: ropeGeo, hullGeo: ropeHull, m: new THREE.Matrix4(), color: rope }); return parts.length - 1; });
  const mat = new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap });
  const trees = new THREE.Mesh(merge(parts, false), mat);
  const hull = new THREE.Mesh(merge(parts, true), OUTLINE);
  trees.matrixAutoUpdate = false; hull.matrixAutoUpdate = false;
  const group = new THREE.Group(); group.add(hull); group.add(trees);
  const tris = (trees.geometry.index.count + hull.geometry.index.count) / 3;
  const v = new THREE.Vector3(), nn = new THREE.Vector3(), nm = new THREE.Matrix3();
  // write rope i's vertices for the transform m (rotation about the anchor)
  function setRope(i, m) {
    for (const [mesh, src] of [[trees, ropeGeo], [hull, ropeHull]]) {
      const P = src.attributes.position, N = src.attributes.normal, nv = P.count;
      const g = mesh.geometry, o = g.userData.offsets[ropeParts[i]], pa = g.attributes.position, na = g.attributes.normal;
      nm.getNormalMatrix(m);
      for (let k = 0; k < nv; k++) {
        v.fromBufferAttribute(P, k).applyMatrix4(m); nn.fromBufferAttribute(N, k).applyMatrix3(nm).normalize();
        pa.setXYZ(o + k, v.x, v.y, v.z); na.setXYZ(o + k, nn.x, nn.y, nn.z);
      }
      pa.addUpdateRange(o * 3, nv * 3); na.addUpdateRange(o * 3, nv * 3);
      pa.needsUpdate = true; na.needsUpdate = true;
    }
  }
  return { group, tris, setRope, obstacles, banyans: sites.map((s) => ({ x: s.trunk.x, z: s.trunk.z, hero: true })).concat(extra.map((b) => ({ x: b.x, z: b.z, hero: false }))), meshes: { trees, hull } };
}

// rope (+ knot + tassel strands) as one indexed geometry with colours baked per vertex group
function ropeGeometry(r, strands) {
  const list = [];
  const cyl = new THREE.CylinderGeometry(r, r * 1.1, ROPE_L, 6, 3, true); cyl.translate(0, -ROPE_L / 2, 0); list.push(cyl);
  const knot = new THREE.IcosahedronGeometry(r * 2.1, 0); knot.translate(0, -ROPE_L - r, 0); list.push(knot);
  if (strands) for (let k = 0; k < 7; k++) {
    const a = k / 7 * Math.PI * 2, len = 0.38 + (k % 3) * 0.07;
    const st = new THREE.BoxGeometry(0.035, len, 0.035); st.translate(0, -len / 2, 0);
    st.rotateZ(Math.cos(a) * 0.28); st.rotateX(Math.sin(a) * 0.28);
    st.translate(Math.cos(a) * r * 0.8, -ROPE_L - r * 2.4, Math.sin(a) * r * 0.8); list.push(st);
  }
  let nv = 0; const pos = [], nor = [], idx = [];
  for (const g of list) {
    const gi = g.index ? g : (() => { g.setIndex([...Array(g.attributes.position.count).keys()]); return g; })();
    const P = gi.attributes.position, N = gi.attributes.normal;
    for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); }
    for (let i = 0; i < gi.index.count; i++) idx.push(gi.index.getX(i) + nv);
    nv += P.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

// rope end (hands) for a site at angle th: anchor + L(sin th * u, -cos th)
export function ropeEnd(s, th, out = new THREE.Vector3()) {
  return out.set(s.anchor.x + s.u.x * ROPE_L * Math.sin(th), s.anchor.y - ROPE_L * Math.cos(th), s.anchor.z + s.u.z * ROPE_L * Math.sin(th));
}

export class Swings {
  constructor(sites, built, player, waterAt, river) {
    this.sites = sites; this.built = built; this.player = player; this.waterAt = waterAt; this.river = river;
    this.mode = 'none';          // none | mount | swing | air
    this.site = null; this.th = 0; this.w = 0; this.t = 0;
    this.vel = new THREE.Vector3(); this.feet = new THREE.Vector3(); this.from = new THREE.Vector3();
    this.near = null;            // site whose rope you can grab right now
    this.last = null;            // { outcome: 'far'|'water'|'near'|'short', site, at, xp }
    this.onLand = null;          // callback(outcome, site, xp)
    this.swings = 0; this.landed = 0;
    this.diving = false;         // head-first dive set at release (dive held) or in the air
    this.flail = false;          // missed swing heading for the pool: cartoon flail
    this.onRelease = null;       // callback(site, speed)
    this.blocked = false;        // another move owns the hiker (no grab prompt)
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._e = new THREE.Vector3();
    for (const s of sites) player.obstacles.push({ x: s.deck.x, z: s.deck.z, r: DECK_R });
    for (const o of built.obstacles || []) player.obstacles.push(o);
    this.updateRopes();
  }
  get active() { return this.mode !== 'none'; }
  // drop out of a swing without landing logic (teleports / respawns)
  cancel() {
    if (this.mode === 'none') return;
    const s = this.site; s.rope.th = this.th; s.rope.w = this.w; s.rope.freeT = 0;
    this.mode = 'none'; this.site = null; this.player.mesh.quaternion.identity();
  }
  get mountedOrSwinging() { return this.mode === 'swing' || this.mode === 'mount'; }
  // nearest grabbable rope (hooked at its deck) within reach of the hiker
  findNear() {
    if (this.active || this.blocked) return null;
    const p = this.player.pos;
    if (this.player.water.depth > SWIM_AT) return null;
    let best = null, bd = (this.grabR || GRAB_R) + DECK_R;
    for (const s of this.sites) {
      if (!s.rope.hooked) continue;
      const d = Math.hypot(p.x - s.deck.x, p.z - s.deck.z);
      if (d < bd && Math.abs(p.y - s.deck.ground) < 3) { bd = d; best = s; }
    }
    return best;
  }
  // the grab / let-go action (E key or the touch button)
  action() {
    if (this.mode === 'swing' || this.mode === 'mount') return this.release();
    const s = this.findNear(); if (!s) return false;
    this.site = s; this.mode = 'mount'; this.t = 0; s.rope.hooked = false;
    this.th = s.theta0; this.w = RUN_START / ROPE_L; this.from.copy(this.player.pos);
    this.swings++;
    this.player.state = 'Swinging'; this.player.activeSkill = 'Climbing';
    return true;
  }
  // head-first dive while flying off the rope
  dive() { if (this.mode !== 'air') return false; this.diving = true; return true; }
  release(dive = false) {
    if (this.mode !== 'swing' && this.mode !== 'mount') return false;
    this.diving = !!dive; this.flail = false;
    const s = this.site;
    if (this.mode === 'mount') { this.mode = 'swing'; }
    // feet velocity on the rigid rope+body (radius L + HANG), plus a little push-off
    const R = ROPE_L + HANG, c = Math.cos(this.th), sn = Math.sin(this.th);
    this.vel.set(s.u.x * R * this.w * c, R * this.w * sn + KICK_UP, s.u.z * R * this.w * c);
    this.feetAt(this.feet);
    this.mode = 'air'; this.t = 0;
    s.rope.th = this.th; s.rope.w = this.w; s.rope.freeT = 0;
    this.player.state = this.diving ? 'Diving' : 'Airborne';
    if (this.onRelease) this.onRelease(s, Math.hypot(this.vel.x, this.vel.y, this.vel.z));
    return true;
  }
  feetAt(out) {
    const s = this.site; ropeEnd(s, this.th, out);
    return out.set(out.x + s.u.x * HANG * Math.sin(this.th), out.y - HANG * Math.cos(this.th), out.z + s.u.z * HANG * Math.sin(this.th));
  }
  pendulum(dt, pump) {
    const n = 4, h = dt / n;
    for (let i = 0; i < n; i++) {
      let a = -(G / ROPE_L) * Math.sin(this.th) - DAMP * this.w;
      if (pump * this.w > 0) a += PUMP * Math.sign(this.w) * Math.min(1, Math.abs(pump));
      this.w += a * h; this.th += this.w * h;
      if (Math.abs(this.th) > MAX_THETA) { this.th = Math.sign(this.th) * MAX_THETA; this.w = 0; }
    }
  }
  // advance; returns true while the swing owns the hiker (skip the normal movement update)
  update(dt, move) {
    const p = this.player;
    if (this.mode === 'none') { this.near = this.findNear(); this.idleRopes(dt); this.updateRopes(); return false; }
    this.near = null;
    const s = this.site;
    if (this.mode === 'mount') {
      // hop from the bank onto the deck edge and catch the rope
      this.t += dt; const k = Math.min(1, this.t / 0.3);
      this.feetAt(this.feet);
      p.pos.lerpVectors(this.from, this.feet, k * k * (3 - 2 * k));
      p.pos.y += Math.sin(Math.PI * k) * 0.8;
      if (k >= 1) this.mode = 'swing';
      this.pose(dt, 'mount');
    } else if (this.mode === 'swing') {
      const pump = move.x * s.u.x + move.z * s.u.z;
      this.pendulum(dt, pump);
      this.feetAt(p.pos);
      this.pose(dt, 'swing');
    } else if (this.mode === 'air') {
      this.t += dt;
      const n = 4, h = dt / n;
      for (let i = 0; i < n && this.mode === 'air'; i++) {
        this.vel.y -= G * h; this.feet.addScaledVector(this.vel, h);
        const w = this.waterAt(this.feet.x, this.feet.z);
        this.flail = !this.diving && this.vel.y < 0 && w.depth > SWIM_AT;
        if (w.depth > SWIM_AT && this.feet.y <= w.level - 0.4) this.land('water', w);
        else if (w.depth <= SWIM_AT && this.feet.y <= w.ground + Math.max(0, w.depth)) this.land(null, w);
        else if (this.t > 8) this.land(null, w);
      }
      if (this.mode === 'air') { p.pos.copy(this.feet); this.pose(dt, 'air'); }
    }
    if (this.mode === 'mount') { const k = Math.min(1, this.t / 0.3); s.rope.th = s.hookTh + (this.th - s.hookTh) * k; }
    else if (this.mode !== 'air' && this.site === s) s.rope.th = this.th;
    this.idleRopes(dt); this.updateRopes();
    return this.mode !== 'none';
  }
  land(kind, w) {
    const p = this.player, s = this.site, f = this.feet;
    // which side of the pool did we come down on? (+ = toward the far bank)
    const off = (f.x - s.pool.x) * s.u.x + (f.z - s.pool.z) * s.u.z;
    let outcome;
    if (kind === 'water') outcome = this.diving ? 'dive' : 'water';
    else if (off > 4 && w.depth < WADE_AT) outcome = 'far';
    else if (off < -4 && w.depth < WADE_AT) outcome = 'near';
    else outcome = 'short';
    this.mode = 'none';
    // hand back to the normal movement code at this spot (it decides swim / wade / walk)
    p.pos.x = f.x; p.pos.z = f.z;
    p.spawn(f.x, f.z);
    p.state = outcome === 'water' || outcome === 'dive' ? 'Swimming' : 'Idle';
    p.mesh.quaternion.identity();
    // keep the swing's momentum: hold a direction and it carries straight into a run
    if (outcome !== 'water' && outcome !== 'dive') p.setCarry(this.vel.x, this.vel.z);
    const vel = { x: this.vel.x, y: this.vel.y, z: this.vel.z };
    let xp = 0;
    if (outcome === 'far') { xp = SWING_XP; p.addXP('Climbing', xp); p.activeSkill = 'Climbing'; this.landed++; }
    this.last = { outcome, site: s.id, at: { x: f.x, y: f.y, z: f.z }, off, xp, t: this.t, vel };
    this.site = null; this.diving = false; this.flail = false;
    if (this.onLand) this.onLand(outcome, s, xp);
  }
  // free ropes swing out, settle, then get pulled back to their deck hook
  idleRopes(dt) {
    for (const s of this.sites) {
      const r = s.rope;
      if (r.hooked || (this.site === s && this.mode !== 'air')) continue;
      r.freeT += dt;
      if (r.freeT < 3.5) {
        for (let i = 0; i < 3; i++) { const h = dt / 3; r.w += (-(G / ROPE_L) * Math.sin(r.th) - 0.5 * r.w) * h; r.th += r.w * h; }
      } else {
        r.th += (s.hookTh - r.th) * Math.min(1, dt * 2.2); r.w = 0;
        if (Math.abs(r.th - s.hookTh) < 0.01) { r.th = s.hookTh; r.hooked = true; }
      }
    }
  }
  updateRopes() {
    const m = this._m, q = this._q, e = this._e;
    this.sites.forEach((s, i) => {
      const th = s.rope.th;
      if (s.rope.drawn === th) return;
      s.rope.drawn = th;
      ropeEnd(s, th, e);
      const dir = e.clone().sub(s.anchor).normalize().negate(); // local +y points from the knot up to the anchor
      q.setFromUnitVectors(UP, dir);
      m.compose(s.anchor, q, this._s.set(1, 1, 1));
      this.built.setRope(i, m);
    });
  }
  // body pose while on the rope / in the air
  pose(dt, phase) {
    const p = this.player, u = p.mesh.userData, s = this.site, k = Math.min(1, dt * 10);
    const lerp = (a, b) => a + (b - a) * k;
    const yaw = Math.atan2(s.u.x, s.u.z); p.facing = yaw;
    const tilt = phase === 'air' ? (this.diving ? Math.min(1.8, 0.5 + this.t * 2.2) : 0) : this.th;
    // align body up with the rope (pitch about the across-river axis), facing the far bank
    const qy = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
    const qt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tilt);
    const target = qy.multiply(qt);
    p.mesh.quaternion.slerp(target, phase === 'swing' ? 1 : Math.min(1, dt * 8));
    p.mesh.position.copy(p.pos);
    const hold = phase !== 'air';
    u.armL.rotation.x = lerp(u.armL.rotation.x, hold ? -3.0 : -2.2); u.armR.rotation.x = lerp(u.armR.rotation.x, hold ? -3.0 : -2.2);
    u.armL.rotation.z = lerp(u.armL.rotation.z, hold ? 0.22 : -0.7); u.armR.rotation.z = lerp(u.armR.rotation.z, hold ? -0.22 : 0.7);
    const kick = hold ? Math.max(-0.6, Math.min(0.6, this.w * 0.8)) : 0.4;
    u.legL.rotation.x = lerp(u.legL.rotation.x, -0.25 - kick); u.legR.rotation.x = lerp(u.legR.rotation.x, -0.15 - kick);
    u.body.position.y = lerp(u.body.position.y, 0); u.body.position.z = lerp(u.body.position.z, 0); u.body.rotation.x = lerp(u.body.rotation.x, 0);
    u.tail.rotation.x = -0.2 - Math.min(0.9, Math.abs(this.w) * 1.2);
    if (phase === 'air' && this.diving) { // arms locked overhead, legs together
      u.armL.rotation.x = -3.05; u.armR.rotation.x = -3.05; u.armL.rotation.z = 0.15; u.armR.rotation.z = -0.15; u.legL.rotation.x = 0.05; u.legR.rotation.x = 0.05;
    } else if (phase === 'air' && this.flail) { // cartoon windmill flail on the way down to the pool
      const t = performance.now() * 0.001;
      u.armL.rotation.x = -t * 22; u.armR.rotation.x = -t * 22 + Math.PI; u.armL.rotation.z = -1.0; u.armR.rotation.z = 1.0;
      u.legL.rotation.x = Math.sin(t * 25) * 0.9; u.legR.rotation.x = -Math.sin(t * 25) * 0.9;
    }
  }
}
