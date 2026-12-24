// Tests for the shielding design page: node tools/t_shielding.mjs   (about 20 s, one Monte Carlo run of 300 000 histories)
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/shielding.js'], quiet: true });
const mine = app.errors.filter(e => /shielding/.test(e.file));
if (mine.length) { console.log(mine); process.exit(1); }
const BL = app.BL, S = BL.shielding;
let bad = 0;
const near = (name, got, want, rel, abs) => {
  const tol = abs !== undefined ? abs : Math.abs(want) * rel, ok = Math.abs(got - want) <= tol;
  if (!ok) bad++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + ': ' + got + ' (expected ' + want + ')');
};
const is = (name, cond) => { if (!cond) bad++; console.log((cond ? 'ok   ' : 'FAIL ') + name); };

// --- the brief's hand-worked primary barrier: W = 500 Gy/wk, d = 6 m, U = 0.25, T = 1, P = 0.02 mSv/wk
const B1 = S.primaryB(0.02, 6, 500, 0.25, 1);
near('primary B (500 Gy/wk, 6 m, U 0.25, T 1, P 0.02 mSv)', B1, 5.76e-6, 1e-9);
near('number of tenth-value layers', S.ntvl(B1), 5.2396, 0, 1e-3);
near('thickness = TVL1 + (n-1) TVLe with 37 and 33 cm', S.thickness(S.ntvl(B1), 37, 33), 37 + (S.ntvl(B1) - 1) * 33, 1e-12);
near('...which is about 176.9 cm', S.thickness(S.ntvl(B1), 37, 33), 176.9, 0, 0.1);
near('thickness for n < 1 is proportional', S.thickness(0.5, 37, 33), 18.5, 1e-12);
near('transmission inverts thickness', S.transmission(S.thickness(3.7, 37, 33), 37, 33), Math.pow(10, -3.7), 1e-9);

// --- numbers worked in Elashmawy 2025 (10 MV, public waiting area): unshielded 2.04 Sv/wk, B = 9.83e-6, 5.0 TVLs, 1.95 m
const Bp = S.primaryB(0.02, 6.65, 360, 0.25, 1);
near('Elashmawy primary B', Bp, 9.83e-6, 0.005);
near('Elashmawy primary TVLs', S.ntvl(Bp), 5.0, 0, 0.01);
near('Elashmawy primary thickness 5.0 x 38.9 cm', S.thickness(S.ntvl(Bp), 38.9, 38.9), 194.5, 0, 1);
// leakage: 855 x 0.001 / 5.12^2 = 32.6 mSv/wk, B = 6.13e-4, 3.21 TVLs, 0.98 m with a 30.5 cm layer
const BLk = S.leakageB(0.02, 5.12, 855, 1, 1e-3);
near('Elashmawy leakage B', BLk, 6.13e-4, 0.005);
near('Elashmawy leakage thickness (10 MV, 30.5 cm)', S.thickness(S.ntvl(BLk), 30.5, 30.5), 97.9, 0, 0.5);
// scatter: 360 x 1 x 0.25 x 3.18e-3 x 1600/400 / 5.12^2 = 43.7 mSv/wk, B = 4.57e-4, 3.34 TVLs
const BS = S.scatterB(0.02, 1, 5.12, 3.18e-3, 1600, 400, 360, 0.25, 1);
near('Elashmawy scatter B', BS, 4.57e-4, 0.005);
near('Elashmawy scatter TVLs', S.ntvl(BS), 3.34, 0, 0.01);
near('Elashmawy scatter thickness (27.5 cm)', S.thickness(S.ntvl(BS), 27.5, 27.5), 92, 0, 0.5);

// --- the two-source rule
let c = S.combine(97.9, 92.0, 27.5);
near('two-source rule: within one TVL adds one HVL', c.t, 97.9 + 27.5 * Math.log10(2), 1e-9);
c = S.combine(120, 60, 30);
near('two-source rule: more than a TVL apart, the thicker alone', c.t, 120, 1e-12);
c = S.combine(100, 70, 30);
near('two-source rule: exactly one TVL apart still adds', c.t, 100 + 30 * Math.log10(2), 1e-9);
c = S.combine(80, 0, 30);
near('two-source rule: one source alone', c.t, 80, 1e-12);

