import * as THREE from 'three';
import { mulberry32 } from './noise.js';

// Procedural cel-shaded banyan: a fused trunk of pale grey-white columns with dark furrow streaks,
// buttress flares, gnarled spreading limbs, thin aerial roots (some reaching the ground as prop pillars),
// heart-leaf vines on the lower trunk and a broad, airy, flattened canopy with sun-glow patches.
// Everything is emitted as "parts" ({ geo, m, color, grow, noHull }) for one merged mesh + ink hull.

const UP = new THREE.Vector3(0, 1, 0);
export function between(a, b, sx = 1, sz = 1) {
  const d = new THREE.Vector3().subVectors(b, a), len = Math.max(1e-3, d.length());
  const q = new THREE.Quaternion().setFromUnitVectors(UP, d.clone().divideScalar(len));
  return new THREE.Matrix4().compose(a.clone().addScaledVector(d, 0.5), q, new THREE.Vector3(sx, len, sz));
}
export const at = (x, y, z, s = 1, sy = s, sz = s, yaw = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(s, sy, sz));

// shared low-poly primitives (unit height along y, centred)
const GEO = {
  col: new THREE.CylinderGeometry(1, 1, 1, 6, 1, true),
  colTaper: new THREE.CylinderGeometry(0.72, 1, 1, 6, 1, true),
  limb: new THREE.CylinderGeometry(0.8, 1, 1, 6, 1, true),
  root: new THREE.CylinderGeometry(1, 1, 1, 3, 1, true),
  flare: new THREE.CylinderGeometry(0.15, 1, 1, 4, 1, true),
  blob: new THREE.IcosahedronGeometry(1, 1),
  glow: new THREE.IcosahedronGeometry(1, 0),
  knob: new THREE.IcosahedronGeometry(1, 0),
};
// heart-shaped leaf (pothos), in the XY plane facing +z: 8-triangle fan
GEO.heart = (() => {
  const ring = [[0, -0.5], [0.42, -0.05], [0.5, 0.25], [0.28, 0.48], [0, 0.3], [-0.28, 0.48], [-0.5, 0.25], [-0.42, -0.05]];
  const pos = [0, 0.05, 0], idx = [];
  for (const [x, y] of ring) pos.push(x, y, 0);
  for (let i = 0; i < ring.length; i++) idx.push(0, 1 + i, 1 + ((i + 1) % ring.length));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill(0).flatMap(() => [0, 0, 1]), 3));
  g.setIndex(idx);
  return g;
})();

const BARK = ['#f0ece3', '#e2ddd2', '#d4cec2', '#f7f4ee'], FURROW = '#968f83', ROOTC = '#bfb6a6', PROP = '#cfc8bb';
const LEAF = ['#3f9e43', '#52b84a', '#2f8a48', '#47a94a'], GLOW = ['#d7ef7c', '#c4e66a'], VINE = ['#4fb348', '#6cc94f', '#2f8f45'];

