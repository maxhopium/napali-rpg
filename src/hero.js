import * as THREE from 'three';
import { makeBones, skinParts, M, segment, SpringBone } from './rig.js';
import { HIKER_SCALE } from './player.js';

// The hero: a stylized, cel-shaded teen in an oversized olive bomber over a white tee, loose black cargo pants,
// barefoot, with a big mop of shoulder-length curls. One skinned mesh + one outline hull (2 draw calls).
// Model space is metres, facing +z; -x is the hero's right side.

const C = { skin: '#e6b993', skinD: '#c98f6b', tee: '#f4f1ea', olive: '#66703f', oliveD: '#4c5530', rib: '#3e4628', pants: '#26262d', pocket: '#33333c', hair: '#5a3a22', hairL: '#77502f', hairD: '#43291a', eye: '#231d1b', white: '#ffffff' };
const OUTLINE = new THREE.MeshBasicMaterial({ color: 0x14213a, side: THREE.BackSide });
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const BONES = [
  ['hips', -1, [0, 0.95, 0]], ['spine', 0, [0, 1.06, 0]], ['chest', 1, [0, 1.27, 0]], ['neck', 2, [0, 1.425, 0]], ['head', 3, [0, 1.455, 0]],
  ['armR', 2, [-0.19, 1.405, 0]], ['foreR', 5, [-0.212, 1.12, 0]], ['handR', 6, [-0.222, 0.875, 0.01]], ['cuffR', 6, [-0.22, 0.95, 0]],
  ['armL', 2, [0.19, 1.405, 0]], ['foreL', 9, [0.212, 1.12, 0]], ['handL', 10, [0.222, 0.875, 0.01]], ['cuffL', 10, [0.22, 0.95, 0]],
  ['legR', 0, [-0.1, 0.9, 0]], ['shinR', 13, [-0.1, 0.48, 0]], ['footR', 14, [-0.1, 0.08, 0]],
  ['legL', 0, [0.1, 0.9, 0]], ['shinL', 16, [0.1, 0.48, 0]], ['footL', 17, [0.1, 0.08, 0]],
  ['hemFR', 1, [-0.1, 1.03, 0.15]], ['hemFL', 1, [0.1, 1.03, 0.15]], ['hemB', 1, [0, 1.03, -0.16]],
  ['hTop', 4, [0, 1.62, -0.01]], ['hBackR', 4, [-0.09, 1.5, -0.14]], ['hBackL', 4, [0.09, 1.5, -0.14]],
  ['hSideR', 4, [-0.18, 1.49, 0.0]], ['hSideL', 4, [0.18, 1.49, 0.0]], ['hBackLow', 4, [0, 1.4, -0.15]], ['hFront', 4, [0, 1.61, 0.12]],
].map(([name, parent, pos]) => ({ name, parent, pos }));
const B = Object.fromEntries(BONES.map((b, i) => [b.name, i]));
const HAIR = ['hTop', 'hBackR', 'hBackL', 'hSideR', 'hSideL', 'hBackLow', 'hFront'];

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// blend two bones across a joint height (bind pose is upright, so y works)
const joint = (above, below, y0, band = 0.05) => (v) => { const t = sstep(y0 - band, y0 + band, v.y); return [[above, t], [below, 1 - t]]; };

