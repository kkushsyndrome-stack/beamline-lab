// Wave 3, builder S3: missions and predictions in mlc, motion, radbio, brachy, shielding, hpfield, hpdose and uncert.
//   node tools/t_w3s3.mjs
// Checks that every mission is registered once with a valid contract, and that BL.missions.complete fires on the intended action
// (each mission is started, the action is carried out in the page, and the saved state must say done).
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/uncert.js', 'mods/mlc.js', 'mods/motion.js', 'mods/radbio.js', 'mods/brachy.js', 'mods/shielding.js', 'mods/hpfield.js', 'mods/hpdose.js'], quiet: true });
if (app.errors.length) { console.log(app.errors.map(e => (e.error && e.error.stack) || e.error)); process.exit(1); }
const BL = app.BL;
let bad = 0;
const ok = (c, msg, extra) => { if (!c) bad++; console.log((c ? 'ok    ' : 'FAIL  ') + msg + (extra !== undefined ? '   ' + extra : '')); };
const SECTIONS = ['mlc', 'motion', 'radbio', 'brachy', 'shielding', 'hpfield', 'hpdose', 'uncert'];
const mine = BL.MISSIONS.filter(m => SECTIONS.indexOf(m.section) >= 0);

// ---- the contract ----
{
  const ids = mine.map(m => m.id);
  ok(new Set(ids).size === ids.length, 'mission ids are unique', ids.length + ' missions');
  ok(ids.every(id => BL.MISSIONS.filter(m => m.id === id).length === 1), 'no mission is registered twice (registration at load and at enter)');
  for (const s of SECTIONS) { const n = mine.filter(m => m.section === s).length; ok(n >= 2 && n <= 5, s + ': 2 to 5 missions', String(n)); }
  for (const m of mine) {
    const pre = (BL.PRESETS[m.section] || []).map(p => p.id);
    const good = m.id.startsWith(m.section + '-') && m.title.length <= 48 && m.title.length > 0 && m.goal && m.learn && m.steps.length >= 1 && m.steps.length <= 4 && m.stars.length === 3 && [1, 2, 3].indexOf(m.level) >= 0 && (!m.preset || pre.indexOf(m.preset) >= 0) && (!m.roles || m.roles.every(r => ['romp', 'dimp', 'hp'].indexOf(r) >= 0));
    ok(good, 'contract: ' + m.id, m.title.length + ' characters, preset ' + m.preset);
  }
  ok(mine.some(m => m.roles && m.roles.indexOf('hp') >= 0) && mine.some(m => m.roles && m.roles.indexOf('romp') >= 0), 'pathway missions exist for hp and romp');
}

// ---- each mission completes on the intended action ----
const state = id => BL.missions.state(id);
function mission(id, steps) {
  BL.missions.stop(); BL.missions.start(id, { go: false });
  app.fire('#view', 'keydown'); // a mission credits nothing until the trainee has acted after Start: one trusted key press stands for that
  try { steps(); } catch (e) { ok(false, id + ': the actions ran', String(e && e.message || e)); BL.missions.stop(); return; }
  const s = state(id);
  ok(s.done && s.stars >= 1, id + ': complete() fired', 'stars ' + s.stars);
  BL.missions.stop();
}
// the kit's prediction (ui.predict) locks the guess with one button and shows the answer in the next moment; an older card has Check my prediction
const guessAndCheck = (pid, v) => { app.input('#' + pid + '-input', String(v)); app.click(app.$('#' + pid + '-check') ? '#' + pid + '-check' : '#' + pid + '-lock'); app.pump(2); };

// a quiet mission does nothing: complete() on a mission that is not active is ignored
{
  BL.missions.stop(); app.visit('mlc-vmat'); app.input('#mlc-vdr', '100');
  ok(!state('mlc-arc-limit').done, 'a mission that is not active is not completed by the same action');
}

mission('mlc-dlg-round', () => { app.visit('mlc-dlg'); guessAndCheck('mlc-pred-dlg', 0.9); app.input('#mlc-endr', '20'); });
mission('mlc-gap-error', () => { app.visit('mlc-gap'); guessAndCheck('mlc-pred-gap', 8); app.input('#mlc-gapd', '0.04'); });
mission('mlc-arc-limit', () => { app.visit('mlc-vmat'); app.input('#mlc-vdr', '100'); });
mission('mlc-catch-stuck', () => { app.visit('mlc-verify'); app.click('#mlc-err-stuck'); app.click('#mlc-crit-1-1'); });

