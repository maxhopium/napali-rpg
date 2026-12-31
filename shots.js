// Saves the QA screenshots and the walk clip. node shots.js [--clip]
const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/workspace/payrank-x-shots/node_modules/playwright-core');
const fs = require('fs'); const { execSync } = require('child_process');
const BASE = process.env.BASE || 'http://127.0.0.1:8737/index.html';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ARGS });
  const mk = async (w, h, mobile, q) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: mobile ? 2 : 1, hasTouch: mobile, isMobile: mobile });
    const page = await ctx.newPage(); const errs = [];
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE + q); await page.waitForFunction(() => window.__game && window.__game.stats.frames > 0);
    return { ctx, page, errs };
  };
  const walk = (page, sec, v = { f: 1, s: 0 }) => page.evaluate(([sec, v]) => { window.__game.setVirtualInput(v); window.__game.advance(1 / 30, Math.round(sec * 30)); window.__game.setVirtualInput(null); window.__game.advance(1 / 30, 8); }, [sec, v]);
  if (!process.argv.includes('--clip')) {
    { // desktop: walking down-valley toward the beach
      const { ctx, page, errs } = await mk(1280, 800, false, '?manual=1&quality=high&reset=1');
      await page.evaluate(() => { const g = window.__game; g.teleport(g.spawn.x, g.spawn.z - 30); g.cam.yaw = 0; }); await walk(page, 3);
      await page.waitForTimeout(800); await page.screenshot({ path: 'shots/desktop-1280.png' }); console.log('desktop-1280.png', errs.length, 'errors'); await ctx.close();
    }
    { // mobile: default auto quality (low), joystick + sprint visible, stamina part-used after a sprint
      const { ctx, page, errs } = await mk(390, 844, true, '?manual=1&reset=1');
      await page.evaluate(() => { const g = window.__game; g.teleport(g.spawn.x, g.spawn.z); g.cam.yaw = 0; });
      await walk(page, 2.5, { f: 1, s: 0, sprint: true });
      await page.waitForTimeout(800); await page.screenshot({ path: 'shots/mobile-390.png' }); console.log('mobile-390.png', errs.length, 'errors'); await ctx.close();
    }
    { // mobile: climbing the east valley wall near the coast, looking back toward the sea
      const { ctx, page, errs } = await mk(390, 844, true, '?manual=1&reset=1');
      const st = await page.evaluate(() => {
        const g = window.__game, z = 110;
        const sl = (x) => Math.atan(Math.abs(g.ground(x + 0.8, z) - g.ground(x - 0.8, z)) / 1.6) * 180 / Math.PI;
        let x = g.valleyX(z) + 10; while (x < 400 && !(g.ground(x, z) > 25 && sl(x) > 36 && sl(x) < 54)) x += 0.5;
        g.teleport(x, z); g.cam.yaw = 0.35; g.cam.pitch = 0.12; g.cam.dist = 6;
        g.setVirtualInput({ f: 0.05, s: -1 }); g.advance(1 / 30, 45);
        return g.state + ' at x=' + x.toFixed(1) + ' h=' + g.pos.y.toFixed(0) + 'm';
      });
      await page.waitForTimeout(800); await page.screenshot({ path: 'shots/mobile-390-climb.png' });
      await page.evaluate(() => window.__game.setVirtualInput(null));
      console.log('mobile-390-climb.png state=' + st, errs.length, 'errors'); await ctx.close();
    }
    { // desktop: the ridge-top lookout with the Kalalau teaser
      const { ctx, page, errs } = await mk(1280, 800, false, '?manual=1&quality=high&reset=1');
      const info = await page.evaluate(() => {
        const g = window.__game, m = g.markers.find((q) => q.kind === 'lookout');
        g.teleport(m.x + 2, m.z);
        // face the direction with the biggest drop ahead and open air behind the camera
        let best = 0, bestScore = -1e9; const p = g.pos;
        for (let a = 0; a < 32; a++) { const y = a / 32 * Math.PI * 2, fx = Math.sin(y), fz = Math.cos(y);
          const behind = g.ground(p.x - fx * 9, p.z - fz * 9), drop = p.y - g.ground(p.x + fx * 150, p.z + fz * 150);
          const score = drop - Math.max(0, behind - p.y + 1) * 40; if (score > bestScore) { bestScore = score; best = y; } }
        g.cam.yaw = best; g.cam.pitch = 0.16; g.cam.dist = 9; g.advance(1 / 30, 20);
        return { at: [Math.round(m.x), Math.round(m.z)], h: Math.round(g.pos.y), teaser: g.teaserShown };
      });
      await page.waitForTimeout(800); await page.screenshot({ path: 'shots/lookout-1280.png' }); console.log('lookout-1280.png', JSON.stringify(info), errs.length, 'errors'); await ctx.close();
    }
    { // mobile: wading down the river toward the beach
      const { ctx, page, errs } = await mk(390, 844, true, '?manual=1&reset=1');
      const st = await page.evaluate(() => { const g = window.__game, z = 70;
        g.teleport(g.valleyX(z) + 1.5, z); g.cam.yaw = 0.25; g.cam.pitch = 0.2; g.cam.dist = 5.5;
        g.setVirtualInput({ f: 1, s: 0 }); g.advance(1 / 30, 45); g.setVirtualInput(null);
        return g.state + ' depth ' + g.hikerWater.depth.toFixed(2); });
      await page.waitForTimeout(800); await page.screenshot({ path: 'shots/river-wade-390.png' }); console.log('river-wade-390.png', st, errs.length, 'errors'); await ctx.close();
    }
    { // desktop: swimming in a pool below a cascade
      const { ctx, page, errs } = await mk(1280, 800, false, '?manual=1&quality=high&reset=1');
      const st = await page.evaluate(() => { const g = window.__game, b = g.river.pools[1];
        g.teleport(b.x + 2, b.z + 5); g.cam.yaw = Math.PI - 0.35; g.cam.pitch = 0.22; g.cam.dist = 7;
        g.setVirtualInput({ f: 0.6, s: 0 }); g.advance(1 / 30, 40); g.setVirtualInput(null); g.advance(1 / 30, 4);
        return g.state + ' depth ' + g.hikerWater.depth.toFixed(2); });
      await page.waitForTimeout(800); await page.screenshot({ path: 'shots/pool-swim-1280.png' }); console.log('pool-swim-1280.png', st, errs.length, 'errors'); await ctx.close();
    }
    { // desktop: Hanakāpīʻai-style falls and plunge pool at the valley head
      const { ctx, page, errs } = await mk(1280, 800, false, '?manual=1&quality=high&reset=1');
      const st = await page.evaluate(() => { const g = window.__game, f = g.river.falls, z = f.z + 175;
        g.teleport(g.valleyX(z) + 10, z); g.cam.yaw = Math.PI - 0.1; g.cam.pitch = -0.08; g.cam.dist = 7;
        g.advance(1 / 30, 20);
        return 'falls ' + f.height.toFixed(0) + ' m; hiker ' + g.state; });
      await page.waitForTimeout(800); await page.screenshot({ path: 'shots/waterfall-1280.png' }); console.log('waterfall-1280.png', st, errs.length, 'errors'); await ctx.close();
    }
    { // bonus: aerial vista of the pali coast (debug camera, same build)
      const { ctx, page, errs } = await mk(1280, 720, false, '?manual=1&quality=high');
      await page.evaluate(() => window.__game.debugView(1000, 300, 800, 0, 200, -300));
      await page.waitForTimeout(800); await page.screenshot({ path: 'shots/vista-1280.png' }); console.log('vista-1280.png', errs.length, 'errors'); await ctx.close();
    }
  } else {
    fs.rmSync('shots/frames', { recursive: true, force: true }); fs.mkdirSync('shots/frames', { recursive: true });
    const { ctx, page } = await mk(1280, 720, false, '?manual=1&quality=high');
    await page.evaluate(() => { const g = window.__game; g.teleport(g.spawn.x, g.spawn.z - 30); g.cam.yaw = 0; window.__game.advance(1 / 30, 10); g.setVirtualInput({ f: 1, s: 0.08 }); });
    const N = 210, t0 = Date.now();
    for (let i = 0; i < N; i++) {
      await page.evaluate(() => window.__game.advance(1 / 30, 1));
      await page.screenshot({ path: 'shots/frames/f' + String(i).padStart(4, '0') + '.jpg', type: 'jpeg', quality: 88 });
    }
    console.log('captured', N, 'frames in', ((Date.now() - t0) / 1000).toFixed(0), 's; end pos', JSON.stringify(await page.evaluate(() => window.__game.pos)));
    await ctx.close();
    execSync('ffmpeg -y -loglevel error -framerate 30 -i shots/frames/f%04d.jpg -c:v libx264 -pix_fmt yuv420p -crf 22 -movflags +faststart shots/walk.mp4');
    fs.rmSync('shots/frames', { recursive: true, force: true });
    console.log('walk.mp4 written');
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
