import * as THREE from 'three';
import { buildJungle } from './jungle.js';
import { buildRocks } from './rocks.js';
import { planLandmarks, buildLandmarks } from './landmarks.js';
import { SUN, FOG_COLOR, FOG_DENSITY, BOUNDS, makeHeightFn, buildTerrain, buildTrees, buildSky, buildClouds, buildSea, makeToonGradient, makeCelGradient, makeTerrainMaterial } from './world.js';
import { loadDem, makeDemWorld, planActivities, DemTerrain, buildDemWater, buildTrailRibbon, buildProps } from './dem.js';
import { buildHero, HeroAnim } from './hero.js';
import { LoopGame, LOOP_KEY, computeStars, isUnlocked, dailyFor, shareText, hstDate, gearEffects, GEAR, CAMP } from './loop.js';
import { mountLoopUI } from './loopui.js';
import { Dog, Roosters } from './dog.js';
import { Player, STAMINA_MAX, xpNeeded, maxClimbDeg, HIKER_HEIGHT } from './player.js';
import { planTrail, buildMarkers } from './trail.js';
import { buildRiver, makeWaterQuery } from './river.js';
import { planSwings, buildSwings, Swings, SWING_XP, ROPE_L, HANG, ropeEnd } from './swing.js';
import { Moves, SLIDE_MIN, SLIDE_MAX, DIVE_MIN } from './moves.js';
import { Combo, COMBO_WINDOW } from './combo.js';
import { Particles, Squash, CamKick } from './fx.js';
import { unlockAudio, sfx, scrapeLevel, toggleMute, sfxState } from './audio.js';
import { Hogs, TAME_CAMP, RIDE_V, CHARGE_V, HOG_MAX_V, NOISE } from './hog.js';
import { Alive, ALIVE_KEY } from './alive.js';
import { SNEAK, SPRINT_SWIM, SWIM, SPRINT } from './player.js';
import { loadSave2, writeSave2, zoneState, SAVE2_KEY } from './save.js';
import { zoneById, START_ZONE } from './zones.js';
import { utmToGame, islandPos } from './island.js';
import { Onboard } from './onboard.js';
import { Soundscape } from './soundscape.js';
import { getVolume, audioNodes } from './audio.js';
import { TIERS, pickTier, saveTier, LOOK, hookScene, Post, SunGlow, sunScreen, buildPollen, Flocks, buildMist } from './look.js';

const params = new URLSearchParams(location.search);
const coarse = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const narrow = () => innerWidth <= 760;
const autoLow = coarse || narrow() || (navigator.hardwareConcurrency || 8) <= 4;
// v0.16 quality tiers: low (phones), mid, high (desktop post effects). quality = the geometry budget the world builders use.
const tierPick = pickTier(params, { coarse, narrow: narrow(), cores: navigator.hardwareConcurrency || 8, width: innerWidth });
const tier = tierPick.tier, TIER = TIERS[tier];
const quality = TIER.geo; void autoLow;
const manual = params.get('manual') === '1';
const seed = parseInt(params.get('seed') || '1337', 10) || 1337;
const SAVE_KEY = 'napali-rpg:v1:' + seed;
if (params.get('reset') === '1') { try { localStorage.removeItem(SAVE_KEY); localStorage.removeItem('napali-rpg:loop'); localStorage.removeItem(ALIVE_KEY); localStorage.removeItem(SAVE2_KEY); } catch (e) { /* storage blocked */ } }
// v0.15 save v2 (global + per-zone), migrating any older save
const loaded2 = loadSave2(seed);
const SAVE2 = loaded2.save;

// ---------- renderer ----------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: TIER.aa, powerPreference: 'high-performance' });
const dprCap = TIER.dpr;
renderer.info.autoReset = false; // v0.16: stats count every draw in a frame, post passes included
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dprCap));
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);
// v0.16 wide field of view (portrait phones get a bit more, they are narrow)
const baseFov = () => (innerWidth / innerHeight < 1 ? 72 : 66);
const camera = new THREE.PerspectiveCamera(baseFov(), innerWidth / innerHeight, 0.15, 20000);
const look = { tier, pick: tierPick, pollen: null, flocks: null, mist: null, post: null, glow: null, sun: { x: 0, y: 0, on: false, occ: 0, front: 0 }, sunDir: new THREE.Vector3(), rays: 0, hooked: 0, hookT: 0, wind: 1 };

// lights for the toon materials (character + trees)
const sun = new THREE.DirectionalLight(0xfff4dc, 2.6);
sun.position.copy(SUN).multiplyScalar(100);
scene.add(sun);
const hemi = new THREE.HemisphereLight(0xc4ecff, 0x3d6b45, 1.1); scene.add(hemi);

// ---------- world ----------
// Default: the real 1:1 valley from the USGS lidar heightmap + OSM features in data/dem/ (streamed LOD chunks).
// ?terrain=procedural keeps the original hand-built valley; ?dem=1024|512|full picks the heightmap resolution.
const terrainMode = params.get('terrain') === 'procedural' ? 'procedural' : 'dem';
let demData = null, demW = null;
if (terrainMode === 'dem') {
  try { demData = await loadDem(params.get('demdir') || 'data/dem/', quality, params.get('dem')); demW = makeDemWorld(demData, quality); }
  catch (e) { console.info('DEM terrain unavailable, using the procedural valley: ' + e.message); demW = null; }
}
const DEM = !!demW;
// v0.10 real landmarks: positions first, so the jungle and the rocks keep their clearings (src/landmarks.js)
const lmPlan = DEM && params.get('landmarks') !== '0' ? planLandmarks(demW) : null;
const WB = DEM ? demW.bounds : BOUNDS;
const sample = DEM ? null : makeHeightFn(seed);
const riverPlan = DEM ? null : sample.river;
let demTerrain = null, terrain;
if (DEM) { const tm = makeTerrainMaterial(null);
  // v0.10: the beach is open sand right back to its trees (OSM beach polygon's shoreline, lidar heights)
  if (lmPlan) { const [a, b, c] = lmPlan.shore; tm.uniforms.uBeachA.value.set(a[0], a[1]); tm.uniforms.uBeachB.value.set(b[0], b[1]); tm.uniforms.uBeachC.value.set(c[0], c[1]); tm.uniforms.uBeachW.value = 46; }
  demTerrain = new DemTerrain(demW, quality, tm); terrain = { mesh: demTerrain.mesh, ground: demW.ground }; }
else terrain = buildTerrain((x, z) => sample(x, z), quality, riverPlan);
scene.add(terrain.mesh);
const ground = terrain.ground;
const grad = makeToonGradient(), cel = makeCelGradient();
const waterAt = DEM ? demW.waterAt : makeWaterQuery(riverPlan, ground);
const acts = DEM ? planActivities(demW) : null;
let trees, jungle = null;
if (DEM) {
  // v0.8 dense jungle: lidar slope + elevation habitats, instanced and culled (src/jungle.js); replaces the old forest clumps
  // v0.11: real land cover (USGS CAH map + Sentinel-2 NDVI) re-weights the mix; ?landcover=0 = the v0.10 lidar-only jungle
  const landcover = params.get('landcover') === '0' ? null : await fetch('data/landcover.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  jungle = buildJungle({ demW, ground, waterAt, quality, grad, acts: acts.list, clear: lmPlan ? lmPlan.clear : [], landcover });
  trees = jungle.group;
} else trees = buildTrees(ground, quality, grad, riverPlan);
scene.add(trees);
let river;
if (DEM) {
  const water = buildDemWater(demW), path = buildTrailRibbon(demW, quality === 'high' ? 1 : 2), props = buildProps(demW, acts.list, grad);
  const group = new THREE.Group(); group.add(water.mesh); group.add(path.mesh); group.add(props.group);
  river = { group, rocks: demW.rocks, meshes: { splash: { visible: false } }, water, path, props,
    info: { mode: 'dem', pools: demW.pools.length, falls: demW.falls, crossings: demW.crossings.length },
    update(t) { water.mesh.material.uniforms.uTime.value = t; } };
} else river = buildRiver(riverPlan, ground, quality);
scene.add(river.group);
const sea = buildSea(ground, DEM ? { x0: 0, x1: demW.extent, z0: 0, z1: demW.extent } : BOUNDS); scene.add(sea);
const sky = buildSky(); scene.add(sky);
const clouds = buildClouds(seed + 2); scene.add(clouds);
if (DEM) clouds.position.set(demW.extent / 2, 0, demW.extent / 2);

const charMesh = buildHero(cel, quality); scene.add(charMesh);
const heroAnim = new HeroAnim(charMesh);
const player = new Player(charMesh, ground, WB);
// procedural: spawn partway down-valley; DEM: at the beach end of the Hanakāpīʻai Trail, facing inland
function valleyX(z) {
  if (!DEM) return riverPlan.riverX(z);
  const S = demW.stream; let best = 0, bd = Infinity; for (let k = 0; k < S.n; k++) { const d = Math.abs(S.SZ[k] - z); if (d < bd) { bd = d; best = k; } } return S.SX[best];
}
player.waterAt = waterAt;
const SPAWN = DEM ? (() => { const t = demW.trail; for (let k = 6; k < 80; k++) if (waterAt(t.TX[k], t.TZ[k]).depth === 0) return { x: t.TX[k], z: t.TZ[k] }; return { x: t.TX[0], z: t.TZ[0] }; })() : { x: valleyX(120) + 16, z: 120 };
player.spawn(SPAWN.x, SPAWN.z);
if (DEM) demTerrain.update(SPAWN.x, SPAWN.z, true);

// ---------- rope swings over the river pools ----------
function demSwingPicks() {
  const picks = [], S = demW.stream, maxN = quality === 'high' ? 4 : 3;
  const cands = demW.pools.filter((p) => p.kind === 'pool' && p.r >= 9).map((p) => ({ p, a: demW.trail.arc(p.x, p.z, 140) })).filter((q) => q.a).sort((a, b) => a.a.d - b.a.d);
  // a spot is clear when its obstacle circle (r) stays 1.6 m off every trail tread
  const clear = (x, z, r) => demW.trails.every((tr) => tr.pts.every(([px, pz]) => Math.hypot(px - x, pz - z) > r + 1.6));
  for (const { p } of cands) {
    const k = p.k, tx = S.SX[Math.min(S.n - 1, k + 3)] - S.SX[Math.max(0, k - 3)], tz = S.SZ[Math.min(S.n - 1, k + 3)] - S.SZ[Math.max(0, k - 3)], tl = Math.hypot(tx, tz) || 1, t = { x: tx / tl, z: tz / tl };
    const nt = demW.trail.nearest(p.x, p.z, 400), toT = nt ? { x: nt.x - p.x, z: nt.z - p.z } : { x: 1, z: 0 };
    const side = Math.sign(t.z * toT.x - t.x * toT.z) || 1; // launch deck on the trail side
    picks.push({ basin: { x: p.x, z: p.z, r: p.r, level: p.level, depth: p.depth }, t, side, clear, limit: maxN });
  }
  return picks;
}
const swingSites = DEM ? planSwings(null, ground, waterAt, demSwingPicks()) : planSwings(riverPlan, ground, waterAt);
const swingBuilt = buildSwings(swingSites, grad, { ground, waterAt, river: riverPlan, quality, banyans: DEM ? [] : undefined }); scene.add(swingBuilt.group);
if (DEM) for (const s of swingSites) { const a = acts.list.find((q) => q.pool && Math.hypot(q.pool.x - s.pool.x, q.pool.z - s.pool.z) < 1); if (a) a.kind = 'swing'; }
const swings = new Swings(swingSites, swingBuilt, player, waterAt, riverPlan);
let actionQueued = false, jumpQueued = false, slideQueued = false, jumpTouch = false;

// ---------- movement moves, combo and juice ----------
const moves = new Moves(player, waterAt, WB);
const combo = new Combo();
const dust = new Particles({ count: 96, color: '#e4cf9f', rim: '#9c8257', gravity: 2.5, drag: 2.2, size: 0.45 });
const spray = new Particles({ count: 128, color: '#ffffff', rim: '#9fe3ea', gravity: 9.8, drag: 0.8, size: 0.26 });
scene.add(dust.points); scene.add(spray.points);
const squash = new Squash(charMesh.userData.body);
const kick = new CamKick(camera);
const MOVE_XP = { dive: 4, slide: 3, slidejump: 2, miss: 2 };

// ---------- the dog sidekick + roosters along the trail ----------
const dog = new Dog(scene, cel, { ground, waterAt, bounds: WB, obstacles: player.obstacles });
dog.place(SPAWN.x - 2, SPAWN.z - 2);
function roosterSpots() {
  const out = [], n = quality === 'high' ? 7 : 5, dry = (x, z) => waterAt(x, z).depth === 0 && ground(x, z) > 1.5;
  if (DEM) {
    const t = demW.trail, L = t.TS[t.TS.length - 1];
    for (let i = 0; i < n; i++) {
      const s = 150 + (L - 400) * i / Math.max(1, n - 1); let k = 0; while (k < t.TS.length - 2 && t.TS[k] < s) k++;
      const tx = t.TX[k + 1] - t.TX[k], tz = t.TZ[k + 1] - t.TZ[k], tl = Math.hypot(tx, tz) || 1;
      for (const o of [4.5, -4.5, 6.5, -6.5, 3]) { const x = t.TX[k] - tz / tl * o, z = t.TZ[k] + tx / tl * o; if (dry(x, z)) { out.push({ x, z }); break; } }
    }
  } else {
    for (let i = 0; i < n; i++) { const a = i * 2.1, r = 14 + i * 9, x = SPAWN.x + Math.cos(a) * r, z = SPAWN.z - Math.abs(Math.sin(a)) * r - 6; if (dry(x, z)) out.push({ x, z }); }
  }
  return out;
}
const roosters = new Roosters(scene, grad, roosterSpots(), ground);
const barkEl = document.getElementById('bark'); let barkT = 0;
dog.onBark = () => { sfx('bark'); barkT = 0.9; dust.emit(dog.pos.x, dog.pos.y + 0.3, dog.pos.z, 4, { speed: 0.8, up: 1, life: 0.4 }); };
const fallsView = DEM ? acts.list.find((a) => a.kind === 'falls-view') : null; let fallsViewDone = false;

// ---------- trail markers + lookout ----------
const trailPlan = DEM ? { markers: acts.list.filter((a) => a.kind === 'cairn').map((a) => ({ x: a.x, z: a.z, kind: 'cairn' })), isReachable: () => true, reachable: null }
  : planTrail(ground, SPAWN, undefined, waterAt);
const markers = trailPlan.markers.map((mk, i) => ({ ...mk, id: mk.kind + i, done: false }));
const trail = buildMarkers(ground, markers, grad, river.rocks); scene.add(trail.group);

// ---------- v0.9 rocks + river boulders (src/rocks.js): placed now that the swings and markers are known ----------
let rocks = null;
if (DEM && params.get('rocks') !== '0') { // ?rocks=0: the bare v0.8 valley, for before/after shots
  const relief = await fetch((params.get('demdir') || 'data/dem/') + 'rock-relief.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  rocks = buildRocks({ demW, ground, waterAt, quality, grad, acts: acts.list, swingSites, markers, relief, clear: lmPlan ? lmPlan.clear : [] });
  scene.add(rocks.group);
  // the hiker, the moves and the dog stand on boulders; everything else keeps the bare ground
  player.ground = rocks.ground; player.waterAt = rocks.waterAt; moves.waterAt = rocks.waterAt; dog.ground = rocks.ground; dog.waterAt = rocks.waterAt;
}
// ?landmarks=0: the v0.9 valley without them, for before/after shots
const landmarks = lmPlan ? buildLandmarks(lmPlan, { demW, ground, quality, grad, swingSites }) : null;
if (landmarks) scene.add(landmarks.group);
let govLevel = 0, govMeasure = 0; const govCost = [0, 1, 1, 1, 1, 1, 1, 1, 1];
function setGov(l) { alive.trim.fish = l >= 6; alive.trim.land = l >= 7; alive.trim.birds = l >= 8; /* v0.14: birds (incl. butterflies) are the last wildlife trimmed, so they stay while riding on phones */ jungle.setBits(l < 1); /* v0.14: ground bits (stains, fallen fruit, shells) go first */ jungle.setBirds(l < 2); if (hogs) hogs.hidden = l >= 3; roosters.mesh.visible = l < 4; if (charMesh.userData.ink) charMesh.userData.ink.visible = l < 5; if (look.mist) look.mist.visible = l < 1; if (look.flocks) look.flocks.mesh.visible = l < 2; if (look.pollen) look.pollen.visible = l < 5; }
let shotPose = null, phoneCut = 0; // test / receipt hook: a fixed eye position + look-at, hiker and dog hidden
const MARKER_XP = { cairn: 25, lookout: 40 };

// ---------- save / load (localStorage) ----------
function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (!s) return;
    for (const k of Object.keys(player.skills)) if (s.skills && s.skills[k]) {
      player.skills[k].lv = Math.max(1, s.skills[k].lv | 0); player.skills[k].xp = Math.max(0, +s.skills[k].xp || 0);
    }
    for (const mk of markers) if (s.markers && s.markers.includes(mk.id)) { mk.done = true; trail.markDone(mk); }
  } catch (e) { /* corrupt or blocked storage: start fresh */ }
}
let saveDirty = false, saveT = 0;
function save() {
  saveDirty = false;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ skills: player.skills, markers: markers.filter((m) => m.done).map((m) => m.id) })); } catch (e) { /* ignore */ }
}
loadSave();

