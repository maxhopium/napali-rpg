// v0.8 jungle receipts: node shots-jungle.js before|after|clip
// before/after use the same camera poses: beach, trail middle, mango grove close-up, look up the valley (390 and 1280)
const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/workspace/payrank-x-shots/node_modules/playwright-core');
const fs = require('fs'); const { execSync } = require('child_process');
const BASE = process.env.BASE || 'http://127.0.0.1:8737/index.html';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const which = process.argv[2] || 'after';
// the mango grove anchor: same rule as src/jungle.js groveAnchor() (30% along the trail, 16-24 m off on dry, level ground)
const POSE = (where) => { const g = window.__game, d = g.dem, N = d.trailN;
  const at = (k) => d.trailPoint(Math.max(0, Math.min(N - 1, k)));
  if (where === 'grove') { const k = Math.round(N * 0.3), a = at(k - 1), b = at(k + 1), tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz) || 1, c = at(k);
    let A = null; for (const off of [18, 22, 26, 16, 30]) { for (const sd of [1, -1]) { const x = c.x - tz / l * off * sd, z = c.z + tx / l * off * sd; if (g.water(x, z).depth === 0 && Math.abs(d.groundAt(x, z) - d.groundAt(c.x, c.z)) < 4) { A = { x, z, sd }; break; } } if (A) break; }
    if (!A) A = { x: c.x, z: c.z, sd: 1 };
    const ex = c.x + (A.x - c.x) * 0.35, ez = c.z + (A.z - c.z) * 0.35; g.teleport(ex, ez); g.advance(1 / 30, 3, false);
    g.cam.yaw = Math.atan2(A.x - ex, A.z - ez); g.cam.pitch = 0.02; g.cam.dist = 6; return A; }
  const p = where === 'beach' ? at(8) : where === 'middle' ? at(Math.round(N / 2)) : at(Math.round(N * 0.22));
  g.teleport(p.x, p.z); g.advance(1 / 30, 3, false); const q = at((where === 'beach' ? 8 : where === 'middle' ? Math.round(N / 2) : Math.round(N * 0.22)) + 12);
  g.cam.yaw = Math.atan2(q.x - p.x, q.z - p.z); g.cam.dist = where === 'valley' ? 4 : 9; g.cam.pitch = where === 'valley' ? -0.55 : 0.16;
  if (where === 'valley') { const f = d.falls; g.cam.yaw = Math.atan2(f.x - p.x, f.z - p.z); }
  return p; };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ARGS });
  const shoot = async (w, h, mobile, q, tag) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: mobile ? 2 : 1, hasTouch: mobile, isMobile: mobile });
    const page = await ctx.newPage(); const errs = [];
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE + q); await page.waitForFunction(() => window.__game && window.__game.stats.frames > 2, null, { timeout: 90000 });
    await page.addStyleTag({ content: '#hint,#toast,#teaser{display:none !important}' });
    const rows = [];
    for (const where of ['beach', 'middle', 'grove', 'valley']) {
      await page.evaluate('(' + POSE.toString() + ')(' + JSON.stringify(where) + ')');
      await page.waitForTimeout(2200);
      const st = await page.evaluate(() => ({ calls: window.__game.stats.calls, tris: window.__game.stats.triangles }));
      const f = 'shots/jungle-' + tag + '-' + where + '-' + w + '.png'; await page.screenshot({ path: f }); rows.push(where + ' ' + st.calls + '/' + st.tris);
    }
    console.log(tag, w + 'x' + h, rows.join(' | '), errs.length, 'errors'); await ctx.close();
  };
  if (which === 'before' || which === 'after') {
    await shoot(390, 844, true, '?quality=low&terrain=dem&reset=1', which);
    await shoot(1280, 720, false, '?quality=high&terrain=dem&reset=1', which);
  }
  if (which === 'compare') { // before | after side by side, same camera pose
    for (const w of [390, 1280]) for (const where of ['beach', 'middle', 'grove', 'valley']) {
      const a = 'shots/jungle-before-' + where + '-' + w + '.png', b = 'shots/jungle-after-' + where + '-' + w + '.png';
      if (fs.existsSync(a) && fs.existsSync(b)) execSync('ffmpeg -y -loglevel error -i ' + a + ' -i ' + b + ' -filter_complex hstack=inputs=2 shots/jungle-compare-' + where + '-' + w + '.png');
    }
    console.log('compare composites written');
  }
  if (which === 'species') { // one of every plant type in a lineup, labelled
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }); const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE + '?quality=high&terrain=dem&reset=1'); await page.waitForFunction(() => window.__game && window.__game.jungle, null, { timeout: 120000 }); await page.waitForTimeout(1500);
    await page.addStyleTag({ content: '#hint,#toast,#teaser,#panel,#badge,#runhud,#sprint,#mute,#amulets{display:none !important} .lbl{position:fixed;transform:translate(-50%,-100%);font:600 11px system-ui;color:#fff;background:rgba(10,30,25,.72);padding:1px 5px;border-radius:6px;white-space:nowrap;pointer-events:none;z-index:50}' });
    const n = await page.evaluate(() => { const g = window.__game, d = g.dem, J = g.jungle, N = d.trailN;
      let best = null; for (let k = 10; k < N - 10; k += 12) { const t = d.trailPoint(k), u = d.trailPoint(k + 4); const tx = u.x - t.x, tz = u.z - t.z, l = Math.hypot(tx, tz) || 1;
        for (const sd of [1, -1]) for (const off of [8, 16]) { const px = t.x - tz / l * off * sd, pz = t.z + tx / l * off * sd, yw = Math.atan2(-tz / l * sd, tx / l * sd); const fx = Math.sin(yw), fz = Math.cos(yw), rx = Math.cos(yw), rz = -Math.sin(yw);
          let lo = 1e9, hi = -1e9, wet = 0; for (let a = 0; a <= 44; a += 4) for (let b = -26; b <= 26; b += 4) { const x = px + fx * a + rx * b, z = pz + fz * a + rz * b, h = d.groundAt(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); if (g.water(x, z).depth > 0) wet++; }
          if (!wet && (!best || hi - lo < best.r)) best = { r: hi - lo, x: px, z: pz, yaw: yw }; } }
      const p = best, yaw = best.yaw;
      g.teleport(p.x, p.z); const list = J.showcase(p.x, p.z, yaw); g.cam.yaw = yaw; g.cam.pitch = 0.62; g.cam.dist = 13; g.advance(1 / 30, 4, true);
      window.__labels = () => { document.querySelectorAll('.lbl').forEach((e) => e.remove()); const cam = g.camera, V = cam.position.constructor;
        for (const it of list) { const v = new V(it.x, d.groundAt(it.x, it.z) + 0.3, it.z).project(cam); if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue;
          const e = document.createElement('div'); e.className = 'lbl'; e.textContent = it.name || it.key; e.style.left = ((v.x * 0.5 + 0.5) * innerWidth) + 'px'; e.style.top = ((-v.y * 0.5 + 0.5) * innerHeight + 14) + 'px'; document.body.appendChild(e); } };
      return list.length; });
    await page.waitForTimeout(2500); await page.evaluate(() => { window.__game.advance(1 / 30, 1, true); window.__labels(); });
    await page.screenshot({ path: 'shots/jungle-species-1280.png' }); console.log('species lineup', n, 'types', errs.length, 'errors'); await ctx.close();
  }
  if (which === 'clip') { // walk the trail into the mango grove, pick a ripe mango, look up the valley
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }); const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE + '?quality=high&terrain=dem&reset=1'); await page.waitForFunction(() => window.__game && window.__game.jungle, null, { timeout: 120000 }); await page.waitForTimeout(1500);
    await page.addStyleTag({ content: '#hint,#teaser{display:none !important} #cap{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);font:600 18px system-ui;color:#fff;background:rgba(10,30,25,.7);padding:6px 14px;border-radius:10px;z-index:60}' });
    await page.evaluate(() => { const c = document.createElement('div'); c.id = 'cap'; document.body.appendChild(c); window.__cap = (t) => { c.textContent = t; };
      const g = window.__game, d = g.dem, N = d.trailN, k0 = Math.round(N * 0.3) - 45, p = d.trailPoint(k0); g.teleport(p.x, p.z); g.stamina = 45; window.__k = k0;
      window.__steer = (tx, tz, n) => { for (let i = 0; i < n; i++) { const a = Math.atan2(tx - g.pos.x, tz - g.pos.z); let dy = a - g.cam.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI; g.cam.yaw += dy * 0.18; g.setVirtualInput({ f: 1, s: 0 }); g.advance(1 / 30, 1, i === n - 1); } };
      g.cam.pitch = 0.12; g.cam.dist = 8; });
    const dir = 'shots/frames/jungle'; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); let f = 0;
    const snap = async () => { await page.screenshot({ path: dir + '/' + String(f++).padStart(4, '0') + '.png' }); };
    await page.evaluate(() => window.__cap('v0.8 dense jungle · walking the valley trail (2× speed)'));
    for (let i = 0; i < 110; i++) { await page.evaluate(() => { const g = window.__game, d = g.dem; const a = d.trailArc(g.pos.x, g.pos.z); let k = window.__k; while (k < d.trailN - 1 && d.trailPoint(k).s < (a ? a.s : 0) + 7) k++; window.__k = k; const t = d.trailPoint(k); window.__steer(t.x, t.z, 3); }); await snap(); }
    await page.evaluate(() => window.__cap('Into the mango grove · walk under a ripe tree to pick'));
    for (let i = 0; i < 90; i++) { const st = await page.evaluate(() => { const g = window.__game, J = g.jungle; const m = J.ripeMangoes().sort((a, b) => Math.hypot(a.x - g.pos.x, a.z - g.pos.z) - Math.hypot(b.x - g.pos.x, b.z - g.pos.z))[0];
      if (J.stats().picked.mango > 0) { g.setVirtualInput(null); g.advance(1 / 30, 2, true); return 1; } window.__steer(m.x, m.z, 2); return 0; }); await snap(); if (st) break; }
    await page.evaluate(() => window.__cap('Ripe mango! +22 stamina · the tree goes green again'));
    for (let i = 0; i < 40; i++) { await page.evaluate(() => { const g = window.__game; g.setVirtualInput(null); g.advance(1 / 30, 2, true); }); await snap(); }
    await page.evaluate(() => window.__cap('Look up the valley: kukui, java plum, ʻōhiʻa on the ridges'));
    for (let i = 0; i < 60; i++) { await page.evaluate((i) => { const g = window.__game, f = g.dem.falls; const a = Math.atan2(f.x - g.pos.x, f.z - g.pos.z); g.cam.yaw += (a - g.cam.yaw) * 0.08; g.cam.pitch = 0.12 - 0.5 * Math.min(1, i / 40); g.cam.dist = 8 - 3 * Math.min(1, i / 40); g.advance(1 / 30, 2, true); }, i); await snap(); }
    execSync('ffmpeg -y -loglevel error -framerate 20 -i ' + dir + '/%04d.png -c:v libx264 -pix_fmt yuv420p -crf 23 -movflags +faststart shots/jungle.mp4');
    fs.rmSync(dir, { recursive: true, force: true });
    const st = await page.evaluate(() => window.__game.jungle.stats().picked); console.log('jungle.mp4', f, 'frames @ 20 fps', JSON.stringify(st), errs.length, 'errors'); await ctx.close();
  }
  await browser.close();
})();
