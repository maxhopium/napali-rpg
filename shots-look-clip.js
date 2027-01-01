// v0.16 look receipt: node shots-look-clip.js -> shots/look-v016-390.mp4 (20 s of 390 low phone play, 15 fps)
const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/usr/local/lib/pnpm/5/.pnpm/playwright-core@1.59.1/node_modules/playwright-core');
const fs = require('fs'); const { execSync } = require('child_process');
const BASE = process.env.BASE || 'http://127.0.0.1:8737/index.html';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ARGS }); const errs = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await p.goto(BASE + '?quality=low&terrain=dem&reset=1&intro=0&manual=1&time=15'); await p.waitForFunction(() => window.__game && window.__game.stats.frames > 0, null, { timeout: 180000 });
  const dir = '/tmp/napali-look-frames'; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  await p.evaluate(() => { const g = window.__game, d = g.dem; const P = d.trailPoint(14); g.teleport(P.x, P.z); window.__w = { idx: 16 }; });
  const worst = { calls: 0, tris: 0 };
  for (let f = 0; f < 300; f++) {
    const s = await p.evaluate((f) => { const g = window.__game, d = g.dem, st = window.__w;
      for (let j = 0; j < 2; j++) {
        let tp = d.trailPoint(st.idx); while (Math.hypot(tp.x - g.pos.x, tp.z - g.pos.z) < 1.5) { st.idx++; tp = d.trailPoint(st.idx); }
        const ahead = Math.atan2(tp.x - g.pos.x, tp.z - g.pos.z);
        if (f < 165 || f >= 240) { g.cam.yaw = ahead; g.cam.pitch = -0.12; g.setVirtualInput({ f: 1, s: 0, sprint: f > 250 }); }
        else { const k = (f - 165) / 75; g.setVirtualInput(null); g.cam.yaw = ahead + Math.sin(k * Math.PI) * 1.6; g.cam.pitch = -0.12 - Math.sin(k * Math.PI) * 0.32; }
        g.advance(1 / 30, 1, j === 1); }
      return { calls: g.stats.calls, tris: g.stats.triangles }; }, f);
    if (f > 30) { worst.calls = Math.max(worst.calls, s.calls); worst.tris = Math.max(worst.tris, s.tris); }
    await p.screenshot({ path: dir + '/' + String(f).padStart(4, '0') + '.png' });
  }
  execSync('ffmpeg -y -loglevel error -framerate 15 -i ' + dir + '/%04d.png -vf scale=390:-2 -c:v libx264 -pix_fmt yuv420p -crf 23 -movflags +faststart shots/look-v016-390.mp4');
  console.log(JSON.stringify({ worst, errs }));
  await b.close();
})();
