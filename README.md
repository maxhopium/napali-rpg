# Nāpali · Hanakāpīʻai Valley (v0.7 prototype)

A small anime-style browser prototype: one procedurally generated ridge-and-valley on a stylized
Nāpali-like coast, with a third-person hiker, a real river (pools, cascades and a waterfall) and a
light RPG layer (stamina, three skills, trail markers and a ridge lookout), plus rope swings hanging from
banyan trees over the river pools. Everything is generated in code and shaders. There are no downloaded
models, textures, HDRIs, fonts or audio. The only library is Three.js r171 (0.171.0, MIT), vendored in
`vendor/` so it runs offline.

## Run locally

```bash
cd /workspace/napali-rpg
python3 -m http.server 8737
# open http://127.0.0.1:8737/
```

(ES modules need a server; opening index.html from file:// won't work.)

## Controls

| Action | Desktop | Touch / narrow screens |
| --- | --- | --- |
| Move | WASD or arrow keys | on-screen joystick (bottom left) |
| Sprint | hold Shift | hold the Sprint button (bottom right) |
| Look around | drag with the mouse, wheel to zoom (2.5–40 m); drag up to look up (to ~69° above horizontal) | drag anywhere outside the joystick; drag up to look up |
| Grab / let go of a rope | E (prompt "E to grab" near a launch deck) | Grab / Let go button (right side, above Sprint) |
| Pump a swing | W/S (forward/back toward the far bank) | joystick forward/back |
| Jump / Dive | Space (hold Space while letting go of a rope to dive) | Jump button (reads "Dive" near deep water or in the air; hold it while letting go) |
| Slide | C or Ctrl (again to stop) | Slide button (above Jump) |
| Mute / unmute | M | speaker button (top right) |
| fps readout | F | add `?fps=1` |

**Looking up (v0.4.1).** Dragging up past level tilts the view up to about 69° above horizontal, so you can see the
cliffs, the banyan canopy and the sky. While you look up, the camera drops in low and close behind the hiker (1–2.5 m),
and the usual camera collision and ground clamp still keep it out of the terrain.

## Movement and combos (v0.4)

- **Swing momentum.** Letting go of a rope keeps all of its speed. Landing while holding a direction turns that speed into a
  run burst (no stamina cost while it lasts). With no input you skid it out. Letting go over deep water while holding
  Jump/Dive makes it a dive instead of a flop.
- **Grass slides.** C / Slide on grassy slopes of 12–40° (or on gentler 6°+ downhill grass if you're already running at
  3.5 m/s or more). The slide speeds up with the slope (gravity along the slope, low grass friction, a little drag, max
  14 m/s). You can steer it with left and right. It ends by itself once the ground flattens, or with a jump. Flat ground
  refuses a slide.
- **Dives.** Space / Dive at the edge of deep water (1.1 m or more within a few metres) arcs you in past the shallow lip,
  throws a big splash and hands off to swimming. Jumping while sliding toward deep water turns into a dive. Space in
  mid-air tucks into a dive. Shallow water refuses the dive and you stumble instead ("Too shallow to dive!").
- **Missed swings** are meant to be funny, not a punishment: you get a cartoon flail, a big splash, a cheeky toast
  ("Ploop!", "10/10 splash", …) and +2 Swimming XP for style.
- **Combo.** These moves chain into a combo if each comes within 1.5 s of the last: rope release, far-bank landing,
  slide (6 m or more), slide jump, dive, and trail marker. The window pauses while you're mid-move or still moving at
  2.9 m/s or more, so you can carry a combo across a run. From ×2 a badge pops up top right (count plus "XP ×1.1" …),
  and XP earned during the combo is multiplied by 1 + 0.1 per extra move, capped at ×1.5. Stand still and the combo
  fades out with a soft "combo lost". The badge stays inside the safe area (env(safe-area-inset-*) plus 16 px), and its
  pop animation only grows inward.
- **Juice.** You get squash and stretch on landings and jumps, pooled dust and splash particles (one draw call per
  system, hidden when empty), and an FOV punch with a little shake on hard landings and dives. There are WebAudio
  sounds made entirely in code (no audio files): a whoosh on swing release and jumps, a thud on landing, a splash,
  a "ploop" on a miss, a slide scrape that follows your speed, and a combo tick that rises in pitch with the count.
  Audio only starts after the first key press or tap, so there's no autoplay warning. M or the speaker button mutes
  it, and the setting is saved.

## Stamina and skills

**Stamina** (green bar, top left) drains while you sprint (16/s), climb (13/s, less at higher Climbing
levels) or swim (6/s), and refills while you walk (11/s) or stand still (22/s). When it hits 0 you are
*winded* until it is back to 30: sprinting stops, a climb turns into a slide back down the face, and in
the sea the current pushes you slowly toward shore.

**Skills.** Hiking, Climbing and Swimming each have their own XP and level (shown compactly under the
stamina bar; the active one is bold). Walking earns Hiking XP (0.5/m), climbing earns Climbing XP
(1.5/m), swimming earns Swimming XP (0.5/m). Level n needs 40×n XP. A short toast announces each
level-up. Progress (skills and collected markers) is saved in localStorage (`napali-rpg:v1:<seed>`);
add `?reset=1` to start fresh.

- **Climbing level** raises the steepest face you can climb: 56° at Lv 1, +2.5° per level, up to 66° (Lv 5),
  and cuts climbing stamina drain by 10% per level (down to half).
- **Swimming level** raises how far from shore you can swim: 40 m at Lv 1, +20 m per level, up to 140 m.
  Past that the current turns you back and a soft "The current is too strong" hint appears. Drifting on
  the current earns no XP.

**Trail markers.** Five stone cairns sit along the valley floor between the beach and the upper valley,
plus one ridge-top lookout with a red pennant. Walk up to one for a sparkle and Hiking XP (cairn +25,
lookout +40), once each; collected cairns turn gold. At the lookout you see:
"Kalalau Valley — locked (Hiking Lv 3)". Placement is procedural: a flood fill from the spawn over a
4 m grid keeps every marker reachable at Climbing Lv 1.

## River, pools and waterfalls

The river is real water now, not paint on the ground. It runs from a waterfall at the valley head
down a carved channel to the beach and into the sea.

- **Water surface.** A ribbon mesh follows the channel, cel-shaded like the sea: it shows the pale bed through very
  shallow water and turns teal, then deep blue-green, as the water deepens. It has flow streaks that scroll downstream (faster on
  cascades), fine silver glints, and foam at the edges, around boulders and in rings on the plunge pool. The terrain
  under it is carved into a ~12 m wide, ~0.75 m deep channel, with pebble banks shaded per pixel from the river
  centreline and water level, which removes the old ~7 m colour smear.
- **Depth-based play.** The hiker's water depth is the real surface height minus the bed under their feet.
  Between 0.15 m and 0.9 m deep they **wade**: up to 60% slower, no sprinting, splash ripples at the legs.
  Deeper than 0.9 m (about waist height) they **swim**: same state, stamina drain and Swimming XP as the
  sea. A downstream current pushes you along: 0.45 m/s in the channel, 1 m/s in the riffle below each cascade
  and 0.12 m/s in the pools, at full strength once you float. The sea swim range limit applies only to the sea.
- **Pools and falls.** Three swimmable pools (2.3–3.4 m deep) and two smaller basins step down the valley.
  Each step has a cascade 1.5–3 m high, with boulders and spray. The plunge pool sits at the foot of a tall cliff, with a
  cel-shaded falling sheet (scrolling streaks, ragged edges, white spray at the foot), painted mist billboards and a
  foam ring. Hanakāpīʻai Falls is about 300 ft (91 m) high (Wikipedia, "Hanakāpīʻai Falls", looked up
  Dec 30, 2026), so the falls are full height. Only the valley *length* is compressed (see below), so the falls
  stand about 1.1 km up-valley from the beach instead of about 3.2 km.

Movement states: **Walking/Running** on gentle ground; **Wading** in shallow water; **Climbing** when you push uphill on slopes
above 33°; **Blocked** above your climbing limit; **Sliding** above max(63°, limit + 4°) or when winded
on a climb; **Swimming** in water deeper than about 0.9 m.

## Rope swings and banyans

Three rope swings cross the river at the three deepest pools (z ≈ −160, −470 and −660 m; the −660 basin was
widened from r 6 to r 9 m and deepened to 2.2 m so it works as a swimming hole). Each hangs from a big banyan
on one bank, with a plank launch deck, ladder and tie-off post. Bank to bank is 21–22 m; the pool under the rope
is 2.4–2.7 m deep.

- **Grab.** Walk up to the deck's ladder side: "E to grab" (desktop) or a **Grab** button (touch, 84 px, right
  side above Sprint, clear of the joystick). The hiker hops onto the deck edge with a small run-up (3 m/s) and
  hangs from the rope's knot, arms up, body lined up with the rope.
