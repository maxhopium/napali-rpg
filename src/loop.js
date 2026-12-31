import * as THREE from 'three';
import { buildAmuletGeometry, amuletMaterial } from './amulet.js';
// v0.7 gameplay loop: RUN timed stretches between real trail checkpoints, COLLECT food + currency,
// BANK results with stars, SPEND at the beach camp (upgrade ladder + gear), UNLOCK the next stretch,
// plus a daily seeded run with a shareable emoji result. Everything is code-built; progress lives in localStorage.

export const LOOP_KEY = 'napali-rpg:loop';
export const LOOP_V = 2;
export const ITEMS = {
  apple: { label: 'mountain apple', emoji: '🍎', color: '#d2304a', food: 25 },
  guava: { label: 'guava', emoji: '🍈', color: '#f0c93e', food: 20 },
  stone: { label: 'river stone', emoji: '🪨', color: '#8b97a3' },
  kukui: { label: 'kukui nut', emoji: '🌰', color: '#6b4a2e' },
  shell: { label: 'shell', emoji: '🐚', color: '#f7d9c6' },
  amulet: { label: 'amulet', emoji: '✨', color: '#c9a646', value: 1, rareValue: 5 },
};
export const CURRENCY = ['amulet', 'stone', 'kukui', 'shell'];
export const CAMP = [
  { id: 'tarp', name: 'Tarp', cost: { amulet: 5 } },
  { id: 'shack', name: 'Shack', cost: { amulet: 12, stone: 4 } },
  { id: 'lanai', name: 'Lanai', cost: { amulet: 22, kukui: 6 } },
  { id: 'estate', name: 'Valley estate', cost: { amulet: 40, shell: 6 } },
];
export const GEAR = {
  slippers: { name: 'Better slippers', desc: '+30% stamina, 25% less drain', cost: { amulet: 4 } },
  rope: { name: 'Rope coil', desc: 'grab a rope from 2 m farther', cost: { amulet: 5, stone: 2 } },
  mask: { name: 'Dive mask', desc: 'swim 60% faster', cost: { amulet: 6, shell: 2 } },
};
export const CP_NAMES = ['Beach', 'Valley trail', 'Stream crossing', 'Swing grove', 'Mid-valley lookout', 'Falls'];
export const NS = CP_NAMES.length - 1; // stretches
// stretch k needs the previous stretch banked, this many stars in total, and this camp level
export const UNLOCK = [{ stars: 0, camp: 0 }, { stars: 1, camp: 0 }, { stars: 3, camp: 1 }, { stars: 5, camp: 1 }, { stars: 8, camp: 2 }];
export const MODS = [
  { id: 'swings', name: 'Rope swings only', emoji: '🪢', goal: 'combo counts rope swings only' },
  { id: 'nosprint', name: 'No sprint', emoji: '🚶', goal: 'sprint is off' },
  { id: 'guava10', name: 'Collect 10 guava', emoji: '🍈', goal: 'pick 10 guava on the way' },
];

export function gearEffects(g = {}) {
  return { staminaMax: g.slippers ? 130 : 100, drainMul: g.slippers ? 0.75 : 1, grabR: g.rope ? 5.2 : 3.2, swimMul: g.mask ? 1.6 : 1 };
}
// 1 star for finishing, +1 inside 130% of par, +1 inside par with a ×3 combo
export function computeStars(time, combo, par) { let s = 1; if (time <= par * 1.3) s++; if (time <= par && combo >= 3) s++; return s; }
export const totalStars = (save) => Object.values(save.best).reduce((a, b) => a + (b ? b.stars : 0), 0);
export function isUnlocked(save, k) {
  if (k <= 0) return true;
  return !!save.best[k - 1] && totalStars(save) >= UNLOCK[k].stars && save.camp >= UNLOCK[k].camp;
}
export function lockReason(save, k) {
  if (isUnlocked(save, k)) return '';
  const u = UNLOCK[k], need = [];
  if (!save.best[k - 1]) need.push('finish ' + CP_NAMES[k - 1] + ' → ' + CP_NAMES[k]);
  if (totalStars(save) < u.stars) need.push(u.stars + '★ total');
  if (save.camp < u.camp) need.push('camp: ' + CAMP[u.camp - 1].name);
  return need.join(' · ');
}
export const canAfford = (items, cost) => Object.entries(cost).every(([k, n]) => (items[k] || 0) >= n);
export const costText = (cost) => Object.entries(cost).map(([k, n]) => n + ' ' + ITEMS[k].emoji).join(' ');

