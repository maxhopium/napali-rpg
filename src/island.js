// v0.15 island coordinates: ONE convention for every zone, now and for later island areas.
// CRS: NAD83 / UTM zone 4N (EPSG:26904), metres. A zone's heightmap is a square grid whose row 0 is its
// north edge and column 0 its west edge. Game space: x = metres east of the zone's NW corner,
// z = metres south of the zone's NW corner, y = metres up (NAVD88). So:
//   easting  = nw.easting  + x
//   northing = nw.northing - z
// World-space origin rebasing (for float precision far from the valley) will live here too: each zone
// keeps its own local origin (its NW corner), and island positions travel as UTM easting/northing.

export const CRS = 'NAD83 / UTM zone 4N (EPSG:26904)';

export function gameToUtm(zone, x, z) { return { easting: zone.nw.easting + x, northing: zone.nw.northing - z }; }
export function utmToGame(zone, easting, northing) { return { x: easting - zone.nw.easting, z: zone.nw.northing - northing }; }
// island position of a game point, as plain numbers (saved state, zone lookups)
export function islandPos(zone, x, z) { const u = gameToUtm(zone, x, z); return { e: +u.easting.toFixed(2), n: +u.northing.toFixed(2) }; }
export function zoneContainsUtm(zone, easting, northing) {
  const b = zone.bounds; return easting >= b.west && easting < b.east && northing <= b.north && northing > b.south;
}
