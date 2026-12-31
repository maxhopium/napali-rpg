import * as THREE from 'three';
import { decodePNG } from './png16.js';
import { makeNoise } from './noise.js';

// Real-terrain mode: a 1:1 heightmap (USGS 3DEP lidar) + OSM features, streamed as a chunked LOD terrain.
// World frame = the heightmap's local frame: x metres east, z metres south of the NW corner, y = elevation (m, NAVD88 ~ sea level 0).
// See README "Real terrain data" for the file format.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const DEM_FILES = { full: 'heightmap-16bit.png', 1024: 'heightmap-16bit-1024.png', 512: 'heightmap-16bit-512.png' };

// ---------- loading ----------
export async function loadDem(dir, quality, which) {
  const get = async (f) => { const r = await fetch(dir + f); if (!r.ok) throw new Error(f + ': HTTP ' + r.status); return r; };
  const meta = await (await get('heightmap.json')).json();
  const features = await (await get('features.json')).json();
  const pick = which || (quality === 'high' ? 'full' : '1024');
  const file = DEM_FILES[pick] || DEM_FILES[1024];
  const png = await decodePNG(await (await get(file)).arrayBuffer());
  const pv = (meta.phone_versions || {})[file];
  const mpp = pv ? pv.metres_per_pixel : meta.metres_per_pixel;
  const enc = meta.encoding || {}, scale = enc.scale_m_per_unit ?? 0.02, offset = enc.offset_m ?? -40;
  if (png.width !== (pv ? pv.grid_size[0] : meta.grid_size[0])) throw new Error('grid size mismatch for ' + file);
  const elev = new Float32Array(png.width * png.height);
  for (let i = 0; i < elev.length; i++) elev[i] = png.data[i] * scale + offset;
  return { meta, features, file, pick, width: png.width, height: png.height, mpp, extent: png.width * mpp, raw: png.data, elev, scale, offset };
}

// ---------- geometry helpers ----------
function resample(pts, step) {
  const out = [[pts[0][0], pts[0][1]]]; let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az); if (L < 1e-6) continue;
    let t = step - carry;
    while (t <= L) { out.push([ax + (bx - ax) * t / L, az + (bz - az) * t / L]); t += step; }
    carry = L - (t - step);
  }
  const l = pts[pts.length - 1]; if (Math.hypot(l[0] - out[out.length - 1][0], l[1] - out[out.length - 1][1]) > step * 0.3) out.push([l[0], l[1]]);
  return out;
}
// pool-adjacent-violators: best non-increasing fit (water never runs uphill)
function monotoneDecreasing(y) {
  const v = [], w = [], n = []; // block values, weights, lengths
  for (let i = 0; i < y.length; i++) {
    v.push(y[i]); w.push(1); n.push(1);
    while (v.length > 1 && v[v.length - 2] < v[v.length - 1]) {
      const b = v.pop(), wb = w.pop(), nb = n.pop(); const a = v.pop(), wa = w.pop(), na = n.pop();
      v.push((a * wa + b * wb) / (wa + wb)); w.push(wa + wb); n.push(na + nb);
    }
  }
  const out = new Float32Array(y.length); let k = 0;
  for (let b = 0; b < v.length; b++) for (let j = 0; j < n[b]; j++) out[k++] = v[b];
  return out;
}
// polyline with a spatial hash for nearest-point queries
function makePolyIndex(xs, zs, cell = 32) {
  const map = new Map(), key = (i, j) => i * 100003 + j;
  for (let k = 0; k < xs.length - 1; k++) {
    const i0 = Math.floor(Math.min(xs[k], xs[k + 1]) / cell), i1 = Math.floor(Math.max(xs[k], xs[k + 1]) / cell);
    const j0 = Math.floor(Math.min(zs[k], zs[k + 1]) / cell), j1 = Math.floor(Math.max(zs[k], zs[k + 1]) / cell);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const kk = key(i, j); if (!map.has(kk)) map.set(kk, []); map.get(kk).push(k); }
  }
  const res = { d: 0, k: -1, t: 0, x: 0, z: 0 };
  return function nearest(x, z, maxD) {
    res.d = Infinity; res.k = -1;
    const r = Math.ceil(maxD / cell), ci = Math.floor(x / cell), cj = Math.floor(z / cell);
    for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) {
      const lst = map.get(key(i, j)); if (!lst) continue;
      for (const k of lst) {
        const ax = xs[k], az = zs[k], bx = xs[k + 1], bz = zs[k + 1], ex = bx - ax, ez = bz - az, ll = ex * ex + ez * ez || 1;
        const t = clamp(((x - ax) * ex + (z - az) * ez) / ll, 0, 1), px = ax + ex * t, pz = az + ez * t, d = Math.hypot(x - px, z - pz);
        if (d < res.d) { res.d = d; res.k = k; res.t = t; res.x = px; res.z = pz; }
      }
    }
    return res.d <= maxD ? res : null;
  };
}