// ---------- input ----------
const keys = new Set();
let shiftHeld = false, sprintToggle = false; // shift tracked via e.shiftKey too (layout / OS independent)
const CODE_KEYS = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', ShiftLeft: 'shift', ShiftRight: 'shift' };
addEventListener('keydown', (e) => {
  unlockAudio(); // first key press is a user gesture: safe to start WebAudio
  shiftHeld = e.shiftKey || e.key === 'Shift';
  const k = e.key.toLowerCase();
  if (CODE_KEYS[e.code]) keys.add(CODE_KEYS[e.code]);
  if ((k === 'r' || e.code === 'KeyR') && !e.repeat) { sprintToggle = !sprintToggle; setSprintUI(); return; }
  if (k === 'f') { toggleFps(); return; }
  if (k === 'm') { setMuteUI(toggleMute()); return; }
  if (k === ' ' && !e.repeat) jumpQueued = true;
  if ((k === 'c' || k === 'control') && !e.repeat) { slideQueued = 'key'; e.preventDefault(); } // v0.12: a slide on a grassy slope, otherwise hold to crouch-sneak
  if (k === 'e') { if (!e.repeat) actionQueued = true; return; }
  keys.add(k);
  if (k.startsWith('arrow') || k === ' ') e.preventDefault();
});
addEventListener('keyup', (e) => {
  shiftHeld = e.key === 'Shift' ? false : e.shiftKey;
  keys.delete(e.key.toLowerCase()); if (CODE_KEYS[e.code]) keys.delete(CODE_KEYS[e.code]);
  if (e.key === 'Shift') keys.delete('shift');
});
addEventListener('mousemove', (e) => { shiftHeld = e.shiftKey; }, { passive: true });
addEventListener('blur', () => { keys.clear(); shiftHeld = false; });
addEventListener('pointerdown', () => unlockAudio(), true);

const joyEl = document.getElementById('joy'), knob = document.getElementById('knob');
const joy = { x: 0, y: 0, id: null };
function updateTouchUI() {
  const show = coarse || narrow();
  joyEl.hidden = !show;
  document.body.classList.toggle('touch', show);
}
updateTouchUI();
function joyMove(e) {
  const r = joyEl.getBoundingClientRect();
  let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
  const max = r.width * 0.42, l = Math.hypot(dx, dy);
  if (l > max) { dx *= max / l; dy *= max / l; }
  joy.x = dx / max; joy.y = -dy / max;
  knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
}
joyEl.addEventListener('pointerdown', (e) => { joy.id = e.pointerId; joyEl.setPointerCapture(e.pointerId); joyMove(e); e.preventDefault(); });
joyEl.addEventListener('pointermove', (e) => { if (e.pointerId === joy.id) joyMove(e); });
const joyEnd = (e) => { if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; knob.style.transform = ''; };
joyEl.addEventListener('pointerup', joyEnd); joyEl.addEventListener('pointercancel', joyEnd);

// camera orbit
const cam = { yaw: 0, pitch: 0.08, dist: 5 }; // ~5 m behind, ~2 m up
// pitch > 0 orbits up and looks down at the hiker; pitch < 0 is "look up": the camera drops in low and
// close behind the hiker and tilts up toward the cliffs, canopy and sky (up to ~69° above horizontal)
const PITCH_MIN = -1.2, PITCH_MAX = 1.1;
let drag = null;
canvas.addEventListener('pointerdown', (e) => { drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  cam.yaw -= (e.clientX - drag.x) * 0.006;
  cam.pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, cam.pitch + (e.clientY - drag.y) * 0.004));
  drag.x = e.clientX; drag.y = e.clientY;
});
const dragEnd = (e) => { if (drag && drag.id === e.pointerId) drag = null; };
canvas.addEventListener('pointerup', dragEnd); canvas.addEventListener('pointercancel', dragEnd);
canvas.addEventListener('wheel', (e) => { cam.dist = Math.min(40, Math.max(2.5, cam.dist * (1 + Math.sign(e.deltaY) * 0.08))); e.preventDefault(); }, { passive: false });

let virtual = null; // test / capture hook
function readInput() {
  if (virtual) return virtual;
  let f = 0, s = 0;
  if (keys.has('w') || keys.has('arrowup')) f += 1;
  if (keys.has('s') || keys.has('arrowdown')) f -= 1;
  if (keys.has('d') || keys.has('arrowright')) s += 1;
  if (keys.has('a') || keys.has('arrowleft')) s -= 1;
  if (joy.id !== null) { f += joy.y; s += joy.x; }
  return { f, s, sprint: keys.has('shift') || shiftHeld || sprintToggle || sprintTouch, dive: keys.has(' ') || jumpTouch, sneak: keys.has('c') || keys.has('control') || sneakTouch };
}
let sneakTouch = false;

// touch sprint button (hold)
let sprintTouch = false;
const sprintBtn = document.getElementById('sprint');
function setSprintUI() { sprintBtn.classList.toggle('on', sprintToggle || sprintTouch); sprintBtn.textContent = sprintToggle ? 'Sprint: on' : 'Sprint'; }
sprintBtn.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') { sprintToggle = !sprintToggle; setSprintUI(); e.preventDefault(); return; } // desktop: click toggles
  sprintTouch = true; sprintBtn.setPointerCapture(e.pointerId); sprintBtn.classList.add('on'); e.preventDefault(); });
const sprintEnd = () => { sprintTouch = false; setSprintUI(); };
sprintBtn.addEventListener('pointerup', sprintEnd); sprintBtn.addEventListener('pointercancel', sprintEnd);

// touch grab / let-go button
const grabBtn = document.getElementById('grab'), promptEl = document.getElementById('prompt');
grabBtn.addEventListener('pointerdown', (e) => { actionQueued = true; e.preventDefault(); e.stopPropagation(); });
// touch Jump/Dive (hold = dive held for a swing release) and Slide buttons, plus the mute toggle
const jumpBtn = document.getElementById('jump'), slideBtn = document.getElementById('slide'), muteBtn = document.getElementById('mute');
jumpBtn.addEventListener('pointerdown', (e) => { jumpQueued = true; jumpTouch = true; jumpBtn.setPointerCapture(e.pointerId); jumpBtn.classList.add('on'); e.preventDefault(); e.stopPropagation(); });
const jumpEnd = () => { jumpTouch = false; jumpBtn.classList.remove('on'); };
jumpBtn.addEventListener('pointerup', jumpEnd); jumpBtn.addEventListener('pointercancel', jumpEnd);
slideBtn.addEventListener('pointerdown', (e) => { slideQueued = 'touch'; sneakTouch = true; try { slideBtn.setPointerCapture(e.pointerId); } catch (er) { /* synthetic */ } e.preventDefault(); e.stopPropagation(); });
const sneakEnd = () => { sneakTouch = false; };
slideBtn.addEventListener('pointerup', sneakEnd); slideBtn.addEventListener('pointercancel', sneakEnd);
muteBtn.addEventListener('pointerdown', (e) => { unlockAudio(); setMuteUI(toggleMute()); e.preventDefault(); e.stopPropagation(); });
function setMuteUI(m) { muteBtn.classList.toggle('off', m); muteBtn.setAttribute('aria-pressed', m ? 'true' : 'false'); muteBtn.title = m ? 'Sound off (M)' : 'Sound on (M)'; }
setMuteUI(sfxState.muted);

