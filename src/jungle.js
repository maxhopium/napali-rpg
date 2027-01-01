// v0.11: species mix + density follow the real USGS land-cover map and Sentinel-2 NDVI (makeLandcover below).
// v0.8 dense jungle: lidar-placed, habitat-aware, instanced plants with distance + view-cone culling,
// far impostors, ground bits (java plum stains + fallen fruit, beach shells) and a few soaring seabirds.
// Everything is stylized in code: one instanced draw per archetype, so the whole jungle is at most 6 draw calls.
import * as THREE from 'three';
import { mulberry32, makeNoise } from './noise.js';

// ---------- species ----------
// arch: tree (trunk + 3-lump crown + fruit/blossom dots), ros (trunk + blade rosette + optional bloom stalk),
// tuft (5 swaying blades; bamboo, gingers, grasses, ferns, ground cover)
const T = (o) => ({ arch: 'tree', ...o }), R = (o) => ({ arch: 'ros', ...o }), U = (o) => ({ arch: 'tuft', ...o });
export const SPECIES = {
  mango: T({ name: 'mango', tH: [2.2, 3.6], tW: [0.3, 0.45], cW: [3.8, 6.2], cH: [3.4, 5], leaf: ['#2c6a2a', '#33752e', '#285f2c'], trunk: '#4a3a2c', fruit: ['#f39a2c', '#f2b437', '#e8662a'], fw: [0.95, 1.2], ripe: 0.65, unripe: '#86b23e' }),
  javaplum: T({ name: 'java plum', tH: [2.8, 4.5], tW: [0.3, 0.45], cW: [3.2, 5], cH: [4, 6], leaf: ['#2f6e33', '#367a36', '#2a6430'], trunk: '#5a4a3e', fruit: ['#3a1448', '#4a1a58', '#2e1038'], fw: [0.75, 0.95] }),
  kukui: T({ name: 'kukui', tH: [3, 4.5], tW: [0.3, 0.42], cW: [3.8, 5.8], cH: [3, 4.2], leaf: ['#a7c49a', '#b3cca3', '#98b88c'], trunk: '#9a9a8e', fruit: ['#b9c27a'], fw: [0.35, 0.5] }),
  guava: T({ name: 'guava', tH: [1, 1.8], tW: [0.12, 0.2], cW: [1.6, 2.6], cH: [1.5, 2.3], leaf: ['#5f9f45', '#6bab4c', '#7ab352'], trunk: '#9b6b4a', fruit: ['#f0d34a', '#e9c840'], fw: [0.4, 0.55] }),
  strawguava: T({ name: 'strawberry guava', tH: [1.2, 2.2], tW: [0.12, 0.18], cW: [1.4, 2.2], cH: [1.8, 2.8], leaf: ['#2f6f34', '#3a7a38'], trunk: '#8a6a52', fruit: ['#c2263a', '#a81e34'], fw: [0.3, 0.45] }),
  mtnapple: T({ name: 'mountain apple', tH: [3, 4.2], tW: [0.25, 0.35], cW: [2.4, 3.4], cH: [4, 5.5], leaf: ['#2b6a3a', '#2f7440'], trunk: '#6a4e3a', fruit: ['#c4185a', '#d6266a'], fw: [0.6, 0.8] }),
  noni: T({ name: 'noni', tH: [1, 1.8], tW: [0.12, 0.18], cW: [1.4, 2.2], cH: [1.6, 2.4], leaf: ['#4e9a3a', '#5aa840'], trunk: '#7a6a4a', fruit: ['#e8e4b6', '#d9d6a0'], fw: [0.45, 0.6] }),
  ohia: T({ name: 'ʻōhiʻa lehua', tH: [2, 4], tW: [0.2, 0.32], cW: [1.8, 3.6], cH: [1.8, 3.4], leaf: ['#5f7f4e', '#6e8c58', '#557548'], trunk: '#4a3e36', fruit: ['#d81f2a', '#e6332e', '#c41626'], fw: [0.65, 0.9] }),
  koa: T({ name: 'koa', tH: [4, 7], tW: [0.35, 0.5], cW: [5, 8], cH: [2.2, 3.4], leaf: ['#6e8a55', '#7a9660', '#64804f'], trunk: '#5a4636' }),
  lama: T({ name: 'lama', tH: [2.5, 4], tW: [0.18, 0.28], cW: [2, 3.2], cH: [2.6, 4], leaf: ['#1d552a', '#226030', '#1a4c26'], trunk: '#231c19', fruit: ['#f3a422', '#ef7a1e', '#d43a1e'], fw: [0.4, 0.55] }),
  ulu: T({ name: 'ʻulu', tH: [3, 4.5], tW: [0.3, 0.4], cW: [3.5, 5.5], cH: [3.5, 5], leaf: ['#2a682b', '#2f702e'], trunk: '#7a6c5a', fruit: ['#a6cf48', '#9cc23e'], fw: [0.8, 1] }),
  hau: T({ name: 'hau', tH: [0.6, 1.2], tW: [0.25, 0.35], cW: [4, 7], cH: [1.6, 2.6], leaf: ['#4e8c3c', '#558f40'], trunk: '#5a4a3a', fruit: ['#f3d23b', '#e9a23a'], fw: [0.25, 0.35] }),
  banyan: T({ name: 'banyan', tH: [3, 4.2], tW: [1.1, 1.8], cW: [8, 12], cH: [3.8, 5], leaf: ['#3f7f45', '#3a7642'], trunk: '#6a6052' }),
  ironwood: T({ name: 'ironwood', tH: [3, 5], tW: [0.2, 0.3], cW: [1.5, 2.4], cH: [5, 8], leaf: ['#55705a', '#5c7a5a'], trunk: '#5e4a3c' }),
  tulip: T({ name: 'African tulip tree', tH: [3.5, 5], tW: [0.3, 0.4], cW: [3.5, 5], cH: [3, 4], leaf: ['#3b7a34', '#43843a'], trunk: '#6a5a4a', fruit: ['#e8461d', '#f05a22'], fw: [0.55, 0.7] }),
  coffee: T({ name: 'coffee', tH: [0.8, 1.4], tW: [0.08, 0.12], cW: [1, 1.6], cH: [1.4, 2.2], leaf: ['#24602c', '#2a6a30'], trunk: '#6a5a4a', fruit: ['#b3202a', '#8e1a24'], fw: [0.25, 0.35] }),
  wiliwili: T({ name: 'wiliwili', tH: [2.5, 4], tW: [0.3, 0.4], cW: [3, 4.5], cH: [2, 3], leaf: ['#8fae5a', '#9ab662'], trunk: '#9a8060', fruit: ['#f08a24', '#e57a1e'], fw: [0.4, 0.55] }),
  naupaka: T({ name: 'naupaka kahakai', tH: [0.15, 0.3], tW: [0.12, 0.18], cW: [1.2, 2.2], cH: [0.8, 1.4], leaf: ['#7fbf5a', '#8ac862', '#74b452'], trunk: '#6a6a4a', fruit: ['#f4f1e6'], fw: [0.2, 0.3] }),
  ilima: T({ name: 'ʻilima', tH: [0.15, 0.3], tW: [0.06, 0.1], cW: [0.6, 1.1], cH: [0.6, 1], leaf: ['#86a668', '#90ae70'], trunk: '#6a6a4a', fruit: ['#f3a21b', '#f6b42a'], fw: [0.3, 0.4] }),
  mamaki: T({ name: 'māmaki', tH: [0.6, 1.2], tW: [0.06, 0.1], cW: [1, 1.8], cH: [1.2, 2], leaf: ['#5f8f4a', '#6a9a52'], trunk: '#7a6a5a', fruit: ['#ecece0'], fw: [0.2, 0.3] }),
  lantana: T({ name: 'lantana', tH: [0.2, 0.4], tW: [0.06, 0.1], cW: [0.9, 1.6], cH: [0.8, 1.3], leaf: ['#557a3a', '#5f8442'], trunk: '#6a5a4a', fruit: ['#e86ab0', '#f0c030', '#f08a3a'], fw: [0.3, 0.4] }),
  aalii: T({ name: 'ʻaʻaliʻi', tH: [0.6, 1.2], tW: [0.06, 0.1], cW: [0.9, 1.5], cH: [1.2, 2], leaf: ['#6f8a4a', '#7a944f'], trunk: '#5a4a3a', fruit: ['#a8442a', '#c25a30'], fw: [0.3, 0.4] }),
  wauke: T({ name: 'wauke', tH: [1.2, 2.2], tW: [0.08, 0.12], cW: [1.2, 2], cH: [1.8, 2.6], leaf: ['#6b9a4a', '#76a552'], trunk: '#8a7a62' }),
  hala: R({ name: 'hala', tH: [2, 4], tW: [0.15, 0.22], bL: [1.8, 2.6], droop: [0.5, 0.8], leaf: ['#4f7f3a', '#5a8a42'], trunk: '#7a6a52' }),
  coconut: R({ name: 'niu (coconut)', tH: [6, 10], tW: [0.18, 0.24], bL: [3.2, 4.4], droop: [0.7, 1], leaf: ['#5a9a3a', '#66a842'], trunk: '#8a7a62' }),
  ki: R({ name: 'kī (ti)', tH: [0.9, 2.2], tW: [0.04, 0.06], bL: [0.5, 0.8], droop: [0.1, 0.3], leaf: ['#2f7a3a', '#3a8442', '#2f7a3a', '#7a1f3a'], trunk: '#6a5a4a' }),
  hapuu: R({ name: 'hāpuʻu tree fern', tH: [1.4, 3.6], tW: [0.16, 0.24], bL: [1.8, 2.8], droop: [0.5, 0.8], leaf: ['#6aa84a', '#78b452', '#5e9a42'], trunk: '#5a3e28' }),
  banana: R({ name: 'maiʻa (banana)', tH: [1.4, 2.4], tW: [0.14, 0.2], bL: [1.8, 2.6], droop: [0.3, 0.5], leaf: ['#6fbf4a', '#7ac852'], trunk: '#7a9a4a' }),
  sisal: R({ name: 'sisal (century plant)', tH: [0, 0.3], tW: [0.25, 0.35], bL: [1.6, 2.4], droop: [0, 0.08], leaf: ['#5f8f7a', '#6a9a82', '#58887a'], trunk: '#6a7a5a', bloom: 0.12, dried: 0.12, sH: [5, 8], bloomC: '#c8d24a', driedC: '#8a6a3a' }),
  furcraea: R({ name: 'Mauritius hemp', tH: [0, 0.5], tW: [0.2, 0.3], bL: [1.2, 1.7], droop: [0.05, 0.15], leaf: ['#7aa85a', '#86b262'], trunk: '#6a7a5a', bloom: 0.05, dried: 0.05, sH: [4, 6], bloomC: '#d6dc8a', driedC: '#8a6a3a' }),
  loulu: R({ name: 'loulu palm', tH: [5, 8], tW: [0.14, 0.2], bL: [1.1, 1.6], droop: [0.1, 0.25], leaf: ['#4f7f4a', '#5a8a52'], trunk: '#6a6052' }),
  papaya: R({ name: 'papaya', tH: [2, 4], tW: [0.08, 0.12], bL: [0.8, 1.1], droop: [0.3, 0.5], leaf: ['#5aa040', '#64aa48'], trunk: '#9a9a7a', bloom: 0.6, sH: [0.25, 0.35], bloomC: '#e8a23a' }),
  kalo: R({ name: 'kalo (taro)', tH: [0, 0], tW: [0.05, 0.05], bL: [0.6, 0.95], droop: [0.15, 0.3], leaf: ['#3f7f4a', '#4a8a52'], trunk: '#5a7a4a' }),
  ieie: R({ name: 'ʻieʻie', tH: [0.6, 1.4], tW: [0.08, 0.12], bL: [0.6, 0.9], droop: [0.2, 0.4], leaf: ['#3a6e34', '#2f6430'], trunk: '#5a4a3a', bloom: 0.3, sH: [0.25, 0.4], bloomC: '#e8662a' }),
  ekaha: R({ name: 'ʻēkaha (bird’s nest fern)', tH: [0, 0.2], tW: [0.08, 0.08], bL: [0.7, 1.1], droop: [0.05, 0.2], leaf: ['#7fbf3a', '#8ac844'], trunk: '#5a4a3a' }),
  alula: R({ name: 'ʻōlulu / alula', tH: [0.8, 1.6], tW: [0.12, 0.18], bL: [0.35, 0.55], droop: [0, 0.1], leaf: ['#7fa85a', '#8ab062'], trunk: '#9a9a82', bloom: 0.4, sH: [0.25, 0.35], bloomC: '#f4e6a0' }),
  pili: U({ name: 'pili grass', h: [0.5, 0.9], w: [0.05, 0.08], lean: [0.3, 0.6], sway: 0.12, leaf: ['#b8944a', '#c8a45a', '#a88a48'], tip: ['#e0c27a', '#d8b870'] }),
  uluhe: U({ name: 'uluhe fern', h: [0.6, 1.3], w: [0.22, 0.32], lean: [0.7, 1.1], sway: 0.05, leaf: ['#8fbf3a', '#9ac844', '#84b434'], tip: ['#b8d860'] }),
  awapuhi: U({ name: 'ʻawapuhi (shampoo ginger)', h: [1, 1.6], w: [0.1, 0.14], lean: [0.2, 0.4], sway: 0.06, leaf: ['#3f8f3a', '#4a9a42'], tip: ['#c8282a', '#4a9a42'] }),
  kahili: U({ name: 'kāhili ginger', h: [1.4, 2], w: [0.12, 0.16], lean: [0.2, 0.4], sway: 0.06, leaf: ['#4f8a3a', '#5a9442'], tip: ['#f3c62a'] }),
  heliconia: U({ name: 'heliconia', h: [1.5, 2.5], w: [0.14, 0.2], lean: [0.2, 0.35], sway: 0.05, leaf: ['#3a8a3a', '#449442'], tip: ['#e2332a', '#f0a020'] }),
  bamboo: U({ name: 'bamboo', h: [7, 11], w: [0.09, 0.13], lean: [0.08, 0.2], sway: 0.25, leaf: ['#7fae3a', '#8ab844', '#6e9e34'], tip: ['#a8c85a'] }),
  akulikuli: U({ name: 'ʻākulikuli', h: [0.15, 0.25], w: [0.12, 0.18], lean: [0.8, 1], sway: 0.01, leaf: ['#6a9a4a', '#7aa652'], tip: ['#e07aa8'] }),
  pohuehue: U({ name: 'pōhuehue', h: [0.12, 0.2], w: [0.2, 0.3], lean: [0.9, 1], sway: 0.01, leaf: ['#4f9a3a', '#5aa842'], tip: ['#d85aa8'] }),
  lilikoi: U({ name: 'lilikoʻi vine', h: [0.5, 1], w: [0.18, 0.26], lean: [0.5, 0.8], sway: 0.03, leaf: ['#3f7f3a'], tip: ['#9a6ac8', '#f4f4f4'] }),
  morningglory: U({ name: 'morning glory vine', h: [0.15, 0.3], w: [0.3, 0.5], lean: [0.9, 1.1], sway: 0.02, leaf: ['#3f8a3a', '#4a9440'], tip: ['#b07ad8', '#e8e0f4', '#d86ab8'] }),
  grassclump: U({ name: 'grass clumps', h: [0.35, 0.7], w: [0.06, 0.1], lean: [0.25, 0.5], sway: 0.14, leaf: ['#6aa03a', '#7aae42', '#5a9034'], tip: ['#b8cc62', '#c8d878'] }),
  guavathicket: U({ name: 'guava thicket', h: [0.9, 1.6], w: [0.3, 0.45], lean: [0.3, 0.55], sway: 0.04, leaf: ['#4f8f3c', '#5a9a42', '#3f7f34'], tip: ['#8fbf5a', '#f0d34a'] }),
  plumeria: T({ name: 'plumeria', tH: [1.4, 2.2], tW: [0.14, 0.2], cW: [2.2, 3.2], cH: [1.8, 2.6], leaf: ['#4f8a3a', '#5a9442'], trunk: '#8a8070', fruit: ['#fbf6e4', '#fff4b0', '#f8d0dc'], fw: [0.32, 0.42] }),
  ground: U({ name: 'ground-cover herbs', card: true, h: [0.2, 0.45], w: [0.1, 0.2], lean: [0.4, 0.8], sway: 0.03, leaf: ['#6a9a3a', '#8aa64a', '#a0b85a', '#5a8a3a'], tip: ['#e8dc6a', '#d8a0a8', '#eef0e0', '#a0b85a', '#a0b85a', '#9ab052'] }),
};
export const HABITATS = ['beach', 'stream', 'floor', 'wet', 'dry', 'cliff'];
// big grid (trees, rosettes, bamboo) and small grid (tufts) weights per habitat
const BIG = {
  beach: { naupaka: 5, ilima: 3, hala: 6, coconut: 4, noni: 1, ironwood: 2 },
  stream: { bamboo: 8, hau: 6, mamaki: 4, mtnapple: 3, banana: 3, kalo: 2, javaplum: 4, kukui: 2, ulu: 1 },
  floor: { javaplum: 13, mango: 9, kukui: 5, guava: 5, strawguava: 2, mtnapple: 2, noni: 1, ulu: 2, wauke: 1, coffee: 1, banyan: 1, lama: 2, ki: 3, papaya: 1, tulip: 1 },
  wet: { kukui: 4, ohia: 3, hapuu: 6, ki: 3, strawguava: 3, ieie: 2, ekaha: 2, lama: 3, javaplum: 3, mango: 1, tulip: 1, mamaki: 1 },
  dry: { ohia: 5, koa: 5, lama: 3, sisal: 5, furcraea: 2, aalii: 3, lantana: 3, ilima: 1, wiliwili: 2, ironwood: 1, guava: 2 },
  cliff: { sisal: 3, furcraea: 2, loulu: 2, alula: 1, ohia: 2, aalii: 1 },
};
const SMALL = {
  beach: { akulikuli: 3, pohuehue: 4, ground: 2 },
  stream: { ground: 3, awapuhi: 3, heliconia: 2, uluhe: 1 },
  floor: { ground: 5, awapuhi: 2, lilikoi: 1, heliconia: 1, uluhe: 1 },
  wet: { uluhe: 6, kahili: 2, ground: 2, awapuhi: 1 },
  dry: { pili: 8, ground: 1 },
  cliff: { pili: 5 },
};
// v0.14 understory + ground layer (densified within the same habitat + land-cover rules)
const UNDER = {
  beach: { pohuehue: 3, akulikuli: 2, grassclump: 1 },
  stream: { awapuhi: 4, heliconia: 2, uluhe: 2, ground: 3, grassclump: 2, morningglory: 1 },
  floor: { ground: 4, awapuhi: 3, grassclump: 3, guavathicket: 2, uluhe: 1, heliconia: 1, morningglory: 1, lilikoi: 1 },
  wet: { uluhe: 6, hapuu: 0, kahili: 2, ground: 2, awapuhi: 1, grassclump: 1 },
  dry: { pili: 6, grassclump: 3, ground: 1, guavathicket: 1 },
  cliff: { pili: 4, grassclump: 1 },
};
const LC_UNDER = {
  alienForest: { d: 1.1, w: { awapuhi: 1.6, guavathicket: 1.6, heliconia: 1.4, morningglory: 1.3, uluhe: 0.5 } },
  alienShrub: { d: 1.05, w: { guavathicket: 2.6, morningglory: 1.6, lilikoi: 1.5, uluhe: 0.6 } },
  nativeWet: { d: 1, w: { uluhe: 1.8, kahili: 0.6, guavathicket: 0.5 } },
  nativeMesic: { d: 0.95, w: { uluhe: 1.3, pili: 1.3, grassclump: 1.2 } },
  uluhe: { d: 1.15, w: { uluhe: 4 } },
  wetCliff: { d: 0.9, w: { uluhe: 1.5 } },
  dryCliff: { d: 0.8, w: { pili: 1.8 } },
  grass: { d: 1, w: { pili: 3, grassclump: 2.5, ground: 2 } },
  bare: { d: 0.3, w: {} },
};
// v0.11 real land cover (data/landcover.json: USGS Carbon Assessment of Hawaiʻi land-cover map, 30 m, + a Sentinel-2 NDVI median, 10 m).
// The lidar habitat still decides WHICH species may grow at a spot (HOME); the mapped land-cover class re-weights that habitat's mix
// (multipliers on existing entries only) and scales density: d = class density, NDVI thins open / sparse ground.
export const LC_GROUPS = ['alienForest', 'alienShrub', 'nativeWet', 'nativeMesic', 'uluhe', 'wetCliff', 'dryCliff', 'grass', 'bare'];
export const LC_BIG = {
  alienForest: { d: 1.1, w: { javaplum: 1.6, mango: 1.5, kukui: 1.7, guava: 1.5, strawguava: 1.6, tulip: 1.6, mtnapple: 1.3, ulu: 1.2, banyan: 1.3, ohia: 0.35, koa: 0.4, lama: 0.6, hapuu: 0.6 } },
  alienShrub: { d: 0.8, w: { guava: 2.6, strawguava: 2.4, lantana: 3, ki: 1.4, noni: 1.5, javaplum: 0.8, mango: 0.6, kukui: 0.7, ohia: 0.5, koa: 0.5 } },
  nativeWet: { d: 1, w: { ohia: 3, lama: 2, hapuu: 2.2, ieie: 2.2, ekaha: 1.6, koa: 1.3, mamaki: 1.5, strawguava: 1.2, javaplum: 0.45, mango: 0.35, guava: 0.4, tulip: 0.4, kukui: 0.7 } },
  nativeMesic: { d: 0.95, w: { koa: 3, ohia: 2, lama: 2.6, wiliwili: 1.8, aalii: 1.8, ilima: 1.5, loulu: 1.5, javaplum: 0.6, mango: 0.5, guava: 0.6, lantana: 0.6, sisal: 0.7 } },
  uluhe: { d: 0.55, w: { ohia: 1.6, javaplum: 0.5, mango: 0.4 } },
  wetCliff: { d: 0.9, w: { alula: 2.5, loulu: 2.2, ohia: 1.5, ieie: 1.5, hapuu: 1.4, sisal: 0.5, furcraea: 0.6 } },
  dryCliff: { d: 0.7, w: { sisal: 2, furcraea: 1.8, aalii: 1.6, wiliwili: 1.4, lantana: 1.5, ohia: 0.6, hapuu: 0.5 } },
  grass: { d: 0.4, w: { guava: 1.4, lantana: 1.6, ilima: 1.4 } },
  bare: { d: 0.15, w: {} },
};
export const LC_SMALL = {
  alienForest: { d: 1, w: { awapuhi: 1.5, heliconia: 1.4, lilikoi: 1.6, uluhe: 0.5 } },
  alienShrub: { d: 1, w: { lilikoi: 2, ground: 1.4, uluhe: 0.6 } },
  nativeWet: { d: 1, w: { uluhe: 1.8, kahili: 0.5, awapuhi: 0.5 } },
  nativeMesic: { d: 1, w: { uluhe: 1.3, pili: 1.3 } },
  uluhe: { d: 1, w: { uluhe: 4 } },
  wetCliff: { d: 0.9, w: { uluhe: 1.5 } },
  dryCliff: { d: 0.8, w: { pili: 1.8 } },
  grass: { d: 1, w: { pili: 3, ground: 2.5, uluhe: 0.4, kahili: 0.5 } },
  bare: { d: 0.3, w: {} },
};
// decode data/landcover.json into point lookups (game x east / z south of the NW corner, metres)
export function makeLandcover(lc) {
  if (!lc || !lc.lc || !lc.classes) return null;
  const dec = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
  const g = lc.lc, codes = dec(g.data_b64_u8), grpOf = {};
  for (const k in lc.classes) grpOf[k] = lc.classes[k].group;
  const nd = lc.ndvi && lc.ndvi.data_b64_u8 ? { ...lc.ndvi, v: dec(lc.ndvi.data_b64_u8) } : null;
  const code = (x, z) => { const i = Math.floor(x / g.cell_m), j = Math.floor(z / g.cell_m); return i < 0 || j < 0 || i >= g.cols || j >= g.rows ? 0 : codes[j * g.cols + i]; };
  const group = (x, z) => grpOf[code(x, z)] || null;
  const ndvi = (x, z) => { if (!nd) return null; const i = Math.floor(x / nd.cell_m), j = Math.floor(z / nd.cell_m); if (i < 0 || j < 0 || i >= nd.cols || j >= nd.rows) return null; const v = nd.v[j * nd.cols + i]; return v ? v / nd.scale : null; };
  return { code, group, ndvi, classes: lc.classes, cols: g.cols, rows: g.rows, cell: g.cell_m, hasNdvi: !!nd };
}
export const HOME = {}; // species -> habitats it may spawn in
for (const tab of [BIG, SMALL, UNDER]) for (const [h, w] of Object.entries(tab)) for (const k of Object.keys(w)) (HOME[k] = HOME[k] || []).push(h);
// v0.14 extras are placed by the understory pass / shelter ring, so their allowed habitats are listed here
for (const [k, hs] of Object.entries({ ki: ['stream'], hapuu: ['stream', 'cliff'], plumeria: ['floor', 'wet', 'cliff', 'stream'] })) HOME[k] = [...new Set([...(HOME[k] || []), ...hs])];
const KEYS = Object.keys(SPECIES), KI = Object.fromEntries(KEYS.map((k, i) => [k, i]));
const COLS = {}; const col = (h) => COLS[h] || (COLS[h] = new THREE.Color(h));

