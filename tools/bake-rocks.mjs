// Bakes real lidar bumps near the stream into data/dem/rock-relief.json (run once: node tools/bake-rocks.mjs)
// local relief = 1 m DEM minus a ~12 m Gaussian blur (sigma 6 m); keep local maxima > 0.45 m within 45 m of the stream
import { readFileSync, writeFileSync } from 'fs';
import { decodePNG } from '../src/png16.js';
const dir = new URL('../data/dem/', import.meta.url);
const meta = JSON.parse(readFileSync(new URL('heightmap.json', dir)));
const F = JSON.parse(readFileSync(new URL('features.json', dir))).features;
const png = await decodePNG(readFileSync(new URL('heightmap-16bit.png', dir)));
const W = png.width, H = png.height, mpp = meta.metres_per_pixel, enc = meta.encoding || {}, sc = enc.scale_m_per_unit ?? 0.02, off = enc.offset_m ?? -40;
const E = new Float32Array(W * H); for (let i = 0; i < E.length; i++) E[i] = png.data[i] * sc + off;
// band mask: within 45 m of any stream polyline
const BAND = 45, mask = new Uint8Array(W * H);
for (const s of F.stream) { const P = s.points_xz; for (let q = 0; q < P.length - 1; q++) { const [x0, z0] = P[q], [x1, z1] = P[q + 1], L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / 2);
  for (let t = 0; t <= n; t++) { const x = (x0 + (x1 - x0) * t / n) / mpp, z = (z0 + (z1 - z0) * t / n) / mpp, R = BAND / mpp;
    for (let j = Math.max(0, Math.floor(z - R)); j <= Math.min(H - 1, Math.ceil(z + R)); j++) for (let i = Math.max(0, Math.floor(x - R)); i <= Math.min(W - 1, Math.ceil(x + R)); i++) if ((i - x) ** 2 + (j - z) ** 2 < R * R) mask[j * W + i] = 1; } } }
let i0 = W, i1 = 0, j0 = H, j1 = 0; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (mask[j * W + i]) { i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); }
const SIG = 6 / mpp, KR = Math.ceil(SIG * 3), K = new Float32Array(2 * KR + 1); let ks = 0; for (let q = -KR; q <= KR; q++) { K[q + KR] = Math.exp(-q * q / (2 * SIG * SIG)); ks += K[q + KR]; } for (let q = 0; q < K.length; q++) K[q] /= ks;
const bw = i1 - i0 + 1 + 2 * KR, bh = j1 - j0 + 1 + 2 * KR, ox = i0 - KR, oz = j0 - KR;
const at = (i, j) => E[Math.min(H - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))];
const T = new Float32Array(bw * bh), B = new Float32Array(bw * bh);
for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) { let s = 0; for (let q = -KR; q <= KR; q++) s += K[q + KR] * at(ox + i + q, oz + j); T[j * bw + i] = s; }
for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) { let s = 0; for (let q = -KR; q <= KR; q++) s += K[q + KR] * T[Math.min(bh - 1, Math.max(0, j + q)) * bw + i]; B[j * bw + i] = s; }
const rel = (i, j) => at(i, j) - B[(j - oz) * bw + (i - ox)];
const out = []; const NR = 3;
for (let j = Math.max(j0, NR); j <= Math.min(j1, H - 1 - NR); j++) for (let i = Math.max(i0, NR); i <= Math.min(i1, W - 1 - NR); i++) {
  if (!mask[j * W + i]) continue; const r = rel(i, j); if (r < 0.45 || r > 6) continue; let top = true;
  for (let b = -NR; b <= NR && top; b++) for (let a = -NR; a <= NR; a++) if ((a || b) && rel(i + a, j + b) > r) { top = false; break; }
  if (!top) continue;
  let w = 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { let d = 1; while (d < 8 && rel(i + dx * d, j + dz * d) > r * 0.5) d++; w += d; }
  out.push([+((i + 0.5) * mpp).toFixed(1), +((j + 0.5) * mpp).toFixed(1), +r.toFixed(2), +(w / 4 * mpp).toFixed(1)]);
}
out.sort((a, b) => b[2] - a[2]); const keep = out.slice(0, 2500);
writeFileSync(new URL('rock-relief.json', dir), JSON.stringify({ note: 'local maxima of (1 m DEM - Gaussian blur sigma 6 m) within 45 m of the stream: [x, z, relief m, half-width m]', n: keep.length, bumps: keep }));
console.log('band', bw, 'x', bh, 'maxima', out.length, 'kept', keep.length, 'top', keep.slice(0, 3), 'median relief', keep[Math.floor(keep.length / 2)]);