export function hstDate(d = new Date()) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Honolulu', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const v = (t) => p.find((x) => x.type === t).value; return v('year') + '-' + v('month') + '-' + v('day');
}
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function dailyFor(date, nStretch = NS) { const h = hashStr('napali-daily:' + date); return { date, seed: h, stretch: h % nStretch, mod: MODS[(h >>> 8) % MODS.length].id }; }
export const fmtTime = (t) => Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0');
export function shareText(d, res) {
  const mod = MODS.find((m) => m.id === d.mod), stars = '⭐'.repeat(res.stars) + '☆'.repeat(3 - res.stars);
  const loot = Object.entries(res.items).filter(([, n]) => n > 0).map(([k, n]) => ITEMS[k].emoji.repeat(Math.min(n, 5))).join('');
  return ['Daily Nāpali Run ' + d.date, CP_NAMES[d.stretch] + ' → ' + CP_NAMES[d.stretch + 1], mod.emoji + ' ' + mod.name + ' ' + (res.goal ? '✅' : '❌'),
    '⏱ ' + fmtTime(res.time) + '  🔗 ×' + res.combo + '  ' + stars, loot || '🌿'].join('\n');
}
// anti-shortcut guards: no run can beat the fastest the hero can physically move (sprint 3.8 m/s; MAX_V leaves margin for rope-swing
// flings and slides), and every stretch has ordered, invisible midpoint markers that must be passed in turn
export const MAX_V = 6.5, MARK_R = 16;
export const minTime = (len) => len / MAX_V;
// v0.12 hog rider: any run where you ride a hog is a "hog run". It goes on its own board (save.hogBest), never toward foot
// bests, stars, unlocks or the daily, and it has its own floor: len / HOG_MAX_V (9 m/s = 7.2 m/s charge + downhill margin)
export const HOG_MAX_V = 9.0, POUCH_MAX = 5;
export const minTimeHog = (len) => len / HOG_MAX_V;
export function defaultSave() { return { v: LOOP_V, items: { amulet: 0, stone: 0, kukui: 0, shell: 0 }, camp: 0, gear: {}, best: {}, daily: {}, runs: 0, hogBest: {}, pouch: { guava: 0, apple: 0 } }; }
export function migrate(raw) {
  const s = defaultSave(); if (!raw || typeof raw !== 'object') return s;
  if (!raw.v) raw = { v: 1, items: raw.items || {}, camp: raw.camp || 0, gear: raw.gear || {}, best: raw.best || {}, daily: {}, runs: 0 }; // pre-versioned shape
  return { ...s, ...raw, v: LOOP_V, items: { ...s.items, ...(raw.items || {}) }, hogBest: { ...(raw.hogBest || {}) }, pouch: { ...s.pouch, ...(raw.pouch || {}) } };
}
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------- merged vertex-coloured toon parts ----------
function merge(parts, gradientMap) {
  let nv = 0; for (const p of parts) nv += p.g.attributes.position.count;
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3); let o = 0;
  for (const p of parts) { const g = p.g; P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3);
    for (let i = 0; i < g.attributes.position.count; i++) { C[(o + i) * 3] = p.c.r; C[(o + i) * 3 + 1] = p.c.g; C[(o + i) * 3 + 2] = p.c.b; } o += g.attributes.position.count; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
  geo.computeBoundingSphere();
  const m = new THREE.Mesh(geo, new THREE.MeshToonMaterial({ vertexColors: true, gradientMap })); m.userData.tris = nv / 3; return m;
}
function part(parts, geo, color, x, y, z, ry = 0, rx = 0, rz = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo; g.computeVertexNormals();
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1)));
  parts.push({ g, c: new THREE.Color(color) });
}

