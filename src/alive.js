// v0.13 Phase A "alive world": day/night cycle, campfires, and the wildlife of docs/fauna.md.
// Everything alive is drawn by ONE instanced mesh (animals, sticks, fire rings, flames), so the whole
// update costs one draw call; stars and the moon live in the sky shader (no extra call).
import * as THREE from 'three';
import { LOOK, GRADE_DAY } from './look.js';

export const DAY_SECONDS = 14 * 60;          // one full day = 14 real minutes (allowed 12-16)
export const ALIVE_KEY = 'napali-rpg:alive';
const D2R = Math.PI / 180;

// ---------- the confirmed animals of docs/fauna.md (99), grouped into the kinds drawn here ----------
// g = visual group, act = when it is out: day | dusk (dusk + night) | night | any
export const FAUNA = [
  ['elepaio', 'Kauaʻi ʻelepaio', 'forest', 'day'], ['amakihi', 'Kauaʻi ʻamakihi', 'forest', 'day'], ['anianiau', 'ʻAnianiau', 'forest', 'day'],
  ['apapane', 'ʻApapane', 'forest', 'day'], ['akekee', 'ʻAkekeʻe', 'forest', 'day'], ['puaiohi', 'Puaiohi', 'forest', 'day'],
  ['akikiki', 'ʻAkikiki', 'forest', 'day'], ['iiwi', 'ʻIʻiwi', 'forest', 'day'],
  ['noio', 'Noio, black noddy', 'seabird', 'day'], ['iwa', 'ʻIwa, great frigatebird', 'soar', 'day'], ['akeake', 'ʻAkeʻakē, band-rumped storm-petrel', 'nightbird', 'night'],
  ['koaekea', 'Koaʻe kea, white-tailed tropicbird', 'soar', 'day'], ['koaeula', 'Koaʻe ʻula, red-tailed tropicbird', 'seabird', 'day'],
  ['ao', 'ʻAʻo, Newell\'s shearwater', 'nightbird', 'night'], ['uau', 'ʻUaʻu, Hawaiian petrel', 'nightbird', 'night'],
  ['uaukani', 'ʻUaʻu kani, wedge-tailed shearwater', 'seabird', 'day'], ['aabrown', 'ʻĀ, brown booby', 'seabird', 'day'], ['aared', 'ʻĀ, red-footed booby', 'seabird', 'day'],
  ['moli', 'Mōlī, Laysan albatross', 'seabird', 'day'],
  ['koloa', 'Koloa maoli, Hawaiian duck', 'waterbird', 'day'], ['nene', 'Nēnē, Hawaiian goose', 'ground', 'day'], ['aukuu', 'ʻAukuʻu, black-crowned night heron', 'waterbird', 'dusk'],
  ['kolea', 'Kōlea, Pacific golden-plover', 'shore', 'day'], ['akekeke', 'ʻAkekeke, ruddy turnstone', 'shore', 'day'], ['ulili', 'ʻŪlili, wandering tattler', 'shore', 'day'],
  ['pueo', 'Pueo, Hawaiian short-eared owl', 'owl', 'dusk'], ['barnowl', 'Barn owl', 'owl', 'night'],
  ['whiteeye', 'Warbling white-eye', 'forest', 'day'], ['hwamei', 'Hwamei', 'forest', 'day'], ['shama', 'White-rumped shama', 'forest', 'day'],
  ['myna', 'Common myna', 'ground', 'day'], ['ncardinal', 'Northern cardinal', 'forest', 'day'], ['housefinch', 'House finch', 'forest', 'day'],
  ['bushwarbler', 'Japanese bush-warbler', 'forest', 'day'], ['junglefowl', 'Red junglefowl, moa', 'rooster', 'day'],
  ['zebradove', 'Zebra dove', 'ground', 'day'], ['spotteddove', 'Spotted dove', 'ground', 'day'], ['munia', 'Scaly-breasted munia', 'ground', 'day'],
  ['pheasant', 'Ring-necked pheasant', 'ground', 'day'], ['redcrested', 'Red-crested cardinal', 'forest', 'day'], ['javasparrow', 'Java sparrow', 'ground', 'day'],
  ['housesparrow', 'House sparrow', 'ground', 'day'], ['parakeet', 'Rose-ringed parakeet', 'forest', 'day'],
  ['aeo', 'Aeʻo, Hawaiian stilt', 'waterbird', 'day'], ['alaeke', 'ʻAlae keʻokeʻo, Hawaiian coot', 'waterbird', 'day'], ['alaeula', 'ʻAlae ʻula, Hawaiian gallinule', 'waterbird', 'day'],
  ['opeapea', 'ʻŌpeʻapeʻa, Hawaiian hoary bat', 'bat', 'dusk'],
  ['damselfly', 'Pinao, damselflies', 'insect', 'day'], ['butterfly', 'Pulelehua, Kamehameha butterfly', 'insect', 'day'], ['casemoth', 'Hyposmocoma case-bearing moths', 'moth', 'night'],
  ['picturewing', 'Drosophila sharpii, picture-wing fly', 'insect', 'day'], ['longlegged', 'Sigmatineurum napali, long-legged fly', 'insect', 'day'], ['mosquito', 'Mosquitoes', 'moth', 'night'],
  ['pig', 'Feral pig', 'hog', 'any'], ['goat', 'Feral goat', 'goat', 'day'], ['deer', 'Columbian black-tailed deer', 'deer', 'dusk'],
  ['rat', 'Rats', 'small', 'night'], ['mouse', 'House mouse', 'small', 'night'], ['cat', 'Feral cat', 'small', 'night'],
  ['seedbug', 'Nysius seed bugs', 'insect', 'day'], ['spider', 'Tetragnatha spiders', 'insect', 'day'], ['carelia', 'Carelia land snails (their old shells)', 'shell', 'any'],
  ['nakea', 'ʻOʻopu nākea', 'streamfish', 'day'], ['alamo', 'ʻOʻopu ʻalamoʻo', 'climber', 'day'], ['nopili', 'ʻOʻopu nōpili', 'climber', 'day'], ['akupa', 'ʻOʻopu ʻakupa', 'streamfish', 'day'],
  ['opae', 'ʻŌpae kalaʻole', 'shrimp', 'day'], ['hihiwai', 'Hīhīwai', 'snail', 'any'], ['newcomb', 'Newcomb\'s snail', 'snail', 'any'], ['lymnaea', 'Lymnaea aulacospira', 'snail', 'any'],
  ['monkseal', 'Hawaiian monk seal, ʻīlioholoikauaua', 'seal', 'day'], ['spinner', 'Hawaiian spinner dolphin, naiʻa', 'dolphin', 'day'], ['bottlenose', 'Common bottlenose dolphin', 'dolphin', 'day'],
  ['humpback', 'Humpback whale, koholā', 'whale', 'day'], ['honu', 'Honu, green sea turtle', 'turtle', 'day'], ['honuea', 'Honuʻea, hawksbill sea turtle', 'turtle', 'day'],
  ['hammerhead', 'Hammerhead shark', 'shark', 'day'], ['yellowtang', 'Yellow tang, lauʻīpala', 'reef', 'day'], ['manini', 'Manini, convict tang', 'reef', 'day'],
  ['kihikihi', 'Kihikihi, Moorish idol', 'reef', 'day'], ['humuhumu', 'Humuhumunukunukuāpuaʻa', 'reef', 'day'], ['uhu', 'Uhu, parrotfish', 'reef', 'day'],
  ['kikakapu', 'Kikākapu, butterflyfish', 'reef', 'day'], ['wrasse', 'Wrasses', 'reef', 'day'], ['aha', 'ʻAha, needlefish', 'reef', 'day'],
  ['surgeon', 'Surgeonfish', 'reef', 'day'], ['pakuikui', 'Pākuʻikuʻi, Achilles tang', 'reef', 'day'], ['kala', 'Kala, unicornfish', 'reef', 'day'],
  ['malolo', 'Mālolo, flying fish', 'flyingfish', 'day'], ['lionfish', 'Lionfish', 'reef', 'day'],
  ['urchin', 'Sea urchins, wana', 'tidepool', 'any'], ['coral', 'Corals', 'tidepool', 'any'],
  ['cowrie', 'Cowries, leho', 'shell', 'any'], ['cone', 'Cone shells', 'shell', 'any'], ['puka', 'Puka shells', 'shell', 'any'], ['conch', 'Conch shells', 'shell', 'any'],
  ['niihau', 'Niʻihau shells', 'shell', 'any'], ['auger', 'Auger shells', 'shell', 'any'], ['drupe', 'Drupes and dove shells', 'shell', 'any'],
].map(([id, name, group, act]) => ({ id, name, group, act }));
// shell kinds drawn as small static shells
export const PROTECTED = new Set(['monkseal', 'honu', 'honuea']);

