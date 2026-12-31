// v0.10 real-landmark receipts: node shots-landmarks.js stills|phone|clip
// stills: each landmark from its matched camera spot and heading (in-game only) -> shots/landmark-<id>-1280.png
// phone:  a 390 px low-quality frame on the trail by the bamboo, HUD on -> shots/landmarks-390.png
// clip:   a slow dolly at every landmark, beach to falls -> shots/landmarks.mp4
const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/workspace/payrank-x-shots/node_modules/playwright-core');
const fs = require('fs'); const { execSync } = require('child_process');
const BASE = process.env.BASE || 'http://127.0.0.1:8737/index.html';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const which = process.argv[2] || 'stills';
const HIDE = 'body *:not(#c):not(#cap){visibility:hidden !important} #cap{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);font:600 18px system-ui;color:#fff;background:rgba(10,30,25,.72);padding:6px 14px;border-radius:10px;z-index:60;white-space:nowrap;visibility:visible !important}';
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ARGS }); const errs = [];
  const open = async (w, h, mob, q, css) => { const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: mob ? 2 : 1, isMobile: mob, hasTouch: mob }); const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message)); await p.goto(BASE + q); await p.waitForFunction(() => window.__game && window.__game.stats.frames > 3, null, { timeout: 180000 });
    if (css) await p.addStyleTag({ content: css });
    await p.evaluate(() => { const c = document.createElement('div'); c.id = 'cap'; document.body.appendChild(c); window.__cap = (t) => { c.textContent = t; c.style.display = t ? '' : 'none'; }; }); return { ctx, p }; };
  if (which === 'stills') {
    const { ctx, p } = await open(1280, 720, false, '?quality=high&terrain=dem&reset=1', HIDE);
    const list = await p.evaluate(() => window.__game.landmarks.list);
    for (const l of list) {
      const st = await p.evaluate((id) => { const g = window.__game; g.landmarks.shot(id); g.advance(1 / 30, 40, true); return { calls: g.stats.calls, tris: g.stats.triangles }; }, l.id);
      await p.evaluate((t) => window.__cap(t), l.name + ' · facing ' + Math.round(l.face) + '°'); await p.waitForTimeout(300);
      await p.screenshot({ path: 'shots/landmark-' + l.id + '-1280.png' }); console.log(l.id, st.calls + ' calls', st.tris + ' tris');
    }
    await ctx.close();
  }
  if (which === 'phone') {
    const { ctx, p } = await open(390, 844, true, '?quality=low&terrain=dem&reset=1', '#hint,#teaser,#toast{display:none !important}');
    const st = await p.evaluate(() => { const g = window.__game, v = g.landmarks.list.find((l) => l.id === 'bamboo').view;
      g.teleport(v.x, v.z); g.cam.yaw = Math.atan2(v.tx - v.x, v.tz - v.z); g.cam.pitch = 0.12; g.cam.dist = 5; g.advance(1 / 30, 40, true); return { calls: g.stats.calls, tris: g.stats.triangles }; });
    await p.evaluate(() => window.__cap('')); await p.waitForTimeout(400); await p.screenshot({ path: 'shots/landmarks-390.png' }); console.log('landmarks-390', st.calls + ' calls', st.tris + ' tris'); await ctx.close();
  }
  if (which === 'clip') {
    const { ctx, p } = await open(1280, 720, false, '?quality=high&terrain=dem&reset=1', HIDE);
    const list = await p.evaluate(() => window.__game.landmarks.list);
    const dir = 'shots/frames/landmarks'; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); let f = 0;
    const N = +(process.env.FRAMES || 34);
    for (const l of list) {
      await p.evaluate((t) => window.__cap(t), l.name);
      for (let i = 0; i < N; i++) {
        await p.evaluate(([id, t]) => { const g = window.__game, v = g.landmarks.list.find((q) => q.id === id).view, k = 0.18 * t;
          const pose = { x: v.x + (v.tx - v.x) * k, y: v.y + (v.ty - v.y) * k * 0.5, z: v.z + (v.tz - v.z) * k, tx: v.tx, ty: v.ty, tz: v.tz };
          if (t === 0) { g.landmarks.shot(pose); g.advance(1 / 30, 30, true); } else { g.landmarks.shot(pose); g.advance(1 / 30, 1, true); } }, [l.id, i / (N - 1)]);
        await p.screenshot({ path: dir + '/' + String(f++).padStart(4, '0') + '.png' });
      }
    }
    execSync('ffmpeg -y -loglevel error -framerate 24 -i ' + dir + '/%04d.png -c:v libx264 -pix_fmt yuv420p -crf 26 -movflags +faststart shots/landmarks.mp4');
    fs.rmSync(dir, { recursive: true, force: true }); console.log('clip frames', f); await ctx.close();
  }
  console.log('page errors', errs.length ? errs.join(' | ') : 0); await browser.close();
})();
