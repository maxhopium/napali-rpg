// v0.15 castaway onboarding: title screen (Start / Continue / New Game), the washed-up opening at dawn,
// a guided first few minutes with an always-visible objective line, contextual control hints, thirst and
// hunger, and a gentle rip-current safety beat. Everything here is DOM UI or rides on the alive world's
// one instanced mesh, so the phone draw-call budget does not change.
import * as THREE from 'three';
import { DAY_SECONDS } from './alive.js';
import { unlockAudio, setMuted, setVolume, getVolume, sfxState, sfx } from './audio.js';

export const ONBOARD_START_HOUR = 6.85, ONBOARD_DAY_RATE = 0.5; // v0.16 daylight pacing
export const STEPS = [
  { id: 'follow', icon: '🐕', text: 'Follow your dog up the sand' },
  { id: 'driftwood', icon: '🪵', text: 'Pick up driftwood' },
  { id: 'inspect', icon: '🔍', text: 'Inspect the naupaka plant' },
  { id: 'supplies', icon: '🍲', text: 'Find a pot and a lighter' },
  { id: 'fire', icon: '🔥', text: 'Gather wood and light a fire' },
  { id: 'boil', icon: '💧', text: 'Boil stream water, then drink' },
  { id: 'smoke', icon: '🥾', text: 'Follow the trail to the smoke' },
  { id: 'end', icon: '✨', text: 'To be continued…' },
];
const HINTS = {
  move: { touch: '👆 Drag the stick to walk', desk: '⌨️ W A S D or arrow keys to walk' },
  look: { touch: '👀 Drag the right side to look around', desk: '🖱️ Drag to look around' },
  gather: { touch: '🪵 Walk over driftwood to pick it up', desk: '🪵 Walk over driftwood to pick it up' },
  inspect: { touch: '🔍 Stand close, face it, tap Inspect', desk: '🔍 Stand close, face it, press E' },
  action: { touch: '✋ Tap the round action button', desk: '✋ Press E' },
  sprint: { touch: '🏃 Tap Sprint to run', desk: '🏃 Hold Shift to run' },
};