// --- workload (IAEA handbook eq. 16.10: 50 patients, 3.3 Gy, 5 days, 52 weeks = 42 900 Gy/year)
near('handbook clinical workload per week', S.workload(50, 3.3, 5), 825, 1e-12);
near('handbook clinical workload per year', S.workload(50, 3.3, 5) * 52, 42900, 1e-12);
near('leakage workload with modulation', S.leakageWorkload(1000, 0.5, 5), 3000, 1e-12);
// --- HDR (handbook sect. 16.19, p. 607): 370 GBq, 111 µGy m²/(GBq h), 10 patients, 5 days, 10 min: 3.4e5 µGy m²/wk, that is 340 mGy m²/wk
const H = S.hdr({ activity: 370, gamma: 111, pts: 10, days: 5, minutes: 10, d: 4, P: 0.02, T: 1, tvl: NaN });
near('HDR workload, in mGy m² a week', H.W, 342, 0.005);
near('HDR: about three tenth-value layers at 4 m for 0.02 mSv a week', H.n, 3.03, 0.005);
near('HDR transmission P d^2 / W', H.B, 0.02 * 16 / H.W, 1e-12);
// --- laminate: 60 cm of concrete (38.9 cm layer) replaced by iron (10.5 cm layer) gives 16.2 cm
const need = 60 / 38.9;
near('laminate: iron for 60 cm of concrete', S.laminate(S.laminateN([{ t1: 38.9, te: 38.9, t: 100 }]) + need, { t1: 38.9, te: 38.9, t: 100 }, { te: 10.5 }).t, 16.2, 0, 0.1);
near('laminateN, concrete then steel', S.laminateN([{ t1: 37, te: 33, t: 70 }, { t1: 9.9, te: 9.7, t: 19.4 }]), 1 + 33 / 33 + 2, 1e-12);
// --- generic worksheet
near('generic B = P d^2 / (K U T)', S.generic({ P: 0.02, d: 3, K1: 100, U: 1, T: 1, tvl: NaN }).B, 0.02 * 9 / 100, 1e-12);
// --- geometry: a 40 cm field at 1 m, outer face 6 m from the isocentre, 0.3 m margins: 0.4 x 7 + 0.6
near('barrier width by similar triangles', S.barrierWidth(40, 1, 6, 0.3, false), 0.4 * 7 + 0.6, 1e-12);
near('scatter angle 90 degrees', S.scatterAngle(1, 0, 0, 1), 90, 0, 1e-9);

// --- the iterative design is self-consistent: at the returned thickness the dose equals the limit
const dp = S.designPrimary({ P: 0.02, W: 500, U: 0.25, T: 1, dIso: 5, x: 0.3, sad: 1, t1: 37, te: 33 });
near('designPrimary: dose at the required thickness equals P', S.primaryDose({ P: 0.02, W: 500, U: 0.25, T: 1, dIso: 5, x: 0.3, sad: 1, t1: 37, te: 33 }, dp.t), 0.02, 1e-6);
const so = { P: 0.02, W: 800, WL: 1500, T: 1, dIso: 4, x: 0.3, sad: 1, a: 2.77e-3, F: 1600, F0: 400, Us: 1, k1: 27.9, ke: 27.9, s1: 26.1, se: 26.1, leak: 1e-3 };
const ds = S.designSecondary(so);
const doseAt = S.secondaryDose(so, ds.t);
is('designSecondary: the two components are each at most P and the total is within the two-source margin', doseAt.leak <= 0.02 + 1e-9 && doseAt.scat <= 0.02 + 1e-9 && doseAt.total <= 0.02 * 1.0001);
// --- maze components with hand-made numbers: W = 1000, U .25, alpha 1e-3, A 4 m2, d_h 4, d_r 6
const mz = S.maze({ W: 1000, WL: 1500, sad: 1, leak: 1e-3, c1: { U: 0.25, dh: 4, alpha: 1e-3, A: 4, dr: 6 }, c2: { a: 3e-3, F: 1600, F0: 400, dp: 3, alpha: 1e-3, A: 4, dr: 6 }, c3: { dL: 4, alpha: 1e-3, A: 4, dr: 6 }, c4: { dL: 6, t: 1.1, t1: 27.9, te: 27.9 } });
near('maze wall-scatter component', mz.parts[0].mSv, 1e3 * 1000 * 0.25 * 1e-3 * 4 / (16 * 36), 1e-9);
near('maze through-wall component', mz.parts[3].mSv, 1e3 * 1500 * 1e-3 * Math.pow(10, -110 / 27.9) / 36, 1e-9);
near('neutron dose along the maze', S.neutron({ W: 1000, H0: 2, L: 10, tvd: 5, g: 0.5 }).Hdoor, 2000 * 0.01, 1e-9);

// --- the page: every preset opens, the tabs build, typing changes the result
const ids = (BL.PRESETS.shielding || []).map(p => p.id);
for (const want of ['primary', 'secondary', 'maze', 'neutron', 'hdr', 'survey', 'example']) is('preset ' + want + ' registered', ids.includes(want));
for (const id of ids) { app.visit('shielding-' + id); app.pump(2); is('page opens: #shielding-' + id, app.document.getElementById('view').childNodes.length > 0); }
app.visit('shielding-example'); app.pump(2);
is('plan drawing present', !!app.document.querySelector('svg'));
const rep0 = BL.shielding.report();
is('report names the primary barrier and the references', /BARRIER: West wall \(primary\)/.test(rep0) && /podgorsak|Podgorsak/.test(rep0) && /LIMITS:/.test(rep0));
app.input('#shield-pts', '60'); app.pump(2);
const rep1 = BL.shielding.report();
is('changing patients per day changes the report', rep0 !== rep1 && /60 x 3 Gy x 5/.test(rep1));
for (const t of ['plan', 'primary', 'secondary', 'maze', 'checks', 'survey', 'compare', 'rooms', 'report']) { app.click('#shield-tab-' + t); app.pump(2); is('tab builds: ' + t, app.document.getElementById('view').childNodes.length > 0); }
// survey: the reading peaks at the hidden gap
const m = S.surveyModel(7, 10, 2);
is('survey reading at the gap is far above background', S.surveyReading(m, m.at, 7) > 8 * S.surveyReading(m, (m.at + 5) % 10, 7));
app.visit('shielding-hdr'); app.pump(2);
is('HDR worksheet shows the workload', /3\.42e\+5|3\.4e\+5/.test(app.document.getElementById('view').textContent.replace(/\s/g, '')) || /342/.test(app.document.getElementById('view').textContent));

