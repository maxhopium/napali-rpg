// Automated checks for the Nāpali v0.2 prototype.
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
    ok(st.s1 < st.s0 - 30 && st.states.includes('Running'), 'sprinting 3 s drains stamina ' + st.s0.toFixed(0) + ' -> ' + st.s1.toFixed(0) + ' (states: ' + st.states.join(', ') + ')');
    ok(st.s2 > st.s1 + 20, 'standing 2 s regenerates stamina ' + st.s1.toFixed(0) + ' -> ' + st.s2.toFixed(0));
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
    await page.goto(BASE + '?manual=1'); await page.waitForFunction(() => window.__game && window.__game.stats.frames > 0);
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
    if (inf.quality === 'low') ok(inf.calls <= 28 && inf.triangles <= 97000, 'phone budget held: ' + inf.calls + ' calls <= 28, ' + inf.triangles + ' tris <= 97k (v0.1: 24 calls, 93.7k)');
    else ok(inf.calls < 100 && inf.triangles < 300000, 'renderer.info under budget (<100 calls, <300k tris)');
    await ctx.close();
  }
  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
