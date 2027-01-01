// Tiny procedural sound kit (WebAudio, no files). The AudioContext is created only inside a user
// gesture (first key / pointer press), so there are no autoplay warnings. M or the HUD button mutes.
const KEY = 'napali-rpg:mute';
let ctx = null, master = null, noise = null, scrape = null, scrapeGain = null;
let muted = false;
try { muted = localStorage.getItem(KEY) === '1'; } catch (e) { /* storage blocked */ }
export const sfxState = { get ready() { return !!ctx; }, get muted() { return muted; }, played: {} };

export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  try {
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.55; master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 1, ctx.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { ctx = null; }
}
export function setMuted(m) {
  muted = !!m;
  try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch (e) { /* ignore */ }
  applyGain();
}
export function toggleMute() { setMuted(!muted); return muted; }
// v0.15: volume (0..1) and hooks for the environmental soundscape (src/soundscape.js)
const VKEY = 'napali-rpg:volume';
let volume = 0.8;
try { const v = parseFloat(localStorage.getItem(VKEY)); if (isFinite(v)) volume = Math.max(0, Math.min(1, v)); } catch (e) { /* blocked */ }
function applyGain() { if (master) master.gain.setTargetAtTime(muted ? 0 : 0.55 * volume, ctx.currentTime, 0.02); }
export function setVolume(v) { volume = Math.max(0, Math.min(1, +v || 0)); try { localStorage.setItem(VKEY, String(volume)); } catch (e) { /* ignore */ } applyGain(); return volume; }
export function getVolume() { return volume; }
export function audioNodes() { return ctx ? { ctx, master, noise } : null; }
const unlockHooks = [];
export function onAudioUnlock(fn) { if (ctx) fn(audioNodes()); else unlockHooks.push(fn); }
const _unlock = unlockAudio;
unlockAudio = function () { const had = !!ctx; _unlock(); if (!had && ctx) { applyGain(); for (const fn of unlockHooks.splice(0)) { try { fn(audioNodes()); } catch (e) { console.warn('audio hook', e); } } } };

function env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
function noiseSrc() { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; return s; }
function osc(type, f0, f1, dur, peak, t) {
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  env(g, t, 0.005, peak, dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}
function burst(type, f0, f1, q, dur, peak, t, a = 0.01) {
  const s = noiseSrc(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
  env(g, t, a, peak, dur); s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.5); s.stop(t + a + dur + 0.05);
}

export function sfx(name, arg = 0) {
  sfxState.played[name] = (sfxState.played[name] || 0) + 1;
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  switch (name) {
    case 'whoosh': burst('bandpass', 350, 1800, 1.4, 0.45, 0.35 + 0.25 * Math.min(1, arg), t, 0.12); break;
    case 'thud': osc('sine', 130, 42, 0.22, 0.5 * Math.min(1, 0.4 + arg), t); burst('lowpass', 900, 120, 0.7, 0.12, 0.25 * Math.min(1, 0.3 + arg), t); break;
    case 'splash': burst('bandpass', 1400, 300, 0.8, 0.55 + 0.3 * arg, 0.5, t); osc('sine', 340, 110, 0.18, 0.18, t + 0.02); break;
    case 'ploop': osc('sine', 720, 140, 0.22, 0.45, t); burst('bandpass', 1600, 260, 0.7, 0.9, 0.55, t + 0.05); osc('triangle', 300, 600, 0.12, 0.12, t + 0.32); break;
    case 'tick': { const f = 520 * Math.pow(2, Math.min(14, arg) * 2 / 12); osc('triangle', f, f * 1.02, 0.11, 0.22, t); osc('sine', f * 2, f * 2, 0.06, 0.07, t); break; }
    case 'lost': osc('sine', 420, 230, 0.35, 0.12, t); break;
    case 'jump': osc('triangle', 260, 520, 0.12, 0.12, t); break;
    case 'chime': osc('sine', 1318, 1318, 0.22, 0.16 * (0.6 + arg), t); osc('sine', 1760, 1760, 0.34, 0.13 * (0.6 + arg), t + 0.07); osc('triangle', 2637, 2637, 0.2, 0.05 + 0.05 * arg, t + 0.13); break;
    case 'bark': for (const d of [0, 0.17]) { osc('square', 560, 240, 0.08, 0.16, t + d); burst('bandpass', 1300, 450, 2.2, 0.07, 0.32, t + d, 0.004); } break;
    // v0.12 hog rider
    case 'squeal': osc('sawtooth', 620, 1450, 0.11, 0.1, t); osc('sawtooth', 1450, 700, 0.2, 0.09, t + 0.1); osc('square', 1100, 900, 0.08, 0.04, t + 0.04); break;
    case 'grunt': { const a = 0.4 + 0.6 * Math.min(1, arg); for (const d of [0, 0.14]) { osc('square', 120, 75, 0.1, 0.07 * a, t + d); burst('lowpass', 500, 140, 0.8, 0.09, 0.12 * a, t + d); } break; }
    case 'crash': burst('bandpass', 2600, 700, 0.8, 0.32, 0.38, t, 0.005); burst('lowpass', 700, 150, 0.7, 0.18, 0.22, t); break;
    case 'hearts': osc('sine', 880, 880, 0.12, 0.12, t); osc('sine', 1175, 1175, 0.14, 0.12, t + 0.1); osc('sine', 1568, 1568, 0.22, 0.1, t + 0.2); break;
    case 'hooves': burst('lowpass', 420, 90, 0.9, 0.06, 0.12 * Math.min(1, 0.3 + arg), t, 0.003); break;
    case 'stumble': osc('square', 180, 120, 0.12, 0.06, t); osc('square', 150, 100, 0.12, 0.06, t + 0.13); break;
  }
}
// continuous slide scrape, level 0..1
export function scrapeLevel(level) {
  if (!ctx) return;
  if (!scrape) {
    scrape = noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2300; f.Q.value = 0.9;
    scrapeGain = ctx.createGain(); scrapeGain.gain.value = 0; scrape.connect(f); f.connect(scrapeGain); scrapeGain.connect(master); scrape.start();
  }
  scrapeGain.gain.setTargetAtTime(muted ? 0 : Math.min(1, level) * 0.22, ctx.currentTime, 0.05);
}
