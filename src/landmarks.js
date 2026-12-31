// v0.10 real-landmark accuracy pass: the named spots of the real trail, built stylized in code and placed from the
// 1 m lidar, the OSM trail / stream / falls nodes, and public photos, videos and documents (see docs/landmarks.md).
// planLandmarks() runs first (pure positions, so the jungle and the rocks can keep clear of them);
// buildLandmarks() makes one merged, vertex-coloured toon mesh per area (beach, mid valley, upper valley), so each
// area costs one draw call and only the area you are in is drawn.
import * as THREE from 'three';

const D2R = Math.PI / 180;
// compass bearing (0 = north = -z, 90 = east = +x) -> unit vector in the world x/z frame
export const dirOf = (b) => ({ x: Math.sin(b * D2R), z: -Math.cos(b * D2R) });
export const bearingOf = (dx, dz) => ((Math.atan2(dx, -dz) / D2R) + 360) % 360;
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------- where everything goes (all numbers are world metres: x east, z south of the DEM's NW corner) ----------
export function planLandmarks(demW) {
  const T = demW.trail, ground = demW.ground;
  const at = (s) => { const TS = T.TS; let i = 1; while (i < TS.length - 1 && TS[i] < s) i++; const f = (s - TS[i - 1]) / Math.max(1e-6, TS[i] - TS[i - 1]);
    const x = T.TX[i - 1] + (T.TX[i] - T.TX[i - 1]) * f, z = T.TZ[i - 1] + (T.TZ[i] - T.TZ[i - 1]) * f; return { x, z, b: bearingOf(T.TX[i] - T.TX[i - 1], T.TZ[i] - T.TZ[i - 1]) }; };
  const side = (p, off, right = true) => { const d = dirOf(p.b + (right ? 90 : -90)); return { x: p.x + d.x * off, z: p.z + d.z * off }; };
  const crossings = demW.crossings.map((c) => ({ ...c, s: (T.arc(c.x, c.z, 60) || { s: 0 }).s })).sort((a, b) => a.s - b.s);
  const stones = crossings.filter((c) => c.kind === 'stones');
  const first = stones[0];                                   // the OSM trail shares a node with the stream here (~1.28 km)
  const osmStones = stones.filter((c) => Math.abs(c.x - 2052.0) < 9 && Math.abs(c.z - 2621.8) < 9 || Math.abs(c.x - 2059.8) < 9 && Math.abs(c.z - 2722.4) < 9);
  const second = osmStones[0] || stones[2], stepping = osmStones[1] || stones[3];
  const shelterTrail = at(1207);                              // 3/4 mile up (Honolulu Advertiser, 2001): bamboo + picnic shelter + rock chimney
  // the shelter sits on the flat bench on the far (west) side of the tread, the ruins between the trail and the stream
  let shelter = null; for (const off of [7, 8, 9, 10, 11, 6]) { const q = side(shelterTrail, off, true); if ((demW.slopeAt ? demW.slopeAt(q.x, q.z) : 0) < 16 && !demW.stream.nearest(q.x, q.z, 9)) { shelter = q; break; } }
  shelter = shelter || side(shelterTrail, 8, true);
  const ruinsTrail = at(1222), ruins = side(ruinsTrail, 5.5, false);
  // stone walls: just past the mapped stepping stones (veA3P2FoS3k chapters: Stepping Stones 17:34, Old Hawaiian Walls 17:50)
  const wallS = (stepping ? stepping.s : 2430) + 14;
  const L = [
    { id: 'sea-cave', name: 'Sea cave (west end of the beach)', x: 1560.2, z: 458.1, face: 70, conf: 'medium',
      why: 'Lidar: the cliff toe at the beach\'s west (south-west) end is recessed ~20 m behind its neighbours; written sources put the cave at the western / southern end, which is the same corner of this NE-SW beach.' },
    { id: 'sea-cave-ne', name: 'Small sea cave with stone wall (east end)', x: 1783.5, z: 262, face: 220, conf: 'low',
      why: 'Lidar: a second recess at the east end of the beach; one spoken account mentions caves on both sides. The stacked-stone entrance from one video is put here, unconfirmed.' },
    { id: 'beach', name: 'Hanakāpīʻai Beach (looking west to the headland)', x: 1685.9, z: 410.1, face: 250, conf: 'medium-high',
      why: 'Sand, headland and surf come straight from the lidar; camera spot from a geotagged public photo titled looking west.' },
    { id: 'warning-sign', name: 'Beach warning sign', x: 1766.5, z: 367.2, face: 45, conf: 'medium',
      why: 'Geotagged public photo of the sign on the coastal trail just above the beach.' },
    { id: 'junction-sign', name: 'Valley trail junction sign', x: 0, z: 0, face: 0, conf: 'medium',
      why: 'OSM: the valley trail leaves the coastal trail at the stream mouth; videos end the beach section on this sign.' },
    { id: 'bamboo', name: 'Bamboo by the stream', x: 0, z: 0, face: 0, conf: 'low-medium',
      why: '3/4 mile up per a 2001 newspaper hike, i.e. ~1.21 km along the OSM valley trail; videos show it beside the tread on the stream side.' },
    { id: 'picnic-shelter', name: 'Picnic shelter (approximate)', x: shelter.x, z: shelter.z, face: (shelterTrail.b + 270) % 360, conf: 'low',
      why: 'Only the 2001 newspaper description places it (with the bamboo and a rock chimney at 3/4 mile).' },
    { id: 'coffee-ruins', name: 'Old coffee-mill ruins and chimney (approximate)', x: ruins.x, z: ruins.z, face: (ruinsTrail.b + 90) % 360, conf: 'low',
      why: 'Written sources only (2001 newspaper; DLNR 2017 EA: stone and cement chimney between the trail and the stream bank). The one video of a chimney may be from another valley, so this is approximate.' },
    { id: 'first-crossing', name: 'First stream crossing', x: first.x, z: first.z, face: 0, conf: 'medium',
      why: 'OSM valley trail shares a node with the stream here; it is the first time the trail crosses the main stream.' },
    { id: 'second-crossing', name: 'Second crossing (mapped stepping stones)', x: second.x, z: second.z, face: 0, conf: 'low-medium',
      why: 'OSM stepping_stones node 5181046389; hike videos reach the second crossing and the stepping stones less than a minute apart.' },
    { id: 'stone-walls', name: 'Old Hawaiian stone walls', x: 0, z: 0, face: 0, conf: 'low',
      why: 'Video chapters put the walls right after the stepping stones; the DLNR EA records terraces and retaining walls in the valley.' },
    { id: 'falls', name: 'Hanakāpīʻai Falls and pool', x: demW.falls.base.x, z: demW.falls.base.z, face: 0, conf: 'high',
      why: 'OSM falls node 1275438849; lip and pool from the lidar; a geotagged public photo ~50 m from the trail end.' },
  ];
  const by = Object.fromEntries(L.map((l) => [l.id, l]));
  // junction sign: at the beach-side start of the valley trail, on the stream side, facing hikers coming off the ford
  { const p = at(4), q = side(p, 2.6, false); Object.assign(by['junction-sign'], { x: q.x, z: q.z, face: (p.b + 180) % 360 }); }
  { const p = at(1180); Object.assign(by.bamboo, { x: p.x, z: p.z, face: p.b, s0: 1110, s1: 1460 }); }
  { const p = at(wallS); Object.assign(by['stone-walls'], { x: p.x, z: p.z, face: p.b, s0: wallS, s1: wallS + 70 }); }
  // camera poses for the matched comparison shots: eye position + the point it looks at
  const eye = 1.6, pose = (id, cx, cz, tx, tz, ty = null, cy = null) => { by[id].view = { x: cx, z: cz, y: cy ?? ground(cx, cz) + eye, tx, tz, ty: ty ?? ground(tx, tz) + eye }; };
  { const c = by['sea-cave'], d = dirOf(c.face); pose('sea-cave', c.x + d.x * 15, c.z + d.z * 15, c.x, c.z, ground(c.x, c.z) + 1.2); }
  { const c = by['sea-cave-ne'], d = dirOf(c.face); pose('sea-cave-ne', c.x + d.x * 12, c.z + d.z * 12, c.x, c.z, ground(c.x, c.z) + 1.0); }
  // open sand west of the stream mouth, looking along the beach to the west headland (ocean on the right, as in the reference)
  { const cx = 1640, cz = 420, d = dirOf(240); pose('beach', cx, cz, cx + d.x * 100, cz + d.z * 100, 6); by.beach.face = 240; }
  { const c = by['warning-sign'], d = dirOf(c.face); pose('warning-sign', c.x + d.x * 5, c.z + d.z * 5, c.x, c.z, ground(c.x, c.z) + 1.3); }
  { const c = by['junction-sign'], d = dirOf(c.face); pose('junction-sign', c.x + d.x * 4.5, c.z + d.z * 4.5, c.x, c.z, ground(c.x, c.z) + 1.3); }
  { const a = at(1150), b = at(1185); pose('bamboo', a.x, a.z, b.x, b.z); by.bamboo.face = bearingOf(b.x - a.x, b.z - a.z); }
  { const c = by['picnic-shelter'], p = shelterTrail; pose('picnic-shelter', p.x, p.z, c.x, c.z, ground(c.x, c.z) + 1.4); by['picnic-shelter'].face = bearingOf(c.x - p.x, c.z - p.z); }
  { const c = by['coffee-ruins'], p = side(ruinsTrail, 1.8, true); pose('coffee-ruins', p.x, p.z, c.x, c.z, ground(c.x, c.z) + 1.3); by['coffee-ruins'].face = bearingOf(c.x - p.x, c.z - p.z); }
  // crossings: from the near bank, a few metres downstream, looking across the boulders (stream-crossings/clip-3 framing)
  for (const id of ['first-crossing', 'second-crossing']) { const c = by[id], cr = crossings.find((q) => Math.hypot(q.x - c.x, q.z - c.z) < 1) || c, nx = cr.nx || 1, nz = cr.nz || 0;
    const a = T.arc(c.x, c.z, 60), p = at(Math.max(0, a.s - 14)), sgn = (p.x - c.x) * nx + (p.z - c.z) * nz > 0 ? 1 : -1;
    let best = null; for (const dn of [-10, 10, -14, 14]) { const x = c.x + nx * sgn * 7.5 + -nz * dn, z = c.z + nz * sgn * 7.5 + nx * dn; if (!demW.stream.nearest(x, z, 5.6) && (!best || ground(x, z) < best.g)) best = { x, z, g: ground(x, z) }; }
    best = best || p; pose(id, best.x, best.z, c.x, c.z, ground(c.x, c.z) + 0.4); c.face = bearingOf(c.x - best.x, c.z - best.z); }
  { const p = at(wallS - 4), q = at(wallS + 14); pose('stone-walls', p.x, p.z, q.x, q.z, ground(q.x, q.z) + 0.8); }
  { const f = demW.falls, bx = f.base.x, bz = f.base.z, d = { x: bx - f.lip.x, z: bz - f.lip.z }, dl = Math.hypot(d.x, d.z) || 1; const pl = demW.pools.find((p) => p.kind === 'plunge') || { x: bx, z: bz, r: 12, level: f.base.y };
    // standing at the downstream lip of the plunge pool, eye just above the water, as in the reference frames
    const cx = pl.x + d.x / dl * (pl.r + 3), cz = pl.z + d.z / dl * (pl.r + 3);
    pose('falls', cx, cz, bx, bz, f.base.y + 11, Math.max(ground(cx, cz), pl.level) + 1.6); by.falls.face = bearingOf(f.lip.x - cx, f.lip.z - cz); }
  // keep-out discs for the jungle and the rocks (shelter clearing, ruins, cave mouths, signs)
  const clear = [{ x: shelter.x, z: shelter.z, r: 7 }, { x: ruins.x, z: ruins.z, r: 7 }, { x: by['sea-cave'].x, z: by['sea-cave'].z, r: 12 }, { x: by['sea-cave-ne'].x, z: by['sea-cave-ne'].z, r: 9 },
    { x: by['warning-sign'].x, z: by['warning-sign'].z, r: 3 }, { x: by['junction-sign'].x, z: by['junction-sign'].z, r: 3 }];
  // the open sand: no palms on the wide beach in any reference (trees only at its back edge)
  const shore = [[1541.4, 464.5], [1652.8, 362.0], [1784.1, 265.6]];
  for (let k = 0; k < shore.length - 1; k++) { const [ax, az] = shore[k], [bx, bz] = shore[k + 1], L = Math.hypot(bx - ax, bz - az);
    const ix = -(bz - az) / L, iz = (bx - ax) / L; // inland normal (the sea is to the north-west)
    for (let t = 8; t < L; t += 14) for (const o of [0, 22]) clear.push({ x: ax + (bx - ax) * t / L + ix * o, z: az + (bz - az) * t / L + iz * o, r: o ? 18 : 24 }); }
  // the bamboo stand owns the stream side of the trail through its core (no broadleaf trees mixed in)
  for (let s = 1130; s <= 1300; s += 10) { const p = at(s), q = demW.stream.nearest(p.x, p.z, 40); if (!q) continue; const dd = Math.hypot(q.x - p.x, q.z - p.z) || 1;
    clear.push({ x: p.x + (q.x - p.x) / dd * Math.min(6, dd), z: p.z + (q.z - p.z) / dd * Math.min(6, dd), r: 6.5 }); }
  return { list: L, by, at, side, clear, shore, crossings, first, second, stepping, shelterTrail, ruinsTrail };
}

// ---------- geometry helpers: merge many small parts into one vertex-coloured mesh ----------
class Merge {
  constructor() { this.p = []; this.n = []; this.c = []; }
  add(geo, m, colour) {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(m); g.computeVertexNormals();
    const P = g.attributes.position.array, N = g.attributes.normal.array;
    for (let i = 0; i < P.length; i += 3) { this.p.push(P[i], P[i + 1], P[i + 2]); this.n.push(N[i], N[i + 1], N[i + 2]);
      const c = typeof colour === 'function' ? colour(P[i], P[i + 1], P[i + 2], N[i + 1]) : colour; this.c.push(c.r, c.g, c.b); }
    g.dispose();
  }
  get tris() { return this.p.length / 9; }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.computeBoundingSphere(); return g; }
}
const M4 = (x, y, z, yaw = 0, sx = 1, sy = sx, sz = sx, pitch = 0, roll = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')), new THREE.Vector3(sx, sy, sz));
const col = (h) => new THREE.Color(h);
const lerpC = (a, b, t) => a.clone().lerp(b, t);
// a lumpy rounded stone (icosphere with hashed bumps)
const STONE = [0, 1].map((d) => { const g = new THREE.IcosahedronGeometry(1, d), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = 1 + (hash(Math.round(x * 50) * 7 + Math.round(y * 50) * 13 + Math.round(z * 50) * 29) - 0.5) * 0.28; P.setXYZ(i, x * k, y * k, z * k); }
  return g; });