export class LoopGame {
  constructor(o) {
    Object.assign(this, o); // scene, grad, demW, ground, waterAt, swingSites, player, combo, swings, sfx, emit, teleport, spawnIdx, quality
    const t = this.demW.trail, N = t.TX.length;
    this.T = t;
    const near = (x, z) => { let b = 0, bd = Infinity; for (let k = 0; k < N; k++) { const d = (t.TX[k] - x) ** 2 + (t.TZ[k] - z) ** 2; if (d < bd) { bd = d; b = k; } } return b; };
    this.nearIdx = near;
    // checkpoints at the real trail features nearest their names
    const c0 = Math.max(2, this.spawnIdx);
    const cross = this.demW.crossings.map((c) => near(c.x, c.z)).filter((k) => k > c0 + 15).sort((a, b) => a - b)[0];
    const grove = this.swingSites.map((s) => near(s.grabAt.x, s.grabAt.z)).filter((k) => k > (cross || c0) + 15).sort((a, b) => a - b)[0];
    const cEnd = N - 3;
    const kc = cross || Math.round(c0 + (cEnd - c0) * 0.3);
    let ks = [c0, Math.round((c0 + kc) / 2), kc, grove || Math.round(c0 + (cEnd - c0) * 0.55)];   // 'Valley trail' splits the long first climb so every stretch is a 2-5 minute run
    ks.push(Math.round((ks[3] + cEnd) / 2)); ks.push(cEnd);
    for (let i = 1; i < ks.length; i++) if (ks[i] <= ks[i - 1] + 10) ks[i] = Math.min(N - 1, ks[i - 1] + 10);
    this.cps = ks.map((k, i) => { const a = Math.max(0, k - 2), b = Math.min(N - 1, k + 2), tx = t.TX[b] - t.TX[a], tz = t.TZ[b] - t.TZ[a], l = Math.hypot(tx, tz) || 1;
      return { i, k, name: CP_NAMES[i], x: t.TX[k], z: t.TZ[k], tx: tx / l, tz: tz / l }; });
    this.stretches = Array.from({ length: NS }, (_, i) => i).map((i) => { const a = this.cps[i], b = this.cps[i + 1], len = t.TS[b.k] - t.TS[a.k];
      const marks = [0.25, 0.5, 0.75].map((f) => { const k = Math.round(a.k + (b.k - a.k) * f); return { k, x: t.TX[k], z: t.TZ[k] }; });
      return { i, from: a, to: b, len, par: Math.round(len / 3.5 + 6) /* v0.13.1: was len / 2.4 + 6; longer sprints make ~3.4 m/s sustainable, so par follows the faster best case */, minTime: minTime(len), hogMinTime: minTimeHog(len), marks }; });
    // save
    this.save = this.load(); this.cleaned = this.sanitize();
    this.run = null; this.armed = -1; this.nearGate = -1; this.card = null; this.daily = dailyFor(hstDate(), NS); this.dailyArmed = false; this.lastResult = null;
    this.fall = { on: false, drop: 0, prevY: 0 }; this.gullies = 0;
    this.buildGates(); this.buildPickups(); this.camp = this.findCamp(); this.buildCamp(); this.applyGear();
  }
  load() { try { return migrate(JSON.parse(localStorage.getItem(LOOP_KEY) || 'null')); } catch (e) { return defaultSave(); } }
  // drop saved bests (and daily results) that no real run could have set: faster than the stretch's minimum plausible time
  sanitize() {
    let n = 0; const S = this.save;
    for (const k of Object.keys(S.best)) { const st = this.stretches[+k], b = S.best[k]; if (!st || !b || !(b.time >= st.minTime)) { delete S.best[k]; n++; } }
    for (const k of Object.keys(S.hogBest)) { const st = this.stretches[+k], b = S.hogBest[k]; if (!st || !b || !(b.time >= st.hogMinTime)) { delete S.hogBest[k]; n++; } }
    for (const d of Object.keys(S.daily)) { const st = this.stretches[dailyFor(d, NS).stretch], b = S.daily[d]; if (!b || !(b.time >= st.minTime)) { delete S.daily[d]; n++; } }
    if (n) this.persist(); return n;
  }
  persist() { try { localStorage.setItem(LOOP_KEY, JSON.stringify(this.save)); } catch (e) { /* storage blocked */ } }
  get eff() { return gearEffects(this.save.gear); }
  applyGear() { const e = this.eff; this.player.gear = e; this.swings.grabR = e.grabR; if (this.onGear) this.onGear(e); }
  get noSprint() { return !!(this.run && this.run.daily && this.daily.mod === 'nosprint'); }