- **Swing.** A real pendulum: 12 m rope from the limb, g = 9.8 m/s², light air drag (2%/s), integrated at 4
  sub-steps per frame. From the ~49° launch angle the arc peaks around 50° on the far side (period ≈ 7.3 s).
  Pushing forward/back in step with the swing pumps it higher (up to ~72°, where the rope goes slack).
- **Let go.** Same key/button. The hiker leaves with the rope's velocity (plus a 1 m/s push-off) and flies as
  a projectile. Land on dry ground on the far bank for **+12 Climbing XP** ("Rope swing!" toast, saved). Let go
  too early and you splash into the pool and the normal swim takes over; land back on the near side or in the
  shallows and nothing happens. The free rope swings on, settles and is pulled back to its deck post.
- **Why Climbing, not a new Agility skill:** rope work is grip and upper-body strength, which is what Climbing
  already stands for (its level raises your grip angle). It keeps the 390 px HUD at three compact rows and the
  save format unchanged. An Agility skill can be split out later if more moves (jumps, balance beams) arrive.

**Banyans.** Seven procedural cel-shaded banyans: the three swing trees plus four smaller ones scattered on the
valley floor about 30 m from the river (z ≈ −55, −330, −560, −770). Each is built in `src/banyan.js` from a fused trunk
of pale grey-white columns with dark furrow streaks and buttress flares, gnarled pale limbs with knuckles, thin
hanging aerial roots (some reach the ground and thicken into prop-root pillars), heart-shaped pothos-style
vine leaves weaving up the lower trunk, and a broad, flattened, gappy canopy with pale yellow-green sun-glow caps.
Each swing tree has one long, near-horizontal limb that runs straight over the rope; the rope is thick and tan,
with a lashing round the limb, a stopper knot and a frayed tassel. Roots are kept out of the swing path, the deck
and the grab spot. Trunks and prop pillars are solid.

