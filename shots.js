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
      const { ctx, page, errs } = await mk(1280, 800, false, '?manual=1&quality=high');
      await page.evaluate(() => window.__game.teleport(9, -14)); await walk(page, 2.5);
      await page.screenshot({ path: 'shots/desktop-1280.png' }); console.log('desktop-1280.png', errs.length, 'errors'); await ctx.close();
    }
    { // mobile: default auto quality (low), joystick visible
      const { ctx, page, errs } = await mk(390, 844, true, '?manual=1');
      await page.evaluate(() => { window.__game.teleport(9, -10); window.__game.cam.dist = 10; }); await walk(page, 2);
      await page.screenshot({ path: 'shots/mobile-390.png' }); console.log('mobile-390.png', errs.length, 'errors'); await ctx.close();
    }
    { // mobile: climbing the east valley wall, looking back toward the sea
      const { ctx, page, errs } = await mk(390, 844, true, '?manual=1');
      const st = await page.evaluate(() => {
        // high on the sunlit east wall near the coast, looking out over the valley mouth, beach and sea
        const g = window.__game.ground, z = 22;
        let x = 0; while (x < 85 && g(x, z) < 12) x += 0.5;
        window.__game.teleport(x, z); window.__game.cam.yaw = 0.05; window.__game.cam.pitch = 0.16; window.__game.cam.dist = 12;
        const f = 0.05, s = -1; // camera-relative: push toward +x (up the wall)
        window.__game.setVirtualInput({ f, s }); window.__game.advance(1 / 30, 30);
        return window.__game.state;
      });
      await page.screenshot({ path: 'shots/mobile-390-climb.png' });
      await page.evaluate(() => window.__game.setVirtualInput(null));
      console.log('mobile-390-climb.png state=' + st, errs.length, 'errors'); await ctx.close();
    }
    { // bonus: aerial vista of the pali coast (debug camera, same build)
      const { ctx, page, errs } = await mk(1280, 720, false, '?manual=1&quality=high');
      await page.evaluate(() => window.__game.debugView(200, 60, 160, 0, 40, -60));
      await page.screenshot({ path: 'shots/vista-1280.png' }); console.log('vista-1280.png', errs.length, 'errors'); await ctx.close();
    }
  } else {
    fs.rmSync('shots/frames', { recursive: true, force: true }); fs.mkdirSync('shots/frames', { recursive: true });
    const { ctx, page } = await mk(1280, 720, false, '?manual=1&quality=high');
    await page.evaluate(() => { window.__game.teleport(9, 4); window.__game.cam.pitch = 0.26; window.__game.advance(1 / 30, 10); window.__game.setVirtualInput({ f: 1, s: 0.08 }); });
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