// ---------- HUD ----------
const fpsEl = document.getElementById('fps');
let fpsOn = params.get('fps') === '1';
fpsEl.hidden = !fpsOn;
function toggleFps() { fpsOn = !fpsOn; fpsEl.hidden = !fpsOn; }
const stateEl = document.getElementById('state'), stamFill = document.getElementById('stamfill'), stamEl = document.getElementById('stamina');
const skillEls = {};
for (const el of document.querySelectorAll('#skills .sk')) skillEls[el.dataset.sk] = { el, lv: el.querySelector('.lv'), fill: el.querySelector('.fill') };
const toast = document.getElementById('toast'), current = document.getElementById('current'), teaser = document.getElementById('teaser');
let toastT = 0;
function showToast(text) { toast.textContent = text; toast.hidden = false; toastT = 2.2; }
player.onLevel = (sk, lv) => {
  showToast(sk + ' Lv ' + lv + '!' + (sk === 'Climbing' ? ' · grip ' + maxClimbDeg(lv).toFixed(0) + '°' : sk === 'Swimming' ? ' · range ' + player.swimLimit + ' m' : ''));
  saveDirty = true;
};
const MISS_TOASTS = ['Ploop!', '10/10 splash', 'Nailed it. Sort of.', 'Splash zone!', 'Graceful. Ish.', 'Belly-flop bonus'];
function award(sk, base) { const before = player.xpMult; player.addXP(sk, base); saveDirty = true; return Math.round(base * before * 10) / 10; }
function landJuice(impact, speed, at) {
  const a = Math.min(1, impact / 9);
  squash.hit(0.25 + 0.5 * a);
  dust.emit(at.x, at.y + 0.05, at.z, Math.round(6 + 14 * a), { speed: 1.2 + speed * 0.25, up: 1.2 + a, life: 0.6, r: 0.4 });
  if (impact > 6) kick.kick(3 + 3 * a, 0.12 * a);
  sfx('thud', a);
}
function splashJuice(big, at, level) {
  spray.emit(at.x, level + 0.05, at.z, big ? 60 : 26, { speed: big ? 3.2 : 2.0, up: big ? 7.5 : 4.5, life: big ? 1.1 : 0.8, r: 0.6, size: big ? 1.3 : 1 });
  kick.kick(big ? 5 : 2, big ? 0.08 : 0.03);
}
swings.onRelease = (site, speed) => { if (loop && loop.run) loop.run.swings++; combo.add('swing'); sfx('whoosh', Math.min(1, speed / 9)); };
swings.onLand = (outcome, site, xp) => {
  const p = player.pos, v = swings.last.vel, hs = Math.hypot(v.x, v.z);
  if (outcome === 'far') { showToast('Rope swing! +' + xp + ' Climbing XP'); combo.add('land'); landJuice(-v.y, hs, p); heroAnim.land(-v.y); heroAnim.queue('dance'); }
  else if (outcome === 'dive') { combo.add('dive'); const g = award('Swimming', MOVE_XP.dive); showToast('Clean dive! +' + g + ' Swimming XP'); splashJuice(true, p, player.water.level); sfx('splash', 1); }
  else if (outcome === 'water') {
    // a missed swing should be funny, not punishing
    const g = award('Swimming', MOVE_XP.miss);
    showToast(MISS_TOASTS[Math.floor(Math.random() * MISS_TOASTS.length)] + ' +' + g + ' Swimming XP');
    splashJuice(true, p, player.water.level); spray.emit(p.x, player.water.level, p.z, 30, { speed: 1.5, up: 9, life: 1.3, size: 1.5 });
    squash.hit(0.6); sfx('ploop'); combo.end('splash');
  }
  else { if (outcome === 'short') showToast('Just short of the bank'); landJuice(-v.y, hs, p); }
  saveDirty = true;
};
moves.onEvent = (name, d) => {
  const p = player.pos;
  if (name === 'slideStart' || name === 'diveLaunch') heroAnim.crouch();
  if (name === 'land') { heroAnim.land(d.impact || 0); if (combo.count >= 2) heroAnim.queue('dance'); }
  if (name === 'slideStart') sfx('whoosh', 0.3);
  else if (name === 'slideLand') {
    scrapeLevel(0);
    if (d.how === 'water') { splashJuice(d.speed > 5, p, player.water.level); sfx('splash', Math.min(1, d.speed / 9)); }
    if ((d.how === 'land' || d.how === 'water') && d.dist > 6) { combo.add('slide'); const g = award('Hiking', MOVE_XP.slide); showToast('Slide ' + d.dist.toFixed(0) + ' m! +' + g + ' Hiking XP'); }
    dust.emit(p.x, p.y + 0.05, p.z, 10, { speed: 1.5, up: 1.2, life: 0.6 });
  } else if (name === 'slideJump') { combo.add('slidejump'); award('Hiking', MOVE_XP.slidejump); sfx('jump'); squash.hit(-0.35); }
  else if (name === 'jump' || name === 'diveLaunch') { sfx('jump'); squash.hit(-0.3); if (name === 'diveLaunch') sfx('whoosh', 0.5); }
  else if (name === 'dive') { combo.add('dive'); const g = award('Swimming', MOVE_XP.dive); showToast('Clean dive! +' + g + ' Swimming XP'); splashJuice(true, p, player.water.level); sfx('splash', 1); }
  else if (name === 'splash') { splashJuice(!!d.big, p, player.water.level); sfx('splash', d.big ? 0.8 : 0.3); }
  else if (name === 'land') landJuice(d.impact, d.speed, p);
  else if (name === 'stumble') { showToast(d.msg || 'Whoa!'); sfx('stumble'); dust.emit(p.x, p.y + 0.05, p.z, 6, { speed: 1, up: 0.8 }); }
  else if (name === 'noSlide') { showToast('Slide on a grassy slope (' + SLIDE_MIN + '–' + SLIDE_MAX + '°)'); }
};
// combo HUD: punchy count-up, modest multiplier, soft "combo lost"
const comboEl = document.getElementById('combo'), comboN = comboEl.querySelector('.n'), comboMult = comboEl.querySelector('.mult');
let comboLostT = 0;
combo.onChange = (n) => {
  player.xpMult = combo.mult;
  if (n >= 5 && (n === 5 || n % 5 === 0)) heroAnim.queue('tada'); else if (n === 3) heroAnim.queue('dance');
  if (n >= 2) {
    comboEl.className = 'show'; void comboEl.offsetWidth; comboEl.classList.add('pop');
    comboN.textContent = '×' + n; comboMult.textContent = 'XP ×' + combo.mult.toFixed(1);
    sfx('tick', n);
  } else if (n === 0 && comboLostT <= 0) comboEl.className = '';
};
combo.onLost = (n) => { player.xpMult = 1; comboEl.className = 'show lost'; comboN.textContent = '×' + n; comboMult.textContent = 'combo lost'; comboLostT = 1.4; sfx('lost'); };
let lastPrompt = '';
let lastJumpLbl = '';
function updateJumpLabel() {
  const lbl = swings.mode === 'air' || moves.mode === 'air' || (!swings.active && moves.diveAvailable()) ? 'Dive' : 'Jump';
  if (lbl !== lastJumpLbl) { lastJumpLbl = lbl; jumpBtn.textContent = lbl; }
}
function updatePrompt() {
  let on = swings.mountedOrSwinging ? 'let go' : swings.near ? 'grab' : '';
  if (!on && hogs) on = hogs.riding ? 'hop off' : hogs.context === 'feed' ? 'feed ' + (loop && loop.save.pouch.guava > 0 ? '🍈' : '🍎') : hogs.context === 'ride' ? 'ride' : '';
  const oc = !on && onboard ? onboard.context() : null;
  if (oc) on = oc;
  if (!on && alive.context) on = alive.context === 'lit' ? 'rest by the fire' : alive.context === 'light' ? 'light a fire' : 'look at the fire ring';
  if (!on && !swings.active && !moves.active && canInspect()) on = 'inspect'; // v0.13.2
  if (on === lastPrompt) return;
  lastPrompt = on;
  promptEl.classList.toggle('show', !!on); grabBtn.classList.toggle('show', !!on);
  const LBL = { 'light a fire': 'Light', 'rest by the fire': 'Rest', 'look at the fire ring': 'Fire', grab: 'Grab', 'let go': 'Let go', inspect: 'Inspect', ride: 'Ride', pot: 'Take', lighter: 'Open', fill: 'Fill', boil: 'Boil', drink: 'Drink', raw: 'Drink', 'hop off': 'Hop off' };
  if (on) { promptEl.lastChild.textContent = ' to ' + on; grabBtn.textContent = LBL[on] || 'Feed'; grabBtn.classList.toggle('on', on === 'let go' || on === 'hop off'); }
}
const hint = document.getElementById('hint');
setTimeout(() => { hint.style.opacity = '0'; }, 9000);
let lastHud = '', currentT = 0;
function updateHud(dt) {
  const sk = player.skills;
  const txt = player.activeSkill + '|' + player.state + '|' + player.sprintSwim + '|' + Math.round(player.stamina) + '|' + player.exhausted + '|' +
    Object.keys(sk).map((k) => sk[k].lv + ':' + Math.floor(sk[k].xp)).join(',');
  if (txt !== lastHud) {
    lastHud = txt;
    const stName = player.sprintSwim ? 'Sprint-swim' : player.state;
    stateEl.textContent = player.exhausted ? stName + ' · winded' : stName;
    const f = player.stamina / (player.gear ? player.gear.staminaMax : STAMINA_MAX);
    stamFill.style.width = (f * 100).toFixed(1) + '%';
    stamEl.className = player.exhausted ? 'out' : f < 0.35 ? 'low' : '';
    for (const k of Object.keys(skillEls)) {
      const e = skillEls[k];
      e.lv.textContent = 'Lv ' + sk[k].lv;
      e.fill.style.width = Math.min(100, (sk[k].xp / xpNeeded(sk[k].lv)) * 100).toFixed(1) + '%';
      e.el.classList.toggle('active', k === player.activeSkill);
    }
  }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) toast.hidden = true; }
  // soft hint when the current turns you back
  if (player.currentHint) currentT = 1.6; else currentT -= dt;
  current.classList.toggle('show', currentT > 0);
}

// ---------- markers: pickup + lookout teaser ----------
function updateMarkers(dt) {
  let nearLook = false;
  for (const mk of markers) {
    const d = Math.hypot(player.pos.x - mk.x, player.pos.z - mk.z);
    if (mk.kind === 'lookout' && d < 12) nearLook = true;
    if (!mk.done && d < 2.4) {
      mk.done = true; trail.markDone(mk); trail.burst(mk.x, mk.top + 0.2, mk.z);
      combo.add('marker');
      player.addXP('Hiking', MARKER_XP[mk.kind]);
      if (!toastT || toastT <= 0.5) showToast((mk.kind === 'lookout' ? 'Lookout' : 'Trail marker') + ' +' + MARKER_XP[mk.kind] + ' Hiking XP');
      saveDirty = true;
    }
  }
  teaser.classList.toggle('show', nearLook);
  saveT += dt;
  if (saveDirty && saveT > 1) { saveT = 0; save(); }
}

// ---------- camera follow ----------
// The camera sits on a boom behind the hiker. The boom is sampled against the heightfield and pulled in
// before it would enter a wall, so the view never clips into or looks through the terrain.
const lookAt = new THREE.Vector3(), desired = new THREE.Vector3(), tgt = new THREE.Vector3();
let boom = cam.dist;
const CAM_CLEAR = 0.5, BOOM_SAMPLES = 28;
function groundAround(x, z, r) {
  return Math.max(ground(x, z), ground(x + r, z), ground(x - r, z), ground(x, z + r), ground(x, z - r), 0);
}
function boomLimit(tx, ty, tz, dx, dy, dz, dist) {
  // first sample along the boom that is too close to the ground; returns the safe length
  let safe = dist;
  for (let i = 1; i <= BOOM_SAMPLES; i++) {
    const t = (i / BOOM_SAMPLES) * dist;
    const x = tx + dx * t, y = ty + dy * t, z = tz + dz * t;
    if (y < groundAround(x, z, 0.4) + CAM_CLEAR) { safe = Math.max(0.8, ((i - 1) / BOOM_SAMPLES) * dist - 0.2); break; }
  }
  return safe;
}
const lookUpAim = new THREE.Vector3();
function placeCamera(dt, snap) {
  cam.pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, cam.pitch));
  tgt.set(player.pos.x, player.pos.y + 1.35, player.pos.z);
  lookAt.lerp(tgt, snap ? 1 : 1 - Math.exp(-dt * 10));
  // look-up blend: 0 at the normal orbit, 1 once tilted ~20° up
  const up = sstep01(-cam.pitch / 0.35);
  const orbitPitch = Math.max(cam.pitch, -0.08);
  const cp = Math.cos(orbitPitch);
  let dx = -Math.sin(cam.yaw) * cp, dy = Math.sin(orbitPitch) + 0.35 / cam.dist - 0.3 * up, dz = -Math.cos(cam.yaw) * cp;
  const dl = Math.hypot(dx, dy, dz); dx /= dl; dy /= dl; dz /= dl;
  // looking up pulls the boom in close behind the hiker (and low, via the ground clamp below)
  const len = cam.dist * dl * (1 - 0.55 * up);
  const safe = boomLimit(lookAt.x, lookAt.y, lookAt.z, dx, dy, dz, len);
  // pull in immediately, ease back out
  boom = snap || safe < boom ? safe : boom + (safe - boom) * (1 - Math.exp(-dt * 2.5));
  boom = Math.min(boom, safe);
  desired.set(lookAt.x + dx * boom, lookAt.y + dy * boom, lookAt.z + dz * boom);
  const gy = groundAround(desired.x, desired.z, 0.5) + CAM_CLEAR;
  if (desired.y < gy) desired.y = gy;
  camera.position.copy(desired).add(kick.update(dt));
  if (up > 0) {
    // aim along the view yaw, tilted up by the (negative) pitch; blend from looking at the hiker
    const el = Math.max(0, -cam.pitch), ce = Math.cos(el);
    lookUpAim.set(camera.position.x + Math.sin(cam.yaw) * ce * 30, camera.position.y + Math.sin(el) * 30, camera.position.z + Math.cos(cam.yaw) * ce * 30);
    lookUpAim.x = lookAt.x + (lookUpAim.x - lookAt.x) * up; lookUpAim.y = lookAt.y + 0.25 + (lookUpAim.y - lookAt.y - 0.25) * up; lookUpAim.z = lookAt.z + (lookUpAim.z - lookAt.z) * up;
    camera.lookAt(lookUpAim);
  } else camera.lookAt(lookAt.x, lookAt.y + 0.25, lookAt.z);
}
function sstep01(t) { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); }
// does the segment from the camera to the hiker's head stay above the terrain? (used by tests)
function lineOfSight() {
  const a = camera.position, b = tgt; let minClear = Infinity;
  for (let i = 1; i < 40; i++) {
    const t = i / 40, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t;
    minClear = Math.min(minClear, y - ground(x, z));
  }
  return minClear;
}

