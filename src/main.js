import * as THREE from 'three';
import { SUN, FOG_COLOR, FOG_DENSITY, BOUNDS, makeHeightFn, buildTerrain, buildTrees, buildSky, buildClouds, buildSea, makeToonGradient } from './world.js';
import { buildCharacter, Player } from './player.js';

const params = new URLSearchParams(location.search);
const coarse = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const narrow = () => innerWidth <= 760;
const autoLow = coarse || narrow() || (navigator.hardwareConcurrency || 8) <= 4;
const quality = params.get('quality') === 'high' ? 'high' : params.get('quality') === 'low' ? 'low' : (autoLow ? 'low' : 'high');
const manual = params.get('manual') === '1';
const seed = parseInt(params.get('seed') || '1337', 10) || 1337;

// ---------- renderer ----------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality === 'high', powerPreference: 'high-performance' });
const dprCap = quality === 'high' ? 2 : 1.5;
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dprCap));
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.3, 6000);

// lights for the toon materials (character + trees)
const sun = new THREE.DirectionalLight(0xfff4dc, 2.6);
sun.position.copy(SUN).multiplyScalar(100);
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xc4ecff, 0x3d6b45, 1.1));

// ---------- world ----------
const sample = makeHeightFn(seed);
const terrain = buildTerrain((x, z) => sample(x, z), quality);
scene.add(terrain.mesh);
const ground = terrain.ground;
const grad = makeToonGradient();
const trees = buildTrees(ground, quality, grad); scene.add(trees);
const sea = buildSea(ground); scene.add(sea);
const sky = buildSky(); scene.add(sky);
const clouds = buildClouds(seed + 2); scene.add(clouds);

const charMesh = buildCharacter(grad); scene.add(charMesh);
const player = new Player(charMesh, ground, BOUNDS);
player.spawn(9, -6);

// ---------- input ----------
const keys = new Set();
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'f') { toggleFps(); return; }
  keys.add(k);
  if (k.startsWith('arrow') || k === ' ') e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());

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
const cam = { yaw: 0, pitch: 0.3, dist: 9 };
let drag = null;
canvas.addEventListener('pointerdown', (e) => { drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  cam.yaw -= (e.clientX - drag.x) * 0.006;
  cam.pitch = Math.min(1.1, Math.max(-0.08, cam.pitch + (e.clientY - drag.y) * 0.004));
  drag.x = e.clientX; drag.y = e.clientY;
});
const dragEnd = (e) => { if (drag && drag.id === e.pointerId) drag = null; };
canvas.addEventListener('pointerup', dragEnd); canvas.addEventListener('pointercancel', dragEnd);
canvas.addEventListener('wheel', (e) => { cam.dist = Math.min(18, Math.max(4, cam.dist * (1 + Math.sign(e.deltaY) * 0.08))); e.preventDefault(); }, { passive: false });

let virtual = null; // test / capture hook
function readInput() {
  if (virtual) return virtual;
  let f = 0, s = 0;
  if (keys.has('w') || keys.has('arrowup')) f += 1;
  if (keys.has('s') || keys.has('arrowdown')) f -= 1;
  if (keys.has('d') || keys.has('arrowright')) s += 1;
  if (keys.has('a') || keys.has('arrowleft')) s -= 1;
  if (joy.id !== null) { f += joy.y; s += joy.x; }
  return { f, s, sprint: keys.has('shift') };
}

// ---------- HUD ----------
const fpsEl = document.getElementById('fps');
let fpsOn = params.get('fps') === '1';
fpsEl.hidden = !fpsOn;
function toggleFps() { fpsOn = !fpsOn; fpsEl.hidden = !fpsOn; }
const skillName = document.getElementById('skillName'), stateEl = document.getElementById('state'), xpFill = document.getElementById('xpfill');
const toast = document.getElementById('toast');
let toastT = 0;
player.onLevel = (sk, lv) => { toast.textContent = sk + ' Lv ' + lv + '!'; toast.hidden = false; toastT = 2.2; };
const hint = document.getElementById('hint');
setTimeout(() => { hint.style.opacity = '0'; }, 9000);
let lastHud = '';
function updateHud(dt) {
  const s = player.skills[player.activeSkill];
  const txt = player.activeSkill + ' Lv ' + s.lv + '|' + player.state + '|' + Math.floor(s.xp);
  if (txt !== lastHud) {
    lastHud = txt;
    skillName.textContent = player.activeSkill + ' Lv ' + s.lv;
    stateEl.textContent = player.state;
    xpFill.style.width = Math.min(100, (s.xp / (40 * s.lv)) * 100).toFixed(1) + '%';
  }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) toast.hidden = true; }
}

// ---------- camera follow ----------
const lookAt = new THREE.Vector3(), desired = new THREE.Vector3(), tgt = new THREE.Vector3();
function placeCamera(dt, snap) {
  tgt.set(player.pos.x, player.pos.y + 1.7, player.pos.z);
  const cp = Math.cos(cam.pitch);
  desired.set(tgt.x - Math.sin(cam.yaw) * cp * cam.dist, tgt.y + Math.sin(cam.pitch) * cam.dist + 0.8, tgt.z - Math.cos(cam.yaw) * cp * cam.dist);
  const gy = Math.max(ground(desired.x, desired.z), 0) + 1.2;
  if (desired.y < gy) desired.y = gy;
  const k = snap ? 1 : 1 - Math.exp(-dt * 7);
  camera.position.lerp(desired, k);
  const gy2 = Math.max(ground(camera.position.x, camera.position.z), 0) + 1.0;
  if (camera.position.y < gy2) camera.position.y = gy2;
  lookAt.lerp(tgt, snap ? 1 : 1 - Math.exp(-dt * 10));
  camera.lookAt(lookAt.x, lookAt.y + 0.6, lookAt.z);
}

// ---------- loop ----------
const stats = { calls: 0, triangles: 0, frames: 0 };
let fpsAcc = 0, fpsN = 0, fpsShown = 0, time = 0;
function step(dt) {
  dt = Math.min(dt, 0.1);
  time += dt;
  const inp = readInput();
  const fwd = { x: Math.sin(cam.yaw), z: Math.cos(cam.yaw) };
  const right = { x: -Math.cos(cam.yaw), z: Math.sin(cam.yaw) };
  const mv = { x: fwd.x * inp.f + right.x * inp.s, z: fwd.z * inp.f + right.z * inp.s };
  player.update(dt, mv, !!inp.sprint);
  placeCamera(dt, false);
  sky.position.copy(camera.position);
  trees.userData.player.set(player.pos.x, player.pos.y + 1.0, player.pos.z);
  clouds.userData.face(camera);
  sea.material.uniforms.uTime.value = time;
  terrain.mesh.material.uniforms.uTime.value = time;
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

function resize() {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false);
  updateTouchUI();
}
addEventListener('resize', resize);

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
  cam,
  setVirtualInput(v) { virtual = v; },
  teleport(x, z) { player.spawn(x, z); placeCamera(0, true); },
  debugView(px, py, pz, tx, ty, tz) {
    camera.position.set(px, py, pz); camera.lookAt(tx, ty, tz);
    sky.position.copy(camera.position); clouds.userData.face(camera); renderer.render(scene, camera);
  },
  advance(dt, n = 1) { for (let i = 0; i < n; i++) step(dt); },
};