Budget: all banyans, decks and ropes are **one merged vertex-coloured toon mesh plus one ink-outline hull (2 draw
calls total)**. The ropes live in that same mesh, so only their few vertices are rewritten each frame. LOD by
quality: at low the scattered trees use fewer columns, limbs, canopy blobs and roots, with no vines, knuckles,
glow caps or mid-limb blobs. To pay for the banyans, the low-quality forest goes from 300 to 222 instanced
clumps. Measured at 390×844 low (SwiftShader): the walking view is 26 calls and 82.2k tris (v0.2: 26 and
94.7k). Standing at a swing deck looking across is 31 calls and 96.0k tris, against 29 calls and 82.3k for the
same view with the swing geometry hidden.

## Real-world scale

World units are metres. The hiker is 1.7 m tall; the follow camera sits about 5 m behind and about 2 m up
(zoom out to 40 m). Speeds are real: walk 1.4 m/s, sprint 3.8 m/s, swim 0.9 m/s, climbing roughly
0.6–0.9 m/s. Because real speeds make the valley slow to cross, you spawn on the lower valley floor about
100 m from the beach, with the sea in view.

Reference numbers (looked up Dec 30, 2026):

| Fact | Real value | Source |
| --- | --- | --- |
| Beach to Hanakāpīʻai Falls (valley length, at least) | about 2 mi (3.2 km) | Wikipedia, "Hanakāpīʻai Beach" |
| Elevation gain, beach to the falls (floor at the back of the valley) | 760 ft (about 232 m) | Hawaii Guide, "Hanakapiai Falls" |
| Falls height | about 300 ft (91 m) | Wikipedia, "Hanakāpīʻai Falls"; Hawaii Guide gives about 300 ft visible |
| Trail climb out of the valley onto the ridge west of the beach | 800 ft (240 m) over 1¼ mi (2 km) | Wikipedia, "Kalalau Trail"; Hawaii DLNR State Parks, "Kalalau Trail" |
| Nāpali cliffs above the ocean | as much as 4,000 ft (1,200 m) | Wikipedia, "Nā Pali Coast State Park" |
| Valley width (ridge to ridge) | not found in a source | — |
| Beach length | not found in a source | — |