// ---------- geometry ----------
function merge(parts) { // parts: [geometry (non-indexed), role, cenFn(vertexPos)->vec3 | null]
  const P = [], Ro = [], Ce = [];
  for (const [g0, role, cen] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0, a = g.attributes.position;
    for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i); P.push(x, y, z); Ro.push(role); const c = cen ? cen(x, y, z, i) : [x, y, z]; Ce.push(c[0], c[1], c[2]); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('aRole', new THREE.Float32BufferAttribute(Ro, 1));
  geo.setAttribute('aCen', new THREE.Float32BufferAttribute(Ce, 3));
  geo.computeVertexNormals();
  return geo;
}
const tri = (a, b, c) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3)); return g; };
function treeGeo() {
  const parts = [[new THREE.CylinderGeometry(0.7, 1, 1, 5, 1, true).translate(0, 0.5, 0), 0, null]];
  for (const [sx, sy, sz, x, y, z] of [[0.75, 0.55, 0.75, 0, 0.5, 0], [0.5, 0.4, 0.42, 0.42, 0.38, 0.22], [0.48, 0.38, 0.45, -0.38, 0.42, -0.28]])
    parts.push([new THREE.IcosahedronGeometry(1, 0).scale(sx, sy, sz).translate(x, y, z), 1, null]);
  for (const c of [[0.62, 0.12, 0.33], [-0.55, 0.16, 0.4], [0.1, 0.08, -0.68], [-0.3, 0.2, -0.62], [0.68, 0.3, -0.26]])
    parts.push([new THREE.TetrahedronGeometry(0.26).translate(c[0], c[1], c[2]), 2, () => c]);
  // v0.14 lianas hanging off the banyan crown (role 3; aCen.x = top 1 / bottom 0)
  for (const [x, z, len] of [[0.7, 0.25, 0.62], [-0.62, 0.42, 0.5], [0.2, -0.78, 0.7], [-0.35, -0.66, 0.42], [0.82, -0.3, 0.55]]) {
    const w = 0.018, y0 = 0.42, y1 = 0.42 - len;
    parts.push([tri([x - w, y0, z], [x + w, y0, z], [x + w * 0.6, y1, z + 0.03]), 3, (px, py) => [py > y0 - 0.01 ? 1 : 0, 0, 0]]);
    parts.push([tri([x - w, y0, z], [x + w * 0.6, y1, z + 0.03], [x - w * 0.6, y1, z + 0.03]), 3, (px, py) => [py > y0 - 0.01 ? 1 : 0, 0, 0]]);
  }
  return merge(parts);
}
function rosGeo() {
  const parts = [[new THREE.CylinderGeometry(0.8, 1, 1, 4, 1, true).translate(0, 0.5, 0), 0, null]];
  let n = 0;
  for (const [el, k, off] of [[1.2, 4, 0], [0.75, 4, 0.78], [0.3, 4, 0.3]]) for (let i = 0; i < k; i++) {
    const az = off + i * Math.PI * 2 / k + n * 0.13, d = [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)], p = [-Math.sin(az) * 0.09, 0, Math.cos(az) * 0.09];
    const g = tri([p[0], 0, p[2]], [-p[0], 0, -p[2]], d); parts.push([g, 1, (x, y, z) => [Math.hypot(x, y, z) > 0.5 ? 1 : 0, 0, 0]]); n++;
  }
  parts.push([new THREE.CylinderGeometry(0.5, 0.8, 1, 4, 1, true).scale(0.12, 1, 0.12).translate(0, 0.5, 0), 2, null]);
  const tips = [];
  [[0.62, 0], [0.7, 1.6], [0.78, 3.2], [0.86, 4.7]].forEach(([y0, az]) => { const t = [Math.cos(az) * 0.9, y0 + 0.1, Math.sin(az) * 0.9]; tips.push(t); parts.push([tri([0, y0, 0], [0, y0 + 0.06, 0], t), 2, null]); });
  tips.push([0, 1, 0]);
  for (const c of tips) parts.push([new THREE.TetrahedronGeometry(0.35).translate(c[0], c[1], c[2]), 3, () => c]);
  return merge(parts);
}
function tuftGeo() {
  const parts = [];
  for (let i = 0; i < 5; i++) { const a = i * 1.2566 + 0.3, d = [Math.cos(a), Math.sin(a)], p = [-d[1], d[0]];
    parts.push([tri([d[0] * 0.15 + p[0], 0, d[1] * 0.15 + p[1]], [d[0] * 0.15 - p[0], 0, d[1] * 0.15 - p[1]], [d[0], 1, d[1]]), 0, null]); }
  return merge(parts);
}
// v0.14 far-tree impostor: two crossed canopy cards (4 tris instead of the 8-tri octahedron)
function impGeo() {
  const parts = [];
  for (const a of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) { const c = Math.cos(a), s = Math.sin(a), P = (u, v) => [u * c, v, u * s];
    if (a === Math.PI / 4 || a === -Math.PI / 4) continue;
    // diamond card: 2 tris per plane, 4 tris per impostor
    const L = P(-0.95, -0.05), R = P(0.95, -0.05), Bt = P(0, -0.8), Tp = P(0, 0.95);
    parts.push([tri(L, Bt, Tp), 0, null]); parts.push([tri(Bt, R, Tp), 0, null]);
  }
  return merge(parts);
}
function birdGeo() {
  return merge([[tri([0, 0, 0.5], [-0.12, 0, 0], [0.12, 0, 0]), 0, null], [tri([-0.12, 0, 0], [0, 0, -0.35], [0.12, 0, 0]), 0, null],
    [tri([-0.08, 0, 0.16], [-1, 0, -0.06], [-0.08, 0, -0.12]), 1, null], [tri([0.08, 0, 0.16], [0.08, 0, -0.12], [1, 0, -0.06]), 1, null],
    [tri([-0.03, 0, -0.3], [0, 0, -1.3], [0.03, 0, -0.3]), 2, null]]);
}