// ---------- v0.7 gameplay loop: timed stretches, pickups, results, camp, unlocks, daily run ----------
function goTo(x, z, face) { if (hogs && hogs.riding) hogs.riding = false; swings.cancel(); moves.cancel(); player.carry.v = 0; player.vel.set(0, 0, 0); combo.end('teleport'); player.spawn(x, z); if (face !== undefined) { player.facing = face; cam.yaw = face; } placeCamera(0, true); }
let loop = null, loopUI = null;
if (DEM) {
  const t = demW.trail; let spawnIdx = 0; for (let k = 0; k < t.TX.length; k++) if (t.TX[k] === SPAWN.x && t.TZ[k] === SPAWN.z) { spawnIdx = k; break; }
  loop = new LoopGame({ scene, grad, demW, ground, waterAt, swingSites, player, combo, swings, quality, spawnIdx, sfx,
    emit: (it) => dust.emit(it.x, it.y, it.z, it.rare ? 14 : 6, { speed: 1.6, up: 2.2, life: 0.6 }) });
  const panel = document.getElementById('panel'), baseW = 172;
  loop.onGear = (e) => { panel.style.width = (baseW + (e.staminaMax - 100) * 1.6).toFixed(0) + 'px'; };
  loop.applyGear();
  loopUI = mountLoopUI(loop, { toast: showToast, sfx, journal: () => alive.journalHTML(),
    toCamp: () => { const c = loop.camp; goTo(c.x + Math.sin(c.face) * 4, c.z + Math.cos(c.face) * 4, c.face + Math.PI); },
    toGate: (i) => { if (loop.run) loop.cancelRun('left for another gate'); const g = loop.stretches[i].from; goTo(g.x - g.tx * 5, g.z - g.tz * 5, Math.atan2(g.tx, g.tz)); } });
}
// ---------- v0.12 wild boars + the hog rider (src/hog.js) ----------
let hogs = null, hogHintT = 0, hogToastT = 0, heartsT = 0, hoofPh = 0, swimSplashT = 0; const heartsEl = document.getElementById('hearts');
if (DEM && params.get('hogs') !== '0') {
  hogs = new Hogs({ scene, grad, demW, ground, waterAt, rocks, jungle, quality, player, sfx, obstacles: player.obstacles });
  hogs.stats.hints = 0; hogs.heartsAt = null;
  hogs.onTame = (b, kind) => { hogs.heartsAt = { x: b.x, y: b.y + 1.2, z: b.z }; heartsT = 1.6; heartsEl.classList.add('show'); sfx('hearts');
    dust.emit(b.x, b.y + 1.0, b.z, 18, { speed: 1.2, up: 2.8, life: 1.1, size: 1.3, r: 0.4, col: { r: 1, g: 0.42, b: 0.62 } });
    showToast((kind === 'apple' ? '🍎 Mountain apple' : '🍈 Guava') + '! The boar is your friend · E to ride'); };
  hogs.onCharge = (b) => { kick.kick(9, 0.07); dust.emit(b.x, b.y + 0.1, b.z, 16, { speed: 2.4, up: 1.6, life: 0.7, r: 0.6 }); };
  hogs.onCrash = (hits, b) => { for (const h of hits) dust.emit(h.x, h.y, h.z, 18, { speed: 2.8, up: 3.6, life: 0.9, size: 0.55, r: 0.6, col: { r: Math.min(1, h.c.r * 1.35 + 0.05), g: Math.min(1, h.c.g * 1.35 + 0.08), b: Math.min(1, h.c.b * 1.2) } });
    kick.kick(4.5, 0.07); sfx('crash'); combo.add('crash'); };
  hogs.onBail = () => { splashJuice(true, player.pos, player.water.level); sfx('splash', 0.9); showToast("Sploosh! Hogs don't swim. It trots back to the bank"); };
  hogs.onBlock = () => { sfx('grunt', 0.8); if (hogToastT <= 0) { hogToastT = 6; showToast('Too steep or rocky for the hog'); } };
}
function hogAct() {
  const c = hogs.context;
  if (c === 'feed') { const kind = loop.takeFruit(); if (kind) hogs.feed(kind); }
  else if (c === 'ride') { if (hogs.mount()) showToast('Hold on! Sprint to charge · E to hop off'); }
  else if (c === 'locked') { showToast('🐗 Reach the Shack to tame boars'); hogs.stats.hints++; }
  else if (c === 'nofruit') showToast('Find a guava or mountain apple to win it over');
}
function hogJuice(dt) {
  if (hogToastT > 0) hogToastT -= dt;
  if (hogs.hint) { if (hogHintT <= 0) { hogHintT = 10; hogs.stats.hints++; showToast('🐗 Reach the Shack to tame boars'); } }
  if (hogHintT > 0) hogHintT -= dt;
  if (heartsT > 0) { heartsT -= dt; const h = hogs.heartsAt, hp = tmpV.set(h.x, h.y + (1.6 - heartsT) * 0.5, h.z).project(camera);
    heartsEl.style.transform = 'translate(' + ((hp.x * 0.5 + 0.5) * innerWidth).toFixed(0) + 'px,' + ((-hp.y * 0.5 + 0.5) * innerHeight).toFixed(0) + 'px) translate(-50%,-100%)'; if (heartsT <= 0) heartsEl.classList.remove('show'); }
  if (!hogs.riding) return;
  const b = hogs.tame, v = b.v, fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
  kick.kick(2 + 5 * Math.min(1, Math.max(0, (v - 2.5) / 4.5)), 0);   // sustained FOV push with speed
  if (v > 2.2 && Math.random() < v / 7) dust.emit(b.x - fx * 0.7, b.y + 0.08, b.z - fz * 0.7, 1 + (v > 5.5 ? 1 : 0), { speed: 0.9, up: 1.1, life: 0.6, r: 0.35, dir: { x: -fx * 0.3, z: -fz * 0.3 } });
  const w = player.water; if (w.depth > 0.12 && v > 1 && Math.random() < 0.6) spray.emit(b.x + fx * 0.5, w.level + 0.05, b.z + fz * 0.5, 3, { speed: 1.6, up: 3.2, life: 0.6, r: 0.5 });
  const ph = Math.floor(b.phase / Math.PI); if (ph !== hoofPh) { hoofPh = ph; if (v > 1) sfx('hooves', v / 7); }
}

// ---------- v0.13 alive world: day/night, campfires, wildlife (src/alive.js) ----------
const alive = new Alive({ scene, sky, clouds, sea, terrain, river, sun, hemi, demW, ground, waterAt, quality, params, jungle });
alive.toast = showToast; alive.sfx = sfx;
let onboard = null;
const soundscape = new Soundscape();
// v0.13.2: journal notes show one at a time, at least 2.5 s apart (start to start), and never stack
const journalQ = []; let journalClock = 0, journalLast = -1e9;
function showJournal(t) { journalEl.textContent = t; journalEl.hidden = false; journalT = 3.2; journalLast = journalClock; }
alive.journalNote = (t) => { if (journalEl.hidden && !journalQ.length && journalClock - journalLast >= 2.5) showJournal(t); else journalQ.push(t); };
alive.journalQueue = journalQ;
const journalEl = document.createElement('div'); journalEl.id = 'journalnote'; journalEl.hidden = true; document.body.appendChild(journalEl); let journalT = 0;
alive.patchMaterials([charMesh, dog.mesh]);
{ const rp = alive.respawnPoint(); if (rp && params.get('reset') !== '1') { player.spawn(rp.x, rp.z); dog.place(rp.x - 2, rp.z - 2); } }
// ---------- v0.15 castaway onboarding + thirst/hunger ----------
const skipTitle = params.get('reset') === '1' || params.get('intro') === '0' || !DEM;
if (params.get('new') === '1') { loaded2.fresh = true; }
onboard = new Onboard({ scene, ground, waterAt, demW, alive, jungle, player, dog, params, touch: coarse || narrow(), toast: showToast,
  saved: SAVE2, fresh: loaded2.fresh, skipTitle,
  toGame: (pos) => { const zn = zoneById(SAVE2.zone); return utmToGame(zn, pos.e, pos.n); },
  placePlayer: (x, z, face) => { swings.cancel(); moves.cancel(); player.carry.v = 0; player.vel.set(0, 0, 0); player.spawn(x, z); if (face !== undefined) { player.facing = face; cam.yaw = face; } dog.place(x - 1.5, z - 1.5); placeCamera(0, true); } });
// v0.15 phone budget: the camp shares the gates' merged mesh (same toon material), and the opening props
// (pot, pack, smoke) ride in it too, so neither costs a draw call.
const mergedCamp = { src: null };
function mergeIntoGates() {
  if (!loop || !loop.gates || !loop.campMesh) return;
  const base = mergedCamp.base || (mergedCamp.base = loop.gates.geometry);
  const geos = [base, loop.campMesh.geometry];
  if (onboard && onboard.props) geos.push(onboard.props.geometry);
  const names = ['position', 'normal', 'color'];
  const arrs = {}; let nv = 0; const counts = geos.map((g) => g.attributes.position.count);
  for (const g of geos) if (g.index) console.warn('indexed geometry in merge');
  nv = counts.reduce((a, b) => a + b, 0);
  for (const n of names) { const size = 3, out = new Float32Array(nv * size); let o = 0; for (const g of geos) { if (g.attributes[n]) out.set(g.attributes[n].array, o * size); o += g.attributes.position.count; } arrs[n] = new THREE.BufferAttribute(out, size); }
  const geo = new THREE.BufferGeometry(); for (const n of names) geo.setAttribute(n, arrs[n]);
  geo.computeBoundingSphere(); geo.boundingSphere.radius += 50;
  const old = loop.gates.geometry; loop.gates.geometry = geo; if (old !== base) old.dispose();
  loop.gates.userData.tris = nv / 3;
  loop.campMesh.visible = false; if (onboard && onboard.props) onboard.props.visible = false;
  mergedCamp.src = loop.campMesh;
}
mergeIntoGates();
if (skipTitle && loaded2.fresh && DEM) { /* tests and ?intro=0: no opening, the objective line stays hidden until a real Start */ }
{ const el = document.createElement('div'); el.id = 'clock'; document.body.appendChild(el); alive.clockEl = el; el.hidden = !alive.cycle; alive.applyTime(); }