How the model compares (layout drawn at 1/5 scale and multiplied by `WORLD_SCALE = 5` in `src/world.js`):

- Ridge tops within about 250 m of the shoreline reach up to about 520 m, above the 240 m trail-climb
  minimum (the tallest is about 300× the hiker). Inland crests rise to about 850 m, under the 1,200 m real maximum.
- Valley floor: under 1 m just behind the beach, about 7 m 100 m inland, about 115 m at the plunge pool, with a
  tall cliff behind it (real: about 232 m of trail climb from the beach to the falls).
- Valley length from beach to headwall: about 1.1 km. That is **shorter than the real ~3.2 km**, compressed
  to keep the phone budget; heights and the hiker stay at real scale.
- Ridge-to-ridge spacing of 850 m and about 100 m of sand across the mouth are design values, not sourced ones.
- Tree clumps are 6–15 m across, cairns are about 1.5 m tall, the river channel is about 12 m wide and 0.75 m deep,
  and the pools are 20–30 m across. Real channel and pool sizes weren't found in a source, so these are design values.

To keep the phone budget at real scale, the terrain grid is warped. Cells are about 5–6 m across the valley floor
and about 12 m along it, from the falls to the beach. They grow to about 20–50 m toward the far ridges and open
sea, and exponential fog handles the distance.

## Query flags

- `?quality=low|high`: by default it picks low on touch devices, narrow screens (≤760px) or ≤4 CPU cores, and high otherwise.
  - low: 150×124 warped terrain grid, 222 tree clumps + 7 low-LOD banyans, 4 m river ribbon rows, no MSAA, devicePixelRatio capped at 1.5
  - high: 280×230 warped terrain grid, 700 tree clumps + 7 full-detail banyans, 2.5 m river ribbon rows, MSAA, devicePixelRatio capped at 2
- `?fps=1`: shows the fps, draw-call and triangle readout at start
- `?seed=N`: changes the terrain seed (default 1337)
- `?reset=1`: clears saved skills and markers
- `?manual=1`: test/capture mode. There's no animation loop, and `window.__game.advance(dt, n, draw)` steps frames.

## Files

- `index.html`, `style.css`: page, HUD (stamina, skills, toast, current hint, lookout teaser), joystick and sprint button
- `src/main.js`: renderer, input, collision-aware follow camera, HUD, save/load, loop, test hooks (`window.__game`)
- `src/world.js`: metric height field, warped terrain grid, terrain cel shader, instanced tree clumps (procedural mode), sky gradient, anime clouds, sea shader
- `src/jungle.js`: v0.8 dense jungle: lidar-habitat placement, 45 plant types in 6 instanced draws, view-cone culling and impostors, mango and java plum pickups, beach shells, seabirds
- `src/player.js`: movement, stamina, skills and the base climb/swim/wade poses (the v0.2–v0.5 capsule hiker builder was removed in v0.6)
- `src/hero.js`: the v0.6 hero (skinned mesh + ink hull) and his procedural animation layer
- `src/dog.js`: the dog sidekick and the instanced roosters
- `src/loop.js`: the v0.7 gameplay loop: checkpoints, timed runs, pickups, stars, camp + gear, unlocks, daily run, versioned save
- `src/loopui.js`: run timer, pickup pop, amulet counter, results card, camp menu, daily share + copy button (plain DOM)
- `src/amulet.js`: the amulet brooch built in code (instanced, cel-shaded) and its inline-SVG HUD icon
- `src/rig.js`: primitives → one skinned vertex-coloured mesh, outline hulls, spring bones
- `src/river.js`: river water ribbon shader, falls and cascades, mist billboards, splash ripples, and the depth/current query
- `src/trail.js`: reachable trail-marker planning, cairns, lookout pennant, sparkle burst
- `src/swing.js`: rope-swing sites, launch decks, rope mesh (knot + tassel), pendulum / projectile / landing logic, swing pose
- `src/moves.js`: jumps, grass slides, dives, stumbles (own the hiker while active, like the swing)
- `src/combo.js`: combo window, count and XP multiplier
- `src/fx.js`: pooled point-particle systems, squash & stretch, camera FOV kick/shake
- `src/audio.js`: lazy WebAudio synth (noise/oscillator sound effects), mute saved in localStorage
- `src/banyan.js`: procedural banyan generator (trunk columns, limbs, aerial and prop roots, heart-leaf vines, canopy), emitted as merge-ready parts
- `src/noise.js`: seeded gradient noise and fbm
- `vendor/three.module.js`, `vendor/three.core.js`: pinned Three.js 0.171.0 build (npm), plus its LICENSE
- `test.js`: headless Chrome checks (overflow at 3 viewports, HUD, console errors, walking, joystick, climb/block,
  scale, stamina, markers, save, climbing gate, swim limit, camera collision, river wading, pool swimming,
  current, waterfall and plunge pool, rope swings (layout, banyans, prompt, grab, pendulum energy, release, far-bank
  landing + XP, early release into the pool, pumping, touch Grab/Let go), v0.4 moves (swing momentum carry, skid,
  grass slide speed-up/steer/end, slide jump, deep dive -> swimming, shallow refusal, dive-held release, missed-swing splash,
  combo chain + idle reset, WebAudio unlock + mute, touch Jump/Dive/Slide at 390, combo badge safe-area margin at 3
  viewports), fps, renderer.info incl. the swing view and live particles)
