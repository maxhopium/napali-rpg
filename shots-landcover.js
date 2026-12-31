// v0.11 land-cover receipts: node shots-landcover.js before|after|compare|density
// before = ?landcover=0 (v0.10 lidar-only mix), after = real land cover; same camera poses (valley look-up + trail middle)
const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/workspace/payrank-x-shots/node_modules/playwright-core');
const fs = require('fs'); const { execSync } = require('child_process');
const BASE = process.env.BASE || 'http://127.0.0.1:8737/index.html';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const which = process.argv[2] || 'after';
const POSE = (where) => { const g = window.__game, d = g.dem, N = d.trailN, at = (k) => d.trailPoint(Math.max(0, Math.min(N - 1, k)));
  const k = where === 'valley' ? Math.round(N * 0.22) : Math.round(N * 0.5), p = at(k), q = at(k + 12);
  g.teleport(p.x, p.z); g.advance(1 / 30, 3, false);
  if (where === 'valley') { const f = d.falls; g.cam.yaw = Math.atan2(f.x - p.x, f.z - p.z); g.cam.dist = 4; g.cam.pitch = -0.55; }
  else { g.cam.yaw = Math.atan2(q.x - p.x, q.z - p.z); g.cam.dist = 9; g.cam.pitch = 0.16; }
  return p; };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ARGS });
  const open = async (w, h, mobile, q) => { const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: mobile ? 2 : 1, hasTouch: mobile, isMobile: mobile });
    const page = await ctx.newPage(); const errs = []; page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE + q); await page.waitForFunction(() => window.__game && window.__game.jungle && window.__game.stats.frames > 2, null, { timeout: 120000 });
    await page.addStyleTag({ content: '#hint,#toast,#teaser{display:none !important}' }); return { ctx, page, errs }; };
  if (which === 'before' || which === 'after') {
    const lc = which === 'before' ? '&landcover=0' : '';
    for (const [w, h, mob, q, poses] of [[390, 844, true, '?quality=low&terrain=dem&reset=1', ['valley', 'middle']], [1280, 720, false, '?quality=high&terrain=dem&reset=1', ['valley', 'middle']]]) {
      const { ctx, page, errs } = await open(w, h, mob, q + lc); const rows = [];
      for (const where of poses) { await page.evaluate('(' + POSE.toString() + ')(' + JSON.stringify(where) + ')'); await page.waitForTimeout(2200);
        const st = await page.evaluate(() => ({ calls: window.__game.stats.calls, tris: window.__game.stats.triangles }));
        await page.screenshot({ path: 'shots/landcover-' + which + '-' + where + '-' + w + '.png' }); rows.push(where + ' ' + st.calls + '/' + st.tris); }
      console.log(which, w, rows.join(' | '), errs.length, 'errors'); await ctx.close(); }
  }
  if (which === 'compare') { // before | after, same pose
    const hs = (a, b, o) => execSync('ffmpeg -y -loglevel error -i ' + a + ' -i ' + b + ' -filter_complex hstack=inputs=2 ' + o);
    hs('shots/landcover-before-valley-1280.png', 'shots/landcover-after-valley-1280.png', 'shots/landcover-valley-1280.png');
    hs('shots/landcover-before-middle-390.png', 'shots/landcover-after-middle-390.png', 'shots/landcover-390.png');
    console.log('composites written');
  }
  if (which === 'density') { // dump every placed plant for the top-down density map (shots/landcover-density.json)
    const pre = process.argv[3] === 'before'; // before = the v0.10 lidar-only mix, for the agreement score
    const { ctx, page, errs } = await open(1280, 720, false, '?quality=high&terrain=dem&reset=1' + (pre ? '&landcover=0' : ''));
    const out = await page.evaluate(() => { const g = window.__game, J = g.jungle, d = g.dem, tr = [];
      for (let k = 0; k < d.trailN; k += 4) { const p = d.trailPoint(k); tr.push([Math.round(p.x), Math.round(p.z)]); }
      return { species: J.species, plants: J.allPlants(), trail: tr, byLC: J.stats().byLC }; });
    fs.writeFileSync(pre ? '/tmp/landcover-density-before.json' : '/tmp/landcover-density.json', JSON.stringify(out)); console.log('plants', out.plants.length, errs.length, 'errors'); await ctx.close();
  }
  await browser.close();
})();