// ---------- v0.16 anime-summer look (src/look.js) ----------
{
  look.pollen = buildPollen(TIER.pollen, TIER.pollenBox); scene.add(look.pollen);
  const fa = [];
  if (DEM) { const F = demW.falls, b0 = demW.trail && trailPoint0();
    fa.push({ x: F.x, z: F.z, y: F.lip.y + 55, r: 70, w: 0.08 });
    if (b0) fa.push({ x: b0.x + seaDir0().x * 120, z: b0.z + seaDir0().z * 120, y: 140, r: 90, w: -0.06 });
    fa.push({ x: (F.x + (b0 ? b0.x : F.x)) / 2, z: (F.z + (b0 ? b0.z : F.z)) / 2, y: F.lip.y + 120, r: 110, w: 0.05 }); }
  else { const c = SPAWN || { x: 0, z: 0 }; fa.push({ x: c.x, z: c.z - 300, y: 160, r: 90, w: 0.07 }, { x: c.x + 250, z: c.z - 600, y: 220, r: 80, w: -0.06 }); }
  // keep every circle well above the highest ground under it (sampled round the ring)
  for (const A of fa) { let mx = ground(A.x, A.z); for (let k = 0; k < 24; k++) { const an = k / 24 * Math.PI * 2; for (const rr of [A.r * 0.5, A.r, A.r * 1.3]) mx = Math.max(mx, ground(A.x + Math.cos(an) * rr, A.z + Math.sin(an) * rr)); } A.y = Math.max(A.y, mx + 60); }
  look.flocks = new Flocks(scene, fa, TIER.flock);
  if (DEM) { const F = demW.falls, spots = [], rnd = (() => { let s = 5; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
    const nF = Math.max(6, Math.round(TIER.mist * 0.55));
    for (let i = 0; i < nF; i++) { const a = rnd() * 6.28, r = rnd() * 9; spots.push({ x: F.base.x + Math.cos(a) * r, y: F.base.y + 1 + rnd() * 4, z: F.base.z + Math.sin(a) * r, s: 5 + rnd() * 6, a: TIER.post ? 0.36 : 0.26, k: i % 2 }); } // high tier: the plunge mist reads a little more
    // ridge mist: the highest ground on a coarse grid, a little above it
    const E = demW.extent, cells = [];
    for (let j = 1; j < 12; j++) for (let i = 1; i < 12; i++) { const x = E * i / 12, z = E * j / 12, h = ground(x, z); if (h > 120) cells.push({ x, z, h }); }
    cells.sort((a, b) => b.h - a.h);
    for (const c of cells.slice(0, TIER.mist - nF)) spots.push({ x: c.x, y: c.h + 25 + rnd() * 30, z: c.z, s: 70 + rnd() * 50, a: 0.32, k: 0 });
    look.mist = buildMist(spots); scene.add(look.mist); }
  if (TIER.post) look.post = new Post(renderer);
  if (TIER.glow) look.glow = new SunGlow();
  for (const root of [charMesh, dog.mesh]) root.traverse((o2) => { if (o2.material) (Array.isArray(o2.material) ? o2.material : [o2.material]).forEach((q) => { q.userData.noGrade = true; }); });
  look.hooked = hookScene(scene, new Set([sky, look.pollen, look.mist].filter(Boolean)));
  // title screen: a Graphics button (Auto / Low / Mid / High), saved and applied on reload
  if (onboard && onboard.title) {
    const box = document.createElement('div'); box.className = 'snd gfx'; const b = document.createElement('button'); b.type = 'button'; b.id = 'gfxbtn';
    b.style.cssText = 'min-width:0;font-size:14px;padding:4px 10px;border-width:2px';
    const lbl = () => '🎨 Graphics: ' + (tierPick.auto ? 'Auto (' + tier + ')' : tier[0].toUpperCase() + tier.slice(1));
    b.textContent = lbl(); box.appendChild(b); onboard.title.appendChild(box);
    b.addEventListener('click', () => { const order = ['auto', 'low', 'mid', 'high'], cur = tierPick.auto ? 'auto' : tier, nx = order[(order.indexOf(cur) + 1) % order.length];
      saveTier(nx === 'auto' ? null : nx); const u = new URL(location.href); u.searchParams.delete('quality'); location.href = u.toString(); });
  }
}
function trailPoint0() { const t = demW.trail; return t && t.TX ? { x: t.TX[0], z: t.TZ[0] } : SPAWN; }
function seaDir0() { const t = demW.trail; if (!t || !t.TX) return { x: 0, z: 1 }; const n = Math.min(20, t.TX.length - 1), dx = t.TX[0] - t.TX[n], dz = t.TZ[0] - t.TZ[n], l = Math.hypot(dx, dz) || 1; return { x: dx / l, z: dz / l }; }
function lookUpdate(dt) {
  if (!(onboard && onboard.active)) alive.rate = 1;
  const u = look.pollen.material.uniforms, day = 1 - alive.state.night;
  look.wind = 1 + 0.45 * Math.sin(time * 0.37) + 0.25 * Math.sin(time * 1.13 + 1.7); LOOK.uWind.value = look.wind;
  u.uTime.value = time; u.uCam.value.copy(camera.position); u.uDay.value = day;
  sky.material.uniforms.uTime.value = time;
  if (look.flocks.mesh.visible) look.flocks.update(dt);
  if (look.mist) { look.mist.material.uniforms.uTime.value = time; const k = alive.state; look.mist.material.uniforms.uTint.value.setRGB(0.55 + 0.45 * day, 0.6 + 0.4 * day, 0.7 + 0.3 * day).multiplyScalar(Math.max(0.35, k.bright)); }
  heroAnim.wind && heroAnim.wind(dt, time, look.wind); dog.wind && dog.wind(dt, time, look.wind);
  if (jungle && jungle.U) jungle.U.uWind && (jungle.U.uWind.value = look.wind);
  look.hookT += dt; if (look.hookT > 3) { look.hookT = 0; look.hooked += hookScene(scene, new Set([sky, look.pollen, look.mist].filter(Boolean))); }
}
function lookHooks() {
  return {
    tier, auto: tierPick.auto, why: tierPick.why, cfg: { ...TIER }, get sun() { return { ...look.sun }; }, get rays() { return look.rays; }, get wind() { return look.wind; },
    get post() { return !!look.post; }, get adapt() { return look.adapt || null; }, get glow() { return look.glow ? { shown: look.glow.shown, vis: look.glow.vis } : null; }, get hooked() { return look.hooked; },
    get grade() { return LOOK.uGrade.value.toArray(); }, get fov() { return camera.fov; },
    get pollen() { return { n: look.pollen.geometry.attributes.position.count, visible: look.pollen.visible }; },
    get flocks() { return { n: look.flocks.n, visible: look.flocks.mesh.visible, pos: look.flocks.b.map((a) => ({ x: a.p.x, y: a.p.y, z: a.p.z })) }; },
    get mist() { return look.mist ? { n: look.mist.geometry.instanceCount, visible: look.mist.visible } : null; },
    get gov() { return govLevel; },
    // fraction of the sky between 3 and 45 degrees above the horizon (all the way round) that the cumulonimbus cover
    skyCoverage(lo = 3, hi = 45) {
      const rt = new THREE.WebGLRenderTarget(96, 96), cam2 = new THREE.PerspectiveCamera(90, 1, 0.1, 1000), px = new Uint8Array(96 * 96 * 4);
      const vis = scene.children.map((o) => o.visible); scene.children.forEach((o) => { o.visible = o === sky; });
      const fog = scene.fog; scene.fog = null; sky.material.uniforms.uCMask.value = 1; sky.position.set(0, 0, 0);
      const sl = Math.sin(lo * Math.PI / 180), sh = Math.sin(hi * Math.PI / 180); let n = 0, c = 0;
      for (let k = 0; k < 8; k++) { cam2.position.set(0, 0, 0); cam2.rotation.set(0.35, k * Math.PI / 4, 0, 'YXZ'); cam2.updateMatrixWorld();
        renderer.setRenderTarget(rt); renderer.render(scene, cam2); renderer.readRenderTargetPixels(rt, 0, 0, 96, 96, px);
        for (let i = 0; i < 96 * 96; i++) { const y = px[i * 4 + 1] / 255; if (y >= sl && y <= sh) { n++; if (px[i * 4] > 127) c++; } } }
      renderer.setRenderTarget(null); sky.material.uniforms.uCMask.value = 0; scene.fog = fog; scene.children.forEach((o, i) => { o.visible = vis[i]; }); rt.dispose();
      return n ? c / n : 0;
    },
  };
}
function lookRender(dt) {
  const day = Math.max(0, 1 - alive.state.night * 1.4) * (alive.weather === 'storm' ? 0 : 1);
  look.sunDir.copy(sun.position).normalize(); camera.updateMatrixWorld();
  const s = sunScreen(camera, look.sunDir, ground, look.sun);
  if (look.post) {
    const facing = s.on ? Math.min(1, Math.max(0, (s.front - 0.2) * 2)) : 0;
    look.rays += ((facing * day * 0.9) - look.rays) * Math.min(1, dt * 4);
    look.post.render(scene, camera, { sun: s.on ? new THREE.Vector2(s.x, s.y) : null, sunOn: facing * day, rays: look.rays, bloom: 0.6 + 0.4 * day });
  } else renderer.render(scene, camera);
  if (look.glow) look.glow.update(dt, s, day);
}

// ---------- loop ----------
const stats = { calls: 0, triangles: 0, frames: 0 };
let fpsAcc = 0, fpsN = 0, fpsShown = 0, time = 0;
let dogSwingSite = null; const tmpV = new THREE.Vector3(), UP_BARK = new THREE.Vector3(0, 0.25, 0);
function step(dt, draw = true) {
  dt = Math.min(dt, 0.1);
  time += dt;
  const inp0 = readInput();
  const cine = !!(onboard && onboard.inCine);
  const inp = cine ? { f: 0, s: 0, sprint: false, dive: false, sneak: false } : inp0;
  if (cine) { actionQueued = false; jumpQueued = false; slideQueued = false; }
  const fwd = { x: Math.sin(cam.yaw), z: Math.cos(cam.yaw) };
  const right = { x: -Math.cos(cam.yaw), z: Math.sin(cam.yaw) };
  const mv = { x: fwd.x * inp.f + right.x * inp.s, z: fwd.z * inp.f + right.z * inp.s };
  const anyInput = Math.hypot(inp.f, inp.s) > 0.1 || actionQueued || jumpQueued || slideQueued;
  heroAnim.pre();
  if (actionQueued) { actionQueued = false;
    const oc = onboard && onboard.context();
    if (oc) onboard.act(oc);
    else if (hogs && hogs.riding) hogs.dismount();
    else if (hogs && hogs.context && !swings.near && !swings.active && !moves.active) hogAct();
    else if (alive.context && !swings.near && !swings.active && !moves.active) alive.act();
    else if (!moves.active && !swings.mountedOrSwinging && !swings.near && inspectNow()) { /* v0.13.2: deliberate Inspect */ }
    else if (!moves.active) { if (swings.mountedOrSwinging) swings.release(!!inp.dive); else swings.action(); } }
  const riding = !!(hogs && hogs.riding);
  if (jumpQueued) { jumpQueued = false; if (riding) { /* no jumping off a galloping hog */ } else if (swings.mode === 'air') swings.dive(); else if (!swings.active) moves.jump(); }
  if (slideQueued) { const src = slideQueued; slideQueued = false; if (!swings.active && !riding) { if (src !== true && moves.mode !== 'slide' && !moves.canSlide()) { /* not a slide slope: C / the Slide button just crouch-sneaks */ } else moves.slide(); } }
  player.sneak = !!inp.sneak && !riding && !moves.active && !swings.active;
  swings.blocked = moves.active || riding;
  if (riding) {
    hogs.time = time; hogs.ride(dt, mv, !!inp.sprint);
    if (hogs.riding) { const b = hogs.tame; charMesh.position.set(b.x, b.y + b.bob + 0.04, b.z); charMesh.rotation.y = b.yaw; }
    swings.update(dt, mv);
  }
  else if (swings.active) swings.update(dt, mv);
  else if (moves.active) { moves.update(dt, mv); swings.update(dt, mv); }
  else { player.update(dt, mv, !!inp.sprint && !(loop && loop.noSprint)); swings.update(dt, mv); }
  const rideNow = !!(hogs && hogs.riding);
  heroAnim.post(dt, { state: player.state, speed: player.speed, input: anyInput, move: moves.active ? moves.mode : '', kind: moves.kind, swing: swings.active,
    ride: rideNow, rideBob: rideNow ? hogs.tame.bob : 0, rideLean: rideNow ? Math.min(1, hogs.tame.v / CHARGE_V) : 0 });
  if (fallsView && !fallsViewDone && Math.hypot(player.pos.x - fallsView.x, player.pos.z - fallsView.z) < 10) { fallsViewDone = true; heroAnim.queue('tada'); }
  const lead = onboard && onboard.mode !== 'intro' ? onboard.leadPoint() : null;
  const dogFar = lead && Math.hypot(dog.pos.x - player.pos.x, dog.pos.z - player.pos.z) > 11;
  dog.update(dt, lead && !dogFar ? { x: lead.x, z: lead.z, facing: player.facing, speed: 1.2 } : { x: player.pos.x, z: player.pos.z, facing: player.facing, speed: swings.active || moves.active ? 3 : player.speed }, { swing: swings.active ? (swings.site || dogSwingSite) : null, roosters,
    ride: rideNow ? { x: hogs.tame.x, z: hogs.tame.z, yaw: hogs.tame.yaw, v: hogs.tame.v } : null });
  if (hogs) { hogs.update(dt, { pos: player.pos, facing: player.facing, state: player.state, sneak: player.state === 'Sneaking' || player.state === 'Crouching', camp: loop ? loop.save.camp : TAME_CAMP, fruit: loop ? loop.fruit : 1, time, riding: hogs.riding }); hogJuice(dt); }
  if (player.sprintSwim && (swimSplashT -= dt) <= 0) { swimSplashT = 0.18; const f = player.facing; spray.emit(player.pos.x + Math.sin(f) * 0.7, player.water.level + 0.05, player.pos.z + Math.cos(f) * 0.7, 7, { speed: 1.7, up: 3.6, life: 0.6, r: 0.45 }); }
  if (swings.site) dogSwingSite = swings.site; else if (!swings.active) dogSwingSite = null;
  roosters.update(dt, player.pos);
  alive.update(dt, time, player, camera, { roosters, hogs });
  journalClock += dt;
  if (journalT > 0) { journalT -= dt; if (journalT <= 0) journalEl.hidden = true; }
  if (journalQ.length && journalEl.hidden && journalClock - journalLast >= 2.5) showJournal(journalQ.shift());
  if (barkT > 0) { barkT -= dt; const hp = dog.headWorld(tmpV).add(UP_BARK).project(camera); barkEl.style.transform = 'translate(' + ((hp.x * 0.5 + 0.5) * innerWidth).toFixed(0) + 'px,' + ((-hp.y * 0.5 + 0.5) * innerHeight).toFixed(0) + 'px) translate(-50%,-100%)'; barkEl.classList.toggle('show', barkT > 0 && hp.z < 1); } else if (barkEl.classList.contains('show')) barkEl.classList.remove('show');
  player.xpMult = combo.mult;
  combo.update(dt, { inMove: swings.active || moves.active, speed: player.speed });
  if (loop) { loop.update(dt, { time, air: moves.mode === 'air' || swings.mode === 'air', swing: swings.active, sprint: player.state === 'Running' || player.sprintSwim, ride: rideNow }); loopUI.update(dt); }
  if (comboLostT > 0) { comboLostT -= dt; if (comboLostT <= 0 && combo.count < 2) comboEl.className = ''; }
  // juice: slide dust + scrape, stretch while flying, particles
  if (moves.mode === 'slide') {
    const sp = moves.slideSpeed;
    if (Math.random() < Math.min(1, sp / 5)) dust.emit(player.pos.x, player.pos.y + 0.05, player.pos.z, 1 + (sp > 7 ? 1 : 0), { speed: 0.8, up: 0.9, life: 0.55, dir: { x: -moves.vel.x / Math.max(sp, 0.1) * 0.3, z: -moves.vel.z / Math.max(sp, 0.1) * 0.3 } });
    scrapeLevel(Math.min(1, sp / 9));
  }
  const airVy = swings.mode === 'air' ? swings.vel.y : moves.mode === 'air' ? moves.vel.y : 0;
  squash.update(dt, Math.min(0.12, Math.abs(airVy) * 0.015));
  dust.update(dt); spray.update(dt);
  updateJumpLabel();
  updatePrompt();
  updateMarkers(dt);
  if (demTerrain) demTerrain.update(player.pos.x, player.pos.z);
  placeCamera(dt, false);
  if (loop && loop.campMesh !== mergedCamp.src) mergeIntoGates();
  if (onboard && onboard.active) onboard.update(dt, camera);
  if (onboard && onboard.cam) { const c = onboard.cam; camera.position.set(c.x, c.y, c.z); camera.lookAt(c.tx, c.ty, c.tz); }
  if (onboard && onboard.lying > 0) { charMesh.rotation.x = -Math.PI / 2 * Math.min(1, onboard.lying * 1.6); charMesh.position.y = player.pos.y + 0.25; } else if (charMesh.rotation.x !== 0 && onboard) charMesh.rotation.x = 0;
  updateSound(dt);
  if (shotPose) { camera.position.set(shotPose.x, shotPose.y, shotPose.z); camera.lookAt(shotPose.tx, shotPose.ty, shotPose.tz); }
  trail.update(dt, time);
  const pw = player.water;
  river.update(time, { inWater: pw.depth > 0.15, level: pw.level, x: player.pos.x, z: player.pos.z, speed: player.speed });
  sky.position.copy(camera.position);
  trees.userData.player.set(player.pos.x, player.pos.y + 1.0, player.pos.z);
  if (jungle && loop) { const P = loop.save.pouch; jungle.fruitWant.guava = (P.guava || 0) < 5; jungle.fruitWant.apple = (P.apple || 0) < 5; }
  if (jungle) for (const pk of jungle.update(dt, time, player.pos, camera)) junglePick(pk);
  if (hogs) { camera.updateMatrixWorld(); hogs.draw(camera); }
  if (landmarks) landmarks.update(camera);
  if (rocks) rocks.update(dt, camera, time);
  // the jungle's triangle share pays for what is drawn on top of it: boulders (phone tier) and the landmark area you are in (both tiers)
  if (jungle && alive.mesh) phoneCut = Math.max(phoneCut, Math.ceil((alive.tris || 0) / 500) * 500); // v0.13: the alive mesh's triangles come out of the jungle's share
  if (jungle && (rocks || landmarks || phoneCut)) jungle.setTriBudget(jungle.triBase - phoneCut - Math.ceil((((rocks && quality === 'low') ? rocks.drawnTris : 0) + (landmarks ? landmarks.drawnTris * (quality === 'low' ? 2 : 1) : 0)) / 500) * 500); // phone: a landmark area takes twice its own triangles out of the jungle (it shrinks the jungle's near shell too), so it stays net-neutral // phone tier: boulders come out of the jungle's triangle share
  clouds.userData.face(camera);
  lookUpdate(dt);
  sea.material.uniforms.uTime.value = time;
  terrain.mesh.material.uniforms.uTime.value = time;
  if (shotPose) { charMesh.visible = false; dog.mesh.visible = false; }
  if (!draw) { updateHud(dt); return; }
  renderer.info.reset(); lookRender(dt);
  stats.calls = renderer.info.render.calls; stats.triangles = renderer.info.render.triangles; stats.frames++;
  // v0.10 phone frame governor: heavy terrain views (e.g. just before the first crossing) trim the jungle's share and the
  // soaring birds so the phone budget (31 calls, 97k triangles) holds everywhere, not just at the three test spots
  // (desktop high tier: the same trim keeps a margin under its 300k triangle ceiling)
  if (jungle) {
    const hiT = quality === 'low' ? 95500 : 286000, loT = quality === 'low' ? 92500 : 280000, cap = quality === 'low' ? 10000 : 32000; /* v0.16: the wider field of view needs a deeper phone trim */ // v0.13: desktop keeps more margin under 300k when the mid-valley landmarks are in view
    if (stats.triangles > hiT) phoneCut = Math.min(cap, phoneCut + Math.min(1500, stats.triangles - hiT + 500)); // capped: the jungle keeps at least its far shell
    else if (stats.triangles < loT && phoneCut > 0) phoneCut = Math.max(0, phoneCut - 250);
    if (quality === 'low') {
      // v0.12: one step at a time (soaring birds, then the wild boars, your own hog always shows, then the roosters, last the hiker's ink outline), and a step
      // only comes back when the calls it freed fit under 31 again, so the governor never flickers back over budget
      if (govMeasure) { govCost[govLevel] = Math.max(1, govMeasure - stats.calls); govMeasure = 0; }
      else if (stats.calls > 30 && govLevel < (hogs ? 8 : 2)) { govMeasure = stats.calls; setGov(++govLevel); }
      else if (govLevel > 0 && stats.calls + govCost[govLevel] <= 30) setGov(--govLevel); /* v0.14: keep one call of headroom under 31, so a rock or fish school coming into view never pushes a frame to 32 */ }
  }
  updateHud(dt);
}
let last = performance.now();
function frame(now) {
  const dt = (now - last) / 1000; last = now;
  step(dt);
  // v0.16: an auto-picked high tier that can't hold 20 fps in its first second drops the post chain (bloom/rays/flare) for the cheap glow
  if (look.post && tierPick.auto && !look.adapt) { look.adaptT = (look.adaptT || 0) + Math.min(dt, 1); look.adaptN = (look.adaptN || 0) + 1;
    if (look.adaptT > 1 && look.adaptN >= 3) { const f = look.adaptN / look.adaptT; look.adapt = f < 20 ? 'post off (' + f.toFixed(0) + ' fps)' : 'kept (' + f.toFixed(0) + ' fps)'; if (f < 20) { look.post = null; if (!look.glow) look.glow = new SunGlow(); } } }
  fpsAcc += dt; fpsN++;
  if (fpsAcc >= 0.5) {
    fpsShown = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
    if (fpsOn) fpsEl.textContent = fpsShown.toFixed(0) + ' fps · ' + stats.calls + ' calls · ' + (stats.triangles / 1000).toFixed(0) + 'k tris · ' + quality;
  }
  requestAnimationFrame(frame);
}

function particleScale() {
  const px = renderer.getDrawingBufferSize(new THREE.Vector2()).y / (2 * Math.tan(camera.fov * Math.PI / 360));
  dust.mat.uniforms.uPx.value = px; spray.mat.uniforms.uPx.value = px; if (look.pollen) look.pollen.material.uniforms.uPx.value = px;
}
particleScale();
function resize() {
  camera.aspect = innerWidth / innerHeight; kick.base = baseFov(); camera.fov = kick.base + kick.fov; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false); particleScale();
  updateTouchUI();
}
addEventListener('resize', resize);
addEventListener('pagehide', () => { if (saveDirty) save(); });

placeCamera(0, true);
if (!manual) requestAnimationFrame((t) => { last = t; frame(t); });
else step(1 / 30);

// DEM test hooks: decode values, chunk streaming, seams, measurements, activities, top-down view
function demHooks() {
  const t = demW.trail;
  return {
    file: demData.file, width: demData.width, mpp: demData.mpp, extent: demW.extent, s0: demW.s0, lattice: demW.NL,
    rawAt(r, c) { return demData.raw[r * demData.width + c]; },
    elevAt(r, c) { return demData.elev[r * demData.width + c]; },
    demAt: demW.demAt, groundAt: demW.ground, rawGround(x, z) { const i = Math.round(x / demW.s0), j = Math.round(z / demW.s0); return demW.raw[j * demW.NL + i]; },
    get chunks() { return { leaves: demTerrain.order.length, max: demTerrain.maxLeaves, slots: demTerrain.SLOTS, loads: demTerrain.loads, unloads: demTerrain.unloads, updates: demTerrain.updates, G: demTerrain.G, levels: demTerrain.K + 1, tris: demTerrain.order.length * demTerrain.I / 3 }; },
    seams() { return demTerrain.seamReport(); },
    beach() { return demW.measureBeach(); },
    falls: { x: demW.falls.x, z: demW.falls.z, drop: demW.falls.drop, lip: demW.falls.lip, base: demW.falls.base, osm: demW.falls.osmHeight },
    pools: demW.pools.map((p) => ({ x: p.x, z: p.z, r: p.r, level: p.level, depth: p.depth, kind: p.kind, s: p.s })),
    crossings: demW.crossings.map((c) => ({ x: c.x, z: c.z, kind: c.kind })),
    activities: acts.list.map((a) => ({ kind: a.kind, x: a.x, z: a.z, s: a.s, off: a.off })), maxGap: acts.maxGap, maxGapAt: acts.maxGapAt,
    trailLength: t.length, trailPoint(i) { i = Math.max(0, Math.min(t.TX.length - 1, i)); return { x: t.TX[i], z: t.TZ[i], s: t.TS[i] }; }, trailN: t.TX.length,
    trailArc(x, z) { return t.arc(x, z, 200); },
    beachPt: demW.beachPt, fallsPt: { x: demW.fallsPt.x, z: demW.fallsPt.z },
    stream: { n: demW.stream.n },
    topDown(px = 1024) {
      const e = demW.extent, oc = new THREE.OrthographicCamera(0, e, 0, -e, 1, 5000);
      oc.position.set(0, 3000, 0); oc.up.set(0, 0, -1); oc.lookAt(0, 0, 0);
      // left = west (x 0), top = north (z 0): map x -> screen x, z -> screen y downward
      oc.left = 0; oc.right = e; oc.top = 0; oc.bottom = -e; oc.position.set(0, 3000, 0); oc.updateProjectionMatrix();
      const fog = scene.fog; scene.fog = null; const fd = terrain.mesh.material.uniforms.uFogD.value; terrain.mesh.material.uniforms.uFogD.value = 0;
      const wf = river.water.mesh.material.uniforms.uFogD.value; river.water.mesh.material.uniforms.uFogD.value = 0;
      const old = demTerrain.split; demTerrain.split = 0.6; demTerrain.update(e / 2, e / 2, true);
      sky.visible = false; clouds.visible = false; charMesh.visible = false;
      renderer.setSize(px, px, false); renderer.render(scene, oc);
      const url = canvas.toDataURL('image/png');
      scene.fog = fog; terrain.mesh.material.uniforms.uFogD.value = fd; river.water.mesh.material.uniforms.uFogD.value = wf; demTerrain.split = old;
      sky.visible = true; clouds.visible = true; charMesh.visible = true; resize(); demTerrain.update(player.pos.x, player.pos.z, true);
      return url;
    },
  };
}

// v0.8: ripe mangoes (walk under the tree) and fallen java plums are food; shells go to a tally
// v0.13.2 deliberate discovery: Inspect when E / the context button has nothing else to do
var inspectT = 0;
function otherAction() { return (hogs && (hogs.riding || hogs.context)) || alive.context || swings.near || swings.mountedOrSwinging || swings.active || moves.active; }
function canInspect() { if (otherAction()) return false; inspectT -= 1; if (inspectT > 0 && alive._inspAt && Math.hypot(player.pos.x - alive._inspAt.x, player.pos.z - alive._inspAt.z) < 0.3 && Math.abs(player.facing - alive._inspFace) < 0.05) return alive._inspCache;
  inspectT = 6; alive._inspAt = { x: player.pos.x, z: player.pos.z }; alive._inspFace = player.facing; alive._inspCache = alive.inspectTarget(player, camera, { roosters, hogs }); return alive._inspCache; }
function inspectNow() { if (!alive.inspectTarget(player, camera, { roosters, hogs })) return false; const r = alive.inspect(player, camera, { roosters, hogs }); inspectT = 0;
  if (r && !r.isNew && alive.toast) alive.toast('🔍 ' + r.name + ' · already in your journal'); if (onboard && r) onboard.inspectedPlant(r); return true; }
function discoverPick(pk) {
  if (pk.kind === 'shell') { const k = pk.shell || 'puka'; return alive.discover(k === 'sunrise' ? 'puka' : k); }
  const key = pk.kind === 'apple' ? 'mtnapple' : pk.kind; return alive.discoverPlant(key, jungle.plantName ? jungle.plantName(key) : key);
}
function junglePick(pk) {
  if (onboard && pk.kind !== 'shell' && pk.food) onboard.eat(pk.food);
  const firstFind = discoverPick(pk); // v0.13.2: a first pick still gives its food/pouch, but shows only its one journal toast
  if (pk.pouch) { if (loop) loop.addPouch(pk.kind); const n = loop ? loop.save.pouch[pk.kind] : 1; player.stamina = Math.min(player.gear.staminaMax, player.stamina + pk.food);
    if (!firstFind) showToast((pk.kind === 'guava' ? '🍈 Guava' : '🍎 Mountain apple') + ' in your pouch (' + n + '/5)'); return; }
  if (pk.food) { player.stamina = Math.min(player.gear.staminaMax, player.stamina + pk.food); if (player.stamina > 0) player.exhausted = false; }
  const p = jungle.stats().picked;
  if (!firstFind) showToast(pk.kind === 'mango' ? 'Ripe mango! +' + pk.food + ' stamina' : pk.kind === 'javaplum' ? 'Java plum snack +' + pk.food + ' stamina' : 'Seashell! ' + p.shells + ' in your tally');
}

// ---------- v0.15 environmental sound ----------
const fallsPos = landmarks ? landmarks.list.find((l) => l.id === 'falls') : null;
let soundT = 0;
function shoreDist(x, z) { // metres to the sea, marching toward the shore normal
  const sd = alive.seaDir || { x: 0, z: -1 };
  for (let d = 0; d < 400; d += 6) { if (ground(x + sd.x * d, z + sd.z * d) < 0) return d; }
  return 400;
}
function surfaceAt(P) {
  const w = player.water; if (w && w.depth > 0.06) return 'water';
  const sh = shoreDist(P.x, P.z), y = ground(P.x, P.z);
  if (sh < 70 && y < 7) return 'sand';
  const sd = jungle && jungle.streamD ? jungle.streamD(P.x, P.z) : 999;
  if (sd < 7) return 'mud';
  const sl = demW && demW.slopeAt ? demW.slopeAt(P.x, P.z, 3) : 0;
  if (sl > 24) return 'rock';
  return 'leaves';
}
function updateSound(dt) {
  if (!DEM || !soundscape.ready) return;
  soundT += dt;
  if (soundT < 0.1 && soundscape._last) { soundscape.update({ ...soundscape._last, dt }); tickSave2(dt); return; }
  soundT = 0;
  const P = player.pos;
  const lc = jungle && jungle.lcAt ? jungle.lcAt(P.x, P.z) : null;
  const jg = lc && lc.ndvi != null ? Math.max(0.2, Math.min(1, lc.ndvi)) : 0.7;
  const e = { dt, pos: { x: P.x, z: P.z }, yaw: cam.yaw, speed: player.speed, phase: alive.phase, hour: alive.hour,
    shoreD: shoreDist(P.x, P.z), streamD: jungle && jungle.streamD ? jungle.streamD(P.x, P.z) : 999,
    fallsD: fallsPos ? Math.hypot(P.x - fallsPos.x, P.z - fallsPos.z) : 9999, jungle: jg, ridge: Math.max(0, Math.min(1, (P.y - 60) / 160)),
    agents: alive.agents, roosters: roosters.list, hogs: hogs ? hogs.boars : null, riding: !!(hogs && hogs.riding),
    dog: { x: dog.pos.x, z: dog.pos.z, dist: Math.hypot(dog.pos.x - P.x, dog.pos.z - P.z), speed: dog.v || 0 },
    surface: surfaceAt(P) };
  soundscape._last = e; soundscape.update(e); tickSave2(dt);
}

// ---------- v0.15 save v2: snapshot the live state (global + current zone) ----------
function save2() {
  if (!DEM) return;
  const s = SAVE2, G = s.global, zn = zoneById(s.zone || START_ZONE); s.zone = zn.id;
  G.player.skills = JSON.parse(JSON.stringify(player.skills));
  if (onboard) { G.player.thirst = +onboard.thirst.toFixed(3); G.player.hunger = +onboard.hunger.toFixed(3); }
  if (loop) { G.inventory.items = { ...loop.save.items }; G.inventory.pouch = { ...loop.save.pouch }; G.inventory.gear = { ...loop.save.gear }; G.amulets = loop.save.items.amulet || 0;
    G.progress = { camp: loop.save.camp, best: { ...loop.save.best }, daily: { ...loop.save.daily }, runs: loop.save.runs, hogBest: { ...(loop.save.hogBest || {}) } }; }
  G.inventory.sticks = alive.sticks; G.journal.seen = { ...alive.seen };
  G.settings = { sound: !sfxState.muted, volume: getVolume() };
  const z = zoneState(s, zn.id);
  z.markers = markers.filter((m) => m.done).map((m) => m.id); z.fires = alive.fires.slice(); z.respawn = alive.respawn; z.hour = +alive.hour.toFixed(3);
  z.pos = { ...islandPos(zn, player.pos.x, player.pos.z), facing: +player.facing.toFixed(3) };
  writeSave2(s);
}
let save2T = 0;
function tickSave2(dt) { save2T += dt; if (save2T > 2 || (onboard && onboard.saveSoon)) { save2T = 0; if (onboard) onboard.saveSoon = false; save2(); } }
addEventListener('pagehide', () => save2());

// hooks for the automated tests and clip capture
window.__game = {
  tier, look: lookHooks(),
  onboard, soundscape, save2, get save2Stored() { return localStorage.getItem(SAVE2_KEY); }, saveLoaded: { fresh: loaded2.fresh, migrated: loaded2.migrated },
  audioNodes,
  alive,
  quality,
  get pos() { return { x: player.pos.x, y: player.pos.y, z: player.pos.z }; },
  get state() { return player.state; },
  get slope() { return player.slopeDeg; },
  ground,
  stats,
  get fps() { return fpsShown; },
  skills: player.skills,
  get stamina() { return player.stamina; },
  set stamina(v) { player.stamina = v; player.exhausted = v <= 0; },
  get exhausted() { return player.exhausted; },
  get maxClimb() { return player.maxClimb; },
  get swimLimit() { return player.swimLimit; },
  get shore() { return player.shoreInfo(player.pos.x, player.pos.z).dist; },
  get currentHint() { return player.currentHint; },
  get currentShown() { return current.classList.contains('show'); },
  get teaserShown() { return teaser.classList.contains('show'); },
  get teaserText() { return teaser.textContent; },
  get camPos() { return { x: camera.position.x, y: camera.position.y, z: camera.position.z }; },
  get boom() { return boom; },
  valleyX, spawn: SPAWN,
  water(x, z) { return { ...waterAt(x, z) }; },
  get hikerWater() { return { ...player.water }; },
  get speed() { return player.speed; },
  river: river.info,
  riverPlan: DEM ? null : { zStart: riverPlan.zStart, zEnd: riverPlan.zEnd, zMouth: riverPlan.zMouth, basins: riverPlan.basins.map((b) => ({ ...b })) },
  level(z) { return riverPlan.level(z); },
  terrainMode: DEM ? 'dem' : 'procedural',
  dem: DEM ? demHooks() : null,
  jungle,
  rocks,
  landmarks: landmarks ? { list: landmarks.list.map((l) => ({ id: l.id, name: l.name, x: l.x, z: l.z, face: l.face, conf: l.conf, view: l.view && { ...l.view } })), stats: landmarks.stats, clearance: landmarks.clearance, caves: landmarks.caves, get shotOn() { return !!shotPose; }, get heroShown() { return charMesh.visible && dog.mesh.visible; },
    // stand at a landmark's matched camera spot (or any {x,y,z,tx,ty,tz}); the hiker waits 2 m behind so the terrain, jungle and rocks stream in around it
    shot(v) { if (typeof v === 'string') v = landmarks.by[v].view; if (!v) { shotPose = null; charMesh.visible = true; dog.mesh.visible = true; return null; }
      const dx = v.tx - v.x, dz = v.tz - v.z, dl = Math.hypot(dx, dz) || 1; goTo(v.x - dx / dl * 2, v.z - dz / dl * 2);
      shotPose = { x: v.x, y: v.y, z: v.z, tx: v.tx, ty: v.ty, tz: v.tz }; return { ...shotPose }; } } : null,
  get scene() { return scene; },
  get camera() { return camera; },
  reachable(x, z) { return trailPlan.isReachable(x, z); },
  get splashVisible() { return river.meshes.splash.visible; },
  // standing height of the hiker's body (outline hulls excluded)
  get hikerHeight() {
    charMesh.updateMatrixWorld(true); const b = new THREE.Box3(), tmp = new THREE.Box3();
    charMesh.traverse((o) => { if (o.isMesh && o.material.side !== THREE.BackSide) { o.geometry.computeBoundingBox(); b.union(tmp.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)); } });
    return b.max.y - b.min.y;
  },
  get hikerHeightSpec() { return HIKER_HEIGHT; },
  lineOfSight,
  markers,
  trailReachable: trailPlan.reachable,
  setSkill(sk, lv, xp = 0) { player.skills[sk].lv = lv; player.skills[sk].xp = xp; lastHud = ''; },
  save, loadSaved() { return localStorage.getItem(SAVE_KEY); },
  // run the real movement code on a synthetic inclined plane (slope in degrees, rising toward +x)
  simulateSlope({ deg, climbLv = 1, seconds = 3, stamina = STAMINA_MAX, dir = 1 }) {
    const tn = Math.tan(deg * Math.PI / 180);
    const p = new Player(buildHero(grad, 'low'), (x) => 50 + (x - 100) * tn, { x0: -1e4, x1: 1e4, z0: -1e4, z1: 1e4 });
    p.skills.Climbing.lv = climbLv; p.spawn(100, 0); p.stamina = stamina;
    const y0 = p.pos.y, states = new Set(); let minSt = p.stamina;
    for (let i = 0; i < Math.round(seconds * 30); i++) { p.update(1 / 30, { x: dir, z: 0 }, false); states.add(p.state); minSt = Math.min(minSt, p.stamina); }
    return { rise: p.pos.y - y0, states: [...states], maxClimb: p.maxClimb, stamina: p.stamina, minStamina: minSt };
  },
  // v0.12: real swim code on a synthetic still-water pool (no current, no shore): speed + stamina per second
  simulateSwim({ sprint = false, mask = false, seconds = 3, stamina = STAMINA_MAX, swimLv = 1 }) {
    const p = new Player(buildHero(grad, 'low'), () => -3, { x0: -1e4, x1: 1e4, z0: -1e4, z1: 1e4 });
    p.waterAt = () => ({ depth: 3, level: 0, kind: 'river', cur: 0, fx: 0, fz: 0, bx: 0, bz: 0 });
    p.gear = { ...p.gear, swimMul: mask ? 1.6 : 1 }; p.skills.Swimming.lv = swimLv; p.spawn(100, 0); p.stamina = stamina;
    const x0 = p.pos.x, n = Math.round(seconds * 30), states = new Set(); let ss = false;
    for (let i = 0; i < n; i++) { p.update(1 / 30, { x: 1, z: 0 }, sprint); states.add(p.state); ss = ss || p.sprintSwim; }
    return { speed: (p.pos.x - x0) / seconds, drain: (stamina - p.stamina) / seconds, states: [...states], sprintSwim: ss, phase: p.phase / seconds };
  },
  hogs: hogs && {
    get list() { return hogs.boars.map((b) => ({ i: b.i, x: b.x, y: b.y, z: b.z, yaw: b.yaw, mode: b.mode, aware: b.aware, v: b.v, d: b.d, active: b.active, home: { x: b.home.x, z: b.home.z, lc: b.home.lc } })); },
    get stats() { return { ...hogs.stats }; }, get context() { return hogs.context; }, get riding() { return hogs.riding; }, get hint() { return hogs.hint; },
    get tame() { return hogs.tame ? hogs.tame.i : -1; }, get drawn() { return hogs.drawn; }, get visible() { return hogs.mesh.visible; }, get tris() { return hogs.tris; }, get hidden() { return hogs.hidden; },
    get speed() { return hogs.speed; }, get charging() { return hogs.charging; }, get lastCrash() { return hogs.lastCrash; }, get heartsShown() { return heartsEl.classList.contains('show'); },
    get prompt() { return promptEl.classList.contains('show') ? promptEl.textContent.trim() : ''; }, get grabLabel() { return grabBtn.classList.contains('show') ? grabBtn.textContent : ''; },
    RIDE_V, CHARGE_V, HOG_MAX_V, TAME_CAMP, NOISE, SNEAK, SPRINT, SWIM, SPRINT_SWIM,
    // put boar i somewhere (facing yaw), calm
    place(i, x, z, yaw = 0) { const b = hogs.boars[i]; b.x = x; b.z = z; b.y = ground(x, z); b.yaw = yaw; b.mode = b === hogs.tame ? 'tame' : 'root'; b.aware = 0; b.v = 0; b.wx = x; b.wz = z; b.wT = 99; b.home = { ...b.home, x, z }; },
    brushSpots(x, z, R) { return jungle.brushSpots(x, z, R); }, fruitTrees(x, z, R) { return jungle.fruitTrees(x, z, R); },
    get trampled() { return jungle.trampled; },
    rockAt(x, z) { return hogs.rockAt(x, z); }, slopeDeg(x, z) { return hogs.slopeDeg(x, z); },
  },
  cam,
  setVirtualInput(v) { virtual = v; },
  teleport(x, z) { if (hogs && hogs.riding) hogs.riding = false; swings.cancel(); moves.cancel(); player.carry.v = 0; player.vel.set(0, 0, 0); combo.end('teleport'); player.spawn(x, z); placeCamera(0, true); },
  press(name) { if (name === 'jump' || name === 'dive') jumpQueued = true; else if (name === 'slide') slideQueued = true; else if (name === 'grab') actionQueued = true; },
  get move() { return { mode: moves.mode, kind: moves.kind, diving: moves.diving, vel: { x: moves.vel.x, y: moves.vel.y, z: moves.vel.z }, slideSpeed: moves.slideSpeed, last: moves.last, diveAvailable: moves.diveAvailable(), canSlide: moves.canSlide() }; },
  get combo() { return { count: combo.count, mult: combo.mult, timer: combo.timer, best: combo.best, lost: combo.lostCount, moves: [...combo.moves], shown: comboEl.classList.contains('show'), text: comboEl.textContent.replace(/\s+/g, ' ').trim() }; },
  get carry() { return { ...player.carry }; },
  get vel() { return { x: player.vel.x, z: player.vel.z }; },
  get facing() { return player.facing; }, set facing(v) { player.facing = v; },
  get fx() { return { dust: dust.alive, spray: spray.alive, squash: squash.s, fovKick: kick.fov }; },
  get audio() { return { ready: sfxState.ready, muted: sfxState.muted, played: { ...sfxState.played } }; },
  slideLimits: { min: SLIDE_MIN, max: SLIDE_MAX }, diveMin: DIVE_MIN, comboWindow: COMBO_WINDOW,
  get view() { const d = camera.getWorldDirection(new THREE.Vector3()), p = camera.position;
    return { elevDeg: Math.asin(d.y) * 180 / Math.PI, pitch: cam.pitch, pitchMin: PITCH_MIN, camY: p.y, clear: p.y - ground(p.x, p.z), clearAround: p.y - groundAround(p.x, p.z, 0.5), distToHiker: Math.hypot(p.x - player.pos.x, p.y - player.pos.y - 1.35, p.z - player.pos.z) }; },
  slopeDeg(x, z) { return moves.slopeAt(x, z).deg; },
  fxBurst() { const p = player.pos; spray.emit(p.x + 3, p.y, p.z + 3, 60, { speed: 3, up: 7, life: 2.5 }); dust.emit(p.x, p.y, p.z, 20, { speed: 1.5, up: 1.5, life: 2.5 }); },
  debugView(px, py, pz, tx, ty, tz) {
    camera.position.set(px, py, pz); camera.lookAt(tx, ty, tz);
    sky.position.copy(camera.position); clouds.userData.face(camera); renderer.render(scene, camera);
  },
  // rope swings
  swings: swingSites.map((s) => ({ id: s.id, pool: s.pool, u: s.u, deck: s.deck, grabAt: s.grabAt, vv: s.vv, anchor: { x: s.anchor.x, y: s.anchor.y, z: s.anchor.z }, theta0: s.theta0, hookTh: s.hookTh,
    limb: { mid: { ...s.limb.mid }, to: { ...s.limb.to } }, trunk: s.trunk, ropeL: ROPE_L, hang: HANG, farEdge: s.farEdge, D: s.D })),
  get swing() { return { mode: swings.mode, site: swings.site && swings.site.id, th: swings.th, w: swings.w, near: swings.near && swings.near.id, last: swings.last, swings: swings.swings, landed: swings.landed }; },
  action() { actionQueued = true; },
  ropeEnd(i) { const s = swingSites[i], e = ropeEnd(s, s.rope.th); return { x: e.x, y: e.y, z: e.z, hooked: s.rope.hooked }; },
  get swingVel() { return { x: swings.vel.x, y: swings.vel.y, z: swings.vel.z }; },
  get promptShown() { return promptEl.classList.contains('show') && getComputedStyle(promptEl).display !== 'none'; },
  get promptText() { return promptEl.textContent.replace(/\s+/g, ' ').trim(); },
  get grabShown() { return getComputedStyle(grabBtn).display !== 'none'; },
  swingXP: SWING_XP,
  set swingsVisible(v) { swingBuilt.group.visible = v; },
  swingTris: swingBuilt.tris,
  banyans: swingBuilt.banyans,
  // step the game n times; draw=false skips rendering (fast simulation for tests)
  advance(dt, n = 1, draw = true) { for (let i = 0; i < n; i++) step(dt, draw && i === n - 1); },
  // v0.6 hero + dog
  hero: {
    get anim() { return heroAnim.anim; }, get emote() { return heroAnim.emote; }, get pending() { return heroAnim.pending; }, get played() { return { ...heroAnim.played }; },
    play(n) { heroAnim.play(n); }, queue(n) { heroAnim.queue(n); }, crouch() { heroAnim.crouch(); }, forceCrouch(on) { heroAnim.crouchT = on ? 1e9 : 0; },
    get tris() { return charMesh.userData.tris; }, get meshes() { const r = []; charMesh.traverse((o) => { if (o.isMesh) r.push({ name: o.name, type: o.type, geo: o.geometry.type, skinned: !!o.isSkinnedMesh }); }); return r; },
    get hips() { const b = charMesh.userData.bones[0]; return { y: b.position.y, x: b.position.x }; },
    get hairMotion() { return heroAnim.hairOffset(); },
    get handR() { const v = new THREE.Vector3(); charMesh.userData.bones[charMesh.userData.B.handR].getWorldPosition(v); return { x: v.x, y: v.y, z: v.z }; },
    get headTop() { const v = new THREE.Vector3(); charMesh.userData.bones[charMesh.userData.B.hTop].getWorldPosition(v); return { x: v.x, y: v.y, z: v.z }; },
    set nextVariation(s) { heroAnim.nextVar = s; heroAnim.idleT = 0; },
    comboAdd(move = 'test') { combo.add(move); }, comboEnd() { combo.end('test'); },
  },
  loop: loop && {
    get checkpoints() { return loop.cps.map((c) => ({ i: c.i, k: c.k, name: c.name, x: c.x, z: c.z, tx: c.tx, tz: c.tz })); },
    get pouch() { return { ...loop.save.pouch }; }, addPouch(k, n = 1) { let a = 0; for (let i = 0; i < n; i++) a += loop.addPouch(k) ? 1 : 0; return a; },
    // anti-cheat probe: bank a run of stretch i with a given time, on foot or mounted, all checkpoints passed
    testRun(i, time, mounted = false) { loop.startRun(i); loop.run.time = time; loop.run.mounted = mounted; loop.run.next = loop.stretches[i].marks.length; return loop.finishRun(); },
    get stretches() { return loop.stretches.map((s) => ({ i: s.i, len: s.len, par: s.par, from: s.from.i, to: s.to.i, minTime: s.minTime, hogMinTime: s.hogMinTime, marks: s.marks.map((m) => ({ x: m.x, z: m.z, k: m.k })) })); }, get cleaned() { return loop.cleaned; },
    get run() { return loop.run && { ...loop.run, items: { ...loop.run.items } }; }, get last() { return loop.lastResult; },
    get save() { return JSON.parse(JSON.stringify(loop.save)); }, get stored() { return localStorage.getItem(LOOP_KEY); },
    get items() { return loop.items.map((it) => ({ kind: it.kind, x: it.x, y: it.y, z: it.z, s: it.s, rare: it.rare || '', got: it.got, dailyOnly: !!it.dailyOnly })); },
    get drawn() { return { pickups: loop.pick.count, amulets: loop.am[0].count, rare: loop.am[1].count, tris: [loop.amGeo[0].userData.tris, loop.amGeo[1].userData.tris] }; },
    get camp() { return { ...loop.camp, level: loop.save.camp, tris: loop.campMesh.userData.tris }; }, get eff() { return loop.eff; }, get gullies() { return loop.gullies; },
    get daily() { return { ...loop.daily }; }, get nearGate() { return loop.nearGate; }, get noSprint() { return loop.noSprint; }, get grabR() { return swings.grabR; },
    get hanakoa() { return { ...loop.hanakoa }; }, get lastShare() { return loopUI.lastShare; },
    computeStars, isUnlocked, dailyFor, shareText, hstDate, gearEffects, GEAR, CAMP,
    unlocked: (i) => isUnlocked(loop.save, i), buy: (id) => loop.buy(id), onFall: (d) => loop.onFall(d),
    grant(items) { for (const [k, n] of Object.entries(items)) loop.save.items[k] = (loop.save.items[k] || 0) + n; loop.persist(); },
    setBest(i, b) { loop.save.best[i] = b; loop.persist(); }, setCamp(n) { loop.save.camp = n; loop.buildCamp(); loop.persist(); },
    setGear(g) { loop.save.gear = { ...g }; loop.applyGear(); loop.persist(); }, armDaily() { loop.dailyArmed = true; }, set freeze(v) { loop.freeze = v; },
    openCamp() { loopUI.openCamp(); }, closeCamp() { loopUI.closeCamp(); }, toCamp() { const c = loop.camp; goTo(c.x + Math.sin(c.face) * 4, c.z + Math.cos(c.face) * 4, c.face + Math.PI); },
    toGate(i) { if (loop.run) loop.cancelRun('left for another gate'); const g = loop.stretches[i].from; goTo(g.x - g.tx * 5, g.z - g.tz * 5, Math.atan2(g.tx, g.tz)); },
    showCard(res) { loopUI.showCard(res); }, get stamina() { return player.stamina; }, set stamina(v) { player.stamina = v; }, get swimming() { return player.state === 'Swimming'; },
  },
  dog: {
    get pos() { return { x: dog.pos.x, y: dog.pos.y, z: dog.pos.z }; }, get state() { return dog.state; }, get stats() { return { ...dog.stats }; }, get paddling() { return dog.paddling; },
    get dist() { return Math.hypot(dog.pos.x - player.pos.x, dog.pos.z - player.pos.z); }, place(x, z) { dog.place(x, z); }, get waitAt() { return dog.waitAt; },
    get tris() { return dog.mesh.userData.tris; }, get barkShown() { return barkEl.classList.contains('show'); },
  },
  roosters: { get list() { return roosters.list.map((c) => ({ x: c.x, z: c.z, state: c.state, flights: c.flights })); }, tris: roosters.tris, count: roosters.list.length, place(i, x, z) { const c = roosters.list[i]; c.x = x; c.z = z; } },
};