// ---------- the world: lattice heights, carved river + pools, water query, trail, activities ----------
export function makeDemWorld(dem, quality) {
  const { elev, width: W, height: H, mpp, extent, features } = dem;
  const F = features.features;
  const demAt = (x, z) => {
    const fx = clamp(x / mpp - 0.5, 0, W - 1.001), fz = clamp(z / mpp - 0.5, 0, H - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * W + i;
    return (elev[k] * (1 - u) + elev[k + 1] * u) * (1 - v) + (elev[k + W] * (1 - u) + elev[k + W + 1] * u) * v;
  };
  // physics + mesh lattice (LOD0 spacing): 2 m on high, the map's own pixel on phones
  const s0 = quality === 'high' ? 2 : mpp;
  const NL = Math.round(extent / s0) + 1;
  const Hl = new Float32Array(NL * NL);
  for (let j = 0; j < NL; j++) for (let i = 0; i < NL; i++) Hl[j * NL + i] = demAt(i * s0, j * s0);
  const raw = Hl.slice();
  const nodeIdx = (x, z) => [clamp(Math.round(x / s0), 0, NL - 1), clamp(Math.round(z / s0), 0, NL - 1)];
  const forNodes = (x, z, R, fn) => {
    const i0 = clamp(Math.floor((x - R) / s0), 0, NL - 1), i1 = clamp(Math.ceil((x + R) / s0), 0, NL - 1);
    const j0 = clamp(Math.floor((z - R) / s0), 0, NL - 1), j1 = clamp(Math.ceil((z + R) / s0), 0, NL - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * NL + i, i * s0, j * s0);
  };

  // ---- stream: snap the OSM line to the lidar thalweg, smooth, fit a downhill water level ----
  const main = F.stream.reduce((a, b) => (b.points_xz.length > a.points_xz.length ? b : a));
  const inside = main.points_xz.filter(([x, z]) => x > 6 && z > 6 && x < extent - 6 && z < extent - 6);
  let sp = resample(inside, 2);
  const nS = sp.length;
  let SX = new Float32Array(nS), SZ = new Float32Array(nS);
  for (let k = 0; k < nS; k++) {
    const a = sp[Math.max(0, k - 2)], b = sp[Math.min(nS - 1, k + 2)], tx = b[0] - a[0], tz = b[1] - a[1], tl = Math.hypot(tx, tz) || 1;
    const nx = -tz / tl, nz = tx / tl; let best = Infinity, bo = 0;
    for (let o = -10; o <= 10; o += 1) { const h = demAt(sp[k][0] + nx * o, sp[k][1] + nz * o) + Math.abs(o) * 0.04; if (h < best) { best = h; bo = o; } }
    SX[k] = sp[k][0] + nx * bo; SZ[k] = sp[k][1] + nz * bo;
  }
  const smooth = (A, r) => { const o = new Float32Array(A.length); for (let k = 0; k < A.length; k++) { let s = 0, c = 0; for (let q = Math.max(0, k - r); q <= Math.min(A.length - 1, k + r); q++) { s += A[q]; c++; } o[k] = s / c; } return o; };
  SX = smooth(SX, 5); SZ = smooth(SZ, 5);
  // the mouth: extend the line ~25 m past its last point onto the beach / into the sea
  const SS = new Float32Array(nS); for (let k = 1; k < nS; k++) SS[k] = SS[k - 1] + Math.hypot(SX[k] - SX[k - 1], SZ[k] - SZ[k - 1]);
  const bed = new Float32Array(nS); for (let k = 0; k < nS; k++) bed[k] = demAt(SX[k], SZ[k]);
  let L = monotoneDecreasing(smooth(bed, 3));
  for (let k = 0; k < nS; k++) L[k] = Math.max(0.05, L[k] - 0.15);
  const HW = 4.5, DEPTH = 0.7;

  // ---- falls + plunge pool at the OSM falls node; drop sized from the terrain ----
  const fallsPt = F.points.find((p) => p.kind === 'falls');
  let kF = 0, dF = Infinity; for (let k = 0; k < nS; k++) { const d = Math.hypot(SX[k] - fallsPt.x, SZ[k] - fallsPt.z); if (d < dF) { dF = d; kF = k; } }
  const grad = (k, r = 6) => { const a = Math.max(0, k - r), b = Math.min(nS - 1, k + r); return (L[a] - L[b]) / Math.max(1, SS[b] - SS[a]); };
  let kBase = kF; while (kBase < nS - 10 && grad(kBase, 4) > 0.12) kBase++;        // first flattish water below the cliff
  // top of the steep face: walk upstream while the water still drops steeply (> 1 m per 3 m)
  let kLip = kBase; while (kLip > 10 && (grad(kLip - 2, 3) > 0.33 || L[kLip] - L[kBase] < 20)) kLip--;
  // the OSM trail hugs the stream in places; pools stay clear of it so the tread stays dry
  const trailRaw = F.trails.flatMap((t) => resample(t.points_xz, 4));
  const trailHits = (x, z, r) => trailRaw.some(([px, pz]) => Math.abs(px - x) < r && Math.abs(pz - z) < r && Math.hypot(px - x, pz - z) < r);
  const pools = [];
  const addPool = (k, r, depth, kind) => {
    let kd = k; while (kd < nS - 1 && SS[kd] - SS[k] < r) kd++;
    let ku = k; while (ku > 0 && SS[k] - SS[ku] < r) ku--;
    const p = { k, x: SX[k], z: SZ[k], r, depth, level: L[kd], kind, ku, kd, s: SS[k] };
    for (let q = ku; q <= kd; q++) L[q] = Math.min(L[q], Math.max(p.level, L[q] < p.level ? L[q] : p.level));
    for (let q = ku; q <= kd; q++) L[q] = p.level;
    pools.push(p); return p;
  };
  let kp = kBase; while (kp < nS - 1 && SS[kp] - SS[kBase] < 12) kp++;
  const plunge = addPool(kp, 14, 3.2, 'plunge');
  const falls = { x: fallsPt.x, z: fallsPt.z, kLip, kBase, lip: { x: SX[kLip], z: SZ[kLip], y: L[kLip] }, base: { x: SX[kBase], z: SZ[kBase], y: plunge.level }, drop: L[kLip] - plunge.level, osmHeight: +(fallsPt.tags && fallsPt.tags.height) || null };
  // swimming holes downstream: low-gradient spots, every 150-260 m, not on the beach
  const kMouth = nS - 1;
  let lastS = plunge.s, alt = 0;
  for (let k = kp + 1; k < kMouth; k++) {
    if (SS[kMouth] - SS[k] < 140) break;
    if (SS[k] - lastS < 150) continue;
    if ((grad(k, 8) < 0.045 || SS[k] - lastS > 260) && !trailHits(SX[k], SZ[k], 15)) { const r = alt % 2 ? 9 : 11; addPool(k, r, r > 10 ? 2.6 : 2.3, 'pool'); lastS = SS[k]; alt++; k += 4; }
  }
  // re-enforce downhill after flattening the pools
  for (let k = 1; k < nS; k++) if (L[k] > L[k - 1]) L[k] = L[k - 1];
  const levelAt = (k, t) => L[k] + (L[Math.min(nS - 1, k + 1)] - L[k]) * t;
  const nearestStream = makePolyIndex(SX, SZ, 32);

  // ---- carve the channel, pools and banks into the lattice ----
  const best = new Map();
  for (let k = 0; k < nS - 1; k++) {
    const mx = (SX[k] + SX[k + 1]) / 2, mz = (SZ[k] + SZ[k + 1]) / 2;
    forNodes(mx, mz, HW + 9, (id, x, z) => {
      const ex = SX[k + 1] - SX[k], ez = SZ[k + 1] - SZ[k], ll = ex * ex + ez * ez || 1;
      const t = clamp(((x - SX[k]) * ex + (z - SZ[k]) * ez) / ll, 0, 1), d = Math.hypot(x - SX[k] - ex * t, z - SZ[k] - ez * t);
      const b = best.get(id); if (!b || d < b.d) best.set(id, { d, lv: levelAt(k, t) });
    });
  }
  for (const [id, b] of best) {
    const h0 = Hl[id], lv = b.lv;
    if (b.d < HW) { const bedH = lv - DEPTH * (0.15 + 0.85 * (1 - (b.d / HW) ** 2)); Hl[id] = Math.min(h0, bedH); }
    else { const target = lv + 0.3 + (b.d - HW) * 0.45, w = 1 - sstep(HW, HW + 8, b.d); Hl[id] = h0 + (Math.min(Math.max(target, lv + 0.3), Math.max(h0, lv + 0.3)) - h0) * w; }
  }
  for (const p of pools) forNodes(p.x, p.z, p.r + 8, (id, x, z) => {
    const rho = Math.hypot(x - p.x, z - p.z);
    if (rho < p.r) Hl[id] = Math.min(Hl[id], p.level - 0.3 - p.depth * (1 - (rho / p.r) ** 2));
    else { const target = p.level + 0.4 + (rho - p.r) * 0.4, w = 1 - sstep(p.r, p.r + 7, rho); Hl[id] = Hl[id] + (Math.max(target, Math.min(Hl[id], target + 6)) - Hl[id]) * w; }
  });

  // ---- trails ----
  const trailsIn = F.trails.map((t) => ({ name: t.name, pts: resample(t.points_xz.filter(([x, z]) => x > 4 && z > 4 && x < extent - 4 && z < extent - 4), 2) })).filter((t) => t.pts.length > 2);
  const mainTrail = trailsIn.find((t) => /Hanakap/i.test(t.name)) || trailsIn[0];
  const TX = Float32Array.from(mainTrail.pts.map((p) => p[0])), TZ = Float32Array.from(mainTrail.pts.map((p) => p[1]));
  const TS = new Float32Array(TX.length); for (let k = 1; k < TX.length; k++) TS[k] = TS[k - 1] + Math.hypot(TX[k] - TX[k - 1], TZ[k] - TZ[k - 1]);
  const nearestTrail = makePolyIndex(TX, TZ, 32);
  const trailArc = (x, z, maxD = 60) => { const r = nearestTrail(x, z, maxD); return r ? { s: TS[r.k] + (TS[r.k + 1] - TS[r.k]) * r.t, d: r.d } : null; };

  // ---- stream crossings: OSM ford / stepping-stone nodes + wherever the trail meets the stream ----
  const crossings = [];
  const addCrossing = (x, z, kind) => {
    const r = nearestStream(x, z, 30); if (!r) return;
    if (crossings.some((c) => Math.hypot(c.x - r.x, c.z - r.z) < 25)) return;
    const k = r.k, tx = SX[k + 1] - SX[k], tz = SZ[k + 1] - SZ[k], tl = Math.hypot(tx, tz) || 1;
    crossings.push({ x: r.x, z: r.z, kind, lv: levelAt(k, r.t), nx: -tz / tl, nz: tx / tl, k });
  };
  for (const p of F.points) if (p.kind === 'ford' || p.kind === 'stepping_stones') addCrossing(p.x, p.z, p.kind === 'ford' ? 'ford' : 'stones');
  for (let k = 0; k < TX.length; k += 2) { const r = nearestStream(TX[k], TZ[k], HW + 1.5); if (r && !pools.some((p) => Math.hypot(p.x - r.x, p.z - r.z) < p.r + 6)) addCrossing(TX[k], TZ[k], 'stones'); }
  // crossings are wadeable: lift the bed to a shallow ford (knee deep) over a 7 m strip, gentle current there
  for (const c of crossings) forNodes(c.x, c.z, HW + 4, (id, x, z) => {
    const along = Math.abs((x - c.x) * c.nz - (z - c.z) * c.nx), across = Math.abs((x - c.x) * c.nx + (z - c.z) * c.nz);
    if (across > HW + 1.5) return; const w = 1 - sstep(3.5, 6, along); if (w <= 0) return;
    Hl[id] = Math.max(Hl[id], Hl[id] + (c.lv - 0.3 - Hl[id]) * w);
  });
  // trail fords: wherever the main trail itself runs through the stream bed (it hugs the water above the crossings), lift a 2.4 m
  // tread to wading depth so a clear route always exists; pools keep their swim depth
  { const P = mainTrail.pts;
    for (let k = 0; k < P.length - 1; k++) {
      const [ax, az] = P[k], [bx, bz] = P[k + 1];
      forNodes((ax + bx) / 2, (az + bz) / 2, Math.hypot(bx - ax, bz - az) / 2 + 3.5, (id, x, z) => {
        const ex = bx - ax, ez = bz - az, ll = ex * ex + ez * ez || 1, u = clamp(((x - ax) * ex + (z - az) * ez) / ll, 0, 1);
        const dd = Math.hypot(x - ax - ex * u, z - az - ez * u); if (dd > 2.4) return;
        if (pools.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 2)) return;
        const r = nearestStream(x, z, HW + 1.5); if (!r) return;
        const bed = levelAt(r.k, r.t) - 0.32 - Math.max(0, dd - 1.4) * 0.25; if (Hl[id] < bed) Hl[id] = bed;
      });
    }
  }
  // trail bench: the real trail is cut into the hillside, so flatten a ~4.5 m tread (eased out to 6.5 m) along each trail at a smoothed
  // profile (the 1-3.5 m lattice blurs switchbacks into faces that would otherwise read as climbs)
  let trailGrade = 0;
  for (const t of trailsIn) {
    const P = t.pts, n = P.length; let h = P.map(([x, z]) => ground(x, z));
    for (let pass = 0; pass < 3; pass++) h = h.map((_, k) => { let s = 0, c = 0; for (let q = Math.max(0, k - 5); q <= Math.min(n - 1, k + 5); q++) { s += h[q]; c++; } return s / c; });
    if (t === mainTrail) for (let k = 1; k < n; k++) trailGrade = Math.max(trailGrade, Math.abs(h[k] - h[k - 1]) / (Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]) || 1));
    const tb = new Map();
    for (let k = 0; k < n - 1; k++) {
      const [ax, az] = P[k], [bx, bz] = P[k + 1];
      forNodes((ax + bx) / 2, (az + bz) / 2, 7.5, (id, x, z) => {
        const ex = bx - ax, ez = bz - az, ll = ex * ex + ez * ez || 1, u = clamp(((x - ax) * ex + (z - az) * ez) / ll, 0, 1);
        const dd = Math.hypot(x - ax - ex * u, z - az - ez * u), b = tb.get(id); if (!b || dd < b.d) tb.set(id, { d: dd, h: h[k] + (h[k + 1] - h[k]) * u, x, z });
      });
    }
    for (const [id, b] of tb) {
      if (b.d > 6.5 || nearestStream(b.x, b.z, HW + 2.5) || pools.some((p) => Math.hypot(p.x - b.x, p.z - b.z) < p.r + 3)) continue;
      const w = 1 - sstep(2.2, 6.5, b.d); Hl[id] += (b.h - Hl[id]) * w;
    }
  }
  // boulder hops: a line of flat-topped boulders across each 'stones' crossing (they lift the ground, so you can hop them)
  const rocks = [];
  for (const c of crossings) {
    if (c.kind !== 'stones') continue;
    for (let o = -HW - 0.6; o <= HW + 0.61; o += 1.8) {
      const x = c.x + c.nx * o, z = c.z + c.nz * o, r = 0.8, top = c.lv + 0.32;
      rocks.push({ x, y: top - r * 0.55, z, r });
      forNodes(x, z, r * 1.6, (id, nx, nz) => { const rho = Math.hypot(nx - x, nz - z); if (rho < r * 1.6) Hl[id] = Math.max(Hl[id], top - (rho / (r * 1.6)) ** 2 * 0.9); });
    }
  }

  // ---- ground (physics) = the LOD0 mesh triangles ----
  function ground(x, z) {
    const fx = clamp(x / s0, 0, NL - 1.0001), fz = clamp(z / s0, 0, NL - 1.0001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * NL + i;
    const ha = Hl[k], hb = Hl[k + 1], hc = Hl[k + NL], hd = Hl[k + NL + 1];
    if (u + v < 1) return ha + (hb - ha) * u + (hc - ha) * v;
    return hd + (hc - hd) * (1 - u) + (hb - hd) * (1 - v);
  }
  const slopeAt = (x, z, e = 2) => Math.atan(Math.hypot(ground(x + e, z) - ground(x - e, z), ground(x, z + e) - ground(x, z - e)) / (2 * e)) * 180 / Math.PI;

  // ---- water query (river, pools, falls, sea) ----
  const wout = { depth: 0, level: 0, kind: 'none', fx: 0, fz: 0, cur: 0, bx: 0, bz: 0, ground: 0 };
  function waterAt(x, z) {
    const g = ground(x, z);
    wout.ground = g; wout.depth = 0; wout.level = g; wout.kind = 'none'; wout.cur = 0; wout.fx = 0; wout.fz = 1; wout.bx = 0; wout.bz = -1;
    let pool = null; for (const p of pools) if (Math.abs(x - p.x) < p.r + 2 && Math.abs(z - p.z) < p.r + 2 && Math.hypot(x - p.x, z - p.z) < p.r + 1.5) { pool = p; break; }
    const r = nearestStream(x, z, HW + 2.5);
    if (pool || r) {
      const lv = pool ? pool.level : levelAt(r.k, r.t), dep = lv - g;
      if (dep > 0.02) {
        const k = r ? r.k : pool.k, tx = SX[k + 1] - SX[k], tz = SZ[k + 1] - SZ[k], tl = Math.hypot(tx, tz) || 1;
        wout.depth = dep; wout.level = lv; wout.kind = 'river'; wout.fx = tx / tl; wout.fz = tz / tl;
        if (pool) { wout.cur = 0.12; const rx = x - pool.x, rz = z - pool.z, rl = Math.hypot(rx, rz) || 1; wout.bx = rx / rl; wout.bz = rz / rl; }
        else { wout.cur = crossings.some((c) => Math.abs(c.x - x) < 8 && Math.abs(c.z - z) < 8) ? 0.15 : Math.min(1.4, 0.4 + grad(k, 3) * 6); const sx = x - r.x, sz = z - r.z, sl = Math.hypot(sx, sz) || 1; wout.bx = sx / sl; wout.bz = sz / sl; }
        return wout;
      }
    }
    if (g < 0) { wout.depth = -g; wout.level = 0; wout.kind = 'sea'; }
    return wout;
  }

  // ---- beach + coastline (land is on the right of the coastline direction) ----
  const coast = F.coastline.points_xz;
  const beachPoly = F.beach && F.beach.polygon_xz;
  const inPoly = (poly, x, z) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
  // the in-game beach-width measurement mirrors the lidar method: the alongshore stretch of the coastline next to the beach
  // polygon where the ground 30 m inland is still below 5 m
  function measureBeach(groundFn = ground) {
    const cs = resample(coast, 1); let best = { len: 0 }, run = null;
    const near = (x, z) => beachPoly && beachPoly.some(([bx, bz]) => Math.hypot(bx - x, bz - z) < 140);
    for (let i = 1; i < cs.length; i++) {
      const [ax, az] = cs[i - 1], [bx, bz] = cs[i], tx = bx - ax, tz = bz - az, tl = Math.hypot(tx, tz) || 1;
      const nx = -tz / tl, nz = tx / tl; // right-hand side (land)
      const ok = near(bx, bz) && groundFn(bx - nx * 30, bz - nz * 30) < 5;
      // right side in a y-down (z south) frame is (-tz, tx) negated... resolve by checking which side is higher
      const hR = groundFn(bx + nx * 60, bz + nz * 60), hL = groundFn(bx - nx * 60, bz - nz * 60);
      const land = hR > hL ? 1 : -1, ok2 = near(bx, bz) && groundFn(bx + land * nx * 30, bz + land * nz * 30) < 5;
      if (ok2) { if (!run) run = { len: 0, a: [ax, az] }; run.len += tl; run.b = [bx, bz]; if (run.len > best.len) best = { ...run }; } else run = null;
      void ok;
    }
    if (best.a) { best.mid = [(best.a[0] + best.b[0]) / 2, (best.a[1] + best.b[1]) / 2]; best.chord = Math.hypot(best.b[0] - best.a[0], best.b[1] - best.a[1]); }
    return best;
  }
  const beachPt = F.points.find((p) => p.kind === 'beach_locality');

  return { dem, s0, NL, Hl, raw, demAt, ground, slopeAt, waterAt, extent, bounds: { x0: 20, x1: extent - 20, z0: 20, z1: extent - 20 },
    stream: { SX, SZ, SS, L, n: nS, HW, DEPTH, nearest: nearestStream, levelAt }, pools, falls, crossings, rocks,
    trail: { TX, TZ, TS, length: TS[TS.length - 1], arc: trailArc, nearest: nearestTrail, grade: trailGrade }, trails: trailsIn,
    coast, beachPoly, inPoly, measureBeach, beachPt, fallsPt };
}