export function buildHero(gradientMap, quality = 'high') {
  const root = new THREE.Group(), body = new THREE.Group(), model = new THREE.Group();
  root.add(body); body.add(model); model.scale.setScalar(1 / HIKER_SCALE); // root keeps the legacy scale, model is in metres
  const bones = makeBones(BONES), parts = [];
  const add = (geo, color, m, bone, ink = 0.011) => parts.push({ geo, color, m, bone, ink });
  const seg = (a, b, r0, r1, color, bone, ink, radial = 8) => { const s = segment(a, b, r0, r1, radial); add(s.geo, color, s.m, bone, ink); };
  const lo = quality !== 'high';

  // ---- legs: baggy black cargo pants, bare feet ----
  for (const sx of [-1, 1]) {
    const L = sx < 0 ? 'R' : 'L', leg = B['leg' + L], shin = B['shin' + L], foot = B['foot' + L], x = 0.1 * sx;
    seg(V(x, 0.92, 0), V(x, 0.47, 0.005), 0.088, 0.078, C.pants, joint(leg, shin, 0.5), 0.011);
    seg(V(x, 0.5, 0.005), V(x, 0.13, 0), 0.078, 0.074, C.pants, joint(leg, shin, 0.5), 0.011);
    add(new THREE.TorusGeometry(0.066, 0.02, 5, 10), C.pants, M(x, 0.14, 0, Math.PI / 2), shin, 0.008);          // bunched hem
    add(new THREE.BoxGeometry(0.05, 0.13, 0.11), C.pocket, M(x + 0.075 * sx, 0.66, 0.0, 0, 0, 0.04 * sx), leg, 0.008); // cargo pocket
    add(new THREE.BoxGeometry(0.056, 0.03, 0.118), C.pants, M(x + 0.078 * sx, 0.735, 0.0, 0, 0, 0.04 * sx), leg, 0.006);
    seg(V(x, 0.14, 0), V(x, 0.06, 0.005), 0.034, 0.036, C.skin, shin, 0.008, 6);                                   // ankle
    add(new THREE.SphereGeometry(1, 8, 5), C.skin, M(x, 0.035, 0.05, 0, 0, 0, 0.048, 0.034, 0.105), foot, 0.008);  // bare foot
    add(new THREE.SphereGeometry(1, 6, 4), C.skin, M(x - 0.01 * sx, 0.03, 0.135, 0, 0, 0, 0.03, 0.02, 0.03), foot, 0.006); // toes
  }
  add(new THREE.CylinderGeometry(0.165, 0.155, 0.2, 10), C.pants, M(0, 0.93, 0, 0, 0, 0, 1, 1, 0.82), B.hips, 0.011);

  // ---- white tee and the open olive bomber ----
  const torso = (v) => v.y < 1.0 ? [[B.hips, 1]] : v.y < 1.14 ? joint(B.spine, B.hips, 1.07, 0.07)(v) : joint(B.chest, B.spine, 1.2, 0.06)(v);
  add(new THREE.CylinderGeometry(0.148, 0.155, 0.44, 10), C.tee, M(0, 1.19, 0, 0, 0, 0, 1, 1, 0.8), torso, 0.0);
  const hemW = (v) => {
    if (v.y > 1.1) return torso(v);
    const a = Math.atan2(v.x, v.z), fr = Math.max(0, Math.cos(a + 0.6)), fl = Math.max(0, Math.cos(a - 0.6)), bk = Math.max(0, -Math.cos(a)) + 0.05;
    const t = 1 - sstep(0.96, 1.1, v.y), s = fr + fl + bk;
    return [[B.spine, 1 - t], [B.hemFR, t * fr / s], [B.hemFL, t * fl / s], [B.hemB, t * bk / s]];
  };
  const jacket = new THREE.CylinderGeometry(0.188, 0.205, 0.48, 12, 2); add(jacket, C.olive, M(0, 1.175, 0, 0, 0, 0, 1, 1, 0.86), hemW, 0.012);
  add(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 12), C.rib, M(0, 0.955, 0, 0, 0, 0, 1.02, 1, 0.88), hemW, 0.008);   // ribbed waistband
  add(new THREE.BoxGeometry(0.12, 0.44, 0.03), C.tee, M(0, 1.17, 0.168), hemW, 0.0);                                   // tee showing through the open front
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.04, 0.47, 0.04), C.oliveD, M(0.074 * sx, 1.175, 0.172, 0, 0.25 * sx, 0), hemW, 0.008); // open zip edges
  add(new THREE.TorusGeometry(0.105, 0.04, 6, 12), C.rib, M(0, 1.41, -0.005, Math.PI / 2 + 0.15, 0, 0, 1, 0.9, 1), B.chest, 0.01); // collar
  add(new THREE.SphereGeometry(0.03, 6, 4), C.olive, M(0.13, 1.33, 0.12), B.chest, 0.005);                             // sleeve-pocket bump

  // ---- arms: oversized sleeves that sag past the wrist, loose cuffs ----
  for (const sx of [-1, 1]) {
    const L = sx < 0 ? 'R' : 'L', arm = B['arm' + L], fore = B['fore' + L], hand = B['hand' + L], cuff = B['cuff' + L];
    add(new THREE.SphereGeometry(0.09, 8, 6), C.olive, M(0.185 * sx, 1.385, 0), (v) => [[arm, 0.6], [B.chest, 0.4]], 0.012); // dropped shoulder
    seg(V(0.19 * sx, 1.4, 0), V(0.212 * sx, 1.11, 0), 0.08, 0.074, C.olive, joint(arm, fore, 1.13, 0.04), 0.012);
    seg(V(0.212 * sx, 1.14, 0), V(0.22 * sx, 0.925, 0.005), 0.074, 0.07, C.olive, (v) => v.y < 0.99 ? [[cuff, 1]] : joint(arm, fore, 1.13, 0.04)(v), 0.012);
    add(new THREE.CylinderGeometry(0.058, 0.062, 0.035, 9), C.rib, M(0.221 * sx, 0.925, 0.005), cuff, 0.008);
    add(new THREE.SphereGeometry(1, 6, 5), C.skin, M(0.223 * sx, 0.855, 0.012, 0, 0, 0, 0.036, 0.055, 0.026), hand, 0.008);
    add(new THREE.SphereGeometry(1, 5, 4), C.skin, M(0.205 * sx, 0.865, 0.035, 0.3, 0, 0, 0.012, 0.03, 0.012), hand, 0.005); // thumb
  }

  // ---- head and face (big anime eyes) ----
  seg(V(0, 1.4, 0), V(0, 1.46, 0.005), 0.046, 0.044, C.skin, joint(B.head, B.neck, 1.44, 0.02), 0.008, 8);
  add(new THREE.SphereGeometry(0.118, 12, 8), C.skin, M(0, 1.52, 0.005, 0, 0, 0, 1, 1.07, 1.02), B.head, 0.01);
  add(new THREE.SphereGeometry(1, 8, 6), C.skin, M(0, 1.455, 0.05, 0, 0, 0, 0.085, 0.05, 0.075), B.head, 0.0);           // jaw
  for (const sx of [-1, 1]) {
    add(new THREE.SphereGeometry(1, 8, 6), C.eye, M(0.043 * sx, 1.515, 0.106, 0, 0.35 * sx, 0, 0.021, 0.03, 0.01), B.head, 0);
    add(new THREE.SphereGeometry(1, 6, 4), C.white, M(0.037 * sx, 1.527, 0.115, 0, 0, 0, 0.007, 0.009, 0.004), B.head, 0);
    add(new THREE.BoxGeometry(0.035, 0.007, 0.01), C.hairD, M(0.046 * sx, 1.556, 0.108, 0, 0.3 * sx, -0.12 * sx), B.head, 0); // brows
  }
  add(new THREE.BoxGeometry(0.028, 0.005, 0.006), C.skinD, M(0, 1.463, 0.112), B.head, 0);                              // mouth

  // ---- the hair: a big messy mop of curl lumps, shoulder length, on 7 spring bones ----
  const r = rng(7), hc = V(0, 1.535, -0.02), blobs = [], N = lo ? 33 : 46;
  for (let i = 0; i < N; i++) {
    const y = 1 - (i + 0.5) / N * 2, rad = Math.sqrt(1 - y * y), th = i * 2.39996 + 0.3;
    let p = V(Math.cos(th) * rad, y, Math.sin(th) * rad);                 // unit sphere, z = front
    if (p.z > 0.2 && p.y < 0.42) continue;                                  // leave the face open (fringe stays above the brows)
    if (p.y < -0.55 && p.z > -0.2) continue;
    let s = 0.078 + r() * 0.03, out = 1 + (r() < 0.2 ? 0.2 : 0.07 * r());
    p = V(p.x * 0.19 * out, p.y * 0.15 * out, p.z * 0.18 * out);
    if (p.y < 0) { p.y = Math.max(p.y * 1.9, -0.2); p.x *= 1.38; p.z = p.z * 1.12 - 0.02; s *= 0.9; }   // shoulder-length curls hang down the back and sides
    p.add(hc); p.y = Math.min(p.y, 1.635); blobs.push({ p, s });
  }
  for (let i = 0; i < 6; i++) { const a = -1.0 + i * 0.4; blobs.push({ p: V(Math.sin(a) * 0.12, 1.6 + r() * 0.015, 0.1 + Math.cos(a) * 0.035), s: 0.055 + r() * 0.012 }); } // fringe curls over the brow
  for (let i = 0; i < (lo ? 7 : 9); i++) { const a = Math.PI * (0.55 + 0.9 * i / (lo ? 6 : 8)); blobs.push({ p: V(Math.cos(a) * 0.215, 1.36 + r() * 0.05, -Math.abs(Math.sin(a)) * 0.15 - 0.04), s: 0.07 + r() * 0.02 }); } // curls resting on the shoulders (sides and back)
  for (let i = 0; i < 5; i++) { const a = r() * 6.28; blobs.push({ p: V(Math.cos(a) * 0.2, 1.6 + r() * 0.03, Math.sin(a) * 0.16 - 0.03), s: 0.06 + r() * 0.02 }); } // stray lumps
  const hb = HAIR.map((n) => ({ i: B[n], p: V(...BONES[B[n]].pos) }));
  const seg2 = lo ? [6, 4] : [7, 4];
  for (const bl of blobs) {
    const near = hb.map((h) => ({ i: h.i, d: h.p.distanceTo(bl.p) })).sort((a, b) => a.d - b.d);
    const hang = Math.max(0.3, Math.min(1, (1.6 - bl.p.y) / 0.22));
    const w = [[near[0].i, hang * 0.7], [near[1].i, hang * 0.3], [B.head, 1 - hang * 0.85]];
    const col = r() < 0.3 ? C.hairL : r() < 0.15 ? C.hairD : C.hair;
    const top = Math.min(bl.s, 1.70 - bl.p.y);                                // the mop tops out at 1.70 m
    add(new THREE.SphereGeometry(1, seg2[0], seg2[1]), col, M(bl.p.x, bl.p.y, bl.p.z, 0, r() * 3, 0, bl.s, Math.max(0.03, top), bl.s * 0.95), () => w, 0.013);
  }

  const { geo, hull } = skinParts(parts);
  const mat = new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap });
  const mesh = new THREE.SkinnedMesh(geo, mat), ink = new THREE.SkinnedMesh(hull, OUTLINE);
  model.add(bones[0]); model.add(mesh); model.add(ink);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  mesh.bind(skeleton); ink.bind(skeleton, mesh.bindMatrix);
  mesh.frustumCulled = false; ink.frustumCulled = false; mesh.name = 'hero'; ink.name = 'hero-ink';
  const tail = new THREE.Object3D(); body.add(tail);                        // legacy hook (the old scarf tail), no geometry
  // legacy limb names: the code before v0.6 drove "armL/legL" on the -x side; keep that mapping
  root.userData = { body, legL: bones[B.legR], legR: bones[B.legL], armL: bones[B.armR], armR: bones[B.armL], tail, bones, B, mesh, ink, model, tris: (geo.index.count + hull.index.count) / 3 };
  root.scale.setScalar(HIKER_SCALE);
  return root;
}