  // ---------- gates + the locked Hanakoa sign: one merged mesh ----------
  buildGates() {
    const parts = [], g = this.ground;
    for (const c of this.cps) {
      const px = -c.tz, pz = c.tx, ry = Math.atan2(c.tx, c.tz);
      for (const s of [-1, 1]) { const x = c.x + px * 2.3 * s, z = c.z + pz * 2.3 * s; part(parts, new THREE.CylinderGeometry(0.09, 0.11, 3.0, 6), '#6b4a30', x, g(x, z) + 1.5, z); }
      const y = Math.max(g(c.x + px * 2.3, c.z + pz * 2.3), g(c.x - px * 2.3, c.z - pz * 2.3)) + 2.75;
      part(parts, new THREE.BoxGeometry(4.9, 0.5, 0.06), c.i === 0 ? '#f28c28' : c.i === NS ? '#e2413b' : '#1aa6a0', c.x, y, c.z, ry + Math.PI / 2);
    }
    // Hanakoa: the trail goes on past the falls, but not yet
    const e = this.cps[NS], hx = e.x + e.tx * 6 - e.tz * 2.5, hz = e.z + e.tz * 6 + e.tx * 2.5;
    part(parts, new THREE.CylinderGeometry(0.07, 0.08, 1.8, 6), '#5a3d28', hx, g(hx, hz) + 0.9, hz);
    part(parts, new THREE.BoxGeometry(1.4, 0.45, 0.06), '#b8322c', hx, g(hx, hz) + 1.65, hz, Math.atan2(e.tx, e.tz));
    this.hanakoa = { x: hx, z: hz };
    this.gates = merge(parts, this.grad); this.gates.name = 'loop-gates'; this.scene.add(this.gates);
  }
  // ---------- pickups: one instanced mesh ----------
  buildPickups() {
    const t = this.T, items = [];
    const ok = (x, z) => this.waterAt(x, z).depth < 0.2;
    for (const s of this.stretches) {
      const r = rng(1000 + s.i);
      for (let k = s.from.k + 6; k < s.to.k - 4; k += 7 + Math.floor(r() * 5)) {
        const u = r(), kind = u < 0.42 ? 'amulet' : u < 0.57 ? 'stone' : u < 0.72 ? 'kukui' : u < 0.86 ? 'apple' : 'guava';
        const a = Math.max(0, k - 1), b = Math.min(t.TX.length - 1, k + 1), tx = t.TX[b] - t.TX[a], tz = t.TZ[b] - t.TZ[a], l = Math.hypot(tx, tz) || 1;
        const side = r() < 0.5 ? -1 : 1, off = ITEMS[kind].food ? 2.4 + r() * 1.2 : (r() - 0.5) * 1.6;   // food sits just off the line
        const x = t.TX[k] - tz / l * off * side, z = t.TZ[k] + tx / l * off * side;
        if (ok(x, z)) items.push({ kind, x, z, s: s.i });
      }
    }
    // shells on the beach sand around the first gate
    const b = this.cps[0], r = rng(77);
    for (let n = 0, tries = 0; n < 9 && tries < 400; tries++) { const a = r() * 6.283, d = 6 + r() * 30, x = b.x + Math.cos(a) * d, z = b.z + Math.sin(a) * d, h = this.ground(x, z);
      if (h > 0.3 && h < 4 && ok(x, z)) { items.push({ kind: 'shell', x, z, s: 0 }); n++; } }
    // rare finds off the line: behind the falls, and at the far end of a swing arc
    const F = this.demW.falls; if (F && F.base) { const lx = F.lip.x - F.base.x, lz = F.lip.z - F.base.z, l = Math.hypot(lx, lz) || 1;
      for (let d = 6; d < 30; d += 2) { const x = F.base.x + lx / l * d, z = F.base.z + lz / l * d; if (ok(x, z)) { items.push({ kind: 'amulet', x, z, s: NS - 1, rare: 'behind the falls' }); break; } } }
    const sw = this.swingSites[0]; if (sw && sw.u) { for (let d = sw.D ? sw.D * 2 + 4 : 16; d < 40; d += 2) { const x = sw.grabAt.x + sw.u.x * d, z = sw.grabAt.z + sw.u.z * d; if (ok(x, z)) { const k = this.nearIdx(x, z); const st = this.stretches.find((q) => k >= q.from.k && k < q.to.k); items.push({ kind: 'amulet', x, z, s: st ? st.i : 1, rare: 'end of the swing arc' }); break; } } }
    // one rare per stretch well off the line, up the bank
    for (const st of this.stretches) { const rr = rng(500 + st.i), k = Math.round(st.from.k + (st.to.k - st.from.k) * (0.35 + rr() * 0.3)), a = Math.max(0, k - 1), b2 = Math.min(t.TX.length - 1, k + 1), tx = t.TX[b2] - t.TX[a], tz = t.TZ[b2] - t.TZ[a], l = Math.hypot(tx, tz) || 1;
      for (const sd of [1, -1]) { const x = t.TX[k] - tz / l * 14 * sd, z = t.TZ[k] + tx / l * 14 * sd; if (ok(x, z) && Math.abs(this.ground(x, z) - this.ground(t.TX[k], t.TZ[k])) < 9) { items.push({ kind: 'amulet', x, z, s: st.i, rare: 'off the line' }); break; } } }
    // daily guava (only live during the 10-guava daily)
    const ds = this.stretches[dailyFor(hstDate(), NS).stretch], rd = rng(this.daily ? this.daily.seed : 5);
    for (let n = 0; n < 12; n++) { const k = Math.round(ds.from.k + 4 + (ds.to.k - ds.from.k - 8) * (n + rd()) / 12), x = t.TX[k] + (rd() - 0.5) * 6, z = t.TZ[k] + (rd() - 0.5) * 6; if (ok(x, z)) items.push({ kind: 'guava', x, z, s: ds.i, dailyOnly: true }); }
    for (const it of items) { it.y = this.ground(it.x, it.z) + (it.kind === 'amulet' ? (it.rare ? 1.0 : 0.75) : 0.55); it.got = !!it.dailyOnly; it.ph = (it.x * 0.37 + it.z * 0.11) % 6.28; }
    this.items = items;
    const geo = new THREE.IcosahedronGeometry(0.24, 0);
    this.pick = new THREE.InstancedMesh(geo, new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: this.grad }), items.length);
    this.pick.name = 'loop-pickups'; this.pick.frustumCulled = false; this.pick.count = 0; this.scene.add(this.pick);
    // amulets: one instanced mesh for the common brooch, one for the rare variant (gold wing, jade + ruby eyes)
    const nA = items.filter((i) => i.kind === 'amulet' && !i.rare).length + 4, nR = items.filter((i) => i.rare).length + 2;
    this.amGeo = [buildAmuletGeometry(false), buildAmuletGeometry(true)];
    this.am = [new THREE.InstancedMesh(this.amGeo[0], amuletMaterial(this.grad), nA), new THREE.InstancedMesh(this.amGeo[1], amuletMaterial(this.grad), nR)];
    this.am.forEach((m, i) => { m.name = i ? 'loop-amulets-rare' : 'loop-amulets'; m.frustumCulled = false; m.count = 0; this.scene.add(m); });
    this.popping = [];
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3(); this._e = new THREE.Euler(); this._c = new THREE.Color();
  }
  respawn(si, daily) { for (const it of this.items) if (it.s === si) it.got = it.dailyOnly ? !(daily && this.daily.mod === 'guava10') : false; }
  // ---------- camp on the beach ----------
  findCamp() {
    const b = this.cps[0], px = -b.tz, pz = b.tx;
    for (const d of [9, 12, 7, 15, 5]) for (const s of [1, -1]) { const x = b.x + px * d * s - b.tx * 4, z = b.z + pz * d * s - b.tz * 4, h = this.ground(x, z); if (h > 0.6 && this.waterAt(x, z).depth === 0) return { x, z, face: Math.atan2(-px * s, -pz * s) }; }
    return { x: b.x + px * 8, z: b.z + pz * 8, face: 0 };
  }
  buildCamp() {
    if (this.campMesh) { this.scene.remove(this.campMesh); this.campMesh.geometry.dispose(); }
    const parts = [], c = this.camp, y0 = this.ground(c.x, c.z), L = this.save.camp, f = c.face;
    const P = (dx, dz) => [c.x + Math.cos(f) * dx + Math.sin(f) * dz, c.z - Math.sin(f) * dx + Math.cos(f) * dz];
    // fire ring + log seat, always
    for (let a = 0; a < 6; a++) { const [x, z] = P(Math.cos(a) * 0.55 + 2.2, Math.sin(a) * 0.55 + 1.5); part(parts, new THREE.IcosahedronGeometry(0.16, 0), '#7d7f86', x, y0 + 0.08, z); }
    { const [x, z] = P(2.2, 1.5); part(parts, new THREE.ConeGeometry(0.22, 0.45, 5), '#ff9a3c', x, y0 + 0.25, z); }
    { const [x, z] = P(2.2, 0.2); part(parts, new THREE.CylinderGeometry(0.16, 0.16, 1.3, 6), '#7a5233', x, y0 + 0.16, z, f, 0, Math.PI / 2); }
    if (L === 1) { for (const [dx, dz, h] of [[-1.2, -1, 1.7], [1.2, -1, 1.7], [-1.2, 1, 0.9], [1.2, 1, 0.9]]) { const [x, z] = P(dx, dz); part(parts, new THREE.CylinderGeometry(0.05, 0.05, h, 5), '#6b4a30', x, y0 + h / 2, z); }
      const [x, z] = P(0, 0); part(parts, new THREE.BoxGeometry(2.6, 0.04, 2.3), '#2f7fd0', x, y0 + 1.3, z, f, 0.35); }
    if (L >= 2) { const [x, z] = P(0, 0), W = L >= 4 ? 4.2 : 3; part(parts, new THREE.BoxGeometry(W, 2.0, 2.6), L >= 4 ? '#e9dcc0' : '#a87a4c', x, y0 + 1.0 + (L >= 3 ? 0.4 : 0), z, f);
      part(parts, new THREE.ConeGeometry(W * 0.78, 1.2, 4), L >= 4 ? '#3f6f52' : '#8a6a3a', x, y0 + 2.6 + (L >= 3 ? 0.4 : 0), z, f + Math.PI / 4);
      const [dx, dz] = P(0, 1.31); part(parts, new THREE.BoxGeometry(0.8, 1.3, 0.05), '#5a3d28', dx, y0 + 0.65 + (L >= 3 ? 0.4 : 0), dz, f); }
    if (L >= 3) { const [x, z] = P(0, 2.4); part(parts, new THREE.BoxGeometry(L >= 4 ? 5 : 3.6, 0.15, 2.0), '#b88a58', x, y0 + 0.35, z, f);
      for (const s of [-1, 1]) { const [px, pz] = P(s * (L >= 4 ? 2.4 : 1.7), 3.3); part(parts, new THREE.CylinderGeometry(0.06, 0.06, 2.2, 5), '#7a5233', px, y0 + 1.4, pz); }
      const [rx, rz] = P(0, 3.3); part(parts, new THREE.BoxGeometry(L >= 4 ? 5 : 3.6, 0.08, 0.08), '#7a5233', rx, y0 + 0.9, rz, f); }
    if (L >= 4) { const [x, z] = P(-3.6, 0.5); part(parts, new THREE.BoxGeometry(2.4, 1.6, 2.2), '#e9dcc0', x, y0 + 0.8, z, f); part(parts, new THREE.ConeGeometry(1.8, 1.0, 4), '#3f6f52', x, y0 + 2.1, z, f + Math.PI / 4);
      const [gx, gz] = P(3.4, -1.2); part(parts, new THREE.BoxGeometry(1.6, 0.3, 0.9), '#6b4a30', gx, y0 + 0.15, gz, f); for (let i = 0; i < 3; i++) { const [tx, tz] = P(2.9 + i * 0.5, -1.2); part(parts, new THREE.IcosahedronGeometry(0.22, 0), '#3aa64a', tx, y0 + 0.45, tz); }
      const [fx, fz] = P(-1.9, 2.9); part(parts, new THREE.CylinderGeometry(0.04, 0.04, 4.2, 5), '#d8d8d8', fx, y0 + 2.1, fz); part(parts, new THREE.BoxGeometry(0.9, 0.5, 0.03), '#e2413b', fx + 0.45 * Math.cos(f), y0 + 3.9, fz - 0.45 * Math.sin(f), f); }
    this.campMesh = merge(parts, this.grad); this.campMesh.name = 'loop-camp'; this.scene.add(this.campMesh);
  }
  buy(id) {
    const S = this.save;
    if (id === 'camp') { const nx = CAMP[S.camp]; if (!nx || !canAfford(S.items, nx.cost)) return false; for (const [k, n] of Object.entries(nx.cost)) S.items[k] -= n; S.camp++; this.buildCamp(); }
    else { const g = GEAR[id]; if (!g || S.gear[id] || !canAfford(S.items, g.cost)) return false; for (const [k, n] of Object.entries(g.cost)) S.items[k] -= n; S.gear[id] = true; this.applyGear(); }
    this.persist(); this.sfx('tick', 6); return true;
  }
  // ---------- runs ----------
  startRun(i, daily = false) {
    this.respawn(i, daily);
    this.run = { i, time: 0, combo: 0, items: {}, swings: 0, guava: 0, daily, sprinted: false, next: 0, mounted: false };
    this.save.runs++; this.persist(); if (this.onRun) this.onRun('start', this.run);
  }
  finishRun() {
    const r = this.run, s = this.stretches[r.i]; this.run = null;
    const combo = r.daily && this.daily.mod === 'swings' ? r.swings : r.combo;
    const reject = r.next < s.marks.length ? 'missed' : r.time < (r.mounted ? s.hogMinTime : s.minTime) ? 'fast' : null;
    if (reject) { // fail-soft: items found stay found, but no best, stars, unlock or daily result
      const res = { i: r.i, time: r.time, combo, stars: 0, items: r.items, newBest: false, unlocked: [], daily: r.daily, par: s.par, rejected: reject, marks: r.next + '/' + s.marks.length, mounted: r.mounted };
      this.persist(); this.lastResult = res; if (this.onRun) this.onRun('finish', res); return res;
    }
    if (r.mounted) { // hog run: its own board only
      const hp = this.save.hogBest[r.i], hogNew = !hp || r.time < hp.time;
      if (hogNew) this.save.hogBest[r.i] = { time: r.time, combo };
      const res = { i: r.i, time: r.time, combo, stars: 0, items: r.items, newBest: hogNew, unlocked: [], daily: false, par: s.par, mounted: true };
      this.persist(); this.lastResult = res; this.armed = r.i + 1; if (this.onRun) this.onRun('finish', res); return res;
    }
    const stars = computeStars(r.time, combo, s.par), prev = this.save.best[r.i];
    const wasUnlocked = this.stretches.map((q) => isUnlocked(this.save, q.i));
    const newBest = !prev || r.time < prev.time;
    this.save.best[r.i] = { time: newBest ? r.time : prev.time, combo: Math.max(combo, prev ? prev.combo : 0), stars: Math.max(stars, prev ? prev.stars : 0) };
    const unlocked = this.stretches.filter((q) => !wasUnlocked[q.i] && isUnlocked(this.save, q.i)).map((q) => q.i);
    const res = { i: r.i, time: r.time, combo, stars, items: r.items, newBest, unlocked, daily: r.daily, par: s.par };
    if (r.daily) { res.goal = this.daily.mod === 'guava10' ? r.guava >= 10 : this.daily.mod === 'swings' ? r.swings >= 1 : true; res.share = shareText(this.daily, res);
      this.save.daily[this.daily.date] = { time: r.time, stars, goal: res.goal }; }
    this.persist(); this.lastResult = res; this.armed = r.i + 1; if (this.onRun) this.onRun('finish', res);
    return res;
  }
  // v0.12 fruit pouch (guava / mountain apple, up to 5 of each) for taming boars
  addPouch(kind) { const p = this.save.pouch || (this.save.pouch = { guava: 0, apple: 0 }); if ((p[kind] || 0) >= POUCH_MAX) return false; p[kind] = (p[kind] || 0) + 1; this.persist(); return true; }
  get fruit() { const p = this.save.pouch || {}; return (p.guava || 0) + (p.apple || 0); }
  takeFruit() { const p = this.save.pouch || {}; const k = p.guava > 0 ? 'guava' : p.apple > 0 ? 'apple' : null; if (k) { p[k]--; this.persist(); } return k; }
  cancelRun(why) { const r = this.run; this.run = null; if (this.onRun) this.onRun('cancel', { ...r, why }); }
  // a tumble into a gully only costs the combo: timer, items and progress all stay
  onFall(drop) { this.gullies++; const had = this.combo.count; this.combo.end('gully'); if (this.onRun) this.onRun('gully', { drop, had }); }
  update(dt, ctx) {
    const p = this.player.pos, t = this.T;
    // pickups: bob + spin the live ones near the hiker, collect on touch
    let n = 0; const tm = ctx.time;
    for (const it of this.items) {
      if (it.got) continue;
      const dx = it.x - p.x, dz = it.z - p.z, d2 = dx * dx + dz * dz;
      if (d2 < 1.6 * 1.6 && Math.abs(it.y - 0.55 - p.y) < 2.2) { this.collect(it); continue; }
      if (d2 > 70 * 70 || it.kind === 'amulet') continue;
      const sc = it.kind === 'olivine' ? 1.5 : it.kind === 'shell' ? 0.8 : 1;
      this._p.set(it.x, it.y + Math.sin(tm * 2.2 + it.x) * 0.12, it.z); this._q.setFromEuler(this._e.set(0.3, tm * 1.6 + it.z, 0)); this._s.set(sc, sc * (it.kind === 'shell' ? 0.6 : 1), sc);
      this._m.compose(this._p, this._q, this._s); this.pick.setMatrixAt(n, this._m); this.pick.setColorAt(n, this._c.set(ITEMS[it.kind].color)); n++;
    }
    this.pick.count = n; this.pick.visible = n > 0; this.pick.instanceMatrix.needsUpdate = true; // v0.10: an empty instanced mesh still costs a draw call if (this.pick.instanceColor) this.pick.instanceColor.needsUpdate = true;
    // amulets: slow spin + a glint that sweeps by every few seconds; collected ones pop (scale burst) then vanish
    const na = [0, 0], reach = this.quality === 'low' ? 45 : 80;
    const putA = (it, sc, spin, glint) => { const m = this.am[it.rare ? 1 : 0], i = na[it.rare ? 1 : 0]++; if (i >= m.instanceMatrix.count) return;
      this._p.set(it.x, it.y + Math.sin(tm * 1.7 + it.ph) * 0.08, it.z); this._q.setFromEuler(this._e.set(0, spin, 0)); this._s.setScalar(sc);
      this._m.compose(this._p, this._q, this._s); m.setMatrixAt(i, this._m); m.setColorAt(i, this._c.setScalar(glint)); };
    for (const it of this.items) { if (it.got || it.kind !== 'amulet') continue; const d = Math.hypot(it.x - p.x, it.z - p.z); if (d > reach) continue;
      putA(it, it.rare ? 1.0 : 0.6, this.freeze ? 0 : tm * 0.9 + it.ph, 1 + 0.9 * Math.pow(Math.max(0, Math.sin(tm * 1.1 + it.ph * 3)), 30)); }
    this.popping = this.popping.filter((q) => (q.t += dt) < 0.4);
    for (const q of this.popping) { const k = q.t / 0.4; putA({ ...q.it, y: q.it.y + k * 0.9 }, (q.it.rare ? 1.0 : 0.6) * (1 + 1.6 * Math.sin(Math.min(1, k * 1.4) * Math.PI * 0.5)) * (1 - k * k), tm * 9, 1.8); }
    this.am.forEach((m, i) => { m.count = na[i]; m.visible = na[i] > 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
    // gully falls: an uncontrolled drop of 4 m or more (not a slide or a rope swing)
    const unctl = ctx.air || this.player.state === 'Sliding';
    if (unctl) { if (!this.fall.on) { this.fall.on = true; this.fall.drop = 0; } this.fall.drop += Math.max(0, this.fall.prevY - p.y); }
    else if (this.fall.on) { this.fall.on = false; if (this.fall.drop >= 4 && !ctx.swing) this.onFall(this.fall.drop); }
    this.fall.prevY = p.y;
    // gates
    const k = this.nearIdx(p.x, p.z);
    if (this.run) {
      const r = this.run, s = this.stretches[r.i];
      r.time += dt; r.combo = Math.max(r.combo, this.combo.count);
      if (ctx.sprint) r.sprinted = true;
      if (ctx.ride) r.mounted = true;
      const m = s.marks[r.next]; if (m && Math.hypot(p.x - m.x, p.z - m.z) < MARK_R) r.next++;
      if (Math.hypot(p.x - s.to.x, p.z - s.to.z) < 4.5) this.finishRun();
      else if (k < s.from.k - 25) this.cancelRun('turned back');
    } else {
      for (const s of this.stretches) {
        const g = s.from, d = Math.hypot(p.x - g.x, p.z - g.z);
        const daily = this.dailyArmed && this.daily.stretch === s.i;
        if (d < 3.2) { this.nearGate = s.i; continue; }
        if (this.nearGate === s.i && d < 6 && k > g.k && (daily || isUnlocked(this.save, s.i))) { this.nearGate = -1; this.startRun(s.i, daily); if (daily) this.dailyArmed = false; break; }
        if (this.nearGate === s.i && d >= 6) this.nearGate = -1;
      }
    }
  }
  collect(it) {
    it.got = true; const I = ITEMS[it.kind];
    if (I.food) this.player.stamina = Math.min(this.eff.staminaMax, this.player.stamina + I.food);
    const val = it.kind === 'amulet' ? (it.rare ? I.rareValue : I.value) : 1;
    if (!I.food) this.save.items[it.kind] = (this.save.items[it.kind] || 0) + val;
    else it.pouched = this.addPouch(it.kind);
    if (it.kind === 'amulet') this.popping.push({ it, t: 0 });
    if (this.run) { this.run.items[it.kind] = (this.run.items[it.kind] || 0) + val; if (it.kind === 'guava') this.run.guava++; }
    this.persist(); this.sfx(it.kind === 'amulet' ? 'chime' : 'tick', it.rare ? 1 : 0.6); if (this.emit) this.emit(it); if (this.onPick) this.onPick(it);
  }
}