// ---------- shaders ----------
const CUT = (center, radius) => '#include <project_vertex>\n  { vec3 tc = (modelMatrix * instanceMatrix * vec4(' + center + ', 1.0)).xyz; float tr = ' + radius + ';\n' +
  '    vec3 ab = uPlayer - cameraPosition; float t = clamp(dot(tc - cameraPosition, ab) / dot(ab, ab), 0.0, 1.0);\n' +
  '    if (t < 0.97 && length(tc - (cameraPosition + ab * t)) < tr + 1.2) gl_Position = vec4(0.0, 0.0, 2.0, 1.0); }';
function jmat(key, grad, U, decl, body, cut, side) {
  const m = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: grad, side: side || THREE.FrontSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uPlayer = U.uPlayer; sh.uniforms.uTime = U.uTime; sh.uniforms.uWind = U.uWind; if (U.uBanyan) sh.uniforms.uBanyan = U.uBanyan;
    sh.vertexShader = 'uniform vec3 uPlayer; uniform float uTime; uniform float uBanyan; uniform float uWind; varying vec3 vJCol;\n' + decl + '\n' + sh.vertexShader
      .replace('#include <begin_vertex>', body).replace('#include <project_vertex>', cut || '#include <project_vertex>');
    sh.fragmentShader = 'varying vec3 vJCol;\n' + sh.fragmentShader.replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse * vJCol, opacity );');
  };
  m.customProgramCacheKey = () => 'jungle-' + key;
  return m;
}
const TREE_V = 'attribute float aRole; attribute vec3 aCen; attribute vec4 aShape; attribute vec3 aLeaf; attribute vec4 aFruit; attribute vec3 aTrunk; attribute float aKind;';
const TREE_B = 'vec3 transformed;\n' +
  'if (aRole < 0.5) { transformed = vec3(position.x * aShape.y, position.y * (aShape.x + 0.3) - 0.3, position.z * aShape.y); vJCol = aTrunk; }\n' +
  'else if (aRole < 1.5) { transformed = vec3(position.x * aShape.z, position.y * aShape.w + aShape.x, position.z * aShape.z); vJCol = aLeaf * (0.78 + 0.4 * clamp(position.y, 0.0, 1.0)); }\n' +
  'else if (aRole < 2.5) { vec3 c = vec3(aCen.x * aShape.z, aCen.y * aShape.w + aShape.x, aCen.z * aShape.z); transformed = c + (position - aCen) * aFruit.w; vJCol = aFruit.rgb; }\n' +
  'else { float bn = 1.0 - step(0.5, abs(aKind - uBanyan)); transformed = vec3(position.x * aShape.z, aShape.x + position.y * aShape.w, position.z * aShape.z) * bn; vJCol = vec3(0.36, 0.27, 0.17); }\n' +
  // v0.14 neighbours differ: per-instance crown stretch + lean from the instance position
  'if (aRole > 0.5 && aRole < 1.5) { float h1 = fract(sin(instanceMatrix[3].x * 12.9898 + instanceMatrix[3].z * 78.233) * 43758.5453), h2 = fract(h1 * 31.71 + 0.37);\n' +
  '  transformed.x = transformed.x * (0.82 + 0.36 * h1) + (h2 - 0.5) * 0.25 * aShape.z * clamp(position.y, 0.0, 1.0); transformed.z *= 1.18 - 0.36 * h1; transformed.y = aShape.x + (transformed.y - aShape.x) * (0.88 + 0.26 * h2);\n' +
  '  vJCol *= 0.88 + 0.24 * fract(h2 * 7.3); }\n' +
  // v0.16 constant wind: crowns (and the fruit in them) sway, more at the top
  'if (aRole > 0.5 && aRole < 2.5) { float hh = clamp((transformed.y - aShape.x * 0.7) / max(aShape.w + aShape.x * 0.3, 0.5), 0.0, 1.4); float ph = uTime * 1.25 + instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.09;\n' +
  '  transformed.x += (sin(ph) + 0.35 * sin(ph * 2.3)) * 0.05 * aShape.z * hh * uWind; transformed.z += cos(ph * 0.8) * 0.03 * aShape.z * hh * uWind; }';