- `shots.js`: QA screenshots, and `node shots.js --clip` records `shots/walk.mp4` (needs ffmpeg). `node shots.js --rope` saves
  `shots/rope-swing-1280.png`, `shots/rope-swing-390.png` and `shots/banyan-1280.png`; `node shots.js --rope-clip` records `shots/rope-swing.mp4`. `node shots.js --combo` saves `shots/combo-1280.png` and `shots/combo-390.png`; `node shots.js --combo-clip` records `shots/combo-run.mp4`. `shots/before/` holds the v0 shots for comparison.

## Tests

```bash
python3 -m http.server 8737 &      # from this folder
node test.js                       # needs playwright-core and Chrome
node shots.js && node shots.js --clip && node shots.js --rope && node shots.js --rope-clip
```

Defaults: `PLAYWRIGHT_CORE=/workspace/payrank-x-shots/node_modules/playwright-core`, `CHROME=/usr/bin/google-chrome`,
`BASE=http://127.0.0.1:8737/index.html`. Headless runs use SwiftShader (software WebGL), so fps there is far
below a real phone GPU. Use the draw-call and triangle counts as the phone-class proxy.


## v0.5: the real Hanakāpīʻai valley, 1:1 from lidar (default)

The game now loads the real valley by default: a 3.6 × 3.6 km heightmap from the USGS 3DEP 1 m lidar DEM
(Kauaʻi 2019, NAVD88), with the coastline, beach, stream, trails, falls and crossings from OpenStreetMap.
`?terrain=procedural` brings back the hand-built v0.4 valley (all the v0.2–v0.4 tests run on it).

**Falls height.** Wikipedia and the OSM `height` tag say 91 m. The lidar shows a 144–186 m drop at the OSM falls node,
so the game trusts the terrain: the falls sit at the OSM node, the plunge pool at the lidar pool level (~189.5 m), and the
drop is sized from the terrain (lip ~334 m, drop ~145 m in game).

### Data format (`data/dem/`)
| File | What |
|---|---|
| `heightmap.json` | grid size, metres per pixel, extent, NW corner (UTM 4N E436700 N2456500), height decoding |
| `heightmap-16bit.png` | 3600 × 3600, 1 m/px, 16-bit grayscale (12.4 MB), used on `quality=high` |
| `heightmap-16bit-1024.png` / `-512.png` | downsampled 3.52 m/px and 7.03 m/px versions; 1024 is the phone default |
| `heightmap-fill-mask.png` | where lidar gaps were filled (from the USGS 1/3 arc-second DEM) and the synthetic ocean ramp |
| `features.json` | coastline, beach polygon, stream, trails, falls node, ford / stepping-stone nodes, in local metres |
| `measurements.md` | the reference measurements the tests check against |