// --- the page on the common frame
const $ = q => app.document.querySelector(q), $$ = q => Array.from(app.document.querySelectorAll(q)), txt = q => (($(q) || {}).textContent || '').replace(/\s+/g, ' ').trim();
const attr = (q, a) => { const e = $(q); return (e && e.getAttribute(a)) || ''; }, has = (q, c) => { const e = $(q); return !!e && e.classList.contains(c); };
const PAGES = { plan: 'Plan', primary: 'Primary', secondary: 'Secondary', maze: 'Maze and door', checks: 'Dose rates', survey: 'Survey', mysurvey: 'My survey', compare: 'Monte Carlo', rooms: 'Other rooms', report: 'Report' };
const WALLS = { W: 'West wall', E: 'East wall', N: 'North wall', S: 'South wall', C: 'Roof' };
is('every set-up stands under the name of a page', (BL.PRESETS.shielding || []).every(p => Object.values(PAGES).includes(p.group)));
app.visit('shielding-example'); app.pump(4);
is('the page tabs stand in the head as real tabs with a panel', !!$('.wb-topics #shield-tab-plan') && attr('#shield-tab-plan', 'role') === 'tab' && attr('.wb-body', 'role') === 'tabpanel');
is('the stage is the dark one', has('#shield-stage', 'screen') && !has('#shield-stage', 'surface'));
is('the plan is a named picture that takes the focus and says its state', attr('#shield-plan', 'tabindex') === '0' && /to scale/.test(attr('#shield-plan', 'aria-label')) && /West wall 175 cm, meets its limit/.test(txt('#shield-plan-state')));
is('no letter of the plan is set under 12 px', $$('#shield-plan text').length > 10 && $$('#shield-plan text').every(t => +t.getAttribute('data-px') >= 12));
is('the five check boxes are named by row and column', Object.keys(WALLS).every(i => attr('#shield-' + i + '_prim', 'aria-label') === WALLS[i] + ', primary barrier'));
is('every box of the design table has a name', $$('#shield-table input').length === 30 && $$('#shield-table input').every(i => (i.getAttribute('aria-label') || '').length > 8));
const groups = $$('.wb-rail details').filter(x => x.classList.contains('ui-group'));
is('the dock opens with its first group open and the later ones closed', groups.length === 3 && groups[0].hasAttribute('open') && groups.slice(1).every(x => !x.hasAttribute('open')));
is('one lead tile, and it is the first', $$('.wb-strip .lead').length === 1 && has('.wb-strip .ui-tile', 'lead'));
is('every wall tile keeps its line of needed thickness and dose', Object.keys(WALLS).every(i => /needs [\d.]+ cm; [\d.]+ of [\d.]+ mSv\/wk/.test(txt('#shield-t-' + i))));
const tBox = $('#shield-W_t');
app.input('#shield-W_t', '1.2'); app.pump(2);
is('a thickness typed in the table stays in its box and the result beside it follows', !!tBox && $('#shield-W_t') === tBox && /exceeds limit/.test(txt('#shield-t-W')) && /exceeds limit/.test(txt('#shield-table')));
app.input('#shield-W_t', ''); app.pump(1);
if ($('#shield-plan')) app.fire('#shield-plan', 'keydown', { key: 'ArrowRight' });
app.pump(2);
is('an arrow key on the plan picks a wall and the words say it', /^North wall, secondary: needs/.test(txt('.wb-words')));
app.input('#shield-pts', '55'); app.pump(1);
const links = [], rep = globalThis.history.replaceState, pushed = [], psh = globalThis.history.pushState;
globalThis.history.replaceState = function (o, t, u) { if (u) links.push(String(u)); return rep.apply(this, arguments); };
globalThis.history.pushState = function (o, t, u) { pushed.push(String(u)); return psh.apply(this, arguments); };
for (const t of Object.keys(PAGES).slice(1).concat('plan')) {
  app.click('#shield-tab-' + t); app.pump(3);
  const at = String(links[links.length - 1]).replace(/^.*#/, '#');
  is('page ' + t + ' keeps the address of the set-up its values came from (' + at + '), fills its stage and keeps what was typed', at === '#shielding-example' && !!$('.wb-stage-body svg, .wb-stage-body canvas') && /55 x 3 Gy/.test(S.report()));
}
is('the page tabs made no new history entry', pushed.length === 0);
globalThis.history.replaceState = rep; globalThis.history.pushState = psh;
app.visit('shielding-primary'); app.pump(4);
is('the primary page has a curve and a prediction', !!$('#shield-curve canvas') && !!$('#shield-pred-primary-input') && !$('#shield-plan'));
app.visit('shielding-nucmed'); app.pump(3);
is('the nuclear medicine worksheet leads the strip, its group is open, the other rooms keep their results', /^Barrier/.test(txt('.wb-strip .lead')) && !!$('#shield-g-nucmed') && $('#shield-g-nucmed').hasAttribute('open') && !$('#shield-g-hdr').hasAttribute('open') && !!$('#shield-im-tp') && !!$('#shield-hdr-w'));

// Back to a set-up after another one: the values typed there, not the other set-up's
app.visit('shielding-example'); app.pump(3); app.input('#shield-pts', '61'); app.pump(2);
app.visit('shielding'); app.pump(3);
is('the page opened again without a set-up keeps what was typed', $('#shield-pts').value === '61');
app.visit('shielding-hdr'); app.pump(3);
const kindWas = app.BL.navKind; app.BL.navKind = () => 'back';
app.visit('shielding-example'); app.pump(3);
is('Back to the worked example keeps the number of patients typed there', $('#shield-pts').value === '61' && $('#shield-tab-plan').getAttribute('aria-selected') === 'true');
app.BL.navKind = kindWas;
app.visit('shielding-hdr'); app.pump(3); app.visit('shielding-example'); app.pump(3);
is('opened anew, the worked example has its own values again', $('#shield-pts').value === '40');

// --- the repair of 24 December: values and addresses
const kindNow = app.BL.navKind, nav = (route, kind) => { app.BL.navKind = () => kind || 'push'; app.visit(route); app.pump(3); app.BL.navKind = kindNow; };
const pts = () => $('#shield-pts').value, patients = () => +/([\d.]+) x [\d.]+ Gy/.exec(S.report())[1], tab = () => txt('#shield-tab [aria-selected="true"]'), addr = () => String(links2[links2.length - 1] || '').replace(/^.*#/, '#');
const links2 = []; globalThis.history.replaceState = function (o, t, u) { if (u) links2.push(String(u)); return rep.apply(this, arguments); };
nav('shielding'); app.click('#shield-tab-plan'); app.pump(1); app.input('#shield-pts', '63'); app.input('#shield-dW', '2.2'); app.pump(1);
app.click('#shield-tab-maze'); app.pump(2);
is('a page tab of an own design does not take the address of a set-up', addr() === '#shielding' && patients() === 63);
nav('shielding-hdr'); nav('shielding', 'back');
is('an own design comes back with its page after a set-up was opened', patients() === 63 && $('#shield-dW').value === '2.2' && tab() === 'Maze and door');
nav('shielding-primary'); nav('shielding-checks');
is('the address of a page shows the own design on that page', patients() === 63 && tab() === 'Dose rates');
nav('shielding-primary'); app.input('#shield-pts', '55'); app.pump(1);
nav('shielding-example'); app.input('#shield-pts', '62'); app.pump(1); app.click('#shield-tab-primary'); app.pump(2);
nav('about'); nav('shielding-example', 'back');
is('Back shows the last value typed under the worked example, on the page it was left on', patients() === 62 && tab() === 'Primary');
nav('shielding-hdr'); app.input('#shield-c_scans', '90'); app.input('#shield-room', 'ct'); app.pump(2);
is('a room without a set-up leaves the address and the switcher of the HDR set-up', addr() === '#shielding-rooms' && $('#shield-room').value === 'ct' && !/HDR/.test(app.document.title));
nav('about'); nav('shielding-rooms', 'back');
is('Back keeps the room picked and what was typed in it', $('#shield-room').value === 'ct' && $('#shield-c_scans').value === '90');
app.input('#shield-room', 'imaging'); app.pump(2);
is('a room with a set-up moves the address to it', addr() === '#shielding-imaging' && $('#shield-c_scans').value === '90');
nav('shielding', 'back'); is('the own design is still there after the rooms', patients() === 63);
// Escape in a number box
nav('shielding-example'); { const e = $('#shield-pts'); e.value = '80'; app.fire(e, 'input'); app.pump(1); const typed = patients(); app.fire(e, 'keydown', { key: 'Escape' }); app.pump(1);
  is('after Escape the box and the results agree', typed === 80 && e.value === '40' && patients() === 40); }

// --- the repair: what is said about the walls
const chipTxt = () => txt('.wb-statusline .chip') || txt('.wb-status .chip');
nav('shielding-example'); is('the chip of the worked example', /every limit is met/.test(chipTxt()));
app.input('#shield-N_a', ''); app.pump(1); is('a wall without a design: the chip does not say that every limit is met', /^1 wall has no design yet/.test(chipTxt()));
app.click('#shield-tab-checks'); app.pump(2); is('...nor that every point is below the criterion', !/every point/.test(chipTxt()));
const ring = i => { const e = $$('#shield-plan .poi').find(x => x.getAttribute('data-wall') === i); return e ? e.tagName.toLowerCase() + ' ' + (e.classList.contains('bad') ? 'bad' : e.classList.contains('good') ? 'good' : 'none') : 'missing'; };
nav('shielding-example'); app.click('#shield-tab-checks'); app.pump(3);
const D0 = S.report(), cells = $$('#shield-rate-table tbody tr').map(x => Array.from(x.children).map(c => c.textContent.trim()));
is('the rings follow the dose-rate criterion', cells.length === 5 && cells.every((c, i) => ring(['W', 'E', 'N', 'S', 'C'][i]) === (/above/.test(c[5]) ? 'rect bad' : 'circle good')) && cells.some(c => /above/.test(c[5])));
app.fire('#shield-plan', 'keydown', { key: 'ArrowRight' }); app.pump(3);
is('a wall picked on this page is described by its dose rate, as the words say it', txt('.wb-words').startsWith('North wall: ' + cells[2][4] + ' µSv/h with the beam on') && txt('#shield-plan-state').includes(txt('.wb-words')));
app.fire('#shield-plan', 'keydown', { key: 'ArrowRight' }); app.pump(1);
app.input('#shield-idrLim', ''); app.pump(3); is('without a criterion the rings say nothing', ['W', 'E', 'N', 'S', 'C'].every(i => ring(i) === 'circle none'));
{ const box = $('#shield-plan').parentNode; Object.defineProperty(box, 'clientWidth', { configurable: true, value: 2400 }); app.document.dispatchEvent(new CustomEvent('bl:stagebudget')); app.pump(3);
  const tags = $$('#shield-plan text').map(e => e.textContent); is('in a wide drawing the tag at each wall is its row of the rate table: beam on, then averaged', cells.every(c => tags.includes(c[4] + ' µSv/h beam on, ' + c[3] + ' averaged'))); }
nav('shielding-mysurvey'); { const s = S.surveySample(), col = i => ({ values: s.rows.map(x => x[i]) }); S.setSurvey(S.takeSurvey({ map: { point: col(0), reading: col(1), rate: col(2), cond: col(3) } })); app.pump(3); }
is('the rings follow the readings: north and south exceed', ring('N') === 'rect bad' && ring('S') === 'rect bad' && ring('W') === 'circle good');
app.fire('#shield-plan', 'keydown', { key: 'ArrowRight' }); app.pump(3);
is('a wall picked here is described by its reading', /^North wall: read .* exceeds the limit\.$/.test(txt('.wb-words')) && txt('#shield-plan-state').includes(txt('.wb-words')));
S.setSurvey([{ point: 'Corridor', reading: 3, rate: NaN, hours: NaN, cond: '' }]); app.pump(3); app.fire('#shield-plan', 'keydown', { key: 'ArrowLeft' }); app.pump(1);
is('a reading at no wall of the plan has not met a limit', /1 point not recognised/.test(chipTxt()) && !/all meet/.test(txt('#shield-sv2-meet')) && !/0\.00 times/.test(app.document.getElementById('view').textContent));

// --- the repair: the curve, the prediction, the run
const spec = () => globalThis.__curve;
{ const set = BL.Chart.prototype.set; BL.Chart.prototype.set = function (o) { if (o && /^Thickness/.test(o.label || '')) globalThis.__curve = o; return set.apply(this, arguments); };
  const line = n => spec().series.find(x => x.name === n), near1 = (l, x) => l.pts.reduce((a, q) => (Math.abs(Math.log(q[0] / x)) < Math.abs(Math.log(a[0] / x)) ? q : a));
  nav('shielding-secondary'); app.pump(2);
  const need = +/North wall[\s\S]*?Required thickness ([\d.]+) cm/.exec(S.report())[1], here = line('This design').pts[0], all = line('Thickness needed');
  near('the curve passes through the required thickness at the present workload', near1(all, here[0])[1], need, 0, 0.06);
  const far = all.pts[all.pts.length - 1], P = $('#shield-N_P').value, wall = { P: +P, W: far[0], WL: far[0] * 3, T: 1, dIso: 4.8, x: 0.3, sad: 1, a: 0.00277, F: 1600, F0: 400, Us: 1, k1: S.tables.leak('concrete', '6', 'iaea').t1, ke: S.tables.leak('concrete', '6', 'iaea').te, s1: S.tables.scat('concrete', '6').t1, se: S.tables.scat('concrete', '6').te };
  near('...and at thirty times the workload it is the design for that workload, leakage included', far[1], 100 * S.designSecondary(wall).t, 1e-9);
  nav('shielding-primary'); app.pump(2);
  const west = () => txt('#shield-t-W'), page = () => txt('#view');
  is('before the prediction the first primary wall shows no thickness anywhere on the page', /predict it first/.test(west()) && !/172\.5/.test(page()) && spec().label === 'Thickness the east wall needs' && $('#shield-lam').hidden);
  app.input('#shield-cv-wall', 'W'); app.pump(2); is('...nor when it is picked', !spec().series.length && !/172\.5/.test(page()) && !/1\.75/.test($('#shield-W_t').placeholder));
  app.input('#shield-pred-primary-input', '150'); app.click('#shield-pred-primary-lock'); app.pump(2);
  is('locked in, the thickness is shown', /needs 172\.5 cm/.test(west()) && /172\.5/.test(txt('.wb-words')) && $('#shield-pred-primary-skip').hidden && !$('#shield-lam').hidden);
  nav('shielding-example'); app.click('#shield-tab-primary'); app.pump(2); app.click('#shield-pred-primary-skip'); app.pump(2); is('the thickness can be had without a prediction', /needs 172\.5 cm/.test(west()) && spec().label === 'Thickness the west wall needs');
  // a wall that needs the same as the one asked for would give the answer away: on the plain page west and east are alike
  nav('shielding-hdr'); BL.store.set('shielding', null); BL.store.set('shielding-own', null); nav('shielding');
  const alike = ['W', 'E'].map(i => (/needs ([\d.]+) cm/.exec(txt('#shield-t-' + i)) || [])[1]);
  app.click('#shield-tab-primary'); app.pump(2);
  is('the plain page: west and east need the same, and neither number is on the page before the prediction', alike[0] === '169.3' && alike[1] === '169.3' && !/169\.3/.test(page()) && spec().label === 'Thickness the roof needs' && spec().series.length > 0);
  app.input('#shield-cv-wall', 'E'); app.pump(2); is('...nor when the east wall is picked, and the page says why', !/169\.3/.test(page()) && !spec().series.length && /^The east wall needs about the same as the west wall/.test(txt('.wb-words')) && spec().empty.length <= 40);
  app.input('#shield-pred-primary-input', '160'); app.click('#shield-pred-primary-lock'); app.pump(2); is('...and both are there after it', /needs 169\.3 cm/.test(west()) && /needs 169\.3 cm/.test(txt('#shield-t-E')));
  BL.Chart.prototype.set = set; }

// --- the mission: the stars are for the first value, given before the thickness was on a page
{ const M = 'shielding-predict-primary', guess = v => { app.input('#shield-pred-primary-input', String(v)); }, check = () => { app.click('#shield-pred-primary-check'); app.pump(1); };
  const stars = (go) => { BL.missions.stop(); BL.missions.reset(M); app.BL.navKind = () => 'push'; BL.missions.start(M, { go: false }); app.visit('shielding-' + BL.missions.get(M).preset); app.BL.navKind = kindNow; app.pump(3); app.fire('#view', 'keydown');
    const open = tab() === 'Primary' && !/172\.5/.test(txt('#view')); if (open) go(); const r = BL.missions.state(M).result, n = r ? r.stars : 0; BL.missions.stop(); return open ? n : 'the answer is on the first page'; };
  const got = { good: stars(() => { guess(170); check(); }), near: stars(() => { guess(140); app.click('#shield-pred-primary-lock'); check(); }), far: stars(() => { guess(60); check(); }),
    changed: stars(() => { guess(1); app.click('#shield-pred-primary-lock'); app.click('#shield-pred-primary-lock'); guess(172.5); check(); }), again: stars(() => { guess(60); check(); app.click('#shield-pred-primary-again'); guess(172.5); check(); }),
    asked: stars(() => { app.click('#shield-pred-primary-skip'); guess(172.5); check(); }), plan: stars(() => { app.click('#shield-tab-plan'); app.pump(2); app.click('#shield-tab-primary'); app.pump(2); guess(172.5); check(); }) };
  is('the mission gives three, two and one star for the first value ' + JSON.stringify(got), got.good === 3 && got.near === 2 && got.far === 1);
  is('...and one star for a number copied from the page: changed, predicted again, asked for, read on the plan', [got.changed, got.again, got.asked, got.plan].every(n => n === 1)); }

// --- Reset set-up: what the page tells the frame about its own boxes
{ let P = null; const wbWas = BL.ui.workbench; BL.ui.workbench = function (o) { P = o.presets; return wbWas.apply(this, arguments); };
  nav('shielding-example'); BL.ui.workbench = wbWas; const now = () => (P && P.state ? P.state() : NaN), was = now();
  is('the set-ups say that they put the page\'s own boxes back', !!P && P.restores === true && typeof was === 'string');
  app.click('#shield-tab-survey'); app.pump(2); app.click('#shield-sv-measure'); app.pump(1); app.click('#shield-tab-plan'); app.pump(2); is('another page or a reading is no change of the set-up', now() === was);
  app.input('#shield-N_x', '0.9'); app.pump(1); const typed = now(); app.input('#shield-N_x', '0.3'); app.pump(1); is('a number typed in the design table is one, and typed back it is none', typed !== was && now() === was); }
{ const bare = ['shield-tab-survey', 'shield-tab-compare'].filter(t => { app.click('#' + t); app.pump(2); const b = $('.wb-toolbar .btn.primary'); return !b || !b.querySelector('svg'); });
  is('the main button of a page has a picture: on a phone its word is folded away   ' + bare.join(', '), bare.length === 0); }
// --- one voice: the page's own sentence stays under the results and is said once after a change (the frame's "Result: ..." stood over it)
{ const said = [], say = BL.ui.announce; BL.ui.announce = t => { if (!/page loaded$/.test(t)) said.push(String(t)); }; let watched = false; const watch = BL.calmL2.watchResults; BL.calmL2.watchResults = function () { watched = true; return watch.apply(this, arguments); };
  const rest = () => new Promise(r => setTimeout(r, 1500));
  nav('shielding-example'); await rest(); const open = said.length; app.input('#shield-pts', '50'); app.pump(1); app.input('#shield-pts', '60'); app.pump(1); await rest();
  is('a change is said once, with the sentence that stands there; a page that opens is not   ' + JSON.stringify(said), open === 0 && said.length === 1 && said[0] === txt('.wb-words') && /^With \d/.test(said[0]) && !watched);
  said.length = 0; app.fire('#shield-plan', 'keydown', { key: 'ArrowRight' }); await rest(); is('a wall that is picked is said once   ' + JSON.stringify(said), said.length === 1);
  BL.ui.announce = say; BL.calmL2.watchResults = watch; }
nav('shielding-hdr'); is('the iridium-192 room: the constant in microgray, the week in milligray', /µGy m²/.test($('#shield-h_gam').closest('.field, label, div').parentNode.textContent) && $('#shield-h_gam').value === '111' && /34[12]/.test(txt('#shield-hdr-w')) && /mGy m²/.test(txt('#shield-hdr-w')));
nav('shielding-compare'); app.input('#shield-mc_n', '20000'); app.click('#shield-mc-run'); app.pump(1);
await app.until(() => txt('#shield-mc-run') === 'Run', 60000); app.pump(2);
{ const w = S.mcTransmission('steel', 'mv6', 10, 20000, 5);
  is('a run on the page gives the numbers of the blocking run with the same seed, and names its slab', /^10 cm of steel, Monte Carlo after/.test(txt('.wb-words')) && txt('.wb-words').replace(/[^\d.%]/g, '').includes(BL.fmt.sig(w.share * 100, 3) + '%' + BL.fmt.sig(w.share * 100 * w.rel, 2))); }
{ let n = 0; const run = BL.B.run; BL.B.run = function () { n++; return run.apply(this, arguments); };
  const said = [], say = BL.ui.announce; BL.ui.announce = t => { said.push(String(t)); };
  const quiet = () => { n = 0; app.pump(6); return n === 0; }, start = () => { app.click('#shield-mc-run'); app.pump(3); const on = n > 0 && txt('#shield-mc-run') === 'Stop'; return on; };
  app.input('#shield-mc_n', '3000000'); const a = start(); app.click('#shield-mc-run'); is('Stop ends the run and says so', a && quiet() && said.some(t => /^Stopped\. 10 cm of steel/.test(t)));
  const b = start(); app.input('#shield-mc_t', '20'); app.pump(1); is('another slab ends the run and the page says so', b && quiet() && txt('#shield-mc-run') === 'Run' && /another slab/.test(txt('.wb-statusline')) && /press Run/.test(txt('#shield-mc-b')) && /slab was changed/.test(said[said.length - 1]));
  const c2 = start(); app.click('#shield-tab-plan'); is('leaving the page tab ends the run', c2 && quiet());
  BL.B.run = run; BL.ui.announce = say; }

// --- the repair: the plan and its lifetime
nav('shielding-hdr'); app.input('#shield-h_d', '9'); app.pump(3);
is('a ring larger than the bunker still fits the drawing', $$('#shield-plan .ring').length === 1 && $$('#shield-plan .ring').every(e => +e.getAttribute('cx') - e.getAttribute('r') >= 0 && +e.getAttribute('cx') + +e.getAttribute('r') <= 900 && +e.getAttribute('cy') - e.getAttribute('r') >= 0));
nav('shielding-survey'); await new Promise(r => setTimeout(r, 400)); { const said = [], say = BL.ui.announce; BL.ui.announce = t => { said.push(String(t)); };
  app.fire('#shield-plan', 'keydown', { key: 'ArrowRight' }); app.fire('#shield-plan', 'keydown', { key: 'ArrowRight' }); const during = said.length; await new Promise(r => setTimeout(r, 500));
  is('the meter says its reading and place once it rests', during === 0 && said.length === 1 && /µSv\/h at [\d.]+ m\.$/.test(said[0]));
  app.click('#shield-sv-measure'); app.click('#shield-sv-clear'); is('clearing the readings is said', said[said.length - 1] === 'Readings cleared.'); BL.ui.announce = say; }
{ let on = 0; const theme = BL.onTheme; BL.onTheme = f => { on++; const off = theme(f); let gone = false; return () => { if (!gone) { gone = true; on--; } return off && off(); }; };
  nav('shielding-example'); const round = () => { for (const t of ['primary', 'maze', 'checks', 'rooms', 'plan']) { app.click('#shield-tab-' + t); app.pump(2); } }; round(); const one = on; for (let i = 0; i < 9; i++) round();
  is('fifty changes of page leave no drawing behind (' + one + ' theme listeners, then ' + on + ')', on === one); BL.onTheme = theme; }
globalThis.history.replaceState = rep;

// --- Monte Carlo against the program's own reference: steel, 10 cm, 6 MV, 9.851 % +- 0.028 % (eight seeds of 300 000
// histories, validation/runs/2026-12-14/after_coh/steel_mc_ref.txt, node tools/steel_mc_ref.mjs). Before the
// coherent-scattering change of 14 December 2026 the reference was 9.671 % +- 0.31 % (relative); with coherent booked as
// absorption the same eight seeds give 9.707 % +- 0.013 %, so the +1.5 % shift is coherent photons that now go on
// through the steel. The gate (3 combined standard uncertainties) is unchanged.
const t0 = Date.now();
const r = S.mcTransmission('steel', 'mv6', 10, 300000, 5);
const ref = 0.09851, tol = 3 * Math.hypot(r.rel, 0.0028) * ref;
near('Monte Carlo 6 MV steel 10 cm (' + (100 * r.share).toFixed(3) + ' % +- ' + (100 * r.rel).toFixed(2) + ' %, ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s)', r.share, ref, 0, tol);
const tv = S.transmission(10, 9.9, 9.7);
near('tenth-value layer estimate for the same slab (9.9 cm first layer)', tv, 0.1 * Math.pow(10, -(10 - 9.9) / 9.7), 1e-9);

// --- the repair, last because a second copy of the program takes the page: the browser reads the page again on one set-up, then Back to another: nothing is kept in memory, so that set-up as it is
{
  const page2 = boot({ mods: ['mods/shielding.js'], quiet: true, bank: false }), B2 = page2.BL, get = performance.getEntriesByType;
  const v = k => page2.document.querySelector('#shield-' + k).value, go2 = (route, kind) => { B2.navKind = () => kind; page2.visit(route); page2.pump(3); };
  B2.store.set('shielding', Object.assign(JSON.parse(JSON.stringify(BL.store.get('shielding'))), { from: 'hdr', tab: 'rooms', room: 'hdr', set: 'ncrp', dpp: 2, dW: 4, h_pts: '7' }));
  performance.getEntriesByType = t => (t === 'navigation' ? [{ type: 'reload' }] : get.call(performance, t));
  go2('shielding-hdr', 'load'); is('a reload keeps what was typed', v('h_pts') === '7');
  go2('shielding-example', 'back'); is('Back after a reload shows the numbers of the set-up it names', v('pts') === '40' && v('dW') === '5.35' && v('set') === 'iaea');
  go2('shielding-hdr', 'back'); is('what was typed after the reload is kept for Back as well', v('h_pts') === '7');
  performance.getEntriesByType = get;
}

// ---- layers: every energy, material and set has a published value with its source
{
  const tb = S.tables, name = (m, e, k) => m + ' ' + e + ' ' + (k || 'no set');
  // IAEA SRS-47 (2006), Table 4, page 45, in mm, typed in from the page image; energies in the order of the table: Co-60, 4, 6, 10, 15, 18, 20, 24 MV
  const T4 = { concrete: ['218 290 343 389 432 445 457 470', '218 254 279 305 330 330 343 356'], steel: ['71 91 98 105 108 111 111 107', '69 79 80 85 87 87 88 89'], lead: ['41 53 55 56 57 56 55 52', '40 47 45 46 47 47 49 51'] };
  const row = (part, m, k) => tb.energies.map(e => (t => t && t.t1 === t.te && /Table 4/.test(t.src) ? Math.round(10 * t.t1) : '-')(tb[part](m, e, k))).join(' ');
  for (const m of tb.materials) is('IAEA set, ' + m + ': the 16 layers of SRS-47, Table 4', row('tvl', m, 'iaea') === T4[m][0] && row('leak', m, 'iaea') === T4[m][1]);
  // NCRP 151 primary layers (mm), first/equilibrium, 4 to 25 MV (the last for 24): Martin 2008, page 59
  const P59 = { concrete: '350/300 370/330 410/370 440/410 450/430 460/440 490/460', steel: '99/99 100/100 110/110 110/110 110/110 110/110 110/110', lead: '57/57 57/57 57/57 57/57 57/57 57/57 57/57' };
  for (const m of tb.materials) is('NCRP set, ' + m + ': the primary layers of NCRP 151', tb.energies.slice(1).map(e => (t => Math.round(10 * t.t1) + '/' + Math.round(10 * t.te))(tb.tvl(m, e, 'ncrp'))).join(' ') === P59[m]);
  is('patient scatter in concrete at 30 degrees: SRS-47, Table 11', tb.energies.map(e => Math.round(10 * tb.scat('concrete', e).t1)).join(' ') === '213 248 261 275 285 288 290 293');
  // leakage, first and equilibrium: Biggs 2014 (4 to 20 MV) and Martin 2008, page 74 (25 MV, used for 24)
  const NCRP = { 4: [33, 28], 6: [34, 29], 10: [35, 31], 15: [36, 33], 18: [36, 34], 20: [36, 34], 24: [37, 35] };
  is('leakage in concrete, NCRP pairs as printed', Object.keys(NCRP).every(e => { const t = tb.leak('concrete', e, 'ncrp'); return t && t.t1 === NCRP[e][0] && t.te === NCRP[e][1] && t.src; }));
  is('leakage in concrete at 18 MV without a set: the published value, with its source', (t => !!t && t.t1 === 33 && t.te === 33 && /No\. 47/.test(t.src))(tb.leak('concrete', '18')));
  const empty = [];
  for (const m of tb.materials) for (const e of tb.energies) for (const k of [undefined, 'iaea', 'ncrp']) {
    const t = tb.leak(m, e, k), p = tb.tvl(m, e, k);
    if (![t, p].every(q => q && q.t1 > 0 && q.te > 0 && q.src)) empty.push(name(m, e, k));
  }
  is('no gap: primary and leakage layers for every energy, material and set' + (empty.length ? ': ' + empty.join(', ') : ''), !empty.length);
  // the page itself: each energy with each set and material shows whole numbers for the secondary walls
  app.visit('shielding-secondary'); app.pump(3); const wrong = [];
  for (const m of tb.materials) for (const k of ['iaea', 'ncrp']) for (const e of tb.energies) {
    for (const q of [['mat', m], ['set', k], ['energy', e]]) app.input('#shield-' + q[0], q[1]);
    app.pump(2); const w = txt('#shield-sec-table'), says = $('#shield-sec').textContent;
    if (/NaN|undefined|Infinity|null/.test(txt('#view')) || !/\d\.\d/.test(w) || /no leakage|not read/i.test(says)) wrong.push(name(m, e, k));
  }
  is('the secondary page is whole for every energy, material and set' + (wrong.length ? ': ' + wrong.join(', ') : ''), !wrong.length);
}

console.log(bad ? 'FAILED: ' + bad + ' check(s)' : 'all checks passed');
process.exit(bad ? 1 : 0);