// ---------- activities along the trail: something every ~40-55 m ----------
export function planActivities(world, opts = {}) {
  const { trail, pools, crossings, ground, waterAt, slopeAt, falls } = world;
  const maxGap = opts.maxGap || 50;
  const acts = [];
  const add = (a) => { const r = trail.arc(a.x, a.z, a.reach || 45); if (!r) return null; a.s = r.s; a.off = r.d; acts.push(a); return a; };
  add({ kind: 'beach', x: trail.TX[0], z: trail.TZ[0], reach: 80 });
  for (const p of pools) add({ kind: p.kind === 'plunge' ? 'falls' : 'pool', x: p.x, z: p.z, pool: p, reach: 90 });
  for (const c of crossings) add({ kind: c.kind === 'ford' ? 'ford' : 'boulder-hop', x: c.x, z: c.z, reach: 40 });
  // slide slopes: grassy 14-34° faces near the trail with a run-out below
  const slides = [];
  for (let k = 0; k < trail.TX.length; k += 6) {
    const x0 = trail.TX[k], z0 = trail.TZ[k], kk = Math.min(trail.TX.length - 1, k + 2);
    const tx = trail.TX[kk] - x0, tz = trail.TZ[kk] - z0, tl = Math.hypot(tx, tz) || 1;
    for (const side of [-1, 1]) for (let o = 10; o <= 40; o += 5) {
      const x = x0 - tz / tl * o * side, z = z0 + tx / tl * o * side;
      const deg = slopeAt(x, z); if (deg < 16 || deg > 32 || waterAt(x, z).depth > 0) continue;
      const e = 2, gx = (ground(x + e, z) - ground(x - e, z)) / (2 * e), gz = (ground(x, z + e) - ground(x, z - e)) / (2 * e), gl = Math.hypot(gx, gz) || 1;
      let okRun = true; for (let d = 4; d <= 12; d += 4) { const sd = slopeAt(x - gx / gl * d, z - gz / gl * d); if (sd < 10 || sd > 40) okRun = false; }
      if (okRun && !slides.some((s) => Math.hypot(s.x - x, s.z - z) < 60)) { slides.push({ kind: 'slide', x, z, deg, dir: { x: -gx / gl, z: -gz / gl } }); break; }
    }
  }
  // NPC placeholder spots: fishing-pole uncle at a mid-valley pool, potluck aunty at a flat clearing
  const mid = trail.length * 0.5;
  const fishPool = pools.filter((p) => p.kind === 'pool').map((p) => ({ p, a: trail.arc(p.x, p.z, 120) })).filter((q) => q.a).sort((a, b) => Math.abs(a.a.s - mid) - Math.abs(b.a.s - mid))[0];
  if (fishPool) {
    const p = fishPool.p; let best = null;
    for (let a = 0; a < 6.28; a += 0.26) { const x = p.x + Math.cos(a) * (p.r + 2.2), z = p.z + Math.sin(a) * (p.r + 2.2); if (waterAt(x, z).depth > 0) continue; const tr = trail.arc(x, z, 200); const sc = (tr ? tr.d : 200) + slopeAt(x, z) * 0.5; if (!best || sc < best.sc) best = { x, z, sc, face: Math.atan2(p.x - x, p.z - z) }; }
    if (best) add({ kind: 'uncle', x: best.x, z: best.z, face: best.face, pool: p, reach: 120 });
  }
  { let best = null;
    for (let k = Math.floor(trail.TX.length * 0.25); k < trail.TX.length * 0.45; k += 3) for (const o of [9, 13, 17]) for (const side of [-1, 1]) {
      const kk = Math.min(trail.TX.length - 1, k + 2), tx = trail.TX[kk] - trail.TX[k], tz = trail.TZ[kk] - trail.TZ[k], tl = Math.hypot(tx, tz) || 1;
      const x = trail.TX[k] - tz / tl * o * side, z = trail.TZ[k] + tx / tl * o * side;
      if (waterAt(x, z).depth > 0 || world.stream.nearest(x, z, 18)) continue;
      let sl = 0; for (const [dx, dz] of [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]]) sl = Math.max(sl, slopeAt(x + dx, z + dz));
      if (!best || sl < best.sl) best = { x, z, sl, face: Math.atan2(trail.TX[k] - x, trail.TZ[k] - z) };
    }
    if (best) add({ kind: 'aunty', x: best.x, z: best.z, face: best.face, reach: 60 });
  }
  add({ kind: 'falls-view', x: falls.base.x, z: falls.base.z, reach: 150 });
  // fill the gaps: a slide slope if one is close enough, otherwise a cairn beside the trail
  acts.sort((a, b) => a.s - b.s);
  const usedSlides = new Set();
  const pointAt = (s) => { let k = 0; while (k < trail.TS.length - 2 && trail.TS[k + 1] < s) k++; const t = (s - trail.TS[k]) / Math.max(1e-6, trail.TS[k + 1] - trail.TS[k]); return { x: trail.TX[k] + (trail.TX[k + 1] - trail.TX[k]) * t, z: trail.TZ[k] + (trail.TZ[k + 1] - trail.TZ[k]) * t, k }; };
  let side = 1;
  for (let guard = 0; guard < 400; guard++) {
    acts.sort((a, b) => a.s - b.s);
    let gapAt = -1, prev = 0;
    for (const a of acts) { if (a.s - prev > maxGap) { gapAt = prev; break; } prev = a.s; }
    if (gapAt < 0 && trail.length - prev > maxGap) gapAt = prev;
    if (gapAt < 0) break;
    const sl = slides.find((q, i) => !usedSlides.has(i) && (() => { const r = trail.arc(q.x, q.z, 45); return r && r.s > gapAt + 15 && r.s <= gapAt + maxGap; })());
    if (sl) { usedSlides.add(slides.indexOf(sl)); add({ ...sl, reach: 45 }); continue; }
    const s = gapAt + maxGap * 0.85, p = pointAt(s), kk = Math.min(trail.TX.length - 1, p.k + 1);
    const tx = trail.TX[kk] - trail.TX[p.k], tz = trail.TZ[kk] - trail.TZ[p.k], tl = Math.hypot(tx, tz) || 1;
    let placed = false;
    for (const o of [2.4, 3.4, -2.4, -3.4, 4.5, -4.5]) { const x = p.x - tz / tl * o * side, z = p.z + tx / tl * o * side; if (waterAt(x, z).depth === 0) { const a = add({ kind: 'cairn', x, z, reach: 20 }); if (a) { a.s = s; placed = true; } break; } }
    if (!placed) acts.push({ kind: 'cairn-skip', x: p.x, z: p.z, s, off: 0 });
    side = -side;
  }
  acts.sort((a, b) => a.s - b.s);
  const real = acts.filter((a) => a.kind !== 'cairn-skip');
  let gap = 0, prev = 0, at = 0; for (const a of real) { if (a.s - prev > gap) { gap = a.s - prev; at = prev; } prev = a.s; }
  if (trail.length - prev > gap) { gap = trail.length - prev; at = prev; }
  return { list: real, maxGap: gap, maxGapAt: at, slides };
}