Height in metres = pixel value × 0.02 − 40 (sea level 0). World frame = local frame: x east and z south from the NW
corner, y up; pixel (row r, col c) has its centre at ((c + 0.5)·mpp, (r + 0.5)·mpp). PNGs are decoded in the browser
(`src/png16.js`: chunk parse, `DecompressionStream('deflate')`, row filters 0–4, 16-bit big-endian).
URL flags: `?dem=full|1024|512` picks a file, `?demdir=` points at another folder with the same files.

**Dropping in another valley:** export the same five files (16-bit PNG with the same decoding, `heightmap.json` with
the grid and mpp, `features.json` with the same keys in local metres) into a folder and open `?demdir=that/folder/`.

### How it is built (`src/dem.js`)
- Physics lattice: 2 m on high, the map pixel on low. `ground()` interpolates on the same triangles the nearest LOD draws.
- Stream: OSM line snapped to the lidar thalweg, monotone water level, 9 m wide channel carved in; pools every
  150–260 m on flat reaches (kept clear of the trail) and a plunge pool at the falls.
- Trail bench: the 1–3.5 m lattice blurs switchbacks into steep faces, so a ~4.5 m tread is cut along each trail at a
  smoothed profile. Stream crossings are shallow fords with boulder-hop lines.
- Terrain: quadtree LOD in one pooled buffer (one draw call), streamed around the hiker every 12 m, skirts sized to the
  largest LOD step on each edge so there are no cracks.
- Trail content, about every 40–50 m: rope swings on real pools (4 high / 3 phone), pools, boulder hops and fords,
  slide slopes, cairns, the fishing-pole uncle and the potluck aunty (idle figures, no dialogue), a falls viewpoint.

`node shots.js --dem` saves `shots/topo-compare.png`, `shots/beach-390.png` and `shots/falls-far.png`.

## v0.6: the hero and his dog

**The hero.** A stylized cel-shaded teen, 1.70 m: a big, messy, shoulder-length mop of brown curls (about 50 curl
lumps on 7 spring bones, so it bounces), a white tee under an oversized, unzipped olive bomber (ribbed collar, cuffs
and waistband; the hem and sleeve cuffs are spring bones that flap and lag), loose black cargo pants with side pockets,
and bare feet. Everything is built from code primitives into **one skinned mesh + one ink hull = 2 draw calls**
(29 bones). The old capsule hiker, scarf and backpack are gone.

**Animation** (`src/hero.js`, layered sines + springs on a small skeleton: hips, spine, chest, neck, head, upper/lower
arms, hands, upper/lower legs, feet):
- Idle: wide flat-footed stance, soft knees, slumped shoulders, loose hanging arms, a weight shift every ~2.6 s,
  breathing bob, slow head tilt. Every 8–15 s: the right hand pushes the curls back (~1 s, head dips to meet it, then
  tips back and right; the curls bounce).
- Walk: 0.6 s steps (1.2 s cycle at 1.4 m/s, scaled to speed), springy bounce, heel-to-toe, shoulder sway,
  loose pendulum arms with lagging sleeves. Run: 0.25 s steps at sprint speed, on the balls of the feet with the knees
  never straight, low fast elbow pumps at ~90° with floppy hands, forward pitch.
- Jump: deep knee load, arms back, push off the balls of the feet, arms drag down in flight, sink + head dip on landing.
- Crouch (before a slide or dive): 0.5 s bobbing half-squat dropping ~13% of height, torso lean, heels up, arms bowed.
- Emotes: goofy forearm-roll dance at combo ×3 and on swing landings / combo landings; arms-wide "ta-da" at combo ×5,
  ×10… and the first time you reach the falls viewpoint. Emotes never block input: any movement cancels them.
- Climb, swim, wade, slide, dive and rope swing keep their old poses, with the floppy layer on top (soft elbows and
  knees, springy hair, sleeves and hem).
- The legacy limb names in the older pose code (`armL`/`legL`) drive the hero's right-side (−x) bones.

**The dog.** A small, short-legged tan-and-white dog (white chest, paws, blaze and tail tip, perky ears), one skinned
mesh with its outline baked in as an inverted hull (1 draw call). It trots 2–4 m behind, gallops to catch up, teleports
beside you if it ends up more than 40 m away or stuck, sniffs around while you stand still, waits at the deck while you
swing, and paddles across water. **Roosters** stand along the trail (5 on phones, 7 on desktop, one instanced mesh,
only the ones within 70 m drawn); the dog barks at one that's close (WebAudio bark + a "Woof!" bubble) and it flutters off.

