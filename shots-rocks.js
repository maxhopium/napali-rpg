// v0.9 rocks receipts: node shots-rocks.js stills|clip
// stills: the same poses with ?rocks=0 (v0.8) and with rocks, side by side; clip: the hero hopping boulders at a crossing
const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/workspace/payrank-x-shots/node_modules/playwright-core');
const fs = require('fs'); const { execSync } = require('child_process');
const BASE = process.env.BASE || 'http://127.0.0.1:8737/index.html';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const which = process.argv[2] || 'stills';
const CSS = '#hint,#teaser,#toast{display:none !important} #cap{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);font:600 18px system-ui;color:#fff;background:rgba(10,30,25,.72);padding:6px 14px;border-radius:10px;z-index:60;white-space:nowrap}';
const POSE = ([which, ci]) => { const g = window.__game, d = g.dem; let px, pz, tx, tz;
  if (which === 'falls') { const f = d.falls; px = f.base.x; pz = f.base.z - 34; tx = f.base.x; tz = f.base.z; }
  else { const c = d.crossings[ci], a = d.trailArc(c.x, c.z); let best = null; for (let k = 0; k < d.trailN; k++) { const t = d.trailPoint(k); if (Math.abs(t.s - (a.s - 13)) < 2.5) { best = t; break; } } px = best.x; pz = best.z; tx = c.x; tz = c.z; }
  g.teleport(px, pz); g.cam.yaw = Math.atan2(tx - px, tz - pz); g.cam.pitch = which === 'falls' ? 0.12 : 0.32; g.cam.dist = which === 'falls' ? 9 : 7; g.advance(1 / 30, 30, true);
  return { calls: g.stats.calls, tris: g.stats.triangles }; };
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ARGS }); const errs = [];
  const open = async (w, h, mob, q) => { const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: mob ? 2 : 1, isMobile: mob, hasTouch: mob }); const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message)); await p.goto(BASE + q); await p.waitForFunction(() => window.__game && window.__game.stats.frames > 3, null, { timeout: 180000 });
    await p.addStyleTag({ content: CSS }); await p.evaluate(() => { const c = document.createElement('div'); c.id = 'cap'; document.body.appendChild(c); window.__cap = (t) => { c.textContent = t; c.hidden = !t; }; }); return { ctx, p }; };
  if (which === 'stills') {
    for (const [name, w, h, mob, q, pose] of [['rocks-crossing-1280', 1280, 800, false, '?quality=high&terrain=dem&reset=1', ['crossing', 4]], ['rocks-falls-1280', 1280, 800, false, '?quality=high&terrain=dem&reset=1', ['falls', 0]], ['rocks-390', 390, 844, true, '?quality=low&terrain=dem&reset=1', ['falls', 0]]]) {
      const parts = [];
      for (const rk of ['0', '1']) { const { ctx, p } = await open(w, h, mob, q + '&rocks=' + rk); const st = await p.evaluate(POSE, pose);
        await p.evaluate((t) => window.__cap(t), rk === '0' ? 'Before (v0.8)' : 'After: rocks + river boulders'); await p.waitForTimeout(700);
        const f = 'shots/' + name + '-' + (rk === '0' ? 'before' : 'after') + '.png'; await p.screenshot({ path: f }); parts.push(f); console.log(name, rk === '0' ? 'before' : 'after', st.calls + ' calls', st.tris + ' tris'); await ctx.close(); }
      execSync('ffmpeg -y -loglevel error -i ' + parts[0] + ' -i ' + parts[1] + ' -filter_complex hstack=inputs=2 shots/' + name + '.png'); for (const f of parts) fs.rmSync(f);
    }
  }
  if (which === 'clip') {
    const { ctx, p } = await open(1280, 720, false, '?quality=high&terrain=dem&reset=1');
    // the longest chain of hoppable boulders at any crossing (edge gaps under ~0.9 m)
    const plan = await p.evaluate(() => { const g = window.__game, d = g.dem, Rk = g.rocks; let bestChain = [], bestC = -1;
      d.crossings.forEach((c, ci) => { const rs = Rk.rocks.filter((r) => Math.hypot(r.x - c.x, r.z - c.z) < 24 && r.R >= 0.7 && r.top - d.groundAt(r.x, r.z) > 0.45 && r.kind !== 'stones');
        const adj = rs.map((a) => rs.filter((b) => b !== a && (() => { const dd = Math.hypot(a.x - b.x, a.z - b.z), gap = dd - a.R * 0.8 - b.R * 0.8; return gap > 0.2 && gap < 1.4 && Math.abs(a.top - b.top) < 0.7; })()));
        const dfs = (i, path) => { if (path.length > bestChain.length) { bestChain = path.slice(); bestC = ci; } if (path.length >= 7) return; for (const b of adj[i]) { const j = rs.indexOf(b); if (!path.includes(b)) { path.push(b); dfs(j, path); path.pop(); } } };
        rs.forEach((r, i) => dfs(i, [r])); });
      return { ci: bestC, chain: bestChain.map((r) => ({ x: r.x, z: r.z, R: r.R, top: r.top })) }; });
    console.log('chain at crossing', plan.ci, 'of', plan.chain.length, 'boulders');
    const dir = 'shots/frames/rocks'; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); let f = 0;
    const snap = async () => { await p.screenshot({ path: dir + '/' + String(f++).padStart(4, '0') + '.png' }); };
    const ch = plan.chain; await p.evaluate((ch) => { const g = window.__game, a = ch[0], b = ch[1]; g.teleport(a.x, a.z); g.cam.yaw = Math.atan2(b.x - a.x, b.z - a.z); g.cam.pitch = 0.3; g.cam.dist = 6.5; g.advance(1 / 30, 10, true); }, ch);
    await p.evaluate(() => window.__cap('v0.9 · mossy basalt boulders at a stream crossing')); for (let i = 0; i < 20; i++) { await p.evaluate(() => window.__game.advance(1 / 30, 2, true)); await snap(); }
    const landed = [];
    for (let h = 1; h < ch.length; h++) {
      await p.evaluate((t) => window.__cap(t), 'Hop ' + h + ' of ' + (ch.length - 1) + ' · jump boulder to boulder, stay dry');
      for (let i = 0; i < 26; i++) {
        const st = await p.evaluate(([a, b, i]) => { const g = window.__game, P = g.pos; const dy = Math.atan2(b.x - P.x, b.z - P.z); let e = dy - g.cam.yaw; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI; g.cam.yaw += e * 0.35;
          const db = Math.hypot(P.x - b.x, P.z - b.z); g.setVirtualInput(db > b.R * 0.35 ? { f: 1, s: 0 } : null); if (i === 3) g.press('jump'); g.advance(1 / 30, 2, true); return { db, y: P.y, top: b.top, st: g.state }; }, [ch[h - 1], ch[h], i]);
        await snap(); if (i === 25) landed.push(Math.abs(st.y - st.top) < 0.6 && st.db < ch[h].R);
      }
      await p.evaluate(() => window.__game.setVirtualInput(null));
    }
    await p.evaluate(() => window.__cap('Wet dark sides, moss on top, foam where the water runs past'));
    for (let i = 0; i < 40; i++) { await p.evaluate((i) => { const g = window.__game; g.cam.yaw += 0.03; g.cam.pitch = 0.3 + 0.1 * Math.sin(i / 10); g.advance(1 / 30, 2, true); }, i); await snap(); }
    execSync('ffmpeg -y -loglevel error -framerate 15 -i ' + dir + '/%04d.png -c:v libx264 -pix_fmt yuv420p -crf 23 -movflags +faststart shots/rocks.mp4'); fs.rmSync(dir, { recursive: true, force: true });
    console.log('rocks.mp4', f, 'frames @ 15 fps; hops landed on the next boulder:', landed.filter(Boolean).length + '/' + landed.length); await ctx.close();
  }
  console.log('errors', errs.length, errs.slice(0, 3)); await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
