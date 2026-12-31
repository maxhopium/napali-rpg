// v0.12 hog rider receipts: node shots-hog.js
// shots/hog-ride.mp4 (real gameplay, no teleport mid-sequence: sneak, feed, mount, ride with the dog, crash through brush),
// shots/hog-390.png (phone, riding) and shots/sprint-swim-1280.png
const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/workspace/payrank-x-shots/node_modules/playwright-core');
const fs = require('fs'); const { execSync } = require('child_process');
const BASE = process.env.BASE || 'http://127.0.0.1:8737/index.html';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const CSS = '#hint{display:none !important} #cap{position:fixed;left:50%;top:64px;transform:translateX(-50%);font:600 18px system-ui;color:#fff;background:rgba(10,30,25,.72);padding:6px 14px;border-radius:10px;z-index:60;white-space:nowrap}';
const SETUP = () => { const g = window.__game, H = g.hogs, L = g.loop;
  window.__st = (n, inp, draw = true) => { for (let i = 0; i < n; i++) { if (inp) g.setVirtualInput(typeof inp === 'function' ? inp(i) : inp); g.advance(1 / 30, 1, draw && i === n - 1); } g.setVirtualInput(null); };
  L.setCamp(2); L.addPouch('guava', 2); const b = H.list[1]; H.place(1, b.x, b.z, b.yaw); g.teleport(b.x - Math.sin(b.yaw) * 5, b.z - Math.cos(b.yaw) * 5);
  g.cam.yaw = b.yaw; g.cam.pitch = 0.22; g.cam.dist = 4.5; window.__st(10); return { x: b.x, z: b.z }; };
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ARGS }); const errs = [];
  const open = async (w, h, mob, q) => { const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: mob ? 2 : 1, isMobile: mob, hasTouch: mob }); const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message)); await p.goto(BASE + q); await p.waitForFunction(() => window.__game && window.__game.stats.frames > 0, null, { timeout: 180000 });
    await p.addStyleTag({ content: CSS }); await p.evaluate(() => { const c = document.createElement('div'); c.id = 'cap'; document.body.appendChild(c); window.__cap = (t) => { c.textContent = t; c.hidden = !t; }; }); return { ctx, p }; };
  // ---- clip ----
  { const { ctx, p } = await open(1280, 720, false, '?quality=high&terrain=dem&reset=1&manual=1');
    await p.evaluate(SETUP);
    const dir = 'shots/frames/hog'; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); let f = 0;
    const snap = async () => { await p.screenshot({ path: dir + '/' + String(f++).padStart(4, '0') + '.png' }); };
    const cap = (t) => p.evaluate((t) => window.__cap(t), t);
    await cap('v0.12 · a wild boar rooting in the guava forest · hold C to sneak');
    for (let i = 0; i < 110; i++) { const r = await p.evaluate(() => { const g = window.__game, H = g.hogs, b = H.list[1], P = g.pos; g.cam.yaw += (Math.atan2(b.x - P.x, b.z - P.z) - g.cam.yaw) * 0.3;
      const go = b.d > 2.2; window.__st(2, { f: go ? 1 : 0, s: 0, sneak: true }); return { d: b.d, mode: b.mode, ctx: H.context }; }); await snap(); if (r.d <= 2.2 && i > 20) break; }
    await cap('E · feed it a guava from your pouch');
    await p.evaluate(() => { window.__game.press('grab'); window.__st(1, { f: 0, s: 0, sneak: true }); });
    for (let i = 0; i < 18; i++) { await p.evaluate(() => window.__st(2, { f: 0, s: 0 })); await snap(); }
    await cap('Tamed! E to ride');
    await p.evaluate(() => { const g = window.__game, H = g.hogs; window.__st(20); g.press('grab'); window.__st(1); });
    const plan = await p.evaluate(() => { const g = window.__game, H = g.hogs, sp = H.brushSpots(g.pos.x, g.pos.z, 40).filter((q) => q.dist > 12 && !H.rockAt(q.x, q.z) && g.water(q.x, q.z).depth === 0); return { riding: H.riding, t: sp[0] }; });
    await cap('Faster than a sprint · the dog keeps up, barking');
    for (let i = 0; i < 45; i++) { await p.evaluate(([i, t]) => { const g = window.__game, d = g.dem, ar = d.trailArc(g.pos.x, g.pos.z), q = d.trailPoint(Math.round((ar ? ar.s : 0) / 2) + 6);
      const want = Math.atan2(q.x - g.pos.x, q.z - g.pos.z); g.cam.yaw += (want - g.cam.yaw) * 0.2; g.cam.pitch = 0.15; window.__st(2, { f: 1, s: 0, sprint: i === 25 }); }, [i, plan.t]); await snap(); }
    const sp2 = await p.evaluate(() => { const g = window.__game, H = g.hogs; return H.brushSpots(g.pos.x, g.pos.z, 30).filter((q) => q.dist > 6 && !H.rockAt(q.x, q.z) && g.water(q.x, q.z).depth === 0 && q.h > 0.8)[0]; });
    await cap('Crash through the brush!');
    let crashed = 0;
    for (let i = 0; i < 50; i++) { const c = await p.evaluate((t) => { const g = window.__game, H = g.hogs; const want = Math.atan2(t.x - g.pos.x, t.z - g.pos.z); g.cam.yaw += (want - g.cam.yaw) * 0.25; window.__st(2, { f: 1, s: 0 }); return H.stats.crashes; }, sp2); await snap(); if (c && !crashed) crashed = i; if (crashed && i > crashed + 14) break; }
    const st = await p.evaluate(() => ({ s: window.__game.hogs.stats, barks: window.__game.dog.stats.rideBarks || 0 }));
    execSync('ffmpeg -y -loglevel error -framerate 15 -i ' + dir + '/%04d.png -c:v libx264 -pix_fmt yuv420p -crf 23 -movflags +faststart shots/hog-ride.mp4'); fs.rmSync(dir, { recursive: true, force: true });
    console.log('hog-ride.mp4', f, 'frames; tamed', st.s.tamed, 'mounts', st.s.mounts, 'crashes', st.s.crashes, 'dog barks while riding', st.barks, 'max', st.s.maxSpeed.toFixed(2), 'm/s'); await ctx.close(); }
  // ---- phone still: riding ----
  { const { ctx, p } = await open(390, 844, true, '?quality=low&terrain=dem&reset=1&manual=1');
    const r = await p.evaluate(SETUP);
    const info = await p.evaluate(() => { const g = window.__game, H = g.hogs; window.__st(1, { f: 0, s: 0, sneak: true }); H.place(1, g.pos.x + 1.5, g.pos.z, g.cam.yaw); window.__st(2, { f: 0, s: 0, sneak: true }); g.press('grab'); window.__st(25); g.press('grab'); window.__st(2);
      const d = g.dem; for (let i = 0; i < 70; i++) { const ar = d.trailArc(g.pos.x, g.pos.z), q = d.trailPoint(Math.round((ar ? ar.s : 0) / 2) + 6); g.cam.yaw = Math.atan2(q.x - g.pos.x, q.z - g.pos.z) + (i > 55 ? 0.9 : 0); g.cam.pitch = 0.12; g.cam.dist = 4.5; window.__st(1, { f: 1, s: 0 }, true); }
      for (let k = 0; k < 4; k++) window.__st(1, { f: 1, s: 0 }, true); // let the phone governor settle after the camera turn
      return { riding: H.riding, calls: g.stats.calls, tris: g.stats.triangles, v: g.speed }; });
    await p.evaluate(() => window.__cap('')); await p.screenshot({ path: 'shots/hog-390.png' }); console.log('hog-390.png', JSON.stringify(info)); await ctx.close(); }
  // ---- sprint-swim ----
  { const { ctx, p } = await open(1280, 800, false, '?quality=high&terrain=dem&reset=1&manual=1');
    const info = await p.evaluate(() => { const g = window.__game, d = g.dem, pl = d.pools.filter((q) => q.kind === 'pool' && q.depth > 1.3).sort((a, b) => b.r - a.r)[0];
      window.__st = (n, inp, draw) => { for (let i = 0; i < n; i++) { g.setVirtualInput(inp); g.advance(1 / 30, 1, draw && i === n - 1); } g.setVirtualInput(null); };
      g.teleport(pl.x - pl.r * 0.5, pl.z); g.cam.yaw = Math.PI / 2; g.stamina = 100; window.__st(10, { f: 0, s: 0 });
      let hud = ''; for (let i = 0; i < 24; i++) { g.cam.yaw = Math.PI / 2 + 0.9; window.__st(1, { f: 0.0, s: -1, sprint: true }, true); hud = document.getElementById('state').textContent; }
      return { state: g.state, hud, speed: g.speed, spray: g.fx.spray }; });
    await p.evaluate(() => window.__cap('v0.12 sprint-swim · hold sprint in the water: ×1.5 stroke, drains like running')); await p.screenshot({ path: 'shots/sprint-swim-1280.png' }); console.log('sprint-swim-1280.png', JSON.stringify(info)); await ctx.close(); }
  console.log('errors', errs.length, errs.slice(0, 3)); await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