mission('motion-margin90', () => { app.visit('motion-population'); guessAndCheck('mo-pred-pop', 8.6); app.input('#mo-pM', '9'); });
mission('motion-gate', () => { app.visit('motion-gating'); app.input('#mo-bWin', '50'); });
mission('motion-interplay', () => { app.visit('motion-interplay'); app.input('#mo-lSpeed', '40'); });

mission('radbio-hypo-predict', () => { app.visit('radbio-bed'); guessAndCheck('radbio-pred-bed', 3.2); });
mission('radbio-cold-spot', () => { app.visit('radbio-tcp'); app.input('#radbio-tcp-def', '0.15'); });
mission('radbio-risk-calc', () => { app.visit('radbio-risk'); app.input('#radbio-risk-coef', '0.05'); });

mission('brachy-source-exchange', () => { app.visit('brachy-sources'); guessAndCheck('br-pred-time', 400); });
mission('brachy-cylinder-cover', () => { app.visit('brachy-cylinder'); app.click('#br-p-mode-fit'); });
mission('brachy-bunker', () => { app.visit('brachy-safety'); app.click('#br-s-mat-lead'); app.input('#br-s-wk', '60'); app.input('#br-s-d', '400'); app.input('#br-s-occ', '0.5'); });
mission('brachy-stuck-source', () => { app.visit('brachy-safety'); for (let i = 0; i < 4; i++) app.click('#br-sf-' + i + '-0'); });

mission('shielding-predict-primary', () => { app.visit('shielding-example'); app.click('#shield-tab-primary'); guessAndCheck('shield-pred-primary', 100); });
mission('shielding-build-wall', () => {
  app.visit('shielding-example'); app.click('#shield-tab-plan');
  const need = /needs ([\d.]+) cm/.exec(app.text('#shield-t-W'));
  if (!need) throw new Error('no thickness tile for the west barrier');
  app.input('#shield-W_t', String((parseFloat(need[1]) + 2) / 100));
});
mission('shielding-survey-gap', () => {
  app.visit('shielding-survey');
  for (let v = 0; v <= 100 && !state('shielding-survey-gap').done; v++) { app.input('#shield-sv-pos', String(v)); app.click('#shield-sv-measure'); }
});

mission('hpfield-mda', () => { app.visit('hpfield-currie'); guessAndCheck('hpf-pred-mda', 0.8); app.input('#hpf-lim-ts', '3600'); app.input('#hpf-lim-tb', '86400'); });
mission('hpfield-task', () => { app.visit('hpfield-task'); app.input('#hpf-tk-d', '20'); });
mission('hpfield-hotspot', () => {
  app.visit('hpfield-walkaround');
  // a systematic search: readings on a ring round the first hidden source, at the radii a trainee closing in would use
  const pg = BL.hpfield.page(), q = pg.room().src[0];
  for (let i = 0; i < 12 && !state('hpfield-hotspot').done; i++) { const a = i * 0.9, r = 0.8 + 0.3 * (i % 3); pg.setPos(Math.min(pg.room().W, Math.max(0, q.x + r * Math.cos(a))), Math.min(pg.room().H, Math.max(0, q.y + r * Math.sin(a)))); pg.read(); }
});

mission('hpdose-generator-peak', () => { app.visit('hpdose-motc'); guessAndCheck('hpdose-pred-tmax', 22.8); });
mission('hpdose-secular', () => { app.visit('hpdose-motc'); app.input('#hpdose-d-hl0', '100'); });
mission('hpdose-package', () => {
  app.visit('hpdose-tex');
  const T = BL.hpdose, c = T.transportCase(T.state.transport.seed), ans = T.transportAnswer(c, true, T.CONV);
  app.input('#hpdose-t-ex-ti', String(ans.TI)); app.click('#hpdose-t-ex-lab-' + ans.label.name);
  app.click('#hpdose-t-ex-typea-' + (ans.typeA ? 'yes' : 'no')); app.click('#hpdose-t-ex-excl-' + (ans.label.exclusive ? 'yes' : 'no')); app.click('#hpdose-t-ex-check');
});
mission('hpdose-responder', () => { app.visit('hpdose-eloss'); guessAndCheck('hpdose-pred-rate20', 0.6); app.input('#hpdose-e-d', '20'); app.input('#hpdose-e-tmin', '60'); });