const ROS_B = 'vec3 transformed;\n' +
  'if (aRole < 0.5) { transformed = vec3(position.x * aShape.y, position.y * (aShape.x + 0.2) - 0.2, position.z * aShape.y); vJCol = aTrunk; }\n' +
  'else if (aRole < 1.5) { float t = aCen.x; transformed = position * aShape.z; transformed.y += aShape.x - aFruit.w * t * t * aShape.z; vJCol = aLeaf * (0.72 + 0.45 * t); }\n' +
  'else { float s = step(0.01, aShape.w); vec3 c = aRole < 2.5 ? position : aCen; vec3 q = vec3(c.x * aShape.w * 0.16, c.y * aShape.w, c.z * aShape.w * 0.16);\n' +
  '  if (aRole > 2.5) q += (position - aCen) * (0.6 + 0.08 * aShape.w); transformed = q * s + vec3(0.0, aShape.x, 0.0); vJCol = aRole < 2.5 ? aFruit.rgb * 0.75 : aFruit.rgb * 1.2; }\n' +
  // v0.16 fronds flutter in the wind, most at the tips
  'if (aRole > 0.5 && aRole < 1.5) { float t = aCen.x, ph = uTime * 1.9 + instanceMatrix[3].x * 0.21 + position.x * 0.6; transformed.x += sin(ph) * 0.09 * t * t * aShape.z * uWind; transformed.z += cos(ph * 0.7) * 0.06 * t * t * aShape.z * uWind; transformed.y += sin(ph * 1.3) * 0.04 * t * aShape.z * uWind; }';
const TUFT_V = 'attribute float aRole; attribute vec4 aShape; attribute vec3 aLeaf; attribute vec3 aTip;';
const TUFT_B = 'vec3 transformed; float t = position.y;\n' +
  'transformed = vec3(position.x, 0.0, position.z) * mix(aShape.y, aShape.z * aShape.x, t); transformed.y = t * aShape.x;\n' +
  'transformed.x += (sin(uTime * 1.7 + instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.17) * 1.25 + 0.5) * t * t * aShape.w * aShape.x * uWind;\n' +
  'transformed.z += cos(uTime * 1.3 + instanceMatrix[3].z * 0.29) * 0.6 * t * t * aShape.w * aShape.x * uWind;\n' + // v0.16 stronger, constant wind
  'vJCol = mix(aLeaf * 0.8, aTip, t * t);';

