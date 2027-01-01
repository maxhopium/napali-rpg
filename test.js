// Automated checks for the Nāpali v0.6 prototype.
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
  // the v0.2-v0.4 checks run on the hand-built procedural valley; the real lidar valley has its own section below
  if (!/terrain=/.test(q)) q += (q.includes('?') ? '&' : '?') + 'terrain=procedural';
  await page.goto(BASE + q);
  await page.waitForFunction((n) => window.__game && window.__game.stats.frames > n, q.includes('manual=1') ? 0 : 3, { timeout: 90000 });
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
      joy: !document.getElementById('joy').hidden, badge: document.getElementById('badge').textContent.trim(),
      skill: document.querySelector('#skills .sk.active').textContent.replace(/\s+/g, ' ').trim(),
      stam: (() => { const r = document.getElementById('stamina').getBoundingClientRect(); return r.width > 50 && r.height > 4 && r.right <= innerWidth; })(),
      hudRight: Math.max(...[...document.querySelectorAll('#hud *, #sprint, #joy')].filter((e) => getComputedStyle(e).display !== 'none' && !e.hidden).map((e) => e.getBoundingClientRect().right)) }));
    ok(m.sw <= m.iw, 'no horizontal overflow (scrollWidth ' + m.sw + ' <= innerWidth ' + m.iw + ')');
    ok(m.sh <= m.ih, 'no vertical overflow (scrollHeight ' + m.sh + ' <= innerHeight ' + m.ih + ')');
    ok(m.joy === (mobile || w <= 760), 'touch joystick ' + (m.joy ? 'shown' : 'hidden') + ' as expected');
    ok(m.badge.includes('Nāpali · Hanakāpīʻai Valley'), 'title badge reads "' + m.badge.replace(/^◆\s*/, '') + '"');
    ok(/Hike\s*Lv 1/.test(m.skill) && m.stam && m.hudRight <= m.iw, 'HUD: active skill "' + m.skill + '", stamina bar visible, all HUD inside viewport (right edge ' + Math.round(m.hudRight) + ')');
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
    ok(d > 1.5, 'character moved ' + d.toFixed(2) + ' m (z ' + a.z.toFixed(2) + ' -> ' + b.z.toFixed(2) + '), state while held: ' + mid.s);
    ok(Math.abs(b.y - b.g) < 0.02 && Math.abs(b.y - a.y) > 0.05, 'feet follow terrain: y ' + a.y.toFixed(2) + ' -> ' + b.y.toFixed(2) + ', ground ' + b.g.toFixed(2));
    ok(b.xp > 0, 'Hiking XP gained: ' + b.xp.toFixed(1));
    // climbing: face the east valley wall and push into it
    const wall = await page.evaluate(() => {
      const g = window.__game.ground, z = -350, sl = (x) => Math.atan(Math.abs(g(x + 0.8, z) - g(x - 0.8, z)) / 1.6) * 180 / Math.PI;
      let x = window.__game.valleyX(z) + 10; while (x < 400 && sl(x) < 36) x += 0.5;
      window.__game.teleport(x - 3, z); window.__game.cam.yaw = Math.PI / 2; window.__game.setVirtualInput({ f: 1, s: 0 });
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
      for (let z = -600; z < 100; z += 50) for (let x = 50; x < 425; x += 1) if (slope(x, z) > 62) {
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
    ok(d > 2, 'joystick drag moved the character ' + d.toFixed(2) + ' m in ~2.5 s (walk speed 1.4 m/s)');
    ok(log.length === 0, '0 console errors on touch' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
  }

  console.log('Scale, stamina, skills, markers, swim limit, camera (manual stepping, 1280x800)');
  {
    const { ctx, page, log } = await open(browser, 1280, 800, '?manual=1&reset=1');
    const G = (fn, arg) => page.evaluate(fn, arg);
    // real-world scale
    const sc = await G(() => { const g = window.__game; let ridge = 0, at = null;
      for (let x = -600; x <= 600; x += 4) for (let z = 0; z <= 250; z += 5) { const h = g.ground(x, z); if (h > ridge) { ridge = h; at = [x, z]; } }
      return { hh: g.hikerHeight, ridge, at }; });
    ok(Math.abs(sc.hh - 1.7) < 0.08, 'hiker stands ' + sc.hh.toFixed(2) + ' m tall (target 1.7 m)');
    ok(sc.ridge / sc.hh >= 140, 'near-coast ridge top ' + sc.ridge.toFixed(0) + ' m at x=' + sc.at[0] + ', z=' + sc.at[1] + ' = ' + (sc.ridge / sc.hh).toFixed(0) + 'x hiker height (>= 140x, from the 240 m trail climb out of the valley)');
    // stamina: sprint drains, idle regenerates, empty stamina stops the sprint
    const st = await G(() => { const g = window.__game; g.teleport(g.spawn.x, g.spawn.z); g.cam.yaw = 0;
      const s0 = g.stamina; g.setVirtualInput({ f: 1, s: 0, sprint: true }); const states = new Set();
      for (let i = 0; i < 90; i++) { g.advance(1 / 30, 1, false); states.add(g.state); }
      const s1 = g.stamina; g.setVirtualInput({ f: 0, s: 0 }); g.advance(1 / 30, 60, false); const s2 = g.stamina;
      g.stamina = 0; g.setVirtualInput({ f: 1, s: 0, sprint: true }); const st0 = new Set(); for (let i = 0; i < 30; i++) { g.advance(1 / 30, 1, false); st0.add(g.state); }
      g.setVirtualInput(null);
      return { s0, s1, s2, states: [...states], st0: [...st0], winded: document.getElementById('state').textContent };
    });
    ok(st.s1 < st.s0 - 4 && st.s1 > st.s0 - 10 && st.states.includes('Running'), 'sprinting 3 s drains stamina gently (v0.13.1: ~2.2/s, a full bar lasts ~46 s) ' + st.s0.toFixed(0) + ' -> ' + st.s1.toFixed(0) + ' (states: ' + st.states.join(', ') + ')');
    ok(st.s2 > st.s1 + 5, 'standing 2 s regenerates stamina (after the ~1 s delay) ' + st.s1.toFixed(0) + ' -> ' + st.s2.toFixed(0));
    ok(!st.st0.includes('Running'), 'at 0 stamina the sprint stops (states: ' + st.st0.join(', ') + '; HUD "' + st.winded + '")');
    // markers give XP exactly once
    const mk = await G(() => { const g = window.__game, m = g.markers.find((q) => q.kind === 'cairn');
      const xp = () => 20 * g.skills.Hiking.lv * (g.skills.Hiking.lv - 1) + g.skills.Hiking.xp; // total XP
      const a = xp(); g.teleport(m.x + 0.5, m.z); g.advance(1 / 30, 3, false); const b = xp();
      g.teleport(m.x + 30, m.z); g.advance(1 / 30, 3, false); g.teleport(m.x + 0.5, m.z); g.advance(1 / 30, 3, false); const c = xp();
      g.save(); return { a, b, c, done: m.done, id: m.id, n: g.markers.length, saved: g.loadSaved(), sparkle: g.stats.calls };
    });
    ok(mk.b - mk.a === 25 && mk.c === mk.b && mk.done, 'trail marker awards +25 Hiking XP exactly once (' + mk.a.toFixed(0) + ' -> ' + mk.b.toFixed(0) + ' -> revisit ' + mk.c.toFixed(0) + '; ' + mk.n + ' markers incl. lookout)');
    ok(/"markers":\[[^\]]*"/.test(mk.saved) && mk.saved.includes(mk.id), 'progress saved to localStorage: ' + mk.saved.slice(0, 90));
    // lookout teaser
    const lk = await G(() => { const g = window.__game, m = g.markers.find((q) => q.kind === 'lookout'); g.teleport(m.x + 1, m.z); g.advance(1 / 30, 3, false);
      return { shown: g.teaserShown, text: g.teaserText, h: g.ground(m.x, m.z) }; });
    ok(lk.shown && lk.text.includes('Kalalau Valley — locked (Hiking Lv 3)'), 'ridge lookout (' + lk.h.toFixed(0) + ' m up) shows teaser "' + lk.text + '"');
    // climbing gate (synthetic 58° plane running the real movement code)
    const c1 = await G(() => window.__game.simulateSlope({ deg: 58, climbLv: 1, seconds: 4 }));
    const c3 = await G(() => window.__game.simulateSlope({ deg: 58, climbLv: 3, seconds: 4 }));
    ok(c1.rise < 0.3 && c1.states.includes('Blocked'), '58° face blocked at Climbing Lv1 (limit ' + c1.maxClimb + '°): rise ' + c1.rise.toFixed(2) + ' m, states ' + c1.states.join(', '));
    ok(c3.rise > 1.5 && c3.states.includes('Climbing'), '58° face climbable at Climbing Lv3 (limit ' + c3.maxClimb + '°): rise ' + c3.rise.toFixed(2) + ' m in 4 s');
    const c5 = await G(() => window.__game.simulateSlope({ deg: 45, climbLv: 1, seconds: 3, stamina: 4 }));
    ok(c5.rise < 0 && c5.states.includes('Sliding'), 'out of stamina on a 45° climb the hiker slides back down (rise ' + c5.rise.toFixed(2) + ' m, states ' + c5.states.join(', ') + ')');
    // swim limit: swim straight out to sea and get turned back
    const swim = async (lv) => G((lv) => { const g = window.__game; g.setSkill('Swimming', lv);
      const x = g.spawn.x - 9; let z = 200; while (g.ground(x, z) > -1.5 && z < 600) z += 2;
      g.teleport(x, z + 4); g.cam.yaw = 0; g.setVirtualInput({ f: 1, s: 0 });
      let max = 0, hint = false, shown = false;
      for (let i = 0; i < 240; i++) { g.stamina = 100; g.advance(1 / 30, 15, false); const d = g.shore; max = Math.max(max, d); hint = hint || g.currentHint; shown = shown || g.currentShown; }
      const end = g.shore; g.setVirtualInput(null); g.setSkill('Swimming', 1);
      return { start: z + 4, max, end, hint, shown, limit: lv === 1 ? 40 : 40 + 20 * (lv - 1), state: g.state };
    }, lv);
    const s1 = await swim(1), s3 = await swim(3);
    ok(s1.max <= s1.limit + 8 && s1.hint && s1.shown, 'swim limit Lv1: pushing out to sea for 120 s peaks ' + s1.max + ' m from shore (limit ' + s1.limit + ' m), "current is too strong" hint shown');
    ok(s3.max > s1.max + 20, 'Swimming Lv3 reaches farther out: ' + s3.max + ' m (limit ' + s3.limit + ' m)');
    // camera collision: boom pointed into the valley wall, zoomed out, walking along it
    const cm = await G(() => { const g = window.__game, z = -350, gr = g.ground;
      const sl = (x) => Math.atan(Math.abs(gr(x + 0.8, z) - gr(x - 0.8, z)) / 1.6) * 180 / Math.PI;
      let x = g.valleyX(z) + 10; while (x < 400 && sl(x) < 30) x += 0.5;
      g.teleport(x - 2, z); g.cam.yaw = -Math.PI / 2; g.cam.dist = 25; g.cam.pitch = 0.05;
      let minCam = Infinity, minLos = Infinity, minBoom = Infinity;
      for (const v of [{ f: 0, s: 1 }, { f: -1, s: 0 }, { f: 0, s: -1 }, { f: 1, s: 0 }]) {
        g.setVirtualInput(v);
        for (let i = 0; i < 90; i++) { g.advance(1 / 30, 1, false); const c = g.camPos; minCam = Math.min(minCam, c.y - gr(c.x, c.z)); minLos = Math.min(minLos, g.lineOfSight()); minBoom = Math.min(minBoom, g.boom); }
      }
      // also orbit a full turn at the wall foot
      g.setVirtualInput(null);
      for (let a = 0; a < 64; a++) { g.cam.yaw = a / 64 * Math.PI * 2; g.advance(1 / 30, 2, false); const c = g.camPos; minCam = Math.min(minCam, c.y - gr(c.x, c.z)); minLos = Math.min(minLos, g.lineOfSight()); }
      g.cam.dist = 5; g.cam.pitch = 0.08;
      return { minCam, minLos, minBoom };
    });
    ok(cm.minCam >= 0.3 && cm.minLos > 0, 'camera stays above the terrain against the valley wall (min clearance ' + cm.minCam.toFixed(2) + ' m, min line-of-sight clearance ' + cm.minLos.toFixed(2) + ' m, boom pulled in to ' + cm.minBoom.toFixed(1) + ' m of 25 m)');
    ok(log.length === 0, '0 console errors in the RPG checks' + (log.length ? ' -> ' + log.join(' | ') : ''));
    // reload: progress persists
    await page.goto(BASE + '?manual=1&terrain=procedural'); await page.waitForFunction(() => window.__game && window.__game.stats.frames > 0);
    const per = await G(() => ({ xp: window.__game.skills.Hiking.xp, lv: window.__game.skills.Hiking.lv, done: window.__game.markers.filter((m) => m.done).length }));
    ok(per.done >= 1 && per.xp + per.lv > 1, 'after reload: Hiking Lv ' + per.lv + ', ' + per.xp.toFixed(0) + ' XP, ' + per.done + ' marker(s) still collected');
    await ctx.close();
  }

  console.log('River: wading, pool swimming, current, falls (manual stepping, 1280x800)');
  {
    const { ctx, page, log } = await open(browser, 1280, 800, '?manual=1&reset=1');
    const G = (fn, arg) => page.evaluate(fn, arg);
    const wd = await G(() => { const g = window.__game, z = 60, x = g.valleyX(z);
      g.teleport(x, z); g.cam.yaw = Math.PI; g.setVirtualInput({ f: 1, s: 0 });
      const a = g.pos, states = new Set(); let dmin = 9, dmax = 0, splash = false;
      for (let i = 0; i < 60; i++) { g.advance(1 / 30, 1, false); states.add(g.state); const w = g.hikerWater; dmin = Math.min(dmin, w.depth); dmax = Math.max(dmax, w.depth); splash = splash || g.splashVisible; }
      const b = g.pos; g.setVirtualInput(null);
      // same 2 s on dry ground for comparison
      g.teleport(g.spawn.x, g.spawn.z); g.setVirtualInput({ f: 1, s: 0 }); const c = g.pos; g.advance(1 / 30, 60, false); const d = g.pos; g.setVirtualInput(null);
      return { v: Math.hypot(b.x - a.x, b.z - a.z) / 2, vLand: Math.hypot(d.x - c.x, d.z - c.z) / 2, states: [...states], dmin, dmax, splash };
    });
    ok(wd.states.length === 1 && wd.states[0] === 'Wading' && wd.v < 1.0 && wd.v < wd.vLand * 0.75 && wd.dmax < 0.9 && wd.splash,
      'wading upstream in the river: ' + wd.v.toFixed(2) + ' m/s vs ' + wd.vLand.toFixed(2) + ' m/s on land, depth ' + wd.dmin.toFixed(2) + '-' + wd.dmax.toFixed(2) + ' m, states ' + wd.states.join(', ') + ', splash ripples ' + (wd.splash ? 'on' : 'off'));
    const sw = await G(() => { const g = window.__game, b = g.river.pools[1];
      g.teleport(b.x, b.z + 3); g.cam.yaw = Math.PI / 2; const xp0 = g.skills.Swimming.xp + 40 * (g.skills.Swimming.lv - 1) * g.skills.Swimming.lv / 2; const st0 = g.stamina;
      const states = new Set(); let yOff = 0;
      g.setVirtualInput({ f: 0.5, s: 0 });
      for (let i = 0; i < 150; i++) { g.advance(1 / 30, 1, false); states.add(g.state); const w = g.hikerWater; if (w.depth > 0.9) yOff = Math.max(yOff, Math.abs(g.pos.y - (w.level - 0.95))); }
      g.setVirtualInput(null);
      const xp1 = g.skills.Swimming.xp + 40 * (g.skills.Swimming.lv - 1) * g.skills.Swimming.lv / 2;
      return { states: [...states], xp: xp1 - xp0, kind: g.hikerWater.kind, depth: g.water(b.x, b.z).depth, st: g.stamina - st0, yOff };
    });
    ok(sw.states.includes('Swimming') && sw.xp > 0 && sw.st < 0 && sw.yOff < 0.01, 'swimming in a ' + sw.depth.toFixed(1) + ' m deep river pool: states ' + sw.states.join(', ') + ', +' + sw.xp.toFixed(2) + ' Swimming XP, stamina ' + sw.st.toFixed(0) + ', floating at the pool surface');
    const cu = await G(() => { const g = window.__game, z = 0, x = g.valleyX(z);
      g.teleport(x, z); g.setVirtualInput(null); const a = g.pos; g.advance(1 / 30, 90, false); const b = g.pos;
      return { dz: b.z - a.z, dx: b.x - a.x, depth: g.water(a.x, a.z).depth };
    });
    ok(cu.dz > 0.4, 'the current carries an idle hiker downstream: ' + cu.dz.toFixed(2) + ' m toward the sea in 3 s (depth ' + cu.depth.toFixed(2) + ' m)');
    const fa = await G(() => { const g = window.__game, f = g.river.falls, pl = g.river.plunge;
      // a reachable spot on the plunge-pool bank, then swim into the pool from it
      let bank = null;
      for (let a = 0; a < 64 && !bank; a++) { const ang = a / 64 * Math.PI * 2; for (const rr of [pl.r + 2, pl.r + 4, pl.r + 6]) { const x = pl.x + Math.sin(ang) * rr, z = pl.z + Math.cos(ang) * rr; if (g.reachable(x, z) && g.water(x, z).depth < 0.1) { bank = { x, z }; break; } } }
      let reached = false;
      if (bank) { g.teleport(bank.x, bank.z); const dx = pl.x - bank.x, dz = pl.z - bank.z, l = Math.hypot(dx, dz);
        // camera yaw so 'forward' points at the pool centre
        g.cam.yaw = Math.atan2(dx / l, dz / l); g.setVirtualInput({ f: 1, s: 0 });
        for (let i = 0; i < 40 && !reached; i++) { g.advance(1 / 30, 15, false); reached = g.state === 'Swimming'; }
        g.setVirtualInput(null); }
      return { h: f.height, top: f.top, depth: pl.depth, dmax: g.water(pl.x, pl.z).depth, bank, reached, tris: g.river.triangles, cascades: g.river.cascades.length, pools: g.river.pools.length };
    });
    ok(fa.h > 85 && fa.h < 95 && fa.dmax > 2.5, 'waterfall ' + fa.h.toFixed(0) + ' m tall (Hanakāpīʻai Falls ~91 m) over a ' + fa.dmax.toFixed(1) + ' m deep plunge pool; ' + fa.pools + ' swimmable pools, ' + fa.cascades + ' cascades');
    ok(!!fa.bank && fa.reached, 'plunge pool reachable on foot from the spawn (bank at x=' + (fa.bank ? fa.bank.x.toFixed(0) + ', z=' + fa.bank.z.toFixed(0) : '-') + ') and swimmable: ' + (fa.reached ? 'swimming reached' : 'not reached'));
    ok(log.length === 0, '0 console errors in the river checks' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
  }


  console.log('Rope swings: grab, swing, release, land (manual stepping, 1280x800)');
  {
    const { ctx, page, log } = await open(browser, 1280, 800, '?manual=1&reset=1');
    const G = (fn, arg) => page.evaluate(fn, arg);
    const lay = await G(() => { const g = window.__game;
      const segDist = (p, a, b) => { const ab = [b.x - a.x, b.y - a.y, b.z - a.z], ap = [p.x - a.x, p.y - a.y, p.z - a.z];
        const t = Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / (ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2)));
        return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t); };
      return g.swings.map((s, i) => { const A = s.anchor, e = g.ropeEnd(i);
        return { span: s.D + s.farEdge, limbGap: segDist({ x: A.x, y: A.y, z: A.z }, s.limb.mid, s.limb.to), deep: g.water(s.pool.x, s.pool.z).depth,
          ropeLen: Math.hypot(e.x - A.x, e.y - A.y, e.z - A.z), L: s.ropeL, tieOff: e.y - s.deck.top, hooked: e.hooked }; }); });
    ok(lay.length >= 2 && lay.length <= 3 && lay.every((q) => q.span >= 18 && q.deep > 0.9),
      lay.length + ' rope swings over river pools: bank-to-bank ' + lay.map((q) => q.span.toFixed(0) + ' m').join(', ') + ', pool depth under the rope ' + lay.map((q) => q.deep.toFixed(1) + ' m').join(', '));
    ok(lay.every((q) => q.limbGap < 0.5 && Math.abs(q.ropeLen - q.L) < 0.01 && q.hooked && q.tieOff > 0.2 && q.tieOff < 0.9),
      'each rope is lashed under its limb (anchor ' + lay.map((q) => q.limbGap.toFixed(2)).join('/') + ' m from the limb axis), ' + lay[0].L + ' m long, resting tied off at the deck post');
    const bn = await G(() => { const g = window.__game, b = g.banyans[0], s = g.swings[0];
      // walk straight at the banyan trunk from 8 m out: the fused trunk is solid
      const dx = -s.u.x, dz = -s.u.z; g.teleport(b.x + dx * 8 + s.vv.x * 2, b.z + dz * 8 + s.vv.z * 2);
      let p = g.pos; g.cam.yaw = Math.atan2(b.x - p.x, b.z - p.z); g.setVirtualInput({ f: 1, s: 0 }); let minD = 99;
      for (let i = 0; i < 240; i++) { g.advance(1 / 30, 1, false); p = g.pos; minD = Math.min(minD, Math.hypot(p.x - b.x, p.z - b.z)); }
      g.setVirtualInput(null);
      return { n: g.banyans.length, heroes: g.banyans.filter((q) => q.hero).length, minD, tris: g.swingTris }; });
    ok(bn.n === 7 && bn.heroes === 3 && bn.minD >= 2.2, 'banyans: ' + bn.heroes + ' rope-swing banyans + ' + (bn.n - bn.heroes) + ' scattered in the valley, all in one merged mesh + outline (' + bn.tris + ' tris at this quality); walking into the trunk stops ' + bn.minD.toFixed(1) + ' m from its centre');
    const pr = await G(() => { const g = window.__game, s = g.swings[0];
      g.teleport(s.pool.x - s.u.x * 40, s.pool.z - s.u.z * 40); g.advance(1 / 30, 3);
      const far = { prompt: g.promptShown, near: g.swing.near };
      g.teleport(s.grabAt.x, s.grabAt.z); g.advance(1 / 30, 3);
      return { far, near: g.swing.near, prompt: g.promptShown, text: g.promptText, grab: g.grabShown }; });
    ok(!pr.far.prompt && pr.near === 'swing0' && pr.prompt && pr.text === 'E to grab' && !pr.grab,
      'grab prompt: hidden 40 m away, shows "' + pr.text + '" at the launch deck (desktop: no touch button)');
    const gr = await G(() => { const g = window.__game, s = g.swings[0];
      g.action(); g.advance(1 / 30, 1, false); const mount = g.swing.mode;
      g.advance(1 / 30, 10, false);
      const p = g.pos, A = s.anchor, e = g.ropeEnd(0);
      const hands = Math.hypot(e.x - A.x, e.y - A.y, e.z - A.z), feetToHands = Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z);
      // the hands hang on the rope circle and the feet sit straight down the rope line from them
      const rx = (e.x - A.x) / hands, ry = (e.y - A.y) / hands, rz = (e.z - A.z) / hands;
      const along = ((p.x - A.x) * rx + (p.y - A.y) * ry + (p.z - A.z) * rz);
      return { mount, mode: g.swing.mode, state: g.state, hands, feetToHands, along, L: s.ropeL, hang: s.hang, text: g.promptText, th: g.swing.th }; });
    ok(gr.mount === 'mount' && gr.mode === 'swing' && gr.state === 'Swinging' && Math.abs(gr.hands - gr.L) < 0.01 && Math.abs(gr.feetToHands - gr.hang) < 0.01 && Math.abs(gr.along - gr.L - gr.hang) < 0.01 && gr.text === 'E to let go',
      'grab: hiker hops onto the rope and hangs from its end (hands ' + gr.hands.toFixed(2) + ' m from the limb, feet ' + gr.feetToHands.toFixed(2) + ' m below the hands on the rope line), state ' + gr.state + ', prompt "' + gr.text + '"');
    // a real pendulum: energy is conserved (minus a little air drag), so speed at the bottom matches the drop from the launch angle
    const pe = await G(() => { const g = window.__game, s = g.swings[0], L = s.ropeL;
      const th0 = g.swing.th, w0 = g.swing.w; let ths = [], minAbs = 9, wBottom = 0, peak = -9, tPeak = 0, t = 0, crossed = 0, tCross = [];
      let prev = th0;
      for (let i = 0; i < 660; i++) { g.advance(1 / 60, 1, false); t += 1 / 60; const th = g.swing.th;
        if (Math.abs(th) < minAbs) { minAbs = Math.abs(th); wBottom = Math.abs(g.swing.w); }
        if ((prev < 0) !== (th < 0)) tCross.push(t); prev = th; if (th > peak) { peak = th; tPeak = t; } }
      const vPred = Math.sqrt((L * w0) ** 2 + 2 * 9.8 * L * (1 - Math.cos(th0)));
      const mode = g.swing.mode; g.action(); let q = 0; while (g.swing.mode !== 'none' && q < 900) { g.advance(1 / 60, 1, false); q++; }
      return { th0: th0 * 57.3, peak: peak * 57.3, vBottom: wBottom * L, vPred, period: tCross.length > 1 ? 2 * (tCross[1] - tCross[0]) : 0, mode }; });
    ok(pe.mode === 'swing' && Math.abs(pe.vBottom - pe.vPred) / pe.vPred < 0.06 && pe.peak > 40 && pe.period > 5 && pe.period < 8.5,
      'pendulum arc (g = 9.8, light air drag): from ' + pe.th0.toFixed(0) + '° the hands reach ' + pe.vBottom.toFixed(2) + ' m/s at the bottom (energy predicts ' + pe.vPred.toFixed(2) + '), swing up to ' + pe.peak.toFixed(0) + '°, period ' + pe.period.toFixed(2) + ' s');
    // let go on the way up toward the far bank -> projectile -> land on the far bank, +Climbing XP
    const swingTo = (si, when) => G(([si, when]) => { const g = window.__game, s = g.swings[si];
      g.teleport(s.grabAt.x, s.grabAt.z); g.advance(1 / 30, 300, false); g.advance(1 / 30, 2, false);
      const xp0 = g.skills.Climbing.xp + 40 * (g.skills.Climbing.lv - 1) * g.skills.Climbing.lv / 2;
      g.action(); g.advance(1 / 30, 12, false);
      let n = 0; while (n < 400 && !(when === 'bottom' ? Math.abs(g.swing.th) < 0.05 : (g.swing.w > 0 && g.swing.th > 0.5))) { g.advance(1 / 120, 1, false); n++; }
      const thR = g.swing.th, before = g.pos; g.action(); g.advance(1 / 120, 1, false);
      const mode = g.swing.mode, v = g.swingVel, after = g.pos, airState = g.state;
      let k = 0; while (g.swing.mode !== 'none' && k < 600) { g.advance(1 / 60, 1, false); k++; }
      const landed = g.swing.last, landState = g.state; g.advance(1 / 30, 15, false);
      const xp1 = g.skills.Climbing.xp + 40 * (g.skills.Climbing.lv - 1) * g.skills.Climbing.lv / 2;
      return { thR: thR * 57.3, mode, airState, v, jump: Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z), landed, landState, stateAfter: g.state, xp: xp1 - xp0,
        depth: g.hikerWater.depth, flight: k / 60, toast: document.getElementById('toast').textContent, swimXp: g.skills.Swimming.xp }; }, [si, when]);
    const far = [];
    for (let si = 0; si < lay.length; si++) far.push(await swingTo(si, 'late'));
    const f0 = far[0];
    ok(f0.mode === 'air' && f0.airState === 'Airborne' && Math.hypot(f0.v.x, f0.v.z) > 2 && f0.jump < 0.2,
      'release: letting go at ' + f0.thR.toFixed(0) + '° launches the hiker as a projectile (' + Math.hypot(f0.v.x, f0.v.z).toFixed(1) + ' m/s across, ' + f0.v.y.toFixed(1) + ' m/s up), no position jump');
    ok(far.every((q) => q.landed && q.landed.outcome === 'far' && q.xp === 12 && q.depth < 0.15 && q.landState !== 'Swimming'),
      'landing: every swing (' + far.length + ') clears the pool and lands on the far bank ' + far.map((q) => q.landed ? q.landed.off.toFixed(1) + ' m out' : '-').join(', ') + ' after ' + far.map((q) => q.flight.toFixed(2) + ' s').join('/') + ' of flight, +' + f0.xp + ' Climbing XP each, toast "' + f0.toast + '"');
    const early = await swingTo(0, 'bottom');
    ok(early.landed && early.landed.outcome === 'water' && early.landState === 'Swimming' && early.stateAfter === 'Swimming' && early.depth > 0.9 && early.xp === 0,
      'early release at the bottom of the arc drops into the ' + early.depth.toFixed(1) + ' m pool: outcome ' + (early.landed && early.landed.outcome) + ', state ' + early.stateAfter + ' (normal swim takes over), no swing XP');
    const pu = await G(() => { const g = window.__game, s = g.swings[0];
      const run = (pump) => { g.teleport(s.grabAt.x, s.grabAt.z); g.advance(1 / 30, 300, false); g.advance(1 / 30, 2, false); g.action(); g.advance(1 / 30, 12, false);
        const fx = Math.sin(g.cam.yaw), fz = Math.cos(g.cam.yaw), along = fx * s.u.x + fz * s.u.z; let peak = 0;
        for (let i = 0; i < 360; i++) { if (pump) { const dir = Math.sign(g.swing.w) || 1; g.setVirtualInput({ f: dir * Math.sign(along || 1), s: 0 }); } g.advance(1 / 60, 1, false); if (i > 200) peak = Math.max(peak, Math.abs(g.swing.th)); }
        g.setVirtualInput(null); g.action(); let k = 0; while (g.swing.mode !== 'none' && k < 900) { g.advance(1 / 60, 1, false); k++; } return peak * 57.3; };
      g.cam.yaw = Math.atan2(s.u.x, s.u.z); return { still: run(false), pumped: run(true) }; });
    ok(pu.pumped > pu.still + 3, 'pumping with forward/back builds the arc: ' + pu.still.toFixed(0) + '° -> ' + pu.pumped.toFixed(0) + '° peak after 3 s');
    ok(log.length === 0, '0 console errors in the rope swing checks' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
  }
  {
    console.log('Rope swing touch layout (390x844)');
    const { ctx, page, log } = await open(browser, 390, 844, '?manual=1&reset=1', true);
    const tl = await page.evaluate(() => { const g = window.__game, s = g.swings[0];
      g.teleport(s.grabAt.x, s.grabAt.z); g.advance(1 / 30, 3);
      const R = (id) => document.getElementById(id).getBoundingClientRect();
      const a = R('grab'), j = R('joy'), sp = R('sprint');
      const hit = (p, q) => !(p.right <= q.left || q.right <= p.left || p.bottom <= q.top || q.bottom <= p.top);
      return { grab: g.grabShown, prompt: g.promptShown, label: document.getElementById('grab').textContent, overlapJoy: hit(a, j), overlapSprint: hit(a, sp), inside: a.left >= 0 && a.right <= innerWidth && a.top >= 0 && a.bottom <= innerHeight, size: Math.round(a.width), sw: document.documentElement.scrollWidth, iw: innerWidth }; });
    ok(tl.grab && !tl.prompt && tl.label === 'Grab' && !tl.overlapJoy && !tl.overlapSprint && tl.inside && tl.size >= 64 && tl.sw <= tl.iw,
      'touch: "' + tl.label + '" button (' + tl.size + ' px) shown at the deck, clear of the joystick and sprint button, inside the viewport, no overflow (' + tl.sw + ' <= ' + tl.iw + ')');
    // tap Grab, then tap again to let go, with a real touch
    const box = await page.locator('#grab').boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.evaluate(() => window.__game.advance(1 / 30, 30, false));
    const t1 = await page.evaluate(() => ({ mode: window.__game.swing.mode, label: document.getElementById('grab').textContent }));
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.evaluate(() => window.__game.advance(1 / 30, 1, false));
    const t2 = await page.evaluate(() => window.__game.swing.mode);
    ok(t1.mode === 'swing' && t1.label === 'Let go' && t2 === 'air', 'touch: tap Grab -> swinging (button now "' + t1.label + '"), tap again -> let go (' + t2 + ')');
    ok(log.length === 0, '0 console errors in the touch rope checks' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
  }

  console.log('v0.4 movement: swing momentum, grass slides, dives, combos, juice (manual stepping, 1280x800)');
  {
    const { ctx, page, log } = await open(browser, 1280, 800, '?manual=1&reset=1');
    const G = (fn, arg) => page.evaluate(fn, arg);
    // shared in-page helpers
    await G(() => { const g = window.__game;
      window.__t = {
        hs: () => Math.hypot(g.vel.x, g.vel.z),
        swingOut(si, when, input, diveHeld) { const s = g.swings[si];
          g.teleport(s.grabAt.x, s.grabAt.z); g.advance(1 / 30, 300, false); g.advance(1 / 30, 2, false);
          g.cam.yaw = Math.atan2(s.u.x, s.u.z); g.action(); g.advance(1 / 30, 12, false);
          let n = 0; while (n < 400 && !(when === 'bottom' ? Math.abs(g.swing.th) < 0.05 : (g.swing.w > 0 && g.swing.th > 0.5))) { g.advance(1 / 120, 1, false); n++; }
          g.setVirtualInput(diveHeld ? { f: 0, s: 0, dive: true } : null);
          g.action(); g.advance(1 / 120, 1, false); const rel = g.swingVel;
          g.setVirtualInput(input || null);
          let k = 0; while (g.swing.mode !== 'none' && k < 600) { g.advance(1 / 60, 1, false); k++; }
          return { rel: Math.hypot(rel.x, rel.z), last: g.swing.last }; },
        edge(si, back) { const s = g.swings[si], P = s.pool;
          for (let d = 2; d < 40; d += 0.5) { const x = P.x - s.u.x * d, z = P.z - s.u.z * d; if (g.water(x, z).depth < 0.02) return { x: x - s.u.x * back, z: z - s.u.z * back, yaw: Math.atan2(s.u.x, s.u.z) }; } },
        slopeStart() { const z = -470; return { x: g.valleyX(z) + 95, z }; },
      }; });
    const mo = await G(() => { const g = window.__game, T = window.__t, out = {};
      for (const hold of [true, false]) {
        const r = T.swingOut(0, 'late', hold ? { f: 1, s: 0 } : null);
        g.advance(1 / 30, 3, false); const sp3 = T.hs(), st = g.state; let minSp = 99;
        for (let i = 0; i < 24; i++) { g.advance(1 / 30, 1, false); minSp = Math.min(minSp, T.hs()); }
        g.setVirtualInput(null);
        out[hold ? 'hold' : 'free'] = { outcome: r.last && r.last.outcome, rel: r.rel, sp3, st, minSp, sp27: T.hs(), state: g.state };
      } return out; });
    ok(mo.hold.outcome === 'far' && mo.hold.sp3 > 5 && mo.hold.minSp > 4 && mo.hold.st === 'Running',
      'swing momentum: released at ' + mo.hold.rel.toFixed(1) + ' m/s, holding forward on landing carries straight into a run (' + mo.hold.sp3.toFixed(1) + ' m/s 0.1 s after touchdown, never below ' + mo.hold.minSp.toFixed(1) + ' m/s over the next 0.8 s, state ' + mo.hold.st + '), no stop');
    ok(mo.free.outcome === 'far' && mo.free.sp3 > 3 && mo.free.sp27 < mo.free.sp3 && mo.free.st === 'Skidding',
      'no input on landing: the hiker skids out the momentum (' + mo.free.sp3.toFixed(1) + ' -> ' + mo.free.sp27.toFixed(1) + ' m/s, state ' + mo.free.st + ') instead of stopping dead');
    const sl = await G(() => { const g = window.__game, T = window.__t, p0 = T.slopeStart();
      g.teleport(p0.x, p0.z); g.advance(1 / 30, 2, false);
      const deg = g.slopeDeg(p0.x, p0.z), can = g.move.canSlide;
      g.press('slide'); g.advance(1 / 30, 1, false); const st = g.state, v0 = g.move.slideSpeed;
      g.advance(1 / 30, 30, false); const v1 = g.move.slideSpeed, dust = g.fx.dust, st1 = g.state;
      let k = 0; while (g.move.mode === 'slide' && k < 900) { g.advance(1 / 30, 1, false); k++; }
      const end = g.move.last, endSlope = g.slopeDeg(g.pos.x, g.pos.z);
      // flat ground refuses a slide
      g.press('slide'); g.advance(1 / 30, 1, false);
      return { deg, can, st, st1, v0, v1, dust, end, endSlope, t: k / 30, flatRefuse: g.move.mode === 'none' && g.move.last.name === 'noSlide', toast: document.getElementById('toast').textContent }; });
    ok(sl.can && sl.st === 'Slide' && sl.v1 > sl.v0 + 3 && sl.dust > 0,
      'grass slide: C on a ' + sl.deg.toFixed(0) + '° grass slope starts a slide (state ' + sl.st + '), speed builds with the slope ' + sl.v0.toFixed(1) + ' -> ' + sl.v1.toFixed(1) + ' m/s in 1 s, ' + sl.dust + ' dust particles live');
    ok(sl.end && sl.end.name === 'slideLand' && sl.end.how === 'land' && sl.end.dist > 20 && sl.endSlope < 12 && sl.flatRefuse,
      'slide ends by itself on flatter ground (' + (sl.end && sl.end.dist.toFixed(0)) + ' m slide in ' + sl.t.toFixed(1) + ' s, stopped on ' + sl.endSlope.toFixed(0) + '°); pressing slide on flat ground is refused ("' + sl.toast + '")');
    const st2 = await G(() => { const g = window.__game, T = window.__t, p0 = T.slopeStart();
      g.teleport(p0.x, p0.z); g.advance(1 / 30, 2, false); g.press('slide'); g.advance(1 / 30, 1, false);
      g.cam.yaw = Math.atan2(g.move.vel.x, g.move.vel.z);
      const h0 = Math.atan2(g.move.vel.x, g.move.vel.z); g.setVirtualInput({ f: 0, s: 1 }); g.advance(1 / 30, 15, false); g.setVirtualInput(null);
      const h1 = Math.atan2(g.move.vel.x, g.move.vel.z), sp = g.move.slideSpeed;
      g.press('jump'); g.advance(1 / 60, 1, false); const air = g.move.mode + '/' + g.move.kind, ev = g.move.last.name;
      let k = 0; while (g.move.mode === 'air' && k < 300) { g.advance(1 / 60, 1, false); k++; }
      return { turn: Math.abs(((h1 - h0 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * 57.3, sp, air, ev, landed: g.move.last.name, after: g.move.mode, combo: g.combo.moves }; });
    ok(st2.turn > 8 && st2.air === 'air/slidejump' && st2.ev === 'slideJump' && st2.landed === 'land',
      'slide steers (' + st2.turn.toFixed(0) + '° turn in 0.5 s of side input) and ends with a jump: Space launches a slide jump at ' + st2.sp.toFixed(1) + ' m/s and lands back on its feet');
    const dv = await G(() => { const g = window.__game, T = window.__t, e = T.edge(0, 1.2);
      g.teleport(e.x, e.z); g.facing = e.yaw; g.advance(1 / 30, 1, false); g.facing = e.yaw;
      const avail = g.move.diveAvailable, label = document.getElementById('jump').textContent, xp0 = g.skills.Swimming.xp;
      g.press('jump'); g.advance(1 / 60, 1, false); const m1 = g.move.mode + '/' + g.move.kind;
      let k = 0, peak = -1e9; const y0 = g.pos.y; while (g.move.mode !== 'none' && k < 300) { g.advance(1 / 60, 1, false); peak = Math.max(peak, g.pos.y); k++; }
      return { avail, label, m1, arc: peak - y0, last: g.move.last, state: g.state, depth: g.hikerWater.depth, spray: g.fx.spray, kick: g.fx.fovKick, xp: g.skills.Swimming.xp - xp0, t: k / 60 }; });
    ok(dv.avail && dv.m1 === 'air/dive' && dv.arc > 0.3 && dv.last.name === 'dive' && dv.state === 'Swimming' && dv.depth > 0.9 && dv.spray > 20 && dv.kick > 0,
      'deep-pool dive: Space at the edge of a ' + dv.depth.toFixed(1) + ' m pool arcs in (' + dv.arc.toFixed(1) + ' m above the bank, ' + dv.t.toFixed(2) + ' s), big splash (' + dv.spray + ' spray particles, ' + dv.kick.toFixed(1) + '° FOV punch) and hands off to swimming (state ' + dv.state + '), +' + dv.xp + ' Swimming XP');
    const sh = await G(() => { const g = window.__game; let f = null;
      for (let z = 50; z > -800 && !f; z -= 7) { const cx = g.valleyX(z);
        for (let off = -30; off < 30; off += 0.5) { if (g.water(cx + off, z).depth < 0.01 && g.water(cx + off + 3, z).depth > 0.1 && g.water(cx + off + 4.5, z).depth < 1.0 && g.water(cx + off + 6, z).depth < 1.0) { f = { x: cx + off - 1, z }; break; } } }
      g.teleport(f.x, f.z); g.facing = Math.PI / 2; g.advance(1 / 30, 1, false); g.facing = Math.PI / 2;
      const avail = g.move.diveAvailable; let maxD = 0; for (let d = 1; d < 6; d += 0.5) maxD = Math.max(maxD, g.water(f.x + d, f.z).depth);
      g.press('jump'); g.advance(1 / 60, 1, false); const mode = g.move.mode, state = g.state, toast = document.getElementById('toast').textContent;
      g.advance(1 / 30, 30, false); return { avail, maxD, mode, state, toast, after: g.move.mode, swim: g.state === 'Swimming' }; });
    ok(!sh.avail && sh.mode === 'stumble' && sh.state === 'Stumble' && sh.after === 'none' && !sh.swim,
      'shallow water refuses the dive: next to a ' + sh.maxD.toFixed(1) + ' m riffle, Space gives a stumble ("' + sh.toast + '"), not a dive, then normal control returns');
    const sd = await G(() => { const g = window.__game, T = window.__t;
      const r = T.swingOut(0, 'bottom', null, true); return { outcome: r.last && r.last.outcome, state: g.state, combo: g.combo.moves }; });
    ok(sd.outcome === 'dive' && sd.state === 'Swimming', 'swing release over the pool while holding dive: outcome "' + sd.outcome + '" (a dive, not a flop), state ' + sd.state);
    const ms = await G(() => { const g = window.__game, T = window.__t, xp0 = g.skills.Swimming.xp + 40 * (g.skills.Swimming.lv - 1) * g.skills.Swimming.lv / 2;
      const r = T.swingOut(0, 'bottom', null, false);
      const toast = document.getElementById('toast').textContent, xp1 = g.skills.Swimming.xp + 40 * (g.skills.Swimming.lv - 1) * g.skills.Swimming.lv / 2;
      return { outcome: r.last && r.last.outcome, toast, xp: Math.round((xp1 - xp0) * 10) / 10, spray: g.fx.spray, combo: g.combo }; });
    ok(ms.outcome === 'water' && /Ploop|splash|Sort of|Graceful|Belly/i.test(ms.toast) && ms.xp >= 2 && ms.xp <= 3 && ms.spray > 30 && ms.combo.count === 0,
      'missed swing is a comic splash: toast "' + ms.toast + '", +' + ms.xp + ' consolation Swimming XP, ' + ms.spray + ' spray particles, combo softly reset');
    const cb = await G(async () => { const g = window.__game, T = window.__t, p0 = T.slopeStart();
      // chain: slide -> slide jump -> slide again -> slide landing
      g.teleport(p0.x, p0.z); g.advance(1 / 30, 2, false); g.press('slide'); g.advance(1 / 30, 15, false);
      g.press('jump'); g.advance(1 / 60, 1, false); let k = 0; while (g.move.mode === 'air' && k < 300) { g.advance(1 / 60, 1, false); k++; }
      const afterJump = g.combo.count; g.press('slide'); g.advance(1 / 30, 1, false); const resl = g.move.mode;
      k = 0; while (g.move.mode === 'slide' && k < 900) { g.advance(1 / 30, 1, false); k++; }
      const chained = g.combo, shown = document.getElementById('combo').className;
      g.advance(1 / 30, 3, false); const mult = g.combo.mult;
      // idle: the combo drains and resets
      g.advance(1 / 30, 75, false);
      const reset = g.combo, lostTxt = document.getElementById('combo').textContent.replace(/\s+/g, ' ').trim();
      // unit check of the window with the module itself
      const { Combo } = await import('./src/combo.js');
      const c = new Combo(); c.add('a'); c.update(1.0, { inMove: false, speed: 0.5 * 0 + 3 }); c.add('b'); const inWin = c.count;
      c.update(1.6, { inMove: false, speed: 1.5 }); const outWin = c.count; c.add('c');
      const c2 = new Combo(); c2.add('a'); c2.update(5, { inMove: true, speed: 0 }); c2.add('b'); const paused = c2.count;
      return { afterJump, resl, chained, shown, mult, reset, lostTxt, inWin, outWin, paused, restart: c.count }; });
    ok(cb.afterJump >= 1 && cb.resl === 'slide' && cb.chained.count >= 2 && cb.chained.moves.includes('slidejump') && cb.chained.moves.includes('slide') && /show/.test(cb.shown) && cb.mult > 1,
      'combo: slide jump + slide landing chained in the window -> ×' + cb.chained.count + ' (' + cb.chained.moves.join(' > ') + '), HUD pill shown, XP ×' + cb.mult.toFixed(1));
    ok(cb.reset.count === 0 && cb.reset.lost >= 1 && /combo lost/.test(cb.lostTxt) && cb.inWin === 2 && cb.outWin === 0 && cb.restart === 1 && cb.paused === 2,
      'combo resets after standing idle ("' + cb.lostTxt + '"); module check: a move 1.0 s later chains (×' + cb.inWin + '), a 1.6 s gap drops it (' + cb.outWin + '), and the window pauses mid-move (×' + cb.paused + ')');
    const xm = await G(() => { const g = window.__game; return { m: g.combo.mult, cap: (() => { return null; })() }; });
    // audio: unlocked by the first key press, mute with M
    await page.keyboard.press('ArrowLeft');
    const au0 = await G(() => window.__game.audio);
    await page.keyboard.press('m'); const au1 = await G(() => ({ ...window.__game.audio, btn: document.getElementById('mute').getAttribute('aria-pressed') }));
    await page.click('#mute'); const au2 = await G(() => ({ ...window.__game.audio, btn: document.getElementById('mute').getAttribute('aria-pressed') }));
    const played = Object.entries(au0.played).filter(([, n]) => n > 0).map(([k, n]) => k + ' ' + n).join(', ');
    ok(au0.ready && !au0.muted && au1.muted && au1.btn === 'true' && !au2.muted && au2.btn === 'false',
      'WebAudio: context starts on the first key press (no autoplay), M mutes (button aria-pressed=' + au1.btn + '), the HUD button unmutes; sounds synthesized so far: ' + (played || 'none'));
    ok(log.length === 0, '0 console errors / failed requests in the v0.4 movement checks' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
  }
  {
    console.log('v0.4 touch buttons (390x844)');
    const { ctx, page, log } = await open(browser, 390, 844, '?manual=1&reset=1', true);
    const lay = await page.evaluate(() => { const R = (id) => document.getElementById(id).getBoundingClientRect();
      const ids = ['joy', 'sprint', 'grab', 'jump', 'slide', 'mute', 'combo'];
      document.getElementById('grab').style.display = 'block'; // force the contextual Grab button on to check it too
      document.getElementById('combo').className = 'show';
      const r = Object.fromEntries(ids.map((i) => [i, R(i)]));
      const hit = (p, q) => !(p.right <= q.left || q.right <= p.left || p.bottom <= q.top || q.bottom <= p.top);
      const pairs = []; for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) if (hit(r[ids[a]], r[ids[b]])) pairs.push(ids[a] + '/' + ids[b]);
      if (hit(r.mute, r.combo)) pairs.push('mute/combo');
      const inside = ids.every((i) => r[i].left >= 0 && r[i].right <= innerWidth && r[i].top >= 0 && r[i].bottom <= innerHeight);
      const vis = ['jump', 'slide', 'mute'].every((i) => r[i].width > 0);
      document.getElementById('grab').style.display = ''; document.getElementById('combo').className = '';
      return { pairs, inside, vis, sizes: ['jump', 'slide'].map((i) => Math.round(r[i].width)), sw: document.documentElement.scrollWidth, iw: innerWidth }; });
    ok(lay.vis && lay.pairs.length === 0 && lay.inside && lay.sizes.every((s) => s >= 64) && lay.sw <= lay.iw,
      'touch: Jump/Dive and Slide buttons (' + lay.sizes.join('/') + ' px) shown, no overlap among joystick, Sprint, Grab, Jump, Slide (and mute vs combo pill)' + (lay.pairs.length ? ' OVERLAP: ' + lay.pairs.join(',') : '') + ', all inside the viewport, no overflow (' + lay.sw + ' <= ' + lay.iw + ')');
    const tap = async (id) => { const b = await page.locator('#' + id).boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
    await page.evaluate(() => { const g = window.__game, z = -470; g.teleport(g.valleyX(z) + 95, z); g.advance(1 / 30, 2, false); });
    await tap('slide'); await page.evaluate(() => window.__game.advance(1 / 30, 10, false));
    const t1 = await page.evaluate(() => ({ mode: window.__game.move.mode, sp: window.__game.move.slideSpeed }));
    await tap('jump'); await page.evaluate(() => window.__game.advance(1 / 60, 1, false));
    const t2 = await page.evaluate(() => window.__game.move.kind);
    await page.evaluate(() => { const g = window.__game, s = g.swings[0], P = s.pool; let e;
      for (let d = 2; d < 40; d += 0.5) { const x = P.x - s.u.x * d, z = P.z - s.u.z * d; if (g.water(x, z).depth < 0.02) { e = { x: x - s.u.x * 0.3, z: z - s.u.z * 0.3 }; break; } }
      g.teleport(e.x, e.z); g.facing = Math.atan2(s.u.x, s.u.z); g.advance(1 / 30, 1, false); g.facing = Math.atan2(s.u.x, s.u.z); g.advance(1 / 30, 1, false); });
    const lbl = await page.evaluate(() => document.getElementById('jump').textContent);
    await tap('jump'); await page.evaluate(() => { const g = window.__game; let k = 0; g.advance(1 / 60, 1, false); while (g.move.mode !== 'none' && k < 300) { g.advance(1 / 60, 1, false); k++; } });
    const t3 = await page.evaluate(() => ({ state: window.__game.state, last: window.__game.move.last.name }));
    await tap('mute'); const mu = await page.evaluate(() => window.__game.audio);
    ok(t1.mode === 'slide' && t2 === 'slidejump' && lbl === 'Dive' && t3.last === 'dive' && t3.state === 'Swimming' && mu.muted && mu.ready,
      'touch: tap Slide on the slope -> sliding at ' + t1.sp.toFixed(1) + ' m/s, tap Jump -> ' + t2 + '; at the pool the button reads "' + lbl + '" and a tap dives in (' + t3.state + '); tap the speaker -> muted (audio unlocked by the tap)');
    ok(log.length === 0, '0 console errors / failed requests in the touch checks' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
  }
  for (const [w, h, mobile] of [[390, 844, true], [768, 1024, false], [1280, 800, false]]) {
    const { ctx, page, log } = await open(browser, w, h, '?manual=1&reset=1', mobile);
    const o = await page.evaluate(() => { const g = window.__game, s = g.swings[0];
      // worst case for layout: combo pill + toast + prompt all up
      g.teleport(s.grabAt.x, s.grabAt.z); g.advance(1 / 30, 3);
      document.getElementById('combo').className = 'show'; document.getElementById('combo').querySelector('.n').textContent = '×12';
      return { sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight, ih: innerHeight }; });
    // combo badge + multiplier label stay inside a safe area (>= 8 px margin), including mid count-up pop
    const sa = await page.evaluate(async () => { const el = document.getElementById('combo'), n = el.querySelector('.n');
      const anims = () => document.getAnimations ? document.getAnimations() : [];
      const meas = () => ['#combo', '#combo .n', '#combo .mult'].map((s) => { const r = document.querySelector(s).getBoundingClientRect();
        return Math.min(r.left, r.top, innerWidth - r.right, innerHeight - r.bottom); });
      el.className = 'show'; void el.offsetWidth; el.classList.add('pop'); n.textContent = '×12'; el.querySelector('.mult').textContent = 'XP ×1.5';
      // freeze the pop at its biggest frame and the container transition at its end
      for (const a of anims()) { a.pause(); a.currentTime = a.effect && a.effect.getTiming().duration === 320 ? 0 : 1e6; }
      const pop = Math.min(...meas());
      for (const a of anims()) a.finish();
      const rest = Math.min(...meas()); return { pop, rest }; });
    ok(sa.pop >= 8 && sa.rest >= 8, w + 'px: combo badge and "XP ×" label stay inside the viewport with >= 8 px margin (closest edge ' + sa.rest.toFixed(1) + ' px at rest, ' + sa.pop.toFixed(1) + ' px at the peak of the pop)');
    ok(o.sw <= o.iw && o.sh <= o.ih, w + 'px: no overflow with the combo HUD showing (' + o.sw + 'x' + o.sh + ' within ' + o.iw + 'x' + o.ih + '), ' + log.length + ' console errors');
    await ctx.close();
  }

  console.log('v0.4.1 look up: pitch range, camera stays above terrain, mouse + touch drag');
  {
    const { ctx, page, log } = await open(browser, 1280, 800, '?manual=1&reset=1');
    // mouse: drag upward on the canvas tilts the view up, to the clamp
    await page.evaluate(() => { const g = window.__game; g.cam.pitch = 0.08; g.advance(1 / 30, 2); });
    const m0 = await page.evaluate(() => window.__game.view.pitch);
    await page.mouse.move(640, 600); await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(640, 600 - i * 50);
    await page.mouse.up();
    const mv = await page.evaluate(() => { const g = window.__game; g.advance(1 / 30, 20); return g.view; });
    ok(mv.pitch < m0 - 0.5 && mv.pitch === mv.pitchMin && mv.elevDeg >= 60,
      'mouse drag up tilts the view: pitch ' + m0.toFixed(2) + ' -> ' + mv.pitch.toFixed(2) + ' rad (clamp), camera looks ' + mv.elevDeg.toFixed(0) + '° above horizontal (>= 60°)');
    // pitched all the way up at several spots (open floor, under a banyan at a swing deck, at a cliff foot, beach): never inside terrain
    const spots = await page.evaluate(() => { const g = window.__game, s = g.swings[0], out = [];
      const pts = [[0, 120], [s.grabAt.x, s.grabAt.z], [g.valleyX(-470) + 70, -470], [g.valleyX(-700) - 60, -700], [g.banyans[3].x + 4, g.banyans[3].z]];
      for (const [x, z] of pts) { g.teleport(x, z); g.cam.pitch = -5;
        let minClear = 99, minElev = 99;
        for (let k = 0; k < 8; k++) { g.cam.yaw = k * Math.PI / 4; g.advance(1 / 30, 12); const v = g.view; minClear = Math.min(minClear, v.clear, v.clearAround); minElev = Math.min(minElev, v.elevDeg); }
        out.push({ minClear, minElev, d: g.view.distToHiker }); }
      g.cam.pitch = 0.08; g.advance(1 / 30, 10); out.back = g.view.elevDeg; return { out, back: g.view.elevDeg }; });
    ok(spots.out.every((q) => q.minClear >= 0.3 && q.minElev >= 60),
      'pitched fully up at 5 spots x 8 headings (floor, swing deck, two cliff feet, banyan): camera stays >= ' + Math.min(...spots.out.map((q) => q.minClear)).toFixed(2) + ' m above the terrain, view >= ' + Math.min(...spots.out.map((q) => q.minElev)).toFixed(0) + '° up, boom ' + Math.min(...spots.out.map((q) => q.d)).toFixed(1) + '-' + Math.max(...spots.out.map((q) => q.d)).toFixed(1) + ' m from the hiker');
    ok(spots.back < 0, 'dragging back down restores the normal over-the-shoulder view (looking ' + spots.back.toFixed(0) + '° down at the hiker)');
    ok(log.length === 0, '0 console errors in the look-up checks' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
  }
  {
    const { ctx, page, log } = await open(browser, 390, 844, '?manual=1&reset=1', true);
    const cdp = await ctx.newCDPSession(page);
    const p0 = await page.evaluate(() => { const g = window.__game; g.cam.pitch = 0.08; g.advance(1 / 30, 2); return g.view.pitch; });
    // a real touch drag in the open sky area (clear of the joystick and buttons)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 560, id: 1 }] });
    for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y: 560 - i * 40, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const tv = await page.evaluate(() => { const g = window.__game; g.advance(1 / 30, 20); return { ...g.view, sw: document.documentElement.scrollWidth, iw: innerWidth }; });
    ok(tv.pitch < p0 - 0.5 && tv.elevDeg >= 60 && tv.clear >= 0.3 && tv.sw <= tv.iw,
      'touch drag up tilts the view at 390: pitch ' + p0.toFixed(2) + ' -> ' + tv.pitch.toFixed(2) + ' rad, looking ' + tv.elevDeg.toFixed(0) + '° up, camera ' + tv.clear.toFixed(2) + ' m above ground, no overflow');
    ok(log.length === 0, '0 console errors in the touch look-up check' + (log.length ? ' -> ' + log.join(' | ') : ''));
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
    if (inf.quality === 'low' || w === 1280) {
      // worst case for the new geometry: standing at the first swing deck looking across the pool
      await page.evaluate(() => { const g = window.__game, s = g.swings[0]; g.teleport(s.grabAt.x, s.grabAt.z); g.cam.yaw = Math.atan2(s.u.x, s.u.z) + 0.55; g.cam.pitch = 0.3; });
      await page.waitForTimeout(800);
      const f2 = await avgFps(page, 3000), in2 = await info(page), st = await page.evaluate(() => window.__game.swingTris);
      await page.evaluate(() => { window.__game.swingsVisible = false; }); await page.waitForTimeout(400);
      const in3 = await info(page); await page.evaluate(() => { window.__game.swingsVisible = true; });
      console.log('  ' + w + 'x' + h + ' at the rope swing: ' + f2.fps.toFixed(1) + ' fps avg over 3 s, ' + in2.calls + ' draw calls, ' + in2.triangles + ' triangles (same view with the swing hidden: ' + in3.calls + ' calls, ' + in3.triangles + ' tris; swing trees + decks + ropes ' + st + ' tris incl. outline)');
      // juice budget: a big splash + landing dust live at once (each particle system is one draw call)
      await page.evaluate(() => { const g = window.__game; g.fxBurst(); });
      await page.waitForTimeout(150);
      const in4 = await info(page), fl = await page.evaluate(() => window.__game.fx);
      console.log('  ' + w + 'x' + h + ' at the rope swing with splash + dust particles live (' + fl.spray + ' + ' + fl.dust + '): ' + in4.calls + ' draw calls, ' + in4.triangles + ' triangles');
      if (inf.quality === 'low') ok(in4.calls - in2.calls <= 2 && in4.triangles <= 97000, 'particles: splash + dust add ' + (in4.calls - in2.calls) + ' draw calls (one per pooled system), ' + in4.triangles + ' tris');
      if (inf.quality === 'low') ok(in2.calls - in3.calls <= 2 && in2.triangles <= 97000, 'phone budget at the rope swing: +' + (in2.calls - in3.calls) + ' draw calls (one merged swing mesh + its ink outline), ' + in2.triangles + ' tris <= 97k');
    }
    if (inf.quality === 'low') ok(inf.calls <= 28 && inf.triangles <= 97000, 'phone budget held: ' + inf.calls + ' calls <= 28, ' + inf.triangles + ' tris <= 97k (v0.2: 26 calls, 94.7k)');
    else ok(inf.calls < 100 && inf.triangles < 300000, 'renderer.info under budget (<100 calls, <300k tris)');
    await ctx.close();
  }

  console.log('Real valley (lidar DEM, default terrain)');
  // decoded pixel values cross-checked with an independent Python PNG decoder (zlib + filters, no imaging library)
  const PIX = {
    'heightmap-16bit.png': [[0, 0, 500], [1800, 1200, 22183], [3599, 3599, 24895], [1200, 1800, 7411], [2880, 1980, 11324]],
    'heightmap-16bit-1024.png': [[0, 0, 500], [512, 341, 22257], [1023, 1023, 24964], [341, 512, 7390], [819, 563, 11348]],
    'heightmap-16bit-512.png': [[0, 0, 500], [256, 170, 22305], [511, 511, 25078], [170, 256, 7350], [409, 281, 11302]],
  };
  const timedWalk = (page, sprint) => page.evaluate((sprint) => {
    const g = window.__game, d = g.dem, b = d.trailPoint(4); g.teleport(b.x, b.z);
    const f = d.fallsPt; let i = 4, t = 0, maxT = 4000, path = 0, last = g.pos;
    while (t < maxT) {
      // steer like a player: aim a few metres ahead along the trail, and back onto the tread if you drift off it
      const p = g.pos, a = d.trailArc(p.x, p.z); if (a && a.d < 10) i = Math.max(i, Math.round(a.s / 2));
      const q = d.trailPoint(Math.min(d.trailN - 1, i + (a && a.d > 2 ? 1 : 3)));
      if (i >= d.trailN - 20) break; // the last ~40 m of the OSM trail is a boulder scramble at the plunge pool
      g.cam.yaw = Math.atan2(q.x - p.x, q.z - p.z); // sprint like a player: on straight stretches only, and let go of Shift when tired
      const q2 = d.trailPoint(Math.min(d.trailN - 1, i + 8)), a1 = Math.atan2(q.x - p.x, q.z - p.z), a2 = Math.atan2(q2.x - q.x, q2.z - q.z);
      const bend = Math.abs(Math.atan2(Math.sin(a2 - a1), Math.cos(a2 - a1)));
      g.setVirtualInput({ f: 1, s: 0, sprint: sprint && g.stamina > 25 && bend < 0.4 && (!a || a.d < 1.5) });
      g.advance(1 / 15, 1, false); t += 1 / 15; const np = g.pos; path += Math.hypot(np.x - last.x, np.z - last.z); last = np;
    }
    g.setVirtualInput(null);
    const p = g.pos; return { t, path, end: Math.hypot(f.x - p.x, f.z - p.z), idx: i, n: d.trailN, stam: g.stamina };
  }, sprint);
  for (const [w, h, mobile, q] of [[1280, 800, false, '?manual=1&reset=1&quality=high&terrain=dem'], [390, 844, true, '?manual=1&reset=1&quality=low&terrain=dem']]) {
    const { ctx, page, log } = await open(browser, w, h, q, mobile);
    const r = await page.evaluate((PIX) => {
      const g = window.__game, d = g.dem; if (!d) return { mode: g.terrainMode };
      const px = (PIX[d.file] || []).map(([r, c, v]) => ({ r, c, v, got: d.rawAt(r, c), m: d.elevAt(r, c) }));
      // world height at a pixel centre equals the heightmap value there (value * 0.02 - 40 m)
      const cen = px.map((p) => Math.abs(d.demAt((p.c + 0.5) * d.mpp, (p.r + 0.5) * d.mpp) - (p.v * 0.02 - 40)));
      // lattice and physics ground vs the heightmap, away from the carved stream / pools
      let mx = 0, n = 0, sum = 0; for (let k = 0; k < 400; k++) { const x = 60 + (k * 97.3) % (d.extent - 120), z = 60 + (k * 61.7 * 1.3) % (d.extent - 120);
        if (d.pools.some((p) => Math.hypot(p.x - x, p.z - z) < 40)) continue; const near = d.crossings.some((c) => Math.hypot(c.x - x, c.z - z) < 30); if (near) continue;
        const e = Math.abs(d.rawGround(x, z) - d.demAt(Math.round(x / d.s0) * d.s0, Math.round(z / d.s0) * d.s0)); mx = Math.max(mx, e); sum += e; n++; }
      const spot = d.trailPoint(Math.round(d.trailN * 0.5)); g.teleport(spot.x, spot.z); g.advance(1 / 30, 20);
      const walkY = Math.abs(g.pos.y - d.groundAt(g.pos.x, g.pos.z));
      g.setVirtualInput({ f: 1, s: 0 }); g.advance(1 / 30, 60); g.setVirtualInput(null);
      const walked = { y: Math.abs(g.pos.y - d.groundAt(g.pos.x, g.pos.z)), moved: Math.hypot(g.pos.x - spot.x, g.pos.z - spot.z) };
      const beach = d.beach(), f = d.fallsPt, falls = Math.hypot(f.x - beach.mid[0], f.z - beach.mid[1]);
      const c0 = d.chunks, s0 = d.seams();
      // streaming: teleport to the falls; leaves load/unload, stay bounded by the slot pool, seams stay closed
      g.teleport(d.falls.base.x, d.falls.base.z - 30); g.advance(1 / 30, 10); const c1 = d.chunks, s1 = d.seams();
      g.teleport(beach.mid[0], beach.mid[1] + 60); g.advance(1 / 30, 10); const c2 = d.chunks;
      return { file: d.file, px, cen: Math.max(...cen), mx, mean: sum / n, n, walkY, walked, beach: beach.len, falls, drop: d.falls.drop, lip: d.falls.lip.y, base: d.falls.base.y, maxGap: d.maxGap, maxGapAt: d.maxGapAt, acts: d.activities.length, kinds: d.activities.reduce((a, x) => (a[x.kind] = (a[x.kind] || 0) + 1, a), {}), c0, c1, c2, s0, s1, swings: g.swings.length, trail: d.trailLength };
    }, PIX);
    if (!r.file) { ok(false, 'DEM terrain loaded by default (' + JSON.stringify(r) + ')'); await ctx.close(); continue; }
    const tag = w + ' ' + (mobile ? 'low' : 'high') + ' (' + r.file + ')';
    ok(r.px.length === 5 && r.px.every((p) => p.got === p.v && Math.abs(p.m - (p.v * 0.02 - 40)) < 1e-3), tag + ': 16-bit decode matches 5 known pixels: ' + r.px.map((p) => '(' + p.r + ',' + p.c + ')=' + p.got + '/' + p.m.toFixed(2) + ' m').join(' '));
    ok(r.cen < 0.01, tag + ': world height at pixel centres equals the heightmap to float32 precision (max error ' + r.cen.toExponential(1) + ' m)');
    ok(r.mx < 1e-3 && r.n > 200, tag + ': physics lattice matches the heightmap at ' + r.n + ' nodes away from the stream (max error ' + r.mx.toExponential(1) + ' m)');
    ok(r.walkY < 0.05 && r.walked.y < 0.05 && r.walked.moved > 2, tag + ': hiker stands and walks on the DEM ground (' + r.walked.moved.toFixed(1) + ' m walked, height error ' + r.walked.y.toFixed(3) + ' m)');
    ok(Math.abs(r.beach - 232) <= 15, tag + ': sand beach below 5 m measured in game ' + r.beach.toFixed(1) + ' m (lidar 232.2 m, ±15)');
    ok(Math.abs(r.falls - 2662) <= 50, tag + ': beach shoreline midpoint to falls ' + r.falls.toFixed(1) + ' m (lidar/OSM 2,661.7 m, ±50)');
    ok(r.drop >= 140 && r.drop <= 190, tag + ': falls drop sized to the terrain: lip ' + r.lip.toFixed(1) + ' m, pool ' + r.base.toFixed(1) + ' m, drop ' + r.drop.toFixed(1) + ' m (lidar 144–186 m)');
    ok(Math.abs(r.base - 189.5) < 3, tag + ': falls pool level ' + r.base.toFixed(1) + ' m (lidar ~189.5 m)');
    ok(r.maxGap <= 60, tag + ': ' + r.acts + ' trail activities over ' + r.trail.toFixed(0) + ' m, largest gap ' + r.maxGap.toFixed(1) + ' m at ' + r.maxGapAt.toFixed(0) + ' m (target 40–60) ' + JSON.stringify(r.kinds));
    ok(r.swings >= 3 && r.kinds.uncle === 1 && r.kinds.aunty === 1 && r.kinds.slide >= 5 && (r.kinds['boulder-hop'] || 0) + (r.kinds.ford || 0) >= 3, tag + ': ' + r.swings + ' rope swings on real stream pools, uncle + aunty, ' + r.kinds.slide + ' slide slopes, ' + ((r.kinds['boulder-hop'] || 0) + (r.kinds.ford || 0)) + ' stream crossings');
    ok(r.c1.loads > r.c0.loads && r.c1.unloads > 0 && [r.c0, r.c1, r.c2].every((c) => c.leaves <= c.slots), tag + ': chunks stream and stay bounded: ' + r.c0.leaves + ' -> ' + r.c1.leaves + ' -> ' + r.c2.leaves + ' leaves (slots ' + r.c0.slots + '), loads ' + r.c2.loads + ', unloads ' + r.c2.unloads);
    ok([r.s0, r.s1].every((s) => s.sameMax === 0 && s.uncovered === 0), tag + ': no seams: same-level edges match exactly, ' + r.s0.mixedEdges + '/' + r.s1.mixedEdges + ' LOD-step edges all covered by skirts (largest step ' + Math.max(r.s0.mixedMax, r.s1.mixedMax).toFixed(1) + ' m)');
    const wk = await timedWalk(page, false), sp = await timedWalk(page, true);
    console.log('  ' + tag + ': timed beach -> falls along the trail: walk ' + (wk.t / 60).toFixed(1) + ' min (' + wk.path.toFixed(0) + ' m walked, ends ' + wk.end.toFixed(0) + ' m from the falls node), sprint on straight stretches while stamina lasts ' + (sp.t / 60).toFixed(1) + ' min (' + sp.path.toFixed(0) + ' m)');
    ok(wk.idx >= wk.n - 20 && sp.idx >= sp.n - 20 && sp.t < wk.t && wk.end < 110, tag + ': hiker walks the real trail to its last 40 m, ' + wk.end.toFixed(0) + ' m from the falls node (OSM: 67 m); sprint is faster');
    const ov = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight);
    ok(ov, tag + ': no overflow');
    ok(log.length === 0, tag + ': 0 console errors' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
  }
  console.log('v0.8 dense jungle (390 low, real valley)');
  {
    const { ctx, page, log } = await open(browser, 390, 844, '?quality=low&terrain=dem', true);
    await page.waitForTimeout(1200);
    const J = await page.evaluate(() => { const g = window.__game, J = g.jungle, s = J.stats(), d = g.dem;
      const wrong = []; for (const [k, hs] of Object.entries(s.byHab)) for (const [h, n] of Object.entries(hs)) if (n && !(J.home[k] || []).includes(h)) wrong.push(k + '@' + h + ' ' + n);
      const missing = J.species.filter((k) => !(s.counts[k] > 0));
      const big = J.species.filter((k) => ['bamboo'].includes(k) || !['pili', 'uluhe', 'awapuhi', 'kahili', 'heliconia', 'akulikuli', 'pohuehue', 'lilikoi', 'ground'].includes(k));
      const floor = big.map((k) => [k, s.byHab[k].floor]).sort((a, b) => b[1] - a[1]);
      const bam = J.where('bamboo', 2000), bamFar = bam.filter((p) => J.streamD(p.x, p.z) > 25).length;
      const hi = (k) => { const ps = J.where(k, 3000); return { n: ps.length, bad: ps.filter((p) => !(p.y > s.hDry || J.slopeAt(p.x, p.z) > 42)).length }; };
      const tr = []; for (let k = 0; k < d.trailN; k += 6) { const p = d.trailPoint(k); tr.push(d.groundAt(p.x, p.z)); }
      const gr = J.grove, groveM = J.where('mango', 5000).filter((p) => Math.hypot(p.x - gr.x, p.z - gr.z) < 15).length;
      return { s, wrong, missing, floor: floor.slice(0, 4), bam: bam.length, bamFar, pili: hi('pili'), sisal: hi('sisal'), cor: J.corridor(), groveM, trailMax: Math.max(...tr) }; });
    const s = J.s;
    ok(J.cor.trunk >= 4.6 && J.cor.tuft >= 2.2 && J.cor.lowOverhang === 0, 'trail corridor clear: nearest trunk ' + J.cor.trunk.toFixed(1) + ' m from the centreline (>= 4.6), nearest tuft ' + J.cor.tuft.toFixed(1) + ' m (>= 2.2), ' + J.cor.lowOverhang + ' low crowns over the tread');
    ok(J.missing.length === 0 && J.wrong.length === 0, 'every one of ' + Object.keys(s.counts).length + ' plant types spawns, and only in its habitat' + (J.missing.length ? ' missing: ' + J.missing.join(',') : '') + (J.wrong.length ? ' wrong: ' + J.wrong.join(', ') : ''));
    ok(J.floor[0][0] === 'javaplum' && s.counts.mango >= 300, 'java plum is the most common tree on the valley floor (' + J.floor.map((f) => f[0] + ' ' + f[1]).join(', ') + '); mangoes stay plentiful (' + s.counts.mango + ')');
    ok(J.bam >= 40 && J.bamFar === 0, 'bamboo grows along the stream: ' + J.bam + ' clumps, ' + J.bamFar + ' more than 25 m from water');
    ok(J.pili.n >= 200 && J.pili.bad === 0 && J.sisal.n >= 50 && J.sisal.bad === 0, 'pili grass (' + J.pili.n + ') and sisal (' + J.sisal.n + ') only on high dry ground (> ' + s.hDry + ' m) or cliffs (> 42°)');
    const b = s.bands; ok(b[0].ratio >= 0.5 && b[0].ratio > b[2].ratio && b[2].ratio > b[3].ratio && b[3].ratio <= 0.15, 'density follows slope: ' + b.map((x) => x.band + '° ' + Math.round(x.ratio * 100) + '%').join(', ') + ' of lidar sample points planted');
    ok(s.shells.total >= 100 && (s.shells.kinds.sunrise || 0) > 0 && s.shells.kinds.sunrise < s.shells.total * 0.05 && s.birds.includes('koae') && s.birds.includes('iwa'), 'beach shells at the wet + drift lines (' + s.shells.total + ': ' + Object.entries(s.shells.kinds).map(([k, n]) => k + ' ' + n).join(', ') + '); seabirds koaʻe kea + ʻiwa x' + s.birds.length + ' in one draw');
    { // v0.11 real land cover (data/landcover.json): the class re-weights each habitat's mix
      const lc = await page.evaluate(() => { const J = window.__game.jungle, s = J.stats(), B = s.byLC || {}, sum = (t, ks) => ks.reduce((a, k) => a + ((t || {})[k] || 0), 0);
        const NAT = ['ohia', 'koa', 'lama', 'hapuu', 'ieie', 'ekaha', 'mamaki'], ALI = ['javaplum', 'mango', 'kukui', 'guava', 'strawguava', 'tulip'];
        const pt = J.lcAt(1800, 1800);
        return { on: s.landcover, ndvi: s.ndvi, pt, nw: [sum(B.nativeWet, NAT), sum(B.nativeWet, ALI)], af: [sum(B.alienForest, ALI), sum(B.alienForest, NAT)], gv: s.counts.guava, sg: s.counts.strawguava, groups: Object.keys(B).length }; });
      ok(lc.on && lc.ndvi && lc.pt && lc.pt.code > 0 && lc.groups >= 6, 'real land cover loaded: USGS CAH class + Sentinel-2 NDVI per cell (' + lc.groups + ' groups under the plants; centre cell class ' + (lc.pt && lc.pt.code) + ', NDVI ' + (lc.pt && lc.pt.ndvi !== null ? lc.pt.ndvi.toFixed(2) : '-') + ')');
      ok(lc.nw[0] > lc.nw[1] && lc.af[0] > lc.af[1] * 2 && lc.gv >= 100 && lc.sg >= 100, 'species follow the map: native wet forest cells grow native trees ' + lc.nw[0] + ' vs alien ' + lc.nw[1] + '; alien forest cells alien ' + lc.af[0] + ' vs native ' + lc.af[1] + '; common guava ' + lc.gv + ', strawberry guava ' + lc.sg);
    }
    const pk = await page.evaluate(async () => { const g = window.__game, J = g.jungle, out = {};
      const near = (list, p) => list.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
      const m = near(J.ripeMangoes(), J.grove); g.stamina = 40; g.teleport(m.x + 0.8, m.z); g.advance(1 / 30, 12, false);
      out.mango = { st: g.stamina, picked: J.stats().picked.mango, stillRipe: J.ripeMangoes().some((q) => q.x === m.x && q.z === m.z) };
      const f = near(J.fallenPlums(), g.pos); g.stamina = 40; g.teleport(f.x, f.z); g.advance(1 / 30, 12, false);
      out.plum = { st: g.stamina, picked: J.stats().picked.javaplum }; return out; });
    ok(J.groveM >= 5 && pk.mango.picked === 1 && pk.mango.st > 55 && !pk.mango.stillRipe, 'mango grove (' + J.groveM + ' trees by the trail at 30%); walking under a ripe mango picks it: stamina 40 -> ' + pk.mango.st.toFixed(0) + ', the tree turns unripe');
    ok(pk.plum.picked >= 1 && pk.plum.st > 42, 'fallen java plum is a small snack: stamina 40 -> ' + pk.plum.st.toFixed(0));
    const gb = await page.evaluate(async () => { const g = window.__game, J = g.jungle, d = g.dem, N = d.trailN; const k = Math.round(N * 0.3), c = d.trailPoint(k), A = J.grove;
      const ex = c.x + (A.x - c.x) * 0.35, ez = c.z + (A.z - c.z) * 0.35; g.teleport(ex, ez); g.cam.yaw = Math.atan2(A.x - ex, A.z - ez); g.cam.pitch = 0.02; g.cam.dist = 6; g.advance(1 / 30, 4, true);
      await new Promise((r) => setTimeout(r, 600)); g.advance(1 / 30, 1, true); const st = J.stats(); return { calls: g.stats.calls, tris: g.stats.triangles, jt: Object.values(st.tris).reduce((a, b) => a + b, 0), bud: st.triBudget }; });
    ok(gb.calls <= 31 && gb.tris <= 97000 && gb.jt <= gb.bud, 'phone budget in the mango grove: ' + gb.calls + ' calls, ' + gb.tris + ' tris (jungle ' + gb.jt + ' of its ' + gb.bud + ' share)');
    ok(log.length === 0, 'jungle run: 0 console errors' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
  }
  console.log('Real valley performance (headless Chrome, SwiftShader software WebGL)');
  for (const [w, h, mobile, q] of [[390, 844, true, '?quality=low&terrain=dem'], [1280, 800, false, '?quality=high&terrain=dem']]) {
    const { ctx, page, log } = await open(browser, w, h, q, mobile);
    const rows = [];
    for (const where of ['beach', 'trail middle', 'falls']) {
      await page.evaluate((where) => { const g = window.__game, d = g.dem;
        const p = where === 'beach' ? d.trailPoint(6) : where === 'falls' ? { x: d.falls.base.x, z: d.falls.base.z - 40 } : d.trailPoint(Math.round(d.trailN / 2));
        g.teleport(p.x, p.z); if (where === 'falls') { g.cam.yaw = Math.atan2(d.falls.x - p.x, d.falls.z - p.z); g.cam.pitch = 0.05; } }, where);
      await page.keyboard.down('w'); await page.waitForTimeout(800);
      const f = await avgFps(page, 3000); await page.keyboard.up('w');
      const inf = await info(page), ch = await page.evaluate(() => window.__game.dem.chunks);
      rows.push({ where, fps: f.fps, calls: inf.calls, tris: inf.triangles, leaves: ch.leaves });
      console.log('  ' + w + 'x' + h + ' ' + inf.quality + ' at the ' + where + ': ' + f.fps.toFixed(1) + ' fps (3 s), ' + inf.calls + ' draw calls, ' + inf.triangles + ' triangles, ' + ch.leaves + ' terrain chunks');
    }
    if (mobile) ok(rows.every((r) => r.calls <= 31 && r.tris <= 97000), '390 low phone budget held on the real valley with hero + dog + roosters (≤31 calls, ≤97k tris): ' + rows.map((r) => r.where + ' ' + r.calls + '/' + r.tris).join(', '));
    else ok(rows.every((r) => r.calls < 100 && r.tris < 300000), '1280 high under budget on the real valley (<100 calls, <300k tris): ' + rows.map((r) => r.where + ' ' + r.calls + '/' + r.tris).join(', '));
    ok(log.length === 0, w + ' perf run: 0 console errors' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
  }

  console.log('Hero + dog sidekick (v0.6)');
  for (const [w, h, mobile, q] of [[1280, 800, false, '?manual=1&reset=1&quality=high&terrain=dem'], [390, 844, true, '?manual=1&reset=1&quality=low&terrain=dem']]) {
    const { ctx, page, log } = await open(browser, w, h, q, mobile);
    const tag = w + ' ' + (mobile ? 'low' : 'high');
    const look = await page.evaluate(() => { const g = window.__game; return { h: g.hikerHeight, meshes: g.hero.meshes, tris: g.hero.tris }; });
    ok(Math.abs(look.h - 1.7) < 0.03 && look.meshes.length === 2 && look.meshes.every((m) => m.skinned) && look.meshes.map((m) => m.name).join() === 'hero,hero-ink',
      tag + ': hero is ' + look.h.toFixed(3) + ' m tall, one skinned mesh + its ink hull (' + look.tris + ' tris), the old capsule hiker is gone');
    // every animation state plays, with its own motion signature
    const an = await page.evaluate(() => {
      const g = window.__game, H = g.hero, r = {}, span = (fn, n) => { let lo = 1e9, hi = -1e9; for (let i = 0; i < n; i++) { g.advance(1 / 30, 1, false); const v = fn(); lo = Math.min(lo, v); hi = Math.max(hi, v); } return hi - lo; };
      const t0 = g.dem.trailPoint(40); g.teleport(t0.x, t0.z); H.nextVariation = 999; g.advance(1 / 30, 40, false);
      r.idle = { anim: H.anim, bob: span(() => H.hips.y, 120) };
      H.play('hairpush'); g.advance(1 / 30, 9, false); const hr = H.handR, hp = g.pos; r.hair = { anim: H.anim, handAboveHead: hr.y - (hp.y + 1.45) };
      g.advance(1 / 30, 25, false); r.hairEnd = H.anim;
      H.nextVariation = 0.5; g.advance(1 / 30, 30, false); r.autoVar = H.played.hairpush;
      H.nextVariation = 999; g.advance(1 / 30, 35, false);
      const tp = g.dem.trailPoint(60); g.cam.yaw = Math.atan2(tp.x - g.pos.x, tp.z - g.pos.z);
      g.setVirtualInput({ f: 1, s: 0 }); g.advance(1 / 30, 30, false); r.walk = { anim: H.anim, bounce: span(() => H.hips.y, 36) / 1.7 };
      g.setVirtualInput({ f: 1, s: 0, sprint: true }); g.advance(1 / 30, 30, false); r.run = { anim: H.anim, bounce: span(() => H.hips.y, 15) / 1.7 };
      g.setVirtualInput(null); g.advance(1 / 30, 40, false);
      g.press('jump'); g.advance(1 / 30, 3, false); r.jump = H.anim; g.advance(1 / 30, 40, false);
      H.forceCrouch(true); g.advance(1 / 30, 4, false); r.crouch = { anim: H.anim, drop: span(() => -H.hips.y, 30) }; const lowH = H.hips.y; H.forceCrouch(false); g.advance(1 / 30, 30, false); r.crouch.depth = H.hips.y - lowH;
      H.play('dance'); g.advance(1 / 30, 5, false); r.dance = H.anim; g.advance(1 / 30, 90, false);
      H.play('tada'); g.advance(1 / 30, 5, false); r.tada = H.anim; g.advance(1 / 30, 60, false);
      return r;
    });
    ok(an.idle.anim === 'idle' && an.idle.bob > 0.008 && an.idle.bob < 0.06, tag + ': idle plays: weight shift + breathing, hips move ' + (an.idle.bob * 100).toFixed(1) + ' cm');
    ok(an.hair.anim === 'hairpush' && an.hair.handAboveHead > -0.05 && an.hairEnd === 'idle' && an.autoVar >= 2, tag + ': hair push-back plays (right hand ' + (an.hair.handAboveHead * 100).toFixed(0) + ' cm from the hairline), ends in ~1 s, and comes up on its own while idling');
    ok(an.walk.anim === 'walk' && an.walk.bounce > 0.025 && an.walk.bounce < 0.1, tag + ': walk plays, springy bounce ' + (an.walk.bounce * 100).toFixed(1) + '% of height');
    ok(an.run.anim === 'run' && an.run.bounce > 0.015 && an.run.bounce < 0.08, tag + ': run plays, bounce ' + (an.run.bounce * 100).toFixed(1) + '% of height');
    ok(an.jump === 'jump', tag + ': jump takeoff plays');
    ok(an.crouch.anim === 'crouch' && an.crouch.depth > 0.12 * 1.7 * 0.8, tag + ': crouch plays, bobbing ' + (an.crouch.drop * 100).toFixed(0) + ' cm, dropping ' + (an.crouch.depth / 1.7 * 100).toFixed(0) + '% of height');
    ok(an.dance === 'dance' && an.tada === 'tada', tag + ': dance (forearm roll) and ta-da play');
    // emotes come from combo milestones and never block input
    const em = await page.evaluate(() => {
      const g = window.__game, H = g.hero, r = {};
      g.advance(1 / 30, 20, false); H.comboAdd('a'); H.comboAdd('b'); H.comboAdd('c'); r.pending3 = H.pending; g.advance(1 / 30, 2, false); r.at3 = H.anim;
      g.setVirtualInput({ f: 1, s: 0 }); g.advance(1 / 30, 2, false); r.cancel = { anim: H.anim, emote: H.emote, speed: g.speed }; g.setVirtualInput(null); g.advance(1 / 30, 40, false);
      H.comboEnd(); for (let i = 0; i < 5; i++) H.comboAdd('m' + i); g.advance(1 / 30, 2, false); r.at5 = H.anim;
      g.press('jump'); g.advance(1 / 30, 2, false); r.jumpCancel = { anim: H.anim, emote: H.emote, mode: g.move.mode }; g.advance(1 / 30, 40, false);
      return r;
    });
    ok(em.pending3 === 'dance' && em.at3 === 'dance' && em.at5 === 'tada', tag + ': combo ×3 → goofy dance, combo ×5 → ta-da');
    ok(em.cancel.emote === null && em.cancel.anim === 'walk' && em.jumpCancel.emote === null && em.jumpCancel.mode === 'air', tag + ': moving or jumping cancels an emote at once (walk ' + em.cancel.speed.toFixed(2) + ' m/s on the 2nd frame, jump airborne)');
    // dog: follows at 2-4 m along the trail, catches up / teleports, sniffs, waits at a swing, barks at roosters
    const dg = await page.evaluate(() => {
      const g = window.__game, d = g.dem, D = g.dog, r = {};
      const b = d.trailPoint(30); g.teleport(b.x, b.z); D.place(b.x - 1.5, b.z - 1.5); g.advance(1 / 30, 10, false);
      let i = 30; const ds = [];
      for (let s = 0; s < 20 * 15; s++) { const p = g.pos, a = d.trailArc(p.x, p.z); if (a && a.d < 10) i = Math.max(i, Math.round(a.s / 2)); const q = d.trailPoint(i + 3);
        g.cam.yaw = Math.atan2(q.x - p.x, q.z - p.z); g.setVirtualInput({ f: 1, s: 0 }); g.advance(1 / 15, 1, false); if (s > 30 && s % 5 === 0) ds.push(D.dist); }
      g.setVirtualInput(null); ds.sort((a, b) => a - b); r.follow = { med: ds[ds.length >> 1], p90: ds[Math.floor(ds.length * 0.9)], max: ds[ds.length - 1], walked: i * 2 };
      const far = d.trailPoint(i + 12); g.teleport(far.x, far.z); g.advance(1 / 15, 90, false); r.catch = { dist: D.dist, tp: D.stats.teleports };
      const tp0 = D.stats.teleports, far2 = d.trailPoint(i + 60); g.teleport(far2.x, far2.z); g.advance(1 / 15, 15, false); r.tele = { dist: D.dist, n: D.stats.teleports - tp0 };
      // idle somewhere quiet (no rooster to bark at nearby)
      let qi = 200; while (qi < d.trailN - 1 && g.roosters.list.some((c) => Math.hypot(c.x - d.trailPoint(qi).x, c.z - d.trailPoint(qi).z) < 25)) qi += 10;
      const qp = d.trailPoint(qi); g.teleport(qp.x, qp.z); D.place(qp.x - 2, qp.z - 1);
      const sn0 = D.stats.sniffs; let sniffSeen = false; for (let k = 0; k < 15 * 14; k++) { g.advance(1 / 15, 1, false); if (D.state === 'sniff') sniffSeen = true; } r.sniff = { n: D.stats.sniffs - sn0, seen: sniffSeen, dist: D.dist };
      const s0 = g.swings[0]; g.teleport(s0.grabAt.x, s0.grabAt.z); D.place(s0.grabAt.x + 3, s0.grabAt.z + 3); g.advance(1 / 30, 5, false); g.action(); let waitD = 99, waitSeen = 0, wet = 0;
      for (let k = 0; k < 30 * 5; k++) { g.advance(1 / 30, 1, false); if (D.state === 'wait') { waitSeen++; const wa = D.waitAt; waitD = Math.hypot(D.pos.x - wa.x, D.pos.z - wa.z); } if (D.paddling) wet++; }
      r.swing = { mode: g.swing.mode, waitSeen, waitD, wet, deck: Math.hypot(D.pos.x - s0.grabAt.x, D.pos.z - s0.grabAt.z) };
      g.action(); g.advance(1 / 30, 120, false);
      const rs = g.roosters.list, k0 = rs.findIndex((c) => c.state === 'idle'), c = rs[k0], b0 = D.stats.barks, aud0 = g.audio.played.bark || 0;
      g.teleport(c.x + 4, c.z); D.place(c.x + 3, c.z + 0.5); let bubble = false;
      for (let k = 0; k < 30 * 2; k++) { g.advance(1 / 30, 1, false); if (D.barkShown) bubble = true; }
      r.bark = { n: D.stats.barks - b0, sfx: (g.audio.played.bark || 0) - aud0, flights: g.roosters.list[k0].flights, moved: Math.hypot(g.roosters.list[k0].x - c.x, g.roosters.list[k0].z - c.z), bubble };
      return r;
    });
    ok(dg.follow.med >= 1.8 && dg.follow.med <= 4.5 && dg.follow.max <= 8, tag + ': dog follows the walking hero along ' + dg.follow.walked + ' m of trail: median ' + dg.follow.med.toFixed(1) + ' m, 90th pct ' + dg.follow.p90.toFixed(1) + ' m, max ' + dg.follow.max.toFixed(1) + ' m');
    ok(dg.catch.dist <= 5 && dg.tele.n >= 1 && dg.tele.dist <= 5, tag + ': left 24 m behind it runs to catch up (' + dg.catch.dist.toFixed(1) + ' m after 6 s); 120 m behind it teleports (' + dg.tele.dist.toFixed(1) + ' m)');
    ok(dg.sniff.n >= 1 && dg.sniff.seen && dg.sniff.dist < 8, tag + ': while the hero idles the dog sniffs around (' + dg.sniff.n + ' spots in 14 s, stays within ' + dg.sniff.dist.toFixed(1) + ' m)');
    ok(dg.swing.waitSeen > 30 && dg.swing.waitD < 1 && dg.swing.wet === 0 && dg.swing.deck < 3, tag + ': during a rope swing (' + dg.swing.mode + ') the dog waits at the deck, ' + dg.swing.deck.toFixed(1) + ' m from the grab spot, dry');
    ok(dg.bark.n >= 1 && dg.bark.sfx >= 1 && dg.bark.flights >= 1 && dg.bark.moved > 4 && dg.bark.bubble, tag + ': dog barks at a rooster (WebAudio bark + bubble), the rooster flutters ' + dg.bark.moved.toFixed(1) + ' m away');
    ok(log.length === 0, tag + ': 0 console errors in the hero + dog checks' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
  }
  console.log('Gameplay loop (v0.7): run, collect, bank, spend, unlock, daily');
  {
    const { ctx, page, log } = await open(browser, 1280, 800, '?manual=1&reset=1&quality=high&terrain=dem', false);
    try { await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(BASE).origin }); } catch (e) { /* not supported */ }
    await page.evaluate(() => {
      const g = window.__game, d = g.dem;
      // trail walker: steers along the trail like a player; sprint 'auto' sprints while stamina > 40; hops if it stalls
      window.__walk = (n, sprint = false, stop) => { let last = -1; for (let i = 0; i < n; i++) { const a = d.trailArc(g.pos.x, g.pos.z), s = a ? a.s : 0, k = Math.round(s / 2) + 5, q = d.trailPoint(k);
        g.cam.yaw = Math.atan2(q.x - g.pos.x, q.z - g.pos.z); g.setVirtualInput({ f: 1, s: 0, sprint: sprint === 'auto' ? g.loop.stamina > 40 : sprint }); g.advance(1 / 30, 1, false);
        if (i % 45 === 44) { if (s - last < 0.6) g.press('jump'); last = s; } if (stop && stop()) break; } g.setVirtualInput(null); };
    });
    const L1 = await page.evaluate(() => {
      const g = window.__game, L = g.loop, r = {};
      r.cps = L.checkpoints.map((c) => c.name); r.stretch0len = Math.round(L.stretches[0].len); r.icon = !!document.querySelector('#amulets svg.amulet-ico');
      // gates: cross the start gate -> timed run; reach the next gate -> finished, banked, results card
      L.toGate(0); g.advance(1 / 30, 3, false); window.__walk(240, false, () => !!L.run); r.started = L.run && { i: L.run.i, t: L.run.time };
      window.__walk(60); r.ticking = L.run && L.run.time > r.started.t;
      window.__walk(20000, 'auto', () => !L.run); r.last = L.last; r.card = !document.getElementById('card').hidden && document.getElementById('card').textContent.includes('Best combo');
      r.best0 = L.save.best[0]; r.hud = document.getElementById('runhud').textContent;
      // anti-shortcut: skipping the ordered midpoint markers, or a time faster than the stretch allows, is rejected (no best)
      const S0 = g.loop.stretches[0], c1 = L.checkpoints[1], toFinish = () => { g.teleport(c1.x - c1.tx * 5, c1.z - c1.tz * 5); g.advance(1 / 30, 2, false); window.__walk(200, false, () => !L.run); };
      L.toGate(0); g.advance(1 / 30, 3, false); window.__walk(240, false, () => !!L.run); toFinish();
      r.skip = { started: true, rej: L.last && L.last.rejected, marks: L.last && L.last.marks, time: L.last && L.last.time, best: L.save.best[0] && L.save.best[0].time, note: document.getElementById('card').textContent.includes('Missed a checkpoint') };
      L.toGate(0); g.advance(1 / 30, 3, false); window.__walk(240, false, () => !!L.run);
      for (const m of S0.marks) { g.teleport(m.x, m.z); g.advance(1 / 30, 2, false); } toFinish();
      r.fast = { rej: L.last && L.last.rejected, marks: L.last && L.last.marks, time: L.last && L.last.time, min: S0.minTime, best: L.save.best[0] && L.save.best[0].time, stars: L.last && L.last.stars };
      // pickups: common amulet +1, rare amulet +5, food refills stamina
      const items = L.items, a0 = L.save.items.amulet || 0;
      const ci = items.findIndex((i) => i.kind === 'amulet' && !i.rare && !i.got && i.s === 1), ri = items.findIndex((i) => i.kind === 'amulet' && i.rare && !i.got);
      g.teleport(items[ci].x, items[ci].z); g.advance(1 / 30, 3, false); const a1 = L.save.items.amulet;
      g.teleport(items[ri].x, items[ri].z); g.advance(1 / 30, 3, false); const a2 = L.save.items.amulet;
      r.amulet = { a0, a1, a2, got: L.items[ci].got && L.items[ri].got, rare: items[ri].rare, hudCount: +document.querySelector('#amulets .n').textContent };
      const fi = items.findIndex((i) => (i.kind === 'apple' || i.kind === 'guava') && !i.got && !i.dailyOnly && i.s === 1);
      g.teleport(items[fi].x - 6, items[fi].z); g.advance(1 / 30, 2, false); L.stamina = 20; const s0 = L.stamina; g.teleport(items[fi].x, items[fi].z); g.advance(1 / 30, 2, false); r.food = { kind: items[fi].kind, s0, s1: L.stamina };
      // respawn: a new run on stretch 2 brings the picked items back
      L.toGate(1); g.advance(1 / 30, 3, false); window.__walk(240, false, () => !!L.run); r.respawn = { run: L.run && L.run.i, common: !L.items[ci].got, food: !L.items[fi].got };
      // gully: only the combo is lost; the run, its timer and the items stay
      g.hero.comboAdd('t'); g.hero.comboAdd('t'); g.hero.comboAdd('t'); const before = { combo: g.combo.count, t: L.run.time, am: L.save.items.amulet, run: L.run.i };
      L.onFall(6.5); g.advance(1 / 30, 3, false);
      r.gully = { before, combo: g.combo.count, run: L.run && L.run.i, t: L.run && L.run.time, am: L.save.items.amulet, n: L.gullies, stam: L.stamina };
      // stars from the thresholds
      const par = 200; r.stars = [L.computeStars(180, 3, par), L.computeStars(180, 2, par), L.computeStars(250, 6, par), L.computeStars(300, 9, par)];
      // unlock gating (pure + in game)
      const U = (best, camp) => [0, 1, 2, 3, 4].map((i) => L.isUnlocked({ best, camp }, i));
      r.unl = [U({}, 0), U({ 0: { stars: 1 } }, 0), U({ 0: { stars: 2 }, 1: { stars: 1 } }, 0), U({ 0: { stars: 2 }, 1: { stars: 1 } }, 1), U({ 0: { stars: 3 }, 1: { stars: 3 }, 2: { stars: 1 }, 3: { stars: 1 } }, 1), U({ 0: { stars: 3 }, 1: { stars: 3 }, 2: { stars: 1 }, 3: { stars: 1 } }, 2)];
      L.toGate(4); g.advance(1 / 30, 3, false); window.__walk(150, false, () => !!L.run); r.lockedGate = { run: L.run, hud: document.getElementById('runhud').textContent };
      return r;
    });
    ok(L1.cps.join('>') === 'Beach>Valley trail>Stream crossing>Swing grove>Mid-valley lookout>Falls' && L1.started && L1.started.i === 0 && L1.ticking, 'start gate at the beach starts a timed run (' + L1.cps.join(' → ') + ')');
    ok(L1.last && L1.last.i === 0 && L1.last.time > 0 && L1.last.stars >= 1 && L1.card && L1.best0 && L1.best0.time === L1.last.time, 'finish gate banks the run: ' + (L1.last ? L1.last.time.toFixed(1) + ' s, ' + L1.last.stars + '★, combo ×' + L1.last.combo : '-') + ', results card shown');
    ok(L1.skip.rej === 'missed' && L1.skip.best === L1.best0.time && L1.skip.note, 'skipping ahead past the midpoint markers is rejected (' + L1.skip.marks + ' markers, ' + (L1.skip.time || 0).toFixed(1) + ' s): no best recorded, gentle "missed a checkpoint" note');
    ok(L1.fast.rej === 'fast' && L1.fast.time < L1.fast.min && L1.fast.best === L1.best0.time && L1.fast.stars === 0, 'an impossible time is rejected even with every marker passed (' + (L1.fast.time || 0).toFixed(1) + ' s < ' + L1.fast.min.toFixed(1) + ' s minimum for ' + L1.stretch0len + ' m): best stays ' + L1.best0.time.toFixed(1) + ' s');
    ok(L1.amulet.a1 === L1.amulet.a0 + 1 && L1.amulet.a2 === L1.amulet.a1 + 5 && L1.amulet.got && L1.amulet.hudCount === L1.amulet.a2 && L1.icon, 'amulets collect: common +1, rare (' + L1.amulet.rare + ') +5, HUD counter ' + L1.amulet.hudCount + ' with the amulet icon');
    ok(L1.food.s1 >= L1.food.s0 + 15, 'a ' + L1.food.kind + ' refills stamina (' + L1.food.s0.toFixed(0) + ' -> ' + L1.food.s1.toFixed(0) + ')');
    ok(L1.respawn.run === 1 && L1.respawn.common && L1.respawn.food, 'pickups respawn when a new run starts on their stretch');
    ok(L1.gully.before.combo === 3 && L1.gully.combo === 0 && L1.gully.run === L1.gully.before.run && L1.gully.t >= L1.gully.before.t && L1.gully.am === L1.gully.before.am && L1.gully.n === 1, 'falling into a gully only loses the combo (×3 -> 0); run, timer and amulets kept');
    ok(L1.stars.join() === '3,2,2,1', 'stars from thresholds: under par + ×3 = 3, under par ×2 = 2, under 130% = 2, slower = 1 (' + L1.stars.join(',') + ')');
    const ue = (a) => a.map((x) => (x ? 1 : 0)).join('');
    ok(ue(L1.unl[0]) === '10000' && ue(L1.unl[1]) === '11000' && ue(L1.unl[2]) === '11000' && ue(L1.unl[3]) === '11100' && ue(L1.unl[4]) === '11110' && ue(L1.unl[5]) === '11111', 'stretch unlocks gated by stars + camp, falls last: ' + L1.unl.map(ue).join(' '));
    ok(!L1.lockedGate.run && /🔒/.test(L1.lockedGate.hud), 'a locked gate does not start a run (' + L1.lockedGate.hud + ')');
    // camp purchases deduct amulets and persist across a reload
    const C1 = await page.evaluate(() => { const L = window.__game.loop; L.grant({ amulet: 20, shell: 4 }); const a = L.save.items.amulet; const ok1 = L.buy('camp'); const a2 = L.save.items.amulet; const ok2 = L.buy('slippers');
      return { a, a2, a3: L.save.items.amulet, ok1, ok2, camp: L.camp.level, campTris: L.camp.tris, stored: JSON.parse(L.stored) }; });
    await page.evaluate(() => { const k = 'napali-rpg:loop', s = JSON.parse(localStorage.getItem(k)); s.v = 1; s.best[2] = { time: 8.4, combo: 0, stars: 3 }; s.daily['2026-12-29'] = { time: 5.5, stars: 2, goal: true }; localStorage.setItem(k, JSON.stringify(s)); });
    await page.goto(page.url().replace('reset=1', 'reset=0&intro=0')); await page.waitForFunction(() => window.__game && window.__game.stats.frames > 0, null, { timeout: 90000 });
    await page.evaluate(() => {
      const g = window.__game, d = g.dem;
      // trail walker: steers along the trail like a player; sprint 'auto' sprints while stamina > 40; hops if it stalls
      window.__walk = (n, sprint = false, stop) => { let last = -1; for (let i = 0; i < n; i++) { const a = d.trailArc(g.pos.x, g.pos.z), s = a ? a.s : 0, k = Math.round(s / 2) + 5, q = d.trailPoint(k);
        g.cam.yaw = Math.atan2(q.x - g.pos.x, q.z - g.pos.z); g.setVirtualInput({ f: 1, s: 0, sprint: sprint === 'auto' ? g.loop.stamina > 40 : sprint }); g.advance(1 / 30, 1, false);
        if (i % 45 === 44) { if (s - last < 0.6) g.press('jump'); last = s; } if (stop && stop()) break; } g.setVirtualInput(null); };
    });
    const C2 = await page.evaluate(() => { const L = window.__game.loop, S = L.save; return { camp: L.camp.level, am: S.items.amulet, slippers: !!S.gear.slippers, v: S.v, max: L.eff.staminaMax, cleaned: L.cleaned, b2: S.best[2], dOld: S.daily['2026-12-29'], b0: S.best[0], stored: JSON.parse(L.stored) }; });
    ok(C2.cleaned === 2 && !C2.b2 && !C2.dOld && C2.b0 && C2.b0.time >= 60 && !C2.stored.best[2] && C2.v === 2, 'an old save with impossible times (8.4 s best, 5.5 s daily) is migrated to v' + C2.v + ': ' + C2.cleaned + ' impossible entries cleared, the real best (' + (C2.b0 ? C2.b0.time.toFixed(1) : '-') + ' s) kept');
    ok(C1.ok1 && C1.a2 === C1.a - 5 && C1.ok2 && C1.a3 === C1.a2 - 4 && C1.camp === 1 && C1.stored.camp === 1 && C2.camp === 1 && C2.am === C1.a3 && C2.slippers && C2.v === 2, 'camp: tarp costs 5 amulets, slippers 4; both persist across a reload (save v' + C2.v + ', ' + C2.am + ' amulets left)');
    // gear effects, measured
    const G = await page.evaluate(() => {
      const g = window.__game, L = g.loop, d = g.dem, r = {};
      const drain = () => { const p = d.trailPoint(40); g.teleport(p.x, p.z); g.advance(1 / 30, 3, false); L.stamina = L.eff.staminaMax; const s0 = L.stamina; window.__walk(60, true); return s0 - L.stamina; };
      L.setGear({}); r.d0 = drain(); r.w0 = document.getElementById('panel').offsetWidth; L.setGear({ slippers: true }); r.d1 = drain(); r.w1 = document.getElementById('panel').offsetWidth;
      const s = g.swings[0], dx = s.grabAt.x - s.deck.x, dz = s.grabAt.z - s.deck.z, l = Math.hypot(dx, dz);
      const reach = () => { let last = 0; for (let k = 0; k <= 40; k++) { const dd = 1 + k * 0.25; g.teleport(s.deck.x + dx / l * dd, s.deck.z + dz / l * dd); g.advance(1 / 30, 2, false); if (g.swing.near) last = dd; } return last; };
      L.setGear({}); r.g0 = reach(); L.setGear({ rope: true }); r.g1 = reach(); r.grabR = L.grabR;
      // swim: find open water off the beach
      const B = d.beachPt; let sp = null; for (let rr = 10; rr < 200 && !sp; rr += 3) for (let a = 0; a < 6.28; a += 0.2) { const x = B.x + Math.cos(a) * rr, z = B.z + Math.sin(a) * rr; if (d.groundAt(x, z) < -1.6) { sp = { x, z, a: Math.atan2(Math.cos(a), Math.sin(a)) + Math.PI / 2 }; break; } }
      const swim = () => { g.teleport(sp.x, sp.z); g.advance(1 / 30, 5, false); const x0 = g.pos.x, z0 = g.pos.z; g.cam.yaw = sp.a; g.setVirtualInput({ f: 1, s: 0 }); let sw = 0; for (let i = 0; i < 60; i++) { g.advance(1 / 30, 1, false); if (L.swimming) sw++; } g.setVirtualInput(null); return { d: Math.hypot(g.pos.x - x0, g.pos.z - z0), sw }; };
      L.setGear({}); r.s0 = sp && swim(); L.setGear({ mask: true }); r.s1 = sp && swim(); L.setGear({});
      return r;
    });
    ok(G.d1 < G.d0 * 0.85 && G.w1 > G.w0, 'better slippers: sprint drain ' + G.d0.toFixed(1) + ' -> ' + G.d1.toFixed(1) + ' stamina in 2 s, stamina bar ' + G.w0 + ' -> ' + G.w1 + ' px');
    ok(G.g1 >= G.g0 + 1.5 && G.grabR > 3.2, 'rope coil: grab prompt reach ' + G.g0.toFixed(2) + ' -> ' + G.g1.toFixed(2) + ' m from the deck');
    ok(G.s0 && G.s1 && G.s0.sw > 50 && G.s1.sw > 50 && G.s1.d > G.s0.d * 1.4, 'dive mask: swim 2 s ' + (G.s0 ? G.s0.d.toFixed(2) : '-') + ' -> ' + (G.s1 ? G.s1.d.toFixed(2) : '-') + ' m');
    // daily run: stable seed per HST date, share text without links, copy button
    const D = await page.evaluate(async () => {
      const g = window.__game, L = g.loop, r = {};
      r.a = L.dailyFor('2026-12-30'); r.b = L.dailyFor('2026-12-30'); r.c = L.dailyFor('2026-12-31');
      r.hst = L.hstDate(new Date('2026-12-31T05:00:00Z')); r.today = L.daily;
      L.armDaily(); L.toGate(L.daily.stretch); g.advance(1 / 30, 3, false); window.__walk(240, false, () => !!L.run); r.run = L.run && { daily: L.run.daily, i: L.run.i };
      window.__walk(20000, 'auto', () => !L.run); r.dailyRes = L.last && { rejected: L.last.rejected || null, time: L.last.time };
      r.share = L.last && L.last.share; const btn = document.getElementById('copyshare'); r.btn = !!btn;
      if (btn) { btn.click(); await new Promise((res) => setTimeout(res, 300)); r.btnText = btn.textContent; }
      r.copied = window.__copied; try { r.clip = await navigator.clipboard.readText(); } catch (e) { r.clip = null; }
      return r;
    });
    ok(JSON.stringify(D.a) === JSON.stringify(D.b) && D.hst === '2026-12-30' && D.a.stretch >= 0 && D.a.stretch < 5 && ['swings', 'nosprint', 'guava10'].includes(D.a.mod), 'daily run seed is stable for an HST date (2026-12-30 -> stretch ' + (D.a.stretch + 1) + ', ' + D.a.mod + '; 12-31 -> stretch ' + (D.c.stretch + 1) + ', ' + D.c.mod + ')');
    ok(D.run && D.run.daily && D.dailyRes && !D.dailyRes.rejected && typeof D.share === 'string' && D.share.length > 20 && !/https?:|www\.|:\/\/|\.(com|net|org|io|app)\b/i.test(D.share) && /⏱/.test(D.share), 'daily share text has emoji and no links: ' + JSON.stringify(D.share));
    ok(D.btn && D.copied === D.share && (D.clip === null || D.clip === D.share), 'copy button puts the share text on the clipboard (' + (D.clip === null ? 'clipboard read not permitted; copy handler verified' : 'read back from navigator.clipboard') + ', button: ' + D.btnText + ')');
    ok(log.length === 0, 'gameplay loop checks: 0 console errors' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
  }
  console.log('Trail walk (v0.7.1): beach to the falls on foot, through every stream crossing, no teleport');
  {
    const { ctx, page, log } = await open(browser, 800, 600, '?manual=1&reset=1&quality=low&terrain=dem', false);
    await page.evaluate(() => { const g = window.__game, d = g.dem, a0 = d.trailArc(g.pos.x, g.pos.z);
      window.__TW = { n: 0, hops: 0, last: -1, maxStep: 0, s0: a0.s, s: a0.s, px: g.pos.x, pz: g.pos.z, wet: 0,
        cross: d.crossings.map((c) => { const a = d.trailArc(c.x, c.z); return { kind: c.kind, s: a.s, off: a.d, x: c.x, z: c.z, min: Infinity }; }).filter((c) => c.off < 10 && c.s > a0.s + 2).sort((p, q) => p.s - q.s) }; });
    let tw;
    for (let chunk = 0; chunk < 40; chunk++) {
      tw = await page.evaluate(() => { const g = window.__game, d = g.dem, W = window.__TW;
        for (let i = 0; i < 3000; i++) { const a = d.trailArc(g.pos.x, g.pos.z), s = a ? a.s : 0, q = d.trailPoint(Math.round(s / 2) + 4);
          g.cam.yaw = Math.atan2(q.x - g.pos.x, q.z - g.pos.z); g.setVirtualInput({ f: 1, s: 0, sprint: g.loop.stamina > 40 }); g.advance(1 / 30, 1, false); W.n++;
          const st = Math.hypot(g.pos.x - W.px, g.pos.z - W.pz); W.maxStep = Math.max(W.maxStep, st); W.px = g.pos.x; W.pz = g.pos.z; W.s = Math.max(W.s, s);
          if (g.state === 'Swimming') W.wet++;
          for (const c of W.cross) c.min = Math.min(c.min, Math.hypot(g.pos.x - c.x, g.pos.z - c.z));
          if (W.n % 45 === 0) { if (s - W.last < 0.6) { W.hops++; g.press('jump'); } W.last = s; }
          if (s >= d.trailLength - 6) { W.done = true; break; } }
        g.setVirtualInput(null); return { ...W, len: d.trailLength }; });
      if (tw.done) break;
    }
    const passed = tw.cross.filter((c) => c.min < 6).length;
    ok(tw.done && passed === tw.cross.length && tw.cross.length >= 8 && tw.maxStep < 1, 'walked the whole trail on foot: ' + Math.round(tw.s - tw.s0) + ' m from the beach to the falls in ' + Math.round(tw.n / 30) + ' s of game time, through all ' + passed + '/' + tw.cross.length + ' stream crossings (' + tw.cross.map((c) => c.kind + ' @' + Math.round(c.s) + ' m').join(', ') + '), largest single step ' + tw.maxStep.toFixed(2) + ' m (no teleport), ' + tw.hops + ' hops, ' + (tw.wet / 30).toFixed(1) + ' s swimming');
    ok(log.length === 0, 'trail walk: 0 console errors' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
  }
  for (const [w, h, mobile] of [[390, 844, true], [768, 1024, true], [1280, 800, false]]) {
    const { ctx, page, log } = await open(browser, w, h, '?terrain=dem', mobile);
    await page.waitForTimeout(1500);
    await page.evaluate(() => { const L = window.__game.loop; if (L) { L.toCamp(); L.openCamp(); } });
    await page.waitForTimeout(300);
    const ov = await page.evaluate(() => ({ menu: !document.getElementById('campmenu').hidden, mr: document.getElementById('campmenu').getBoundingClientRect().right, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, iw: innerWidth, ih: innerHeight, dog: !!window.__game.dog }));
    ok(ov.sw <= ov.iw && ov.sh <= ov.ih && ov.dog && ov.menu && ov.mr <= ov.iw && log.length === 0, w + 'x' + h + ': v0.7 build loads, camp menu open, no overflow and 0 console errors' + (log.length ? ' -> ' + log.join(' | ') : ''));
    const cv = await page.evaluate(async () => { const L = window.__game.loop; L.closeCamp(); L.showCard({ i: 0, time: 301.2, combo: 3, stars: 2, items: { amulet: 4, stone: 1 }, newBest: true, unlocked: [1], daily: false, par: 271 });
      await new Promise((r) => setTimeout(r, 300)); const card = document.getElementById('card'), cr = card.getBoundingClientRect(), hits = [];
      for (const id of ['badge', 'panel', 'amulets', 'runhud', 'toast', 'pop', 'combo', 'current', 'teaser', 'hint', 'prompt', 'campbtn', 'mute', 'joy', 'sprint', 'grab', 'jump', 'slide']) { const e = document.getElementById(id); if (!e) continue;
        const cs = getComputedStyle(e), r = e.getBoundingClientRect(); if (e.hidden || cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0 || r.width === 0 || r.height === 0) continue;
        if (r.left < cr.right && r.right > cr.left && r.top < cr.bottom && r.bottom > cr.top) hits.push(id + ' ' + [r.left, r.top, r.right, r.bottom].map(Math.round).join(',')); }
      return { shown: !card.hidden, card: [cr.left, cr.top, cr.right, cr.bottom].map(Math.round).join(','), hits, sw: document.documentElement.scrollWidth, iw: innerWidth }; });
    ok(cv.shown && cv.hits.length === 0 && cv.sw <= cv.iw, w + 'x' + h + ': results card (' + cv.card + ') overlaps no visible HUD element' + (cv.hits.length ? ' -> OVERLAP ' + cv.hits.join(' | ') : ''));
    await ctx.close();
  }

  // ---------- v0.9 rocks + river boulders ----------
  console.log('Rocks + river boulders (v0.9)');
  {
    const { ctx, page, log } = await open(browser, 390, 844, '?quality=low&terrain=dem&reset=1', true);
    const rs = await page.evaluate(() => { const g = window.__game, R = g.rocks, d = g.dem, st = R.stats(), cl = R.clearance();
      // the tread itself: no boulder bump anywhere on the trail centreline or 1 m either side of it
      let bumps = 0, checked = 0;
      for (let k = 0; k < d.trailN - 1; k++) { const a = d.trailPoint(k), b = d.trailPoint(k + 1), tx = b.x - a.x, tz = b.z - a.z, tl = Math.hypot(tx, tz) || 1;
        for (const o of [-1, 0, 1]) { const x = a.x - tz / tl * o, z = a.z + tx / tl * o; checked++; if (R.topAt(x, z) > d.groundAt(x, z) + 0.02) bumps++; } }
      const fords = d.crossings.map((c) => { let n = 0; for (let k = 0; k < d.trailN; k++) { const p = d.trailPoint(k); if (Math.hypot(p.x - c.x, p.z - c.z) < 15 && R.topAt(p.x, p.z) > d.groundAt(p.x, p.z) + 0.02) n++; } return n; });
      return { st, cl, bumps, checked, fords }; });
    const c = rs.st.counts;
    ok(rs.cl.inChannel >= 300 && c.relief >= 50 && c.crossing >= 60 && c.falls >= 15 && c.stones >= 300 && c.talus >= 10 && c.beach >= 3,
      'rocks placed: ' + rs.st.total + ' in all, ' + rs.cl.inChannel + ' boulders in the stream bed (' + c.relief + ' on real lidar bumps), ' + c.crossing + ' at the crossings, ' + c.falls + ' round the falls pool, ' + c.stones + ' shallows stones, ' + c.talus + ' talus, ' + c.beach + ' beach boulders');
    ok(rs.bumps === 0 && rs.fords.every((n) => n === 0) && rs.cl.trail >= 1.8 && rs.cl.ford >= 3.5,
      'crossing path clear: 0 boulder bumps on ' + rs.checked + ' trail samples (centreline ±1 m) and through all ' + rs.fords.length + ' crossings; nearest rock edge ' + rs.cl.trail.toFixed(1) + ' m from the tread, ' + rs.cl.ford.toFixed(1) + ' m at the fords');
    ok(rs.cl.swing >= 5 && rs.cl.marker >= 3, 'rope-swing arcs and markers kept clear: nearest rock ' + rs.cl.swing.toFixed(1) + ' m from a swing line, ' + rs.cl.marker.toFixed(1) + ' m from a marker');
    // hero vs boulder: walking into a big one stops you (never inside it); a hop from its foot lands on top
    const hc = await page.evaluate(() => { const g = window.__game, Rk = g.rocks, d = g.dem;
      const cand = Rk.rocks.filter((r) => r.wy < -500 && r.R >= 1.2 && r.top - d.groundAt(r.x, r.z) > 0.8 && r.kind !== 'talus').map((r) => ({ r, a: d.trailArc(r.x, r.z, 40) })).filter((q) => q.a).sort((a, b) => a.a.s - b.a.s);
      for (const { r } of cand.slice(0, 15)) {
        let best = null; for (let a = 0; a < 6.28; a += 0.39) { const x = r.x + Math.sin(a) * (r.R + 1.6), z = r.z + Math.cos(a) * (r.R + 1.6); if (g.water(x, z).depth > 0) continue; const sl = Math.abs(d.groundAt(x, z) - d.groundAt(r.x, r.z)); if (!best || sl < best.sl) best = { sl, a }; }
        if (!best) continue;
        const run = (jump) => { const o = jump ? r.R + 0.5 : r.R + 1.6, sx = r.x + Math.sin(best.a) * o, sz = r.z + Math.cos(best.a) * o; g.teleport(sx, sz); g.cam.yaw = Math.atan2(r.x - sx, r.z - sz);
          const states = new Set(); let minIn = Infinity;
          for (let i = 0; i < 90; i++) { g.setVirtualInput(jump && i > 22 ? null : { f: 1, s: 0 }); if (jump && i === 1) g.press('jump'); g.advance(1 / 30, 1, false); const P = g.pos, top = Rk.topAt(P.x, P.z); states.add(g.state); if (top > -1e9 && g.state !== 'Airborne') minIn = Math.min(minIn, P.y - top); }
          g.setVirtualInput(null); const P = g.pos; return { lift: P.y - d.groundAt(P.x, P.z), dc: Math.hypot(P.x - r.x, P.z - r.z), states: [...states], minIn }; };
        const w = run(false); if (!w.states.includes('Blocked')) continue;
        const h = run(true); return { R: r.R, H: r.top - d.groundAt(r.x, r.z), w, h };
      }
      return null; });
    ok(!!hc && hc.w.minIn >= -0.02 && hc.w.dc > hc.R * 0.5, 'walking into a ' + (hc ? hc.H.toFixed(1) : '?') + ' m boulder: Blocked at its side (stopped ' + (hc ? hc.w.dc.toFixed(1) : '?') + ' m from its centre), never inside it');
    ok(!!hc && hc.h.lift > 0.3 && hc.h.dc < hc.R && hc.h.minIn >= -0.02, 'hop from its foot: landed on top, ' + (hc ? hc.h.lift.toFixed(2) : '?') + ' m above the ground beside it');
    const rows = [];
    for (const where of ['beach', 'trail middle', 'falls']) {
      await page.evaluate((where) => { const g = window.__game, d = g.dem; const p = where === 'beach' ? d.trailPoint(6) : where === 'falls' ? { x: d.falls.base.x, z: d.falls.base.z - 40 } : d.trailPoint(Math.round(d.trailN / 2));
        g.teleport(p.x, p.z); if (where === 'falls') { g.cam.yaw = Math.atan2(d.falls.x - p.x, d.falls.z - p.z); g.cam.pitch = 0.05; } }, where);
      await page.keyboard.down('w'); await page.waitForTimeout(1500); await page.keyboard.up('w'); await page.waitForTimeout(300);
      const inf = await info(page), rd = await page.evaluate(() => window.__game.rocks.stats().drawn[0]); rows.push({ where, calls: inf.calls, tris: inf.triangles, rd });
    }
    ok(rows.every((r) => r.calls <= 31 && r.tris <= 97000) && rows.some((r) => r.rd > 0), '390 low phone budget with rocks: ' + rows.map((r) => r.where + ' ' + r.calls + '/' + r.tris + ' (' + r.rd + ' rocks)').join(', ') + ' (≤31 calls, ≤97k tris)');
    ok(log.length === 0, 'rocks: 0 console errors' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
  }
  // ---------- v0.10 real landmarks ----------
  console.log('v0.10 real landmarks (docs/landmarks.md)');
  {
    const { ctx, page, log } = await open(browser, 1280, 800, '?quality=high&terrain=dem&reset=1');
    const L = await page.evaluate(() => { const g = window.__game, lm = g.landmarks; return { list: lm.list, st: lm.stats(), cl: lm.clearance(), caves: lm.caves }; });
    const by = Object.fromEntries(L.list.map((l) => [l.id, l])), need = ['sea-cave', 'beach', 'warning-sign', 'junction-sign', 'bamboo', 'picnic-shelter', 'coffee-ruins', 'first-crossing', 'second-crossing', 'stone-walls', 'falls'];
    const posesOk = L.list.every((l) => l.view && ['x', 'y', 'z', 'tx', 'ty', 'tz'].every((k) => Number.isFinite(l.view[k])) && Number.isFinite(l.face));
    ok(need.every((id) => by[id]) && posesOk, L.list.length + ' landmarks placed, each with a matched camera spot and heading: ' + L.list.map((l) => l.id + ' ' + Math.round(l.face) + '°').join(', '));
    const near = (l, x, z) => Math.hypot(l.x - x, l.z - z);
    ok(near(by.falls, 1966.6, 3009.4) < 80 && near(by['first-crossing'], 2035.4, 1700.6) < 8 && near(by['second-crossing'], 2052.0, 2621.8) < 10,
      'falls ' + near(by.falls, 1966.6, 3009.4).toFixed(0) + ' m from the OSM falls node; first crossing ' + near(by['first-crossing'], 2035.4, 1700.6).toFixed(1) + ' m from the OSM trail/stream shared node; second crossing ' + near(by['second-crossing'], 2052.0, 2621.8).toFixed(1) + ' m from the OSM stepping stones');
    ok(by['sea-cave'].x < 1600 && L.caves.length === 2 && L.caves.every((c) => Number.isFinite(c.y0) && c.y0 < 6), 'sea caves: main cave at the west (south-west) end of the beach (x ' + by['sea-cave'].x.toFixed(0) + '), mouth floors ' + L.caves.map((c) => c.y0.toFixed(1)).join(' / ') + ' m above sea level');
    ok(L.st.culms >= 150 && L.st.wallStones >= 100 && L.cl.kinds.chimney === 1 && L.cl.kinds.shelter === 4, 'bamboo stand of ' + L.st.culms + ' culms, ' + L.st.wallStones + ' stacked wall stones, chimney + shelter built (' + L.st.areas.map((a) => a.name + ' ' + a.tris + ' tris').join(', ') + ')');
    ok(L.cl.trail >= 2.0 && L.cl.swing >= 12 && L.cl.crossing >= 6, 'landmarks keep clear: nearest standing piece ' + L.cl.trail.toFixed(2) + ' m from the trail centre (≥2), ' + L.cl.swing.toFixed(1) + ' m from a rope swing (≥12), ' + L.cl.crossing.toFixed(1) + ' m from a crossing (≥6)');
    const sh = await page.evaluate(() => { const g = window.__game, lm = g.landmarks; lm.shot('falls'); g.advance(1 / 30, 3, true); const on = { shot: lm.shotOn, hero: lm.heroShown, cam: g.camPos, v: lm.list.find((l) => l.id === 'falls').view };
      lm.shot(null); g.advance(1 / 30, 3, true); return { on, off: { shot: lm.shotOn, hero: lm.heroShown } }; });
    ok(sh.on.shot && !sh.on.hero && Math.hypot(sh.on.cam.x - sh.on.v.x, sh.on.cam.z - sh.on.v.z) < 0.01 && !sh.off.shot && sh.off.hero, 'landmark camera hook: eye at the matched spot with hiker + dog hidden, then back to the normal camera');
    ok(log.length === 0, 'landmarks: 0 console errors' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
    const ph = await open(browser, 390, 844, '?quality=low&terrain=dem&reset=1', true), rows = [];
    for (const id of ['sea-cave', 'bamboo', 'coffee-ruins', 'first-crossing', 'stone-walls', 'falls']) {
      const r = await ph.page.evaluate((id) => { const g = window.__game, v = g.landmarks.list.find((l) => l.id === id).view; g.teleport(v.x, v.z); g.cam.yaw = Math.atan2(v.tx - v.x, v.tz - v.z); g.cam.pitch = 0.08; for (let i = 0; i < 30; i++) g.advance(1 / 30, 1, true); return { id, calls: g.stats.calls, tris: g.stats.triangles }; }, id); // 30 drawn frames, as in play
      rows.push(r);
    }
    ok(rows.every((r) => r.calls <= 31 && r.tris <= 97000) && ph.log.length === 0, '390 low phone budget at the landmarks: ' + rows.map((r) => r.id + ' ' + r.calls + '/' + r.tris).join(', ') + ' (≤31 calls, ≤97k tris)');
    await ph.ctx.close();
  }
  // ---------- v0.12 hog rider + sprint-swim ----------
  console.log('v0.12 wild boars, taming, hog rider, hog-run anti-cheat, sprint-swim');
  {
    const { ctx, page, log } = await open(browser, 1280, 800, '?manual=1&reset=1&quality=high&terrain=dem');
    await page.evaluate(() => { const g = window.__game;
      window.__st = (n, inp) => { for (let i = 0; i < n; i++) { if (inp) g.setVirtualInput(typeof inp === 'function' ? inp(i) : inp); g.advance(1 / 30, 1, false); } g.setVirtualInput(null); };
      window.__sneakTo = (bi, stop = 2.2) => { const H = g.hogs; let k = 0; while (H.list[bi].d > stop && k < 400 && H.list[bi].mode !== 'flee') { const b = H.list[bi], P = g.pos; g.cam.yaw = Math.atan2(b.x - P.x, b.z - P.z); window.__st(1, { f: 1, s: 0, sneak: true }); k++; } return k; }; });
    const A = await page.evaluate(() => { const g = window.__game, H = g.hogs, L = g.loop, st = window.__st, r = {};
      r.homes = H.list.map((b) => b.home.lc); r.tris = H.tris;
      const b = H.list[1], yaw = b.yaw; L.setCamp(0); L.addPouch('guava', 1);
      g.teleport(b.x - Math.sin(yaw) * 8, b.z - Math.cos(yaw) * 8); st(10); r.hint = H.hint; r.hints = H.stats.hints; r.toast = document.getElementById('toast').textContent;
      H.place(1, b.x, b.z, yaw); g.teleport(b.x - Math.sin(yaw) * 6, b.z - Math.cos(yaw) * 6); window.__sneakTo(1); r.lockedCtx = H.context; g.press('grab'); st(3, { f: 0, s: 0, sneak: true }); r.tameLocked = H.tame;
      // walking (not sneaking) up from behind: it hears you and bolts
      H.place(1, b.x, b.z, yaw); g.teleport(b.x - Math.sin(yaw) * 5, b.z - Math.cos(yaw) * 5); g.cam.yaw = yaw; const modes = new Set();
      for (let i = 0; i < 60; i++) { st(1, { f: 1, s: 0 }); modes.add(H.list[1].mode); if (H.list[1].mode === 'flee') break; } r.walkModes = [...modes];
      // the Shack: sneak up from behind, feed, tame
      L.setCamp(2); H.place(1, b.x, b.z, yaw); g.teleport(b.x - Math.sin(yaw) * 6, b.z - Math.cos(yaw) * 6); st(2);
      const t0 = g.pos; st(30, { f: 0, s: 0, sneak: true }); r.sneakState = g.state;
      g.cam.yaw = Math.atan2(b.x - g.pos.x, b.z - g.pos.z); const p0 = g.pos; st(30, { f: 1, s: 0, sneak: true }); const p1 = g.pos; r.sneakSpeed = Math.hypot(p1.x - p0.x, p1.z - p0.z); r.sneakMoving = g.state;
      window.__sneakTo(1); r.feedMode = H.list[1].mode; r.feedCtx = H.context; r.prompt = H.prompt; r.d = H.list[1].d;
      g.press('grab'); st(2, { f: 0, s: 0, sneak: true }); r.tame = H.tame; r.hearts = H.heartsShown; r.pouch = L.pouch;
      st(30); r.rideCtx = H.context; g.press('grab'); st(2); r.riding = H.riding; r.state = g.state; r.grab = H.grabLabel;
      return r; });
    ok(A.homes.length >= 5 && A.homes.every(Boolean) && A.tris <= 300, A.homes.length + ' boar homes, all in alien forest / shrubland on the land-cover map; one shared ' + A.tris + '-triangle boar mesh');
    ok(A.hint && A.hints >= 1 && A.lockedCtx === 'locked' && A.tameLocked === -1, 'Shack gate: before the Shack the hint shows ("Reach the Shack to tame boars") and feeding does nothing (context ' + A.lockedCtx + ')');
    ok(A.walkModes.includes('flee'), 'walking up from behind: the boar hears you and bolts (' + A.walkModes.join(' → ') + ')');
    ok(A.sneakState === 'Crouching' && A.sneakMoving === 'Sneaking' && Math.abs(A.sneakSpeed - 0.85) < 0.1, 'crouch-sneak: hold C → Crouching / Sneaking at ' + A.sneakSpeed.toFixed(2) + ' m/s');
    ok(A.feedMode !== 'flee' && A.feedCtx === 'feed' && /feed/.test(A.prompt) && A.tame === 1 && A.hearts && A.pouch.guava === 0, 'taming: sneaked to ' + A.d.toFixed(1) + ' m without spooking it, "' + A.prompt + '", fed the guava → tamed with hearts, pouch empty');
    ok(A.rideCtx === 'ride' && A.riding && A.state === 'Riding' && A.grab === 'Hop off', 'mount: the tame hog follows, E rides it (state ' + A.state + ', touch button "' + A.grab + '")');
    // speed on the flat beach behind the camp, time-averaged; then a charge
    const S = await page.evaluate(() => { const g = window.__game, H = g.hogs, d = g.dem, st = window.__st, r = {};
      const a = d.trailPoint(8), b = d.trailPoint(40); g.teleport(a.x, a.z); H.place(H.tame, a.x + 1.2, a.z, Math.atan2(b.x - a.x, b.z - a.z)); st(2); g.press('grab'); st(2); r.mounted = H.riding;
      const steer = (i, sprint) => { const ar = d.trailArc(g.pos.x, g.pos.z), q = d.trailPoint(Math.round((ar ? ar.s : 0) / 2) + 6); g.cam.yaw = Math.atan2(q.x - g.pos.x, q.z - g.pos.z); return { f: 1, s: 0, sprint }; };
      st(45, (i) => steer(i, false)); const d0 = H.stats.rideDist, t0 = H.stats.rideTime; st(60, (i) => steer(i, false)); r.avg = (H.stats.rideDist - d0) / (H.stats.rideTime - t0);
      const m0 = H.stats.maxSpeed; st(2, (i) => steer(i, true)); r.charging = H.charging; st(40, (i) => steer(i, false)); r.max = H.stats.maxSpeed; r.charges = H.stats.charges;
      r.barks = g.dog.stats.rideBarks || 0; r.dogDist = g.dog.dist; r.fov = g.fx.fovKick; r.dust = g.fx.dust; r.sprint = H.SPRINT; r.top = H.CHARGE_V; return r; });
    ok(S.mounted && S.avg > S.sprint * 1.3 && S.avg <= 6.2, 'mounted speed (time-averaged over 2 s from the beach): ' + S.avg.toFixed(2) + ' m/s vs ' + S.sprint + ' m/s on-foot sprint');
    ok(S.charges === 1 && S.max > 6.4 && S.max <= S.top + 0.3, 'charge burst: peak ' + S.max.toFixed(2) + ' m/s (cap ' + S.top + ')');
    ok(S.barks >= 1 && S.dogDist < 10 && S.fov > 1, 'the dog runs alongside (' + S.dogDist.toFixed(1) + ' m) barking ' + S.barks + '×; FOV kick ' + S.fov.toFixed(1) + '°');
    const B = await page.evaluate(() => { const g = window.__game, H = g.hogs, st = window.__st, r = {};
      // brush: aim at the nearest crashable plant
      const sp = H.brushSpots(g.pos.x, g.pos.z, 30).filter((q) => q.dist > 5 && !H.rockAt(q.x, q.z) && g.water(q.x, q.z).depth === 0);
      const t = sp[0]; r.target = t && t.kind; const c0 = H.stats.crashes, tr0 = H.trampled;
      for (let i = 0; i < 150 && t; i++) { g.cam.yaw = Math.atan2(t.x - g.pos.x, t.z - g.pos.z); st(1, { f: 1, s: 0 }); if (H.stats.crashes > c0) break; }
      r.crashes = H.stats.crashes - c0; r.lc = H.lastCrash; r.trampled = H.trampled - tr0; r.dust = g.fx.dust; r.riding = H.riding; return r; });
    ok(B.crashes >= 1 && B.lc && B.lc.after < B.lc.before && B.trampled >= 1 && B.dust > 0, 'brush crash through a ' + B.target + ': trampled flat with a leaf burst, speed ' + (B.lc ? B.lc.before.toFixed(2) + ' → ' + B.lc.after.toFixed(2) : '?') + ' m/s');
    const R = await page.evaluate(() => { const g = window.__game, H = g.hogs, d = g.dem, Rk = g.rocks, st = window.__st;
      const cand = Rk.rocks.filter((r) => r.R >= 1.2 && r.top - d.groundAt(r.x, r.z) > 0.8 && r.kind !== 'talus').map((r) => ({ r, a: d.trailArc(r.x, r.z, 40) })).filter((q) => q.a).sort((a, b) => a.a.s - b.a.s);
      for (const { r } of cand.slice(0, 20)) {
        let sp = null; for (let a = 0; a < 6.28; a += 0.39) { const x = r.x + Math.sin(a) * (r.R + 4), z = r.z + Math.cos(a) * (r.R + 4); if (g.water(x, z).depth > 0 || H.rockAt(x, z) || H.slopeDeg(x, z) > 12 || Math.abs(d.groundAt(x, z) - d.groundAt(r.x, r.z)) > 1) continue; sp = { x, z }; break; }
        if (!sp) continue;
        g.teleport(sp.x + 1.3, sp.z); H.place(H.tame, sp.x, sp.z, Math.atan2(r.x - sp.x, r.z - sp.z)); st(2); g.press('grab'); st(1); if (!H.riding) continue;
        const b0 = H.stats.blocked; let minD = 99; for (let i = 0; i < 90; i++) { g.cam.yaw = Math.atan2(r.x - g.pos.x, r.z - g.pos.z); st(1, { f: 1, s: 0 }); minD = Math.min(minD, Math.hypot(g.pos.x - r.x, g.pos.z - r.z)); }
        return { R: r.R, H: r.top - d.groundAt(r.x, r.z), minD, blocked: H.stats.blocked - b0, riding: H.riding };
      } return null; });
    ok(!!R && R.blocked > 0 && R.minD > R.R * 0.6 && R.riding, 'boulder: the hog stops at a ' + (R ? R.H.toFixed(1) : '?') + ' m boulder (closest ' + (R ? R.minD.toFixed(1) : '?') + ' m from its centre, radius ' + (R ? R.R.toFixed(1) : '?') + ' m), never climbs it');
    const W = await page.evaluate(() => { const g = window.__game, H = g.hogs, d = g.dem, st = window.__st;
      const pools = d.pools.filter((p) => p.kind === 'pool' && p.depth > 1.3).sort((a, b) => b.depth - a.depth);
      for (const p of pools) {
        let sp = null; for (let a = 0; a < 6.28; a += 0.26) { const x = p.x + Math.sin(a) * (p.r + 3), z = p.z + Math.cos(a) * (p.r + 3); if (g.water(x, z).depth > 0 || H.rockAt(x, z)) continue; sp = { x, z }; break; }
        if (!sp) continue;
        g.teleport(sp.x, sp.z + 1.3); H.place(H.tame, sp.x, sp.z, Math.atan2(p.x - sp.x, p.z - sp.z)); st(2); g.press('grab'); st(1); if (!H.riding) continue;
        const bl0 = H.stats.bails, states = new Set();
        for (let i = 0; i < 240 && H.riding; i++) { g.cam.yaw = Math.atan2(p.x - g.pos.x, p.z - g.pos.z); st(1, { f: 1, s: 0 }); }
        st(3); const hb = H.list[H.tame]; states.add(g.state);
        return { bails: H.stats.bails - bl0, riding: H.riding, state: g.state, hogDepth: g.water(hb.x, hb.z).depth, depth: p.depth };
      } return null; });
    ok(!!W && W.bails === 1 && !W.riding && /Swimming|Wading/.test(W.state) && W.hogDepth < 0.3, 'swim-depth water: the hog bails you off (' + (W ? W.state : '?') + ') and goes back to the bank (its depth ' + (W ? W.hogDepth.toFixed(2) : '?') + ' m)');
    const C = await page.evaluate(() => { const L = window.__game.loop, s = L.stretches[0], r = {};
      r.len = s.len; r.min = s.minTime; r.hmin = s.hogMinTime;
      const foot = L.testRun(0, s.minTime * 0.95, false), hogOk = L.testRun(0, s.minTime * 0.8, true), hogFast = L.testRun(0, s.hogMinTime * 0.9, true);
      r.foot = foot.rejected; r.hogOk = { rej: hogOk.rejected || '', mounted: hogOk.mounted, stars: hogOk.stars, unl: hogOk.unlocked.length, newBest: hogOk.newBest }; r.hogFast = hogFast.rejected;
      const sv = L.save; r.best0 = sv.best[0] || null; r.hogBest0 = sv.hogBest[0] || null; return r; });
    ok(C.foot === 'fast' && C.hogOk.rej === '' && C.hogOk.mounted && C.hogOk.stars === 0 && C.hogOk.unl === 0 && C.hogFast === 'fast' && !C.best0 && C.hogBest0 && Math.abs(C.hmin - C.len / 9) < 0.01,
      'hog-run anti-cheat: a ' + (C.min * 0.8).toFixed(1) + ' s mounted run of stretch 1 banks on the hog board only (no foot best, stars or unlocks); under ' + C.hmin.toFixed(1) + ' s (len / 9 m/s) is rejected; foot floor stays ' + C.min.toFixed(1) + ' s');
    const SW = await page.evaluate(() => { const g = window.__game; return [g.simulateSwim({}), g.simulateSwim({ sprint: true }), g.simulateSwim({ mask: true }), g.simulateSwim({ sprint: true, mask: true }), g.simulateSwim({ sprint: true, stamina: 0 })]; });
    const [s0, s1, s2, s3, s4] = SW;
    ok(Math.abs(s0.speed - 0.9) < 0.02 && Math.abs(s1.speed - 1.35) < 0.02 && s1.sprintSwim && !s0.sprintSwim && s1.phase > s0.phase * 1.5, 'sprint-swim: ' + s0.speed.toFixed(2) + ' → ' + s1.speed.toFixed(2) + ' m/s (×1.5), faster stroke');
    ok(Math.abs(s1.drain - 10 / 3) < 0.2 && Math.abs(s0.drain - 0.5) < 0.05 && Math.abs(s4.speed - 0.45) < 0.05, 'sprint-swim drains ~3.3/s (~30 s from full), normal swimming ~0.5/s (' + s1.drain.toFixed(1) + '/s vs ' + s0.drain.toFixed(1) + '/s); winded = no sprint stroke (' + s4.speed.toFixed(2) + ' m/s)');
    ok(Math.abs(s2.speed - 1.44) < 0.02 && Math.abs(s3.speed - 2.16) < 0.03 && s3.speed < 6.5, 'dive mask stacks: ' + s2.speed.toFixed(2) + ' m/s, with sprint ' + s3.speed.toFixed(2) + ' m/s (still far under the 6.5 m/s foot cap)');
    ok(log.length === 0, 'hog rider: 0 console errors' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
    // phone budget while riding with the dog alongside (390 low)
    const ph = await open(browser, 390, 844, '?quality=low&terrain=dem&reset=1&manual=1', true);
    const PB = await ph.page.evaluate(() => { const g = window.__game, H = g.hogs, L = g.loop, d = g.dem, rows = [];
      L.setCamp(2); L.addPouch('guava', 1); const b = H.list[1]; g.teleport(b.x - 1.6, b.z); H.place(1, b.x, b.z, 0);
      g.setVirtualInput({ f: 0, s: 0, sneak: true }); g.advance(1 / 30, 3, false); g.press('grab'); g.advance(1 / 30, 3, false); g.setVirtualInput(null); g.advance(1 / 30, 25, false); g.press('grab'); g.advance(1 / 30, 2, false);
      for (let i = 0; i < 150; i++) { const ar = d.trailArc(g.pos.x, g.pos.z), q = d.trailPoint(Math.round((ar ? ar.s : 0) / 2) + 6); g.cam.yaw = Math.atan2(q.x - g.pos.x, q.z - g.pos.z); g.setVirtualInput({ f: 1, s: 0 }); g.advance(1 / 30, 1, true);
        if (i >= 30 && i % 20 === 0) rows.push({ calls: g.stats.calls, tris: g.stats.triangles }); }
      g.setVirtualInput(null); return { riding: H.riding, rows }; });
    ok(PB.riding && PB.rows.every((r) => r.calls <= 31 && r.tris <= 97000) && ph.log.length === 0, '390 low phone budget while riding with the dog: ' + PB.rows.map((r) => r.calls + '/' + r.tris).join(', ') + ' (≤31 calls, ≤97k tris)');
    await ph.ctx.close();
  }
  console.log('v0.13 alive world: day/night, campfires, wildlife');
  {
    const { ctx, page, log } = await open(browser, 1280, 800, '?quality=high&terrain=dem&reset=1&manual=1');
    const C = await page.evaluate(() => { const g = window.__game, a = g.alive; const h0 = a.hour; g.advance(1 / 30, 300, false); const h1 = a.hour;
      const rate = ((h1 - h0 + 24) % 24) / 10; return { h0, h1, cycleMin: 24 / rate / 60 }; });
    ok(C.h1 > C.h0 && C.cycleMin >= 12 && C.cycleMin <= 16, 'day/night: the clock advances (' + C.h0.toFixed(2) + ' → ' + C.h1.toFixed(2) + ' h in 10 s) and a full cycle takes ' + C.cycleMin.toFixed(1) + ' min (12–16)');
    const N = await page.evaluate(() => { const g = window.__game, a = g.alive;
      const lum = () => { g.advance(1 / 30, 3, true); const c = document.getElementById('c'), t = document.createElement('canvas'); t.width = 160; t.height = 90; const x = t.getContext('2d'); x.drawImage(c, 0, 0, 160, 90);
        const d = x.getImageData(0, 0, 160, 90).data; let all = 0, hero = 0, hn = 0; for (let y = 0; y < 90; y++) for (let xx = 0; xx < 160; xx++) { const i = (y * 160 + xx) * 4, l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; all += l;
          if (xx > 70 && xx < 90 && y > 42 && y < 80) { hero += l; hn++; } } return { all: all / (160 * 90), hero: hero / hn }; };
      a.setHour(11); const day = lum(); a.setHour(22); const night = lum(); return { day, night, dn: a.DN.value.toArray(), heroU: a.HERO.value.toArray(), phase: a.phase }; });
    ok(N.phase === 'night' && N.night.all < N.day.all * 0.7 && N.night.all > 12, 'night darkens the scene: mean brightness ' + N.day.all.toFixed(0) + ' by day → ' + N.night.all.toFixed(0) + ' at night');
    ok(N.night.hero > N.night.all * 0.6 && N.heroU[0] > N.dn[0] * 1.5, 'the hero stays visible at night (hero region ' + N.night.hero.toFixed(0) + ' vs scene ' + N.night.all.toFixed(0) + ', hero kept brighter: ' + N.heroU.map((v) => v.toFixed(2)).join('/') + ' vs world ' + N.dn.map((v) => v.toFixed(2)).join('/') + ')');
    const T = await page.evaluate(() => { const g = window.__game, a = g.alive; const cnt = (h, f) => { a.setHour(h); for (let i = 0; i < 2; i++) g.advance(1 / 30, 1, true); return a.agents.filter((x) => f(x) && x.on).length; };
      const r = { day: cnt(12, (x) => x.sp === 'pueo'), dusk: cnt(18.8, (x) => x.sp === 'pueo'), night: cnt(22, (x) => x.sp === 'pueo'), seaDay: cnt(12, (x) => x.group === 'seabird'), seaNight: cnt(22, (x) => x.group === 'seabird') }; a.setHour(11); return r; });
    ok(T.day === 0 && T.dusk > 0 && T.night > 0 && T.seaDay > 0 && T.seaNight === 0, 'time of day: pueo out at dusk (' + T.dusk + ') and night (' + T.night + '), none at noon (' + T.day + '); seabirds by day (' + T.seaDay + '), none at night (' + T.seaNight + ')');
    const J = await page.evaluate(() => { const g = window.__game, a = g.alive; const before = a.seenCount; const f = a.agents.find((x) => x.group === 'forest');
      g.teleport(f.hx, f.hz + 3); for (let i = 0; i < 90; i++) { const q = a.agents.find((x) => x.sp === f.sp && x.on) || f; g.cam.yaw = Math.atan2(q.x - g.pos.x, q.z - g.pos.z); g.cam.pitch = -0.45; g.advance(1 / 30, 1, true); } // v0.13.2: a sighting needs the animal centred on screen for ~1 s
      const seen = !!a.seen[f.sp]; g.loop.openCamp(); const html = document.getElementById('campmenu').innerHTML; g.loop.closeCamp();
      return { before, after: a.seenCount, seen, sp: f.sp, listed: html.includes('Animals seen'), ticked: html.includes('☑'), stored: localStorage.getItem('napali-rpg:alive') }; });
    ok(J.seen && J.after > J.before && J.listed && J.ticked && /seen/.test(J.stored || ''), 'fauna journal: seeing a ' + J.sp + ' ticks it off (' + J.before + ' → ' + J.after + '), the Camp menu lists Animals seen, and it is saved');
    ok(log.length === 0, 'alive world: 0 console errors' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
  }
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } }); const page = await ctx.newPage(); const log = [];
    page.on('pageerror', (e) => log.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') log.push(m.text()); });
    await page.goto(BASE + '?quality=high&terrain=dem&reset=1&manual=1'); await page.waitForFunction(() => window.__game && window.__game.stats.frames > 0, null, { timeout: 90000 });
    const F = await page.evaluate(() => { const g = window.__game, a = g.alive; const st = a.sites[0];
      g.teleport(st.x + 2.2, st.z); g.advance(1 / 30, 2, true); g.press('grab'); g.advance(1 / 30, 2, true); const noSticks = a.fires.length;
      const s = a.stickList.find((q) => !q.taken); g.teleport(s.x, s.z); g.advance(1 / 30, 2, true); const sticks = a.sticks;
      g.teleport(st.x + 2.2, st.z); g.advance(1 / 30, 2, true); const prompt = g.promptText; g.press('grab'); g.advance(1 / 30, 2, true);
      g.stamina = 20; for (let i = 0; i < 60; i++) g.advance(1 / 30, 1, i === 59); const stam = g.loop.stamina;
      return { noSticks, sticks, prompt, fires: a.fires.slice(), respawn: a.respawn, stam }; });
    ok(F.noSticks === 0 && F.sticks >= 1 && F.fires.length === 1 && /fire/i.test(F.prompt), 'campfire: E without sticks lights nothing, walking over a stick gathers it (' + F.sticks + '), E at the ring lights it (prompt "' + F.prompt + '")');
    ok(F.stam > 30 && F.respawn === 0, 'campfire: standing by the fire restores stamina (20 → ' + F.stam.toFixed(0) + ' in 2 s) and saves it as the respawn spot');
    await page.goto(BASE + '?quality=high&terrain=dem&manual=1&intro=0'); await page.waitForFunction(() => window.__game && window.__game.stats.frames > 0, null, { timeout: 90000 });
    const R = await page.evaluate(() => { const g = window.__game, a = g.alive; g.advance(1 / 30, 3, true); return { fires: a.fires.slice(), d: Math.hypot(g.pos.x - a.sites[0].x, g.pos.z - a.sites[0].z) }; });
    ok(R.fires.length === 1 && R.d < 4, 'campfire: after a reload the fire is still lit and you respawn beside it (' + R.d.toFixed(1) + ' m away)');
    ok(log.length === 0, 'campfire: 0 console errors' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
  }
  {
    const ph = await open(browser, 390, 844, '?quality=low&terrain=dem&reset=1&manual=1&time=night', true);
    const views = await ph.page.evaluate(() => { const g = window.__game, a = g.alive; const L = g.landmarks.list; const out = [];
      const t = g.pos; out.push({ id: 'beach', x: t.x, z: t.z });
      const mid = a.trailAt(1300); out.push({ id: 'trail-middle', x: mid.x, z: mid.z });
      for (const id of ['sea-cave', 'bamboo', 'coffee-ruins', 'first-crossing', 'stone-walls', 'falls']) { const v = L.find((l) => l.id === id).view; out.push({ id, x: v.x, z: v.z }); }
      return out; });
    const rows = [];
    for (const v of views) {
      const r = await ph.page.evaluate((v) => { const g = window.__game, a = g.alive; g.teleport(v.x, v.z);
        let best = 0, bd = 1e9; a.sites.forEach((s, i) => { const d = Math.hypot(s.x - v.x, s.z - v.z); if (d < bd) { bd = d; best = i; } });
        if (!a.fires.includes(best)) a.fires.push(best);
        for (let i = 0; i < 40; i++) g.advance(1 / 30, 1, true);
        return { id: v.id, calls: g.stats.calls, tris: g.stats.triangles, animals: a.drawnAnimals }; }, v);
      rows.push(r);
    }
    const ride = await ph.page.evaluate(() => { const g = window.__game, H = g.hogs, L = g.loop, d = g.dem, a = g.alive;
      L.setCamp(2); L.addPouch('guava', 1); const b = H.list[1]; g.teleport(b.x - 1.6, b.z); H.place(1, b.x, b.z, 0);
      g.setVirtualInput({ f: 0, s: 0, sneak: true }); g.advance(1 / 30, 3, false); g.press('grab'); g.advance(1 / 30, 3, false); g.setVirtualInput(null); g.advance(1 / 30, 25, false); g.press('grab'); g.advance(1 / 30, 2, false);
      let worst = { calls: 0, tris: 0 };
      for (let i = 0; i < 120; i++) { const ar = d.trailArc(g.pos.x, g.pos.z), q = d.trailPoint(Math.round((ar ? ar.s : 0) / 2) + 6); g.cam.yaw = Math.atan2(q.x - g.pos.x, q.z - g.pos.z); g.setVirtualInput({ f: 1, s: 0 }); g.advance(1 / 30, 1, true);
        if (i >= 30) { worst.calls = Math.max(worst.calls, g.stats.calls); worst.tris = Math.max(worst.tris, g.stats.triangles); } }
      g.setVirtualInput(null); return { id: 'riding', riding: H.riding, ...worst, animals: a.drawnAnimals }; });
    rows.push(ride);
    ok(rows.every((r) => r.calls <= 31 && r.tris <= 97000) && ride.riding && ph.log.length === 0, '390 low phone budget at night with a fire and wildlife: ' + rows.map((r) => r.id + ' ' + r.calls + '/' + r.tris + ' (' + r.animals + ' animals)').join(', ') + ' (≤31 calls, ≤97k tris)' + (ph.log.length ? ' log: ' + ph.log.join(' | ') : ''));
    await ph.ctx.close();
    const dd = await open(browser, 390, 844, '?quality=low&terrain=dem&reset=1&manual=1&time=day', true), drows = [];
    for (const v of views) {
      const r = await dd.page.evaluate((v) => { const g = window.__game, a = g.alive; g.teleport(v.x, v.z); for (let i = 0; i < 40; i++) g.advance(1 / 30, 1, true); return { id: v.id, calls: g.stats.calls, tris: g.stats.triangles, animals: a.drawnAnimals }; }, v);
      drows.push(r);
    }
    ok(drows.every((r) => r.calls <= 31 && r.tris <= 97000) && dd.log.length === 0, '390 low phone budget by day with wildlife: ' + drows.map((r) => r.id + ' ' + r.calls + '/' + r.tris + ' (' + r.animals + ' animals)').join(', ') + ' (≤31 calls, ≤97k tris)');
    await dd.ctx.close();
    const hi = await open(browser, 1280, 800, '?quality=high&terrain=dem&reset=1&manual=1&time=night');
    const hrows = [];
    for (const v of views) { const r = await hi.page.evaluate((v) => { const g = window.__game; g.teleport(v.x, v.z); for (let i = 0; i < 40; i++) g.advance(1 / 30, 1, true); return { id: v.id, calls: g.stats.calls, tris: g.stats.triangles }; }, v); hrows.push(r); }
    ok(hrows.every((r) => r.tris < 300000) && hi.log.length === 0, '1280 high at night under 300k tris: ' + hrows.map((r) => r.id + ' ' + r.tris).join(', '));
    await hi.ctx.close();
  }
  console.log('v0.13.1 stamina retune: measured seconds to empty from full');
  {
    const { ctx, page, log } = await open(browser, 1280, 800, '?quality=low&terrain=dem&reset=1&manual=1');
    const M = await page.evaluate(() => { const g = window.__game, L = g.loop, d = g.dem; const dt = 1 / 30; const out = {};
      const steer = () => { const a = d.trailArc(g.pos.x, g.pos.z), s = a ? a.s : 0, q = d.trailPoint(Math.round(s / 2) + 5); g.cam.yaw = Math.atan2(q.x - g.pos.x, q.z - g.pos.z); };
      // count only stamina actually spent, so fruit picked up on the way does not stretch the time
      const empty = (input, slippers, maxS) => { L.setGear(slippers ? { slippers: true } : {}); const q = d.trailPoint(40); g.teleport(q.x, q.z); g.advance(dt, 3, false);
        L.stamina = L.eff.staminaMax; const max = L.stamina; let spent = 0, t = 0, prev = L.stamina; const states = {};
        while (L.stamina > 0 && t < maxS) { steer(); g.setVirtualInput(input); g.advance(dt, 1, false); t += dt; if (L.stamina < prev) spent += prev - L.stamina; prev = L.stamina; states[g.state] = (states[g.state] || 0) + 1; }
        g.setVirtualInput(null); return { toEmpty: spent > 0.01 ? max / (spent / t) : Infinity, elapsed: t, emptied: L.stamina <= 0, states }; };
      out.walk = empty({ f: 1, s: 0 }, false, 180);
      out.sprint = empty({ f: 1, s: 0, sprint: true }, false, 300);
      out.slippers = empty({ f: 1, s: 0, sprint: true }, true, 300);
      L.setGear({});
      const sw = g.simulateSwim({ seconds: 3 }), ss = g.simulateSwim({ sprint: true, seconds: 3 });
      out.swim = 100 / sw.drain; out.sprintswim = 100 / ss.drain;
      const c = g.simulateSlope({ deg: 45, climbLv: 1, seconds: 4 }); out.climb = 100 / ((100 - c.stamina) / 4); out.climbStates = c.states;
      L.stamina = 0; let t = 0; while (L.stamina < L.eff.staminaMax - 0.01 && t < 60) { g.advance(dt, 1, false); t += dt; } out.refill = t;
      L.stamina = 100; g.setVirtualInput({ f: 1, s: 0, sprint: true }); g.advance(dt, 60, false); g.setVirtualInput({ f: 0, s: 0 });
      const s0 = L.stamina; let td = 0; while (L.stamina <= s0 + 0.001 && td < 5) { g.advance(dt, 1, false); td += dt; }
      out.delay = td; L.setGear({});
      out.stretches = L.stretches.map((s) => ({ i: s.i, len: Math.round(s.len), par: s.par, minTime: +s.minTime.toFixed(1), sprintAll: +(s.len / 3.8).toFixed(1) }));
      return out; });
    const f = (x) => x === Infinity ? 'never (>180 s, no drain)' : x.toFixed(1) + ' s';
    console.log('  TABLE walk ' + f(M.walk.toEmpty) + ' | sprint ' + f(M.sprint.toEmpty) + ' | sprint+slippers ' + f(M.slippers.toEmpty) + ' | climb ' + f(M.climb) + ' | swim ' + f(M.swim) + ' | sprint-swim ' + f(M.sprintswim) + ' | refill ' + f(M.refill) + ' | regen delay ' + M.delay.toFixed(2) + ' s');
    console.log('  STRETCHES ' + JSON.stringify(M.stretches));
    ok(!M.walk.emptied && M.walk.elapsed >= 179, 'walk/jog for ' + M.walk.elapsed.toFixed(0) + ' s along the trail never empties the bar (states ' + Object.keys(M.walk.states).join(', ') + ')');
    ok(M.sprint.toEmpty >= 45 && M.sprint.toEmpty <= 60, 'sprint from full lasts ' + M.sprint.toEmpty.toFixed(1) + ' s (45–60)');
    ok(M.slippers.toEmpty > M.sprint.toEmpty && M.slippers.toEmpty <= 90, 'sprint with slippers lasts ' + M.slippers.toEmpty.toFixed(1) + ' s (target ~75; slippers add 30% stamina and cut drain 25%, so ~1.73× base)');
    ok(M.climb >= 36 && M.climb <= 44 && M.climbStates.includes('Climbing'), 'climbing a 45° slope from full lasts ' + M.climb.toFixed(1) + ' s (~40)');
    ok(M.swim >= 120 && M.swim <= 300 && M.sprintswim >= 27 && M.sprintswim <= 33, 'normal swimming lasts ' + M.swim.toFixed(0) + ' s (a few minutes), sprint-swim ' + M.sprintswim.toFixed(1) + ' s (~30)');
    ok(M.refill >= 8 && M.refill <= 11.5 && M.delay >= 0.9 && M.delay <= 1.2, 'regen: empty → full in ' + M.refill.toFixed(1) + ' s (8–10 plus the delay), starting ' + M.delay.toFixed(2) + ' s after stopping the sprint (~1)');
    ok(log.length === 0, 'stamina retune: 0 console errors' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
  }
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }); const page = await ctx.newPage();
    await page.goto(BASE + '?quality=low&terrain=dem&reset=1&manual=1&time=night'); await page.waitForFunction(() => window.__game && window.__game.stats.frames > 0, null, { timeout: 90000 });
    const T = await page.evaluate(() => { const g = window.__game; g.alive.journalNote('📖 New in the journal: test'); const t = document.getElementById('toast'); t.textContent = 'Toast'; t.hidden = false;
      const R = (id) => { const e = document.getElementById(id); const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, hidden: e.hidden || getComputedStyle(e).display === 'none' }; };
      return { toast: R('toast'), note: R('journalnote'), joy: R('joy'), jump: R('jump'), slide: R('slide'), sprint: R('sprint') }; });
    const ctlTop = Math.min(...['joy', 'jump', 'slide', 'sprint'].filter((k) => !T[k].hidden).map((k) => T[k].top));
    ok(T.toast.bottom <= ctlTop && T.note.bottom <= ctlTop, 'phone toasts sit above the touch controls: toast bottom ' + T.toast.bottom.toFixed(0) + ', journal note bottom ' + T.note.bottom.toFixed(0) + ', highest control top ' + ctlTop.toFixed(0));
    await ctx.close();
  }

  // ---------- v0.13.2 deliberate discovery hotfix ----------
  console.log('Discovery hotfix v0.13.2 (390x844 low)');
  {
    const mk = async (pre, reset = true) => { const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
      if (pre) await ctx.addInitScript(pre);
      const page = await ctx.newPage(); const log = [];
      page.on('console', (m) => { if (m.type() === 'error') log.push(m.text()); }); page.on('pageerror', (e) => log.push('pageerror: ' + e.message));
      await page.goto(BASE + '?quality=low&terrain=dem' + (reset ? '&reset=1' : '&intro=0') + '&manual=1'); await page.waitForFunction(() => window.__game && window.__game.stats.frames > 0, null, { timeout: 90000 });
      return { ctx, page, log }; };
    const { ctx, page, log } = await mk();
    // 1) 60 s of walking the trail with no picking: 0 journal toasts
    const W = await page.evaluate(() => { const g = window.__game, a = g.alive, note = document.getElementById('journalnote'), d = g.dem;
      const seen0 = Object.keys(a.seen).length, events = []; let seenBefore = Object.keys(a.seen); let wasHidden = note.hidden, last = '';
      let si = 0, bd = 1e9; for (let i = 0; i < d.trailN; i++) { const p = d.trailPoint(i); const q = Math.hypot(p.x - g.pos.x, p.z - g.pos.z); if (q < bd) { bd = q; si = i; } }
      let idx = si, dir = 1; const start = { ...g.pos };
      for (let k = 0; k < 60 * 30; k++) {
        let tp = d.trailPoint(idx), dd = Math.hypot(tp.x - g.pos.x, tp.z - g.pos.z);
        while (dd < 1.5) { idx += dir; if (idx >= d.trailN - 1 || idx <= 0) dir = -dir; tp = d.trailPoint(idx); dd = Math.hypot(tp.x - g.pos.x, tp.z - g.pos.z); }
        g.cam.yaw = Math.atan2(tp.x - g.pos.x, tp.z - g.pos.z); // looking naturally ahead along the trail
        g.setVirtualInput({ f: 1, s: 0, sprint: false }); g.advance(1 / 30, 1, k % 15 === 0);
        if (!note.hidden && (wasHidden || note.textContent !== last)) events.push({ text: note.textContent, seen: { ...a.seen }, before: seenBefore, near: (() => { const id = Object.keys(a.seen).find((q) => !seenBefore.includes(q)); const ds = a.agents.filter((x) => x.sp === id).map((x) => Math.hypot(x.x - g.pos.x, x.y - g.pos.y, x.z - g.pos.z)); if (id === 'junglefowl') for (const c of g.roosters.list) ds.push(Math.hypot(c.x - g.pos.x, c.z - g.pos.z)); const ag = a.agents.find((x) => x.sp === id); return { d: ds.length ? +Math.min(...ds).toFixed(1) : null, range: a.sightRange(id, id === 'junglefowl' ? 'rooster' : ag ? ag.group : '') }; })(), t: +(k / 30).toFixed(1) }); seenBefore = Object.keys(a.seen);
        wasHidden = note.hidden; last = note.textContent;
      }
      g.setVirtualInput(null);
      return { seen0, events, seen: { ...a.seen }, picked: g.jungle.stats().picked, walked: Math.hypot(g.pos.x - start.x, g.pos.z - start.z), calls: g.stats.calls, tris: g.stats.triangles }; });
    const pk = W.picked;
    // classify each toast by the journal entry it added: plants are 'plant:*', shells are the shell species, everything else is an animal sighting
    const SHELLS = ['carelia', 'cowrie', 'cone', 'puka', 'conch', 'niihau', 'auger', 'drupe'];
    const kindOf = (e) => { const k = Object.keys(e.seen).find((q) => !e.before.includes(q)) || ''; return k.startsWith('plant:') ? 'plant' : SHELLS.includes(k) ? 'shell' : 'animal:' + k; };
    const kinds = W.events.map(kindOf);
    const plantShellEv = kinds.filter((k) => k === 'plant' || k === 'shell'), animalEv = kinds.filter((k) => k.startsWith('animal'));
    const inRange = W.events.every((e, i) => !kinds[i].startsWith('animal') || (e.near.d != null && e.near.d <= e.near.range + 1));
    ok(plantShellEv.length === 0 && animalEv.length <= 1 && inRange && pk.mango + pk.javaplum + pk.shells + pk.guava + pk.apple === 0, 'discovery: 60 s of walking the trail looking ahead, no picking: ' + plantShellEv.length + ' plant/shell toasts, ' + animalEv.length + ' animal sighting toast(s), each within its sighting range: ' + inRange + ' (' + W.events.map((e) => e.t + ' s, nearest ' + e.near.d + ' m, range ' + e.near.range + ' m').join('; ') + '; ' + W.events.map((e) => e.text).join(' | ') + '; ' + W.walked.toFixed(0) + ' m from start, journal ' + JSON.stringify(W.seen) + ')');
    ok(W.calls <= 31 && W.tris <= 97000, 'discovery: phone budget while walking at 390 low: ' + W.calls + ' draw calls, ' + W.tris + ' triangles');
    // 2) picking a plant: exactly 1 toast
    const P = await page.evaluate(() => { const g = window.__game, a = g.alive, note = document.getElementById('journalnote'), toast = document.getElementById('toast');
      for (let k = 0; k < 150; k++) g.advance(1 / 30, 1, false); // let any earlier note fade
      const plums = g.jungle.fallenPlums().sort((p, q) => Math.hypot(p.x - g.pos.x, p.z - g.pos.z) - Math.hypot(q.x - g.pos.x, q.z - g.pos.z)); const pl = plums[0];
      const shown = []; let wn = note.hidden, wt = toast.hidden, ln = '', lt = '';
      const track = () => { if (!note.hidden && (wn || note.textContent !== ln)) shown.push(note.textContent); if (!toast.hidden && (wt || toast.textContent !== lt)) shown.push(toast.textContent); wn = note.hidden; wt = toast.hidden; ln = note.textContent; lt = toast.textContent; };
      for (let k = 0; k < 30 * 60; k++) { const dx = pl.x - g.pos.x, dz = pl.z - g.pos.z; if (g.jungle.stats().picked.javaplum > 0 && Math.hypot(dx, dz) < 0.8) break;
        g.cam.yaw = Math.atan2(dx, dz); g.setVirtualInput({ f: 1, s: 0 }); g.advance(1 / 30, 1, false); track(); }
      g.setVirtualInput(null); for (let k = 0; k < 15; k++) { g.advance(1 / 30, 1, false); track(); }
      return { shown, picked: g.jungle.stats().picked.javaplum, seen: { ...a.seen } }; });
    ok(P.picked >= 1 && P.shown.length === 1 && /New in the journal: java plum/.test(P.shown[0]) && P.seen['plant:javaplum'] === 1, 'discovery: picking a java plum gives exactly ' + P.shown.length + ' toast (' + P.shown.join(' | ') + ')');
    // 3) approach a chicken and centre it for 1 s (v0.13.2: re-placed 4 m from the chicken whenever it flutters off, re-aimed every frame, up to 3 s)
    const C = await page.evaluate(() => { const g = window.__game, a = g.alive;
      const near = () => g.roosters.list.slice().sort((x, y) => Math.hypot(x.x - g.pos.x, x.z - g.pos.z) - Math.hypot(y.x - g.pos.x, y.z - g.pos.z))[0];
      const place = (off) => { const c = near(); const dx = g.pos.x - c.x, dz = g.pos.z - c.z, d = Math.hypot(dx, dz) || 1; g.teleport(c.x + dx / d * 4, c.z + dz / d * 4); return off; };
      place(); let c = near();
      for (let k = 0; k < 60; k++) { c = near(); if (Math.hypot(c.x - g.pos.x, c.z - g.pos.z) > 5) place(); g.cam.yaw = Math.atan2(c.x - g.pos.x, c.z - g.pos.z) + 1.6; g.advance(1 / 30, 1, true); }
      const away = !!a.seen.junglefowl; let tSeen = null, maxD = 0;
      for (let k = 0; k < 90; k++) { c = near(); let dd = Math.hypot(c.x - g.pos.x, c.z - g.pos.z); if (dd > 5) { place(); c = near(); dd = Math.hypot(c.x - g.pos.x, c.z - g.pos.z); }
        maxD = Math.max(maxD, dd); g.cam.yaw = Math.atan2(c.x - g.pos.x, c.z - g.pos.z); g.advance(1 / 30, 1, true); if (a.seen.junglefowl && tSeen == null) { tSeen = (k + 1) / 30; break; } }
      return { away, tSeen, seen: !!a.seen.junglefowl, d: +Math.hypot(near().x - g.pos.x, near().z - g.pos.z).toFixed(1), maxD: +maxD.toFixed(1) }; });
    ok(!C.away && C.seen && C.tSeen >= 0.95 && C.tSeen <= 3.0, 'discovery: a chicken ~4 m away is not discovered while looking away, and is discovered after centring it for ~1 s (seen at ' + (C.tSeen == null ? 'never' : C.tSeen.toFixed(2) + ' s') + ', ' + C.d + ' m away, max ' + C.maxD + ' m while centring)');
    // 4) several near-simultaneous discoveries show one at a time
    const Q = await page.evaluate(() => { const g = window.__game, a = g.alive, note = document.getElementById('journalnote');
      for (let k = 0; k < 200; k++) g.advance(1 / 30, 1, false);
      a.journalNote('📖 New in the journal: A'); a.journalNote('📖 New in the journal: B'); a.journalNote('📖 New in the journal: C');
      const seq = []; let prev = null;
      for (let k = 0; k < 30 * 12; k++) { g.advance(1 / 30, 1, false); const cur = note.hidden ? null : note.textContent; if (cur !== prev) seq.push({ t: +(k / 30).toFixed(2), text: cur }); prev = cur; }
      return { seq, queued: a.journalQueue.length, notes: document.querySelectorAll('#journalnote').length }; });
    const starts = Q.seq.filter((e) => e.text); const gaps = starts.slice(1).map((e, i) => +(e.t - starts[i].t).toFixed(2));
    const order = starts.map((e) => e.text.slice(-1)).join('');
    const noOverlap = Q.notes === 1; // a single #journalnote element, so notes can never stack
    ok(order === 'ABC' && gaps.length === 2 && gaps.every((x) => x >= 2.5) && noOverlap && Q.queued === 0, 'discovery: three near-simultaneous discoveries show one at a time in order (' + order + '), starts ' + gaps.join(' s and ') + ' s apart, never stacked');
    ok(log.length === 0, 'discovery hotfix: 0 console errors' + (log.length ? ' -> ' + log.join(' | ') : ''));
    await ctx.close();
    // 5) an existing save keeps its discovered entries
    const S = await mk(() => { try { localStorage.setItem('napali-rpg:alive', JSON.stringify({ seen: { nene: 1, honu: 1, iwa: 1 }, sticks: 2, fires: [], respawn: null, hour: 10 })); } catch (e) {} }, false); // no reset=1: keep the existing save
    const E = await S.page.evaluate(() => { const g = window.__game, a = g.alive; for (let k = 0; k < 300; k++) g.advance(1 / 30, 1, false); return { seen: { ...a.seen }, count: a.seenCount }; });
    ok(E.seen.nene === 1 && E.seen.honu === 1 && E.seen.iwa === 1 && E.count >= 3, 'discovery: an existing save keeps its discovered entries (' + JSON.stringify(E.seen) + ')');
    await S.ctx.close();
  }

  console.log('v0.15 castaway onboarding + environmental sound');
  {
    const errs = [];
    const mk = async (w, h, q, mobile = false, pre = null) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: mobile, isMobile: mobile });
      if (pre) await ctx.addInitScript(pre);
      const page = await ctx.newPage(); const log = [];
      page.on('console', (m) => { if (m.type() === 'error') log.push(m.text()); }); page.on('pageerror', (e) => log.push('pageerror: ' + e.message));
      await page.goto(BASE + q); await page.waitForFunction(() => window.__game && window.__game.stats.frames > 0, null, { timeout: 90000 });
      return { ctx, page, log };
    };
    const tapSel = async (page, sel, mobile) => { if (mobile) await page.tap(sel); else await page.click(sel); };
    // 1) New Game plays the intro
    const A = await mk(390, 844, '?quality=low&terrain=dem&manual=1', true);
    const T0 = await A.page.evaluate(() => { const o = window.__game.onboard.state(); return { title: o.titleShown, mode: o.mode, start: !document.getElementById('btn-start').hidden, cont: !document.getElementById('btn-continue').hidden }; });
    ok(T0.title && T0.mode === 'title' && T0.start && !T0.cont, 'v0.15 title: a fresh player sees the title screen with Start (' + JSON.stringify(T0) + ')');
    const bud = [];
    await A.page.waitForTimeout(2500);
    bud.push(await A.page.evaluate(() => ({ where: 'title', calls: window.__game.stats.calls, tris: window.__game.stats.triangles })));
    await A.page.evaluate(() => { for (let i = 0; i < 90; i++) window.__game.advance(1 / 30, 1, true); });
    bud.length = 0;
    bud.push(await A.page.evaluate(() => ({ where: 'title', calls: window.__game.stats.calls, tris: window.__game.stats.triangles })));
    await tapSel(A.page, '#btn-start', true);
    const modes = [];
    for (let k = 0; k < 6; k++) { await A.page.evaluate(() => { for (let i = 0; i < 36; i++) window.__game.advance(1 / 30, 1, true); }); const s = await A.page.evaluate(() => ({ mode: window.__game.onboard.state().mode, hour: window.__game.alive.hour, calls: window.__game.stats.calls, tris: window.__game.stats.triangles, story: !document.getElementById('story').hidden })); modes.push(s); if (k === 1 || k === 3) bud.push({ where: 'intro', calls: s.calls, tris: s.tris }); }
    ok(modes.some((m) => m.mode === 'intro') && modes[0].hour < 7.5, 'v0.15 intro: Start plays the castaway opening at dawn (modes ' + modes.map((m) => m.mode).join(',') + ', hour ' + modes[0].hour.toFixed(1) + ')');
    await A.page.evaluate(() => { for (let k = 0; k < 900 && window.__game.onboard.state().mode !== 'play'; k++) window.__game.advance(1 / 30, 1, true); for (let i = 0; i < 90; i++) window.__game.advance(1 / 30, 1, true); });
    const P1 = await A.page.evaluate(() => { const o = window.__game.onboard.state(); return { mode: o.mode, obj: o.objective, hint: o.hint, introDone: o.introDone, calls: window.__game.stats.calls, tris: window.__game.stats.triangles, pos: window.__game.pos, wake: o.spots.wake }; });
    bud.push({ where: 'beach after opening', calls: P1.calls, tris: P1.tris });
    ok(P1.mode === 'play' && P1.introDone && /Follow your dog/.test(P1.obj || '') && Math.hypot(P1.pos.x - P1.wake.x, P1.pos.z - P1.wake.z) < 1, 'v0.15 intro ends on the beach with the first objective "' + P1.obj + '"');
    ok(!!P1.hint && /walk/.test(P1.hint), 'v0.15 hints: the move hint shows when movement is needed ("' + P1.hint + '")');
    ok(bud.every((b) => b.calls <= 31 && b.tris <= 97000), 'v0.15 phone budget in the opening: ' + bud.map((b) => b.where + ' ' + b.calls + '/' + Math.round(b.tris)).join(', ') + ' (≤31 calls, ≤97k tris)');
    // hints fade after use
    const H = await A.page.evaluate(() => { const g = window.__game, o = g.onboard; g.setVirtualInput({ f: 1, s: 0 }); for (let k = 0; k < 90; k++) g.advance(1 / 30, 1, k % 15 === 0); g.setVirtualInput(null); return o.state(); });
    await A.page.waitForTimeout(800);
    const H2 = await A.page.evaluate(() => ({ hidden: document.getElementById('chint').hidden, hints: window.__game.onboard.state().hints }));
    ok(H.hints.move === 1 && H2.hidden, 'v0.15 hints: the move hint fades after the player walks (hints ' + JSON.stringify(H.hints) + ', hidden ' + H2.hidden + ')');
    // surf safety
    const SURF = await A.page.evaluate(() => { const g = window.__game, o = g.onboard, w = o.state().spots.wake; const sd = g.alive.seaDir;
      let sx = w.x, sz = w.z; for (let d = 1; d < 120; d++) { if (g.water(w.x + sd.x * d, w.z + sd.z * d).kind === 'sea') { sx = w.x + sd.x * (d + 2); sz = w.z + sd.z * (d + 2); break; } }
      g.teleport(sx, sz); for (let k = 0; k < 10; k++) g.advance(1 / 30, 1, false);
      const s = o.state(); return { pushes: s.surfPushes, obj: s.objective, kind: g.water(g.pos.x, g.pos.z).kind, stam: g.stamina }; });
    ok(SURF.pushes >= 1 && SURF.kind !== 'sea' && /Rip currents/.test(SURF.obj || ''), 'v0.15 safety: walking into the winter surf pushes you back to the sand and warns about rip currents (' + SURF.pushes + ' push, "' + SURF.obj + '")');
    // objective chain in order
    const C = await A.page.evaluate(() => {
      const g = window.__game, o = g.onboard, S = o.state().spots, seq = [];
      const note = () => { const s = o.state().step; if (seq[seq.length - 1] !== s) seq.push(s); };
      const walkTo = (x, z, maxS = 150) => { let last = null, stuck = 0; for (let k = 0; k < maxS * 30; k++) { const P = g.pos; const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz); if (d < 1.2) break;
          if (k % 30 === 0) { if (last && Math.hypot(P.x - last.x, P.z - last.z) < 0.3) { stuck++; if (stuck >= 2) { g.teleport(x, z); break; } } else stuck = 0; last = { x: P.x, z: P.z }; }
          g.cam.yaw = Math.atan2(dx, dz); g.setVirtualInput({ f: 1, s: 0 }); g.advance(1 / 30, 1, false); note(); } g.setVirtualInput(null); note(); };
      const press = () => { g.press('grab'); for (let k = 0; k < 4; k++) g.advance(1 / 30, 1, false); note(); };
      seq.push(o.state().step);
      walkTo(S.lead.x, S.lead.z);
      for (const q of S.drift) { if (o.state().step > 1) break; walkTo(q.x, q.z); }
      if (S.naupaka) { const n = S.naupaka; walkTo(n.x + 1.0, n.z + 0.5); g.facing = Math.atan2(n.x - g.pos.x, n.z - g.pos.z); press(); }
      walkTo(S.pot.x, S.pot.z); press(); const potOnly = o.state().step;
      walkTo(S.pack.x, S.pack.z); press();
      for (const q of S.drift) if (g.alive.sticks === 0) walkTo(q.x, q.z);
      walkTo(S.fire.x + 1.5, S.fire.z + 1); if (Math.hypot(g.pos.x - S.fire.x, g.pos.z - S.fire.z) > 4) g.teleport(S.fire.x + 1.5, S.fire.z + 1); press();
      walkTo(S.stream.x, S.stream.z); press();
      g.teleport(S.fire.x + 1.5, S.fire.z + 1); for (let k = 0; k < 3; k++) g.advance(1 / 30, 1, false); press(); for (let k = 0; k < 120; k++) g.advance(1 / 30, 1, false);
      const boiled = o.state().inv.boiled; press();
      walkTo(S.smoke.x, S.smoke.z, 400);
      for (let k = 0; k < 5; k++) g.advance(1 / 30, 1, false); note();
      return { seq, potOnly, boiled, end: o.state() };
    });
    const mono = C.seq.every((s, i) => i === 0 || s >= C.seq[i - 1]);
    ok(mono && C.seq[0] === 0 && C.end.step === 7 && C.end.done && C.potOnly === 3 && [1, 2, 3, 4, 5, 6, 7].every((s) => C.seq.includes(s)), 'v0.15 objectives: the chain advances in order (' + C.seq.join('→') + '), and the pot alone does not finish the supplies step (step ' + C.potOnly + ')');
    ok(C.boiled && C.end.inv.drunk && C.end.thirst > 0.8, 'v0.15 water: boiling makes safe water, drinking it refills thirst (thirst ' + C.end.thirst + ')');
    // raw water -> queasy; thirst/hunger drain slowly and never kill
    const Q = await A.page.evaluate(() => { const g = window.__game, o = g.onboard, S = o.state().spots;
      g.teleport(S.stream.x, S.stream.z); for (let k = 0; k < 3; k++) g.advance(1 / 30, 1, false); const ctx = o.context();
      if (ctx === 'raw') o.act('raw'); for (let k = 0; k < 5; k++) g.advance(1 / 30, 1, false); const s1 = o.state();
      const t0 = o.thirst, h0 = o.hunger; for (let k = 0; k < 60 * 30; k++) g.advance(1 / 30, 1, false); const t1 = o.thirst, h1 = o.hunger;
      // a whole day and more
      for (let k = 0; k < 30 * 900; k++) g.advance(1 / 30, 1, false);
      const end = o.state(); return { ctx, q: s1.queasy, cap: s1.stamCapMul, drop60t: t0 - t1, drop60h: h0 - h1, thirst: end.thirst, hunger: end.hunger, stam: g.stamina, regen: end.regenMul }; });
    ok(Q.ctx === 'raw' && Q.q && Q.cap < 1, 'v0.15 water: drinking raw stream water gives the mild queasy debuff (context ' + Q.ctx + ', max stamina ×' + Q.cap + ')');
    ok(Q.drop60t > 0.03 && Q.drop60t < 0.12 && Q.drop60h > 0.03 && Q.drop60h < 0.12 && Q.thirst === 0 && Q.hunger === 0 && Q.stam > 0 && Q.regen < 1, 'v0.15 thirst/hunger: slow drain (60 s: thirst -' + Q.drop60t.toFixed(3) + ', hunger -' + Q.drop60h.toFixed(3) + '), empty after ~a day, never fatal (stamina ' + Q.stam.toFixed(0) + ', regen ×' + Q.regen.toFixed(2) + ')');
    // sound toggle
    const SO = await A.page.evaluate(() => ({ ready: window.__game.soundscape.state().ready, muted0: window.__game.soundscape.state().muted }));
    await tapSel(A.page, '#mute', true); await A.page.waitForTimeout(200);
    const SO1 = await A.page.evaluate(() => ({ muted: window.__game.soundscape.state().muted, stored: localStorage.getItem('napali-rpg:mute'), off: document.getElementById('mute').classList.contains('off') }));
    await tapSel(A.page, '#mute', true); await A.page.waitForTimeout(200);
    const SO2 = await A.page.evaluate(() => ({ muted: window.__game.soundscape.state().muted }));
    const SS = await A.page.evaluate(() => window.__game.soundscape.state());
    ok(SO.ready && !SO.muted0 && SO1.muted && SO1.stored === '1' && SO1.off && !SO2.muted, 'v0.15 sound: the Start tap starts the soundscape, and the sound button mutes and unmutes it (' + JSON.stringify([SO, SO1, SO2]) + ')');
    ok(SS.bytes === 0 && SS.levels.surf !== undefined, 'v0.15 sound: procedural beds are running, audio payload ' + SS.bytes + ' bytes (levels ' + JSON.stringify(SS.levels) + ')');
    // save progress for Continue
    await A.page.evaluate(() => { const g = window.__game; g.teleport(1700, 520); for (let k = 0; k < 5; k++) g.advance(1 / 30, 1, false); g.save2(); });
    const savedA = await A.page.evaluate(() => JSON.parse(window.__game.save2Stored));
    ok(A.log.length === 0, 'v0.15 onboarding (phone): 0 console errors' + (A.log.length ? ' -> ' + A.log.join(' | ') : ''));
    // 2) Continue skips the intro and restores state
    const B = await mk(390, 844, '?quality=low&terrain=dem&manual=1', true, null);
    // same context? new context has empty storage; copy storage instead
    await B.ctx.close();
    const Bctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await Bctx.addInitScript((s) => { try { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('napali-rpg:save2', s); sessionStorage.setItem('seeded', '1'); } } catch (e) {} }, JSON.stringify(savedA));
    const Bp = await Bctx.newPage(); const Blog = []; Bp.on('pageerror', (e) => Blog.push(e.message)); Bp.on('console', (m) => { if (m.type() === 'error') Blog.push(m.text()); });
    await Bp.goto(BASE + '?quality=low&terrain=dem&manual=1'); await Bp.waitForFunction(() => window.__game && window.__game.stats.frames > 0, null, { timeout: 90000 });
    const BT = await Bp.evaluate(() => ({ title: window.__game.onboard.state().titleShown, cont: !document.getElementById('btn-continue').hidden, neu: !document.getElementById('btn-new').hidden, start: !document.getElementById('btn-start').hidden }));
    await Bp.tap('#btn-continue'); await Bp.waitForTimeout(500);
    for (let k = 0; k < 10; k++) await Bp.evaluate(() => window.__game.advance(1 / 30, 1, false));
    const BC = await Bp.evaluate(() => { const o = window.__game.onboard.state(); return { mode: o.mode, step: o.step, done: o.done, inv: o.inv, pos: window.__game.pos }; });
    const zp = savedA.zones.hanakapiai.pos; const gx = zp.e - 436700, gz = 2456500 - zp.n;
    ok(BT.title && BT.cont && BT.neu && !BT.start, 'v0.15 title: a returning player sees Continue and New Game (' + JSON.stringify(BT) + ')');
    ok(BC.mode === 'play' && BC.step === savedA.global.onboard.step && BC.step === savedA.global.onboard.step && BC.inv.pot && Math.hypot(BC.pos.x - gx, BC.pos.z - gz) < 2, 'v0.15 Continue skips the intro and restores the saved state (mode ' + BC.mode + ', step ' + BC.step + ', position ' + Math.hypot(BC.pos.x - gx, BC.pos.z - gz).toFixed(1) + ' m from the saved spot)');
    ok(Blog.length === 0, 'v0.15 Continue: 0 console errors' + (Blog.length ? ' -> ' + Blog.join(' | ') : ''));
    await Bctx.close();
    await A.ctx.close();
    // 3) v1 saves migrate without losing anything
    const M = await mk(1280, 800, '?quality=high&terrain=dem&manual=1', false, () => { try {
      localStorage.setItem('napali-rpg:v1:1337', JSON.stringify({ skills: { Hiking: { lv: 3, xp: 40 }, Climbing: { lv: 2, xp: 10 }, Swimming: { lv: 2, xp: 5 } }, markers: ['cairn0', 'cairn1'] }));
      localStorage.setItem('napali-rpg:loop', JSON.stringify({ v: 2, items: { amulet: 17, stone: 3, kukui: 2, shell: 1 }, camp: 1, gear: { slippers: true }, best: { 0: { time: 300, combo: 3, stars: 3 } }, daily: {}, runs: 4, hogBest: { 0: { time: 240, combo: 2 } }, pouch: { guava: 2, apple: 1 } }));
      localStorage.setItem('napali-rpg:alive', JSON.stringify({ seen: { nene: 1, honu: 1, 'plant:naupaka': 1 }, sticks: 2, fires: [0], respawn: 0, hour: 9 }));
    } catch (e) {} });
    const MR = await M.page.evaluate(() => { const g = window.__game; g.save2(); return { s: JSON.parse(g.save2Stored), loaded: g.saveLoaded, title: g.onboard.state().titleShown, skills: g.skills, amu: g.loop.save.items.amulet, seen: g.alive.seen, fires: g.alive.fires, markers: g.markers.filter((m) => m.done).map((m) => m.id), legacyLoop: !!localStorage.getItem('napali-rpg:loop'), legacyAlive: !!localStorage.getItem('napali-rpg:alive') }; });
    const ms = MR.s, mz = ms.zones.hanakapiai;
    const migOk = ms.v === 2 && ms.zone === 'hanakapiai' && MR.loaded.migrated && ms.global.amulets === 17 && ms.global.inventory.items.stone === 3 && ms.global.progress.best['0'] && ms.global.progress.best['0'].time === 300
      && ms.global.progress.hogBest['0'] && ms.global.progress.hogBest['0'].time === 240 && ms.global.inventory.gear.slippers && ms.global.journal.seen.nene === 1 && ms.global.journal.seen.honu === 1 && ms.global.journal.seen['plant:naupaka'] === 1
      && mz.fires.includes(0) && mz.respawn === 0 && MR.markers.includes('cairn0') && MR.markers.includes('cairn1') && MR.legacyLoop && MR.legacyAlive && ms.global.player.skills && ms.global.player.skills.Hiking.lv === 3;
    ok(migOk, 'v0.15 save: a v1 save migrates to v2 without losing skills, markers, amulets (17), bests, hog bests, gear, journal or fires, and the old keys stay in place');
    ok(MR.title, 'v0.15 title: a migrated older player gets the Continue choice');
    ok(M.log.length === 0, 'v0.15 migration: 0 console errors' + (M.log.length ? ' -> ' + M.log.join(' | ') : ''));
    await M.ctx.close();
    // 4) desktop opening shot budget
    const Dd = await mk(1280, 800, '?quality=high&terrain=dem', false);
    await Dd.page.waitForTimeout(2000);
    const dbud = [await Dd.page.evaluate(() => ({ where: 'title', calls: window.__game.stats.calls, tris: window.__game.stats.triangles }))];
    await Dd.page.click('#btn-start');
    for (let k = 0; k < 5; k++) { await Dd.page.waitForTimeout(1500); dbud.push(await Dd.page.evaluate(() => ({ where: window.__game.onboard.state().mode, calls: window.__game.stats.calls, tris: window.__game.stats.triangles }))); }
    ok(dbud.every((b) => b.tris < 300000), 'v0.15 desktop budget in the opening: ' + dbud.map((b) => b.where + ' ' + b.calls + '/' + Math.round(b.tris)).join(', ') + ' (<300k tris)');
    ok(Dd.log.length === 0, 'v0.15 desktop opening: 0 console errors' + (Dd.log.length ? ' -> ' + Dd.log.join(' | ') : ''));
    await Dd.ctx.close();
  }
  console.log('v0.16 visual overhaul part 1: anime-summer grade, cumulonimbus sky, bloom, tiers, wind, flocks, text fit, discovery, daylight onboarding');
  {
    const mk = async (w, h, q, mobile = false, pre = null, dpr = 1) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: mobile, isMobile: mobile });
      if (pre) await ctx.addInitScript(pre);
      const page = await ctx.newPage(); const log = [];
      page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') log.push(m.type() + ': ' + m.text()); }); page.on('pageerror', (e) => log.push('pageerror: ' + e.message));
      await page.goto(BASE + q); await page.waitForFunction(() => window.__game && window.__game.stats.frames > 0, null, { timeout: 120000 });
      return { ctx, page, log };
    };
    // --- tiers: auto pick, URL override, saved override, title button
    const Ta = await mk(390, 844, '?terrain=dem&intro=0&reset=1&manual=1', true);
    const ta = await Ta.page.evaluate(() => ({ tier: window.__game.tier, auto: window.__game.look.auto, q: window.__game.quality, post: window.__game.look.post, glow: !!window.__game.look.glow, fov: window.__game.look.fov }));
    ok(ta.tier === 'low' && ta.auto && ta.q === 'low' && !ta.post && ta.glow, 'v0.16 tiers: a phone auto-picks the low tier (phone geometry, no post, cheap DOM sun glow), fov ' + ta.fov.toFixed(0) + '°');
    await Ta.ctx.close();
    const Tm = await mk(1280, 800, '?terrain=dem&intro=0&reset=1&manual=1', false, () => { try { localStorage.setItem('napali-rpg:tier', 'mid'); } catch (e) {} });
    const tm = await Tm.page.evaluate(() => ({ tier: window.__game.tier, auto: window.__game.look.auto, why: window.__game.look.why, q: window.__game.quality, post: window.__game.look.post, glow: !!window.__game.look.glow }));
    ok(tm.tier === 'mid' && !tm.auto && tm.why === 'saved' && tm.q === 'high' && !tm.post && tm.glow, 'v0.16 tiers: a saved choice overrides the auto pick (mid: desktop geometry, DOM glow, no post) ' + JSON.stringify(tm));
    await Tm.ctx.close();
    const Tt = await mk(1280, 800, '?quality=high&terrain=dem&manual=1', false);
    const tt = await Tt.page.evaluate(() => { const b = document.getElementById('gfxbtn'); return { tier: window.__game.tier, post: window.__game.look.post, btn: b ? b.textContent : null, shown: b ? b.getBoundingClientRect().width > 0 : false }; });
    ok(tt.tier === 'high' && tt.post && tt.shown && /Graphics: High/.test(tt.btn), 'v0.16 tiers: ?quality=high turns on the desktop post chain; the title screen has a Graphics button ("' + tt.btn + '")');
    await Tt.ctx.close();
    // --- budgets per tier at the four look views (40 drawn frames each, as in play)
    const views = async (page) => page.evaluate(async () => { const g = window.__game, d = g.dem, tp = (k) => d.trailPoint(k), out = [];
      let bk = 20, bh = -1; for (let k = 10; k < d.trailN * 0.3; k += 3) { const q = tp(k), hh = g.ground(q.x, q.z); if (hh > bh) { bh = hh; bk = k; } }
      const V = [['falls', { x: d.falls.base.x, z: d.falls.base.z - 40 }, (P) => Math.atan2(d.falls.x - P.x, d.falls.z - P.z), -0.12],
        ['canopy', tp(Math.round(d.trailN * 0.45)), (P) => { const q = tp(Math.round(d.trailN * 0.45) + 20); return Math.atan2(q.x - P.x, q.z - P.z); }, -0.2],
        ['beach overlook', tp(bk), (P) => { const q = tp(0); return Math.atan2(q.x - P.x, q.z - P.z); }, 0.1],
        ['sky', tp(bk), (P) => { const q = tp(0); return Math.atan2(q.x - P.x, q.z - P.z) + 2.2; }, -0.42]];
      for (const [id, P, yf, pitch] of V) { g.teleport(P.x, P.z); const yaw = yf(P); let worst = { calls: 0, tris: 0 };
        for (let i = 0; i < 40; i++) { g.cam.yaw = yaw; g.cam.pitch = pitch; g.advance(1 / 30, 1, true); if (i >= 30) { worst.calls = Math.max(worst.calls, g.stats.calls); worst.tris = Math.max(worst.tris, g.stats.triangles); } if (i % 10 === 0) await new Promise((r) => setTimeout(r, 30)); }
        out.push({ id, calls: worst.calls, tris: Math.round(worst.tris) }); }
      return out; });
    const L = await mk(390, 844, '?quality=low&terrain=dem&intro=0&reset=1&manual=1&time=11', true, null, 2);
    const lrows = await views(L.page);
    const lx = await L.page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, pollen: window.__game.look.pollen, flocks: window.__game.look.flocks.visible, mist: window.__game.look.mist }));
    ok(lrows.every((r) => r.calls <= 31 && r.tris <= 97000), 'v0.16 390 low budget with clouds, pollen, flocks and mist: ' + lrows.map((r) => r.id + ' ' + r.calls + '/' + r.tris).join(', ') + ' (≤31 calls, ≤97k tris)');
    ok(lx.sw <= lx.iw && L.log.length === 0, 'v0.16 390 low: scrollWidth ' + lx.sw + ' <= ' + lx.iw + ', 0 console errors' + (L.log.length ? ' -> ' + L.log.join(' | ') : ''));
    ok(lx.pollen.n <= 100 && lx.mist && lx.mist.n <= 12, 'v0.16 phone stays light: ' + lx.pollen.n + ' pollen/petal points, ' + lx.mist.n + ' mist puffs, flocks ' + (lx.flocks ? 'shown' : 'trimmed by the governor'));
    // sky coverage: the signature cumulonimbus fill 50-70% of the upper sky
    const cov = await L.page.evaluate(() => ({ a: window.__game.look.skyCoverage(3, 45), b: window.__game.look.skyCoverage(10, 50) }));
    ok(cov.a >= 0.5 && cov.a <= 0.72 && cov.b >= 0.5 && cov.b <= 0.72, 'v0.16 sky: towering cumulonimbus cover ' + (cov.a * 100).toFixed(0) + '% of the sky 3–45° up and ' + (cov.b * 100).toFixed(0) + '% of 10–50° up (target 50–70%)');
    // grade: full on a clear day, off at night (moody), desaturated under ?weather=storm
    const gr = await L.page.evaluate(() => { const g = window.__game, a = g.alive; a.setHour(11); const day = g.look.grade; a.setHour(23); const night = g.look.grade; a.setHour(11); return { day, night }; });
    ok(gr.day[3] === 1 && gr.day[0] > 1.2 && gr.night[3] === 0, 'v0.16 grade: clear day saturation ×' + gr.day[0].toFixed(2) + ', contrast ×' + gr.day[1].toFixed(2) + ', emerald shift ' + gr.day[2].toFixed(2) + '; night keeps its moody grade (amount ' + gr.night[3] + ')');
    // phone sun glow: facing a low sun shows the DOM glow, no extra draw calls
    const sg = await L.page.evaluate(() => { const g = window.__game, d = g.dem, a = g.alive; a.setHour(16.9); const P = d.trailPoint(Math.round(d.trailN * 0.1)); g.teleport(P.x, P.z);
      const s = g.scene.children.find((o) => o.isDirectionalLight).position.clone().normalize(); let c0 = 0;
      for (let i = 0; i < 20; i++) { g.cam.yaw = Math.atan2(s.x, s.z); g.cam.pitch = -Math.asin(s.y) * 0.9 - 0.05; g.advance(1 / 30, 1, true); if (i === 19) c0 = g.stats.calls; }
      const r = { sun: g.look.sun, glow: g.look.glow, calls: c0 }; a.setHour(11); return r; });
    ok(sg.sun.on && sg.glow && (sg.glow.shown || sg.sun.occ), 'v0.16 phone sun glow: facing the sun at 4:54 PM shows the cheap glow + flare (' + (sg.glow.shown ? 'shown, ' + sg.glow.vis.toFixed(2) : 'terrain hides the sun') + '), ' + sg.calls + ' calls');
    // text fit at 390: the longest toast, objective, journal and hint lines wrap inside the screen, nothing clipped
    const fit = await L.page.evaluate(async () => { const g = window.__game;
      const long = '✨ To be continued… The smoke leads to friends up the trail.';
      g.alive.toast(long); const chint = document.getElementById('chint'); chint.hidden = false; chint.classList.remove('fade'); chint.textContent = 'Tap Inspect while facing a plant or an animal to add it to your journal';
      const obj = document.getElementById('objective'); obj.hidden = false; obj.innerHTML = '🌊 Careful! Rip currents. Stay out of the winter surf';
      const jn = document.getElementById('journalnote'); jn.hidden = false; jn.textContent = '📖 New in the journal: ʻalae ʻula (Hawaiian gallinule) (42/99)';
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const m = (el) => { const r = el.getBoundingClientRect(); return { id: el.id, l: Math.round(r.left), r: Math.round(r.right), clip: el.scrollWidth > el.clientWidth + 1, lines: Math.round(r.height) }; };
      const out = [m(document.getElementById('toast')), m(chint), m(obj), m(jn)]; const toastText = document.getElementById('toast').textContent;
      obj.hidden = true; chint.hidden = true; jn.hidden = true; return { out, toastText, sw: document.documentElement.scrollWidth }; });
    ok(fit.toastText.includes('To be continued') && fit.out.every((e) => e.l >= 0 && e.r <= 390 && !e.clip) && fit.sw <= 390, 'v0.16 text fit at 390: ' + fit.out.map((e) => '#' + e.id + ' ' + e.l + '–' + e.r + ' px' + (e.clip ? ' CLIPPED' : '')).join(', ') + ' (all inside 0–390, wrapped, none clipped)');
    // discovery fix: a chicken 4.9 m from the player, centred on screen with the camera pulled back, is found in ~1 s
    const dc = await L.page.evaluate(() => { const g = window.__game, a = g.alive, d = g.dem; delete a.seen.junglefowl; a.dwell = {};
      a.setHour(11); const P = d.trailPoint(40); g.teleport(P.x, P.z); const ang = 0.7; const cx = P.x + Math.sin(ang) * 4.9, cz = P.z + Math.cos(ang) * 4.9;
      const pin = () => { g.roosters.place(0, cx, cz); };
      // looking away first: never found
      for (let i = 0; i < 45; i++) { pin(); g.cam.yaw = ang + Math.PI; g.cam.pitch = 0.45; g.cam.dist = 9; g.advance(1 / 30, 1, i % 5 === 0); }
      const away = !!a.seen.junglefowl; let tSeen = null, oldReject = null, ndc = null;
      for (let i = 0; i < 90; i++) { pin(); g.cam.yaw = Math.atan2(cx - g.pos.x, cz - g.pos.z); g.cam.pitch = 0.45; g.cam.dist = 9; g.advance(1 / 30, 1, i % 5 === 0);
        if (i === 10) { const cp = g.camPos, cam = g.camera, y = g.ground(cx, cz) + 0.3; oldReject = Math.hypot(cx - cp.x, y - cp.y, cz - cp.z) > 5 + Math.hypot(cp.x - g.pos.x, cp.z - g.pos.z);
          const v = cam.position.clone(); v.set(cx, y, cz).project(cam); ndc = [+v.x.toFixed(2), +v.y.toFixed(2)]; }
        if (a.seen.junglefowl && tSeen == null) { tSeen = (i + 1) / 30; break; } }
      return { away, tSeen, d: +Math.hypot(cx - g.pos.x, cz - g.pos.z).toFixed(2), oldReject, ndc, cam: +Math.hypot(g.camPos.x - g.pos.x, g.camPos.z - g.pos.z).toFixed(1) }; });
    ok(!dc.away && dc.tSeen != null && dc.tSeen >= 0.95 && dc.tSeen <= 1.6 && dc.d >= 4.8, 'v0.16 discovery fix: a chicken ' + dc.d + ' m from the player, centred (ndc ' + JSON.stringify(dc.ndc) + ') with the camera pulled back ' + dc.cam + ' m, is found after ' + (dc.tSeen == null ? 'never' : dc.tSeen.toFixed(2) + ' s') + ' (v0.13.2 camera-distance check would have rejected it: ' + dc.oldReject + '); looking away it is not');
    // wind: the hair and shirt hem keep moving while the hiker stands still; the jungle wind uniform gusts
    const wd = await L.page.evaluate(() => { const g = window.__game; g.setVirtualInput(null); let m = 0; const ws = [];
      for (let i = 0; i < 90; i++) { g.advance(1 / 30, 1, false); m = Math.max(m, g.hero.hairMotion); if (i % 15 === 0) ws.push(+g.look.wind.toFixed(2)); }
      return { m, ws, jw: g.jungle.U.uWind.value }; });
    ok(wd.m > 0.02 && Math.max(...wd.ws) - Math.min(...wd.ws) > 0.05, 'v0.16 wind: standing still, the hair springs still move (peak ' + wd.m.toFixed(3) + ' m/s) and the breeze gusts ' + Math.min(...wd.ws) + '–' + Math.max(...wd.ws) + '× (jungle wind ' + wd.jw.toFixed(2) + ')');
    // flocks: boids circle the cliffs, high above the ground, and keep moving
    const fk = await L.page.evaluate(() => { const g = window.__game, a = g.look.flocks.pos; for (let i = 0; i < 60; i++) g.advance(1 / 30, 1, false); const b = g.look.flocks.pos;
      return { n: a.length, moved: Math.min(...a.map((p, i) => Math.hypot(p.x - b[i].x, p.z - b[i].z))), clear: Math.min(...b.map((p) => p.y - g.ground(p.x, p.z))) }; });
    ok(fk.n >= 10 && fk.moved > 5 && fk.clear > 10, 'v0.16 seabird flocks: ' + fk.n + ' white birds keep flying (each moved ≥ ' + fk.moved.toFixed(0) + ' m in 2 s) and stay ≥ ' + fk.clear.toFixed(0) + ' m above the ground');
    await L.ctx.close();
    const Hh = await mk(1280, 800, '?quality=high&terrain=dem&intro=0&reset=1&manual=1&time=11', false);
    const hrows = await views(Hh.page);
    ok(hrows.every((r) => r.tris < 300000 && r.calls < 100) && Hh.log.length === 0, 'v0.16 1280 high budget with bloom, god rays and flare (post passes counted): ' + hrows.map((r) => r.id + ' ' + r.calls + '/' + r.tris).join(', ') + ' (<300k tris), 0 console errors' + (Hh.log.length ? ' -> ' + Hh.log.join(' | ') : ''));
    const gr2 = await Hh.page.evaluate(() => { const g = window.__game, d = g.dem, a = g.alive; a.setHour(16.9); const P = d.trailPoint(Math.round(d.trailN * 0.45)); g.teleport(P.x, P.z);
      const s = g.scene.children.find((o) => o.isDirectionalLight).position.clone().normalize(); let mx = 0;
      for (let i = 0; i < 30; i++) { g.cam.yaw = Math.atan2(s.x, s.z); g.cam.pitch = -Math.asin(s.y) * 0.9 - 0.05; g.advance(1 / 30, 1, true); mx = Math.max(mx, g.look.rays); }
      return { rays: mx, sun: g.look.sun }; });
    ok(gr2.sun.on && gr2.rays > 0.2, 'v0.16 desktop god rays: facing the low sun through the canopy turns the light shafts on (strength ' + gr2.rays.toFixed(2) + ')');
    await Hh.ctx.close();
    const Mm = await mk(1280, 800, '?quality=mid&terrain=dem&intro=0&reset=1&manual=1&time=11', false);
    const mrows = await views(Mm.page);
    ok(mrows.every((r) => r.tris < 300000) && Mm.log.length === 0, 'v0.16 1280 mid budget: ' + mrows.map((r) => r.id + ' ' + r.calls + '/' + r.tris).join(', ') + ' (<300k tris), 0 console errors');
    await Mm.ctx.close();
    // onboarding daylight: wake after sunrise; the day runs at half speed while guided, so ~12 minutes of play still ends in daylight
    const Ob = await mk(390, 844, '?quality=low&terrain=dem&manual=1', true);
    await Ob.page.tap('#btn-start'); await Ob.page.waitForTimeout(300);
    const od = await Ob.page.evaluate(() => { const g = window.__game, a = g.alive; const h0 = a.hour; for (let k = 0; k < 1200 && g.onboard.state().mode !== 'play'; k++) g.advance(1 / 30, 1, false);
      const h1 = a.hour, r1 = a.rate; for (let k = 0; k < 1800; k++) g.advance(1 / 30, 1, false); const h2 = a.hour;
      return { h0, h1, h2, rate: r1, perMin: (h2 - h1) / 1 }; });
    const at12 = od.h1 + od.perMin * 12;
    ok(od.h0 >= 6.5 && od.h0 <= 7.2 && od.rate === 0.5 && at12 < 17.8, 'v0.16 onboarding daylight: wakes at ' + od.h0.toFixed(2) + ' h, the guided day runs at ×' + od.rate + ' (' + od.perMin.toFixed(2) + ' game h per real minute), so 12 minutes in it is ' + at12.toFixed(1) + ' h (before sunset 17.8 h; v0.15 reached ' + ((6.2 + 24 / 14 * 12) % 24).toFixed(1) + ' h, night)');
    ok(Ob.log.length === 0, 'v0.16 onboarding: 0 console errors' + (Ob.log.length ? ' -> ' + Ob.log.join(' | ') : ''));
    await Ob.ctx.close();
  }
  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
