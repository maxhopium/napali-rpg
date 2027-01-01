// v0.15 environmental sound: layered ambient beds that crossfade by where you are (shore, stream, falls,
// jungle), wind gusts, and positional one-shots (bird calls, roosters, goats, pigs, fish splashes, the dog
// panting, footsteps by surface). Day and night variants: a dawn chorus, crickets at night.
// Everything is synthesized with Web Audio (noise + filters + simple oscillators): no audio files, 0 bytes.
// NO coqui frogs: they are not established on Kauaʻi.
import { onAudioUnlock, sfxState } from './audio.js';

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);

export class Soundscape {
  constructor() {
    this.ready = false; this.nodes = null; this.beds = {}; this.levels = {}; this.events = {}; this.t = 0;
    this.next = { bird: 3, rooster: 8, goat: 20, pig: 25, fish: 6, pant: 2, gust: 6, cricket: 1, step: 0 };
    this.lastPos = null; this.walked = 0; this.surface = 'leaves'; this.enabled = true;
    onAudioUnlock((n) => this.start(n));
  }
  start(n) {
    if (this.ready || !n) return;
    const { ctx, master, noise } = n; this.ctx = ctx; this.master = master;
    // 4 s of looping noise, shared by every bed
    const buf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate); const d = buf.getChannelData(0);
    let b0 = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b0 = 0.98 * b0 + 0.02 * w; d[i] = w * 0.6 + b0 * 2.2; }
    this.buf = buf;
    const bus = ctx.createGain(); bus.gain.value = 1; bus.connect(master); this.bus = bus;
    const bed = (name, build) => {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const g = ctx.createGain(); g.gain.value = 0; const out = build(src, g); (out || g).connect(bus); g.connect && out && null;
      src.start(0, Math.random() * 3); this.beds[name] = { g, src };
    };
    const filt = (type, f, q) => { const x = ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
    // surf: low rumble + hiss, swelled by a slow wave LFO
    bed('surf', (src, g) => {
      const lp = filt('lowpass', 520, 0.7), hp = filt('highpass', 60, 0.5); src.connect(hp); hp.connect(lp); lp.connect(g);
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.09; lg.gain.value = 380; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
      const amp = ctx.createOscillator(), ag = ctx.createGain(), swell = ctx.createGain(); amp.frequency.value = 0.11; ag.gain.value = 0.45; amp.connect(ag);
      swell.gain.value = 0.55; ag.connect(swell.gain); amp.start();
      g.connect(swell); return swell;
    });
    // stream: bright babble, band-passed, with a fast burble
    bed('stream', (src, g) => {
      const bp = filt('bandpass', 1800, 0.6), hp = filt('highpass', 700, 0.5); src.connect(hp); hp.connect(bp); bp.connect(g);
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 2.3; lg.gain.value = 600; lfo.connect(lg); lg.connect(bp.frequency); lfo.start();
    });
    // falls: deep roar, grows as you get closer
    bed('falls', (src, g) => { const lp = filt('lowpass', 900, 0.5), pk = filt('peaking', 220, 0.8); pk.gain.value = 6; src.connect(lp); lp.connect(pk); pk.connect(g); });
    // jungle: soft leaves in the wind
    bed('leaves', (src, g) => { const bp = filt('bandpass', 4200, 0.5); src.connect(bp); bp.connect(g);
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.23; lg.gain.value = 1400; lfo.connect(lg); lg.connect(bp.frequency); lfo.start(); });
    // insects by day: thin high shimmer
    bed('insects', (src, g) => { const bp = filt('bandpass', 6800, 6); src.connect(bp); bp.connect(g);
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.type = 'square'; lfo.frequency.value = 7; lg.gain.value = 0.5; const sh = ctx.createGain(); sh.gain.value = 0.5; lg.connect(sh.gain); lfo.connect(lg);
      g.connect(sh); lfo.start(); return sh; });
    // wind: band-passed noise, gusts swell it
    bed('wind', (src, g) => { const bp = filt('bandpass', 480, 0.8); src.connect(bp); bp.connect(g); this.windF = bp; });
    this.ready = true;
  }
  setBed(name, v, tc = 0.6) { const b = this.beds[name]; if (!b) return; b.g.gain.setTargetAtTime(v, this.ctx.currentTime, tc); this.levels[name] = +v.toFixed(3); }
  count(k) { this.events[k] = (this.events[k] || 0) + 1; }

  // positional one-shot: source at (x, z), listener at player, facing yaw
  panner(x, z, L, yaw) {
    const ctx = this.ctx; let node;
    if (ctx.createStereoPanner) { node = ctx.createStereoPanner();
      const dx = x - L.x, dz = z - L.z, d = Math.hypot(dx, dz) || 1;
      const rx = Math.cos(yaw), rz = -Math.sin(yaw); // right vector of facing (sin yaw, cos yaw)
      node.pan.value = clamp((dx * rx + dz * rz) / d, -1, 1) * 0.85;
    } else { node = ctx.createGain(); }
    const dist = ctx.createGain(); const d = Math.hypot(x - L.x, z - L.z); dist.gain.value = 1 / (1 + d / 9);
    node.connect(dist); dist.connect(this.bus); return node;
  }
  env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
  tone(out, type, f0, f1, dur, peak, t, a = 0.008) { const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur); this.env(g, t, a, peak, dur); o.connect(g); g.connect(out); o.start(t); o.stop(t + a + dur + 0.05); }
  hiss(out, type, f, q, dur, peak, t, a = 0.005, f1 = null) { const s = this.ctx.createBufferSource(); s.buffer = this.buf; const fl = this.ctx.createBiquadFilter(), g = this.ctx.createGain(); fl.type = type; fl.frequency.setValueAtTime(f, t); if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur); fl.Q.value = q; this.env(g, t, a, peak, dur); s.connect(fl); fl.connect(g); g.connect(out); s.start(t, Math.random() * 3); s.stop(t + a + dur + 0.05); }

  birdChirp(x, z, L, yaw, chorus = 1) {
    const out = this.panner(x, z, L, yaw), t = this.ctx.currentTime + 0.02, n = 2 + Math.floor(Math.random() * 3 * chorus);
    const base = rnd(2200, 4200);
    for (let i = 0; i < n; i++) { const tt = t + i * rnd(0.09, 0.16); if (Math.random() < 0.5) this.tone(out, 'sine', base, base * rnd(1.2, 1.6), 0.07, 0.07, tt); else this.tone(out, 'sine', base * 1.3, base * 0.8, 0.09, 0.06, tt); }
    this.count('bird');
  }
  rooster(x, z, L, yaw) { // cock-a-doodle-doo
    const out = this.panner(x, z, L, yaw), t = this.ctx.currentTime + 0.02;
    const seq = [[0, 520, 700, 0.18], [0.2, 660, 760, 0.12], [0.34, 780, 700, 0.14], [0.5, 600, 420, 0.42]];
    for (const [d, a, b, dur] of seq) { this.tone(out, 'sawtooth', a, b, dur, 0.045, t + d, 0.02); this.tone(out, 'square', a * 2, b * 2, dur, 0.012, t + d, 0.02); }
    this.count('rooster');
  }
  goat(x, z, L, yaw) { // bleat with vibrato
    const out = this.panner(x, z, L, yaw), t = this.ctx.currentTime + 0.02;
    for (let i = 0; i < 5; i++) this.tone(out, 'sawtooth', 420 + (i % 2) * 40, 380, 0.07, 0.035, t + i * 0.075, 0.01);
    this.count('goat');
  }
  pig(x, z, L, yaw) { const out = this.panner(x, z, L, yaw), t = this.ctx.currentTime + 0.02;
    for (const d of [0, 0.22]) { this.tone(out, 'square', 110, 70, 0.12, 0.05, t + d); this.hiss(out, 'lowpass', 500, 0.8, 0.1, 0.08, t + d); } this.count('pig'); }
  fish(x, z, L, yaw) { const out = this.panner(x, z, L, yaw), t = this.ctx.currentTime + 0.02;
    this.tone(out, 'sine', rnd(600, 900), 150, 0.16, 0.12, t); this.hiss(out, 'bandpass', 1800, 0.8, 0.25, 0.08, t + 0.03); this.count('fish'); }
  pant(L, yaw, dog) { const out = this.panner(dog.x, dog.z, L, yaw), t = this.ctx.currentTime + 0.02;
    for (let i = 0; i < 2; i++) this.hiss(out, 'bandpass', 1100, 1.2, 0.12, 0.06, t + i * 0.2, 0.03); this.count('pant'); }
  bark(L, yaw, dog) { const out = this.panner(dog.x, dog.z, L, yaw), t = this.ctx.currentTime + 0.01;
    for (const d of [0, 0.18]) { this.tone(out, 'square', 540, 240, 0.08, 0.08, t + d); this.hiss(out, 'bandpass', 1300, 2, 0.07, 0.18, t + d); } this.count('bark'); }
  cricket(L, yaw) { const a = Math.random() * 6.28, r = rnd(3, 12); const out = this.panner(L.x + Math.sin(a) * r, L.z + Math.cos(a) * r, L, yaw), t = this.ctx.currentTime + 0.02;
    const f = rnd(4200, 5000); for (let i = 0; i < 3; i++) this.tone(out, 'sine', f, f, 0.025, 0.025, t + i * 0.045, 0.004); this.count('cricket'); }
  footstep(surface, L, speed) {
    const out = this.bus, t = this.ctx.currentTime + 0.005, v = clamp(speed / 3.8, 0.3, 1);
    this.surface = surface;
    if (surface === 'sand') this.hiss(out, 'lowpass', 1400, 0.6, 0.13, 0.16 * v, t, 0.02, 500);
    else if (surface === 'mud') { this.hiss(out, 'lowpass', 700, 1.2, 0.16, 0.2 * v, t, 0.01, 200); this.tone(out, 'sine', 180, 90, 0.08, 0.05 * v, t); }
    else if (surface === 'rock') { this.hiss(out, 'bandpass', 2400, 1.5, 0.06, 0.16 * v, t, 0.002); this.tone(out, 'triangle', 320, 180, 0.05, 0.05 * v, t); }
    else if (surface === 'water') { this.hiss(out, 'bandpass', 1500, 0.7, 0.28, 0.26 * v, t, 0.01, 400); this.tone(out, 'sine', 500, 180, 0.12, 0.06 * v, t + 0.02); }
    else { this.hiss(out, 'highpass', 2600, 0.7, 0.11, 0.13 * v, t, 0.006); this.hiss(out, 'bandpass', 900, 1, 0.07, 0.08 * v, t, 0.004); } // leaves
    this.count('step:' + surface);
  }

  // e: { dt, pos, yaw, speed, hour, phase, water, groundY, slope, streamD, shoreD, fallsD, jungle, ridge, agents, roosters, hogs, dog, riding }
  update(e) {
    if (!this.ready) return;
    const dt = e.dt; this.t += dt;
    const night = e.phase === 'night', dawn = e.phase === 'dawn', dusk = e.phase === 'dusk';
    const shore = clamp(1 - e.shoreD / 260), stream = clamp(1 - e.streamD / 70) * (1 - shore * 0.3), falls = clamp(1 - e.fallsD / 420) ** 1.6;
    const jungle = clamp(e.jungle) * clamp(1 - shore * 0.8);
    this.mix = { shore: +shore.toFixed(2), stream: +stream.toFixed(2), falls: +falls.toFixed(2), jungle: +jungle.toFixed(2) };
    this.setBed('surf', 0.05 + 0.5 * shore);
    this.setBed('stream', 0.42 * stream * (1 - falls * 0.5));
    this.setBed('falls', 0.75 * falls);
    this.setBed('leaves', 0.16 * jungle * (night ? 0.5 : 1));
    this.setBed('insects', night ? 0 : 0.05 * jungle * (dawn ? 0.6 : 1));
    // wind: base + gusts, stronger on ridges
    this.gustT = (this.gustT || 0) - dt;
    if (this.gustT <= 0) { this.gustT = rnd(5, 14); this.gust = rnd(0.4, 1); this.gustLen = rnd(2.5, 5); this.count('gust'); }
    const gustK = this.gustLen > 0 ? Math.sin(Math.PI * clamp(1 - this.gustLen / 5)) * (this.gust || 0) : 0; this.gustLen = (this.gustLen || 0) - dt;
    const ridge = clamp(e.ridge);
    this.setBed('wind', 0.03 + 0.05 * ridge + (0.12 + 0.3 * ridge) * Math.max(0, gustK) * (this.gust || 0), 0.4);

    // footsteps by distance walked
    const P = e.pos;
    if (this.lastPos) { const d = Math.hypot(P.x - this.lastPos.x, P.z - this.lastPos.z); if (d < 3) this.walked += d; }
    this.lastPos = { x: P.x, z: P.z };
    const stride = e.speed > 2.6 ? 1.5 : 0.78;
    if (e.speed > 0.3 && !e.riding && this.walked >= stride) { this.walked = 0; this.footstep(e.surface, P, e.speed); }
    if (e.riding && e.speed > 0.5 && this.walked >= 1.3) { this.walked = 0; this.footstep('rock', P, e.speed * 0.6); }

    // one-shots
    const N = this.next, L = P;
    N.bird -= dt;
    if (N.bird <= 0) {
      const rate = night ? 0 : dawn ? 1.8 : dusk ? 1.2 : 1;
      N.bird = rate ? rnd(1.6, 5) / rate : 4;
      if (rate && jungle + shore * 0.3 > 0.15) { const a = Math.random() * 6.28, r = rnd(6, 28); this.birdChirp(P.x + Math.sin(a) * r, P.z + Math.cos(a) * r, L, e.yaw, dawn ? 1.6 : 1); }
    }
    N.cricket -= dt;
    if (N.cricket <= 0) { N.cricket = rnd(0.25, 0.9); if ((night || dusk) && e.shoreD > 30) this.cricket(L, e.yaw); }
    N.rooster -= dt;
    if (N.rooster <= 0) { N.rooster = rnd(9, 22); if (!night && e.roosters && e.roosters.length) { let best = null, bd = 140; for (const r of e.roosters) { const d = Math.hypot(r.x - P.x, r.z - P.z); if (d < bd) { bd = d; best = r; } } if (best) this.rooster(best.x, best.z, L, e.yaw); } }
    const near = (groups, R) => { let best = null, bd = R; for (const a of e.agents || []) { if (!groups.includes(a.group)) continue; const d = Math.hypot(a.x - P.x, a.z - P.z); if (d < bd) { bd = d; best = a; } } return best; };
    N.goat -= dt; if (N.goat <= 0) { N.goat = rnd(12, 30); const gt = !night && near(['goat'], 260); if (gt) this.goat(gt.x, gt.z, L, e.yaw); }
    N.pig -= dt; if (N.pig <= 0) { N.pig = rnd(14, 32); const pg = e.hogs && e.hogs.find((h) => Math.hypot(h.x - P.x, h.z - P.z) < 45); if (pg) this.pig(pg.x, pg.z, L, e.yaw); }
    N.fish -= dt; if (N.fish <= 0) { N.fish = rnd(3, 9); const f = near(['streamfish', 'climber'], 30) || (e.waterNear ? { x: e.waterNear.x, z: e.waterNear.z } : null); if (f && !night) this.fish(f.x, f.z, L, e.yaw); }
    N.pant -= dt; if (N.pant <= 0) { N.pant = rnd(1.2, 2.6); if (e.dog && e.dog.dist < 8 && (e.dog.speed > 1.2 || e.dog.hot)) this.pant(L, e.yaw, e.dog); }
  }
  state() { return { ready: this.ready, muted: sfxState.muted, levels: { ...this.levels }, mix: this.mix || null, events: { ...this.events }, surface: this.surface, bytes: 0 }; }
}