// ---------------- procedural animation ----------------
const LEG_T = 0.42, LEG_S = 0.4, LEG_REST = 0.82;
const legH = (th, kn) => LEG_T * Math.cos(th) + LEG_S * Math.cos(th + kn);
const ease = (t) => t * t * (3 - 2 * t), clamp01 = (t) => Math.max(0, Math.min(1, t));
// keyframes: [[t, value], ...] smoothstep between
const key = (ks, t) => { if (t <= ks[0][0]) return ks[0][1]; for (let i = 1; i < ks.length; i++) if (t <= ks[i][0]) { const a = ks[i - 1], b = ks[i]; return a[1] + (b[1] - a[1]) * ease((t - a[0]) / (b[0] - a[0])); } return ks[ks.length - 1][1]; };
const EMOTES = { hairpush: 1.0, dance: 2.6, tada: 1.7, crouch: 2.0 };
const LEGACY = [['armL', 'x'], ['armL', 'z'], ['armR', 'x'], ['armR', 'z'], ['legL', 'x'], ['legR', 'x']];

export class HeroAnim {
  constructor(mesh) {
    const u = mesh.userData; this.mesh = mesh; this.u = u; this.b = u.bones; this.B = u.B;
    this.phase = 0; this.t = 0; this.w = 0; this.mode = 'idle'; this.anim = 'idle'; this.base = null; this.bodyBase = null;
    this.emote = null; this.emoteT = 0; this.pending = null; this.pendingT = 0; this.nextVar = 9 + Math.random() * 4; this.idleT = 0;
    this.airT = 0; this.landT = 0; this.landAmp = 0; this.crouchT = 0; this.played = {}; this.cur = {}; this.lastHop = false;
    const sp = (n, o) => new SpringBone(this.b[this.B[n]], o);
    this.springs = [
      sp('handR', { dir: [0, -1, 0], len: 0.08, k: 160, c: 11, max: 0.9 }), sp('handL', { dir: [0, -1, 0], len: 0.08, k: 160, c: 11, max: 0.9 }),
      sp('cuffR', { dir: [0, -1, 0], len: 0.09, k: 70, c: 6, max: 0.7 }), sp('cuffL', { dir: [0, -1, 0], len: 0.09, k: 70, c: 6, max: 0.7 }),
      sp('hemFR', { dir: [0, -1, 0.15], len: 0.12, k: 55, c: 5, max: 0.7 }), sp('hemFL', { dir: [0, -1, 0.15], len: 0.12, k: 55, c: 5, max: 0.7 }), sp('hemB', { dir: [0, -1, -0.15], len: 0.12, k: 50, c: 5, max: 0.7 }),
      sp('hTop', { dir: [0, 0.5, -0.86], len: 0.12, k: 60, c: 5.5, max: 0.5 }),
      sp('hBackR', { dir: [-0.2, -1, -0.35], len: 0.16, k: 42, c: 4.5, max: 0.7 }), sp('hBackL', { dir: [0.2, -1, -0.35], len: 0.16, k: 42, c: 4.5, max: 0.7 }),
      sp('hSideR', { dir: [-0.5, -1, 0], len: 0.15, k: 46, c: 4.5, max: 0.7 }), sp('hSideL', { dir: [0.5, -1, 0], len: 0.15, k: 46, c: 4.5, max: 0.7 }),
      sp('hBackLow', { dir: [0, -1, -0.2], len: 0.18, k: 38, c: 4, max: 0.8 }), sp('hFront', { dir: [0, -0.4, 1], len: 0.08, k: 70, c: 6, max: 0.5 }),
    ];
    this.hair = this.springs.slice(7);
  }
  // restore the channels the legacy pose code animates, so its smoothing keeps working from its own values
  pre() {
    if (!this.base) return; const u = this.u;
    LEGACY.forEach(([n, a], i) => { u[n].rotation[a] = this.base[i]; });
    u.body.position.y = this.bodyBase[0]; u.body.position.z = this.bodyBase[1]; u.body.rotation.x = this.bodyBase[2];
  }
  play(name) { if (name === 'hairpush' || name in EMOTES) { this.emote = name; this.emoteT = 0; this.pending = null; this.played[name] = (this.played[name] || 0) + 1; if (name === 'hairpush' || name === 'tada') this.kickHair(name === 'tada' ? 1.2 : 0.6); } }
  queue(name) { if (this.emote === 'tada' && name === 'dance') return; this.pending = name; this.pendingT = 3; }
  cancel() { this.emote = null; this.pending = null; }
  land(impact) { this.landT = 0.42; this.landAmp = Math.min(1, 0.45 + impact * 0.08); this.kickHair(0.5 + Math.min(1, impact * 0.08)); }
  crouch() { this.crouchT = 0.28; }
  // v0.16 constant breeze: the shirt hem and the hair springs lean and flutter with the wind (w ~ 0.3-1.7 gusts)
  wind(dt, t, w) { const a = 1.6 * w * dt;
    for (let i = 4; i < this.springs.length; i++) { const s = this.springs[i], ph = t * 2.3 + i * 1.7;
      s.kick(a * (0.9 + 0.6 * Math.sin(ph)), a * 0.15 * Math.sin(ph * 1.7), a * 0.45 * Math.cos(ph * 0.8)); } }
  kickHair(a) { for (const s of this.hair) s.kick((Math.random() - 0.5) * a, a * (0.8 + Math.random() * 0.6), -a * 0.5 * Math.random()); }
  hairOffset() { let m = 0; for (const s of this.hair) if (s.p) { const q = new THREE.Vector3(); s.bone.getWorldPosition(q); m = Math.max(m, s.v.length()); } return m; }