// ---------- chunked LOD terrain (quadtree, one pooled draw call, skirts against cracks) ----------
export class DemTerrain {
  constructor(world, quality, material) {
    this.w = world; this.s0 = world.s0; this.NL = world.NL; this.H = world.Hl;
    this.G = quality === 'high' ? 32 : 16;
    this.split = quality === 'high' ? 0.7 : 0.55;
    const cells = this.NL - 1; let K = 0; while (this.G * (1 << K) < cells) K++; this.K = K;
    this.SLOTS = quality === 'high' ? 180 : 120;
    const G = this.G, Vt = (G + 1) * (G + 1), V = Vt + 4 * (G + 1), I = G * G * 6 + 4 * G * 6;
    this.Vt = Vt; this.V = V; this.I = I;
    this.pos = new Float32Array(this.SLOTS * V * 3); this.nrm = new Float32Array(this.SLOTS * V * 3); this.var = new Float32Array(this.SLOTS * V);
    const idx = new Uint32Array(this.SLOTS * I);
    const base = [];
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const a = j * (G + 1) + i, b = a + 1, c = a + G + 1, d = c + 1; base.push(a, c, b, b, c, d); }
    // skirts: edge e (0 north z=0, 1 south, 2 west x=0, 3 east) with top vertex t(q) and bottom vertex Vt + e*(G+1) + q
    const top = (e, q) => e === 0 ? q : e === 1 ? G * (G + 1) + q : e === 2 ? q * (G + 1) : q * (G + 1) + G;
    for (let e = 0; e < 4; e++) for (let q = 0; q < G; q++) {
      const T0 = top(e, q), T1 = top(e, q + 1), B0 = Vt + e * (G + 1) + q, B1 = B0 + 1;
      if (e === 0 || e === 3) base.push(T0, T1, B0, T1, B1, B0); else base.push(T0, B0, T1, T1, B0, B1);
    }
    for (let s = 0; s < this.SLOTS; s++) for (let q = 0; q < I; q++) idx[s * I + q] = base[q] + s * V;
    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3); this.aNrm = new THREE.BufferAttribute(this.nrm, 3); this.aVar = new THREE.BufferAttribute(this.var, 1);
    for (const a of [this.aPos, this.aNrm, this.aVar]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos); geo.setAttribute('normal', this.aNrm); geo.setAttribute('aVar', this.aVar);
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(world.extent / 2, 0, world.extent / 2), world.extent * 2);
    geo.setDrawRange(0, 0);
    this.geo = geo;
    this.mesh = new THREE.Mesh(geo, material); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false;
    this.leaves = new Map(); this.order = []; // order[slot] = key
    this.noise = makeNoise(99);
    this.loads = 0; this.unloads = 0; this.maxLeaves = 0; this.updates = 0;
    this.last = { x: -1e9, z: -1e9 };
  }
  hAt(i, j) { const N = this.NL; return this.H[clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1)]; }
  update(px, pz, force = false) {
    if (!force && Math.hypot(px - this.last.x, pz - this.last.z) < 12) return false;
    this.last = { x: px, z: pz };
    const want = new Map(), s0 = this.s0, G = this.G, ext = (this.NL - 1) * s0;
    const visit = (k, ix, iz) => {
      const size = G * (1 << k) * s0, x0 = ix * size, z0 = iz * size;
      if (x0 >= ext || z0 >= ext) return;
      const dx = Math.max(x0 - px, 0, px - (x0 + size)), dz = Math.max(z0 - pz, 0, pz - (z0 + size));
      if (k > 0 && Math.hypot(dx, dz) < this.split * size) { for (let c = 0; c < 4; c++) visit(k - 1, ix * 2 + (c & 1), iz * 2 + (c >> 1)); return; }
      want.set(k + ':' + ix + ':' + iz, { k, ix, iz });
    };
    visit(this.K, 0, 0);
    let lo = Infinity, hi = -1;
    // unload leaves no longer wanted (compact: move the last slot into the hole)
    for (const [key, leaf] of [...this.leaves]) {
      if (want.has(key)) continue;
      const s = leaf.slot, last = this.order.length - 1;
      if (s !== last) { const mk = this.order[last], ml = this.leaves.get(mk); this.copySlot(last, s); ml.slot = s; this.order[s] = mk; lo = Math.min(lo, s); hi = Math.max(hi, s); }
      this.order.pop(); this.leaves.delete(key); this.unloads++;
    }
    for (const [key, nd] of want) {
      if (this.leaves.has(key)) continue;
      if (this.order.length >= this.SLOTS) break;
      const s = this.order.length; this.order.push(key);
      const leaf = { ...nd, slot: s }; this.build(leaf); this.leaves.set(key, leaf); this.loads++;
      lo = Math.min(lo, s); hi = Math.max(hi, s);
    }
    this.maxLeaves = Math.max(this.maxLeaves, this.order.length); this.updates++;
    this.geo.setDrawRange(0, this.order.length * this.I);
    if (hi >= 0) for (const [a, n] of [[this.aPos, 3], [this.aNrm, 3], [this.aVar, 1]]) { a.clearUpdateRanges(); a.addUpdateRange(lo * this.V * n, (hi - lo + 1) * this.V * n); a.needsUpdate = true; }
    return true;
  }
  copySlot(from, to) {
    const V = this.V;
    this.pos.copyWithin(to * V * 3, from * V * 3, (from + 1) * V * 3);
    this.nrm.copyWithin(to * V * 3, from * V * 3, (from + 1) * V * 3);
    this.var.copyWithin(to * V, from * V, (from + 1) * V);
  }
  build(leaf) {
    const { k, ix, iz, slot } = leaf, G = this.G, st = 1 << k, s0 = this.s0, N = this.NL;
    const i0 = ix * G * st, j0 = iz * G * st, V = this.V, P = this.pos, Nn = this.nrm, A = this.var, o = slot * V;
    const d = st * s0;
    for (let gz = 0; gz <= G; gz++) for (let gx = 0; gx <= G; gx++) {
      const i = Math.min(i0 + gx * st, N - 1), j = Math.min(j0 + gz * st, N - 1), v = o + gz * (G + 1) + gx;
      const x = i * s0, z = j * s0, h = this.hAt(i, j);
      P[v * 3] = x; P[v * 3 + 1] = h; P[v * 3 + 2] = z;
      const nx = -(this.hAt(i + st, j) - this.hAt(i - st, j)) / (2 * d), nz = -(this.hAt(i, j + st) - this.hAt(i, j - st)) / (2 * d), nl = Math.hypot(nx, 1, nz);
      Nn[v * 3] = nx / nl; Nn[v * 3 + 1] = 1 / nl; Nn[v * 3 + 2] = nz / nl;
      A[v] = this.noise.noise(x * 0.012, z * 0.044) * 0.6 + this.noise.noise(x * 0.002, z * 0.002) * 0.4;
    }
    // skirt depth: deeper than any finer neighbour can deviate from this leaf's straight edge segments
    // a neighbour may be finer (it follows the lattice) or up to three levels coarser (straight runs of 2-8x this step)
    let dev = 0;
    for (let e = 0; e < 4; e++) for (const S of [st, st * 2, st * 4, st * 8]) for (let q = 0; q < G * st; q++) {
      const ii = e === 0 || e === 1 ? i0 + q : e === 2 ? i0 : i0 + G * st, jj = e === 0 ? j0 : e === 1 ? j0 + G * st : j0 + q;
      const a = Math.floor(q / S) * S, t = (q - a) / S;
      const ha = e < 2 ? this.hAt(i0 + a, jj) : this.hAt(ii, j0 + a), hb = e < 2 ? this.hAt(i0 + a + S, jj) : this.hAt(ii, j0 + a + S);
      dev = Math.max(dev, Math.abs(this.hAt(ii, jj) - (ha + (hb - ha) * t)));
    }
    leaf.skirt = dev + 0.6 + 0.04 * d;
    const top = (e, q) => e === 0 ? q : e === 1 ? G * (G + 1) + q : e === 2 ? q * (G + 1) : q * (G + 1) + G;
    for (let e = 0; e < 4; e++) for (let q = 0; q <= G; q++) {
      const t = o + top(e, q), b = o + this.Vt + e * (G + 1) + q;
      P[b * 3] = P[t * 3]; P[b * 3 + 1] = P[t * 3 + 1] - leaf.skirt; P[b * 3 + 2] = P[t * 3 + 2];
      Nn[b * 3] = Nn[t * 3]; Nn[b * 3 + 1] = Nn[t * 3 + 1]; Nn[b * 3 + 2] = Nn[t * 3 + 2]; A[b] = A[t];
    }
  }
  // test helper: compare every shared edge between loaded leaves
  seamReport() {
    const G = this.G, list = [...this.leaves.values()];
    let sameMax = 0, mixedMax = 0, uncovered = 0, edges = 0, mixedEdges = 0;
    const edgeH = (L, e, x, z) => { // height of leaf L's edge e (straight segments between its vertices) at world point
      const st = 1 << L.k, d = st * this.s0, i0 = L.ix * G * st, j0 = L.iz * G * st;
      const u = e < 2 ? (x / this.s0 - i0) / st : (z / this.s0 - j0) / st, a = clamp(Math.floor(u), 0, G - 1), t = u - a;
      const ha = e < 2 ? this.hAt(i0 + a * st, e === 0 ? j0 : j0 + G * st) : this.hAt(e === 2 ? i0 : i0 + G * st, j0 + a * st);
      const hb = e < 2 ? this.hAt(i0 + (a + 1) * st, e === 0 ? j0 : j0 + G * st) : this.hAt(e === 2 ? i0 : i0 + G * st, j0 + (a + 1) * st);
      void d; return ha + (hb - ha) * t;
    };
    const rect = (L) => { const sz = G * (1 << L.k) * this.s0; return { x0: L.ix * sz, z0: L.iz * sz, x1: (L.ix + 1) * sz, z1: (L.iz + 1) * sz }; };
    const ext = (this.NL - 1) * this.s0;
    for (const A of list) for (const B of list) {
      if (A === B) continue; const a = rect(A), b = rect(B);
      // B east of A (shared vertical edge) or B south of A (shared horizontal edge)
      let pts = null, eA, eB;
      if (Math.abs(a.x1 - b.x0) < 1e-6 && a.z0 < b.z1 && b.z0 < a.z1) { const z0 = Math.max(a.z0, b.z0), z1 = Math.min(a.z1, b.z1, ext); pts = []; for (let z = z0; z <= z1 + 1e-6; z += this.s0) pts.push([a.x1, z]); eA = 3; eB = 2; }
      else if (Math.abs(a.z1 - b.z0) < 1e-6 && a.x0 < b.x1 && b.x0 < a.x1) { const x0 = Math.max(a.x0, b.x0), x1 = Math.min(a.x1, b.x1, ext); pts = []; for (let x = x0; x <= x1 + 1e-6; x += this.s0) pts.push([x, a.z1]); eA = 1; eB = 0; }
      if (!pts || a.x1 > ext + 1e-6 && eA === 3 || a.z1 > ext + 1e-6 && eA === 1) continue;
      edges++; if (A.k !== B.k) mixedEdges++;
      for (const [x, z] of pts) {
        const ha = edgeH(A, eA, x, z), hb = edgeH(B, eB, x, z), diff = Math.abs(ha - hb);
        if (A.k === B.k) sameMax = Math.max(sameMax, diff);
        else { mixedMax = Math.max(mixedMax, diff); const hi = ha > hb ? A : B; if (diff > hi.skirt + 1e-3) uncovered++; }
      }
    }
    return { leaves: list.length, edges, mixedEdges, sameMax, mixedMax, uncovered, levels: [...new Set(list.map((l) => l.k))].sort() };
  }
}