**Budget.** Hero 2 calls (≈6.6k tris incl. outline on low), dog 1 call (≈2.1k), roosters 1 call (≈840 tris each).
To pay for them on phones the low-quality tree count went from 222 to 185 (procedural) and from 150 to 118 (real valley).

`node shots.js --hero stills|turntable|anims|dog` saves `shots/hero-1280.png`, `shots/hero-390.png`,
`shots/hero-turntable.mp4`, `shots/hero-anims.mp4` and `shots/dog-follow.mp4`.

## v0.8: dense jungle

The valley floor is now jungle. `src/jungle.js` replaces the old forest clumps on the real valley. It plants about 12.7k trees, 5.8k rosettes and 18k tufts, all placed from the lidar ground's elevation and slope. Planting is dense on the floor and gentle slopes and sparse on cliffs: 71% of sample points are planted under 15°, 65% at 15–25°, 31% at 25–40° and 9% above 40°.

- **45 plant types** in 6 habitats: beach, stream bank, valley floor, wet slope, dry ridge (above 170 m) and cliff (above 42°). Java plum is the most common tree on the floor, and mangoes are everywhere. Kukui is pale silver-green; guava, strawberry guava and mountain apple grow on the floor. Lama has dark trunks, glossy leaves and orange-red fruit. Koa (broad and flat) and ʻōhiʻa lehua (red pom-pom blossoms) grow on the ridges. Hāpuʻu tree ferns and uluhe fern thickets cover the wet slopes, and kī stands in clusters. Bamboo, hau, māmaki, banana, kalo and gingers line the stream. Pili grass grows on the dry ridges. Sisal, the giant century plant, has a few blooming candelabra stalks and a few dried ones. Hala, niu, naupaka, ʻilima, ʻākulikuli and pōhuehue grow at the beach, and there are more besides. Each instance varies in scale, hue and silhouette. The full list with sources is in `docs/plants.md`.
- **Food:** walk under a ripe mango (orange fruit clusters) for +22 stamina. The tree then goes green for 2 minutes. Fallen java plums under the purple-stained trees are a +6 snack.
- **Beach shells:** cowries, cones, puka, small conchs and rare sunrise shells sit at the wet line and the drift line. Walk over one to add it to a session tally.
- **Seabirds:** koaʻe kea (white, with long tail streamers) and ʻiwa (black frigatebirds) circle the cliffs.
- **Clear corridor:** trunks stay at least 4.6 m from the trail centreline and tufts at least 2.2 m, and no low crown hangs over the tread. Stream crossings, pools, swing sites and activities are kept clear. Plants have no collision, so the hero and dog never get stuck, and the camera cutaway hides any plant between the camera and the hero.
- **Cost:** 6 draw calls in total, one per archetype: trees, rosettes, tufts, far octahedron impostors, ground bits and birds. Every refresh (moving 3 m, turning, or once a second) picks the nearest plants in the view cone on the CPU. On phones (low), the jungle shares an 18.5k-triangle budget, which is what the old clumps cost, and impostors get whatever is left. High allows 60k.

| 390 low (calls/tris) | beach | trail middle | falls |
|---|---|---|---|
| v0.7.2 | 25 / 92,826 | 25 / 96,890 | 21 / 83,770 |
| v0.8 | 29 / 92,102 | 29 / 95,977 | 24 / 66,913 |

Plant and animal lists with sources: `docs/plants.md` (the 478-taxon Hono O Nā Pali NAR checklist plus coast and trail plants) and `docs/fauna.md` (animals are not built yet; the seabirds and shells are previews).

Receipts: `shots/jungle-before-*.png` and `shots/jungle-after-*.png` (beach, trail middle, mango grove, valley look-up; 390 and 1280), `shots/jungle-compare-*.png`, `shots/jungle-species-1280.png` and `shots/jungle.mp4`. Render them with `node shots-jungle.js before|after|compare|species|clip`.

## v0.7.1: loop fixes