// opts: { x, z, ground(x,z), seed, hero: bool, detail: 'high'|'low', limb: { anchor: Vector3, dir: {x,z} } (hero only),
//         height, avoid(x, z) -> true to keep roots/pillars out, dry(x, z) -> ground is dry land }
export function banyanParts(o) {
  const rnd = mulberry32(o.seed || 1), R = (a, b) => a + (b - a) * rnd();
  const parts = [], obstacles = [], limbs = [];
  const gy = o.ground(o.x, o.z), C = new THREE.Vector3(o.x, gy, o.z);
  const hero = !!o.hero, hi = o.detail === 'high';
  const H = o.height || (hero ? o.limb.anchor.y - gy + 0.2 : R(8.5, 10.5));
  // ---- fused trunk: a core plus a ring of pale columns leaning in, each with a furrow streak ----
  const nCol = hero ? 8 : (hi ? 5 : 4);
  parts.push({ geo: GEO.colTaper, m: between(C.clone().setY(gy - 0.6), C.clone().setY(gy + H + 0.6), hero ? 1.15 : 0.85, hero ? 1.15 : 0.85), color: BARK[1], grow: 0.1 });
  const cols = [];
  for (let i = 0; i < nCol; i++) {
    const a = (i / nCol) * Math.PI * 2 + R(-0.25, 0.25), off = (hero ? R(0.9, 1.45) : R(0.55, 1.0)), r = hero ? R(0.38, 0.72) : R(0.3, 0.5);
    const b = new THREE.Vector3(o.x + Math.cos(a) * off, gy - 0.5, o.z + Math.sin(a) * off);
    const topY = gy + H * R(0.72, 1.0), t = new THREE.Vector3(o.x + Math.cos(a) * off * 0.35, topY, o.z + Math.sin(a) * off * 0.35);
    parts.push({ geo: GEO.colTaper, m: between(b, t, r, r), color: BARK[i % BARK.length], grow: 0.09 });
    cols.push({ a, off, r, b, t });
    if (hero || hi) { // vertical furrow / streak running down the column's outer face
      const fb = b.clone().add(new THREE.Vector3(Math.cos(a + 0.35) * r * 0.93, 0.4, Math.sin(a + 0.35) * r * 0.93));
      const ft = t.clone().lerp(b, 0.25).add(new THREE.Vector3(Math.cos(a + 0.35) * r * 0.75, 0, Math.sin(a + 0.35) * r * 0.75));
      parts.push({ geo: GEO.root, m: between(fb, ft, 0.07, 0.07), color: FURROW, noHull: true });
    }
  }
  // buttress flares where the columns meet the ground
  for (let i = 0; i < (hero ? 6 : 4); i++) {
    const a = (i / (hero ? 6 : 4)) * Math.PI * 2 + 0.4, off = hero ? 1.9 : 1.3;
    const fb = new THREE.Vector3(o.x + Math.cos(a) * off, gy - 0.3, o.z + Math.sin(a) * off);
    parts.push({ geo: GEO.flare, m: between(fb, new THREE.Vector3(o.x + Math.cos(a) * off * 0.5, gy + (hero ? 2.2 : 1.5), o.z + Math.sin(a) * off * 0.5), hero ? 0.75 : 0.5, hero ? 0.75 : 0.5), color: BARK[2], grow: 0.07 });
  }
  obstacles.push({ x: o.x, z: o.z, r: hero ? 2.4 : 1.8 });
  // ---- limbs: a gnarled polyline of tapering segments ----
  const limb = (pts, r0, r1, color = BARK[0]) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const ra = r0 + (r1 - r0) * (i / (pts.length - 1)), rb = r0 + (r1 - r0) * ((i + 1) / (pts.length - 1));
      parts.push({ geo: GEO.limb, m: between(pts[i], pts[i + 1], (ra + rb) / 2, (ra + rb) / 2), color, grow: 0.08 });
      if (i > 0 && hi) parts.push({ geo: GEO.knob, m: at(pts[i].x, pts[i].y, pts[i].z, ra * 1.08), color, grow: 0.06 }); // knuckle at each bend
    }
    limbs.push({ pts, r0, r1 });
  };
  const top = C.clone().setY(gy + H * 0.85);
  let swingDir = null;
  if (hero) {
    // the long horizontal swing limb: gnarled near the trunk, straight over the rope anchor
    const A = o.limb.anchor, l0 = C.clone().setY(A.y - 0.3);
    const lMid = l0.clone().lerp(new THREE.Vector3(A.x, A.y, A.z), 0.55); lMid.y = A.y + 0.55;
    const k1 = l0.clone().lerp(lMid, 0.5); k1.y += 0.7;
    const ld = new THREE.Vector3(A.x - lMid.x, 0, A.z - lMid.z).normalize();
    const lEnd = new THREE.Vector3(A.x, A.y + 0.34, A.z).addScaledVector(ld, 2.2);
    limb([l0, k1, lMid, lEnd], 0.85, 0.32);
    o.limb.out = { from: l0.clone(), mid: lMid.clone(), to: lEnd.clone(), dir: ld.clone() };
    swingDir = Math.atan2(ld.z, ld.x);
  }
  const nLimb = hero ? (hi ? 5 : 4) : (hi ? 4 : 3);
  for (let i = 0; i < nLimb; i++) {
    let a = (i / nLimb) * Math.PI * 2 + R(-0.3, 0.3);
    if (swingDir !== null) { a = swingDir + Math.PI * (0.45 + 1.1 * (i / (nLimb - 1))); }
    const len = hero ? R(8, 11.5) : R(5.5, 8), y0 = top.y + R(-0.8, 0.6);
    const dx = Math.cos(a), dz = Math.sin(a), pts = [new THREE.Vector3(o.x, y0, o.z)];
    for (let k = 1; k <= 3; k++) {
      const t = k / 3, sway = R(-0.9, 0.9);
      pts.push(new THREE.Vector3(o.x + dx * len * t - dz * sway, y0 + Math.sin(t * Math.PI) * R(1.0, 2.2) + t * R(-0.4, 1.4), o.z + dz * len * t + dx * sway));
    }
    limb(pts, hero ? 0.62 : 0.45, hero ? 0.22 : 0.17);
  }
  // ---- broad airy canopy: flattened blobs over the limbs with gaps, plus sun-glow patches on top ----
  const blob = (p, r, sy, color, glow = false) => parts.push({ geo: glow ? GEO.glow : GEO.blob, m: at(p.x, p.y, p.z, r, r * sy, r, R(0, 6.28)), color, grow: glow ? 0 : 0.06 * r, noHull: glow });
  blob(top.clone().setY(top.y + (hero ? 5.2 : 3.8)), hero ? 5.6 : 4.2, 0.42, LEAF[0]);
  limbs.forEach((lb, i) => {
    const e = lb.pts[lb.pts.length - 1], m2 = lb.pts[Math.floor(lb.pts.length / 2)];
    const isSwing = hero && i === 0;
    if (isSwing) {
      // keep the swing limb's outer half open so the rope and the swing read clearly
      blob(m2.clone().setY(m2.y + 3.4), 3.4, 0.42, LEAF[1]);
      blob(e.clone().setY(e.y + 3.6), 2.6, 0.45, LEAF[3]);
    } else {
      blob(e.clone().setY(e.y + R(1.6, 2.4)), hero ? R(3.4, 4.4) : R(2.8, 3.6), R(0.42, 0.55), LEAF[i % LEAF.length]);
      if (hi) blob(m2.clone().setY(m2.y + R(2.4, 3.2)), hero ? R(2.6, 3.4) : 2.4, 0.45, LEAF[(i + 2) % LEAF.length]);
    }
  });
  // glow patches: small pale yellow-green caps poking out of the sunlit tops
  for (let i = 0; i < (hero ? 4 : hi ? 2 : 0); i++) {
    const lb = limbs[(i * 2 + (hero ? 1 : 0)) % limbs.length], e = lb.pts[lb.pts.length - 1];
    blob(new THREE.Vector3(e.x + R(-1, 1), e.y + (hero ? 3.6 : 3.0) + R(0, 0.6), e.z + R(-1, 1)), R(1.2, 1.8), 0.5, GLOW[i % 2], true);
  }
  // ---- aerial roots: thin strands hanging from the limbs; some reach the ground as prop pillars ----
  const nRoot = hero ? (hi ? 40 : 16) : (hi ? 14 : 5);
  for (let i = 0, tries = 0; i < nRoot && tries < nRoot * 6; tries++) {
    const lb = limbs[Math.floor(rnd() * limbs.length)], k = Math.floor(rnd() * (lb.pts.length - 1)), t = rnd();
    const p = lb.pts[k].clone().lerp(lb.pts[k + 1], t);
    if (o.avoid && o.avoid(p.x, p.z)) continue;
    const rad = lb.r0 + (lb.r1 - lb.r0) * ((k + t) / (lb.pts.length - 1));
    const topP = p.clone(); topP.y -= rad * 0.8;
    const g = o.ground(p.x, p.z);
    const toGround = rnd() < (hero ? 0.28 : 0.35) && (!o.dry || o.dry(p.x, p.z)) && topP.y - g < 13;
    if (toGround) {
      const r = R(0.2, 0.34), pillarTop = g + (topP.y - g) * R(0.45, 0.7);
      parts.push({ geo: GEO.col, m: between(new THREE.Vector3(p.x, g - 0.4, p.z), new THREE.Vector3(p.x, pillarTop, p.z), r, r), color: PROP, grow: 0.06 });
      parts.push({ geo: GEO.flare, m: between(new THREE.Vector3(p.x, g - 0.2, p.z), new THREE.Vector3(p.x, g + 0.9, p.z), r * 2.1, r * 2.1), color: PROP, grow: 0.05 });
      parts.push({ geo: GEO.root, m: between(new THREE.Vector3(p.x, pillarTop - 0.2, p.z), topP, 0.07, 0.07), color: ROOTC, noHull: true });
      obstacles.push({ x: p.x, z: p.z, r: r + 0.35 });
    } else {
      const len = Math.min(topP.y - g - 1.2, R(2.2, hero ? 7 : 5));
      if (len < 1) continue;
      const end = topP.clone(); end.y -= len; end.x += R(-0.15, 0.15); end.z += R(-0.15, 0.15);
      parts.push({ geo: GEO.root, m: between(topP, end, R(0.035, 0.06), R(0.035, 0.06)), color: ROOTC, noHull: true });
    }
    i++;
  }
  // ---- heart-leaf vines climbing the lower trunk columns ----
  const nVine = hero ? (hi ? 64 : 30) : (hi ? 14 : 0);
  if (nVine) {
    const per = Math.ceil(nVine / Math.min(cols.length, hero ? 5 : 3));
    const zA = new THREE.Vector3(), xA = new THREE.Vector3(), yA = new THREE.Vector3(), mm = new THREE.Matrix4();
    for (let c = 0, made = 0; c < cols.length && made < nVine; c += (hero ? 1 : 2)) {
      const cl = cols[c], ph = R(0, 6.28), vc = VINE[c % VINE.length];
      for (let k = 0; k < per && made < nVine; k++, made++) {
        const y = gy + 0.3 + k * R(0.3, 0.42), ang = cl.a + Math.sin(ph + k * 0.9) * 1.1;  // weaves side to side as it climbs
        const f = (y - cl.b.y) / (cl.t.y - cl.b.y), cx = cl.b.x + (cl.t.x - cl.b.x) * f, cz = cl.b.z + (cl.t.z - cl.b.z) * f;
        const rr = cl.r * (1 - 0.28 * f) + 0.04;
        zA.set(Math.cos(ang), R(-0.1, 0.25), Math.sin(ang)).normalize();
        xA.crossVectors(UP, zA).normalize(); yA.crossVectors(zA, xA);
        const roll = R(-0.6, 0.6); xA.applyAxisAngle(zA, roll); yA.applyAxisAngle(zA, roll);
        const s = R(0.3, 0.44);
        mm.makeBasis(xA.clone().multiplyScalar(s), yA.clone().multiplyScalar(s), zA.clone().multiplyScalar(s));
        mm.setPosition(cx + Math.cos(ang) * rr, y, cz + Math.sin(ang) * rr);
        parts.push({ geo: GEO.heart, m: mm.clone(), color: rnd() < 0.3 ? VINE[(c + 1) % VINE.length] : vc, noHull: true });
      }
    }
  }
  return { parts, obstacles, top: gy + H + 6 };
}
