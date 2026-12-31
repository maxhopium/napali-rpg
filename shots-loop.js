// v0.7 loop receipts: node shots-loop.js [amulet|stills|clip]
const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/workspace/payrank-x-shots/node_modules/playwright-core');
const fs = require('fs'); const { execSync } = require('child_process');
const BASE = process.env.BASE || 'http://127.0.0.1:8737/index.html';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const which = process.argv[2] || 'stills';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ARGS });
  const mk = async (w, h, mobile, q) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: mobile ? 2 : 1, hasTouch: mobile, isMobile: mobile });
    const page = await ctx.newPage(); const errs = [];
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE + q); await page.waitForFunction(() => window.__game && window.__game.stats.frames > 0, null, { timeout: 90000 });
    await page.evaluate(() => { const g = window.__game, d = g.dem;
      window.__walk = (n, sprint = false, stop, per = 1) => { let last = -1; for (let i = 0; i < n; i++) { const a = d.trailArc(g.pos.x, g.pos.z), s = a ? a.s : 0, k = Math.round(s / 2) + 5, q = d.trailPoint(k);
        g.cam.yaw = Math.atan2(q.x - g.pos.x, q.z - g.pos.z); g.setVirtualInput({ f: 1, s: 0, sprint: sprint === 'auto' ? g.loop.stamina > 40 && !g.loop.noSprint : sprint }); g.advance(1 / 30, per, false);
        if (i % 45 === 44) { if (s - last < 0.6) g.press('jump'); last = s; } if (stop && stop()) break; } g.setVirtualInput(null); };
      window.__cap = (t) => { let c = document.getElementById('cap'); if (!c) { c = document.createElement('div'); c.id = 'cap'; c.style.cssText = 'position:fixed;left:50%;bottom:64px;transform:translateX(-50%);padding:5px 14px;border-radius:14px;background:rgba(20,33,58,.8);color:#fff;font:700 17px/1.3 system-ui,sans-serif;z-index:50;white-space:nowrap'; document.body.appendChild(c); } c.textContent = t; c.style.display = t ? '' : 'none'; };
      window.__nearCp = (i) => { const c = g.loop.checkpoints[i]; g.teleport(c.x - c.tx * 5, c.z - c.tz * 5); };
    });
    return { ctx, page, errs };
  };
  if (which === 'amulet') {
    const { ctx, page, errs } = await mk(640, 800, false, '?manual=1&reset=1&quality=high');
    await page.addStyleTag({ content: 'body > :not(#c) { visibility: hidden !important; }' });
    for (const [rare, name] of [[false, '/tmp/am-common.png'], [true, '/tmp/am-rare.png']]) {
      await page.evaluate((rare) => { const g = window.__game, L = g.loop; L.freeze = true; const it = L.items.find((i) => i.kind === 'amulet' && !!i.rare === rare && !i.got && i.s === (rare ? 4 : 0));
        g.teleport(it.x + 4, it.z + 4); g.advance(1 / 30, 3, false); const s = rare ? 1.0 : 0.6; g.debugView(it.x - 0.25 * s, it.y + 0.1 * s, it.z + 1.25 * s, it.x - 0.02 * s, it.y - 0.08 * s, it.z); }, rare);
      await page.waitForTimeout(200); await page.screenshot({ path: name });
    }
    execSync('ffmpeg -y -loglevel error -i /tmp/am-common.png -i /tmp/am-rare.png -filter_complex hstack shots/amulet-1280.png');
    console.log('amulet-1280.png', errs.length, 'errors'); await ctx.close();
  } else if (which === 'stills') {
    const { ctx, page, errs } = await mk(390, 844, true, '?manual=1&reset=1&quality=low');
    const res = await page.evaluate(() => { const g = window.__game, L = g.loop; L.toGate(0); g.advance(1 / 30, 3, false); window.__walk(200, true, () => !!L.run);
      window.__walk(20000, 'auto', () => !L.run); g.advance(1 / 30, 4); return L.last; }); // the whole stretch on foot, no teleport
    await page.waitForTimeout(300); await page.screenshot({ path: 'shots/loop-card-390.png' }); console.log('loop-card-390', JSON.stringify(res && { t: res.time, s: res.stars, combo: res.combo, rejected: res.rejected, items: res.items }));
    await page.evaluate(() => { const g = window.__game, L = g.loop; document.getElementById('card').hidden = true; L.toCamp(); g.advance(1 / 30, 10); L.openCamp(); });
    await page.waitForTimeout(300); await page.screenshot({ path: 'shots/camp-390.png' });
    const share = await page.evaluate(() => { const g = window.__game, L = g.loop; L.closeCamp(); L.armDaily(); L.toGate(L.daily.stretch); g.advance(1 / 30, 3, false); window.__walk(240, false, () => !!L.run);
      window.__walk(20000, 'auto', () => !L.run); g.advance(1 / 30, 4); return L.last && L.last.share; });
    await page.waitForTimeout(300); await page.screenshot({ path: 'shots/daily-share-390.png' }); console.log('daily share:\n' + share);
    console.log('stills', errs.length, 'errors'); await ctx.close();
  } else if (which === 'clip') {
    const { ctx, page, errs } = await mk(1280, 720, false, '?manual=1&reset=1&quality=high');
    // earlier sessions: the first two stretches already banked, a couple of amulets in the pouch
    await page.evaluate(() => { const L = window.__game.loop; L.setBest(0, { time: 250, combo: 2, stars: 2 }); L.setBest(1, { time: 260, combo: 3, stars: 2 }); L.setBest(2, { time: 130, combo: 3, stars: 2 }); L.setCamp(1); L.grant({ amulet: 2 }); L.toGate(+(window.__S = 3)); window.__game.advance(1 / 30, 5); window.__game.advance(1 / 30, 5); });
    const DRY = !!process.env.DRY; const dir = 'shots/frames/loop'; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    let f = 0; const snap = async () => { if (DRY) { f++; return; } await page.screenshot({ path: dir + '/' + String(f++).padStart(4, '0') + '.png' }); };
    const hold = async (n, fn) => { for (let i = 0; i < n; i++) { await page.evaluate(fn || (() => window.__game.advance(1 / 20, 1))); await snap(); } };
    await page.evaluate(() => window.__cap('Earlier sessions: 3 stretches banked, tarp built · next: Swing grove → Mid-valley lookout'));
    await hold(30);
    await page.evaluate(() => window.__cap('Run the stretch · collect amulets + fruit (18× speed)'));
    let n = 0;
    while (n < 480) { const st = await page.evaluate(() => { const g = window.__game, L = g.loop; const x0 = g.pos.x, z0 = g.pos.z; window.__walk(1, g.loop.stamina > 30, null, 18); if (Math.hypot(g.pos.x - x0, g.pos.z - z0) < 0.4) { g.press('jump'); g.advance(1 / 30, 2, false); } const a = g.dem.trailArc(g.pos.x, g.pos.z), c = L.checkpoints[window.__S + 1]; return { run: !!L.run, last: !!L.last, s: a && Math.round(a.s), d: a && +a.d.toFixed(1), toCp: Math.round(Math.hypot(c.x - g.pos.x, c.z - g.pos.z)), cpS: c.k * 2, st: g.state, ng: L.nearGate }; });
      await snap(); n++; if (st.last && !st.run) break; }
    console.log('run frames', n);
    const res = await page.evaluate(() => { window.__cap('Checkpoint! results card'); return window.__game.loop.last; });
    await hold(50);
    await page.evaluate(() => { window.__cap('Back to camp'); document.getElementById('cardcamp').click(); window.__game.advance(1 / 20, 2); });
    await hold(16);
    await page.evaluate(() => { window.__cap('Camp: spend amulets on gear'); window.__game.loop.openCamp(); });
    await hold(26);
    const bought = await page.evaluate(() => { const b = document.querySelector('#campmenu [data-buy="slippers"]'); const ok = b && !b.disabled; if (ok) b.click(); window.__cap(ok ? 'Bought better slippers · stamina bar grows' : 'Not enough amulets yet'); return ok; });
    await hold(30);
    await page.evaluate(() => { window.__game.loop.closeCamp(); window.__cap('Felt at once: +30% stamina, 25% less sprint drain'); });
    await hold(50, () => { const g = window.__game; window.__walk(1, true, null, 2); });
    if (!DRY) execSync('ffmpeg -y -loglevel error -framerate 20 -i ' + dir + '/%04d.png -c:v libx264 -pix_fmt yuv420p -crf 22 -movflags +faststart shots/loop.mp4');
    fs.rmSync(dir, { recursive: true, force: true });
    console.log('loop.mp4', f, 'frames @ 20 fps', JSON.stringify({ res: res && { t: res.time, stars: res.stars, items: res.items }, bought }), errs.length, 'errors'); await ctx.close();
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(2); });
