// v0.15 zone manifest: every playable area, keyed by zone id, with its heightmap and UTM 4N bounds.
// Only the valley exists today. New areas add an entry here (and their own heightmap folder); nothing
// else in the save or the coordinate code needs to change.
import { CRS } from './island.js';

export const START_ZONE = 'hanakapiai';
export const ZONES = {
  hanakapiai: {
    id: 'hanakapiai',
    name: 'Hanakāpīʻai Valley',
    crs: CRS,
    nw: { easting: 436700, northing: 2456500 },
    size: 3600, // metres, square
    bounds: { west: 436700, east: 440300, north: 2456500, south: 2452900 },
    heightmap: 'data/dem/heightmap-16bit.png',
    heightmaps: { 1024: 'data/dem/heightmap-16bit-1024.png', 512: 'data/dem/heightmap-16bit-512.png' },
    meta: 'data/dem/heightmap.json',
  },
};
export const zoneById = (id) => ZONES[id] || ZONES[START_ZONE];