// ---------- the build ----------
export function buildLandmarks(plan, o) {
  const { demW, ground, quality, grad } = o, high = quality === 'high';
  const R = rng(1010), r = (a, b) => a + (b - a) * R();
  const T = demW.trail, S = demW.stream, HW = S.HW || 4.5;
  const trailD = (x, z, m = 30) => { const q = T.nearest(x, z, m); return q ? q.d : Infinity; };
  const streamD = (x, z, m = 40) => { const q = S.nearest(x, z, m); return q ? q.d : Infinity; };
  const swingKeep = (o.swingSites || []).flatMap((s) => [s.pool, s.deck, s.trunk].filter(Boolean));
  const nearSwing = (x, z) => swingKeep.some((p) => Math.hypot(p.x - x, p.z - z) < 16);
  const by = plan.by;
  const C = { basalt: col('#3a3733'), basaltL: col('#5b5650'), wet: col('#24211f'), moss: col('#4f6b2a'), mossL: col('#6f8f3a'), cave: col('#0d0c0c'), caveMid: col('#2a2623'),
    sand: col('#b59a6a'), wood: col('#6b4a2e'), woodD: col('#4a3220'), board: col('#7a5634'), text: col('#e8dcc0'), roof: col('#5d6b4e'), rust: col('#8a4b2a'),
    culm: col('#8f9a6e'), culmG: col('#6f8452'), culmY: col('#b0a464'), node: col('#3f4a2c'), leaf: col('#5f8a3a'), leafD: col('#3f6a2a'), coffee: col('#264d22'), berry: col('#a8241e'),
    pool: col('#2e6b55'), water: col('#4c7f86') };
  const stoneCol = (base, mossAmt) => (x, y, z, ny) => { const t = hash(Math.round(x * 3) * 17 + Math.round(z * 3) * 31 + Math.round(y * 3) * 5);
    const c = lerpC(base, C.basaltL, t * 0.35); return ny > 0.35 && t < mossAmt ? lerpC(c, t < mossAmt * 0.5 ? C.mossL : C.moss, 0.8) : c; };
  const stone = (m, x, y, z, R0, yaw = 0, sy = 0.75, base = C.basalt, moss = 0.5, det = high ? 1 : 0) => m.add(STONE[det], M4(x, y, z, yaw, R0, R0 * sy, R0 * (0.8 + hash(x * 9 + z) * 0.4)), stoneCol(base, moss));
  const box = (m, x, y, z, w, h, d, yaw, c, pitch = 0, roll = 0) => m.add(new THREE.BoxGeometry(1, 1, 1), M4(x, y, z, yaw, w, h, d, pitch, roll), c);
  const yawOf = (face) => -face * D2R; // local -z points at bearing 'face'... so +z (front) faces face+180; use yawFront for fronts
  const yawFront = (face) => Math.PI - face * D2R; // local +z points along bearing 'face'
  const areas = [], solids = []; // solids: every placed thing that stands up (for the clearance checks)

  // ===== beach area: two sea caves, the warning sign, the junction sign, dark lava ledges under the west headland =====
  {
    const m = new Merge();
    const cave = (c, W, H, Dp, wall) => {
      const yaw = yawFront(c.face), d = dirOf(c.face), y0 = ground(c.x + d.x * 2, c.z + d.z * 2) - 0.25;
      // arch shell: local +z = out of the cliff toward the beach; the mouth is at z = Dp, the back at z = 0 (the cliff toe)
      const A = high ? 12 : 8, J = 4, th = 1.6;
      const shell = new THREE.BufferGeometry(), P = [];
      const ptIn = (a, j) => { const t = a / A * Math.PI, z = j / J * Dp, n = 1 + (hash(a * 13 + j * 7 + c.x) - 0.5) * 0.18, sag = 1 - 0.12 * (1 - j / J);
        return [Math.cos(t) * W / 2 * n, Math.sin(t) * H * n * sag, z]; };
      const ptOut = (a, j) => { const q = ptIn(a, j), t = a / A * Math.PI; return [q[0] + Math.cos(t) * th * 1.4, q[1] + Math.sin(t) * th * 1.6 + 0.4, q[2]]; };
      const quad = (a, b, cc, dd) => P.push(...a, ...b, ...cc, ...a, ...cc, ...dd);
      for (let a = 0; a < A; a++) for (let j = 0; j < J; j++) { quad(ptIn(a, j), ptIn(a, j + 1), ptIn(a + 1, j + 1), ptIn(a + 1, j)); quad(ptOut(a, j), ptOut(a + 1, j), ptOut(a + 1, j + 1), ptOut(a, j + 1)); }
      for (let a = 0; a < A; a++) quad(ptIn(a, J), ptOut(a, J), ptOut(a + 1, J), ptIn(a + 1, J));
      shell.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      const M = M4(c.x, y0, c.z, yaw);
      m.add(shell, M, (x, y, z, ny) => { const lx = x - c.x, lz = z - c.z, along = lx * d.x + lz * d.z, inside = ny < -0.15 || (Math.hypot(lx - d.x * along, lz - d.z * along) < W * 0.45 && y < y0 + H * 0.95);
        return inside ? lerpC(C.cave, C.caveMid, Math.min(1, Math.max(0, along / Dp)) ** 2) : stoneCol(C.basalt, 0.3)(x, y, z, ny); });
      // back wall: near-black, so the cave reads as running on into the cliff
      m.add(new THREE.CircleGeometry(1, A, 0, Math.PI), M4(c.x + d.x * 0.3, y0, c.z + d.z * 0.3, yaw, W * 0.5, H, 1), C.cave);
      // rock mass over the arch, blending up into the cliff
      for (let k = 0; k < 5; k++) { const u = (k - 2) / 2, rr = r(1.5, 2.5) * W / 8.5;
        stone(m, c.x + d.x * (Dp * 0.3) + Math.cos(yaw) * u * W * 0.5, y0 + H + th * 0.8 + rr * 0.15, c.z + d.z * (Dp * 0.35) - Math.sin(yaw) * u * W * 0.55, rr, r(0, 6), 0.7, C.basalt, 0.15, 1); }
      // shallow water on the floor (flat, just above the sand) and a wet dark rim
      m.add(new THREE.CircleGeometry(1, 14), M4(c.x + d.x * Dp * 0.55, Math.max(y0 + 0.32, ground(c.x + d.x * Dp * 0.55, c.z + d.z * Dp * 0.55) + 0.06), c.z + d.z * Dp * 0.55, yaw, W * 0.42, Dp * 0.48, 1, -Math.PI / 2), C.water);
      // dark lava shelves either side of the mouth
      for (let k = 0; k < (high ? 10 : 6); k++) { const sgn = k % 2 ? 1 : -1, u = sgn * (W * 0.6 + r(0, 6)), v = r(0.5, Dp + 2);
        const x = c.x + Math.cos(yaw) * u + d.x * v, z = c.z - Math.sin(yaw) * u + d.z * v; stone(m, x, ground(x, z) + 0.1, z, r(0.6, 1.5), r(0, 6), 0.45, C.wet, 0.05, 0); }
      if (wall) { // a stacked wall of rounded beach stones across the entrance, with a gap to duck through
        const n = Math.round(W / 0.62);
        for (let row = 0; row < 3; row++) for (let k = 0; k < n; k++) { const u = -W / 2 + 0.4 + k * (W - 0.8) / (n - 1); if (Math.abs(u - W * 0.12) < 0.7 && row < 2) continue; if (row === 2 && (k % 3 === 0 || Math.abs(u - W * 0.12) < 1.0)) continue;
          const x = c.x + Math.cos(yaw) * u + d.x * (Dp + 0.5), z = c.z - Math.sin(yaw) * u + d.z * (Dp + 0.5); stone(m, x, ground(x, z) + 0.2 + row * 0.42, z, r(0.26, 0.36), r(0, 6), 0.7, col('#4d4a45'), 0.1, 0); }
      }
      return { mouth: { x: c.x + d.x * Dp, z: c.z + d.z * Dp }, y0 };
    };
    plan.caves = [cave(by['sea-cave'], 8.5, 2.7, 7, false), cave(by['sea-cave-ne'], 5, 1.9, 4.5, true)];
    // the warning sign: two posts, a brown board, pale lettering bars and a tally block, facing hikers coming down from Kēʻē
    const sign = (c, boards) => { const yaw = yawFront(c.face), g = ground(c.x, c.z), ax = Math.cos(yaw), az = -Math.sin(yaw);
      for (const u of [-0.55, 0.55]) box(m, c.x + ax * u, g + 0.9, c.z + az * u, 0.1, 1.8, 0.1, yaw, C.woodD);
      boards(yaw, g, ax, az); };
    sign(by['warning-sign'], (yaw, g, ax, az) => { const c = by['warning-sign'], f = dirOf(c.face);
      box(m, c.x, g + 1.45, c.z, 1.4, 0.95, 0.05, yaw, C.board);
      for (let k = 0; k < 5; k++) box(m, c.x + f.x * 0.03 + ax * (k === 0 ? 0 : -0.12), g + 1.78 - k * 0.15, c.z + f.z * 0.03 + az * (k === 0 ? 0 : -0.12), k === 0 ? 1.0 : 0.85, k === 0 ? 0.09 : 0.05, 0.01, yaw, k === 0 ? col('#d9b35a') : C.text);
      for (let k = 0; k < 8; k++) box(m, c.x + f.x * 0.03 + ax * (0.34 + k * 0.035), g + 1.15, c.z + f.z * 0.03 + az * (0.34 + k * 0.035), 0.015, 0.16, 0.01, yaw, C.text); });
    sign(by['junction-sign'], (yaw, g, ax, az) => { const c = by['junction-sign'];
      // two arrow boards: left to the coastal trail, right up the valley
      for (const [u, y, dir] of [[-0.25, 1.55, -1], [0.25, 1.25, 1]]) { box(m, c.x + ax * u, g + y, c.z + az * u, 1.1, 0.22, 0.05, yaw, C.board);
        box(m, c.x + ax * (u + dir * 0.62), g + y, c.z + az * (u + dir * 0.62), 0.18, 0.18, 0.05, yaw + Math.PI / 4 * 0, C.board, 0, Math.PI / 4);
        box(m, c.x + ax * u, g + y, c.z + az * u, 0.8, 0.05, 0.07, yaw, C.text); } });
    areas.push({ name: 'beach', m, cx: 1660, cz: 410, range: 520 });
  }

  // ===== mid valley: bamboo along the stream, the picnic shelter, the coffee-mill ruins and chimney, coffee shrubs =====
  {
    const m = new Merge(), b = by.bamboo, culms = [];
    const nClumps = high ? 44 : 13, perClump = high ? [9, 16] : [5, 8];
    let tries = 0, placed = 0;
    while (placed < nClumps && tries++ < 4000) {
      const s = R() < 0.7 ? r(1130, 1300) : r(b.s0, b.s1), p = plan.at(s);
      // the stream side of the tread (videos: culms right at the trail edge, the slope rising on the other side)
      const toS = S.nearest(p.x, p.z, 40); if (!toS) continue;
      const sd = Math.hypot(toS.x - p.x, toS.z - p.z) || 1, ux = (toS.x - p.x) / sd, uz = (toS.z - p.z) / sd;
      const far = R() < 0.35; // some clumps on the far bank
      const off = far ? sd + HW + r(2.0, 7) : r(2.8, Math.max(3.3, sd - HW - 1.0));
      const x = p.x + ux * off + r(-2, 2), z = p.z + uz * off + r(-2, 2);
      if (trailD(x, z) < 2.6 || streamD(x, z) < HW + 0.8 || nearSwing(x, z)) continue;
      if (plan.clear.some((c) => Math.hypot(c.x - x, c.z - z) < c.r - 1)) continue;
      if (demW.crossings.some((c) => Math.hypot(c.x - x, c.z - z) < 9)) continue;
      if ((demW.slopeAt ? demW.slopeAt(x, z) : 0) > 34) continue;
      placed++;
      const n = Math.round(r(perClump[0], perClump[1])), g0 = ground(x, z);
      for (let k = 0; k < n; k++) { const a = r(0, 6.283), rr = r(0, 1.3), cx = x + Math.cos(a) * rr, cz = z + Math.sin(a) * rr;
        if (trailD(cx, cz) < 2.2) continue; solids.push({ x: cx, z: cz, kind: 'culm' }); culms.push({ x: cx, z: cz, g: ground(cx, cz), h: r(11, 19), rad: r(0.05, 0.085), lean: r(0, 0.16), la: r(0, 6.283), tone: R() }); }
      void g0;
    }
    const cyl = new THREE.CylinderGeometry(1, 1, 1, high ? 5 : 4, high ? 4 : 3, true);
    for (const c of culms) {
      const base = c.tone < 0.55 ? C.culm : c.tone < 0.85 ? C.culmG : C.culmY, segs = high ? 4 : 3;
      const M = M4(c.x, c.g + c.h / 2 - 0.2, c.z, c.la, c.rad, c.h, c.rad, c.lean * Math.cos(c.la), c.lean * Math.sin(c.la));
      m.add(cyl, M, (x, y, z) => { const t = ((y - c.g) / c.h) * segs; const f = Math.abs(t - Math.round(t)); return f < 0.08 ? C.node : lerpC(base, C.culmG, Math.min(1, (y - c.g) / c.h)); });
      // a spray of thin leaf blades near the top, hanging out and down
      const tip = new THREE.Vector3(0, 0.5, 0).applyMatrix4(M), blades = high ? 3 : 2;
      for (let k = 0; k < blades; k++) { const a = c.la + k / blades * 6.283 + r(-0.3, 0.3), L = r(1.6, 3.0), y = tip.y - r(0.5, 3.5);
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, Math.cos(a) * L, -L * 0.35, Math.sin(a) * L, Math.cos(a + 0.35) * L * 0.8, -L * 0.15, Math.sin(a + 0.35) * L * 0.8], 3));
        m.add(g, M4(tip.x + (y - tip.y) * 0, y, tip.z), k % 2 ? C.leaf : C.leafD); }
    }
    // dry leaf litter on the ground under the grove (flat, pale) is the bamboo's tell in every video
    for (let k = 0; k < (high ? 60 : 24); k++) { const c = culms[Math.floor(R() * culms.length)]; if (!c) break; const x = c.x + r(-2, 2), z = c.z + r(-2, 2); if (trailD(x, z) < 1.6) continue;
      m.add(new THREE.CircleGeometry(1, 6), M4(x, ground(x, z) + 0.05, z, r(0, 6), r(0.8, 1.6), r(0.8, 1.6), 1, -Math.PI / 2), col(R() < 0.5 ? '#9c8a5c' : '#8a7a50')); }
    plan.bambooCulms = culms.length;
    // picnic shelter: four posts, a low-pitched roof, a table and benches, facing the trail
    { const c = by['picnic-shelter'], yaw = yawFront((c.face + 180) % 360), g = ground(c.x, c.z), ax = Math.cos(yaw), az = -Math.sin(yaw), f = dirOf((c.face + 180) % 360);
      for (const [u, v] of [[-1.8, -1.4], [1.8, -1.4], [-1.8, 1.4], [1.8, 1.4]]) solids.push({ x: c.x + ax * u + f.x * v, z: c.z + az * u + f.z * v, kind: 'shelter' }), box(m, c.x + ax * u + f.x * v, g + 1.25, c.z + az * u + f.z * v, 0.16, 2.5 + Math.abs(v) * 0, 0.16, yaw, C.wood);
      for (const sgn of [-1, 1]) box(m, c.x + f.x * sgn * 0.95, g + 2.72, c.z + f.z * sgn * 0.95, 4.6, 0.07, 2.2, yaw, sgn < 0 ? C.roof : lerpC(C.roof, C.rust, 0.35), -sgn * 0.3);
      box(m, c.x, g + 0.75, c.z, 2.0, 0.07, 0.8, yaw, C.wood); for (const sgn of [-1, 1]) box(m, c.x + f.x * sgn * 0.7, g + 0.45, c.z + f.z * sgn * 0.7, 2.0, 0.06, 0.3, yaw, C.woodD);
      for (const u of [-0.8, 0.8]) box(m, c.x + ax * u, g + 0.37, c.z + az * u, 0.08, 0.74, 0.7, yaw, C.woodD); }
    // coffee-mill ruins: a stone and cement chimney with a firebox, low stone alignments, old coffee shrubs gone wild
    { const c = by['coffee-ruins'], yaw = yawFront((c.face + 180) % 360), g = ground(c.x, c.z), ax = Math.cos(yaw), az = -Math.sin(yaw), f = dirOf((c.face + 180) % 360);
      const chim = new THREE.BoxGeometry(1, 1, 1, 2, 6, 2), P = chim.attributes.position;
      for (let i = 0; i < P.count; i++) P.setXYZ(i, P.getX(i) * (1 - (P.getY(i) + 0.5) * 0.25) + (hash(i * 3.1) - 0.5) * 0.06, P.getY(i), P.getZ(i) * (1 - (P.getY(i) + 0.5) * 0.25) + (hash(i * 7.7) - 0.5) * 0.06);
      const chimCol = (x, y, z, ny) => { const t = hash(Math.round(x * 4) * 11 + Math.round(y * 4) * 23 + Math.round(z * 4) * 5); return ny > 0.4 ? C.moss : t < 0.3 ? col('#8d8a80') : t < 0.75 ? col('#55524b') : col('#3c3a36'); };
      const cx = c.x - ax * 1.6, cz = c.z - az * 1.6; solids.push({ x: cx, z: cz, kind: 'chimney' });
      m.add(chim, M4(cx, g + 1.8, cz, yaw, 1.3, 3.6, 1.3), chimCol);
      box(m, cx + f.x * 0.62, g + 0.45, cz + f.z * 0.62, 0.62, 0.7, 0.08, yaw, C.cave); // the firebox mouth
      box(m, cx + f.x * 0.66, g + 0.86, cz + f.z * 0.66, 0.8, 0.1, 0.12, yaw, col('#8d8a80')); // cement lintel
      // stone alignments: two low walls making an L, partly tumbled
      const line = (x0, z0, ux, uz, len, rows) => { for (let row = 0; row < rows; row++) for (let t = 0; t < len; t += 0.55) { if (hash(t * 9 + row + x0) < 0.18) continue;
        const x = x0 + ux * t + (hash(t * 3 + row) - 0.5) * 0.15, z = z0 + uz * t + (hash(t * 5 + row) - 0.5) * 0.15; stone(m, x, ground(x, z) + 0.18 + row * 0.33, z, r(0.24, 0.34), r(0, 6), 0.7, C.basalt, 0.6, 0); } };
      line(c.x - ax * 0.5 + f.x * 0.5, c.z - az * 0.5 + f.z * 0.5, ax, az, 5.5, 2);
      line(c.x + ax * 5 + f.x * 0.5, c.z + az * 5 + f.z * 0.5, -f.x, -f.z, 4.5, 2);
      line(c.x - ax * 0.5 - f.x * 4, c.z - az * 0.5 - f.z * 4, ax, az, 3.5, 1);
      for (let k = 0; k < (high ? 10 : 5); k++) { const v = r(-7, -3.5), x = c.x + ax * r(-3, 7) + f.x * v, z = c.z + az * r(-3, 7) + f.z * v; if (trailD(x, z) < 2.4 || streamD(x, z) < HW + 0.5) continue;
        const h = r(1.2, 2.0), g1 = ground(x, z); box(m, x, g1 + h * 0.3, z, 0.05, h * 0.6, 0.05, 0, C.woodD);
        for (let q = 0; q < 3; q++) stone(m, x + r(-0.3, 0.3), g1 + h * r(0.5, 0.85), z + r(-0.3, 0.3), r(0.3, 0.45), r(0, 6), 1.1, q ? C.coffee : col('#2f5a28'), 0, 0);
        for (let q = 0; q < 3; q++) box(m, x + r(-0.5, 0.5), g1 + h * r(0.45, 0.8), z + r(-0.5, 0.5), 0.07, 0.07, 0.07, 0, C.berry); }
    }
    areas.push({ name: 'mid', m, cx: by.bamboo.x, cz: by.bamboo.z + 40, range: 360 });
  }

  // ===== upper valley: the stacked mossy stone walls beside the trail after the stepping stones =====
  {
    const m = new Merge(), w = by['stone-walls'];
    plan.wallStones = 0;
    const segs = [[w.s0, w.s0 + 22, 1], [w.s0 + 34, w.s0 + 58, -1], [w.s0 + 8, w.s0 + 18, -1]];
    for (const [s0, s1, sideSign] of segs) for (let s = s0; s < s1; s += 0.62) { const p = plan.at(s), q = plan.side(p, 2.9 + Math.sin(s * 0.3) * 0.25, sideSign > 0);
      if (streamD(q.x, q.z) < HW + 1 || nearSwing(q.x, q.z) || trailD(q.x, q.z) < 2.3 || demW.crossings.some((c) => Math.hypot(c.x - q.x, c.z - q.z) < 8)) continue;
      const rows = 3 + (hash(s * 4) < 0.4 ? 1 : 0);
      for (let row = 0; row < rows; row++) { if (row === rows - 1 && hash(s * 13 + row) < 0.25) continue; const g = ground(q.x, q.z), rr = row === 0 ? r(0.3, 0.42) : r(0.22, 0.34);
        stone(m, q.x + r(-0.08, 0.08), g + 0.15 + row * 0.32, q.z + r(-0.08, 0.08), rr, r(0, 6), 0.72, col('#45423c'), row === rows - 1 ? 0.95 : 0.55, 0); plan.wallStones++; } solids.push({ x: q.x, z: q.z, kind: 'wall' }); }
    areas.push({ name: 'upper', m, cx: w.x, cz: w.z, range: 260 });
  }

  // ---------- meshes ----------
  const mat = new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap: grad, side: THREE.DoubleSide });
  const group = new THREE.Group(); group.name = 'landmarks';
  for (const a of areas) { a.tris = a.m.tris; a.mesh = new THREE.Mesh(a.m.build(), mat); a.mesh.name = 'landmarks-' + a.name; a.mesh.matrixAutoUpdate = false; a.mesh.updateMatrix(); group.add(a.mesh); a.m = null; }
  let drawnTris = 0;
  function update(camera) { drawnTris = 0; for (const a of areas) { const v = Math.hypot(camera.position.x - a.cx, camera.position.z - a.cz) < a.range; a.mesh.visible = v; if (v) drawnTris += a.tris; } }
  // how close anything that stands up comes to the trail tread, the rope swings and the crossings
  const clearance = () => { let trail = Infinity, swing = Infinity, crossing = Infinity; const kinds = {};
    for (const p of solids) { kinds[p.kind] = (kinds[p.kind] || 0) + 1; trail = Math.min(trail, trailD(p.x, p.z, 40));
      for (const q of swingKeep) swing = Math.min(swing, Math.hypot(q.x - p.x, q.z - p.z));
      for (const c of demW.crossings) crossing = Math.min(crossing, Math.hypot(c.x - p.x, c.z - p.z)); }
    return { trail, swing, crossing, kinds, n: solids.length }; };
  const stats = () => ({ areas: areas.map((a) => ({ name: a.name, tris: a.tris, visible: a.mesh.visible })), drawnTris, culms: plan.bambooCulms, wallStones: plan.wallStones });
  return { group, update, stats, clearance, list: plan.list, by, caves: plan.caves, get drawnTris() { return drawnTris; } };
}
