// v0.15 save schema v2: one global save for the whole island, plus a per-zone section.
// {
//   v: 2, zone: '<current zone id>',
//   global: { player: { skills, thirst, hunger }, inventory: { items, pouch, sticks, gear }, journal: { seen },
//             amulets: <count>, settings: { sound, volume }, progress: { camp, best, daily, runs, hogBest },
//             onboard: { started, introDone, step, done, hints, inv } },
//   zones: { <zone id>: { markers: [...], fires: [...], respawn, hour, pos: { e, n, facing } } }
// }
// The older keys (napali-rpg:v1:<seed>, napali-rpg:loop, napali-rpg:alive) are still written by their own
// modules; v2 is assembled from the live game state and mirrors them, so nothing is stored twice by hand.
// A save written before v0.15 has no v2 key: it is migrated from the older keys on first load, and the
// older keys are left in place untouched.
import { START_ZONE } from './zones.js';
import { zoneById } from './zones.js';

export const SAVE2_KEY = 'napali-rpg:save2';
export const LOOP_KEY = 'napali-rpg:loop';
export const ALIVE_KEY = 'napali-rpg:alive';
export const MUTE_KEY = 'napali-rpg:mute';
export const VOL_KEY = 'napali-rpg:volume';

const readJSON = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

export function defaultOnboard() { return { started: false, introDone: false, step: 0, done: false, hints: {}, inv: { pot: false, lighter: false, filled: false, boiled: false } }; }

export function defaultSave2() {
  return { v: 2, zone: START_ZONE,
    global: { player: { skills: null, thirst: 1, hunger: 1 }, inventory: { items: {}, pouch: {}, sticks: 0, gear: {} }, journal: { seen: {} }, amulets: 0,
      settings: { sound: true, volume: 0.8 }, progress: { camp: 0, best: {}, daily: {}, runs: 0, hogBest: {} }, onboard: defaultOnboard() },
    zones: {} };
}
export function defaultZone() { return { markers: [], fires: [], respawn: null, hour: null, pos: null }; }

// Build a v2 save from the pre-v0.15 keys. Every field of every older key is carried over.
export function migrateV1(seed = 1337) {
  const s = defaultSave2();
  const v1 = readJSON('napali-rpg:v1:' + seed), loop = readJSON(LOOP_KEY), alive = readJSON(ALIVE_KEY);
  let mute = null, vol = null; try { mute = localStorage.getItem(MUTE_KEY); vol = localStorage.getItem(VOL_KEY); } catch (e) { /* blocked */ }
  const z = defaultZone();
  if (v1) { if (v1.skills) s.global.player.skills = v1.skills; if (Array.isArray(v1.markers)) z.markers = v1.markers.slice(); }
  if (loop) {
    s.global.inventory.items = { ...obj(loop.items) }; s.global.inventory.pouch = { ...obj(loop.pouch) }; s.global.inventory.gear = { ...obj(loop.gear) };
    s.global.amulets = (loop.items && +loop.items.amulet) || 0;
    s.global.progress = { camp: loop.camp | 0, best: { ...obj(loop.best) }, daily: { ...obj(loop.daily) }, runs: loop.runs | 0, hogBest: { ...obj(loop.hogBest) } };
  }
  if (alive) {
    s.global.journal.seen = { ...obj(alive.seen) }; s.global.inventory.sticks = Math.max(0, alive.sticks | 0);
    z.fires = Array.isArray(alive.fires) ? alive.fires.slice() : []; z.respawn = Number.isInteger(alive.respawn) ? alive.respawn : null;
    z.hour = alive.hour != null ? +alive.hour : null;
  }
  s.global.settings.sound = mute !== '1'; if (vol != null && isFinite(+vol)) s.global.settings.volume = Math.max(0, Math.min(1, +vol));
  const had = !!(v1 || loop || alive);
  // an older player already knows the valley: no castaway opening for them
  if (had) { s.global.onboard.started = true; s.global.onboard.introDone = true; s.global.onboard.done = true; s.global.onboard.step = 99; }
  s.zones[START_ZONE] = z;
  s.migratedFrom = had ? 1 : 0;
  return { save: s, hadLegacy: had };
}

export function normalize2(raw) {
  const s = defaultSave2(); if (!raw || typeof raw !== 'object' || raw.v !== 2) return null;
  const g = obj(raw.global), d = s.global;
  s.zone = typeof raw.zone === 'string' ? raw.zone : START_ZONE;
  d.player = { ...d.player, ...obj(g.player) };
  d.inventory = { ...d.inventory, ...obj(g.inventory) };
  d.journal = { seen: { ...obj(obj(g.journal).seen) } };
  d.amulets = +g.amulets || 0;
  d.settings = { ...d.settings, ...obj(g.settings) };
  d.progress = { ...d.progress, ...obj(g.progress) };
  d.onboard = { ...defaultOnboard(), ...obj(g.onboard), hints: { ...obj(obj(g.onboard).hints) }, inv: { ...defaultOnboard().inv, ...obj(obj(g.onboard).inv) } };
  for (const [id, zz] of Object.entries(obj(raw.zones))) s.zones[id] = { ...defaultZone(), ...obj(zz) };
  if (raw.migratedFrom != null) s.migratedFrom = raw.migratedFrom;
  return s;
}

// Load v2, or migrate. Returns { save, fresh, migrated }.
export function loadSave2(seed = 1337) {
  const cur = normalize2(readJSON(SAVE2_KEY));
  if (cur) return { save: cur, fresh: false, migrated: false };
  const m = migrateV1(seed);
  return { save: m.save, fresh: !m.hadLegacy, migrated: m.hadLegacy };
}
export function writeSave2(s) { try { localStorage.setItem(SAVE2_KEY, JSON.stringify(s)); } catch (e) { /* blocked */ } }
export function clearAllSaves(seed = 1337) {
  try { for (const k of [SAVE2_KEY, 'napali-rpg:v1:' + seed, LOOP_KEY, ALIVE_KEY]) localStorage.removeItem(k); } catch (e) { /* blocked */ }
}
export function zoneState(s, id = s.zone) { if (!s.zones[id]) s.zones[id] = defaultZone(); return s.zones[id]; }
