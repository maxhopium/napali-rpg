import * as THREE from 'three';
import { SUN, FOG_COLOR, FOG_DENSITY, BOUNDS, makeHeightFn, buildTerrain, buildTrees, buildSky, buildClouds, buildSea, makeToonGradient } from './world.js';
import { buildCharacter, Player, STAMINA_MAX, xpNeeded, maxClimbDeg, HIKER_HEIGHT } from './player.js';
import { planTrail, buildMarkers } from './trail.js';
import { buildRiver, makeWaterQuery } from './river.js';
import { planSwings, buildSwings, Swings, SWING_XP, ROPE_L, HANG, ropeEnd } from './swing.js';
import { Moves, SLIDE_MIN, SLIDE_MAX, DIVE_MIN } from './moves.js';
import { Combo, COMBO_WINDOW } from './combo.js';
import { Particles, Squash, CamKick } from './fx.js';
import { unlockAudio, sfx, scrapeLevel, toggleMute, sfxState } from './audio.js';

const params = new URLSearchParams(location.search);
const coarse = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const narrow = () => innerWidth <= 760;
const autoLow = coarse || narrow() || (navigator.hardwareConcurrency || 8) <= 4;
const quality = params.get('quality') === 'high' ? 'high' : params.get('quality') === 'low' ? 'low' : (autoLow ? 'low' : 'high');
const manual = params.get('manual') === '1';
const seed = parseInt(params.get('seed') || '1337', 10) || 1337;
const SAVE_KEY = 'napali-rpg:v1:' + seed;
if (params.get('reset') === '1') { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* storage blocked */ } }

// ---------- renderer ----------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality === 'high', powerPreference: 'high-performance' });
const dprCap = quality === 'high' ? 2 : 1.5;
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dprCap));
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.15, 20000);

// lights for the toon materials (character + trees)
const sun = new THREE.DirectionalLight(0xfff4dc, 2.6);
sun.position.copy(SUN).multiplyScalar(100);
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xc4ecff, 0x3d6b45, 1.1));

// ---------- world ----------
const sample = makeHeightFn(seed);
const riverPlan = sample.river;
const terrain = buildTerrain((x, z) => sample(x, z), quality, riverPlan);
scene.add(terrain.mesh);
const ground = terrain.ground;
const grad = makeToonGradient();
const trees = buildTrees(ground, quality, grad, riverPlan); scene.add(trees);
const waterAt = makeWaterQuery(riverPlan, ground);
const river = buildRiver(riverPlan, ground, quality); scene.add(river.group);
const sea = buildSea(ground); scene.add(sea);
const sky = buildSky(); scene.add(sky);
const clouds = buildClouds(seed + 2); scene.add(clouds);

const charMesh = buildCharacter(grad); scene.add(charMesh);
const player = new Player(charMesh, ground, BOUNDS);
// spawn partway down-valley on the floor, with the beach ~100 m ahead
function valleyX(z) { return riverPlan.riverX(z); }
player.waterAt = waterAt;
const SPAWN = { x: valleyX(120) + 16, z: 120 };
player.spawn(SPAWN.x, SPAWN.z);

// ---------- rope swings over the river pools ----------
const swingSites = planSwings(riverPlan, ground, waterAt);
const swingBuilt = buildSwings(swingSites, grad, { ground, waterAt, river: riverPlan, quality }); scene.add(swingBuilt.group);
const swings = new Swings(swingSites, swingBuilt, player, waterAt, riverPlan);
let actionQueued = false, jumpQueued = false, slideQueued = false, jumpTouch = false;

// ---------- movement moves, combo and juice ----------
const moves = new Moves(player, waterAt, BOUNDS);
const combo = new Combo();
const dust = new Particles({ count: 96, color: '#e4cf9f', rim: '#9c8257', gravity: 2.5, drag: 2.2, size: 0.45 });
const spray = new Particles({ count: 128, color: '#ffffff', rim: '#9fe3ea', gravity: 9.8, drag: 0.8, size: 0.26 });
scene.add(dust.points); scene.add(spray.points);
const squash = new Squash(charMesh.userData.body);
const kick = new CamKick(camera);
const MOVE_XP = { dive: 4, slide: 3, slidejump: 2, miss: 2 };

