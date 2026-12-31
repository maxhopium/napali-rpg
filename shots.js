// Saves the QA screenshots and clips. node shots.js [--hero stills|turntable|anims|dog | --dem | --clip | --rope | --rope-clip | --combo | --combo-clip]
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
    if (!/terrain=/.test(q) && !process.argv.includes('--dem') && !process.argv.includes('--hero')) q += (q.includes('?') ? '&' : '?') + 'terrain=procedural';
    await page.goto(BASE + q); await page.waitForFunction(() => window.__game && window.__game.stats.frames > 0, null, { timeout: 90000 });
    return { ctx, page, errs };
  };
  const walk = (page, sec, v = { f: 1, s: 0 }) => page.evaluate(([sec, v]) => { window.__game.setVirtualInput(v); window.__game.advance(1 / 30, Math.round(sec * 30)); window.__game.setVirtualInput(null); window.__game.advance(1 / 30, 8); }, [sec, v]);
  // rope swing helpers: stand at the deck, grab, swing, let go at the sweet spot
  const ROPE = process.argv.includes('--rope') || process.argv.includes('--rope-clip');
  // v0.4 combo shots: swing release -> run -> running slide -> slide dive, combo climbing
  if (process.argv.includes('--hero')) {
    // v0.6 receipts: node shots.js --hero [stills|turntable|anims|dog]
    const which = process.argv[process.argv.indexOf('--hero') + 1] || 'stills';
    const clean = (page) => page.addStyleTag({ content: 'body > :not(#c):not(#bark):not(#cap) { visibility: hidden !important; } #cap { position: fixed; left: 50%; bottom: 22px; transform: translateX(-50%); padding: 4px 14px; border-radius: 14px; background: rgba(20,33,58,.78); color: #fff; font: 700 18px/1.3 system-ui, sans-serif; letter-spacing: .02em; }' });
    const record = async (page, name, frames, fps, stepFn) => {
      const dir = 'shots/frames/' + name; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
      for (let i = 0; i < frames; i++) { await page.evaluate(stepFn, [i, fps]); await page.screenshot({ path: dir + '/' + String(i).padStart(4, '0') + '.png' }); }
      execSync('ffmpeg -y -loglevel error -framerate ' + fps + ' -i ' + dir + '/%04d.png -c:v libx264 -pix_fmt yuv420p -crf 22 -movflags +faststart shots/' + name + '.mp4');
      fs.rmSync(dir, { recursive: true, force: true });
      console.log(name + '.mp4', frames + ' frames @ ' + fps + ' fps');
    };
    // a quiet stretch of trail near the beach with an open view, and a camera that frames the hero
    const setup = (page) => page.evaluate(() => {
      const g = window.__game, d = g.dem, p = d.trailPoint(22), q = d.trailPoint(26);
      g.teleport(p.x, p.z); g.facing = Math.atan2(q.x - p.x, q.z - p.z); g.dog.place(p.x + 1.8, p.z - 1.2); g.hero.nextVariation = 999;
      window.__frame = (yawOff, dist, h, look) => { const P = g.pos, f = g.facing + yawOff; g.debugView(P.x + Math.sin(f) * dist, P.y + h, P.z + Math.cos(f) * dist, P.x, P.y + look, P.z); };
      window.__cap = (t) => { let c = document.getElementById('cap'); if (!c) { c = document.createElement('div'); c.id = 'cap'; document.body.appendChild(c); } c.textContent = t; c.style.display = t ? '' : 'none'; };
      g.advance(1 / 30, 45, false);
    });
    if (which === 'stills') {
      for (const [w, h, mobile, name] of [[1280, 800, false, 'hero-1280.png'], [390, 844, true, 'hero-390.png']]) {
        const { ctx, page, errs } = await mk(w, h, mobile, '?manual=1&reset=1' + (mobile ? '&quality=low' : '&quality=high'));
        await setup(page);
        await page.evaluate(() => { const g = window.__game; g.cam.yaw = g.facing + Math.PI * 0.82; g.cam.pitch = 0.08; g.advance(1 / 30, 20); });
        await page.waitForTimeout(300); await page.screenshot({ path: 'shots/' + name }); console.log(name, errs.length, 'errors'); await ctx.close();
      }
    } else {
      const { ctx, page, errs } = await mk(720, 720, false, '?manual=1&reset=1&quality=high');
      await setup(page); await clean(page);
      if (which === 'turntable') {
        await record(page, 'hero-turntable', 144, 24, ([i, fps]) => { const g = window.__game; g.advance(1 / fps, 1, false); window.__frame(i / 144 * Math.PI * 2, 2.9, 1.15, 0.92); });
      } else if (which === 'anims') {
        // idle -> hair push -> walk -> run -> jump -> crouch -> dance -> ta-da (each frame advances 1/24 s of game time)
        const plan = [['idle', 48], ['hair push', 30], ['', 10], ['walk', 60], ['run', 46], ['', 14], ['jump', 26], ['crouch', 26], ['', 8], ['dance', 62], ['ta-da', 44], ['', 6]];
        const timeline = []; for (const [n, k] of plan) for (let j = 0; j < k; j++) timeline.push([n, j]);
        await page.evaluate((tl) => { window.__tl = tl; }, timeline);
        await record(page, 'hero-anims', timeline.length, 24, ([i, fps]) => {
          const g = window.__game, H = g.hero, [n, j] = window.__tl[i], d = g.dem;
          if (j === 0) {
            if (n === 'hair push') H.play('hairpush');
            if (n === 'walk' || n === 'run') { const a = d.trailArc(g.pos.x, g.pos.z), k = Math.round((a ? a.s : 0) / 2) + 6, q = d.trailPoint(k); g.cam.yaw = Math.atan2(q.x - g.pos.x, q.z - g.pos.z); g.setVirtualInput({ f: 1, s: 0, sprint: n === 'run' }); }
            if (n === '' || n === 'jump' || n === 'crouch' || n === 'dance' || n === 'ta-da') g.setVirtualInput(null);
            if (n === 'jump') g.press('jump');
            if (n === 'crouch') H.forceCrouch(true); else H.forceCrouch(false);
            if (n === 'dance') H.play('dance');
            if (n === 'ta-da') H.play('tada');
          }
          if (n === 'walk' || n === 'run') { const a = d.trailArc(g.pos.x, g.pos.z), k = Math.round((a ? a.s : 0) / 2) + 6, q = d.trailPoint(k); g.cam.yaw = Math.atan2(q.x - g.pos.x, q.z - g.pos.z); }
          g.advance(1 / fps, 1, false); window.__cap(n); window.__frame(n === 'walk' || n === 'run' ? 1.25 : 0.55, n === 'run' ? 3.6 : 3.1, 1.15, 0.9);
        });
      } else if (which === 'dog') {
        // the hero idles near a rooster on flat ground (the dog sniffs around), then walks past it: the dog barks and the rooster flutters off
        const st = await page.evaluate(() => {
          const g = window.__game, gh = (x, z) => { const v = g.dem.groundAt(x, z); return typeof v === 'number' ? v : v.h ?? v.y; };
          let best = null;
          for (const c of g.roosters.list) { if (c.state !== 'idle') continue;
            for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2, x = c.x + Math.sin(a) * 8.5, z = c.z + Math.cos(a) * 8.5; let lo = 1e9, hi = -1e9, wet = false;
              for (let t = 0; t <= 11; t++) { const u = t / 8.5, y = gh(c.x + Math.sin(a) * 8.5 * (1 - u), c.z + Math.cos(a) * 8.5 * (1 - u)); lo = Math.min(lo, y); hi = Math.max(hi, y); if (y < 0.4) wet = true; }
              if (!wet && (!best || hi - lo < best.span)) best = { c, x, z, span: hi - lo }; } }
          const { c, x, z } = best; g.teleport(x, z); g.facing = Math.atan2(c.x - x, c.z - z); g.cam.yaw = g.facing;
          g.dog.place(x - Math.sin(g.facing) * 2.5, z - Math.cos(g.facing) * 2.5); g.advance(1 / 30, 6, false); g.dog.heroIdle = 2.3;
          window.__rc = { x: c.x, z: c.z }; window.__camF = g.facing - 1.75; return { span: +best.span.toFixed(2) };
        });
        await record(page, 'dog-follow', 240, 24, ([i, fps]) => {
          const g = window.__game, c = window.__rc, walk = i >= 100 && !window.__stopped;
          if (walk && (g.dog.stats.barks > 0 || Math.hypot(c.x - g.pos.x, c.z - g.pos.z) < 2.5)) window.__stopped = i;
          if (i >= 100 && !window.__stopped) { g.cam.yaw = Math.atan2(c.x - g.pos.x, c.z - g.pos.z); g.setVirtualInput({ f: 1, s: 0 }); } else g.setVirtualInput(null);
          g.advance(1 / fps, 1, false);
          window.__cap(g.dog.state === 'bark' ? 'Woof!' : g.dog.state === 'sniff' ? 'sniff sniff' : i >= 100 && !window.__stopped ? 'walking on' : '');
          const Pp = g.pos, f = window.__camF, mx = Pp.x * 0.5 + c.x * 0.2 + g.dog.pos.x * 0.3, mz = Pp.z * 0.5 + c.z * 0.2 + g.dog.pos.z * 0.3;
          g.debugView(mx + Math.sin(f) * 8, Pp.y + 2.4, mz + Math.cos(f) * 8, mx, Pp.y + 0.5, mz);
        });
        const dstats = await page.evaluate(() => { const g = window.__game, c = window.__rc; return { stats: g.dog.stats, stop: window.__stopped, rooster: g.roosters.list.map((r) => ({ d: +Math.hypot(r.x - c.x, r.z - c.z).toFixed(1), f: r.flights })).sort((a, b) => a.d - b.d)[0] }; });
        console.log('dog stats', JSON.stringify(dstats), JSON.stringify(st));
      }
      console.log(which, errs.length, 'errors'); await ctx.close();
    }
    await browser.close(); return;
  }
  if (process.argv.includes('--dem')) {
    // v0.5 real valley: top-down vs the topo map, the beach on a phone, the falls from down-valley
    const TOPO = process.env.TOPO || '/workspace/napali-rpg-data/topo-map.png';
    { const { ctx, page, errs } = await mk(1280, 800, false, '?manual=1&reset=1&quality=high');
      const url = await page.evaluate(() => window.__game.dem.topDown(1024));
      fs.writeFileSync('shots/.topdown.png', Buffer.from(url.split(',')[1], 'base64'));
      execSync('ffmpeg -y -loglevel error -i shots/.topdown.png -i ' + JSON.stringify(TOPO) + ' -filter_complex "[0]scale=900:900[a];[1]scale=900:900[b];[a][b]hstack" shots/topo-compare.png');
      fs.unlinkSync('shots/.topdown.png'); console.log('topo-compare.png', errs.length, 'errors'); await ctx.close(); }
    { const { ctx, page, errs } = await mk(390, 844, true, '?manual=1&reset=1&quality=low');
      await page.evaluate(() => { const g = window.__game, d = g.dem, p = d.trailPoint(3), q = d.beachPt; g.teleport(p.x, p.z); g.cam.yaw = Math.atan2(q.x - p.x, q.z - p.z); g.cam.pitch = 0.2; g.advance(1 / 30, 30); });
      await page.waitForTimeout(500); await page.screenshot({ path: 'shots/beach-390.png' }); console.log('beach-390.png', errs.length, 'errors'); await ctx.close(); }
    { const { ctx, page, errs } = await mk(1280, 800, false, '?manual=1&reset=1&quality=high');
      await page.evaluate(() => { const g = window.__game, d = g.dem, k = d.trailN - 60, p = d.trailPoint(k); g.teleport(p.x, p.z); g.cam.yaw = Math.atan2(d.falls.x - p.x, d.falls.z - p.z); g.cam.pitch = -0.25; g.advance(1 / 30, 30); });
      await page.waitForTimeout(500); await page.screenshot({ path: 'shots/falls-far.png' }); console.log('falls-far.png', errs.length, 'errors'); await ctx.close(); }
    await browser.close(); return;
  }
  if (process.argv.includes('--lookup')) {
    // v0.4.1: tilted up from under the first swing banyan, cliffs + canopy + sky
    for (const [w, h, mobile, name] of [[1280, 800, false, 'look-up-1280.png'], [390, 844, true, 'look-up-390.png']]) {
      const { ctx, page, errs } = await mk(w, h, mobile, '?manual=1&reset=1' + (mobile ? '' : '&quality=high'));
      const v = await page.evaluate(() => { const g = window.__game, s = g.swings[0], b = g.banyans[0];
        g.teleport(b.x - s.u.x * 7 + s.vv.x * 3, b.z - s.u.z * 7 + s.vv.z * 3);
        g.cam.yaw = Math.atan2(b.x - g.pos.x, b.z - g.pos.z) - 0.35; g.cam.pitch = -0.95; g.advance(1 / 30, 30); return g.view; });
      await page.waitForTimeout(600); await page.screenshot({ path: 'shots/' + name });
      console.log(name, 'looking ' + v.elevDeg.toFixed(0) + ' deg up, camera ' + v.clear.toFixed(2) + ' m above ground', errs.length, 'errors'); await ctx.close();
    }
    await browser.close(); return;
  }
  const COMBO = process.argv.includes('--combo') || process.argv.includes('--combo-clip');
  if (COMBO) {
    // one scripted step of the combo run; returns the phase. All input goes through the same queues as keys/touch.
    const comboInit = (page) => page.evaluate(() => { const g = window.__game, s = g.swings[1];
      g.teleport(s.grabAt.x, s.grabAt.z); g.advance(1 / 30, 300, false); g.advance(1 / 30, 2, false);
      g.cam.yaw = Math.atan2(s.u.x, s.u.z) - 0.5; g.cam.pitch = 0.16; g.cam.dist = 10.5; g.action(); g.advance(1 / 30, 12, false);
      // pump on the rope until just before the sweet spot
      let n = 0; while (n < 400 && !(g.swing.w > 0 && g.swing.th > 0.5)) { g.advance(1 / 120, 1, false); n++; }
      // play on through one full back-swing, so the clip opens ~1.3 s before the release on the forward stroke
      n = 0; while (n < 1200 && !(g.swing.w < 0)) { g.advance(1 / 120, 1, false); n++; }
      n = 0; while (n < 1600 && !(g.swing.w > 0 && g.swing.th < -0.6)) { g.advance(1 / 120, 1, false); n++; }
      window.__clip = { phase: 'swing', t: 0, tl: 0, s: 1 }; return true; });
    const comboStep = (page, RUN) => page.evaluate((RUN) => { const g = window.__game, C = window.__clip, s = g.swings[C.s], dt = 1 / 30;
      const yawTo = (y) => { let d = y - g.cam.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); g.cam.yaw += d * 0.18; };
      if (C.phase === 'swing') { if (g.swing.w > 0 && g.swing.th > 0.5) { g.action(); g.setVirtualInput({ f: 1, s: 0, sprint: true }); C.phase = 'air'; } }
      else if (C.phase === 'air') { yawTo(Math.atan2(s.u.x, s.u.z)); if (g.swing.mode === 'none') { C.phase = 'run'; C.tl = C.t; } }
      else if (C.phase === 'run') { if (C.t - C.tl > RUN) { C.phase = 'turn'; C.yaw = Math.atan2(-s.u.x, -s.u.z); g.cam.yaw = C.yaw; } }
      else if (C.phase === 'turn') { if (C.t - C.tl > RUN + 0.35) { g.press('slide'); C.phase = 'slide'; } }
      else if (C.phase === 'slide') {
        if (g.move.mode === 'slide') { const P = s.pool, v = g.move.vel, sp = Math.hypot(v.x, v.z); yawTo(Math.atan2(v.x, v.z));
          const tx = P.x - g.pos.x, tz = P.z - g.pos.z, cr = (v.x * tz - v.z * tx) / (sp * Math.hypot(tx, tz) + 1e-6);
          g.setVirtualInput({ f: 0, s: Math.max(-1, Math.min(1, cr * 4)) });
          if (g.move.diveAvailable) { g.press('jump'); g.setVirtualInput(null); C.phase = 'dive'; } }
      } else if (C.phase === 'dive') { if (g.move.mode === 'none') { C.phase = 'swim'; C.ts = C.t; } }
      else if (C.phase === 'swim') { g.cam.yaw += 0.004; }
      g.advance(dt, 1); C.t += dt;
      return { phase: C.phase, combo: g.combo.count, mult: g.combo.mult, moves: g.combo.moves.join('>'), state: g.state, last: g.move.last && g.move.last.name, t: C.t };
    }, RUN);
    if (process.argv.includes('--combo')) {
      for (const [w, h, mobile, name, stopAt] of [[1280, 800, false, 'combo-1280.png', 'dive'], [390, 844, true, 'combo-390.png', 'dive']]) {
        const { ctx, page, errs } = await mk(w, h, mobile, '?manual=1&reset=1' + (mobile ? '' : '&quality=high'));
        await comboInit(page); let st;
        // stop mid-flight of the slide dive: combo pill at x3 and the hiker over the pool
        for (let i = 0; i < 400; i++) { st = await comboStep(page, 0.8); if (st.phase === stopAt) { for (let k = 0; k < 9; k++) st = await comboStep(page, 0.8); break; } }
        await page.waitForTimeout(500); await page.screenshot({ path: 'shots/' + name });
        console.log(name, JSON.stringify(st), errs.length, 'errors'); await ctx.close();
      }
    } else {
      fs.rmSync('shots/frames', { recursive: true, force: true }); fs.mkdirSync('shots/frames', { recursive: true });
      const { ctx, page, errs } = await mk(1280, 720, false, '?manual=1&quality=high&reset=1');
      await comboInit(page);
      // start one full swing earlier so the clip opens on the rope
      const N = 300; const trace = [];
      for (let i = 0; i < N; i++) {
        const st = await comboStep(page, 0.8);
        if (i % 15 === 0 || (trace.length && trace[trace.length - 1].phase !== st.phase)) trace.push({ i, phase: st.phase, combo: st.combo, state: st.state });
        await page.screenshot({ path: 'shots/frames/f' + String(i).padStart(4, '0') + '.jpg', type: 'jpeg', quality: 88 });
      }
      console.log('combo clip frames', N, JSON.stringify(trace.filter((x, k, a) => k === 0 || x.phase !== a[k - 1].phase || x.combo !== a[k - 1].combo)), errs.length, 'errors');
      await ctx.close();
      execSync('ffmpeg -y -loglevel error -framerate 30 -i shots/frames/f%04d.jpg -c:v libx264 -pix_fmt yuv420p -crf 22 -movflags +faststart shots/combo-run.mp4');
      fs.rmSync('shots/frames', { recursive: true, force: true });
      console.log('combo-run.mp4 written');
    }
  } else if (ROPE) {
    const setup = (page, si, yawMode) => page.evaluate(([si, yawMode]) => { const g = window.__game, s = g.swings[si];
      g.teleport(s.grabAt.x, s.grabAt.z);
      const fy = Math.atan2(s.u.x, s.u.z);
      // side view looking upstream (toward the falls) or along the swing toward the far bank
      g.cam.yaw = yawMode === 'side' ? Math.atan2(-(-s.u.z) * Math.sign(s.u.x || 1), 0) : fy - 0.75;
      if (yawMode === 'side') { const fx = s.u.z, fz = -s.u.x; const up = fz < 0 ? [fx, fz] : [-fx, -fz]; g.cam.yaw = Math.atan2(up[0], up[1]); }
      g.cam.pitch = yawMode === 'side' ? 0.24 : 0.1; g.cam.dist = yawMode === 'side' ? 22 : 9;
      g.advance(1 / 30, 20); return g.swing.near; }, [si, yawMode]);
    if (process.argv.includes('--rope')) {
      { const { ctx, page, errs } = await mk(1280, 800, false, '?manual=1&quality=high&reset=1');
        const near = await setup(page, 0, 'side');
        const st = await page.evaluate(() => { const g = window.__game; g.action(); g.advance(1 / 30, 10 + 52); return g.swing.mode + ' th=' + (g.swing.th * 57.3).toFixed(0) + ' y=' + g.pos.y.toFixed(1); });
        await page.waitForTimeout(600); await page.screenshot({ path: 'shots/rope-swing-1280.png' }); console.log('rope-swing-1280.png near=' + near, st, errs.length, 'errors'); await ctx.close(); }
      { const { ctx, page, errs } = await mk(390, 844, true, '?manual=1&reset=1');
        const near = await setup(page, 0, 'across');
        const st = await page.evaluate(() => ({ grab: window.__game.grabShown, prompt: window.__game.promptText }));
        await page.waitForTimeout(600); await page.screenshot({ path: 'shots/rope-swing-390.png' }); console.log('rope-swing-390.png near=' + near, JSON.stringify(st), errs.length, 'errors'); await ctx.close(); }
      { // banyan close-up: the first swing tree from the land side, trunk, vines, roots and limb in frame
        const { ctx, page, errs } = await mk(1280, 800, false, '?manual=1&quality=high&reset=1');
        const st = await page.evaluate(() => { const g = window.__game, s = g.swings[0], b = g.banyans[0];
          // stand back from the trunk on the land side, looking at it with the river behind
          const ox = -s.u.x * 8 + s.vv.x * 9, oz = -s.u.z * 8 + s.vv.z * 9;
          g.teleport(b.x + ox, b.z + oz); g.cam.yaw = Math.atan2(-ox, -oz) + 0.25; g.cam.pitch = 0.04; g.cam.dist = 17; g.advance(1 / 30, 25);
          return { banyans: g.banyans.length, tris: g.swingTris, state: g.state }; });
        await page.waitForTimeout(600); await page.screenshot({ path: 'shots/banyan-1280.png' }); console.log('banyan-1280.png', JSON.stringify(st), errs.length, 'errors'); await ctx.close(); }
    } else {
      fs.rmSync('shots/frames', { recursive: true, force: true }); fs.mkdirSync('shots/frames', { recursive: true });
      const { ctx, page, errs } = await mk(1280, 720, false, '?manual=1&quality=high&reset=1');
      await setup(page, 0, 'side');
      const N = 165, GRAB = 12, LETGO = GRAB + 1 + 9 + 66; let log = '';
      for (let i = 0; i < N; i++) {
        await page.evaluate(([i, GRAB, LETGO]) => { const g = window.__game; if (i === GRAB || i === LETGO) g.action(); if (i === LETGO + 40) g.setVirtualInput({ f: 0, s: 0 }); g.advance(1 / 30, 1); }, [i, GRAB, LETGO]);
        if (i === LETGO + 38) log = JSON.stringify(await page.evaluate(() => window.__game.swing.last));
        await page.screenshot({ path: 'shots/frames/f' + String(i).padStart(4, '0') + '.jpg', type: 'jpeg', quality: 88 });
      }
      console.log('swing clip frames', N, 'last landing', log, errs.length, 'errors');
      await ctx.close();
      execSync('ffmpeg -y -loglevel error -framerate 30 -i shots/frames/f%04d.jpg -c:v libx264 -pix_fmt yuv420p -crf 22 -movflags +faststart shots/rope-swing.mp4');
      fs.rmSync('shots/frames', { recursive: true, force: true });
      console.log('rope-swing.mp4 written');
    }
  } else if (!process.argv.includes('--clip')) {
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