  post(dt, c) {
    const u = this.u, b = this.b, B = this.B; this.t += dt;
    this.base = LEGACY.map(([n, a]) => u[n].rotation[a]); this.bodyBase = [u.body.position.y, u.body.position.z, u.body.rotation.x];
    if (c.input) this.cancel();
    if (this.pendingT > 0) { this.pendingT -= dt; if (this.pendingT <= 0) this.pending = null; }
    const grounded = !c.swing && !c.move, still = grounded && c.state === 'Idle' && c.speed < 0.3;
    if (this.emote && (!still || c.input)) this.emote = null;
    if (!this.emote && this.pending && still && !c.input) this.play(this.pending);
    if (still && !this.emote) { this.idleT += dt; if (this.idleT > this.nextVar) { this.play('hairpush'); this.idleT = 0; this.nextVar = 8 + Math.random() * 7; } } else if (!still) this.idleT = 0;
    if (this.emote) { this.emoteT += dt; if (this.emoteT >= EMOTES[this.emote]) this.emote = null; }
    const hop = c.move === 'air' && c.kind === 'hop';
    if (hop && !this.lastHop) this.airT = 0; this.lastHop = hop; if (hop) this.airT += dt;
    if (this.landT > 0) this.landT -= dt; if (this.crouchT > 0) this.crouchT -= dt;

    let mode = 'legacy';
    if (c.ride) mode = 'ride';
    else if (hop) mode = 'jump';
    else if (grounded && c.state === 'Sneaking') mode = 'sneak';
    else if (grounded && c.state === 'Crouching') mode = 'hunker';
    else if (this.crouchT > 0 && (c.move || (this.crouchT > 100 && grounded))) mode = 'crouch';
    else if (grounded && (c.state === 'Idle' || c.state === 'Walking' || c.state === 'Running')) mode = this.emote || (this.landT > 0 ? 'land' : c.state === 'Idle' ? 'idle' : c.state === 'Walking' ? 'walk' : 'run');
    this.mode = mode; this.anim = mode;
    this.w += ((mode === 'legacy' ? 0 : 1) - this.w) * Math.min(1, dt * 12);

    const P = this.pose(mode, dt, c);
    const w = this.w, mix = (a, x) => a + (x - a) * w;
    // legacy channels: blend the old pose code's output with ours
    u.armL.rotation.x = mix(this.base[0], P.aRx); u.armL.rotation.z = mix(this.base[1], P.aRz);
    u.armR.rotation.x = mix(this.base[2], P.bRx); u.armR.rotation.z = mix(this.base[3], P.bRz);
    u.legL.rotation.x = mix(this.base[4], P.lRx); u.legR.rotation.x = mix(this.base[5], P.mRx);
    u.body.position.y = mix(this.bodyBase[0], 0); u.body.position.z = mix(this.bodyBase[1], 0); u.body.rotation.x = mix(this.bodyBase[2], 0);
    // our channels, lightly smoothed (faster for the rhythmic gaits, slower and floppier otherwise)
    const k = 1 - Math.exp(-dt * (mode === 'run' || mode === 'walk' || mode === 'dance' ? 30 : mode === 'legacy' ? 9 : 16));
    const S = (name, v) => { const o = this.cur[name] ?? v; const n = o + (v - o) * k; this.cur[name] = n; return n; };
    const lTh = u.legL.rotation.x, mTh = u.legR.rotation.x;
    const lKn = S('lKn', P.lKn), mKn = S('mKn', P.mKn);
    b[B.hips].position.set(S('hx', P.hx), 0.95 + S('hy', P.hy), 0); b[B.hips].rotation.set(0, S('hry', P.hry), S('hrz', P.hrz));
    b[B.spine].rotation.set(S('sx', P.sx), 0, S('sz', P.sz));
    b[B.chest].rotation.set(S('cx', P.cx), S('cy', P.cy), S('cz', P.cz));
    b[B.neck].rotation.set(S('nx', P.nx), 0, 0);
    b[B.head].rotation.set(S('hdx', P.hdx), S('hdy', P.hdy), S('hdz', P.hdz));
    u.armL.rotation.y = S('aRy', P.aRy); u.armR.rotation.y = S('bRy', P.bRy);
    b[B.foreR].rotation.set(S('aF', P.aF), 0, 0); b[B.foreL].rotation.set(S('bF', P.bF), 0, 0);
    u.legL.rotation.z = S('lRz', P.lRz); u.legR.rotation.z = S('mRz', P.mRz);
    b[B.shinR].rotation.set(lKn, 0, 0); b[B.shinL].rotation.set(mKn, 0, 0);
    b[B.footR].rotation.set(-(lTh + lKn) * P.footComp + S('lFt', P.lFt), 0, 0); b[B.footL].rotation.set(-(mTh + mKn) * P.footComp + S('mFt', P.mFt), 0, 0);
    this.mesh.updateMatrixWorld(true);
    for (const s of this.springs) s.update(dt);
  }