// ---------- water: one mesh for the stream ribbon, the falls and every pool ----------
export function buildDemWater(world) {
  const { SX, SZ, SS, L, n, HW } = world.stream;
  const pos = [], aux = [], riff = [], idx = [];
  let v = 0;
  // v0.10: the real falls is a thin thread down a dark wall (falls/clip-3 reference), not a full-width sheet;
  // white water over the boulders at each stepping-stone crossing
  const F = world.falls, stonesX = world.crossings.filter((c) => c.kind === 'stones');
  const riffAt = (x, z) => { let m = 0; for (const c of stonesX) { const d = Math.hypot(c.x - x, c.z - z); if (d < 16) m = Math.max(m, 1 - d / 16); } return m; };
  for (let k = 0; k < n; k++) {
    const thread = F && k >= F.kLip - 3 && k <= F.kBase + 1 ? 1 : 0, half = thread ? 1.9 : HW + 1.2;
    const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1), tx = SX[b] - SX[a], tz = SZ[b] - SZ[a], tl = Math.hypot(tx, tz) || 1;
    const nx = -tz / tl, nz = tx / tl, steep = clamp(((L[a] - L[b]) / Math.max(1, SS[b] - SS[a]) - 0.12) / 0.4, 0, 1);
    pos.push(SX[k] + nx * half, L[k] + 0.02, SZ[k] + nz * half, SX[k] - nx * half, L[k] + 0.02, SZ[k] - nz * half);
    aux.push(SS[k], -1, steep, SS[k], 1, steep);
    const rf = riffAt(SX[k], SZ[k]); riff.push(rf, rf);
    if (k > 0) idx.push(v - 2, v, v - 1, v - 1, v, v + 1);
    v += 2;
  }
  for (const p of world.pools) {
    const c = v, tag = p.kind === 'plunge' ? 7 : 0; pos.push(p.x, p.level + 0.03, p.z); aux.push(tag, 0, -1); riff.push(0); v++;
    const R = p.r + 1.4, NSEG = 28;
    for (let q = 0; q <= NSEG; q++) { const a = q / NSEG * Math.PI * 2; pos.push(p.x + Math.cos(a) * R, p.level + 0.03, p.z + Math.sin(a) * R); aux.push(tag, 1, -1); riff.push(0); v++; if (q > 0) idx.push(c, c + q + 1, c + q); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aux', new THREE.Float32BufferAttribute(aux, 3));
  geo.setAttribute('aRiff', new THREE.Float32BufferAttribute(riff, 1));
  geo.setIndex(idx); geo.computeBoundingSphere();
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFog: { value: new THREE.Color('#cdeef2') }, uFogD: { value: 0.00042 } },
    vertexShader: 'attribute vec3 aux; attribute float aRiff; varying vec3 vA; varying vec3 vW; varying float vR; void main(){ vA = aux; vR = aRiff; vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: 'uniform float uTime; uniform vec3 uFog; uniform float uFogD; varying vec3 vA; varying vec3 vW; varying float vR;\n' +
      'float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }\n' +
      'void main(){ vec3 deep = vec3(0.12,0.55,0.62), shal = vec3(0.36,0.80,0.80), foam = vec3(0.96,1.0,1.0);\n' +
      '  float edge = vA.z < 0.0 ? smoothstep(0.75, 1.0, vA.y) : smoothstep(0.55, 1.0, abs(vA.y));\n' +
      '  if (vA.z < 0.0 && vA.x > 5.0) { deep = vec3(0.09,0.34,0.29); shal = vec3(0.27,0.53,0.42); }\n' +
      '  vec3 col = mix(deep, shal, edge);\n' +
      '  float flow = vA.z < 0.0 ? 0.0 : vA.x;\n' +
      '  float sp = 0.6 + 6.0*max(vA.z, 0.0);\n' +
      '  float st = step(0.9, h21(vec2(floor((flow - uTime*sp)*0.7), floor((vA.y+1.0)*4.0))));\n' +
      '  col = mix(col, vec3(0.80,0.95,0.95), st*0.55*(1.0-max(vA.z,0.0)));\n' +
      '  float falls = max(vA.z, 0.0); float thr = step(0.3, h21(vec2(floor((vA.y+1.0)*5.0), floor((flow - uTime*12.0)*0.5))));\n' +
      '  col = mix(col, mix(vec3(0.62,0.70,0.70), foam, 0.45 + 0.55*thr), smoothstep(0.05, 0.4, falls));\n' +
      '  float wst = step(0.45, h21(vec2(floor((flow - uTime*2.4)*0.55), floor((vA.y+1.0)*11.0))));\n' +
      '  col = mix(col, foam, clamp(vR*1.6, 0.0, 1.0)*(0.35 + 0.5*wst));\n' +
      '  col = mix(col, foam, smoothstep(0.88, 1.0, abs(vA.y))*0.6*step(0.0, vA.z));\n' +
      '  float d = length(vW - cameraPosition); float f = 1.0 - exp(-pow(uFogD*d, 2.0)); col = mix(col, uFog, clamp(f,0.0,1.0));\n' +
      '  gl_FragColor = vec4(col, 1.0); }',
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.matrixAutoUpdate = false;
  return { mesh, tris: idx.length / 3 };
}