mission('uncert-budget-halve', () => {
  app.visit('uncert-budget');
  for (let i = 0; i < 12; i++) { const el = BL.$('un-bud-a-' + i); if (!el) break; app.input('#un-bud-a-' + i, '0.0001'); }
});
mission('uncert-detect-time', () => { app.visit('uncert-counting'); app.input('#un-ct-r', '0.1'); });
mission('uncert-roc-flags', () => { app.visit('uncert-roc'); app.input('#un-rc-thr', '94.2'); });

// the Monte Carlo mission: run the slab, then the thickness must give 10 % or less
{
  BL.missions.stop(); BL.missions.start('hpfield-shield', { go: false });
  app.visit('hpfield-slab'); app.input('#hpf-sh-t', '6');
  const pg = BL.hpfield.page(); pg.runNow();
  await app.until(() => pg.points && pg.points.length > 0, 60000);
  ok(state('hpfield-shield').done, 'hpfield-shield: complete() fired after the Monte Carlo run', 'stars ' + state('hpfield-shield').stars);
  BL.missions.stop();
}

// ---- the layout items ----
{
  app.visit('hpfield-survey'); app.visit('hpfield-currie');
  // the page tabs stand in the page head, under the title row, or (older pages) after the head
  const wb = BL.$('hpf-wb'), kids = Array.from(wb.children), head = kids.find(k => /wb-head/.test(k.getAttribute('class') || '')), tabs = BL.$('hpf-tabs'), hAll = head ? Array.from(head.querySelectorAll('h1, #hpf-tabs')) : [];
  const iH = kids.indexOf(head), iT = head && head.contains(tabs) ? (hAll.length === 2 && hAll[0].tagName === 'H1' ? iH + 1 : -1) : kids.indexOf(tabs);
  ok(iH >= 0 && iT > iH, 'hpfield: the page head comes before the page tabs', 'head ' + iH + ', tabs ' + iT);
  app.visit('hpdose-motc');
  const w2 = BL.$('hpdose-decay'), k2 = Array.from(w2.children), head2 = k2.find(k => /wb-head/.test(k.getAttribute('class') || '')), tabs2 = BL.$('hpdose-tabs'), hAll2 = head2 ? Array.from(head2.querySelectorAll('h1, #hpdose-tabs')) : [];
  const jh = k2.indexOf(head2), j = head2 && head2.contains(tabs2) ? (hAll2.length === 2 && hAll2[0].tagName === 'H1' ? jh + 1 : -1) : k2.indexOf(tabs2);
  ok(jh >= 0 && j > jh, 'hpdose: the page head comes before the page tabs', 'head ' + jh + ', tabs ' + j);
  app.click('#hpdose-tabs-emerg'); ok(!!BL.$('hpdose-em') && !!BL.$('hpdose-tabs'), 'hpdose: the tabs follow the page to another tab');
  // BL.ui.tabs is a tab list while its panel is in the page, else a group of pressed buttons; the row is the kit's either way
  const kitTabs = (row, b) => !!row && /\bui-tabs\b/.test(row.className) && !!b && ((row.getAttribute('role') === 'tablist' && b.getAttribute('role') === 'tab' && !!BL.$(b.getAttribute('aria-controls') || '-')) || (row.getAttribute('role') === 'group' && (b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-pressed') === 'false') && !b.hasAttribute('aria-controls')));
  app.visit('uncert-budget'); ok(!!BL.$('un-tab-budget') && !!BL.$('un-tab-roc') && kitTabs(BL.$('un-tab'), BL.$('un-tab-budget')), 'uncert: the tabs are BL.ui.tabs (a tab list with its panel, or pressed buttons; ids un-tab-<page>)');
  app.visit('motion-population'); ok(!!BL.$('mo-tab-pop') && kitTabs(BL.$('mo-tab'), BL.$('mo-tab-pop')), 'motion: the tabs are BL.ui.tabs (ids mo-tab-<page>)');
  app.visit('mlc-dlg'); ok(!!BL.$('mlc-tab-col') && kitTabs(BL.$('mlc-tab'), BL.$('mlc-tab-col')), 'mlc: the tabs are BL.ui.tabs (ids mlc-tab-<page>)');
  const longest = { mlc: 'mlc-tab', radbio: 'radbio-tab', brachy: 'brachy-tab', shielding: 'shield-tab' };
  for (const [route, id] of Object.entries(longest)) { app.visit(route); const t = BL.$(id); const total = Array.from(t.children).reduce((a, b) => a + (b.textContent || '').length, 0); ok(total <= 95, route + ': page tab names are short enough for one row at 1280 px', total + ' characters'); }
}
console.log(bad ? '\n' + bad + ' check(s) FAILED' : '\nall checks passed');
process.exit(bad ? 1 : 0);