// colours per species for the small birds / fish (body colour)
const COL = {
  elepaio: '#8a6a4a', amakihi: '#b8c83a', anianiau: '#e8dc40', apapane: '#b8202a', akekee: '#d8c830', puaiohi: '#8a8078', akikiki: '#9a9488', iiwi: '#e0341e',
  noio: '#2a2a30', koaeula: '#f4f2ee', uaukani: '#5a4a40', aabrown: '#6a4a30', aared: '#f0ece4', moli: '#f0f0ee', akeake: '#3a3a42', ao: '#2e2e34', uau: '#4a4644',
  koloa: '#7a5a38', nene: '#8a7a5a', aukuu: '#4a4e58', kolea: '#b8a060', akekeke: '#7a4a30', ulili: '#7a7a70', pueo: '#a8804a', barnowl: '#e0d4b8',
  whiteeye: '#a8b84a', hwamei: '#8a5a34', shama: '#2a2a3a', myna: '#4a3428', ncardinal: '#c8262a', housefinch: '#b05a4a', bushwarbler: '#8a7a4a',
  zebradove: '#b0a898', spotteddove: '#a08878', munia: '#6a4a34', pheasant: '#9a4a2a', redcrested: '#8a8a8a', javasparrow: '#8a8a92', housesparrow: '#8a7050', parakeet: '#5ac83a',
  ae: '#3a3a3a', alaeke: '#3a3a3e', alaeula: '#3a3438',
  yellowtang: '#f4d820', manini: '#d8dcd0', kihikihi: '#f0e8c0', humuhumu: '#4a7aa0', uhu: '#3aa08a', kikakapu: '#f0d040', wrasse: '#3a9a6a', aha: '#b8c8d0',
  surgeon: '#8a6a3a', pakuikui: '#2a2a30', kala: '#8a9aa0', lionfish: '#b0503a', malolo: '#4a6a9a',
  nakea: '#6a6a50', akupa: '#5a4a3a', alamo: '#4a4a40', nopili: '#6a6a58',
};

// ---------- tiny geometry builder: every vertex carries its shape id and a part role ----------
// roles: 0 body, 1 wing/flipper L, 2 wing/flipper R, 3 tail, 4 legs, 5 head/extras
function aliveGeo() {
  const P = [], C = [], R = [], SH = [], col = new THREE.Color();
  let shape = 0;
  const V = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  const push = (geo, m, color, role) => { const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(m); const p = g.getAttribute('position'); col.set(color);
    for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); C.push(col.r, col.g, col.b); R.push(role); SH.push(shape); } };
  const oct = () => new THREE.OctahedronGeometry(1, 0), tet = () => new THREE.TetrahedronGeometry(1, 0);
  const tri = (pts) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); return g; };
  const W = '#ffffff';
  shape = 0; // flier (v0.14: fuller body + longer wings so seabirds read against the cliffs)
  push(oct(), V(0, 0, 0, 0, 0, 0, 0.11, 0.1, 0.3), W, 0);
  push(oct(), V(0, -0.01, 0.02, 0, 0, 0, 0.1, 0.07, 0.2), W, 0);
  push(tet(), V(0, 0.02, 0.3, Math.PI / 2, 0, 0, 0.05, 0.07, 0.05), W, 5);
  for (const s of [-1, 1]) { push(tri([0, 0, 0.14, s * 0.62, 0, 0.02, s * 0.3, 0, -0.14]), V(0, 0.02, 0), W, s < 0 ? 1 : 2); push(tri([s * 0.3, 0, -0.14, s * 0.62, 0, 0.02, s * 0.95, 0, -0.2]), V(0, 0.02, 0), W, s < 0 ? 1 : 2); }
  push(tri([-0.06, 0, -0.2, 0.06, 0, -0.2, 0, 0, -0.42]), V(0, 0, 0), W, 3);
  shape = 1; // fish
  push(oct(), V(0, 0, 0, 0, 0, 0, 0.06, 0.11, 0.25), W, 0);
  push(tri([0, -0.1, -0.2, 0, 0.1, -0.2, 0, 0, -0.38]), V(0, 0, 0), W, 3);
  shape = 2; // turtle
  push(oct(), V(0, 0.04, 0, 0, 0, 0, 0.42, 0.16, 0.5), '#4a6a3a', 0);
  push(tet(), V(0, 0.02, 0.58, Math.PI / 2, 0, 0, 0.1, 0.12, 0.08), '#7a8a5a', 5);
  for (const s of [-1, 1]) push(tri([s * 0.3, 0, 0.3, s * 0.75, 0, 0.2, s * 0.32, 0, 0.12]), V(0, 0, 0), '#6a7a4a', s < 0 ? 1 : 2);
  shape = 3; // seal (v0.14: rounded body, raised chest, neck + head, rear flippers, so it no longer reads as a flat slab)
  push(new THREE.SphereGeometry(1, 5, 3), V(0, 0.3, -0.05, 0, 0, 0, 0.36, 0.3, 0.9), '#8a8078', 0);
  push(oct(), V(0, 0.42, 0.55, 0, 0, 0, 0.27, 0.27, 0.36), '#8f857c', 0);
  push(oct(), V(0, 0.62, 0.86, 0, 0, 0, 0.14, 0.2, 0.2), '#8a8078', 5);
  push(tet(), V(0, 0.6, 1.08, Math.PI / 2, 0, 0, 0.09, 0.1, 0.08), '#6a625a', 5);
  for (const sd of [-1, 1]) push(tri([sd * 0.08, 0.12, -0.85, sd * 0.34, 0.1, -1.25, sd * 0.02, 0.12, -1.1]), V(0, 0, 0), '#6a625a', 3);
  for (const s of [-1, 1]) push(tri([s * 0.25, 0.08, 0.3, s * 0.55, 0.04, 0.05, s * 0.25, 0.08, 0.1]), V(0, 0, 0), '#6a625a', s < 0 ? 1 : 2);
  shape = 4; // dolphin
  push(oct(), V(0, 0, 0, 0, 0, 0, 0.22, 0.24, 0.95), '#6a7a8a', 0);
  push(tet(), V(0, 0, 1.05, Math.PI / 2, 0, 0, 0.07, 0.25, 0.07), '#6a7a8a', 5);
  push(tri([0, 0.2, 0.1, 0, 0.5, -0.15, 0, 0.2, -0.2]), V(0, 0, 0), '#5a6a7a', 5);
  push(tri([-0.28, 0, -0.9, 0.28, 0, -0.9, 0, 0, -1.15]), V(0, 0, 0), '#5a6a7a', 3);
  shape = 5; // whale
  push(oct(), V(0, 0, 0, 0, 0, 0, 1.5, 1.4, 6.0), '#2a3440', 0);
  for (const s of [-1, 1]) push(tri([s * 1.0, -0.8, 2.0, s * 4.2, -1.0, -0.4, s * 1.0, -0.8, 0.2]), V(0, 0, 0), '#d8e0e4', s < 0 ? 1 : 2);
  push(tri([-1.9, 0, -5.6, 1.9, 0, -5.6, 0, 0, -7.0]), V(0, 0, 0), '#2a3440', 3);
  shape = 6; // goat / deer
  push(oct(), V(0, 0.62, 0, 0, 0, 0, 0.2, 0.22, 0.46), W, 0);
  push(tet(), V(0, 0.88, 0.5, Math.PI / 2, 0, 0, 0.09, 0.18, 0.1), W, 5);
  for (const s of [-1, 1]) push(tri([s * 0.05, 0.95, 0.38, s * 0.08, 1.22, 0.28, s * 0.07, 0.95, 0.33]), V(0, 0, 0), '#d8d0c0', 5);
  for (const s of [-1, 1]) for (const t of [-1, 1]) push(tri([s * 0.11 - 0.025, 0.5, t * 0.28, s * 0.11 + 0.025, 0.5, t * 0.28, s * 0.11, 0.0, t * 0.28]), V(0, 0, 0), W, 4);
  shape = 7; // insect
  push(tri([0, 0, 0.06, 0, 0, -0.06, 0.005, 0.01, 0]), V(0, 0, 0), '#3a3028', 0);
  for (const s of [-1, 1]) push(tri([0, 0, 0.04, s * 0.12, 0, 0.02, s * 0.05, 0, -0.07]), V(0, 0, 0), W, s < 0 ? 1 : 2);
  shape = 8; // small mammal
  push(oct(), V(0, 0.1, 0, 0, 0, 0, 0.07, 0.07, 0.16), W, 0);
  push(tet(), V(0, 0.12, 0.18, Math.PI / 2, 0, 0, 0.05, 0.06, 0.05), W, 5);
  push(tri([0, 0.08, -0.14, 0.01, 0.08, -0.14, 0, 0.05, -0.34]), V(0, 0, 0), '#c8a090', 3);
  shape = 9; // stick
  push(tri([-0.04, 0.02, -0.45, 0.04, 0.02, -0.45, 0, 0.02, 0.45]), V(0, 0, 0, 0, 0.4, 0), '#8a6a48', 0);
  push(tri([0.06, 0.03, -0.15, 0.12, 0.03, -0.15, 0.3, 0.03, 0.3]), V(0, 0, 0), '#a08058', 0);
  shape = 10; // fire ring
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; push(tet(), V(Math.cos(a) * 0.62, 0.08, Math.sin(a) * 0.62, 0, a, 0, 0.17, 0.12, 0.14), i % 2 ? '#5a5a58' : '#6a6660', 0); }
  for (let i = 0; i < 3; i++) push(tri([-0.05, 0.1, -0.4, 0.05, 0.1, -0.4, 0, 0.1, 0.4]), V(0, 0, 0, 0, i * 1.05, 0), '#4a3424', 3);
  shape = 11; // flame
  push(new THREE.ConeGeometry(0.26, 0.8, 4), V(0, 0.55, 0), '#ff8a1e', 0);
  push(new THREE.ConeGeometry(0.13, 0.5, 3), V(0, 0.42, 0), '#ffe27a', 5);
  shape = 12; // snail / urchin
  push(tet(), V(0, 0.04, 0, 0, 0, 0, 0.07, 0.05, 0.08), W, 0);
  shape = 13; // shrimp
  push(tet(), V(0, 0.02, 0, 0, 0, 0, 0.025, 0.025, 0.07), '#d8c8b0', 0);
  shape = 14; // v0.14 gecko on a rock: flat body, four splayed legs, long tail
  push(oct(), V(0, 0.025, 0, 0, 0, 0, 0.035, 0.02, 0.09), '#7a9a4a', 0);
  push(tet(), V(0, 0.025, 0.1, Math.PI / 2, 0, 0, 0.028, 0.035, 0.02), '#8aaa52', 5);
  push(tri([-0.008, 0.02, -0.08, 0.008, 0.02, -0.08, 0, 0.015, -0.24]), V(0, 0, 0), '#6a8a40', 3);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) push(tri([sx * 0.03, 0.015, sz * 0.05, sx * 0.08, 0.005, sz * 0.05 + 0.02, sx * 0.075, 0.005, sz * 0.05 - 0.015]), V(0, 0, 0), '#6a8a40', 4);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aRole', new THREE.Float32BufferAttribute(R, 1));
  g.setAttribute('aShape', new THREE.Float32BufferAttribute(SH, 1));
  g.computeVertexNormals();
  g.computeBoundingSphere(); g.boundingSphere.radius = 20;
  return g;
}
function subsetGeo(geo, shapes) {
  const idx = []; const sh = geo.getAttribute('aShape');
  for (let i = 0; i < sh.count; i++) if (shapes.includes(sh.getX(i))) idx.push(i);
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'color', 'aRole', 'aShape']) { const a = geo.getAttribute(name), out = new Float32Array(idx.length * a.itemSize);
    idx.forEach((k, j) => { for (let c = 0; c < a.itemSize; c++) out[j * a.itemSize + c] = a.array[k * a.itemSize + c]; });
    g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize)); }
  g.computeVertexNormals(); // v0.13: the lit fauna material needs normals, or every animal shades black
  g.computeBoundingSphere(); g.boundingSphere.radius = 20; return g;
}
const GROUP_OF = (shape) => shape === 0 || shape === 7 ? 'birds' : shape === 1 || shape === 12 || shape === 13 ? 'fish' : 'land';
const SHAPE_OF = { soar: 0, seabird: 0, nightbird: 0, forest: 0, waterbird: 0, ground: 0, shore: 0, owl: 0, bat: 0, flyingfish: 1,
  streamfish: 1, climber: 1, reef: 1, shark: 1, turtle: 2, seal: 3, dolphin: 4, whale: 5, goat: 6, deer: 6, insect: 7, moth: 7, small: 8, snail: 12, tidepool: 12, shell: 12, shrimp: 13, gecko: 14 };
