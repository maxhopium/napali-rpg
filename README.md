# Nāpali · Hanakāpīʻai Valley (v0 prototype)

A small anime-style browser prototype: one procedurally generated ridge-and-valley on a stylized
Nāpali-like coast, with a third-person hiker. Everything is generated in code and shaders. There are
no downloaded models, textures, HDRIs, fonts or audio. The only library is Three.js r171 (0.171.0, MIT),
vendored in `vendor/` so it runs offline.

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
| Sprint | hold Shift | n/a |
| Look around | drag with the mouse, wheel to zoom | drag anywhere outside the joystick |
| fps readout | F | add `?fps=1` |

Movement states: **Walking/Running** on gentle ground; **Climbing** (slower) when you push uphill on
slopes above 33°; **Blocked** above 56° (the uphill part of your input is removed so you slide along the
face); **Sliding** above 63°; **Swimming** in water deeper than about 0.9 m. Walking earns Hiking XP,
climbing earns Climbing XP and swimming earns Swimming XP. The HUD line shows whichever skill is active.

## Query flags

- `?quality=low|high`: by default it picks low on touch devices, narrow screens (≤760px) or ≤4 CPU cores, and high otherwise.
  - low: 150×124 terrain grid, 340 tree clumps, no MSAA, devicePixelRatio capped at 1.5
  - high: 280×230 terrain grid, 700 tree clumps, MSAA, devicePixelRatio capped at 2
- `?fps=1`: shows the fps, draw-call and triangle readout at start
- `?seed=N`: changes the terrain seed (default 1337)
- `?manual=1`: test/capture mode. There's no animation loop, and `window.__game.advance(dt, n)` steps frames.

## Files

- `index.html`, `style.css`: page, HUD and joystick
- `src/main.js`: renderer, input, follow camera, HUD, loop, test hooks (`window.__game`)
- `src/world.js`: height field, terrain cel shader, instanced tree clumps, sky gradient, anime clouds, sea shader
- `src/player.js`: stylized hiker (capsule body, head, hair, scarf, backpack, inverted-hull outline) and movement/slope logic
- `src/noise.js`: seeded gradient noise and fbm
- `vendor/three.module.js`, `vendor/three.core.js`: pinned Three.js 0.171.0 build (npm), plus its LICENSE
- `test.js`: headless Chrome checks (overflow at 3 viewports, console errors, W walk, joystick drag, climb/block, fps, renderer.info)
- `shots.js`: QA screenshots, and `node shots.js --clip` records `shots/walk.mp4` (needs ffmpeg)

## Tests

```bash
python3 -m http.server 8737 &      # from this folder
node test.js                       # needs playwright-core and Chrome
node shots.js && node shots.js --clip
```

Defaults: `PLAYWRIGHT_CORE=/workspace/payrank-x-shots/node_modules/playwright-core`, `CHROME=/usr/bin/google-chrome`,
`BASE=http://127.0.0.1:8737/index.html`. Headless runs use SwiftShader (software WebGL), so fps there is far
below a real phone GPU. Use the draw-call and triangle counts as the phone-class proxy.
