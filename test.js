// Automated checks for the Nāpali v0 prototype.
// Usage: python3 -m http.server 8737 (in this folder), then: node test.js
// Needs playwright-core (PLAYWRIGHT_CORE env or the default path below) and Chrome.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/workspace/payrank-x-shots/node_modules/playwright-core');
const BASE = process.env.BASE || 'http://127.0.0.1:8737/index.html';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  PASS ' + msg); } else { fail++; console.log('  FAIL ' + msg); } };

async function open(browser, w, h, q = '', mobile = false) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: mobile ? 2 : 1, hasTouch: mobile, isMobile: mobile });
  const page = await ctx.newPage();
  const log = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') log.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => log.push('pageerror: ' + e.message));
  page.on('requestfailed', (r) => log.push('requestfailed: ' + r.url()));
  await page.goto(BASE + q);
  await page.waitForFunction(() => window.__game && window.__game.stats.frames > 3, null, { timeout: 90000 });
  return { ctx, page, log };
}
async function avgFps(page, ms) {
  return page.evaluate((ms) => new Promise((res) => {
    let n = 0; const t0 = performance.now();
    const f = (t) => { n++; if (t - t0 < ms) requestAnimationFrame(f); else res({ fps: n / ((t - t0) / 1000), frames: n }); };
    requestAnimationFrame(f);
  }), ms);
}
const info = (page) => page.evaluate(() => ({ calls: window.__game.stats.calls, triangles: window.__game.stats.triangles, quality: window.__game.quality }));

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ARGS });
  const results = {};
  for (const [w, h, mobile] of [[390, 844, true], [768, 1024, false], [1280, 800, false]]) {
    console.log('Viewport ' + w + 'x' + h + (mobile ? ' (touch)' : ''));
    const { ctx, page, log } = await open(browser, w, h, '', mobile);
    await page.waitForTimeout(1500);
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight, ih: innerHeight,
      joy: !document.getElementById('joy').hidden, badge: document.getElementById('badge').textContent.trim(), skill: document.getElementById('skillName').textContent }));
    ok(m.sw <= m.iw, 'no horizontal overflow (scrollWidth ' + m.sw + ' <= innerWidth ' + m.iw + ')');
    ok(m.sh <= m.ih, 'no vertical overflow (scrollHeight ' + m.sh + ' <= innerHeight ' + m.ih + ')');
    ok(m.joy === (mobile || w <= 760), 'touch joystick ' + (m.joy ? 'shown' : 'hidden') + ' as expected');
    ok(m.badge.includes('Nāpali · Hanakāpīʻai Valley'), 'title badge reads "' + m.badge.replace(/^◆\s*/, '') + '"');
    ok(/Hiking Lv 1/.test(m.skill), 'skill line "' + m.skill + '"');
    ok(log.length === 0, '0 console errors/warnings/page errors' + (log.length ? ' -> ' + log.join(' | ') : ''));
    results[w] = { ...(await info(page)) };
    await ctx.close();
  }

  console.log('Desktop: hold W for 3 s (1280x800)');
  {
    const { ctx, page, log } = await open(browser, 1280, 800);
    const a = await page.evaluate(() => window.__game.pos);
    await page.keyboard.down('w'); await page.waitForTimeout(3000);
    const mid = await page.evaluate(() => ({ p: window.__game.pos, s: window.__game.state }));
    await page.keyboard.up('w'); await page.waitForTimeout(300);
    const b = await page.evaluate(() => { const p = window.__game.pos; return { ...p, g: window.__game.ground(p.x, p.z), xp: window.__game.skills.Hiking.xp }; });
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    ok(d > 3, 'character moved ' + d.toFixed(2) + ' m (z ' + a.z.toFixed(2) + ' -> ' + b.z.toFixed(2) + '), state while held: ' + mid.s);
    ok(Math.abs(b.y - b.g) < 0.02 && Math.abs(b.y - a.y) > 0.05, 'feet follow terrain: y ' + a.y.toFixed(2) + ' -> ' + b.y.toFixed(2) + ', ground ' + b.g.toFixed(2));
    ok(b.xp > 0, 'Hiking XP gained: ' + b.xp.toFixed(1));
    // climbing: face the east valley wall and push into it
    const wall = await page.evaluate(() => {
      const g = window.__game.ground, z = -70, sl = (x) => Math.atan(Math.abs(g(x + 0.8, z) - g(x - 0.8, z)) / 1.6) * 180 / Math.PI;
      let x = 0; while (x < 80 && sl(x) < 36) x += 0.5;
      window.__game.teleport(x - 5, z); window.__game.cam.yaw = Math.PI / 2; window.__game.setVirtualInput({ f: 1, s: 0 });
      return x;
    });
    console.log('  east wall found at x=' + wall.toFixed(1) + ', pushing +x into it');
    const states = new Set(); const y0 = await page.evaluate(() => window.__game.pos.y); let maxSlope = 0;
    for (let i = 0; i < 60; i++) { await page.waitForTimeout(150); const s = await page.evaluate(() => [window.__game.state, window.__game.slope, window.__game.pos.y]); states.add(s[0]); maxSlope = Math.max(maxSlope, s[1]); }
    const y1 = await page.evaluate(() => window.__game.pos.y);
    await page.evaluate(() => window.__game.setVirtualInput(null));
    ok(states.has('Climbing'), 'climbing state reached on steep slope (states seen: ' + [...states].join(', ') + '; max slope ' + maxSlope.toFixed(0) + '°; height ' + y0.toFixed(1) + ' -> ' + y1.toFixed(1) + ')');
    // very steep cliff: find a face steeper than the block threshold and walk into it
    const cliff = await page.evaluate(() => {
      const g = window.__game.ground;
      const slope = (x, z) => Math.atan(Math.hypot(g(x + 0.8, z) - g(x - 0.8, z), g(x, z + 0.8) - g(x, z - 0.8)) / 1.6) * 180 / Math.PI;
      for (let z = -120; z < 20; z += 10) for (let x = 10; x < 85; x += 0.5) if (slope(x, z) > 62) {
        window.__game.teleport(x - 2.5, z); window.__game.cam.yaw = Math.PI / 2; window.__game.setVirtualInput({ f: 1, s: 0 });
        return { x, z, s: slope(x, z) };
      }
      return null;
    });
    const st2 = new Set(); let hy0 = await page.evaluate(() => window.__game.pos.y), hy1 = hy0;
    for (let i = 0; i < 30; i++) { await page.waitForTimeout(150); const s = await page.evaluate(() => [window.__game.state, window.__game.pos.y]); st2.add(s[0]); hy1 = s[1]; }
    await page.evaluate(() => window.__game.setVirtualInput(null));
    ok(cliff && (st2.has('Blocked') || st2.has('Sliding')), 'very steep cliff blocks or slides the character (face ' + (cliff ? cliff.s.toFixed(0) + '° at x=' + cliff.x + ', z=' + cliff.z : 'not found') + '; states: ' + [...st2].join(', ') + '; height ' + hy0.toFixed(1) + ' -> ' + hy1.toFixed(1) + ')');
    ok(log.length === 0, '0 console errors after movement' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
  }

  console.log('Mobile: touch-drag the joystick (390x844)');
  {
    const { ctx, page, log } = await open(browser, 390, 844, '', true);
    const box = await page.locator('#joy').boundingBox();
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    const cdp = await ctx.newCDPSession(page);
    const a = await page.evaluate(() => window.__game.pos);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy, id: 1 }] });
    for (let i = 1; i <= 6; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx, y: cy - i * 8, id: 1 }] }); await page.waitForTimeout(30); }
    await page.waitForTimeout(2500);
    const knob = await page.evaluate(() => getComputedStyle(document.getElementById('knob')).transform);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(300);
    const b = await page.evaluate(() => window.__game.pos);
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    ok(knob !== 'none', 'joystick knob followed the finger (' + knob + ')');
    ok(d > 2, 'joystick drag moved the character ' + d.toFixed(2) + ' m');
    ok(log.length === 0, '0 console errors on touch' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
  }

  console.log('Performance (headless Chrome, SwiftShader software WebGL)');
  for (const [w, h, mobile, q] of [[390, 844, true, '?quality=low'], [1280, 800, false, '']]) {
    const { ctx, page } = await open(browser, w, h, q, mobile);
    await page.keyboard.down('w');
    await page.waitForTimeout(1000);
    const f = await avgFps(page, 5000);
    await page.keyboard.up('w');
    const inf = await info(page);
    const dpr = await page.evaluate(() => [devicePixelRatio, window.__game && document.getElementById('c').width + 'x' + document.getElementById('c').height]);
    console.log('  ' + w + 'x' + h + ' quality=' + inf.quality + ' dpr=' + dpr[0] + ' canvas=' + dpr[1] + ': ' + f.fps.toFixed(1) + ' fps avg over 5 s (' + f.frames + ' frames), ' + inf.calls + ' draw calls, ' + inf.triangles + ' triangles');
    ok(inf.calls < 100 && inf.triangles < 300000, 'renderer.info under budget (<100 calls, <300k tris)');
    await ctx.close();
  }
  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