- Fair times: each stretch has three invisible midpoint markers that must be passed in order, and a time faster than the stretch length ÷ 6.5 m/s (sprint plus margin) is rejected. A rejected run keeps what you found but records no best, with a gentle "missed a checkpoint" note. Saves move to v2, and any stored best or daily time that no real run could set is cleared on load.
- A clear route at every crossing: where the trail runs through the stream bed, a 2.4 m wadeable tread is lifted out of the deep holes. The test suite walks the whole trail from the beach to the falls on foot, through all 8 crossings, with no teleport.
- At narrow widths the HUD steps aside while the results card is open.
- The amulet's silver flower has five round petals around a gold centre.

## v0.7: the gameplay loop

One session is one stretch of the real trail (about 2–5 minutes), and it leaves a reason to come back.

1. **Run.** Six checkpoints sit at the trail features nearest their names: Beach, Valley trail, Stream crossing, Swing grove, Mid-valley lookout and Falls. That makes five timed stretches. "Valley trail" splits the 1.27 km first climb so it isn't a 10-minute slog. Cross a start gate and the timer starts; reach the next gate and the run is banked. A small HUD pill shows the stretch, the timer and the combo.
2. **Collect.** Amulets (the currency) are scattered along the line. River stones and kukui nuts are crafting extras, shells sit on the beach sand, and mountain apples and guava refill stamina (+25 / +20). Everything on a stretch respawns when a run starts there. Rare amulets are worth 5 and sit in hard spots: behind the falls, at the far end of a swing arc, and one per stretch about 14 m off the line, up the bank.
3. **Bank.** The results card shows time, best combo, finds and 1–3 stars. You get 1★ for finishing, 2★ inside 130% of par, and 3★ inside par with a ×3 combo (par = length / 2.4 m/s + 6 s). Fail-soft: an uncontrolled drop of 4 m or more (a gully tumble) only ends the combo. The timer, the items and the run all keep going.
4. **Spend.** At the beach camp (the ⛺ button or the B key appears within 10 m), the upgrade ladder is Tarp (5 amulets), Shack (12 + 4 stones), Lanai (22 + 6 kukui) and Valley estate (40 + 6 shells). Each one is a visible code-built model. Gear takes effect immediately:
   - Better slippers (4 amulets): 130 max stamina and 25% less drain, and the stamina bar gets longer.
   - Rope coil (5 + 2 stones): rope grab reach goes from 3.2 to 5.2 m.
   - Dive mask (6 + 2 shells): swimming is 1.6× faster.
5. **Unlock.** Stretch n needs stretch n−1 banked plus 0 / 1 / 3★ + tarp / 5★ + tarp / 8★ + shack in total, and the falls stretch comes last. Past the falls, a red sign marks Hanakoa as locked, for later.
6. **Daily Nāpali Run.** One stretch and one modifier per day, seeded by the Hawaiʻi date (FNV-1a hash): rope swings only, no sprint, or collect 10 guava (12 extra guava spawn for it). The finish card shows a Wordle-style emoji result with no links, plus a "Copy result" button.
7. **Save.** `localStorage['napali-rpg:loop']` holds `{ v: 1, items, camp, gear, best, daily, runs }`, and `migrate()` upgrades older shapes. `?reset=1` clears it.

There are no energy timers, loot boxes, pay-to-skip, streak punishments or nag notifications.

**The amulet** (`src/amulet.js`) is a little riveted robot-bird brooch made of flat code-built plates. It has a hammered brass trapezoid body, a tilted copper cap, two mismatched gem eyes in bezels (cream speckled and tiger's-eye on the common one, jade and ruby on the rare one, which also has a gold wing), a bent copper arm, a silver five-petal flower, skinny copper legs, a big swept wing and rivet dots. That comes to 416 triangles per brooch. All amulets are 2 draw calls (common and rare instanced meshes): they spin slowly, glint (an instance-colour flash) and pop with a scale burst, a WebAudio chime and a counter bump when collected. The HUD counter uses the same brooch drawn as inline SVG.

**Cost:** the loop adds 5 draw calls (gates + Hanakoa sign, raw pickups, common amulets, rare amulets, camp). Amulets and pickups are only drawn within 45 m on low and 80 m on high.

Receipts: `shots/loop.mp4`, `shots/loop-card-390.png`, `shots/camp-390.png`, `shots/daily-share-390.png`, `shots/amulet-1280.png`. Render them with `node shots-loop.js amulet|stills|clip`.
