# Nāpali · Hanakāpīʻai Valley (v0.1 prototype)

A small anime-style browser prototype: one procedurally generated ridge-and-valley on a stylized
Nāpali-like coast, with a third-person hiker and a light RPG layer (stamina, three skills, trail
markers and a ridge lookout). Everything is generated in code and shaders. There are no downloaded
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
| Look around | drag with the mouse, wheel to zoom (2.5–40 m) | drag anywhere outside the joystick |
| fps readout | F | add `?fps=1` |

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

Movement states: **Walking/Running** on gentle ground; **Climbing** when you push uphill on slopes
above 33°; **Blocked** above your climbing limit; **Sliding** above max(63°, limit + 4°) or when winded
on a climb; **Swimming** in water deeper than about 0.9 m.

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
| Falls height (visible part) | about 300 ft (about 90 m) | Hawaii Guide, "Hanakapiai Falls" |
| Trail climb out of the valley onto the ridge west of the beach | 800 ft (240 m) over 1¼ mi (2 km) | Wikipedia, "Kalalau Trail"; Hawaii DLNR State Parks, "Kalalau Trail" |
| Nāpali cliffs above the ocean | as much as 4,000 ft (1,200 m) | Wikipedia, "Nā Pali Coast State Park" |
| Valley width (ridge to ridge) | not found in a source | — |
| Beach length | not found in a source | — |

How the model compares (layout drawn at 1/5 scale and multiplied by `WORLD_SCALE = 5` in `src/world.js`):

- Ridge tops within about 250 m of the shoreline reach up to about 520 m, above the 240 m trail-climb
  minimum (the tallest is about 300× the hiker). Inland crests rise to about 850 m, under the 1,200 m real maximum.
- Valley floor: under 1 m just behind the beach, about 7 m 100 m inland, about 130–160 m at the headwall
  (real: about 232 m at the falls).
- Valley length from beach to headwall: about 1.1 km. That is **shorter than the real ~3.2 km**, compressed
  to keep the phone budget; heights and the hiker stay at real scale.
- Ridge-to-ridge spacing of 850 m and about 100 m of sand across the mouth are design values, not sourced ones.
- Tree clumps are 6–15 m across, the stream is about 5–6 m wide and about 1 m deep, and cairns are about 1.5 m tall.

To keep the phone budget at real scale, the terrain grid is warped: cells are about 7 m across around
the valley mouth and grow to about 40 m toward the far ridges and open sea, with exponential fog for distance.

## Query flags

- `?quality=low|high`: by default it picks low on touch devices, narrow screens (≤760px) or ≤4 CPU cores, and high otherwise.
  - low: 150×124 warped terrain grid, 320 tree clumps, no MSAA, devicePixelRatio capped at 1.5
  - high: 280×230 warped terrain grid, 700 tree clumps, MSAA, devicePixelRatio capped at 2
- `?fps=1`: shows the fps, draw-call and triangle readout at start
- `?seed=N`: changes the terrain seed (default 1337)
- `?reset=1`: clears saved skills and markers
- `?manual=1`: test/capture mode. There's no animation loop, and `window.__game.advance(dt, n, draw)` steps frames.

## Files

- `index.html`, `style.css`: page, HUD (stamina, skills, toast, current hint, lookout teaser), joystick and sprint button
- `src/main.js`: renderer, input, collision-aware follow camera, HUD, save/load, loop, test hooks (`window.__game`)
- `src/world.js`: metric height field, warped terrain grid, terrain cel shader, instanced tree clumps, sky gradient, anime clouds, sea shader
- `src/player.js`: stylized 1.7 m hiker (merged body + outline, arms, legs, scarf tail), movement, stamina, skills and climb/swim poses
- `src/trail.js`: reachable trail-marker planning, cairns, lookout pennant, sparkle burst
- `src/noise.js`: seeded gradient noise and fbm
- `vendor/three.module.js`, `vendor/three.core.js`: pinned Three.js 0.171.0 build (npm), plus its LICENSE
- `test.js`: headless Chrome checks (overflow at 3 viewports, HUD, console errors, walking, joystick, climb/block,
  scale, stamina, markers, save, climbing gate, swim limit, camera collision, fps, renderer.info)
- `shots.js`: QA screenshots, and `node shots.js --clip` records `shots/walk.mp4` (needs ffmpeg). `shots/before/` holds the v0 shots for comparison.

## Tests

```bash
python3 -m http.server 8737 &      # from this folder
node test.js                       # needs playwright-core and Chrome
node shots.js && node shots.js --clip
```

Defaults: `PLAYWRIGHT_CORE=/workspace/payrank-x-shots/node_modules/playwright-core`, `CHROME=/usr/bin/google-chrome`,
`BASE=http://127.0.0.1:8737/index.html`. Headless runs use SwiftShader (software WebGL), so fps there is far
below a real phone GPU. Use the draw-call and triangle counts as the phone-class proxy.