// ---------- the jungle ----------
export function buildJungle(o) {
  const { demW, ground, waterAt, quality, grad } = o;
  const acts = o.acts || [], high = quality === 'high';
  const CAP = high ? { tree: 420, ros: 220, tuft: 2600, imp: 3600, bits: 1400, birds: 12 } : { tree: 120, ros: 80, tuft: 1000, imp: 1800, bits: 520, birds: 8 };
  const RAD = high ? { tree: 160, ros: 120, tuft: 95, imp: 900, bits: 60 } : { tree: 110, ros: 75, tuft: 62, imp: 560, bits: 40 };
  // phone tier: the whole jungle shares one triangle budget (what the old forest clumps cost), impostors take what is left
  let TRI_BUDGET = high ? 60000 : 18500; const TRI_BASE = TRI_BUDGET;
  const trail = demW.trail, stream = demW.stream, HW = typeof stream.HW === 'number' ? stream.HW : 4;
  const hDry = o.hDry || 170;
  const rnd = mulberry32(o.seed || 8128), nz = makeNoise(31);
  const U = { uPlayer: { value: new THREE.Vector3() }, uTime: { value: 0 }, uBanyan: { value: KI.banyan }, uWind: { value: 1 } };
  const trailD = (x, z, r) => { const q = trail.nearest(x, z, r); return q ? q.d : Infinity; };
  const streamD = (x, z, r) => { const q = stream.nearest(x, z, r); return q ? q.d : Infinity; };
  const slopeAt = demW.slopeAt || ((x, z) => Math.atan(Math.hypot(ground(x + 3, z) - ground(x - 3, z), ground(x, z + 3) - ground(x, z - 3)) / 6) * 57.3);
  const bp = demW.beachPt, poly = demW.beachPoly;
  const LCD = makeLandcover(o.landcover);
  const WETLC = new Set(['nativeWet', 'alienForest', 'uluhe']);
  function habitat(x, z, h, sl) {
    if (h < 9 && sl < 22 && ((poly && demW.inPoly(poly, x, z)) || (bp && Math.hypot(x - bp.x, z - bp.z) < 190))) return 'beach';
    if (sl > 42) return 'cliff';
    // v0.11: above hDry is 'dry' by elevation, unless the real land-cover map says wet forest / uluhe there
    if (h > hDry) return LCD && WETLC.has(LCD.group(x, z)) ? 'wet' : 'dry';
    if (h < hDry * 0.8 && sl < 30 && streamD(x, z, 24) < 24) return 'stream';
    if (sl < 15) return 'floor';
    return 'wet';
  }
  const mixCache = new Map();
  const mixW = (tab, ltab, hab, grp) => { const key = (tab === BIG ? 'B' : tab === SMALL ? 'S' : 'U') + hab + '/' + grp; let w = mixCache.get(key); if (w) return w;
    w = { ...tab[hab] }; const m = grp && ltab[grp] ? ltab[grp].w : null; if (m) for (const k in w) if (m[k]) w[k] *= m[k]; mixCache.set(key, w); return w; };
  // NDVI 0.80 (closed canopy) -> ~0.93, 0.60 (open / patchy) -> ~0.63, capped [0.45, 1.15]
  const ndviF = (x, z) => { const v = LCD ? LCD.ndvi(x, z) : null; return v === null ? 1 : Math.min(1.15, Math.max(0.45, 0.55 + (v - 0.55) * 1.5)); };
  const lcDens = (grp, ltab) => (grp && ltab[grp] ? ltab[grp].d : 1);
  const byLC = {};
  const tally = (key, x, z, hab) => { counts[key]++; if (hab) byHab[key][hab]++; if (LCD) { const gname = LCD.group(x, z) || 'none'; const t = byLC[gname] || (byLC[gname] = {}); t[key] = (t[key] || 0) + 1; } };
  const slopeDens = (sl) => sl < 15 ? 1 : sl < 25 ? 0.8 : sl < 40 ? 0.35 : sl < 45 ? 0.15 : 0.06;
  const pickW = (w) => { let s = 0; for (const k in w) s += w[k]; let r = rnd() * s; for (const k in w) { r -= w[k]; if (r <= 0) return k; } return Object.keys(w)[0]; };
  const lerp = (r) => r[0] + (r[1] - r[0]) * rnd(), one = (a) => a[Math.floor(rnd() * a.length)];
  const clear = o.clear || [];
  let birdsOn = true; // v0.10: the phone frame governor can ground the soaring birds on very heavy views
  const blocked = (x, z, big) => {
    for (const c of clear) if (Math.hypot(c.x - x, c.z - z) < c.r) return true;
    for (const p of demW.pools) if (Math.hypot(p.x - x, p.z - z) < p.r + (big ? 14 : 2)) return true;
    for (const c of demW.crossings) if (Math.hypot(c.x - x, c.z - z) < 8) return true;
    if (big) for (const a of acts) if (Math.hypot(a.x - x, a.z - z) < (/swing/.test(a.kind) ? 18 : 9)) return true;
    return false;
  };

  // layers: flat records in plain arrays + a 24 m bin index
  const BIN = 24, mkLayer = (stride) => ({ stride, d: [], n: 0, bins: new Map() });
  const L = { tree: mkLayer(20), ros: mkLayer(20), tuft: mkLayer(16), bits: mkLayer(12) };
  const binKey = (x, z) => Math.floor(x / BIN) * 4096 + Math.floor(z / BIN);
  const push = (ly, rec) => { const i = ly.n++; for (let k = 0; k < ly.stride; k++) ly.d.push(rec[k] || 0); const kk = binKey(rec[0], rec[2]); let b = ly.bins.get(kk); if (!b) ly.bins.set(kk, b = []); b.push(i); return i; };
  const counts = Object.fromEntries(KEYS.map((k) => [k, 0])), byHab = Object.fromEntries(KEYS.map((k) => [k, Object.fromEntries(HABITATS.map((h) => [h, 0]))]));
  const bands = [[0, 15], [15, 25], [25, 40], [40, 90]].map(([a, b]) => ({ band: a + '-' + b, a, b, tried: 0, placed: 0 }));
  const javaTrees = [];

  // record builders
  function addTree(key, x, z, hab, forced) {
    const S = SPECIES[key], y = ground(x, z), tH = lerp(S.tH), tW = lerp(S.tW), cW = lerp(S.cW), cH = lerp(S.cH), lc = col(one(S.leaf)).clone().offsetHSL((rnd() - 0.5) * 0.07, (rnd() - 0.5) * 0.22, (rnd() - 0.5) * 0.14), tc = col(S.trunk);
    let fc = S.fruit ? col(one(S.fruit)) : col('#000000'), fw = S.fruit ? lerp(S.fw) : 0, ripe = 1;
    if (key === 'mango' && !forced && rnd() > S.ripe) { ripe = 0; fc = col(S.unripe); }
    if (key === 'ohia' && rnd() < 0.22) fc = col(one(['#f2c230', '#f08a2a', '#f4e6a0'])); // a few yellow / orange lehua among the red
    if ((key === 'ohia' || key === 'hau') && fw) fw *= 1.35;
    const i = push(L.tree, [x, y, z, rnd() * 6.283, tH, tW, cW, cH, lc.r, lc.g, lc.b, fc.r, fc.g, fc.b, fw, tc.r, tc.g, tc.b, KI[key], ripe]);
    tally(key, x, z, hab);
    if (key === 'javaplum') javaTrees.push(i);
    return i;
  }
  function addRos(key, x, z, hab) {
    const S = SPECIES[key], y = ground(x, z), lc = col(one(S.leaf)).clone().offsetHSL((rnd() - 0.5) * 0.03, 0, (rnd() - 0.5) * 0.06), tc = col(S.trunk);
    let sH = 0, sc = col('#000000'); const u = rnd();
    if (S.bloom && u < S.bloom) { sH = lerp(S.sH); sc = col(S.bloomC); } else if (S.dried && u < S.bloom + S.dried) { sH = lerp(S.sH) * 0.85; sc = col(S.driedC); }
    push(L.ros, [x, y, z, rnd() * 6.283, lerp(S.tH), lerp(S.tW), lerp(S.bL), sH, lc.r, lc.g, lc.b, sc.r, sc.g, sc.b, lerp(S.droop), tc.r, tc.g, tc.b, KI[key], sH > 0 ? (sc === col(S.bloomC) ? 1 : 2) : 0]);
    tally(key, x, z, hab);
  }
  function addTuft(key, x, z, hab) {
    const S = SPECIES[key], y = ground(x, z), lc = col(one(S.leaf)).clone().offsetHSL((rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.16, (rnd() - 0.5) * 0.12), tc = col(one(S.tip));
    push(L.tuft, [x, y, z, rnd() * 6.283, lerp(S.h), lerp(S.w), lerp(S.lean), S.sway * (0.6 + rnd() * 0.8), lc.r, lc.g, lc.b, tc.r, tc.g, tc.b, KI[key], 0]);
    tally(key, x, z, hab);
  }
  // bits: x,y,z,yaw, sx,sz, r,g,b, kind(0 stain,1 java plum fruit,2 shell), alive, respawnAt
  const addBit = (x, z, yaw, sx, sz, c, kind) => { const y = ground(x, z); return push(L.bits, [x, y, z, yaw, sx, sz, c.r, c.g, c.b, kind, 1, 0]); };

  // ---- mango grove anchor (same rule as shots-jungle.js) ----
  function groveAnchor() {
    const N = trail.TX.length, at = (k) => { k = Math.max(0, Math.min(N - 1, k)); return { x: trail.TX[k], z: trail.TZ[k] }; };
    const k = Math.round(N * 0.3), a = at(k - 1), b = at(k + 1), tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz) || 1, c = at(k);
    for (const off of [18, 22, 26, 16, 30]) for (const sd of [1, -1]) { const x = c.x - tz / l * off * sd, z = c.z + tx / l * off * sd; if (waterAt(x, z).depth === 0 && Math.abs(ground(x, z) - ground(c.x, c.z)) < 4) return { x, z, sd }; }
    return { x: c.x, z: c.z, sd: 1 };
  }
  const grove = groveAnchor(), groveTrees = [];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39996 + 0.4, r = i === 0 ? 0 : 5 + (i % 3) * 3.5, x = grove.x + Math.cos(a) * r, z = grove.z + Math.sin(a) * r;
    if (waterAt(x, z).depth > 0 || trailD(x, z, 12) < 7 || blocked(x, z, true)) continue;
    groveTrees.push(addTree('mango', x, z, 'floor', true));
  }

  // ---- region: distance-to-trail field on a 32 m grid ----
  const CG = 32, NG = Math.ceil(demW.extent / CG), fieldD = new Float32Array(NG * NG).fill(1e9), RB = high ? 420 : 330, RS = high ? 90 : 70;
  for (let k = 0; k < trail.TX.length; k += 3) {
    const tx = trail.TX[k], tz = trail.TZ[k], r = Math.ceil(RB / CG) + 1, ci = Math.floor(tx / CG), cj = Math.floor(tz / CG);
    for (let i = Math.max(0, ci - r); i <= Math.min(NG - 1, ci + r); i++) for (let j = Math.max(0, cj - r); j <= Math.min(NG - 1, cj + r); j++) {
      const d = Math.hypot((i + 0.5) * CG - tx, (j + 0.5) * CG - tz); if (d < fieldD[j * NG + i]) fieldD[j * NG + i] = d;
    }
  }
  const t0 = performance.now();
  // ---- big grid: trees, rosettes, bamboo ----
  const SB = 4.3; // v0.14: tighter big grid = more trees (same land-cover weights)
  for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) {
    const fd = fieldD[j * NG + i]; if (fd > RB) continue;
    const far = fd > RB * 0.55;
    for (let x0 = i * CG; x0 < (i + 1) * CG; x0 += SB) for (let z0 = j * CG; z0 < (j + 1) * CG; z0 += SB) {
      if (far && rnd() < 0.2) continue; // v0.14: far slopes keep most of their trees (drawn as impostors)
      const x = x0 + rnd() * SB, z = z0 + rnd() * SB, h = ground(x, z);
      if (h < 0.8 || h > 1300) continue;
      if (Math.hypot(x - grove.x, z - grove.z) < 15) continue;
      const sl = slopeAt(x, z, 3), band = bands.find((b) => sl >= b.a && sl < b.b) || bands[3];
      band.tried++;
      const grp = LCD ? LCD.group(x, z) : null;
      const dens = slopeDens(sl) * (0.9 + 0.5 * nz.fbm(x * 0.012, z * 0.012, 2)) * lcDens(grp, LC_BIG) * ndviF(x, z);
      if (rnd() > dens) continue;
      if (waterAt(x, z).depth > 0) continue;
      const hab = habitat(x, z, h, sl), key = pickW(mixW(BIG, LC_BIG, hab, grp)), S = SPECIES[key];
      const td = trailD(x, z, 16), sd = streamD(x, z, 26);
      if (S.arch === 'tree') { if (td < 4.6 + S.cW[1] * (S.tH[0] > 2.3 ? 0.3 : 0.7) || sd < HW + (key === 'hau' || key === 'mamaki' ? 1.5 : 2.5) || blocked(x, z, true)) continue; addTree(key, x, z, hab); }
      else if (S.arch === 'ros') { if (td < 4.5 + S.bL[1] * 0.5 || sd < HW + 2 || blocked(x, z, true)) continue; addRos(key, x, z, hab); }
      else { if (key === 'bamboo' && (sd < HW + 2 || sd > 25)) continue; if (td < 6 || blocked(x, z, true)) continue; addTuft(key, x, z, hab); }
      band.placed++;
    }
  }
  // ---- small grid: grasses, ferns, gingers, ground cover (near the trail only) ----
  const SS = 3.2;
  for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) {
    if (fieldD[j * NG + i] > RS) continue;
    for (let x0 = i * CG; x0 < (i + 1) * CG; x0 += SS) for (let z0 = j * CG; z0 < (j + 1) * CG; z0 += SS) {
      const x = x0 + rnd() * SS, z = z0 + rnd() * SS, h = ground(x, z); if (h < 0.8) continue;
      const sl = slopeAt(x, z, 3), grp = LCD ? LCD.group(x, z) : null; if (rnd() > slopeDens(sl) * 0.85 * lcDens(grp, LC_SMALL)) continue;
      if (waterAt(x, z).depth > 0 || trailD(x, z, 4) < 2.3 || blocked(x, z, false)) continue;
      const hab = habitat(x, z, h, sl); addTuft(pickW(mixW(SMALL, LC_SMALL, hab, grp)), x, z, hab);
    }
  }
  // ---- v0.14 understory + ground layer: fern mats, ginger, grass clumps, guava thickets, morning glory, out to the slopes ----
  const understory = { tuft: 0, hapuu: 0, ki: 0 };
  {
    const RU = high ? 300 : 240, SU = 2.3;
    for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) {
      if (fieldD[j * NG + i] > RU) continue;
      for (let x0 = i * CG; x0 < (i + 1) * CG; x0 += SU) for (let z0 = j * CG; z0 < (j + 1) * CG; z0 += SU) {
        const x = x0 + rnd() * SU, z = z0 + rnd() * SU, h = ground(x, z); if (h < 0.8 || h > 1300) continue;
        const sl = slopeAt(x, z, 3), grp = LCD ? LCD.group(x, z) : null;
        const patch = 0.55 + 0.9 * nz.fbm(x * 0.035 + 7, z * 0.035, 2); // mats and thickets clump together
        if (rnd() > Math.min(1, slopeDens(sl) * 0.8 * lcDens(grp, LC_UNDER) * ndviF(x, z) * patch)) continue;
        if (waterAt(x, z).depth > 0 || trailD(x, z, 4) < 2.3 || blocked(x, z, false)) continue;
        const hab = habitat(x, z, h, sl), key = pickW(mixW(UNDER, LC_UNDER, hab, grp));
        addTuft(key, x, z, hab); understory.tuft++;
        // hāpuʻu tree ferns and kī clusters rise out of the understory in wet forest and along the stream
        const u = rnd();
        if ((hab === 'wet' || hab === 'stream' || grp === 'nativeWet') && u < 0.07 && trailD(x, z, 8) > 6.5 && !blocked(x, z, true)) { addRos('hapuu', x + 0.8, z - 0.6, hab); understory.hapuu++; }
        else if ((hab === 'floor' || hab === 'stream') && u > 0.95 && trailD(x, z, 8) > 6.2) { for (let q = 0; q < 3; q++) { const a = rnd() * 6.28, rr = rnd() * 1.2; const kx = x + Math.cos(a) * rr, kz = z + Math.sin(a) * rr; if (trailD(kx, kz, 8) < 5.0) continue; addRos('ki', kx, kz, hab); understory.ki++; } }
      }
    }
  }
  // ---- v0.14 plumeria near the picnic shelter (clear[0] is the shelter clearing) ----
  let plumeriaN = 0;
  if (clear[0]) { const c = clear[0];
    for (let q = 0; q < 7; q++) { const a = q * 0.9 + 0.3, r = c.r + 1.5 + (q % 3) * 1.6, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      if (waterAt(x, z).depth > 0 || trailD(x, z, 8) < 4.6 || ground(x, z) < 1) continue;
      addTree('plumeria', x, z, habitat(x, z, ground(x, z), slopeAt(x, z, 3))); plumeriaN++; } }
  // ---- ground bits: java plum stains + fallen fruit ----
  const STAIN = [col('#4a2a4e'), col('#553058'), col('#3e2444')], JF = [col('#2e1038'), col('#3a1448'), col('#4a1a58')];
  for (const ti of javaTrees) {
    const b = ti * 20, x = L.tree.d[b], z = L.tree.d[b + 2], cW = L.tree.d[b + 6];
    addBit(x + (rnd() - 0.5), z + (rnd() - 0.5), rnd() * 6.28, cW * 1.3, cW * 1.1, one(STAIN), 0);
    for (let k = 0; k < 3; k++) { const a = rnd() * 6.28, r = 1 + rnd() * cW * 0.6; addBit(x + Math.cos(a) * r, z + Math.sin(a) * r, rnd() * 6.28, 0.28, 0.24, one(JF), 1); }
  }
  // ---- beach shells at the wet line and the drift line ----
  const SHELLS = [
    { kind: 'cowrie', c: ['#8a5a3a', '#c8a070', '#6a4a32'], sx: 0.22, sz: 0.15, w: 4 },
    { kind: 'cone', c: ['#e8d2a0', '#b07a4a', '#d8b888'], sx: 0.24, sz: 0.12, w: 3 },
    { kind: 'puka', c: ['#f0ece0', '#e4ddcc'], sx: 0.12, sz: 0.12, w: 4 },
    { kind: 'conch', c: ['#e8b890', '#d89a78'], sx: 0.32, sz: 0.2, w: 2 },
    { kind: 'sunrise', c: ['#f07a8a', '#f4c04a'], sx: 0.26, sz: 0.24, w: 0.25 },
  ];
  const shellCounts = {}; let shellN = 0; const shellList = [];
  if (bp) for (let x = bp.x - 230; x < bp.x + 230; x += 1.6) for (let z = bp.z - 230; z < bp.z + 230; z += 1.6) {
    const px = x + rnd() * 1.6, pz = z + rnd() * 1.6, h = ground(px, pz); if (h < 0.15 || h > 3) continue;
    const wet = h < 1.0, drift = h > 1.6 && h < 2.6; if (!wet && !drift) continue;
    if (rnd() > (wet ? 0.22 : 0.16) || waterAt(px, pz).depth > 0 || slopeAt(px, pz, 2) > 14 || trailD(px, pz, 2) < 1.2) continue;
    let s = 0; for (const t of SHELLS) s += t.w; let r = rnd() * s, sh = SHELLS[0]; for (const t of SHELLS) { r -= t.w; if (r <= 0) { sh = t; break; } }
    const k = 1.3 + rnd() * 0.5; addBit(px, pz, rnd() * 6.28, sh.sx * k, sh.sz * k, col(one(sh.c)), 2); shellList.push({ x: px, z: pz, kind: sh.kind }); shellCounts[sh.kind] = (shellCounts[sh.kind] || 0) + 1; shellN++;
  }
  // ---- v0.14 fallen leaves + fallen fruit under the trees near the trail ----
  const LEAF = [col('#8a6a2e'), col('#a8843a'), col('#6e7a2a'), col('#9a5a2a'), col('#b89a48')], FALLEN = { mango: '#e8a030', guava: '#e8d060', strawguava: '#b8283a', breadfruit: '#9cc23e', ulu: '#9cc23e', kukui: '#8a7a50', mtnapple: '#c4185a' };
  let leafN = 0, fallenN = 0;
  for (let k = 0; k < L.tree.n; k++) {
    const b = k * 20, x = L.tree.d[b], z = L.tree.d[b + 2]; if (trailD(x, z, 40) > 40) continue;
    const cW = L.tree.d[b + 6], key = KEYS[L.tree.d[b + 18]];
    for (let q = 0; q < 3; q++) { const a = rnd() * 6.28, r = rnd() * cW * 0.7, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (waterAt(px, pz).depth > 0) continue; addBit(px, pz, rnd() * 6.28, 0.22 + rnd() * 0.16, 0.12 + rnd() * 0.08, one(LEAF), 3); leafN++; }
    if (FALLEN[key] && rnd() < 0.7) { const a = rnd() * 6.28, r = 0.6 + rnd() * cW * 0.5, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (waterAt(px, pz).depth === 0) { addBit(px, pz, rnd() * 6.28, 0.3, 0.26, col(FALLEN[key]), 4); fallenN++; } }
  }
  const genMs = performance.now() - t0;

  // ---- meshes ----
  const group = new THREE.Group(); group.name = 'jungle';
  const inst = (geo, mat, cap, attrs) => {
    const m = new THREE.InstancedMesh(geo, mat, cap); m.frustumCulled = false; m.count = 0; m.visible = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (const [name, size] of attrs) { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); }
    group.add(m); return m;
  };
  const tGeo = treeGeo(), rGeo = rosGeo(), uGeo = tuftGeo();
  const mTree = inst(tGeo, jmat('tree', grad, U, TREE_V, TREE_B, CUT('0.0, aShape.x + aShape.w * 0.5, 0.0', 'max(aShape.z, aShape.w * 0.5)')), CAP.tree, [['aShape', 4], ['aLeaf', 3], ['aFruit', 4], ['aTrunk', 3], ['aKind', 1]]);
  const mRos = inst(rGeo, jmat('ros', grad, U, TREE_V, ROS_B, CUT('0.0, aShape.x + aShape.z * 0.4, 0.0', 'aShape.z * 0.8'), THREE.DoubleSide), CAP.ros, [['aShape', 4], ['aLeaf', 3], ['aFruit', 4], ['aTrunk', 3]]);
  const mTuft = inst(uGeo, jmat('tuft', grad, U, TUFT_V, TUFT_B, CUT('0.0, aShape.x * 0.5, 0.0', 'aShape.x * 0.35'), THREE.DoubleSide), CAP.tuft, [['aShape', 4], ['aLeaf', 3], ['aTip', 3]]);
  const iGeo = impGeo(); const mImp = inst(iGeo, new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: grad }), CAP.imp, []);
  mImp.material.side = THREE.DoubleSide; mImp.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP.imp * 3), 3); mImp.instanceColor.setUsage(THREE.DynamicDrawUsage);
  const mBits = inst(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2) /* v0.14: 2-tri litter/shell quad */, new THREE.MeshLambertMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), CAP.bits, []);
  mBits.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP.bits * 3), 3); mBits.instanceColor.setUsage(THREE.DynamicDrawUsage);

  // ---- seabirds: koaʻe kea (white tropicbird, long streamers) and ʻiwa (great frigatebird) circling the cliffs ----
  const bGeo = birdGeo(); const bAttr = new THREE.InstancedBufferAttribute(new Float32Array(CAP.birds * 3), 3); bGeo.setAttribute('aB', bAttr);
  const bMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  bMat.onBeforeCompile = (sh) => { sh.uniforms.uTime = U.uTime; sh.vertexShader = 'uniform float uTime; attribute float aRole; attribute vec3 aB;\n' + sh.vertexShader.replace('#include <begin_vertex>',
    'vec3 transformed = position; if (aRole > 1.5) transformed.z = -0.3 + (position.z + 0.3) * aB.x; else if (aRole > 0.5) transformed.y += sin(uTime * aB.y + aB.z) * abs(position.x) * 0.22;'); };
  bMat.customProgramCacheKey = () => 'jungle-birds';
  const mBird = new THREE.InstancedMesh(bGeo, bMat, CAP.birds); mBird.frustumCulled = false; mBird.count = 0; mBird.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(mBird);
  const birds = [];
  {
    const N = trail.TX.length;
    for (let k = 20; k < N && birds.length < CAP.birds; k += Math.max(25, Math.floor(N / (CAP.birds * 2)))) {
      for (let tries = 0; tries < 12; tries++) {
        const a = rnd() * 6.283, r = 70 + rnd() * 160, x = trail.TX[k] + Math.cos(a) * r, z = trail.TZ[k] + Math.sin(a) * r;
        if (x < 30 || z < 30 || x > demW.extent - 30 || z > demW.extent - 30) continue;
        const h = ground(x, z); if (slopeAt(x, z, 4) < 33 || h < 40) continue;
        const kind = birds.length % 2 === 0 ? 'koae' : 'iwa';
        birds.push({ kind, x, z, y: h + 25 + rnd() * 40, r: 22 + rnd() * 40, w: (0.22 + rnd() * 0.18) * (rnd() < 0.5 ? -1 : 1), a: rnd() * 6.28, s: kind === 'koae' ? 1.6 : 2.6 });
        const i = birds.length - 1; mBird.setColorAt(i, col(kind === 'koae' ? '#f4f6f2' : '#1c1c24'));
        bAttr.setXYZ(i, kind === 'koae' ? 1.1 : 0.35, kind === 'koae' ? 3.2 : 1.4, rnd() * 6.28);
        break;
      }
    }
    mBird.count = birds.length; mBird.visible = birdsOn && birds.length > 0; if (mBird.instanceColor) mBird.instanceColor.needsUpdate = true; bAttr.needsUpdate = true;
  }
  const bm = new THREE.Matrix4(), bq = new THREE.Quaternion(), be = new THREE.Euler(), bs = new THREE.Vector3(), bpv = new THREE.Vector3();

  // ---- culling + instance upload ----
  const cand = { tree: new Float64Array(0), ros: new Float64Array(0), tuft: new Float64Array(0), bits: new Float64Array(0) };
  function gather(lyName, cx, cz, fx, fz, cosA, R, mustR) {
    const ly = L[lyName], d = ly.d, st = ly.stride, r = Math.ceil(R / BIN), bi = Math.floor(cx / BIN), bj = Math.floor(cz / BIN), R2 = R * R;
    let buf = cand[lyName], n = 0;
    for (let i = bi - r; i <= bi + r; i++) for (let j = bj - r; j <= bj + r; j++) {
      const lst = ly.bins.get(i * 4096 + j); if (!lst) continue;
      for (const k of lst) {
        const b = k * st, dx = d[b] - cx, dz = d[b + 2] - cz, d2 = dx * dx + dz * dz; if (d2 > R2) continue;
        if (lyName === 'bits' && !d[b + 10]) continue;
        if (showFrom && k < showFrom[lyName]) continue;
        if (d2 > mustR * mustR) { const dl = Math.sqrt(d2); if ((dx * fx + dz * fz) / dl < cosA) continue; }
        if (n >= buf.length) { const nb = new Float64Array(Math.max(1024, buf.length * 2)); nb.set(buf); buf = cand[lyName] = nb; }
        buf[n++] = Math.floor(d2) * 1048576 + k;
      }
    }
    const out = buf.subarray(0, n); out.sort(); return out;
  }
  const writeMat = (arr, o, x, y, z, yaw, sx = 1, sy = 1, sz = 1) => { const c = Math.cos(yaw), s = Math.sin(yaw);
    arr[o] = c * sx; arr[o + 1] = 0; arr[o + 2] = -s * sx; arr[o + 3] = 0; arr[o + 4] = 0; arr[o + 5] = sy; arr[o + 6] = 0; arr[o + 7] = 0;
    arr[o + 8] = s * sz; arr[o + 9] = 0; arr[o + 10] = c * sz; arr[o + 11] = 0; arr[o + 12] = x; arr[o + 13] = y; arr[o + 14] = z; arr[o + 15] = 1; };
  const IMP_T = iGeo.attributes.position.count / 3, BIT_T = (mBits.geometry.index ? mBits.geometry.index.count : mBits.geometry.attributes.position.count) / 3;
  const TT = { tree: tGeo.attributes.position.count / 3, ros: rGeo.attributes.position.count / 3, tuft: uGeo.attributes.position.count / 3 };
  const drawn = { tree: 0, ros: 0, tuft: 0, imp: 0, bits: 0, birds: 0 };
  function fillShaped(mesh, ly, list, cap, extra) { // tree/ros: aShape(4) aLeaf(3) aFruit(4) aTrunk(3) [tree: aKind]; tuft: aShape aLeaf aTip
    const n = Math.min(cap, list.length), M = mesh.instanceMatrix.array, g = mesh.geometry.attributes, d = ly.d, st = ly.stride;
    for (let q = 0; q < n; q++) {
      const k = list[q] % 1048576, b = k * st;
      writeMat(M, q * 16, d[b], d[b + 1], d[b + 2], d[b + 3]);
      for (let c = 0; c < 4; c++) g.aShape.array[q * 4 + c] = d[b + 4 + c];
      for (let c = 0; c < 3; c++) g.aLeaf.array[q * 3 + c] = d[b + 8 + c];
      if (extra === 'tuft') { for (let c = 0; c < 3; c++) g.aTip.array[q * 3 + c] = d[b + 11 + c]; }
      else { for (let c = 0; c < 4; c++) g.aFruit.array[q * 4 + c] = d[b + 11 + c]; for (let c = 0; c < 3; c++) g.aTrunk.array[q * 3 + c] = d[b + 15 + c]; if (g.aKind) g.aKind.array[q] = d[b + 18]; }
    }
    mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true;
    for (const a of Object.values(g)) if (a.isInstancedBufferAttribute) a.needsUpdate = true;
    return n;
  }
  let last = { x: 1e9, z: 1e9, yaw: 0, t: -9 }, dirty = true;
  const fwd = new THREE.Vector3();
  function refresh(camera) {
    camera.getWorldDirection(fwd); let fx = fwd.x, fz = fwd.z; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    const cx = camera.position.x, cz = camera.position.z;
    const halfV = camera.fov * Math.PI / 360, halfH = Math.atan(Math.tan(halfV) * camera.aspect), cosA = Math.cos(Math.min(1.45, halfH + 0.5 + Math.max(0, -fwd.y) * 0.6));
    const ks = Math.min(1, TRI_BUDGET / TRI_BASE) * (high ? 1 : 0.8), cT = Math.ceil(CAP.tree * ks), cR = Math.ceil(CAP.ros * ks), cU = Math.ceil(CAP.tuft * ks); // a smaller share shrinks the near shell too, nearest first
    const tl = gather('tree', cx, cz, fx, fz, cosA, RAD.imp, 16);
    drawn.tree = fillShaped(mTree, L.tree, tl.subarray(0, Math.min(tl.length, cT)).filter((v) => v / 1048576 < RAD.tree * RAD.tree), cT, 'tree');
    drawn.ros = fillShaped(mRos, L.ros, gather('ros', cx, cz, fx, fz, cosA, RAD.ros, 12), cR, 'ros');
    drawn.tuft = fillShaped(mTuft, L.tuft, gather('tuft', cx, cz, fx, fz, cosA, RAD.tuft, 8), cU, 'tuft');
    const bl = gather('bits', cx, cz, fx, fz, cosA, RAD.bits, 8), BM = mBits.instanceMatrix.array, BC = mBits.instanceColor.array, bd = L.bits.d; let m = 0;
    let lit = 0; const litCap = high ? 260 : 110; // v0.14: fallen leaves/fruit are capped so the far impostor canopy keeps its triangles
    for (let q = 0; q < bl.length && m < CAP.bits; q++) { const k = bl[q] % 1048576, b = k * 12; if (bd[b + 9] > 2 && (!high || ++lit > litCap)) continue; const lift = bd[b + 9] === 0 ? 0.1 : 0.06;
      writeMat(BM, m * 16, bd[b], bd[b + 1] + lift, bd[b + 2], bd[b + 3], bd[b + 4], 1, bd[b + 5]); BC[m * 3] = bd[b + 6]; BC[m * 3 + 1] = bd[b + 7]; BC[m * 3 + 2] = bd[b + 8]; m++; }
    mBits.count = m; mBits.visible = bitsOn && m > 0; /* v0.14: the phone governor may hide ground bits first to free a call for birds */ mBits.instanceMatrix.needsUpdate = true; mBits.instanceColor.needsUpdate = true; drawn.bits = m;
    const usedTris = drawn.tree * TT.tree + drawn.ros * TT.ros + drawn.tuft * TT.tuft + drawn.bits * BIT_T + birds.length * 5, impCap = Math.max(0, Math.min(CAP.imp, Math.max(Math.floor((TRI_BUDGET - usedTris) / IMP_T), usedTris + TRI_BUDGET * 0.25 <= TRI_BUDGET ? Math.floor(TRI_BUDGET * 0.25 / IMP_T) : 0))); // v0.14: keep a quarter of the share for the far canopy
    // far trees: octahedron impostors in the crown's size and colour
    const M = mImp.instanceMatrix.array, IC = mImp.instanceColor.array, d = L.tree.d; let n = 0;
    for (let q = drawn.tree; q < tl.length && n < impCap; q++) {
      const k = tl[q] % 1048576, b = k * 20, cW = d[b + 6], cH = d[b + 7], tH = d[b + 4];
      writeMat(M, n * 16, d[b], d[b + 1] + tH + cH * 0.45, d[b + 2], d[b + 3], cW * 0.62, (cH * 0.6 + tH * 0.3) * 1.15, cW * 0.62);
      IC[n * 3] = d[b + 8] * 0.85; IC[n * 3 + 1] = d[b + 9] * 0.85; IC[n * 3 + 2] = d[b + 10] * 0.85; n++;
    }
    mImp.count = n; mImp.visible = n > 0; mImp.instanceMatrix.needsUpdate = true; mImp.instanceColor.needsUpdate = true; drawn.imp = n;
    last = { x: cx, z: cz, yaw: Math.atan2(fx, fz), t: U.uTime.value }; dirty = false;
  }

  // ---- picking: ripe mangoes (walk under the tree) and fallen java plums (a small snack); shells go to a tally ----
  const picked = { mango: 0, javaplum: 0, shells: 0, shellKinds: {}, guava: 0, apple: 0 };
  const regrow = [], fruitRegrow = [];
  const fruitWant = { guava: true, apple: true }; // v0.12: main.js turns a kind off while the fruit pouch is full
  const nearIn = (ly, x, z, R, fn) => { const r = Math.ceil(R / BIN), bi = Math.floor(x / BIN), bj = Math.floor(z / BIN);
    for (let i = bi - r; i <= bi + r; i++) for (let j = bj - r; j <= bj + r; j++) { const lst = ly.bins.get(i * 4096 + j); if (lst) for (const k of lst) fn(k); } };
  // ---- v0.12 hog rider: brush the hog crashes through is trampled flat for a while (one refresh, no extra draw call) ----
  const trampled = new Map();
  function brushHit(x, z, r, t) {
    const out = [];
    nearIn(L.tuft, x, z, r + 1.5, (k) => { const b = k * 16, d = L.tuft.d, key = 'u' + k; if (trampled.has(key) || d[b + 4] < 0.45 || Math.hypot(d[b] - x, d[b + 2] - z) > r + d[b + 5] * 0.6 + 0.2) return;
      trampled.set(key, { d, i: [[b + 4, d[b + 4]]], at: t + 40 }); out.push({ kind: 'tuft', x: d[b], y: d[b + 1] + d[b + 4] * 0.5, z: d[b + 2], h: d[b + 4], c: { r: d[b + 8], g: d[b + 9], b: d[b + 10] } }); d[b + 4] *= 0.3; });
    nearIn(L.ros, x, z, r + 2, (k) => { const b = k * 20, d = L.ros.d, key = 'r' + k; if (trampled.has(key) || d[b + 4] + d[b + 6] > 2.6 || Math.hypot(d[b] - x, d[b + 2] - z) > r + d[b + 6] * 0.5) return;
      trampled.set(key, { d, i: [[b + 6, d[b + 6]], [b + 7, d[b + 7]]], at: t + 40 }); out.push({ kind: 'ros', x: d[b], y: d[b + 1] + d[b + 6] * 0.5, z: d[b + 2], h: d[b + 6], c: { r: d[b + 8], g: d[b + 9], b: d[b + 10] } }); d[b + 6] *= 0.35; d[b + 7] *= 0.3; });
    nearIn(L.tree, x, z, r + 3, (k) => { const b = k * 20, d = L.tree.d, key = 't' + k; if (trampled.has(key) || d[b + 4] + d[b + 7] > 3.4 || Math.hypot(d[b] - x, d[b + 2] - z) > r + d[b + 6] * 0.45) return;
      trampled.set(key, { d, i: [[b + 7, d[b + 7]], [b + 6, d[b + 6]], [b + 4, d[b + 4]]], at: t + 40 }); out.push({ kind: 'shrub', x: d[b], y: d[b + 1] + d[b + 4] + d[b + 7] * 0.5, z: d[b + 2], h: d[b + 4] + d[b + 7], c: { r: d[b + 8], g: d[b + 9], b: d[b + 10] } });
      d[b + 7] *= 0.45; d[b + 4] *= 0.6; d[b + 6] *= 1.1; });
    if (out.length) dirty = true;
    return out;
  }
  // brush the hog could crash through near a point (tests + receipts)
  function brushSpots(x, z, R) { const out = [];
    nearIn(L.tuft, x, z, R, (k) => { const b = k * 16, d = L.tuft.d; if (d[b + 4] >= 0.45 && !trampled.has('u' + k)) out.push({ kind: 'tuft', x: d[b], z: d[b + 2], h: d[b + 4], dist: Math.hypot(d[b] - x, d[b + 2] - z) }); });
    nearIn(L.ros, x, z, R, (k) => { const b = k * 20, d = L.ros.d; if (d[b + 4] + d[b + 6] <= 2.6 && !trampled.has('r' + k)) out.push({ kind: 'ros', x: d[b], z: d[b + 2], h: d[b + 6], dist: Math.hypot(d[b] - x, d[b + 2] - z) }); });
    nearIn(L.tree, x, z, R, (k) => { const b = k * 20, d = L.tree.d; if (d[b + 4] + d[b + 7] <= 3.4 && !trampled.has('t' + k)) out.push({ kind: 'shrub', x: d[b], z: d[b + 2], h: d[b + 4] + d[b + 7], dist: Math.hypot(d[b] - x, d[b + 2] - z) }); });
    return out.filter((q) => q.dist <= R).sort((a, b) => a.dist - b.dist); }
  // fruiting guava and mountain apple trees near a point (tests + receipts)
  function fruitTrees(x, z, R) { const out = []; nearIn(L.tree, x, z, R, (k) => { const b = k * 20, d = L.tree.d, sp = d[b + 18]; if ((sp === KI.guava || sp === KI.mtnapple) && d[b + 14] > 0) out.push({ kind: sp === KI.guava ? 'guava' : 'apple', x: d[b], z: d[b + 2], r: Math.max(2.0, d[b + 6] * 0.5), dist: Math.hypot(d[b] - x, d[b + 2] - z) }); });
    return out.filter((q) => q.dist <= R).sort((a, b) => a.dist - b.dist); }
  // v0.13.2: plants within R of (x, z), nearest first, for the deliberate Inspect action
  function plantsNear(x, z, R) { const out = [];
    for (const ly of [L.tree, L.ros, L.tuft]) { const ki = ly === L.tuft ? 14 : 18;
      nearIn(ly, x, z, R, (k) => { const b = k * ly.stride, d = ly.d, dist = Math.hypot(d[b] - x, d[b + 2] - z); if (dist <= R) out.push({ key: KEYS[d[b + ki]], name: SPECIES[KEYS[d[b + ki]]].name, x: d[b], y: d[b + 1], z: d[b + 2], dist }); }); }
    return out.sort((a, b) => a.dist - b.dist); }
  function tryPick(px, pz, t) {
    const out = [];
    const near = (ly, R, fn) => { const r = Math.ceil(R / BIN), bi = Math.floor(px / BIN), bj = Math.floor(pz / BIN);
      for (let i = bi - r; i <= bi + r; i++) for (let j = bj - r; j <= bj + r; j++) { const lst = ly.bins.get(i * 4096 + j); if (lst) for (const k of lst) fn(k); } };
    near(L.tree, 12, (k) => { const b = k * 20, d = L.tree.d; if (d[b + 18] !== KI.mango || !d[b + 19]) return;
      if (Math.hypot(d[b] - px, d[b + 2] - pz) < Math.max(2.6, d[b + 6] * 0.55)) { d[b + 19] = 0; const u = col(SPECIES.mango.unripe); d[b + 11] = u.r; d[b + 12] = u.g; d[b + 13] = u.b; regrow.push({ k, at: t + 120 }); picked.mango++; dirty = true; out.push({ kind: 'mango', food: 22 }); } });
    near(L.bits, 3, (k) => { const b = k * 12, d = L.bits.d; if (!d[b + 10] || d[b + 9] === 0 || d[b + 9] > 2) return;
      const r = d[b + 9] === 1 ? 1.4 : 1.1; if (Math.hypot(d[b] - px, d[b + 2] - pz) > r) return;
      d[b + 10] = 0; dirty = true;
      if (d[b + 9] === 1) { d[b + 11] = t + 180; picked.javaplum++; out.push({ kind: 'javaplum', food: 6 }); } else { d[b + 11] = 1e12; picked.shells++; let sk = 'puka', sd = 1e9; for (const sh of shellList) { const q = Math.hypot(sh.x - d[b], sh.z - d[b + 2]); if (q < sd) { sd = q; sk = sh.kind; } } out.push({ kind: 'shell', food: 0, shell: sk }); } }); // v0.13.2: the shell's kind, for the journal
    // v0.12: walk under a fruiting guava or mountain apple (ʻōhiʻa ʻai) to pick one into your pouch; it fruits again in 150 s
    nearIn(L.tree, px, pz, 8, (k) => { const b = k * 20, d = L.tree.d, sp = d[b + 18]; if ((sp !== KI.guava && sp !== KI.mtnapple) || !(d[b + 14] > 0)) return;
      const kind = sp === KI.guava ? 'guava' : 'apple'; if (!fruitWant[kind] || Math.hypot(d[b] - px, d[b + 2] - pz) > Math.max(2.0, d[b + 6] * 0.5)) return;
      fruitRegrow.push({ b, at: t + 150, fw: d[b + 14] }); d[b + 14] = 0; dirty = true; picked[kind]++; fruitWant[kind] = false; out.push({ kind, food: 4, pouch: true }); });
    for (let i = fruitRegrow.length - 1; i >= 0; i--) if (t > fruitRegrow[i].at) { L.tree.d[fruitRegrow[i].b + 14] = fruitRegrow[i].fw; fruitRegrow.splice(i, 1); dirty = true; }
    for (const [key, e] of trampled) if (t > e.at) { for (const [i, v] of e.i) e.d[i] = v; trampled.delete(key); dirty = true; }
    for (let i = regrow.length - 1; i >= 0; i--) if (t > regrow[i].at) { const b = regrow[i].k * 20, d = L.tree.d, c = col(SPECIES.mango.fruit[0]); d[b + 11] = c.r; d[b + 12] = c.g; d[b + 13] = c.b; d[b + 19] = 1; regrow.splice(i, 1); dirty = true; }
    return out;
  }
  let pickT = 0, bitRespawnT = 0;
  function update(dt, t, ppos, camera) {
    U.uTime.value = t; U.uPlayer.value.set(ppos.x, ppos.y + 1.0, ppos.z);
    const cx = camera.position.x, cz = camera.position.z; camera.getWorldDirection(fwd);
    const yaw = Math.atan2(fwd.x, fwd.z); let dy = Math.abs(yaw - last.yaw); if (dy > Math.PI) dy = 2 * Math.PI - dy;
    if (dirty || Math.hypot(cx - last.x, cz - last.z) > 3 || dy > 0.12 || t - last.t > 1.0) refresh(camera);
    // birds glide on circles along the cliffs with a slow bank
    for (let i = 0; i < birds.length; i++) { const B = birds[i]; B.a += B.w * dt;
      bpv.set(B.x + Math.cos(B.a) * B.r, B.y + Math.sin(B.a * 0.7 + i) * 3, B.z + Math.sin(B.a) * B.r);
      const hd = Math.atan2(-Math.sin(B.a) * Math.sign(B.w), Math.cos(B.a) * Math.sign(B.w));
      be.set(0, hd, -Math.sign(B.w) * 0.35, 'YXZ'); bq.setFromEuler(be); bs.setScalar(B.s); bm.compose(bpv, bq, bs); mBird.setMatrixAt(i, bm); }
    mBird.instanceMatrix.needsUpdate = true; drawn.birds = birds.length;
    pickT -= dt; let picks = [];
    if (pickT <= 0) { pickT = 0.1; picks = tryPick(ppos.x, ppos.z, t); }
    bitRespawnT -= dt; if (bitRespawnT <= 0) { bitRespawnT = 5; const d = L.bits.d; for (let k = 0; k < L.bits.n; k++) { const b = k * 12; if (!d[b + 10] && d[b + 11] < t) { d[b + 10] = 1; dirty = true; } } }
    return picks;
  }

  // ---- showcase: one of every species in a lineup (for the species receipt) ----
  let showFrom = null; // when set, only the showcase lineup is drawn
  function showcase(cx, cz, yaw) {
    showFrom = { tree: L.tree.n, ros: L.ros.n, tuft: L.tuft.n, bits: L.bits.n };
    const ht = (S) => S.arch === 'tree' ? S.tH[1] + S.cH[1] : S.arch === 'ros' ? S.tH[1] + S.bL[1] : S.h[1];
    const keys = KEYS.filter((k) => k !== 'ground').sort((a, b) => ht(SPECIES[a]) - ht(SPECIES[b])), per = 9, out = [];
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    keys.forEach((k, i) => { const row = Math.floor(i / per), c = i % per - (per - 1) / 2, sp = 4.2;
      const x = cx + fx * (5 + row * 7.5) + rx * c * 4.6, z = cz + fz * (5 + row * 7.5) + rz * c * 4.6, S = SPECIES[k];
      if (S.arch === 'tree') addTree(k, x, z, null, k === 'mango'); else if (S.arch === 'ros') addRos(k, x, z, null); else addTuft(k, x, z, null);
      out.push({ key: k, name: S.name, x, z }); });
    // the showcase adds instances, so the habitat stats keep only placed ones; drop the showcase from counts
    for (const o of out) counts[o.key]--;
    dirty = true; return out;
  }

  const stats = () => ({
    instances: { tree: L.tree.n, ros: L.ros.n, tuft: L.tuft.n, bits: L.bits.n, birds: birds.length },
    drawn: { ...drawn },
    tris: { tree: drawn.tree * tGeo.attributes.position.count / 3, ros: drawn.ros * rGeo.attributes.position.count / 3, tuft: drawn.tuft * uGeo.attributes.position.count / 3, imp: drawn.imp * IMP_T, bits: drawn.bits * BIT_T, birds: drawn.birds * 5 },
    perInstanceTris: { tree: tGeo.attributes.position.count / 3, ros: rGeo.attributes.position.count / 3, tuft: uGeo.attributes.position.count / 3, imp: IMP_T, bits: BIT_T, birds: 5 },
    caps: { ...CAP }, triBudget: TRI_BUDGET, counts: { ...counts }, byLC: JSON.parse(JSON.stringify(byLC)), landcover: !!LCD, ndvi: !!(LCD && LCD.hasNdvi), byHab: JSON.parse(JSON.stringify(byHab)), bands: bands.map(({ band, tried, placed }) => ({ band, tried, placed, ratio: tried ? placed / tried : 0 })),
    understory: { ...understory }, plumeria: plumeriaN, litter: { leaves: leafN, fruit: fallenN },
    shells: { total: shellN, kinds: { ...shellCounts }, list: shellList }, birds: birds.map((b) => b.kind), genMs: Math.round(genMs), hDry, picked: { ...picked },
  });
  // positions of placed instances of one species (for habitat tests)
  function where(key, max = 400) { const S = SPECIES[key], ly = S.arch === 'tree' ? L.tree : S.arch === 'ros' ? L.ros : L.tuft, st = ly.stride, out = [];
    for (let k = 0; k < ly.n && out.length < max; k++) if (ly.d[k * st + st - 2] === KI[key]) out.push({ x: ly.d[k * st], y: ly.d[k * st + 1], z: ly.d[k * st + 2] }); return out; }
  function corridor() { // closest trunk / crown edge to the trail centreline, over every placed tree and rosette
    let trunk = Infinity, crown = Infinity, tuft = Infinity, lowOverhang = 0;
    for (const [ly, ci] of [[L.tree, 6], [L.ros, 6]]) for (let k = 0; k < ly.n; k++) { const b = k * ly.stride, d = trailD(ly.d[b], ly.d[b + 2], 20); if (d < trunk) trunk = d; const e = d - (ly === L.tree ? ly.d[b + ci] * 0.92 : ly.d[b + ci] * 0.6); if (e < crown) crown = e; if (ly === L.tree && e < 1.6 && ly.d[b + 4] < 2.0) lowOverhang++; }
    for (let k = 0; k < L.tuft.n; k++) { const b = k * 16, d = trailD(L.tuft.d[b], L.tuft.d[b + 2], 6); if (d < tuft) tuft = d; }
    return { trunk, crown, tuft, lowOverhang };
  }
  const ripeMangoes = () => { const out = []; for (let k = 0; k < L.tree.n; k++) { const b = k * 20; if (L.tree.d[b + 18] === KI.mango && L.tree.d[b + 19]) out.push({ x: L.tree.d[b], z: L.tree.d[b + 2], r: Math.max(2.6, L.tree.d[b + 6] * 0.55) }); } return out; };
  const fallenPlums = () => { const out = []; for (let k = 0; k < L.bits.n; k++) { const b = k * 12; if (L.bits.d[b + 9] === 1 && L.bits.d[b + 10]) out.push({ x: L.bits.d[b], z: L.bits.d[b + 2] }); } return out; };
  group.userData.player = U.uPlayer.value;
  const setBirds = (v) => { birdsOn = v; mBird.visible = v && mBird.count > 0; };
  let bitsOn = true; const setBits = (v) => { bitsOn = v; mBits.visible = v && mBits.count > 0; };
  const setTriBudget = (n) => { const v = Math.min(TRI_BASE, Math.max(0, n)); if (v !== TRI_BUDGET) { TRI_BUDGET = v; dirty = true; } return TRI_BUDGET; };
  const lcAt = (x, z) => (LCD ? { code: LCD.code(x, z), group: LCD.group(x, z), ndvi: LCD.ndvi(x, z) } : null);
  // every placed plant as [x, z, speciesIndex] (receipts: top-down density map)
  const allPlants = () => { const out = []; for (const ly of [L.tree, L.ros, L.tuft]) { const ki = ly === L.tuft ? 14 : 18; for (let k = 0; k < ly.n; k++) { const b = k * ly.stride; out.push([Math.round(ly.d[b]), Math.round(ly.d[b + 2]), ly.d[b + ki]]); } } return out; };
  return { brushHit, brushSpots, fruitTrees, plantName: (k) => (SPECIES[k] ? SPECIES[k].name : k), plantsNear, birdPos: () => birds.map((B) => ({ kind: B.kind, x: B.x + Math.cos(B.a) * B.r, y: B.y + Math.sin(B.a * 0.7) * 3, z: B.z + Math.sin(B.a) * B.r })), fruitWant, get trampled() { return trampled.size; }, lcAt, allPlants, setTriBudget, setBirds, setBits, get birdsOn() { return birdsOn; }, triBase: TRI_BASE, home: HOME, species: KEYS, group, update, refresh: (cam) => refresh(cam), stats, where, corridor, grove, groveTrees, ripeMangoes, fallenPlums, showcase, habitat: (x, z) => habitat(x, z, ground(x, z), slopeAt(x, z, 3)), streamD: (x, z) => streamD(x, z, 200), slopeAt: (x, z) => slopeAt(x, z, 3), meshes: { mTree, mRos, mTuft, mImp, mBits, mBird }, U };
}
