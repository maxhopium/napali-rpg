// look-pass shots: node shots-look.js <outdir> <tag>   (server on 8737)
const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/usr/local/lib/pnpm/5/.pnpm/playwright-core@1.59.1/node_modules/playwright-core');
const BASE = process.env.BASE || 'http://127.0.0.1:8737/index.html';
const OUT = process.argv[2] || 'shots', TAG = process.argv[3] || 'look-v016';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ARGS });
  const rows = [];
  for (const [tier, w, h, mobile] of [['low', 390, 844, true], ['high', 1280, 800, false]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: mobile ? 2 : 1, hasTouch: mobile, isMobile: mobile });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(BASE + '?reset=1&intro=0&terrain=dem&time=' + (process.env.HOUR || 11) + '&quality=' + tier);
    await p.waitForFunction(() => window.__game && window.__game.stats.frames > 3, null, { timeout: 120000 });
    for (const view of ['falls', 'canopy', 'beach-overlook', 'sky']) {
      const r = await p.evaluate(async (view) => { const g = window.__game, d = g.dem; if (g.landmarks) g.landmarks.shot(null); if (g.alive) g.alive.setHour(+(new URLSearchParams(location.search).get('time') || 11));
        const tp = (k) => d.trailPoint(k); let P, yaw, pitch, dist = null;
        if (view === 'falls') { P = { x: d.falls.base.x, z: d.falls.base.z - 40 }; yaw = Math.atan2(d.falls.x - P.x, d.falls.z - P.z); pitch = -0.12; }
        else if (view === 'canopy') { const k = Math.round(d.trailN * 0.45); P = tp(k); const q = tp(k + 20); yaw = Math.atan2(q.x - P.x, q.z - P.z); pitch = -0.2; }
        else if (view === 'beach-overlook') { let bk = 20, bh = -1; for (let k = 10; k < d.trailN * 0.3; k += 3) { const q = tp(k), hh = g.ground(q.x, q.z); if (hh > bh) { bh = hh; bk = k; } } P = tp(bk); const q0 = tp(0), q1 = tp(Math.max(0, bk - 30));
          const sx = q0.x - P.x, sz = q0.z - P.z, l = Math.hypot(sx, sz) || 1; g.teleport(P.x, P.z);
          g.landmarks.shot({ x: P.x - sx / l * 4, y: bh + 14, z: P.z - sz / l * 4, tx: q0.x + sx / l * 120, ty: 0, tz: q0.z + sz / l * 120 });
          for (let i = 0; i < 36; i++) { g.advance(1 / 30, 1, true); await new Promise((r) => setTimeout(r, 60)); }
          const out = { calls: g.stats.calls, tris: g.stats.triangles, tier: g.tier || g.quality }; return out; }
        else { let bk = 20, bh = -1; for (let k = 10; k < d.trailN * 0.3; k += 3) { const q = tp(k), hh = g.ground(q.x, q.z); if (hh > bh) { bh = hh; bk = k; } } P = tp(bk); const q = tp(0); yaw = Math.atan2(q.x - P.x, q.z - P.z) + 2.2; pitch = -0.42; }
        g.teleport(P.x, P.z); g.facing = yaw; g.cam.yaw = yaw; g.cam.pitch = pitch; if (dist) g.cam.dist = dist;
        for (let i = 0; i < 36; i++) { g.cam.yaw = yaw; g.cam.pitch = pitch; g.advance(1 / 30, 1, true); await new Promise((r) => setTimeout(r, 60)); }
        g.cam.yaw = yaw; g.cam.pitch = pitch; g.advance(1 / 30, 1, true); if (g.landmarks) g.landmarks.shot(null);
        return { calls: g.stats.calls, tris: g.stats.triangles, tier: g.tier || g.quality };
      }, view);
      await p.waitForTimeout(300);
      await p.screenshot({ path: OUT + '/' + TAG + '-' + view + '-' + tier + '.png' });
      rows.push({ tier, view, ...r });
      console.log(tier, view, r.calls + ' calls', r.tris + ' tris');
    }
    if (errs.length) console.log('errors', errs);
    await ctx.close();
  }
  await b.close();
})();