// ---------- trail markers + lookout ----------
const trailPlan = planTrail(ground, SPAWN, undefined, waterAt);
const markers = trailPlan.markers.map((mk, i) => ({ ...mk, id: mk.kind + i, done: false }));
const trail = buildMarkers(ground, markers, grad, river.rocks); scene.add(trail.group);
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
addEventListener('keydown', (e) => {
  unlockAudio(); // first key press is a user gesture: safe to start WebAudio
  const k = e.key.toLowerCase();
  if (k === 'f') { toggleFps(); return; }
  if (k === 'm') { setMuteUI(toggleMute()); return; }
  if (k === ' ' && !e.repeat) jumpQueued = true;
  if ((k === 'c' || k === 'control') && !e.repeat) { slideQueued = true; e.preventDefault(); }
  if (k === 'e') { if (!e.repeat) actionQueued = true; return; }
  keys.add(k);
  if (k.startsWith('arrow') || k === ' ') e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());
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
  return { f, s, sprint: keys.has('shift') || sprintTouch, dive: keys.has(' ') || jumpTouch };
}

// touch sprint button (hold)
let sprintTouch = false;
const sprintBtn = document.getElementById('sprint');
sprintBtn.addEventListener('pointerdown', (e) => { sprintTouch = true; sprintBtn.setPointerCapture(e.pointerId); sprintBtn.classList.add('on'); e.preventDefault(); });
const sprintEnd = () => { sprintTouch = false; sprintBtn.classList.remove('on'); };
sprintBtn.addEventListener('pointerup', sprintEnd); sprintBtn.addEventListener('pointercancel', sprintEnd);

