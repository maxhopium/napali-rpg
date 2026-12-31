// v0.7 loop UI: run timer, pickup pop + amulet counter, results card, camp menu, daily share. Plain DOM, touch-friendly.
import { ITEMS, CAMP, GEAR, MODS, CP_NAMES, isUnlocked, lockReason, canAfford, costText, fmtTime, totalStars } from './loop.js';
import { amuletSVG } from './amulet.js';

const $ = (id) => document.getElementById(id);
const stars = (n) => '<span class="st">' + '★'.repeat(n) + '<i>' + '★'.repeat(3 - n) + '</i></span>';
const itemsLine = (items) => Object.entries(items).filter(([, n]) => n > 0).map(([k, n]) => ITEMS[k].emoji + ' ' + n).join(' · ') || 'nothing this time';

export function mountLoopUI(loop, o) {
  const runhud = $('runhud'), pop = $('pop'), card = $('card'), menu = $('campmenu'), campBtn = $('campbtn'), cnt = $('amulets');
  cnt.innerHTML = amuletSVG(18) + '<b class="n">0</b>';
  const cntN = cnt.querySelector('.n');
  let popT = 0, cardT = 0, lastCount = -1, open = false;
  const ui = { lastShare: '', copied: '' };
  const tickCounter = () => { const v = loop.save.items.amulet || 0; if (v !== lastCount) { if (lastCount >= 0 && v > lastCount) { cnt.classList.remove('bump'); void cnt.offsetWidth; cnt.classList.add('bump'); } cntN.textContent = v; lastCount = v; } };
  loop.onPick = (it) => {
    const v = it.kind === 'amulet' ? (it.rare ? ITEMS.amulet.rareValue : 1) : 1;
    pop.innerHTML = (it.kind === 'amulet' ? amuletSVG(22) + ' +' + v + (it.rare ? ' <small>rare!</small>' : '') : ITEMS[it.kind].emoji + ' ' + ITEMS[it.kind].label + (ITEMS[it.kind].food ? ' <small>+stamina</small>' : ''));
    pop.className = 'show' + (it.rare ? ' rare' : ''); popT = it.rare ? 1.6 : 0.9; tickCounter();
  };
  async function copyText(text) {
    ui.copied = text; window.__copied = text;
    try { await navigator.clipboard.writeText(text); return true; }
    catch (e) { const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { ok = false; } ta.remove(); return ok; }
  }
  ui.copyText = copyText;
  function showCard(res) {
    const s = loop.stretches[res.i];
    let h = '<div class="hd">' + (res.daily ? 'Daily Nāpali Run · ' : 'Stretch ' + (res.i + 1) + ' · ') + CP_NAMES[res.i] + ' → ' + CP_NAMES[res.i + 1] + '</div>' +
      (res.rejected ? '<div class="miss">🌿 Missed a checkpoint, so this one doesn\'t count toward a best. Follow the trail all the way and it will.</div>' : res.mounted ? '<div class="miss hog">🐗 Hog run! It goes on its own board, not toward foot bests, stars or unlocks.</div>' : '<div class="big">' + stars(res.stars) + '</div>') +
      '<div class="row"><span>' + (res.mounted ? 'Hog time' : 'Time') + '</span><b>' + fmtTime(res.time) + (res.newBest ? ' <em>' + (res.mounted ? 'hog best!' : 'best!') + '</em>' : '') + '</b></div>' +
      '<div class="row"><span>Best combo</span><b>×' + res.combo + '</b></div>' +
      '<div class="row"><span>Found</span><b>' + itemsLine(res.items) + '</b></div>' +
      '<div class="par">par ' + fmtTime(s.par) + ' · ★★ under ' + fmtTime(s.par * 1.3) + ' · ★★★ under par with a ×3 combo</div>';
    if (res.unlocked.length) h += '<div class="unl">Unlocked: ' + res.unlocked.map((i) => CP_NAMES[i] + ' → ' + CP_NAMES[i + 1]).join(', ') + '</div>';
    if (res.share) { ui.lastShare = res.share; h += '<pre class="share">' + res.share.replace(/</g, '&lt;') + '</pre><button type="button" id="copyshare">Copy result</button>'; }
    h += '<div class="btns"><button type="button" id="cardgo">Keep going</button><button type="button" id="cardcamp">Back to camp</button></div>';
    card.innerHTML = h; card.hidden = false; document.body.classList.add('card-open'); cardT = res.share ? 1e9 : 9;
    $('cardgo').onclick = () => { card.hidden = true; document.body.classList.remove('card-open'); };
    $('cardcamp').onclick = () => { card.hidden = true; document.body.classList.remove('card-open'); o.toCamp(); };
    if (res.share) $('copyshare').onclick = async () => { const ok = await copyText(res.share); $('copyshare').textContent = ok ? 'Copied!' : 'Copy failed: select the text above'; };
  }
  ui.showCard = showCard;
  loop.onRun = (what, d) => {
    if (what === 'finish') { showCard(d); o.sfx('tick', 10); }
    else if (what === 'start') { card.hidden = true; o.toast((d.daily ? 'Daily run! ' : 'Go! ') + CP_NAMES[d.i] + ' → ' + CP_NAMES[d.i + 1]); }
    else if (what === 'cancel') o.toast('Run cancelled (' + d.why + ')');
    else if (what === 'gully') o.toast('Tumbled into a gully: combo lost, the run goes on');
  };
  function renderMenu() {
    const S = loop.save, I = S.items;
    let h = '<div class="hd">Camp <button type="button" class="x" id="campclose" aria-label="Close camp menu">×</button></div>' +
      '<div class="inv">' + amuletSVG(18) + ' <b>' + (I.amulet || 0) + '</b> · 🪨 ' + (I.stone || 0) + ' · 🌰 ' + (I.kukui || 0) + ' · 🐚 ' + (I.shell || 0) + ' · ' + totalStars(S) + '★</div>';
    h += '<div class="sec">Camp upgrades</div>';
    CAMP.forEach((c, i) => { const done = S.camp > i, next = S.camp === i;
      h += '<div class="it' + (done ? ' done' : '') + '"><span>' + c.name + '</span><span class="c">' + (done ? 'built ✓' : costText(c.cost)) + '</span>' + (next ? '<button type="button" data-buy="camp"' + (canAfford(I, c.cost) ? '' : ' disabled') + '>Build</button>' : '') + '</div>'; });
    h += '<div class="sec">Gear</div>';
    for (const [id, g] of Object.entries(GEAR)) { const own = !!S.gear[id];
      h += '<div class="it' + (own ? ' done' : '') + '"><span>' + g.name + '<small>' + g.desc + '</small></span><span class="c">' + (own ? 'owned ✓' : costText(g.cost)) + '</span>' + (own ? '' : '<button type="button" data-buy="' + id + '"' + (canAfford(I, g.cost) ? '' : ' disabled') + '>Buy</button>') + '</div>'; }
    h += '<div class="sec">Stretches</div>';
    for (const s of loop.stretches) { const u = isUnlocked(S, s.i), b = S.best[s.i];
      h += '<div class="it' + (u ? '' : ' lock') + '"><span>' + (s.i + 1) + '. ' + CP_NAMES[s.i] + ' → ' + CP_NAMES[s.i + 1] + '<small>' + (u ? (b ? 'best ' + fmtTime(b.time) + ' ' + '★'.repeat(b.stars) : 'par ' + fmtTime(s.par)) : '🔒 ' + lockReason(S, s.i)) + '</small></span>' + (u ? '<button type="button" data-go="' + s.i + '">Go</button>' : '') + '</div>'; }
    const d = loop.daily, m = MODS.find((q) => q.id === d.mod), dd = S.daily[d.date];
    h += '<div class="sec">Daily Nāpali Run · ' + d.date + '</div><div class="it"><span>' + CP_NAMES[d.stretch] + ' → ' + CP_NAMES[d.stretch + 1] + '<small>' + m.emoji + ' ' + m.name + (dd ? ' · done ' + fmtTime(dd.time) : '') + '</small></span><button type="button" data-daily="1">Start</button></div>';
    if (o.journal) h += o.journal();
    h += '<div class="sec hk">🔒 Hanakoa: beyond the falls, coming later</div>';
    menu.innerHTML = h;
    $('campclose').onclick = () => ui.closeCamp();
    menu.querySelectorAll('[data-buy]').forEach((b) => { b.onclick = () => { if (loop.buy(b.dataset.buy)) { o.toast('Bought! ' + (b.dataset.buy === 'camp' ? CAMP[loop.save.camp - 1].name : GEAR[b.dataset.buy].name)); tickCounter(); } renderMenu(); }; });
    menu.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => { ui.closeCamp(); o.toGate(+b.dataset.go); }; });
    menu.querySelectorAll('[data-daily]').forEach((b) => { b.onclick = () => { ui.closeCamp(); loop.dailyArmed = true; o.toGate(loop.daily.stretch); o.toast('Daily run: cross the gate to start'); }; });
  }
  ui.openCamp = () => { renderMenu(); menu.hidden = false; open = true; };
  ui.closeCamp = () => { menu.hidden = true; open = false; };
  ui.renderMenu = renderMenu;
  campBtn.onclick = () => (open ? ui.closeCamp() : ui.openCamp());
  addEventListener('keydown', (e) => { if (e.key === 'b' || e.key === 'B') { if (open) ui.closeCamp(); else if (!campBtn.hidden) ui.openCamp(); } });
  ui.update = (dt) => {
    tickCounter();
    if (popT > 0) { popT -= dt; if (popT <= 0) pop.className = ''; }
    if (cardT > 0 && !card.hidden) { cardT -= dt; if (cardT <= 0) card.hidden = true; }
    document.body.classList.toggle('card-open', !card.hidden);
    const p = loop.player.pos, nearCamp = Math.hypot(p.x - loop.camp.x, p.z - loop.camp.z) < 10;
    if (campBtn.hidden === nearCamp) campBtn.hidden = !nearCamp;
    if (!nearCamp && open) ui.closeCamp();
    const r = loop.run; let t = '';
    if (r) t = '<b>' + (r.daily ? 'Daily · ' : '') + CP_NAMES[r.i] + ' → ' + CP_NAMES[r.i + 1] + '</b> ⏱ ' + fmtTime(r.time) + (loop.combo.count > 1 ? ' · ×' + loop.combo.count : '');
    else if (loop.nearGate >= 0) { const i = loop.nearGate, u = isUnlocked(loop.save, i) || (loop.dailyArmed && loop.daily.stretch === i); t = u ? 'Start gate: run to the ' + CP_NAMES[i + 1] : '🔒 ' + lockReason(loop.save, i); }
    else if (Math.hypot(p.x - loop.hanakoa.x, p.z - loop.hanakoa.z) < 8) t = '🔒 Hanakoa: the trail goes on, later';
    if (runhud.innerHTML !== t) { runhud.innerHTML = t; runhud.hidden = !t; }
  };
  return ui;
}