  pose(mode, dt, c) {
    const t = this.t, TAU = Math.PI * 2;
    const P = { aRx: 0.02, aRz: -0.07, aRy: 0, bRx: 0.02, bRz: 0.07, bRy: 0, aF: -0.15, bF: -0.15, lRx: 0, mRx: 0, lRz: -0.03, mRz: 0.03, lKn: 0.1, mKn: 0.1, lFt: 0, mFt: 0,
      hx: 0, hy: 0, hry: 0, hrz: 0, sx: 0.03, sz: 0, cx: 0.06, cy: 0, cz: 0, nx: 0, hdx: 0, hdy: 0, hdz: 0, footComp: 1, auto: true };
    const idle = () => {
      const shift = Math.sin(TAU * t / 2.6), br = Math.sin(TAU * t / 3.6);
      P.lRz = -0.085; P.mRz = 0.085; P.lRx = -0.03; P.mRx = -0.03;
      P.lKn = 0.13 + 0.07 * Math.max(0, -shift); P.mKn = 0.13 + 0.07 * Math.max(0, shift);
      P.hx = 0.026 * shift; P.hrz = -0.03 * shift; P.hy = 0.012 * br; P.cz = 0.03 * shift;
      P.sx = 0.05; P.cx = 0.14 + 0.015 * br; P.nx = 0.05;
      P.aRx = -0.12 + 0.05 * Math.sin(t * 1.1); P.bRx = -0.12 + 0.05 * Math.sin(t * 1.1 + 1.7);   // slumped chest, arms hang plumb
      P.aRz = -0.06 - 0.025 * Math.sin(t * 1.3) - 0.02 * shift; P.bRz = 0.06 + 0.025 * Math.sin(t * 1.3 + 1) - 0.02 * shift;
      P.aF = -0.14; P.bF = -0.14;
      P.hdx = -0.12 + 0.03 * Math.sin(TAU * t / 4.3); P.hdz = 0.07 * Math.sin(TAU * t / 5.5); P.hdy = 0.1 * Math.sin(TAU * t / 9);
    };
    const gait = (run) => {
      const stepLen = run ? 0.95 : 0.84; this.phase += Math.PI * Math.max(0.3, c.speed) / stepLen * dt;
      const ph = this.phase, s = Math.sin(ph), co = Math.cos(ph);
      if (!run) {
        P.lRx = -0.4 * s; P.mRx = 0.4 * s;
        P.lKn = 0.12 + 0.78 * Math.pow(Math.max(0, co), 1.5); P.mKn = 0.12 + 0.78 * Math.pow(Math.max(0, -co), 1.5);
        P.lFt = -0.22 * Math.max(0, s) + 0.5 * Math.pow(Math.max(0, -s), 2) * (co < 0.3 ? 1 : 0.3); P.mFt = -0.22 * Math.max(0, -s) + 0.5 * Math.pow(Math.max(0, s), 2) * (-co < 0.3 ? 1 : 0.3);
        P.hy = 0.048 * Math.pow(0.5 + 0.5 * Math.cos(2 * ph), 0.8); P.hx = 0.018 * s; P.hry = 0.08 * s; P.hrz = 0.025 * s;
        P.sx = 0.06; P.cx = 0.08; P.cz = -0.065 * s; P.cy = -0.1 * s;
        P.aRx = 0.4 * s; P.bRx = -0.4 * s; P.aRz = -0.1; P.bRz = 0.1;
        P.aF = -0.2 - 0.3 * Math.max(0, -Math.sin(ph - 0.6)); P.bF = -0.2 - 0.3 * Math.max(0, Math.sin(ph - 0.6));
        P.hdx = -0.06 - 0.035 * Math.cos(2 * ph); P.hdz = 0.03 * s;
      } else {
        P.lRx = -0.72 * s - 0.08; P.mRx = 0.72 * s - 0.08;
        P.lKn = 0.5 + 1.25 * Math.pow(Math.max(0, co), 1.2); P.mKn = 0.5 + 1.25 * Math.pow(Math.max(0, -co), 1.2);
        P.lFt = 0.38 + 0.25 * Math.max(0, -s); P.mFt = 0.38 + 0.25 * Math.max(0, s);            // on the balls of the feet
        P.hy = 0.03 + 0.04 * (0.5 - 0.5 * Math.cos(2 * ph + 0.9)); P.hx = 0.012 * s; P.hry = 0.1 * s;
        P.sx = 0.2; P.cx = 0.05; P.cy = -0.14 * s; P.cz = -0.04 * s;
        P.aRx = 0.58 * s + 0.12; P.bRx = -0.58 * s + 0.12; P.aRz = -0.2; P.bRz = 0.2; P.aRy = 0.25; P.bRy = -0.25;
        P.aF = -1.55; P.bF = -1.55;
        P.hdx = -0.2 - 0.04 * Math.cos(2 * ph); P.hdz = 0.02 * s;
      }
    };
    if (mode === 'idle' || mode === 'hairpush' || mode === 'land') idle();
    if (mode === 'walk') gait(false);
    if (mode === 'run') gait(true);
    if (mode === 'hairpush') {
      const e = this.emoteT;
      // the RIGHT hand sweeps up over the forehead and back through the hair; the head dips to meet it, then tips back and right
      P.aRx = key([[0, P.aRx], [0.28, -2.45], [0.55, -2.95], [0.7, -0.9], [0.85, -0.05], [1.0, P.aRx]], e);
      P.aRz = key([[0, P.aRz], [0.28, -0.42], [0.55, -0.55], [0.75, -0.2], [1.0, P.aRz]], e);
      P.aRy = key([[0, 0], [0.28, 0.55], [0.55, 0.3], [0.68, 0], [1.0, 0]], e);
      P.aF = key([[0, -0.14], [0.28, -2.15], [0.5, -1.7], [0.6, -1.1], [0.8, -0.35], [1.0, -0.14]], e);
      P.hdx = key([[0, P.hdx], [0.18, 0.05], [0.32, 0.18], [0.55, -0.24], [0.8, -0.18], [1.0, P.hdx]], e);
      P.hdz = key([[0, P.hdz], [0.4, 0.0], [0.6, 0.16], [0.85, 0.12], [1.0, P.hdz]], e);
      P.cz = key([[0, 0], [0.3, 0.05], [0.7, 0.04], [1, 0]], e);
      if (e > 0.42 && e - dt <= 0.42) this.kickHair(0.9);
      if (e > 0.72 && e - dt <= 0.72) this.kickHair(0.6);
    }
    if (mode === 'land') {
      const e = 0.42 - this.landT, env = e < 0.12 ? e / 0.12 : Math.max(0, 1 - (e - 0.12) / 0.3), a = env * this.landAmp;
      P.lRx = P.mRx = -0.55 * a; P.lKn = P.mKn = 0.15 + 1.1 * a; P.lFt = P.mFt = 0.12 * (1 - a);
      P.sx = 0.1 + 0.3 * a; P.hdx = 0.25 * a; P.aRx = P.bRx = -0.35 * a; P.aRz = -0.2 - 0.25 * a; P.bRz = 0.2 + 0.25 * a; P.aF = P.bF = -0.3 - 0.4 * a;
    }
    // v0.12: crouch-sneak (bent knees, low chest, hands ready), hunkered still, and astride the hog
    if (mode === 'sneak') {
      gait(false); const s = Math.sin(this.phase);
      P.lRx -= 0.55; P.mRx -= 0.55; P.lKn += 0.85; P.mKn += 0.85; P.sx = 0.42; P.cx = 0.12; P.hdx = -0.32;
      P.aRx = -0.5 + 0.15 * s; P.bRx = -0.5 - 0.15 * s; P.aRz = -0.28; P.bRz = 0.28; P.aF = P.bF = -0.95; P.hry *= 0.5;
    }
    if (mode === 'hunker') {
      const br = Math.sin(TAU * t / 3);
      P.lRx = P.mRx = -0.85; P.lKn = P.mKn = 1.55; P.lRz = -0.12; P.mRz = 0.12; P.lFt = P.mFt = 0.25;
      P.sx = 0.38; P.cx = 0.08 + 0.02 * br; P.hdx = -0.3; P.aRx = P.bRx = -0.5; P.aRz = -0.35; P.bRz = 0.35; P.aF = P.bF = -1.0;
    }
    if (mode === 'ride') {
      const b = c.rideBob || 0, k = c.rideLean || 0;
      P.lRx = P.mRx = -1.0; P.lRz = -0.62; P.mRz = 0.62; P.lKn = P.mKn = 1.25; P.lFt = P.mFt = 0.35; P.footComp = 0.4;
      P.hy = 0.12 - b * 0.6; P.sx = 0.28 + 0.25 * k + 2.2 * b; P.cx = 0.1; P.hdx = -0.28 - 0.15 * k;
      P.aRx = P.bRx = -0.95 - 0.2 * k; P.aRz = -0.32; P.bRz = 0.32; P.aF = P.bF = -0.65; P.auto = false;
    }
    if (mode === 'crouch') {
      const bt = (t % 0.5) / 0.5, bo = 0.5 - 0.5 * Math.cos(TAU * bt), lag = 0.5 - 0.5 * Math.cos(TAU * bt - 0.9), d = 0.62 + 0.38 * bo;
      P.lRx = P.mRx = -0.85 * d; P.lKn = P.mKn = 1.6 * d; P.lRz = -0.1; P.mRz = 0.1;
      P.lFt = P.mFt = 0.38 * bo;                                       // heels lift at the bottom
      P.sx = 0.3 * d; P.cx = 0.05; P.hdx = -0.25 * d;
      P.aRx = -0.35 - 0.2 * lag; P.bRx = -0.35 - 0.2 * lag; P.aRz = -0.5 - 0.15 * lag; P.bRz = 0.5 + 0.15 * lag; P.aF = P.bF = -0.95 - 0.3 * lag; P.aRy = -0.3; P.bRy = 0.3;
    }
    if (mode === 'jump') {
      const a = this.airT;
      if (a < 0.09) { const k = 1 - a / 0.09 * 0.3; P.lRx = P.mRx = -0.8 * k; P.lKn = P.mKn = 1.45 * k; P.sx = 0.35; P.aRx = P.bRx = 0.75; P.aRz = -0.25; P.bRz = 0.25; P.aF = P.bF = -0.4; P.lFt = P.mFt = 0.3; P.footComp = 1; }
      else if (a < 0.2) { P.lRx = P.mRx = 0.05; P.lKn = P.mKn = 0.15; P.lFt = P.mFt = 0.55; P.sx = 0.12; P.aRx = P.bRx = -0.5; P.aRz = -0.3; P.bRz = 0.3; P.aF = P.bF = -0.5; P.hdx = -0.1; }
      else { P.lRx = -0.3; P.mRx = -0.18; P.lKn = 0.6; P.mKn = 0.45; P.lFt = P.mFt = 0.45; P.sx = 0.1; P.aRx = 0.3; P.bRx = 0.24; P.aRz = -0.42; P.bRz = 0.42; P.aF = P.bF = -0.32; P.hdx = 0.05; }
      P.auto = false;
    }
    if (mode === 'dance') {
      const e = this.emoteT, w = TAU, pump = 0.5 + 0.5 * Math.sin(2 * w * e);
      P.lKn = P.mKn = 0.18 + 0.22 * pump; P.lRx = P.mRx = -0.08 - 0.12 * pump; P.lRz = -0.09; P.mRz = 0.09;
      P.hx = 0.04 * Math.sin(w * e); P.hrz = -0.04 * Math.sin(w * e); P.cz = -0.07 * Math.sin(w * e); P.hy = 0.02 * pump;
      P.aRx = -0.72 + 0.22 * Math.sin(w * e); P.bRx = -0.72 - 0.22 * Math.sin(w * e);   // elbows up at chest height, forearms rolling over each other
      P.aF = -1.55 + 0.3 * Math.cos(w * e); P.bF = -1.55 - 0.3 * Math.cos(w * e);
      P.aRz = -0.45; P.bRz = 0.45; P.aRy = 0.55; P.bRy = -0.55;
      P.hdx = -0.05 + 0.09 * Math.sin(2 * w * e); P.hdz = 0.09 * Math.sin(w * e); P.sx = 0.08; P.cx = 0.04;
    }
    if (mode === 'tada') {
      const e = this.emoteT, k = e < 0.3 ? Math.sin(e / 0.3 * Math.PI / 2) * (1 + 0.08 * Math.sin(e / 0.3 * Math.PI)) : e < 1.15 ? 1 : Math.max(0, 1 - ease((e - 1.15) / 0.55));
      P.lFt = P.mFt = 0.55 * k; P.lKn = P.mKn = 0.06; P.lRz = -0.08; P.mRz = 0.08; P.hy = 0.055 * k;
      P.aRz = -0.07 - 2.25 * k; P.bRz = 0.07 + 2.25 * k; P.aRx = -0.18 * k; P.bRx = -0.18 * k; P.aF = P.bF = -0.08;
      P.cx = 0.14 - 0.34 * k; P.sx = 0.05 - 0.12 * k; P.hdx = -0.12 - 0.2 * k;
      if (e > 0.06 && e - dt <= 0.06) this.kickHair(1.0);
    }
    if (mode === 'legacy') {
      // keep the old pose, add the floppy layer: soft knees and elbows from the limb angles, lagging head
      const aX = this.base[0], bX = this.base[2], lX = this.base[4], mX = this.base[5];
      P.aRx = aX; P.aRz = this.base[1]; P.bRx = bX; P.bRz = this.base[3]; P.lRx = lX; P.mRx = mX;
      P.aF = aX < -2.2 ? -0.1 : -0.3 - 0.35 * Math.max(0, Math.min(1, -aX / 2)); P.bF = bX < -2.2 ? -0.1 : -0.3 - 0.35 * Math.max(0, Math.min(1, -bX / 2));
      P.lKn = 0.12 + 0.75 * Math.max(0, -lX); P.mKn = 0.12 + 0.75 * Math.max(0, -mX);
      P.footComp = 0.6; P.sx = 0.04; P.cx = 0.05; P.hdx = -0.05; P.auto = false;
      if (c.state === 'Swimming') { P.hdx = -0.6; P.footComp = 0; P.lFt = P.mFt = 0.8; }
    }
    // keep the planted foot on the ground: lift/lower the hips with the leg geometry
    if (P.auto) {
      const lx = mode === 'legacy' ? 0 : P.lRx, mx = mode === 'legacy' ? 0 : P.mRx;
      const toes = Math.max(P.lFt, P.mFt) > 0.3 && (mode === 'run' || mode === 'tada') ? 0.03 : 0;
      P.hy += Math.max(legH(lx, P.lKn) * Math.cos(P.lRz), legH(mx, P.mKn) * Math.cos(P.mRz)) - LEG_REST + toes;
    }
    return P;
  }
}