const el = (tag, id, html, parent = document.body) => { const e = document.createElement(tag); if (id) e.id = id; if (html != null) e.innerHTML = html; parent.appendChild(e); return e; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Onboard {
  // o: { scene, ground, waterAt, demW, alive, jungle, player, dog, loop, params, touch, toast, saved, fresh, skipTitle, spawnDefault, placePlayer, streamD }
  constructor(o) {
    Object.assign(this, o);
    this.S = this.saved.global.onboard;
    this.thirst = this.saved.global.player.thirst ?? 1; this.hunger = this.saved.global.player.hunger ?? 1;
    this.queasyT = 0; this.mode = 'play'; this.t = 0; this.cineT = 0; this.cam = null; this.lying = 0;
    this.moved = 0; this.lastP = null; this.warnT = 0; this.surfCd = 0; this.boilT = 0; this.hintShown = null; this.hintT = 0;
    this.touch = !!o.touch; this.log = []; this.surfPushes = 0; this.inspected = false;
    this.active = !!this.demW;
    this.planSpots();
    this.buildProps();
    this.buildUI();
    if (!this.active) { this.title.hidden = true; return; }
    if (this.skipTitle) { this.title.hidden = true; this.mode = 'play'; if (this.fresh && !this.S.started) { /* tests: fresh state, no opening */ } }
    else this.showTitle();
  }

  planSpots() {
    const g = this.ground, dry = (x, z) => g(x, z) > 0.8 && this.waterAt(x, z).depth === 0;
    const a = this.alive;
    this.wake = { x: 1644, z: 406 }; // open sand on the west side of the beach, clear of trees
    if (!dry(this.wake.x, this.wake.z)) this.wake = { x: 1642, z: 400 };
    this.lead = { x: 1708, z: 524 }; // top of the sand, by the trailhead
    this.seaDir = (a && a.seaDir) ? { x: a.seaDir.x, z: a.seaDir.z } : { x: -0.51, z: -0.86 };
    { const f = a && a.trailAt ? a.trailAt(700) : { x: 1927, z: 1163 }; const dx = f.x - this.wake.x, dz = f.z - this.wake.z, l = Math.hypot(dx, dz) || 1; this.valleyDir = { x: dx / l, z: dz / l }; }
    const near = (x, z, R, test) => { for (let r = 0; r <= R; r += 2) for (let k = 0; k < 16; k++) { const t = k / 16 * Math.PI * 2, px = x + Math.sin(t) * r, pz = z + Math.cos(t) * r; if (dry(px, pz) && (!test || test(px, pz))) return { x: px, z: pz }; } return { x, z }; };
    this.pot = near(1652, 420, 20);
    this.pack = near(1662, 440, 20);
    // driftwood on the sand: extra sticks in the alive world's stick list (same instanced mesh, no new draw call)
    this.drift = [];
    if (a && a.stickList) for (const [x, z] of [[1640, 420], [1652, 432], [1662, 452], [1678, 470]]) if (dry(x, z)) { const s = { x, z, y: g(x, z), taken: false, drift: true }; a.stickList.push(s); this.drift.push(s); }
    // naupaka: nearest naupaka to the beach path
    this.naupaka = null;
    if (this.jungle && this.jungle.plantsNear) { const ps = this.jungle.plantsNear(1690, 440, 90).filter((p) => p.key === 'naupaka'); if (ps.length) this.naupaka = ps[0]; }
    this.fire = a && a.sites && a.sites[0] ? a.sites[0] : { x: 1729, z: 552 };
    // stream bank near the fire ring
    this.stream = null;
    for (let r = 4; r < 120 && !this.stream; r += 2) for (let k = 0; k < 24 && !this.stream; k++) { const t = k / 24 * Math.PI * 2, x = this.fire.x + Math.sin(t) * r, z = this.fire.z + Math.cos(t) * r; const w = this.waterAt(x, z); if (w.depth > 0.05 && w.kind === 'river') this.stream = { x, z }; }
    if (!this.stream) this.stream = { x: 1732, z: 505 };
    // the distant smoke: up the valley trail
    const tp = a && a.trailAt ? a.trailAt(330) : { x: 1780, z: 835 };
    this.smoke = { x: tp.x, z: tp.z };
    this.upSand = { x: (this.wake.x + this.lead.x) / 2, z: (this.wake.z + this.lead.z) / 2 };
  }

  // props: pot, lost hiker's pack, smoke column. One merged mesh = one draw call, only while the opening needs it.
  buildProps() {
    if (!this.demW) return;
    const g = this.ground, parts = [];
    const add = (geo, color, x, y, z, sx = 1, sy = 1, sz = 1, ry = 0) => { const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sz)); const gg = geo.clone().applyMatrix4(m); gg.deleteAttribute('uv'); parts.push({ g: gg, c: new THREE.Color(color) }); };
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 10), box = new THREE.BoxGeometry(1, 1, 1), sph = new THREE.SphereGeometry(1, 7, 5);
    this.propGeo = { cyl, box, sph };
    // pot: dark kettle with a handle
    const py = g(this.pot.x, this.pot.z); this.potY = py;
    add(cyl, '#3b3f46', this.pot.x, py + 0.17, this.pot.z, 0.22, 0.32, 0.22);
    add(cyl, '#1d2024', this.pot.x, py + 0.34, this.pot.z, 0.24, 0.03, 0.24);
    add(box, '#1d2024', this.pot.x, py + 0.46, this.pot.z, 0.3, 0.03, 0.04);
    // pack: orange hiker backpack
    const ky = g(this.pack.x, this.pack.z); this.packY = ky;
    add(box, '#e0762b', this.pack.x, ky + 0.26, this.pack.z, 0.42, 0.52, 0.26, 0.5);
    add(box, '#8a4316', this.pack.x, ky + 0.4, this.pack.z + 0.02, 0.44, 0.16, 0.28, 0.5);
    // smoke column above the trail: stacked soft puffs
    const sy = g(this.smoke.x, this.smoke.z);
    for (let i = 0; i < 7; i++) add(sph, i < 2 ? '#cfcfcf' : '#e6e6e6', this.smoke.x + Math.sin(i * 1.3) * 0.8 * i * 0.3, sy + 2 + i * 3.2, this.smoke.z + Math.cos(i * 1.1) * 0.6, 1.2 + i * 0.55, 1.4 + i * 0.5, 1.2 + i * 0.55);
    let nv = 0; for (const p of parts) nv += p.g.attributes.position.count;
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3); let off = 0;
    for (const p of parts) { const n = p.g.attributes.position.count; P.set(p.g.attributes.position.array, off * 3); N.set(p.g.attributes.normal.array, off * 3); for (let i = 0; i < n; i++) { C[(off + i) * 3] = p.c.r; C[(off + i) * 3 + 1] = p.c.g; C[(off + i) * 3 + 2] = p.c.b; } off += n; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.props = new THREE.Mesh(geo, mat); this.props.name = 'onboard-props'; this.scene.add(this.props);
    this.tris = nv / 3;
  }

  buildUI() {
    const css = el('style', null, `
#title{position:fixed;inset:0;z-index:60;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:linear-gradient(180deg,rgba(255,190,130,.80),rgba(16,50,80,.86));font-family:system-ui,sans-serif;color:#fff;text-align:center}
#title[hidden]{display:none}
#title h1{font-size:44px;margin:0;text-shadow:0 3px 0 #123a5c;letter-spacing:.02em}
#title p{margin:0;font-size:16px;text-shadow:0 2px 0 rgba(18,58,92,.6)}
#title button{min-width:210px;font:800 20px system-ui;color:#123a5c;background:#fff;border:3px solid #123a5c;border-radius:999px;padding:12px 22px;box-shadow:0 4px 0 #123a5c;cursor:pointer}
#title button.alt{background:#ffe7a8}
#title button[hidden]{display:none}
body.cine #hud,body.cine #campbtn,body.cine #joy,body.cine #sprint,body.cine #jump,body.cine #slide,body.cine #grab,body.cine #hint,body.cine #clock,body.cine #prompt,body.cine #runhud{visibility:hidden}
body.title-open #mute{visibility:hidden}
#title .snd{display:flex;align-items:center;gap:8px;font-size:14px;background:rgba(18,58,92,.55);padding:6px 12px;border-radius:999px}
#objective{position:fixed;left:50%;top:34px;transform:translateX(-50%);z-index:25;max-width:min(92vw,520px);font:700 15px system-ui;color:#123a5c;background:rgba(255,255,255,.92);border:2px solid #123a5c;box-shadow:0 3px 0 #123a5c;padding:6px 14px;border-radius:999px;pointer-events:none;text-align:center}
#objective[hidden]{display:none}
#objective.warn{background:#fff1c2}
#chint{position:fixed;left:50%;bottom:30%;transform:translateX(-50%);z-index:25;font:700 15px system-ui;color:#fff;background:rgba(18,58,92,.78);padding:8px 16px;border-radius:18px;pointer-events:none;transition:opacity .6s;white-space:normal;text-align:center;box-sizing:border-box;width:max-content;max-width:calc(100vw - 24px)}
#chint[hidden]{display:none}
#chint.fade{opacity:0}
#story{position:fixed;left:50%;top:42%;transform:translate(-50%,-50%);z-index:40;font:800 24px system-ui;color:#fff;text-shadow:0 3px 8px rgba(0,0,0,.6);text-align:center;pointer-events:none;max-width:90vw}
#story[hidden]{display:none}
#skipintro{position:fixed;right:14px;bottom:18px;z-index:45;font:700 14px system-ui;color:#123a5c;background:rgba(255,255,255,.9);border:2px solid #123a5c;border-radius:999px;padding:6px 14px;cursor:pointer}
#skipintro[hidden]{display:none}
#marker{position:fixed;z-index:24;font-size:26px;pointer-events:none;transform:translate(-50%,-100%);filter:drop-shadow(0 2px 0 rgba(0,0,0,.35));animation:mbob 1.2s ease-in-out infinite}
#marker[hidden]{display:none}
.proptag{position:fixed;z-index:23;font-size:20px;pointer-events:none;transform:translate(-50%,-100%);filter:drop-shadow(0 2px 0 rgba(0,0,0,.35))}
@keyframes mbob{0%,100%{margin-top:0}50%{margin-top:-8px}}
#needs{display:flex;gap:6px;align-items:center;margin-left:2px}
#needs .nd{position:relative;width:22px;height:22px;border-radius:50%;background:rgba(255,255,255,.18);font-size:13px;line-height:22px;text-align:center;overflow:hidden}
#needs .nd i{position:absolute;left:0;right:0;bottom:0;background:rgba(90,190,255,.55);z-index:0}
#needs .nd.food i{background:rgba(255,170,70,.6)}
#needs .nd span{position:relative;z-index:1}
#needs .nd.low{outline:2px solid #ffbf3c}
#needs .qz{font-size:12px}
#vol{position:fixed;right:12px;top:52px;z-index:30;width:90px}
@media (max-width:760px){#objective{top:auto;bottom:auto;position:fixed;left:50%;top:max(6px,env(safe-area-inset-top));font-size:13px;padding:5px 10px;max-width:62vw;border-radius:14px;box-sizing:border-box;overflow-wrap:anywhere}#title h1{font-size:36px}#chint{bottom:34%}}
`);
    this.title = el('div', 'title', '<h1>Nāpali</h1><p>Hanakāpīʻai Valley</p>');
    this.btnMain = el('button', 'btn-start', '▶ Start', this.title);
    this.btnCont = el('button', 'btn-continue', '▶ Continue', this.title);
    this.btnNew = el('button', 'btn-new', '✦ New Game', this.title); this.btnNew.classList.add('alt');
    const snd = el('div', 'snd', '<span>🔊 Sound</span>', this.title);
    this.titleVol = el('input', null, null, snd); this.titleVol.type = 'range'; this.titleVol.min = 0; this.titleVol.max = 1; this.titleVol.step = 0.05; this.titleVol.value = getVolume(); this.titleVol.setAttribute('aria-label', 'Volume');
    this.titleMute = el('button', null, sfxState.muted ? '🔇 Off' : '🔊 On', snd); this.titleMute.style.cssText = 'min-width:0;font-size:14px;padding:4px 10px;border-width:2px';
    this.objective = el('div', 'objective'); this.objective.hidden = true;
    this.chint = el('div', 'chint'); this.chint.hidden = true;
    this.story = el('div', 'story'); this.story.hidden = true;
    this.skipBtn = el('button', 'skipintro', 'Skip ⏭'); this.skipBtn.hidden = true;
    this.marker = el('div', 'marker'); this.marker.hidden = true;
    this.propTags = ['🍲', '🎒'].map((t) => { const e = el('div', null, t); e.className = 'proptag'; e.hidden = true; return e; });
    const needs = el('div', 'needs', '<div class="nd" title="Thirst"><i></i><span>💧</span></div><div class="nd food" title="Hunger"><i></i><span>🍎</span></div><span class="qz" hidden>🤢</span>');
    const stam = document.getElementById('stamina'); if (stam) stam.appendChild(needs);
    this.ndT = needs.children[0]; this.ndH = needs.children[1]; this.qz = needs.children[2];
    this.vol = el('input', 'vol', null); this.vol.type = 'range'; this.vol.min = 0; this.vol.max = 1; this.vol.step = 0.05; this.vol.value = getVolume(); this.vol.setAttribute('aria-label', 'Volume'); this.vol.hidden = true;
    const tap = (b, fn) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); unlockAudio(); fn(); });
    tap(this.btnMain, () => this.startNew());
    tap(this.btnNew, () => this.startNew());
    tap(this.btnCont, () => this.continueGame());
    tap(this.skipBtn, () => this.endIntro());
    tap(this.titleMute, () => { setMuted(!sfxState.muted); this.titleMute.textContent = sfxState.muted ? '🔇 Off' : '🔊 On'; const mb = document.getElementById('mute'); if (mb) mb.classList.toggle('off', sfxState.muted); });
    const volFn = (e) => { setVolume(+e.target.value); this.titleVol.value = e.target.value; this.vol.value = e.target.value; if (sfxState.muted && +e.target.value > 0) setMuted(false); };
    this.titleVol.addEventListener('input', volFn); this.vol.addEventListener('input', volFn);
    this.titleVol.addEventListener('pointerdown', (e) => { e.stopPropagation(); unlockAudio(); });
    // volume slider shows when the sound button is held / right-clicked, and on hover on desktop
    const mb = document.getElementById('mute');
    if (mb) { let hold = null; mb.addEventListener('pointerdown', () => { hold = setTimeout(() => { this.vol.hidden = false; }, 450); });
      const end = () => clearTimeout(hold); mb.addEventListener('pointerup', end); mb.addEventListener('pointerleave', end);
      mb.addEventListener('contextmenu', (e) => { e.preventDefault(); this.vol.hidden = !this.vol.hidden; });
      mb.addEventListener('mouseenter', () => { this.vol.hidden = false; }); this.vol.addEventListener('mouseleave', () => { this.vol.hidden = true; });
      mb.addEventListener('mouseleave', () => setTimeout(() => { if (!this.vol.matches(':hover')) this.vol.hidden = true; }, 1200)); }
  }

  get returning() { return !this.fresh && this.S.started; }
  showTitle() {
    this.mode = 'title'; document.body.classList.add('cine', 'title-open'); this.title.hidden = false;
    const ret = this.returning;
    this.btnMain.hidden = ret; this.btnCont.hidden = !ret; this.btnNew.hidden = !ret;
    this.objective.hidden = true;
  }
  startNew() {
    this.title.hidden = true; document.body.classList.remove('title-open');
    if (this.returning) { // New Game from a returning player: start over fresh, with the opening
      try { for (const k of Object.keys(localStorage)) if (k.startsWith('napali-rpg:') && k !== 'napali-rpg:mute' && k !== 'napali-rpg:volume') localStorage.removeItem(k); } catch (e) { /* blocked */ }
      location.href = location.pathname + '?new=1'; return;
    }
    this.S.started = true;
    this.beginIntro();
  }
  continueGame() {
    this.title.hidden = true; this.mode = 'play'; document.body.classList.remove('cine', 'title-open');
    const z = this.saved.zones[this.saved.zone];
    if (z && z.pos) { const p = this.toGame(z.pos); if (p) this.placePlayer(p.x, p.z, z.pos.facing); }
    this.saveSoon = true;
  }
  beginIntro() {
    this.mode = 'intro'; this.cineT = 0; this.lying = 1;
    this.placePlayer(this.wake.x, this.wake.z, Math.atan2(this.lead.x - this.wake.x, this.lead.z - this.wake.z));
    this.dog.place(this.wake.x + 26, this.wake.z - 10);
    // v0.16: wake just after sunrise (6:50 AM) so the guided chain plays out in daylight and ends around golden hour
    if (this.alive) this.alive.setHour(ONBOARD_START_HOUR);
    this.skipBtn.hidden = false; document.body.classList.add('cine');
    this.dogStart = { x: this.dog.pos.x, z: this.dog.pos.z };
  }
  endIntro() {
    if (this.mode !== 'intro') return;
    this.mode = 'play'; this.cam = null; this.lying = 0; this.story.hidden = true; this.skipBtn.hidden = true;
    this.S.introDone = true; document.body.classList.remove('cine', 'title-open'); this.dog.place(this.wake.x + 1.5, this.wake.z + 2.5);
    if (this.S.step === 0) this.say('🐕 Your dog wants to show you the way');
    this.saveSoon = true;
  }
  get inCine() { return this.mode === 'intro' || this.mode === 'title'; }

  updateIntro(dt) {
    this.cineT += dt; const t = this.cineT;
    const w = this.wake, L = this.lead, g = this.ground;
    // 0-7 s: wordless pan from the sea up the valley; 7-10 s: the dog runs up and nudges; 10-13 s: story lines
    const k = Math.min(1, t / 7), e = k * k * (3 - 2 * k);
    // start low over the waves behind the castaway, rise and glide toward them while the view lifts up the valley
    const sx = this.seaDir.x, sz = this.seaDir.z;
    const c0 = { x: w.x + sx * 22, z: w.z + sz * 22, y: 2.6 }, c1 = { x: w.x + sx * 7, z: w.z + sz * 7, y: 7.5 };
    const cx = c0.x + (c1.x - c0.x) * e, cz = c0.z + (c1.z - c0.z) * e, cy = c0.y + (c1.y - c0.y) * e;
    const vx = this.valleyDir.x, vz = this.valleyDir.z;
    const tx = w.x + vx * (30 + 220 * e), tz = w.z + vz * (30 + 220 * e);
    const ty = g(w.x, w.z) + 0.5 + 150 * e;
    this.cam = { x: cx, y: Math.max(cy, g(cx, cz) + 1.5), z: cz, tx, ty, tz };
    if (t > 6.5) { // settle behind the castaway, looking up the sand
      const kk = Math.min(1, (t - 6.5) / 1.5), L2 = this.lead, il = Math.atan2(L2.x - w.x, L2.z - w.z);
      const bx = w.x - Math.sin(il) * 5.5, bz = w.z - Math.cos(il) * 5.5;
      this.cam.x = cx + (bx - cx) * kk; this.cam.z = cz + (bz - cz) * kk; this.cam.y = this.cam.y + (g(w.x, w.z) + 2.6 - this.cam.y) * kk;
      this.cam.tx = tx + (L2.x - tx) * kk; this.cam.tz = tz + (L2.z - tz) * kk; this.cam.ty = ty + (g(L2.x, L2.z) + 1.5 - ty) * kk;
    }
    if (t > 7 && t <= 9.6) { const kk = Math.min(1, (t - 7) / 2.4), s = this.dogStart; this.dog.place(s.x + (w.x + 1.2 - s.x) * kk, s.z + (w.z + 1.2 - s.z) * kk); }
    if (t > 9.2 && t < 10.4 && !this.nudged) { this.nudged = true; if (this.dog.onBark) this.dog.onBark(); this.lying = 0.5; }
    if (t > 10.4) this.lying = Math.max(0, 0.5 - (t - 10.4));
    if (t > 9.8) { this.story.hidden = false; this.story.innerHTML = t < 12 ? 'Washed up. No phone.<br>Just the valley.' : 'Your dog found you.'; }
    if (t >= 13.5) this.endIntro();
  }

  // ---------- objectives ----------
  get step() { return this.S.step | 0; }
  get guiding() { return this.active && this.mode === 'play' && this.S.started && !this.S.done; }
  advance(to) {
    if (to <= this.step) return;
    this.S.step = to; this.log.push(STEPS[Math.min(to, STEPS.length - 1)].id); this.saveSoon = true;
    sfx('chime', 0.6);
    if (to >= STEPS.length - 1) { this.S.done = true; this.say('✨ To be continued… The smoke leads to friends up the trail.'); }
  }
  say(t) { if (this.toast) this.toast(t); }

  target() {
    const s = this.step, inv = this.S.inv, P = this.player.pos;
    if (s === 0) return { ...this.lead, icon: '🐕' };
    if (s === 1) { let best = null, bd = 1e9; for (const d of this.drift) if (!d.taken) { const q = dist(P, d); if (q < bd) { bd = q; best = d; } } return best ? { x: best.x, z: best.z, icon: '🪵' } : { ...this.lead, icon: '🪵' }; }
    if (s === 2) return this.naupaka ? { x: this.naupaka.x, z: this.naupaka.z, icon: '🔍' } : null;
    if (s === 3) { if (!inv.pot) return { ...this.pot, icon: '🍲' }; if (!inv.lighter) return { ...this.pack, icon: '🎒' }; return null; }
    if (s === 4) return { ...this.fire, icon: '🔥' };
    if (s === 5) { if (!inv.filled) return { ...this.stream, icon: '💧' }; if (!inv.drunk) return { ...this.fire, icon: '🔥' }; return null; }
    if (s === 6) return { ...this.smoke, icon: '💨' };
    return null;
  }

  // context action (E / action button). Returns true if handled.
  context() {
    if (!this.active || this.mode !== 'play') return null;
    const P = this.player.pos, inv = this.S.inv, s = this.step, g = this.guiding;
    if (!inv.pot && dist(P, this.pot) < 2.4) return 'pot';
    if (!inv.lighter && dist(P, this.pack) < 2.4) return 'lighter';
    const nearStream = this.nearStream(P);
    if (inv.pot && !inv.filled && nearStream) return 'fill';
    if (inv.filled && !inv.boiled && this.nearLitFire(P)) return 'boil';
    if (inv.boiled && !inv.drunk && (this.nearLitFire(P) || dist(P, this.fire) < 6)) return 'drink';
    if (!g && nearStream && this.thirst < 0.98) return 'raw';
    if (g && s >= 5 && nearStream && inv.drunk && this.thirst < 0.98) return 'raw';
    if (!g && nearStream && this.thirst < 0.98) return 'raw';
    return null;
  }
  nearStream(P) { const w = this.waterAt(P.x, P.z); if (w.depth > 0 && w.kind === 'river') return true; for (let k = 0; k < 8; k++) { const t = k / 8 * Math.PI * 2; const q = this.waterAt(P.x + Math.sin(t) * 2.6, P.z + Math.cos(t) * 2.6); if (q.depth > 0 && q.kind === 'river') return true; } return false; }
  nearLitFire(P) { const a = this.alive; if (!a) return false; return a.fires.some((i) => a.sites[i] && dist(P, a.sites[i]) < 4.5); }
  label(c) { return { pot: 'pick up the pot', lighter: 'open the pack', fill: 'fill the pot', boil: 'boil the water', drink: 'drink safe water', raw: 'drink raw stream water' }[c] || c; }
  act(c) {
    const inv = this.S.inv;
    if (c === 'pot') { inv.pot = true; this.say('🍲 You found a pot on the beach!'); sfx('tick', 3); }
    else if (c === 'lighter') { inv.lighter = true; this.say('🔥 A lighter! It was in a lost hiker\'s pack'); sfx('tick', 5); }
    else if (c === 'fill') { inv.filled = true; this.say('💧 Pot filled with stream water. Now boil it on a fire'); sfx('splash', 0.3); }
    else if (c === 'boil') { this.boilT = 3; this.say('♨️ Boiling…'); }
    else if (c === 'drink') { inv.drunk = true; this.thirst = 1; this.queasyT = 0; this.say('😋 Safe, boiled water! Your thirst is gone'); sfx('hearts'); if (this.guiding && this.step === 5) this.advance(6); }
    else if (c === 'raw') { this.thirst = Math.min(1, this.thirst + 0.6); this.queasyT = 60; this.say('🤢 Raw stream water. Your tummy feels queasy. Boil it first!'); }
    this.hintDone('action'); this.saveSoon = true;
    if (this.guiding && this.step === 3 && inv.pot && inv.lighter) this.advance(4);
    return true;
  }

  inspectedPlant(r) { this.inspected = true; this.hintDone('inspect'); if (this.guiding && this.step === 2 && r && r.kind === 'plant') this.advance(3); }

  update(dt, camera) {
    this.pace();
    if (!this.active) return;
    const P = this.player.pos;
    if (this.mode === 'intro') this.updateIntro(dt);
    if (this.mode === 'title') { this.cam = this.titleCam || (this.titleCam = this.makeTitleCam()); }
    if (this.mode !== 'play') { this.updateNeeds(0); return; }
    // thirst + hunger: about one drink and one meal per in-game day; never fatal
    const day = dt / DAY_SECONDS;
    this.thirst = Math.max(0, this.thirst - day * 1.0);
    this.hunger = Math.max(0, this.hunger - day * 0.9);
    if (this.queasyT > 0) this.queasyT -= dt;
    const low = Math.min(this.thirst, this.hunger);
    let regen = low < 0.3 ? 0.55 + 0.45 * (low / 0.3) : 1;
    let cap = low < 0.35 ? 0.7 + 0.3 * (low / 0.35) : 1;
    if (this.queasyT > 0) cap = Math.min(cap, 0.75);
    this.player.regenMul = regen; this.player.stamCapMul = cap;
    this.updateNeeds(dt);
    if (this.boilT > 0) { this.boilT -= dt; if (this.boilT <= 0) { this.S.inv.boiled = true; this.say('♨️ The water is boiled and safe. Drink it!'); this.saveSoon = true; } }
    // movement tracking
    if (this.lastP) { const d = dist(P, this.lastP); if (d < 3) this.moved += d; }
    this.lastP = { x: P.x, z: P.z };
    if (this.moved > 2) this.hintDone('move');
    // surf safety beat: in the sea, the dog barks and the waves push you back. No harm.
    const w = this.waterAt(P.x, P.z);
    if (this.surfCd > 0) this.surfCd -= dt;
    if (w.kind === 'sea' && w.depth > 0.15 && w.depth < 1.1) { // shallow winter surf only; deeper water stays swimmable
      const inland = Math.atan2(this.lead.x - this.wake.x, this.lead.z - this.wake.z);
      let bx = P.x, bz = P.z; for (let k = 0; k < 30; k++) { bx += Math.sin(inland) * 1; bz += Math.cos(inland) * 1; if (this.ground(bx, bz) > 0.6) break; }
      this.placePlayer(bx, bz); this.surfPushes++;
      if (this.surfCd <= 0) { this.surfCd = 6; this.warnT = 5; if (this.dog.onBark) this.dog.onBark(); this.say('🌊 Woof! Big winter waves. Rip currents are dangerous. Stay on the sand.'); }
    }
    if (this.warnT > 0) this.warnT -= dt;
    // guiding chain
    if (this.guiding) {
      const s = this.step, a = this.alive;
      if (s === 0 && (dist(P, this.lead) < 9 || this.moved > 45)) this.advance(1);
      if (s === 1 && a && (a.sticks > 0 || a.fires.length > 0)) { this.advance(2); this.hintDone('gather'); if (!this.naupaka) this.advance(3); }
      if (s === 3 && this.S.inv.pot && this.S.inv.lighter) this.advance(4);
      if (s === 4 && a && a.fires.length > 0) this.advance(5);
      if (s === 6 && dist(P, this.smoke) < 14) this.advance(7);
    }
    this.updateObjective();
    this.updateHints(dt);
    this.updateMarker(camera);
    this.updatePropTags(camera);
    // dog leads: handled by main through leadPoint()
  }
  makeTitleCam() { const w = this.wake, sd = this.seaDir, v = this.valleyDir; const x = w.x + sd.x * 26, z = w.z + sd.z * 26; return { x, y: 9, z, tx: w.x + v.x * 300, ty: 120, tz: w.z + v.z * 300 }; }
  updateNeeds() {
    this.ndT.firstChild.style.height = Math.round(this.thirst * 100) + '%';
    this.ndH.firstChild.style.height = Math.round(this.hunger * 100) + '%';
    this.ndT.classList.toggle('low', this.thirst < 0.3); this.ndH.classList.toggle('low', this.hunger < 0.3);
    this.qz.hidden = !(this.queasyT > 0);
  }
  // v0.16: while the guided chain runs the day passes at half speed (about 13 real minutes of daylight from the wake-up)
  pace() { if (this.alive) this.alive.rate = this.active && (this.mode === 'intro' || this.guiding) ? ONBOARD_DAY_RATE : 1; }
  updateObjective() {
    const show = this.active && this.S.started && this.mode === 'play';
    this.objective.hidden = !show; if (!show) return;
    let html;
    if (this.warnT > 0) { html = '🌊 Careful! Rip currents. Stay out of the winter surf'; this.objective.classList.add('warn'); }
    else {
      this.objective.classList.remove('warn');
      const s = Math.min(this.step, STEPS.length - 1), st = STEPS[s];
      let extra = '';
      if (s === 3) extra = ' ' + (this.S.inv.pot ? '🍲✓' : '🍲') + (this.S.inv.lighter ? ' 🔥✓' : ' 🔥');
      if (s === 5) extra = !this.S.inv.filled ? ' · fill the pot at the stream' : !this.S.inv.boiled ? ' · boil it on the fire' : ' · drink it';
      if (s === 4 && !this.S.inv.lighter) extra = '';
      html = st.icon + ' ' + st.text + extra + (s < STEPS.length - 1 ? ' <small>(' + (s + 1) + '/7)</small>' : '');
    }
    if (html !== this.objHtml) { this.objHtml = html; this.objective.innerHTML = html; }
  }
  hintDone(k) { if (!this.S.hints[k]) { this.S.hints[k] = 1; this.saveSoon = true; } if (this.hintShown === k) { this.chint.classList.add('fade'); setTimeout(() => { if (this.hintShown === k) { this.chint.hidden = true; this.hintShown = null; } }, 650); } }
  updateHints(dt) {
    if (!this.S.started) { this.chint.hidden = true; return; }
    const s = this.step, H = this.S.hints;
    let want = null;
    if (!H.move) want = 'move';
    else if (s === 1 && !H.gather) want = 'gather';
    else if (s === 2 && !H.inspect) want = 'inspect';
    else if ((s === 3 || s === 4 || s === 5) && !H.action && this.context()) want = 'action';
    if (want !== this.hintShown) {
      if (want) { this.chint.hidden = false; this.chint.classList.remove('fade'); this.chint.textContent = HINTS[want][this.touch ? 'touch' : 'desk']; }
      else if (this.hintShown) this.chint.hidden = true;
      this.hintShown = want;
    }
  }
  updateMarker(camera) {
    const t = this.guiding ? this.target() : null;
    if (!t || !camera) { this.marker.hidden = true; return; }
    const v = this._v || (this._v = new THREE.Vector3());
    v.set(t.x, this.ground(t.x, t.z) + 2.2, t.z).project(camera);
    if (v.z > 1) { this.marker.hidden = true; return; }
    this.marker.hidden = false; this.marker.textContent = t.icon;
    this.marker.style.left = ((v.x * 0.5 + 0.5) * innerWidth).toFixed(0) + 'px';
    this.marker.style.top = ((-v.y * 0.5 + 0.5) * innerHeight).toFixed(0) + 'px';
  }
  updatePropTags(camera) {
    if (!camera) return; const v = this._v2 || (this._v2 = new THREE.Vector3());
    const items = [[this.propTags[0], this.pot, !this.S.inv.pot], [this.propTags[1], this.pack, !this.S.inv.lighter]];
    for (const [e, pos, on] of items) {
      const d = dist(this.player.pos, pos);
      if (!on || this.mode !== 'play' || d > 45) { e.hidden = true; continue; }
      v.set(pos.x, this.ground(pos.x, pos.z) + 1.1, pos.z).project(camera);
      if (v.z > 1) { e.hidden = true; continue; }
      e.hidden = false; e.style.left = ((v.x * 0.5 + 0.5) * innerWidth).toFixed(0) + 'px'; e.style.top = ((-v.y * 0.5 + 0.5) * innerHeight).toFixed(0) + 'px';
    }
  }
  leadPoint() {
    if (!this.guiding) return null;
    const s = this.step; if (s > 1 && s !== 6) return null;
    const t = this.target(); if (!t) return null;
    const P = this.player.pos, d = dist(P, t); if (d < 6) return null;
    const k = Math.min(7, d) / d; return { x: P.x + (t.x - P.x) * k, z: P.z + (t.z - P.z) * k };
  }
  eat(food) { this.hunger = Math.min(1, this.hunger + (food >= 20 ? 0.35 : 0.2)); }
  state() { return { mode: this.mode, step: this.step, done: !!this.S.done, started: !!this.S.started, introDone: !!this.S.introDone, inv: { ...this.S.inv }, hints: { ...this.S.hints }, thirst: +this.thirst.toFixed(3), hunger: +this.hunger.toFixed(3), queasy: this.queasyT > 0, regenMul: this.player.regenMul ?? 1, stamCapMul: this.player.stamCapMul ?? 1, surfPushes: this.surfPushes, log: this.log.slice(), spots: { wake: this.wake, lead: this.lead, pot: this.pot, pack: this.pack, naupaka: this.naupaka, fire: this.fire, stream: this.stream, smoke: this.smoke, drift: this.drift.map((d) => ({ x: d.x, z: d.z })) }, objective: this.objective.hidden ? null : this.objective.textContent, hint: this.chint.hidden ? null : this.chint.textContent, titleShown: !this.title.hidden }; }
}
