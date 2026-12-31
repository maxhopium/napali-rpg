// v0.13 alive world receipts: node shots-alive.js
const { chromium } = require('/usr/local/lib/pnpm/5/.pnpm/playwright-core@1.59.1/node_modules/playwright-core');
const fs = require('fs'); const { execSync } = require('child_process');
const BASE = 'http://127.0.0.1:8737/index.html';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const CSS = '#hint{display:none !important}';
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ARGS }); const errs = [];
  const open = async (w, h, mob, q) => { const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: mob ? 2 : 1, isMobile: mob, hasTouch: mob }); const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
    await p.goto(BASE + q); await p.waitForFunction(() => window.__game && window.__game.stats.frames > 0, null, { timeout: 180000 }); await p.addStyleTag({ content: CSS }); return { ctx, p }; };
  // setup: beach, face the sea, light the beach fire
  const SETUP = () => { const g = window.__game, a = g.alive; const sea = a.seaDir;
    // nearest fire site to the beach
    let best = 0, bd = 1e9; a.sites.forEach((s, i) => { const d = Math.hypot(s.x - a.beach.x, s.z - a.beach.z); if (d < bd) { bd = d; best = i; } });
    const st = a.sites[best]; if (!a.fires.includes(best)) a.fires.push(best);
    // stand a few metres inland of the fire, looking out to sea past it
    g.teleport(st.x - sea.x * 5.5, st.z - sea.z * 5.5); g.cam.yaw = Math.atan2(sea.x, sea.z); g.cam.pitch = -0.12; g.cam.dist = 6;
    for (let i = 0; i < 30; i++) g.advance(1 / 30, 1, true);
    return { site: best, fire: { x: st.x, z: st.z }, sea }; };
  // ---- timelapse sunset -> night ----
  { const { ctx, p } = await open(1280, 720, false, '?quality=high&terrain=dem&reset=1&manual=1&time=17.2');
    const info = await p.evaluate(SETUP);
    const dir = 'shots/frames/alive'; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); let f = 0;
    // 17.6h -> 21.5h over ~150 frames; clock runs at 24h / 840 s, so speed it up by advancing more sim time per frame
    for (let i = 0; i < 150; i++) { await p.evaluate((i) => { const g = window.__game; g.advance(0.1, 9, false); g.advance(0.1, 1, true); }, i); await p.screenshot({ path: dir + '/' + String(f++).padStart(4, '0') + '.png' }); }
    const end = await p.evaluate(() => ({ hour: window.__game.alive.hour, phase: window.__game.alive.phase, stats: window.__game.stats, animals: window.__game.alive.drawnAnimals, by: window.__game.alive.drawnBy }));
    execSync('ffmpeg -y -loglevel error -framerate 15 -i ' + dir + '/%04d.png -c:v libx264 -pix_fmt yuv420p -crf 23 -movflags +faststart shots/alive-day-night.mp4'); fs.rmSync(dir, { recursive: true, force: true });
    console.log('timelapse', JSON.stringify(info), JSON.stringify(end));
    await ctx.close(); }
  // ---- phone at night ----
  { const { ctx, p } = await open(390, 844, true, '?quality=low&terrain=dem&reset=1&manual=1&time=21.5');
    await p.evaluate(SETUP); for (let i = 0; i < 40; i++) await p.evaluate(() => window.__game.advance(1 / 30, 1, true));
    const r = await p.evaluate(() => ({ stats: window.__game.stats, animals: window.__game.alive.drawnAnimals, by: window.__game.alive.drawnBy, fires: window.__game.alive.fires }));
    await p.screenshot({ path: 'shots/alive-night-390.png' }); console.log('night390', JSON.stringify(r)); await ctx.close(); }
  // ---- fauna at 1280: close camera on the beach; for this shot only, a monk seal, shorebirds, a nene and seabirds are placed near the camera ----
  { const { ctx, p } = await open(1280, 720, false, '?quality=high&terrain=dem&reset=1&manual=1&time=10');
    const r = await p.evaluate(async () => { const g = window.__game, a = g.alive; const sea = a.seaDir, b = a.beach;
      const px = -sea.z, pz = sea.x; // along the beach
      const spot = (d, s) => ({ x: b.x + sea.x * d + px * s, z: b.z + sea.z * d + pz * s });
      const used = new Set();
      const place = (sp, d, s, y, yaw) => { const x = a.agents.find((q) => q.sp === sp && !used.has(q)); if (!x) return null; used.add(x); const t = spot(d, s);
        Object.assign(x, { mode: 'still', x: t.x, z: t.z, hx: t.x, hz: t.z, y: y == null ? g.ground(t.x, t.z) : y, hy: y == null ? g.ground(t.x, t.z) : y, yaw, on: true }); return x; };
      const face = Math.atan2(-sea.x, -sea.z);
      place('monkseal', 4.5, 0.3, null, face + 1.2);
      place('kolea', 2.6, -2.4, null, face + 0.6); place('akekeke', 3.2, 2.6, null, face - 0.8); place('ulili', 1.8, 3.6, null, face + 2.4);
      place('nene', 1.6, -3.8, null, face - 0.4);
      place('iwa', 9, -5, 8, face + 0.5); place('koaeula', 10, 5.5, 8.5, face - 0.6); place('noio', 8, 1, 7, face);
      const e = spot(-3.2, 0); g.teleport(e.x, e.z);
      const t = spot(10, 0);
      g.landmarks.shot({ x: e.x, y: g.ground(e.x, e.z) + 1.9, z: e.z, tx: t.x, ty: g.ground(t.x, t.z) + 0.8, tz: t.z });
      for (let i = 0; i < 20; i++) g.advance(1 / 30, 1, true);
      // shot only: draw the placed animals larger so they read clearly (the game itself is unchanged)
      const THREE = await import('/vendor/three.module.js'); const m4 = new THREE.Matrix4(), pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
      for (const mesh of a.meshes) { let ch = false; for (let k = 0; k < mesh.count; k++) { mesh.getMatrixAt(k, m4); m4.decompose(pos, q, sc);
          if ([...used].some((x) => Math.hypot(x.x - pos.x, x.z - pos.z) < 0.05)) { sc.multiplyScalar(2.6); m4.compose(pos, q, sc); mesh.setMatrixAt(k, m4); ch = true; } }
        if (ch) mesh.instanceMatrix.needsUpdate = true; }
      const cp = g.camera.position, cd = g.camera.getWorldDirection(new THREE.Vector3()).add(cp); g.debugView(cp.x, cp.y, cp.z, cd.x, cd.y, cd.z);
      return { stats: g.stats, animals: a.drawnAnimals, by: a.drawnBy, placed: [...used].map((x) => x.sp) }; });
    await p.addStyleTag({ content: '#toast,#journalnote,#prompt{display:none !important}' });
    await p.screenshot({ path: 'shots/alive-fauna-1280.png' }); console.log('fauna', JSON.stringify(r)); await ctx.close(); }
  console.log('errors', JSON.stringify(errs));
  await b.close();
})();