const SIZE_OF = { soar: 1.6, seabird: 1.1, nightbird: 0.9, forest: 0.32, waterbird: 0.8, ground: 0.45, shore: 0.45, owl: 0.9, bat: 0.5, flyingfish: 0.9,
  streamfish: 0.6, climber: 0.45, reef: 0.7, shark: 3.2, turtle: 1.0, seal: 1.0, dolphin: 1.1, whale: 1.0, goat: 1.0, deer: 1.3, insect: 1.0, moth: 0.6, small: 1.0, snail: 1.0, tidepool: 1.2, shrimp: 1.0, gecko: 1.0 };

// ---------- day/night ----------
// [hour, tint rgb, brightness, fog rgb, sky horizon rgb, sky top rgb, night amount]
const KEYS = [
  [0.0, [0.55, 0.62, 0.85], 0.40, [0.05, 0.07, 0.13], [0.06, 0.08, 0.16], [0.01, 0.02, 0.06], 1],
  [5.0, [0.55, 0.62, 0.85], 0.42, [0.06, 0.08, 0.14], [0.08, 0.09, 0.18], [0.02, 0.03, 0.08], 1],
  [6.2, [1.0, 0.72, 0.55], 0.72, [0.62, 0.52, 0.52], [0.95, 0.62, 0.45], [0.25, 0.32, 0.58], 0.35],
  [7.5, [1, 1, 1], 1, [0.74, 0.88, 0.98], [0.86, 0.95, 1.0], [0.02, 0.18, 0.68], 0], // v0.16 anime-summer haze + sapphire
  [16.5, [1, 1, 1], 1, [0.74, 0.88, 0.98], [0.86, 0.95, 1.0], [0.02, 0.18, 0.68], 0],
  [17.8, [1.0, 0.78, 0.55], 0.86, [0.86, 0.66, 0.52], [0.98, 0.70, 0.42], [0.20, 0.30, 0.62], 0.12],
  [18.6, [1.0, 0.72, 0.5], 0.84, [0.72, 0.42, 0.36], [0.98, 0.48, 0.28], [0.42, 0.26, 0.46], 0.45],
  [19.4, [0.62, 0.62, 0.86], 0.46, [0.16, 0.16, 0.28], [0.30, 0.22, 0.38], [0.04, 0.05, 0.16], 0.9],
  [20.5, [0.55, 0.62, 0.85], 0.40, [0.05, 0.07, 0.13], [0.06, 0.08, 0.16], [0.01, 0.02, 0.06], 1],
  [24.0, [0.55, 0.62, 0.85], 0.40, [0.05, 0.07, 0.13], [0.06, 0.08, 0.16], [0.01, 0.02, 0.06], 1],
];
const lerp = (a, b, t) => a + (b - a) * t;
function sampleKeys(h) {
  let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1][0] < h) i++;
  const a = KEYS[i], b = KEYS[i + 1], t = Math.max(0, Math.min(1, (h - a[0]) / (b[0] - a[0])));
  const v3 = (k) => a[k].map((x, j) => lerp(x, b[k][j], t));
  return { tint: v3(1), bright: lerp(a[2], b[2], t), fog: v3(3), hor: v3(4), top: v3(5), night: lerp(a[6], b[6], t) };
}
export function parseTime(v) {
  if (v == null) return null;
  const named = { dawn: 6.2, sunrise: 6.4, morning: 9, noon: 12, day: 11, afternoon: 15, sunset: 18.3, dusk: 18.8, night: 22, midnight: 0 };
  if (v in named) return named[v];
  const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(v);
  if (m) return (+m[1] % 24) + (+m[2] || 0) / 60;
  const f = parseFloat(v); return Number.isFinite(f) ? ((f % 24) + 24) % 24 : null;
}

