
// v0.13.2 discovery hotfix receipt: node shots-discovery.js  (serves from BASE, default http://127.0.0.1:8751/index.html)
const { chromium } = require('/usr/local/lib/pnpm/5/.pnpm/playwright-core@1.59.1/node_modules/playwright-core');
const fs = require('fs'); const { execSync } = require('child_process');
const BASE = process.env.BASE || 'http://127.0.0.1:8751/index.html';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ARGS }); const errs = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await p.goto(BASE + '?quality=low&terrain=dem&reset=1&manual=1'); await p.waitForFunction(() => window.__game && window.__game.stats.frames > 0, null, { timeout: 180000 });
  await p.addStyleTag({ content: '#hint{display:none !important} #cap{position:fixed;left:8px;right:8px;top:64px;text-align:center;font:700 14px system-ui;color:#fff;background:rgba(10,30,25,.65);padding:5px 8px;border-radius:10px;z-index:30;pointer-events:none}' });
  await p.evaluate(() => { const c = document.createElement('div'); c.id = 'cap'; document.body.appendChild(c); window.__cap = (t) => { c.textContent = t; c.hidden = !t; };
    window.__ev = []; window.__sim = 0; const note = document.getElementById('journalnote'); let was = note.hidden, last = '';
    window.__track = (dt) => { window.__sim += dt; const h = note.hidden; if (!h && (was || note.textContent !== last)) window.__ev.push({ t: +window.__sim.toFixed(1), text: note.textContent, seen: Object.keys(window.__game.alive.seen) }); was = h; last = note.textContent; }; });
  const dir = '/workspace/napali-disc-frames'; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); let f = 0;
  const snap = async () => { await p.screenshot({ path: dir + '/' + String(f++).padStart(4, '0') + '.png' }); };
  const cap = (t) => p.evaluate((t) => window.__cap(t), t);
  const out = {};
  // 1) 60 s walking the trail, camera looking naturally ahead
  await cap('Walking the trail for 60 s · no picking');
  for (let k = 0; k < 60 * 15; k++) {
    await p.evaluate(() => { const g = window.__game, d = g.dem; const st = window.__walk || (window.__walk = (() => { let si = 0, bd = 1e9; for (let i = 0; i < d.trailN; i++) { const q = d.trailPoint(i); const e = Math.hypot(q.x - g.pos.x, q.z - g.pos.z); if (e < bd) { bd = e; si = i; } } return { idx: si, dir: 1 }; })());
      for (let j = 0; j < 2; j++) { let tp = d.trailPoint(st.idx), dd = Math.hypot(tp.x - g.pos.x, tp.z - g.pos.z);
        while (dd < 1.5) { st.idx += st.dir; if (st.idx >= d.trailN - 1 || st.idx <= 0) st.dir = -st.dir; tp = d.trailPoint(st.idx); dd = Math.hypot(tp.x - g.pos.x, tp.z - g.pos.z); }
        g.cam.yaw = Math.atan2(tp.x - g.pos.x, tp.z - g.pos.z); g.setVirtualInput({ f: 1, s: 0, sprint: false }); g.advance(1 / 30, 1, j === 1); window.__track(1 / 30); } });
    await snap();
  }
  out.walk = await p.evaluate(() => ({ ev: window.__ev.slice(), seen: { ...window.__game.alive.seen }, picked: window.__game.jungle.stats().picked, calls: window.__game.stats.calls, tris: window.__game.stats.triangles }));
  // 2) pick a java plum
  await cap('Walking over to a fallen java plum to pick it');
  const pl = await p.evaluate(() => { const g = window.__game; return g.jungle.fallenPlums().sort((a, c) => Math.hypot(a.x - g.pos.x, a.z - g.pos.z) - Math.hypot(c.x - g.pos.x, c.z - g.pos.z))[0]; });
  const before = await p.evaluate(() => window.__ev.length);
  for (let k = 0; k < 15 * 60; k++) {
    const done = await p.evaluate((pl) => { const g = window.__game; for (let j = 0; j < 2; j++) { const dx = pl.x - g.pos.x, dz = pl.z - g.pos.z; if (Math.hypot(dx, dz) > 0.6) { g.cam.yaw = Math.atan2(dx, dz); g.setVirtualInput({ f: 1, s: 0 }); } else g.setVirtualInput(null);
        g.advance(1 / 30, 1, j === 1); window.__track(1 / 30); } return g.jungle.stats().picked.javaplum > 0; }, pl);
    await snap();
    if (done && k > 0) { const n = await p.evaluate(() => window.__ev.length); if (n > before) { for (let q = 0; q < 30; q++) { await p.evaluate(() => { for (let j = 0; j < 2; j++) { window.__game.advance(1 / 30, 1, j === 1); window.__track(1 / 30); } }); await snap(); } break; } }
  }
  out.pick = await p.evaluate((b) => ({ ev: window.__ev.slice(b), picked: window.__game.jungle.stats().picked }), before);
  // 3) approach a chicken and centre it
  await cap('Approaching a chicken and centring it on screen');
  const b3 = await p.evaluate(() => { const g = window.__game; const c = g.roosters.list.slice().sort((a, d) => Math.hypot(a.x - g.pos.x, a.z - g.pos.z) - Math.hypot(d.x - g.pos.x, d.z - g.pos.z))[0]; window.__ch = c; return window.__ev.length; });
  let seenAt = null;
  for (let k = 0; k < 15 * 40; k++) {
    const r = await p.evaluate(() => { const g = window.__game; for (let j = 0; j < 2; j++) { const c = window.__ch; const dx = c.x - g.pos.x, dz = c.z - g.pos.z, d = Math.hypot(dx, dz);
        g.cam.yaw = Math.atan2(dx, dz); g.setVirtualInput(d > 4 ? { f: 1, s: 0 } : null); g.advance(1 / 30, 1, j === 1); window.__track(1 / 30); }
      return { seen: !!window.__game.alive.seen.junglefowl, d: Math.hypot(window.__ch.x - g.pos.x, window.__ch.z - g.pos.z) }; });
    await snap();
    if (r.seen && seenAt == null) seenAt = k;
    if (seenAt != null && k > seenAt + 30) break;
  }
  out.chicken = await p.evaluate((b) => ({ ev: window.__ev.slice(b), seen: { ...window.__game.alive.seen } }), b3);
  out.frames = f; out.errs = errs;
  execSync('ffmpeg -y -loglevel error -framerate 15 -i ' + dir + '/%04d.png -vf scale=390:-2 -c:v libx264 -pix_fmt yuv420p -crf 24 -movflags +faststart shots/discovery-390.mp4');
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