// touch grab / let-go button
const grabBtn = document.getElementById('grab'), promptEl = document.getElementById('prompt');
grabBtn.addEventListener('pointerdown', (e) => { actionQueued = true; e.preventDefault(); e.stopPropagation(); });
// touch Jump/Dive (hold = dive held for a swing release) and Slide buttons, plus the mute toggle
const jumpBtn = document.getElementById('jump'), slideBtn = document.getElementById('slide'), muteBtn = document.getElementById('mute');
jumpBtn.addEventListener('pointerdown', (e) => { jumpQueued = true; jumpTouch = true; jumpBtn.setPointerCapture(e.pointerId); jumpBtn.classList.add('on'); e.preventDefault(); e.stopPropagation(); });
const jumpEnd = () => { jumpTouch = false; jumpBtn.classList.remove('on'); };
jumpBtn.addEventListener('pointerup', jumpEnd); jumpBtn.addEventListener('pointercancel', jumpEnd);
slideBtn.addEventListener('pointerdown', (e) => { slideQueued = true; e.preventDefault(); e.stopPropagation(); });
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
swings.onRelease = (site, speed) => { combo.add('swing'); sfx('whoosh', Math.min(1, speed / 9)); };
swings.onLand = (outcome, site, xp) => {
  const p = player.pos, v = swings.last.vel, hs = Math.hypot(v.x, v.z);
  if (outcome === 'far') { showToast('Rope swing! +' + xp + ' Climbing XP'); combo.add('land'); landJuice(-v.y, hs, p); }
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
  const on = swings.mountedOrSwinging ? 'let go' : swings.near ? 'grab' : '';
  if (on === lastPrompt) return;
  lastPrompt = on;
  promptEl.classList.toggle('show', !!on); grabBtn.classList.toggle('show', !!on);
  if (on) { promptEl.lastChild.textContent = ' to ' + on; grabBtn.textContent = on === 'grab' ? 'Grab' : 'Let go'; grabBtn.classList.toggle('on', on === 'let go'); }
}
const hint = document.getElementById('hint');
setTimeout(() => { hint.style.opacity = '0'; }, 9000);
let lastHud = '', currentT = 0;
function updateHud(dt) {
  const sk = player.skills;
  const txt = player.activeSkill + '|' + player.state + '|' + Math.round(player.stamina) + '|' + player.exhausted + '|' +
    Object.keys(sk).map((k) => sk[k].lv + ':' + Math.floor(sk[k].xp)).join(',');
  if (txt !== lastHud) {
    lastHud = txt;
    stateEl.textContent = player.exhausted ? player.state + ' · winded' : player.state;
    const f = player.stamina / STAMINA_MAX;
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

// ---------- loop ----------
const stats = { calls: 0, triangles: 0, frames: 0 };
let fpsAcc = 0, fpsN = 0, fpsShown = 0, time = 0;
function step(dt, draw = true) {
  dt = Math.min(dt, 0.1);
  time += dt;
  const inp = readInput();
  const fwd = { x: Math.sin(cam.yaw), z: Math.cos(cam.yaw) };
  const right = { x: -Math.cos(cam.yaw), z: Math.sin(cam.yaw) };
  const mv = { x: fwd.x * inp.f + right.x * inp.s, z: fwd.z * inp.f + right.z * inp.s };
  if (actionQueued) { actionQueued = false; if (!moves.active) { if (swings.mountedOrSwinging) swings.release(!!inp.dive); else swings.action(); } }
  if (jumpQueued) { jumpQueued = false; if (swings.mode === 'air') swings.dive(); else if (!swings.active) moves.jump(); }
  if (slideQueued) { slideQueued = false; if (!swings.active) moves.slide(); }
  swings.blocked = moves.active;
  if (swings.active) swings.update(dt, mv);
  else if (moves.active) { moves.update(dt, mv); swings.update(dt, mv); }
  else { player.update(dt, mv, !!inp.sprint); swings.update(dt, mv); }
  player.xpMult = combo.mult;
  combo.update(dt, { inMove: swings.active || moves.active, speed: player.speed });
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
  placeCamera(dt, false);
  trail.update(dt, time);
  const pw = player.water;
  river.update(time, { inWater: pw.depth > 0.15, level: pw.level, x: player.pos.x, z: player.pos.z, speed: player.speed });
  sky.position.copy(camera.position);
  trees.userData.player.set(player.pos.x, player.pos.y + 1.0, player.pos.z);
  clouds.userData.face(camera);
  sea.material.uniforms.uTime.value = time;
  terrain.mesh.material.uniforms.uTime.value = time;
  if (!draw) { updateHud(dt); return; }
  renderer.render(scene, camera);
  stats.calls = renderer.info.render.calls; stats.triangles = renderer.info.render.triangles; stats.frames++;
  updateHud(dt);
}
let last = performance.now();
function frame(now) {
  const dt = (now - last) / 1000; last = now;
  step(dt);
  fpsAcc += dt; fpsN++;
  if (fpsAcc >= 0.5) {
    fpsShown = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
    if (fpsOn) fpsEl.textContent = fpsShown.toFixed(0) + ' fps · ' + stats.calls + ' calls · ' + (stats.triangles / 1000).toFixed(0) + 'k tris · ' + quality;
  }
  requestAnimationFrame(frame);
}

function particleScale() {
  const px = renderer.getDrawingBufferSize(new THREE.Vector2()).y / (2 * Math.tan(camera.fov * Math.PI / 360));
  dust.mat.uniforms.uPx.value = px; spray.mat.uniforms.uPx.value = px;
}
particleScale();
function resize() {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false); particleScale();
  updateTouchUI();
}
addEventListener('resize', resize);
addEventListener('pagehide', () => { if (saveDirty) save(); });

placeCamera(0, true);
if (!manual) requestAnimationFrame((t) => { last = t; frame(t); });
else step(1 / 30);

// hooks for the automated tests and clip capture
window.__game = {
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
  riverPlan: { zStart: riverPlan.zStart, zEnd: riverPlan.zEnd, zMouth: riverPlan.zMouth, basins: riverPlan.basins.map((b) => ({ ...b })) },
  level(z) { return riverPlan.level(z); },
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
    const p = new Player(buildCharacter(grad), (x) => 50 + (x - 100) * tn, { x0: -1e4, x1: 1e4, z0: -1e4, z1: 1e4 });
    p.skills.Climbing.lv = climbLv; p.spawn(100, 0); p.stamina = stamina;
    const y0 = p.pos.y, states = new Set(); let minSt = p.stamina;
    for (let i = 0; i < Math.round(seconds * 30); i++) { p.update(1 / 30, { x: dir, z: 0 }, false); states.add(p.state); minSt = Math.min(minSt, p.stamina); }
    return { rise: p.pos.y - y0, states: [...states], maxClimb: p.maxClimb, stamina: p.stamina, minStamina: minSt };
  },
  cam,
  setVirtualInput(v) { virtual = v; },
  teleport(x, z) { swings.cancel(); moves.cancel(); player.carry.v = 0; player.vel.set(0, 0, 0); combo.end('teleport'); player.spawn(x, z); placeCamera(0, true); },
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
};