export class Alive {
  constructor(o) {
    Object.assign(this, o); // scene, sky, clouds, sea, terrain, river, sun, hemi, demW, ground, waterAt, quality, params, jungle, ...
    const p = this.params;
    this.cycle = p.get('daynight') !== '0';
    this.weather = p.get('weather') === 'storm' ? 'storm' : 'clear'; this.rate = 1;
    this.faunaOn = p.get('fauna') !== '0' && !!this.demW;
    const t0 = parseTime(p.get('time'));
    this.hour = t0 != null ? t0 : 10.5;
    this.elapsed = 0; this.time = 0;
    this.low = this.quality === 'low';
    this.DN = { value: new THREE.Vector3(1, 1, 1) };
    this.HERO = { value: new THREE.Vector3(1, 1, 1) }; this.DNL = { value: new THREE.Vector3(1, 1, 1) }; this.RIM = { value: 0 };
    this.state = { night: 0, bright: 1 };
    this.seen = {}; this.sticks = 0; this.fires = []; this.respawn = null; this.trimmed = false;
    this.load();
    if (t0 != null) this.hour = t0;
    this.setupSky();
    this.fireLight = new THREE.PointLight(0xffa040, 0, 16, 1.6); this.scene.add(this.fireLight);
    this.buildFauna();
    this.applyTime();
  }
  load() {
    try { const s = JSON.parse(localStorage.getItem(ALIVE_KEY) || 'null'); if (!s) return;
      this.seen = s.seen && typeof s.seen === 'object' ? s.seen : {}; this.sticks = Math.max(0, s.sticks | 0);
      this.fires = Array.isArray(s.fires) ? s.fires.filter((i) => Number.isInteger(i)) : []; this.respawn = Number.isInteger(s.respawn) ? s.respawn : null;
      if (this.cycle && s.hour != null) this.hour = ((+s.hour % 24) + 24) % 24;
    } catch (e) { /* blocked or corrupt storage: start fresh */ }
  }
  save() {
    try { localStorage.setItem(ALIVE_KEY, JSON.stringify({ seen: this.seen, sticks: this.sticks, fires: this.fires, respawn: this.respawn, hour: +this.hour.toFixed(3) })); } catch (e) { /* ignore */ }
  }
  setupSky() {
    const m = this.sky.material, u = m.uniforms;
    u.uNight = { value: 0 }; u.uMoon = { value: new THREE.Vector3(0, 1, 0) }; u.uHor = { value: new THREE.Vector3(0.97, 0.96, 0.89) }; u.uTop = { value: new THREE.Vector3(0.07, 0.25, 0.72) }; u.uTwilight = { value: 0 };
    m.fragmentShader = 'uniform float uNight; uniform vec3 uMoon; uniform vec3 uHor; uniform vec3 uTop; uniform float uTwilight;\n' +
      'float h31(vec3 p){ p = fract(p*0.3183099 + vec3(0.1,0.2,0.3)); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }\n' + m.fragmentShader
      .replace('float s = max(dot(d, uSun), 0.0);', 'c = mix(c, mix(uHor, uTop, smoothstep(0.0, 0.45, y)), uTwilight);\n        float s = max(dot(d, uSun), 0.0);')
      .replace('gl_FragColor = vec4(c,1.0);', `
        if (uNight > 0.01 && y > -0.02) {
          vec3 q = floor(d * 140.0); float h = h31(q); vec3 f = fract(d * 140.0) - 0.5;
          float star = step(0.982, h) * smoothstep(0.42, 0.05, length(f)) * (0.5 + 0.5 * h31(q + 7.0));
          c += vec3(star) * smoothstep(0.55, 0.9, uNight) * smoothstep(-0.02, 0.15, y) * (1.0 - cA);
        }
        float md = dot(d, normalize(uMoon));
        c += vec3(0.55,0.6,0.75) * pow(max(md, 0.0), 60.0) * 0.25 * uNight * (1.0 - cA * 0.7);
        c = mix(c, vec3(0.92,0.93,0.86), smoothstep(0.99935, 0.99955, md) * step(0.0, uNight - 0.05) * (1.0 - cA));
        gl_FragColor = vec4(c,1.0);`);
    m.needsUpdate = true;
  }
  patchMaterials(heroRoots) {
    const heroMats = new Set(); for (const r of heroRoots) if (r) r.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => heroMats.add(m)); });
    const done = new Set();
    this.scene.traverse((o) => {
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of mats) {
        if (done.has(m) || (this.meshes && this.meshes.includes(o)) || o === this.sky) continue; done.add(m);
        const hero = heroMats.has(m), rim = heroMats.has(m) && !m.isMeshBasicMaterial, prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey, hadKey = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey');
        m.onBeforeCompile = (sh, r) => { if (prev) prev.call(m, sh, r); sh.uniforms.uDN = hero ? this.HERO : m.isShaderMaterial ? this.DN : this.DNL;
          if (rim) { sh.uniforms.uRim = this.RIM; sh.fragmentShader = 'uniform float uRim;\n' + sh.fragmentShader; }
          sh.fragmentShader = 'uniform vec3 uDN;\n' + sh.fragmentShader; const i = sh.fragmentShader.lastIndexOf('}');
          sh.fragmentShader = sh.fragmentShader.slice(0, i) + (rim ? '\n { float rim = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.5); gl_FragColor.rgb += vec3(0.55, 0.7, 1.0) * rim * uRim; }\n' : '') + '\n gl_FragColor.rgb *= uDN;\n' + sh.fragmentShader.slice(i); };
        m.customProgramCacheKey = () => (hadKey && prevKey ? prevKey.call(m) : m.type + '|' + (prev ? 'p' : '')) + (hero ? '|dnH' : m.isShaderMaterial ? '|dnS' : '|dn');
        m.needsUpdate = true;
      }
    });
  }
  setHour(h) { this.hour = ((h % 24) + 24) % 24; this.applyTime(); }
  get phase() { const h = this.cycle ? this.hour : 10.5; return h >= 5.5 && h < 7.2 ? 'dawn' : h >= 7.2 && h < 17.2 ? 'day' : h >= 17.2 && h < 19.6 ? 'dusk' : 'night'; }
  active(act) { const ph = this.phase;
    if (act === 'any') return true; if (act === 'day') return ph === 'day' || ph === 'dawn';
    if (act === 'dusk') return ph === 'dusk' || ph === 'night' || ph === 'dawn'; if (act === 'night') return ph === 'night'; return true; }
  applyTime() {
    const h = this.cycle ? this.hour : 10.5, k = sampleKeys(h);
    this.state = k;
    const b = Math.max(k.bright, 0.5), lb = Math.pow(b, 2.2); this.DN.value.set(k.tint[0] * b, k.tint[1] * b, k.tint[2] * b);
    this.DNL.value.set(Math.pow(k.tint[0], 2.2) * lb, Math.pow(k.tint[1], 2.2) * lb, Math.pow(k.tint[2], 2.2) * lb);
    const hb = Math.max(b, 0.92), lhb = Math.pow(hb, 2.2); this.HERO.value.set(Math.pow(lerp(1, k.tint[0], 0.35), 2.2) * lhb, Math.pow(lerp(1, k.tint[1], 0.35), 2.2) * lhb, Math.pow(lerp(1, k.tint[2], 0.35), 2.2) * lhb);
    const a = (h - 6) / 12 * Math.PI, sy = Math.sin(a), night = sy < 0;
    const dir = night ? new THREE.Vector3(-Math.cos(a), -sy, 0.35) : new THREE.Vector3(Math.cos(a) * 0.9, Math.max(sy, 0.15), 0.45);
    dir.normalize();
    this.sun.position.copy(dir).multiplyScalar(100);
    this.sun.intensity = night ? 0.9 : 0.8 + 1.8 * Math.min(1, sy * 1.6);
    this.sun.color.setRGB(night ? 0.7 : 1, night ? 0.78 : 0.96, night ? 1.0 : 0.86);
    this.hemi.intensity = 0.45 + 0.65 * (1 - k.night); this.RIM.value = 0.55 * k.night;
    const su = this.sky.material.uniforms; su.uSun.value.copy(night ? dir.clone().negate() : dir); su.uNight.value = k.night;
    su.uMoon.value.copy(dir);
    su.uTwilight.value = this.cycle ? Math.min(1, k.night + (b < 0.99 ? 0.65 : 0)) : 0;
    su.uHor.value.set(...k.hor); su.uTop.value.set(...k.top);
    // v0.16 anime-summer grade: full on a clear day, fades out at night; storms keep a moody grade (?weather=storm)
    const warm = Math.max(0, Math.min(1, (k.tint[0] - k.tint[2]) * 2.2)), storm = this.weather === 'storm';
    const gw = Math.max(0, Math.min(1, 1 - k.night * 1.25));
    if (storm) LOOK.uGrade.value.set(0.74, 0.97, 0.0, 1); else LOOK.uGrade.value.set(GRADE_DAY[0] - 0.1 * warm, GRADE_DAY[1], GRADE_DAY[2] * (1 - warm * 0.5), gw);
    if (su.uCLit) { su.uCLit.value.setRGB(1, lerp(1, 0.76, warm), lerp(0.99, 0.52, warm)); su.uCShade.value.setRGB(lerp(0.52, 0.64, warm), lerp(0.64, 0.48, warm), lerp(0.88, 0.64, warm));
      su.uCDark.value = storm ? 0.5 : Math.min(0.9, k.night * 0.95); su.uCloud.value = 1; }
    if (storm) { su.uTwilight.value = 1; su.uHor.value.set(0.52, 0.56, 0.6); su.uTop.value.set(0.24, 0.27, 0.32); k.fog = [0.5, 0.54, 0.58]; }
    this.gradeW = storm ? 0 : gw;
    const fog = new THREE.Color().setRGB(...k.fog);
    if (this.scene.fog) this.scene.fog.color.copy(fog);
    const dn = this.DN.value;
    const setFog = (mat) => { if (mat && mat.uniforms && mat.uniforms.uFog) mat.uniforms.uFog.value.setRGB(fog.r / Math.max(dn.x, 0.05), fog.g / Math.max(dn.y, 0.05), fog.b / Math.max(dn.z, 0.05)); if (mat && mat.uniforms && mat.uniforms.uSun) mat.uniforms.uSun.value.copy(dir); };
    setFog(this.terrain.mesh.material); setFog(this.sea.material);
    if (this.river) { if (this.river.water && this.river.water.mesh) setFog(this.river.water.mesh.material); if (this.river.meshes) for (const m of Object.values(this.river.meshes)) if (m && m.material) setFog(m.material); }
    if (this.clockEl) { const hh = Math.floor(h), mm = Math.floor((h - hh) * 60); this.clockEl.textContent = (hh % 12 || 12) + ':' + String(mm).padStart(2, '0') + (hh < 12 ? ' AM' : ' PM') + ' · ' + this.phase; }
  }

  // ---------- wildlife + campfires ----------

  buildFauna() {
    const geo = aliveGeo(), CAP = this.low ? 220 : 420;
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });
    this.U = { uTime: { value: 0 } };
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.U.uTime; sh.uniforms.uDN = this.DNL;
      sh.vertexShader = 'uniform float uTime; attribute float aRole; attribute float aShape; attribute vec4 aAnim; varying float vShape;\n' + sh.vertexShader.replace('#include <begin_vertex>', [
        'vec3 transformed = position; vShape = aShape;',
        'if (abs(aShape - aAnim.z) > 0.5) { transformed = vec3(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }',
        'float fl = sin(uTime * aAnim.y + aAnim.x);',
        'if (aRole > 0.5 && aRole < 2.5) transformed.y += fl * abs(position.x) * 0.9;',
        'else if (aRole > 2.5 && aRole < 3.5) transformed.x += fl * 0.08;',
        'if (aShape > 10.5 && aShape < 11.5) { float fk = 1.0 + 0.18 * sin(uTime * 13.0 + aAnim.x) + 0.08 * sin(uTime * 29.0); transformed.xz *= fk; transformed.y *= 1.0 + 0.12 * sin(uTime * 17.0 + aAnim.x * 2.0); }',
      ].join('\n'));
      sh.fragmentShader = 'uniform vec3 uDN; varying float vShape;\n' + sh.fragmentShader;
      const i = sh.fragmentShader.lastIndexOf('}');
      sh.fragmentShader = sh.fragmentShader.slice(0, i) + '\n if (vShape > 10.5 && vShape < 11.5) gl_FragColor.rgb *= 1.6; else gl_FragColor.rgb *= uDN;\n' + sh.fragmentShader.slice(i);
    };
    mat.customProgramCacheKey = () => 'alive';
    // v0.13: split by size group so each copy only carries its own group's shapes
    const GROUPS = { birds: [0, 7], fish: [1, 12, 13], land: [2, 3, 4, 5, 6, 8, 9, 10, 11, 14] };
    this.meshes = []; this.parts = {};
    for (const [name, shapes] of Object.entries(GROUPS)) {
      const g2 = subsetGeo(geo, shapes), cap = name === 'land' ? (this.low ? 110 : 200) : (this.low ? 150 : 300);
      const mesh = new THREE.InstancedMesh(g2, mat, cap);
      mesh.name = 'alive-' + name; mesh.frustumCulled = false; mesh.count = 0; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const anim = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); anim.setUsage(THREE.DynamicDrawUsage); g2.setAttribute('aAnim', anim);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(mesh); this.meshes.push(mesh);
      this.parts[name] = { mesh, anim, cap, n: 0, tris: g2.getAttribute('position').count / 3 };
    }
    this.mesh = this.parts.land.mesh;
    this.trim = { birds: false, fish: false, land: false };
    this.agents = []; this.stickList = []; this.sites = []; this.mesh = this.mesh || this.parts.land.mesh;
    if (!this.demW) { for (const m of this.meshes) m.visible = false; return; }
    this.plan();
  }
  plan() {
    const W = this.demW, g = this.ground, T = W.trail;
    let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const trailAt = (s) => { let k = 1; while (k < T.TS.length - 1 && T.TS[k] < s) k++; const f = (s - T.TS[k - 1]) / Math.max(1e-6, T.TS[k] - T.TS[k - 1]);
      const x = T.TX[k - 1] + (T.TX[k] - T.TX[k - 1]) * f, z = T.TZ[k - 1] + (T.TZ[k] - T.TZ[k - 1]) * f; const tx = T.TX[k] - T.TX[k - 1], tz = T.TZ[k] - T.TZ[k - 1], l = Math.hypot(tx, tz) || 1; return { x, z, tx: tx / l, tz: tz / l }; };
    this.trailAt = trailAt;
    const TL = T.TS[T.TS.length - 1];
    const slope = (x, z) => W.slopeAt ? W.slopeAt(x, z, 3) : 0;
    const b0 = trailAt(0), b1 = trailAt(40); let sx = b0.x - b1.x, sz = b0.z - b1.z; const sl = Math.hypot(sx, sz) || 1; sx /= sl; sz /= sl;
    let sea = { x: sx, z: sz };
    for (const c of [{ x: sx, z: sz }, { x: -sx, z: -sz }, { x: sz, z: -sx }, { x: -sz, z: sx }]) { const h = g(b0.x + c.x * 120, b0.z + c.z * 120); if (h < 0.2) { sea = c; break; } }
    this.beach = { x: b0.x, z: b0.z }; this.seaDir = sea;
    const add = (sp, x, y, z, o = {}) => { const f = FAUNA.find((q) => q.id === sp); if (!f) return; this.agents.push({ sp, group: f.group, act: f.act, x, y, z, hx: x, hy: y, hz: z, yaw: rnd() * 6.28, ph: rnd() * 6.28, ...o }); };
    // ---- campfire sites: flat dry spots beside the trail ----
    const wantS = [60, 420, 900, 1215, 1700, 2200, Math.max(2400, TL - 120)];
    for (const s of wantS) {
      let best = null;
      for (let ds = -30; ds <= 30 && !best; ds += 10) for (const off of [5, -5, 7, -7, 9, -9, 4, -4]) {
        const p = trailAt(Math.max(5, s + ds)), x = p.x - p.tz * off, z = p.z + p.tx * off;
        if (this.waterAt(x, z).depth > 0 || g(x, z) < 1.2 || slope(x, z) > 9) continue;
        if (this.sites.some((q) => Math.hypot(q.x - x, q.z - z) < 80)) continue;
        best = { x, z, y: g(x, z), s }; break;
      }
      if (best) this.sites.push(best);
    }
    // ---- sticks: driftwood on the beach, deadfall beside the trail ----
    const nSt = this.low ? 26 : 40;
    for (let i = 0; i < nSt; i++) {
      let x, z;
      if (i < nSt * 0.35) { const a = (rnd() - 0.5) * 160, d = 4 + rnd() * 18; x = b0.x + sea.x * d - sea.z * a; z = b0.z + sea.z * d + sea.x * a; if (g(x, z) < 0.6 || this.waterAt(x, z).depth > 0) continue; }
      else { const p = trailAt(40 + rnd() * (TL - 80)), off = (rnd() < 0.5 ? -1 : 1) * (2.5 + rnd() * 6); x = p.x - p.tz * off; z = p.z + p.tx * off; if (this.waterAt(x, z).depth > 0 || g(x, z) < 1) continue; }
      this.stickList.push({ x, z, y: g(x, z), taken: false });
    }
    if (!this.faunaOn) return;
    const F = W.falls;
    const forest = FAUNA.filter((f) => f.group === 'forest').map((f) => f.id);
    forest.forEach((sp, i) => { for (let j = 0; j < 2; j++) { const p = trailAt(120 + ((i * 2 + j) / (forest.length * 2)) * (TL - 300)), off = (j ? -1 : 1) * (5 + rnd() * 7);
      const x = p.x - p.tz * off, z = p.z + p.tx * off; add(sp, x, g(x, z) + 2.5 + rnd() * 4, z, { mode: 'flit', r: 4 + rnd() * 4 }); } });
    FAUNA.filter((f) => f.group === 'ground' || f.group === 'shore').forEach((f, i) => { const shore = f.group === 'shore';
      const p = shore ? { x: b0.x + sea.x * 8 + (i - 1) * 9 * sea.z, z: b0.z + sea.z * 8 - (i - 1) * 9 * sea.x } : trailAt(80 + i * 150);
      const off = shore ? 0 : (i % 2 ? -3.5 : 3.5), x = p.x - (p.tz || 0) * off, z = p.z + (p.tx || 0) * off;
      if (g(x, z) > 0.5) add(f.id, x, g(x, z), z, { mode: 'walk', r: 3 }); });
    const pools = W.pools.filter((p) => p.kind !== 'plunge');
    FAUNA.filter((f) => f.group === 'waterbird').forEach((f, i) => { const p = pools[Math.min(pools.length - 1, i * 2)] || pools[0]; if (!p) return;
      const x = p.x + p.r * 0.8, z = p.z; add(f.id, x, Math.max(g(x, z), p.level - 0.1), z, { mode: 'walk', r: 2 }); });
    FAUNA.filter((f) => ['seabird', 'soar', 'nightbird'].includes(f.group)).forEach((f, i) => { const a = (i - 3) * 60;
      const x = b0.x + sea.x * (60 + (i % 3) * 50) + sea.z * a, z = b0.z + sea.z * (60 + (i % 3) * 50) - sea.x * a;
      add(f.id, x, 45 + (i % 4) * 14, z, { mode: 'circle', r: 30 + (i % 3) * 15, w: (0.25 + rnd() * 0.2) * (i % 2 ? -1 : 1) }); });
    for (const [sp, s] of [['pueo', 300], ['pueo', 1500], ['barnowl', 800], ['barnowl', 2000]]) { const p = trailAt(s); add(sp, p.x, g(p.x, p.z) + 9, p.z, { mode: 'circle', r: 14, w: 0.5 }); }
    { const p = trailAt(600); add('opeapea', p.x, g(p.x, p.z) + 6, p.z, { mode: 'circle', r: 10, w: 1.1 }); }
    FAUNA.filter((f) => f.group === 'insect').forEach((f, i) => { const p = trailAt(200 + i * 380), off = (i % 2 ? 3 : -3); const x = p.x - p.tz * off, z = p.z + p.tx * off; add(f.id, x, g(x, z) + 1.1, z, { mode: 'flit', r: 1.5 }); });
    if (F) {
      const bx = F.base.x, bz = F.base.z, lx = F.lip.x, lz = F.lip.z; let dx = lx - bx, dz = lz - bz; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
      ['alamo', 'nopili', 'alamo', 'nopili'].forEach((sp, i) => { const side = (i % 2 ? 1 : -1) * (3 + i);
        const x = bx + dx * (2 + i * 1.5) - dz * side, z = bz + dz * (2 + i * 1.5) + dx * side;
        add(sp, x, g(x, z) + 0.05, z, { mode: 'climb', yaw: Math.atan2(dx, dz), top: Math.min(F.lip.y, g(x, z) + 6) }); });
      this.fallsBase = { x: bx, z: bz };
    }
    pools.slice(0, 6).forEach((p, i) => {
      for (let j = 0; j < 3; j++) add('opae', p.x + (rnd() - 0.5) * p.r, p.level - 0.15, p.z + (rnd() - 0.5) * p.r, { mode: 'swim', r: p.r * 0.4, lvl: p.level - 0.15 });
      add(['hihiwai', 'newcomb', 'lymnaea'][i % 3], p.x + p.r * 0.6, p.level - 0.3, p.z - p.r * 0.3, { mode: 'still' });
      for (let j = 0; j < 3; j++) add(j % 2 ? 'nakea' : 'akupa', p.x + (rnd() - 0.5) * p.r * 0.8, p.level - 0.4, p.z + (rnd() - 0.5) * p.r * 0.8, { mode: 'swim', r: p.r * 0.45, lvl: p.level - 0.4 });
    });
    const seaAt = (d, side) => ({ x: b0.x + sea.x * d + sea.z * side, z: b0.z + sea.z * d - sea.x * side });
    for (const side of [-22, 30]) { let p = seaAt(10, side); for (let k = 0; k < 30 && g(p.x, p.z) < 0.8; k++) p = seaAt(10 - k * 0.8, side);
      add('monkseal', p.x, Math.max(g(p.x, p.z), 0.3), p.z, { mode: 'still', yaw: Math.atan2(sea.x, sea.z) }); }
    ['honu', 'honu', 'honuea'].forEach((sp, i) => { const p = seaAt(45 + i * 25, (i - 1) * 35); add(sp, p.x, -0.1, p.z, { mode: 'surface', r: 8 }); });
    for (let i = 0; i < 7; i++) { const p = seaAt(110 + (i % 3) * 20, (i - 3) * 14); add(i < 5 ? 'spinner' : 'bottlenose', p.x, 0, p.z, { mode: 'leap', r: 18, w: 0.6, i }); }
    { const p = seaAt(650, 80); add('humpback', p.x, -3, p.z, { mode: 'breach' }); }
    { const p = seaAt(300, -160); add('hammerhead', p.x, -0.4, p.z, { mode: 'fin', r: 30 }); }
    const reef = FAUNA.filter((f) => f.group === 'reef').map((f) => f.id);
    reef.forEach((sp, i) => { for (let j = 0; j < 3; j++) { const p = seaAt(25 + (i % 4) * 9, (i - 5) * 11 + j * 1.2); add(sp, p.x, -0.7, p.z, { mode: 'swim', r: 4, lvl: -0.7, school: i }); } });
    for (let i = 0; i < 4; i++) { const p = seaAt(180 + i * 30, -60 + i * 40); add('malolo', p.x, 0.3, p.z, { mode: 'glide', r: 20 }); }
    for (let i = 0; i < 3; i++) { const p = seaAt(14, -40 + i * 40); add(i === 2 ? 'coral' : 'urchin', p.x, Math.max(g(p.x, p.z), -0.6), p.z, { mode: 'still' }); }
    for (let i = 0; i < 6; i++) { const p = trailAt(500 + i * 350); let best = null;
      for (const off of [60, -60, 90, -90, 130, -130, 180, -180]) { const x = p.x - p.tz * off, z = p.z + p.tx * off; const h = g(x, z); if (h > 60 && slope(x, z) > 28 && slope(x, z) < 60) { best = { x, z, h }; break; } }
      if (best) add('goat', best.x, best.h, best.z, { mode: 'walk', r: 4 }); }
    for (let i = 0; i < 2; i++) { const p = trailAt(TL - 300 - i * 200), x = p.x - p.tz * 12, z = p.z + p.tx * 12; add('deer', x, g(x, z), z, { mode: 'walk', r: 5 }); }
    ['rat', 'mouse', 'cat'].forEach((sp, i) => { const p = trailAt(250 + i * 500), x = p.x - p.tz * 4, z = p.z + p.tx * 4; add(sp, x, g(x, z), z, { mode: 'walk', r: 3 }); });
    this.sites.forEach((st, i) => { for (let j = 0; j < 5; j++) add(j === 4 ? 'mosquito' : 'casemoth', st.x, st.y + 1, st.z, { mode: 'moth', site: i, r: 0.6 + rnd() * 0.8 }); });
    ['carelia'].forEach((sp) => { for (let j = 0; j < 3; j++) { const p = this.trailAt(700 + j * 600), x = p.x - p.tz * 3, z = p.z + p.tx * 3; add(sp, x, g(x, z), z, { mode: 'still' }); } });
    this.shellList = this.jungle ? this.jungle.stats().shells.list : [];
    // ---- v0.14 density: visibly more life on screen ----
    const poolsAll = W.pools;
    { // forest birds: more flitting through the canopy beside the trail
      const n = this.low ? 26 : 44;
      for (let i = 0; i < n; i++) { const sp = forest[i % forest.length], p = trailAt(60 + rnd() * (TL - 160)), off = (rnd() < 0.5 ? -1 : 1) * (4 + rnd() * 14);
        const x = p.x - p.tz * off, z = p.z + p.tx * off; if (g(x, z) < 1) continue;
        add(sp, x, g(x, z) + 3 + rnd() * 6, z, { mode: 'flit', r: 3 + rnd() * 6 }); }
      // birds crossing the sky over the valley
      for (let i = 0; i < (this.low ? 8 : 14); i++) { const sp = ['whiteeye', 'myna', 'javasparrow', 'housefinch', 'spotteddove'][i % 5], p = trailAt(150 + rnd() * (TL - 300));
        add(sp, p.x, g(p.x, p.z) + 16 + rnd() * 14, p.z, { mode: 'circle', r: 25 + rnd() * 35, w: (0.12 + rnd() * 0.1) * (rnd() < 0.5 ? -1 : 1) }); }
    }
    { // seabirds working the cliffs above the beach
      const seaIds = ['noio', 'koaeula', 'uaukani', 'aabrown', 'aared'];
      for (let i = 0; i < (this.low ? 8 : 14); i++) { const a = (rnd() - 0.5) * 260, d = -10 - rnd() * 40;
        const x = b0.x - sea.x * d + sea.z * a, z = b0.z - sea.z * d - sea.x * a;
        add(seaIds[i % seaIds.length], x, Math.max(g(x, z), 0) + 18 + rnd() * 30, z, { mode: 'circle', r: 18 + rnd() * 30, w: (0.2 + rnd() * 0.2) * (rnd() < 0.5 ? -1 : 1) }); }
    }
    { // chickens (red junglefowl) around the trail
      for (let i = 0; i < (this.low ? 10 : 16); i++) { const p = trailAt(30 + rnd() * (TL * 0.6)), off = (rnd() < 0.5 ? -1 : 1) * (2.5 + rnd() * 5);
        const x = p.x - p.tz * off, z = p.z + p.tx * off; if (g(x, z) < 1 || this.waterAt(x, z).depth > 0) continue;
        add('junglefowl', x, g(x, z), z, { mode: 'walk', r: 2.5 }); }
    }
    // fish schools + opae in every pool; butterflies + damselflies near the water; geckos on rocks by the pools and trail
    poolsAll.forEach((p) => {
      const nF = this.low ? 5 : 8;
      for (let j = 0; j < nF; j++) add(j % 2 ? 'nakea' : 'akupa', p.x + (rnd() - 0.5) * p.r * 0.7, p.level - 0.35, p.z + (rnd() - 0.5) * p.r * 0.7, { mode: 'swim', r: p.r * (0.2 + rnd() * 0.3), lvl: p.level - 0.35 });
      for (let j = 0; j < 3; j++) add('opae', p.x + (rnd() - 0.5) * p.r * 0.8, p.level - 0.12, p.z + (rnd() - 0.5) * p.r * 0.8, { mode: 'swim', r: p.r * 0.3, lvl: p.level - 0.12 });
      for (let j = 0; j < 4; j++) { const a = rnd() * 6.28, rr = p.r + 1 + rnd() * 3, x = p.x + Math.cos(a) * rr, z = p.z + Math.sin(a) * rr;
        add(j % 2 ? 'butterfly' : 'damselfly', x, Math.max(g(x, z), p.level) + 0.8 + rnd() * 0.8, z, { mode: 'flit', r: 1.2 + rnd() * 1.5 }); }
      for (let j = 0; j < 2; j++) { const a = rnd() * 6.28, rr = p.r + 0.8 + rnd() * 2, x = p.x + Math.cos(a) * rr, z = p.z + Math.sin(a) * rr;
        this.agents.push({ sp: 'gecko', group: 'gecko', act: 'day', x, y: g(x, z) + 0.25, z, hx: x, hy: g(x, z) + 0.25, hz: z, yaw: rnd() * 6.28, ph: rnd() * 6.28, mode: 'still', decor: true }); }
    });
    for (let i = 0; i < (this.low ? 12 : 20); i++) { const p = trailAt(100 + rnd() * (TL - 200)), off = (rnd() < 0.5 ? -1 : 1) * (3 + rnd() * 6);
      const x = p.x - p.tz * off, z = p.z + p.tx * off; if (g(x, z) < 1) continue;
      this.agents.push({ sp: 'gecko', group: 'gecko', act: 'day', x, y: g(x, z) + 0.3, z, hx: x, hy: g(x, z) + 0.3, hz: z, yaw: rnd() * 6.28, ph: 0, mode: 'still', decor: true });
      if (i % 2 === 0) add('butterfly', x, g(x, z) + 1.0, z, { mode: 'flit', r: 1.5 }); }
    // an occasional extra goat on the cliffs
    for (let i = 0; i < 4; i++) { const p = trailAt(350 + i * 520); for (const off of [45, -45, 75, -75, 110, -110]) { const x = p.x - p.tz * off, z = p.z + p.tx * off; if (g(x, z) > 50 && slope(x, z) > 26) { add('goat', x, g(x, z), z, { mode: 'walk', r: 3 }); break; } } }
    ['niihau', 'auger', 'drupe'].forEach((sp, i) => { for (let j = 0; j < 3; j++) { const p = seaAt(6 + j * 3, -30 + i * 28 + j * 4); if (g(p.x, p.z) > 0.4) add(sp, p.x, g(p.x, p.z), p.z, { mode: 'still' }); } });
  }

  // ---------- per-frame ----------
  update(dt, time, player, camera, ctx = {}) {
    this.time = time;
    if (this.cycle) { this.hour = (this.hour + dt * 24 / DAY_SECONDS * (this.rate || 1)) % 24; this.elapsed += dt; this.applyTime(); }
    this.U.uTime.value = time;
    const P = player.pos;
    for (const s of this.stickList) if (!s.taken && Math.hypot(P.x - s.x, P.z - s.z) < 1.5 && Math.abs(P.y - s.y) < 3) {
      s.taken = true; this.sticks++; this.save(); if (this.toast) this.toast('🪵 Stick gathered (' + this.sticks + ') · find a stone fire ring and press E'); }
    this.nearFire = null; this.nearSite = -1;
    let bd = 1e9;
    this.sites.forEach((st, i) => { const d = Math.hypot(P.x - st.x, P.z - st.z); if (d < bd) { bd = d; this.nearSite = i; } });
    if (bd > 3.2) this.nearSite = -1;
    for (const i of this.fires) { const st = this.sites[i]; if (st && Math.hypot(P.x - st.x, P.z - st.z) < 4.5) { this.nearFire = i;
      const mx = player.gear ? player.gear.staminaMax : 100; player.stamina = Math.min(mx, player.stamina + 14 * dt); if (player.stamina >= 30) player.exhausted = false;
      if (this.respawn !== i) { this.respawn = i; this.save(); } } }
    let lit = null, ld = 1e9;
    for (const i of this.fires) { const st = this.sites[i]; if (!st) continue; const d = Math.hypot(P.x - st.x, P.z - st.z); if (d < ld) { ld = d; lit = st; } }
    if (lit && (!this.low || ld < 30)) { const fl = 0.85 + 0.15 * Math.sin(time * 13) + 0.07 * Math.sin(time * 29 + 1);
      this.fireLight.position.set(lit.x, lit.y + 0.9, lit.z); this.fireLight.intensity = (this.low ? 6 : 9) * fl * Math.max(0, 1 - ld / 40); }
    else this.fireLight.intensity = 0;
    this.protectNote = '';
    if (this.faunaOn) this.updateFauna(dt, time, player, camera, ctx);
    this.draw(camera, P);
    this.saveT = (this.saveT || 0) + dt; if (this.saveT > 20) { this.saveT = 0; this.save(); }
  }
  updateFauna(dt, time, player, camera, ctx) {
    const P = player.pos;
    for (const a of this.agents) {
      a.on = this.active(a.act);
      if (a.mode === 'moth') a.on = a.on && this.fires.includes(a.site);
      if (a.sp === 'humpback') { const m = new Date().getMonth(); a.on = a.on && (m >= 10 || m <= 3 || this.params.get('season') === 'winter'); }
      if (!a.on) continue;
      const t = time + a.ph;
      if (a.mode === 'circle') { const an = t * a.w; a.x = a.hx + Math.cos(an) * a.r; a.z = a.hz + Math.sin(an) * a.r; a.y = a.hy + Math.sin(t * 0.7) * 2; a.yaw = Math.atan2(-Math.sin(an) * a.w, Math.cos(an) * a.w); }
      else if (a.mode === 'flit') { a.x = a.hx + Math.sin(t * 0.6) * a.r; a.z = a.hz + Math.cos(t * 0.45) * a.r; a.y = a.hy + Math.sin(t * 2.3) * 0.4; a.yaw = Math.atan2(Math.cos(t * 0.6), -Math.sin(t * 0.45)); }
      else if (a.mode === 'walk') { a.x = a.hx + Math.sin(t * 0.3) * a.r; a.z = a.hz + Math.cos(t * 0.21) * a.r * 0.6; a.y = Math.max(this.ground(a.x, a.z), 0); a.yaw = Math.atan2(Math.cos(t * 0.3) * 0.3, -Math.sin(t * 0.21) * 0.126); }
      else if (a.mode === 'swim') { const an = t * 0.8; a.x = a.hx + Math.cos(an) * a.r + Math.sin(t * 2.1) * 0.3; a.z = a.hz + Math.sin(an) * a.r; a.y = a.lvl + Math.sin(t * 1.7) * 0.05; a.yaw = an + Math.PI / 2; }
      else if (a.mode === 'climb') { const u = (t * 0.08) % 1; a.y = a.hy + u * (a.top - a.hy); }
      else if (a.mode === 'surface') { const u = Math.sin(t * 0.35); a.y = -0.45 + Math.max(0, u) * 0.6; a.x = a.hx + Math.sin(t * 0.1) * a.r; a.z = a.hz + Math.cos(t * 0.08) * a.r; a.yaw = t * 0.1; }
      else if (a.mode === 'leap') { const u = (t * 0.45 + a.i * 0.37) % 1; const an = t * 0.12; a.x = a.hx + Math.cos(an) * a.r * 0.3 + a.i * 2; a.z = a.hz + Math.sin(an) * a.r * 0.3;
        a.y = u < 0.45 ? Math.sin(u / 0.45 * Math.PI) * 2.6 - 0.3 : -0.8; a.pitch = u < 0.45 ? Math.cos(u / 0.45 * Math.PI) * 0.9 : 0; a.yaw = an + Math.PI / 2; }
      else if (a.mode === 'breach') { const u = (t * 0.09) % 1; a.y = u < 0.3 ? Math.sin(u / 0.3 * Math.PI) * 7 - 3 : -6; a.pitch = u < 0.3 ? Math.cos(u / 0.3 * Math.PI) * 1.1 : 0; a.yaw = Math.atan2(-this.seaDir.z, -this.seaDir.x) + Math.PI / 2; }
      else if (a.mode === 'fin') { a.x = a.hx + Math.sin(t * 0.1) * a.r; a.z = a.hz + Math.cos(t * 0.07) * a.r; }
      else if (a.mode === 'glide') { const u = (t * 0.2) % 1; a.x = a.hx + (u - 0.5) * 40; a.y = u < 0.7 ? 0.4 + Math.sin(u / 0.7 * Math.PI) * 1.6 : -0.5; a.yaw = Math.PI / 2; }
      else if (a.mode === 'moth') { const st = this.sites[a.site]; a.x = st.x + Math.cos(t * 2.2) * a.r; a.z = st.z + Math.sin(t * 2.7) * a.r; a.y = st.y + 0.9 + Math.sin(t * 3.1) * 0.4; a.yaw = t * 2.2 + Math.PI / 2; }
      if (PROTECTED.has(a.sp)) { const d = Math.hypot(P.x - a.x, P.z - a.z); if (d < 25) this.protectNote = a.group === 'seal' ? '🦭 Monk seal resting · give space (stay well back)' : '🐢 Honu · give space, watch from afar'; }
    }
    if (this.protectNote && this.protectNote !== this.lastNote && this.toast) this.toast(this.protectNote);
    this.lastNote = this.protectNote;
    this.checkSeen(dt, player, camera, ctx);
  }
  // ---------- v0.13.2 deliberate discovery ----------
  // No proximity discovery. Animals: an up-close sighting (within the species range, in view and roughly centred on screen
  // for ~1 continuous second) or a deliberate Inspect. Shells: picked up. Plants: picked/gathered or Inspect at <= 2 m while facing.
  sightRange(sp, group) {
    if (sp === 'junglefowl') return 5;
    if (group === 'shell') return 0;
    if (['small', 'insect', 'moth', 'snail', 'shrimp', 'tidepool'].includes(group)) return 4;
    if (['streamfish', 'climber', 'reef'].includes(group)) return 6;
    if (['hog', 'goat', 'deer'].includes(group)) return 12;
    if (['forest', 'ground', 'waterbird', 'shore', 'owl', 'bat'].includes(group)) return 18;
    if (['seabird', 'soar', 'nightbird'].includes(group)) return 22;
    if (group === 'turtle') return 10;
    if (group === 'seal') return 15;
    if (['dolphin', 'shark', 'flyingfish'].includes(group)) return 30;
    if (group === 'whale') return 60;
    return 6;
  }
  faunaName(id) { const f = FAUNA.find((q) => q.id === id); return f ? f.name : id; }
  // returns true when this is a new journal entry
  discover(id, name) {
    if (this.seen[id]) return false;
    this.seen[id] = 1; this.save();
    const total = id.startsWith('plant:') ? '' : ' (' + this.seenCount + '/' + FAUNA.length + ')';
    if (this.journalNote) this.journalNote('📖 New in the journal: ' + (name || this.faunaName(id)) + total);
    return true;
  }
  discoverPlant(key, name) { return this.discover('plant:' + key, name || key); }
  get plantCount() { return Object.keys(this.seen).filter((k) => k.startsWith('plant:')).length; }
  // every animal that can be sighted, with its current position
  sightTargets(ctx) {
    const out = [];
    for (const a of this.agents) if (a.on && !a.decor && a.group !== 'shell' && !this.seen[a.sp]) out.push({ sp: a.sp, group: a.group, x: a.x, y: a.y, z: a.z });
    if (ctx.roosters && this.active('day') && !this.seen.junglefowl) for (const c of ctx.roosters.list) out.push({ sp: 'junglefowl', group: 'rooster', x: c.x, y: this.ground(c.x, c.z) + 0.3, z: c.z });
    if (ctx.hogs && ctx.hogs.boars && !this.seen.pig) for (const b of ctx.hogs.boars) if (b.active !== false) out.push({ sp: 'pig', group: 'hog', x: b.x, y: (b.y || 0) + 0.4, z: b.z });
    if (this.jungle && this.jungle.birdsOn && this.jungle.birdPos && this.active('day')) for (const B of this.jungle.birdPos()) { const sp = B.kind === 'koae' ? 'koaekea' : 'iwa'; if (!this.seen[sp]) out.push({ sp, group: 'soar', x: B.x, y: B.y, z: B.z }); }
    return out;
  }
  // v0.16 fix: the range is measured from the player only (checkSeen); this only asks "is it centred on screen". The old
  // cheap reject used the camera's 3D distance, so a pulled-back, raised camera wrongly rejected a chicken ~4.9 m from the player.
  centred(camera, t) {
    camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    const v = this._pv || (this._pv = new THREE.Vector3()); v.set(t.x, t.y, t.z).project(camera);
    if (v.z < -1 || v.z > 1) return false;
    return Math.abs(v.x) <= 0.3 && Math.abs(v.y) <= 0.3; // within ~15% of the screen width/height from the centre
  }
  checkSeen(dt, player, camera, ctx) {
    const P = player.pos; this._px = P.x; this._pz = P.z;
    const dwell = this.dwell || (this.dwell = {}); const hit = {};
    for (const t of this.sightTargets(ctx)) {
      if (hit[t.sp]) continue;
      const range = this.sightRange(t.sp, t.group);
      if (Math.hypot(P.x - t.x, Math.max(0, Math.abs(P.y + 0.9 - t.y) - 1.2), P.z - t.z) > range) continue; // v0.16: horizontal distance from the player, with 1.2 m of height slack around chest height
      if (this.centred(camera, t)) hit[t.sp] = true;
    }
    for (const sp in dwell) if (!hit[sp]) dwell[sp] = 0;
    for (const sp in hit) { dwell[sp] = (dwell[sp] || 0) + dt; if (dwell[sp] >= 1.0) { this.discover(sp); dwell[sp] = 0; } }
  }
  // deliberate Inspect (E / the context button when nothing else applies): returns a short result or null
  inspect(player, camera, ctx) {
    const P = player.pos, fx = Math.sin(player.facing), fz = Math.cos(player.facing);
    const facing = (x, z) => { const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz); return d < 0.6 || (dx * fx + dz * fz) / d > 0.5; };
    let best = null;
    // animals: within their sighting range and in front of the hero
    const tg = this.sightTargets(ctx); for (const a of this.agents) if (a.on && a.group === 'shell' && !this.seen[a.sp]) tg.push({ sp: a.sp, group: 'shell', x: a.x, y: a.y, z: a.z });
    for (const t of tg) { const d = Math.hypot(P.x - t.x, P.y - t.y, P.z - t.z), range = t.group === 'shell' ? 2.5 : this.sightRange(t.sp, t.group);
      if (d <= range && facing(t.x, t.z) && (!best || d < best.d)) best = { d, kind: 'fauna', id: t.sp }; }
    // plants: <= 2 m and facing
    if (this.jungle && this.jungle.plantsNear) for (const p of this.jungle.plantsNear(P.x, P.z, 2.0)) if (facing(p.x, p.z)) { if (!best || p.dist < best.d) best = { d: p.dist, kind: 'plant', id: p.key, name: p.name }; break; }
    if (!best) return null;
    if (best.kind === 'plant') { const isNew = this.discoverPlant(best.id, best.name); return { kind: 'plant', id: best.id, name: best.name, isNew }; }
    const isNew = this.discover(best.id); return { kind: 'fauna', id: best.id, name: this.faunaName(best.id), isNew };
  }
  inspectTarget(player, camera, ctx) { // is there anything to inspect? (for the prompt / phone button)
    const P = player.pos, fx = Math.sin(player.facing), fz = Math.cos(player.facing);
    const facing = (x, z) => { const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz); return d < 0.6 || (dx * fx + dz * fz) / d > 0.5; };
    if (this.jungle && this.jungle.plantsNear) for (const p of this.jungle.plantsNear(P.x, P.z, 2.0)) if (facing(p.x, p.z)) return true;
    const tg = this.sightTargets(ctx); for (const a of this.agents) if (a.on && a.group === 'shell' && !this.seen[a.sp]) tg.push({ sp: a.sp, group: 'shell', x: a.x, y: a.y, z: a.z });
    for (const t of tg) { const d = Math.hypot(P.x - t.x, P.y - t.y, P.z - t.z), range = t.group === 'shell' ? 2.5 : this.sightRange(t.sp, t.group); if (d <= range && facing(t.x, t.z)) return true; }
    return false;
  }
  get seenCount() { return FAUNA.filter((f) => this.seen[f.id]).length; }
  draw(camera, P) {
    if (!this.demW) return;
    const m4 = this._m || (this._m = new THREE.Matrix4()), q = this._q || (this._q = new THREE.Quaternion()), e = this._e || (this._e = new THREE.Euler()),
      v = this._v || (this._v = new THREE.Vector3()), s = this._s || (this._s = new THREE.Vector3()), c = this._c || (this._c = new THREE.Color());
    for (const p of Object.values(this.parts)) p.n = 0;
    const put = (shape, x, y, z, yaw, pitch, sc, color, ph, flap) => { const p = this.parts[GROUP_OF(shape)]; if (p.n >= p.cap) return;
      e.set(pitch || 0, yaw || 0, 0); q.setFromEuler(e); v.set(x, y, z); s.set(sc, sc, sc); m4.compose(v, q, s); p.mesh.setMatrixAt(p.n, m4);
      c.set(color); p.mesh.setColorAt(p.n, c); p.anim.setXYZW(p.n, ph || 0, flap || 0, shape, 0); p.n++; };
    this.sites.forEach((st, i) => { const d = Math.hypot(P.x - st.x, P.z - st.z); if (d > 260) return;
      put(10, st.x, st.y, st.z, 0, 0, 1, '#ffffff', i, 0);
      if (this.fires.includes(i)) put(11, st.x, st.y + 0.1, st.z, 0, 0, 1, '#ffffff', i * 1.7, 0); });
    for (const st of this.stickList) if (!st.taken && Math.hypot(P.x - st.x, P.z - st.z) < 90) put(9, st.x, st.y, st.z, st.x * 0.7, 0, 1, '#ffffff', 0, 0);
    this.drawnAnimals = 0; this.drawnBy = { birds: 0, fish: 0, land: 0 };
    if (this.faunaOn) {
      const cp = camera.position, list = [];
      for (const a of this.agents) { if (!a.on) continue; const d = Math.hypot(a.x - cp.x, a.z - cp.z);
        const maxD = a.group === 'whale' ? 2500 : ['dolphin', 'soar', 'seabird', 'nightbird', 'shark', 'flyingfish', 'goat'].includes(a.group) ? 1200 : ['turtle', 'seal', 'reef'].includes(a.group) ? 400 : this.low ? 90 : 140;
        if (d > maxD) continue; list.push([d, a]); }
      list.sort((p, r) => p[0] - r[0]);
      for (const [d, a] of list) {
        const shape = SHAPE_OF[a.group] ?? 0, grp = GROUP_OF(shape);
        if (this.trim[grp]) continue;
        let sc = SIZE_OF[a.group] ?? 1;
        if (this.low && d > 60 && sc < 0.5 && !['insect', 'moth'].includes(a.group)) continue;
        if (a.group === 'insect' || a.group === 'moth') sc = Math.max(sc, d / 25);
        const flap = ['soar', 'seabird', 'nightbird'].includes(a.group) ? 4 : ['owl', 'bat'].includes(a.group) ? 7 : ['insect', 'moth'].includes(a.group) ? 22 : a.group === 'forest' ? 9 : 3;
        const pitch = a.mode === 'climb' ? 1.2 : (a.pitch || 0);
        put(shape, a.x, a.y, a.z, a.yaw, pitch, sc, COL[a.sp] || (a.group === 'goat' ? '#b8a890' : a.group === 'deer' ? '#8a6a4a' : a.group === 'moth' ? '#e8dcc0' : a.group === 'insect' ? '#d0503a' : '#ffffff'), a.ph, flap);
        this.drawnAnimals++; this.drawnBy[grp]++;
      }
    }
    this.tris = 0;
    for (const p of Object.values(this.parts)) { p.mesh.count = p.n; p.mesh.visible = true; // v0.13: an empty instanced mesh costs no draw call, and never toggling visibility keeps the phone governor from seeing a one-frame call spike
      p.mesh.instanceMatrix.needsUpdate = true; if (p.mesh.instanceColor) p.mesh.instanceColor.needsUpdate = true; p.anim.needsUpdate = true; this.tris += p.n * p.tris; }
  }
  get context() {
    if (this.nearSite < 0 || this.nearSite == null) return '';
    if (this.fires.includes(this.nearSite)) return 'lit';
    return this.sticks > 0 ? 'light' : 'nosticks';
  }
  act() {
    const c = this.context; if (!c) return false;
    if (c === 'light') { this.sticks--; this.fires.push(this.nearSite); this.respawn = this.nearSite; this.save(); if (this.toast) this.toast('🔥 Fire lit! Rest here to recover stamina · this is your respawn spot'); if (this.sfx) this.sfx('whoosh', 0.4); }
    else if (c === 'nosticks') { if (this.toast) this.toast('Gather driftwood or deadfall sticks to light a fire'); }
    else if (c === 'lit') { this.respawn = this.nearSite; this.save(); if (this.toast) this.toast('🔥 Warm fire · stamina restored · respawn spot saved'); }
    return true;
  }
  respawnPoint() { if (this.respawn == null || !this.fires.includes(this.respawn)) return null; const st = this.sites[this.respawn]; return st ? { x: st.x + 1.6, z: st.z + 1.2 } : null; }
  journalHTML() {
    const n = this.seenCount;
    let h = '<div class="sec">Animals seen · ' + n + '/' + FAUNA.length + '</div><div class="fauna">';
    for (const f of FAUNA) { const s = !!this.seen[f.id]; h += '<div class="fa' + (s ? ' seen' : '') + '">' + (s ? '☑ ' : '☐ ') + (s ? f.name : '???') + (PROTECTED.has(f.id) ? ' <small>protected · give space</small>' : '') + '</div>'; }
    h += '</div>';
    const pl = Object.keys(this.seen).filter((k) => k.startsWith('plant:'));
    if (pl.length) h += '<div class="sec">Plants · ' + pl.length + '</div><div class="fauna">' + pl.map((k) => '<div class="fa seen">☑ ' + (this.jungle && this.jungle.plantName ? this.jungle.plantName(k.slice(6)) : k.slice(6)) + '</div>').join('') + '</div>';
    return h;
  }
}
