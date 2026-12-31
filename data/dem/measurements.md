# Hanakāpīʻai Valley measurements

All measurements come from the USGS 3DEP 1 m lidar DEM (project HI_FEMAR9Kauai_2019_D19, NAVD88, published 2026-03-24) and OpenStreetMap (coastline, beach, stream, trail, falls node), unless noted. Distances are horizontal, in the NAD83 / UTM zone 4N grid. 1 m = 3.28084 ft; 1 mile = 1609.344 m.

## Coordinates used
| Point | Source | Lat | Lon |
|---|---|---|---|
| Hanakāpīʻai Beach | Wikipedia | 22.2092 | -159.598 |
| Hanakāpīʻai Beach (place node 5239076996) | OpenStreetMap | 22.2089978 | -159.5979176 |
| Hanakāpīʻai Falls (node 1275438849, height tag 91) | OpenStreetMap | 22.1855946 | -159.5949716 |
| Hanakāpīʻai Falls | Wikipedia | 22.18555556 | -159.595 |

## Beach width at the shoreline
| Definition | Width | In feet |
|---|---|---|
| OpenStreetMap shoreline along the named beach: coastline way 970083757, the stretch shared with the beach polygon (way 112440148), from node 88480061 to node 1277945315 | 314.3 m along the line (313.8 m straight chord) | 1,031 ft |
| Sand below 5 m: the alongshore stretch of the OpenStreetMap coastline where the 1 m lidar is still below 5 m elevation 30 m inland from the shoreline | 232.2 m along the line (231.9 m chord) | 762 ft |

Your Google Maps estimate was about 800 ft. The lidar sand stretch (762 ft) is close to that. The mapped OpenStreetMap beach shoreline is longer (1,031 ft) because it includes the rocky ends of the cove. Within the sand stretch, the 5 m contour is a median 71 m inland from the shoreline.

## Beach to falls
| Measure | Distance | Comparison |
|---|---|---|
| Straight line from the midpoint of the OpenStreetMap beach shoreline to the OpenStreetMap falls node | 2,661.7 m = 1.654 mi | Your estimate of about 1.6 mi is close |
| Straight line from the OpenStreetMap beach place node to the falls node | 2,608.3 m = 1.621 mi | |
| Straight line from the stream mouth (end of OpenStreetMap Hanakāpīʻai Stream) to the falls node | 2,665.9 m = 1.656 mi | |
| Hanakāpīʻai Stream length, mouth to the falls node, along the OpenStreetMap line | 2,960.3 m = 1.840 mi | |
| Hanakāpīʻai Trail (OpenStreetMap way 112440144) length | 2,701.6 m = 1.679 mi | The trail's south end is 67 m from the falls node |

## Ridge to ridge and crest heights
Method: straight transects perpendicular to the beach-to-falls line, crossing the OpenStreetMap stream. On each side, the highest elevation within 1.2 km of the stream. West and east are geographic.

| Transect | Distance inland from shoreline midpoint | Ridge to ridge | West crest | East crest |
|---|---|---|---|---|
| Mouth | 150 m | 1,446 m (4,744 ft) | 79.9 m, 246 m from the stream | 370.4 m, 1,200 m from the stream |
| Mid-valley | 1,331 m | 2,000 m (6,562 ft) | 557.5 m, 1,020 m from the stream | 626.0 m, 980 m from the stream |
| Near falls | 2,512 m (150 m downstream of the falls) | 1,948 m (6,391 ft) | 1,085.3 m, 1,062 m from the stream | 871.2 m, 886 m from the stream |

Caveats:
- At the mouth, the east-side maximum is at the 1.2 km search limit and the ground is still rising there, so the highest point on that side is farther out. The nearer high point on the east side of the mouth transect is about 226 m, about 350 m from the stream. That puts the nearer ridge-to-ridge distance at roughly 600 m, but that figure is from reading the profile, not a crest search.
- On the west side of the mouth transect, the ground drops to the ocean within 1.2 km, because the coast runs diagonally.
- All crest points above are on 1 m lidar cells.

## Falls
| Measure | Value |
|---|---|
| Valley floor / plunge pool below the falls (1 m lidar, flat pool surface) | about 189.5 m (622 ft) |
| Stream elevation just downstream of the lip area, before the steep drop | about 333 to 357 m |
| Stream elevation upstream of the gap | about 375 to 432 m |
| Drop, low end: 333 m lip to 189.5 m pool | about 144 m (471 ft) |
| Drop, from 357 m to pool | about 167 m (549 ft) |
| Drop, high end: 375 m upstream to pool | about 186 m (609 ft) |

The lidar has a gap on the stream about 35 to 55 m upstream of the OpenStreetMap falls node, so the exact lip elevation is not resolved. The drop is therefore given as a range of about 144 to 186 m. OpenStreetMap and Wikipedia give the falls as about 91 m (300 ft). The lidar drop across this face is larger than that, so the 91 m figure may refer to a different part of the falls. That is unresolved.

## Lidar gaps
In the 3,600 m × 3,600 m heightmap area, 10,093,030 cells are original 1 m lidar, 1,355,468 are inland gaps filled from the USGS 1/3 arc-second (about 10 m) DEM minus 1.24 m, and 1,511,502 are ocean filled with a synthetic ramp. See heightmap-fill-mask.png.