// ---------- trails: dirt ribbons draped on the ground ----------
export function buildTrailRibbon(world, every = 1) {
  const pos = [], idx = []; let v = 0;
  for (const t of world.trails) {
    const W = /Hanakap/i.test(t.name) ? 1.0 : 0.8, pts = t.pts.filter((p, i) => i % every === 0 || i === t.pts.length - 1);
    for (let k = 0; k < pts.length; k++) {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], tx = b[0] - a[0], tz = b[1] - a[1], tl = Math.hypot(tx, tz) || 1;
      const nx = -tz / tl * W, nz = tx / tl * W, [x, z] = pts[k];
      pos.push(x + nx, world.ground(x + nx, z + nz) + 0.09, z + nz, x - nx, world.ground(x - nx, z - nz) + 0.09, z - nz);
      if (k > 0) idx.push(v - 2, v, v - 1, v - 1, v, v + 1);
      v += 2;
    }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeBoundingSphere();
  const mat = new THREE.MeshBasicMaterial({ color: '#c79a62', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, fog: true });
  const mesh = new THREE.Mesh(geo, mat); mesh.matrixAutoUpdate = false;
  return { mesh, tris: idx.length / 3 };
}

// ---------- props: NPC placeholder figures + slide-slope signs, merged into one toon mesh + one outline ----------
export function buildProps(world, acts, gradientMap) {
  const parts = [];
  const C = (c) => new THREE.Color(c);
  const put = (geo, color, x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
    g.applyMatrix4(m); parts.push({ g, color: C(color) });
  };
  const local = (ox, oz, face) => (dx, dz) => [ox + Math.cos(face) * dx + Math.sin(face) * dz, oz - Math.sin(face) * dx + Math.cos(face) * dz];
  for (const a of acts) {
    const y0 = world.ground(a.x, a.z);
    if (a.kind === 'uncle') {
      const f = a.face, L = local(a.x, a.z, f);
      let [x, z] = L(0, 0);
      put(new THREE.BoxGeometry(0.9, 0.35, 0.6), '#8a5a3a', x, y0 + 0.17, z, f);                  // cooler box seat
      put(new THREE.CylinderGeometry(0.24, 0.3, 0.75, 8), '#3f7fbf', x, y0 + 0.72, z, f);           // aloha shirt
      put(new THREE.SphereGeometry(0.2, 10, 8), '#a8714f', x, y0 + 1.25, z, f);                     // head
      put(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 14), '#e8d28a', x, y0 + 1.4, z, f);          // straw hat brim
      put(new THREE.ConeGeometry(0.2, 0.22, 10), '#e8d28a', x, y0 + 1.52, z, f);
      [x, z] = L(0.12, 0.25); put(new THREE.BoxGeometry(0.22, 0.2, 0.55), '#2d3f55', x, y0 + 0.4, z, f); // legs
      [x, z] = L(0.15, 1.6); put(new THREE.CylinderGeometry(0.025, 0.035, 3.6, 5), '#3a2b1f', x, y0 + 1.6, z, f, 1.0); // fishing pole over the water
      [x, z] = L(0.15, 3.05); put(new THREE.CylinderGeometry(0.008, 0.008, 1.9, 3), '#f4f4f4', x, y0 + 1.6, z, f);     // line
      [x, z] = L(0.15, 3.05); put(new THREE.SphereGeometry(0.07, 6, 5), '#e2413b', x, y0 + 0.6, z, f);                 // bobber
    } else if (a.kind === 'aunty') {
      const f = a.face, L = local(a.x, a.z, f);
      let [x, z] = L(1.1, 0.6);
      put(new THREE.BoxGeometry(1.8, 0.08, 0.9), '#b07a4a', x, y0 + 0.78, z, f);                   // folding table
      for (const [dx, dz] of [[-0.8, -0.38], [0.8, -0.38], [-0.8, 0.38], [0.8, 0.38]]) { const [lx, lz] = L(1.1 + dx, 0.6 + dz); put(new THREE.CylinderGeometry(0.03, 0.03, 0.78, 5), '#6b4a30', lx, y0 + 0.39, lz, f); }
      for (const [dx, c] of [[-0.5, '#f2f2f2'], [0, '#e8a33a'], [0.5, '#d9534f']]) { const [lx, lz] = L(1.1 + dx, 0.6); put(new THREE.CylinderGeometry(0.2, 0.16, 0.1, 12), c, lx, y0 + 0.88, lz, f); } // dishes
      [x, z] = L(0, 0);
      put(new THREE.ConeGeometry(0.42, 1.1, 12), '#d9467a', x, y0 + 0.55, z, f);                    // muʻumuʻu
      put(new THREE.SphereGeometry(0.2, 10, 8), '#a8714f', x, y0 + 1.25, z, f);
      put(new THREE.SphereGeometry(0.13, 8, 6), '#2a2220', x, y0 + 1.42, z - 0.0, f);               // hair bun
      put(new THREE.SphereGeometry(0.07, 6, 5), '#ffd84a', x + 0.15, y0 + 1.32, z, f);              // flower
      [x, z] = L(2.6, 1.4); put(new THREE.CylinderGeometry(1.6, 1.6, 0.05, 14), '#3b8fd1', x, y0 + 2.3, z, f); // shade umbrella
      put(new THREE.CylinderGeometry(0.03, 0.03, 2.3, 5), '#d8d8d8', x, y0 + 1.15, z, f);
    } else if (a.kind === 'slide') {
      const f = Math.atan2(a.dir.x, a.dir.z);
      put(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 6), '#6b4a30', a.x, y0 + 0.65, a.z, f);
      put(new THREE.ConeGeometry(0.32, 0.5, 3), '#ffd24a', a.x, y0 + 1.35, a.z, f, Math.PI / 2);   // arrow pointing down-slope
    }
  }
  if (!parts.length) return { group: new THREE.Group(), tris: 0 };
  let nv = 0; for (const p of parts) nv += p.g.attributes.position.count;
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), Cc = new Float32Array(nv * 3); let o = 0;
  for (const p of parts) {
    const g = p.g; if (!g.attributes.normal) g.computeVertexNormals();
    P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3);
    for (let i = 0; i < g.attributes.position.count; i++) { Cc[(o + i) * 3] = p.color.r; Cc[(o + i) * 3 + 1] = p.color.g; Cc[(o + i) * 3 + 2] = p.color.b; }
    o += g.attributes.position.count;
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
  const hull = new THREE.BufferGeometry(); const HP = new Float32Array(P.length); for (let i = 0; i < nv; i++) for (let c = 0; c < 3; c++) HP[i * 3 + c] = P[i * 3 + c] + N[i * 3 + c] * 0.035;
  hull.setAttribute('position', new THREE.BufferAttribute(HP, 3));
  const group = new THREE.Group();
  group.add(new THREE.Mesh(hull, new THREE.MeshBasicMaterial({ color: 0x173b33, side: THREE.BackSide })));
  group.add(new THREE.Mesh(geo, new THREE.MeshToonMaterial({ vertexColors: true, gradientMap })));
  return { group, tris: nv / 3 * 2 };
}
