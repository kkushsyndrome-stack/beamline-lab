// Wave 1, owner D (beams and delivery). node tools/t_w1_beams.mjs
// 1 one gamma routine on the MLC and QA pages; 2 the named-machine statement on the tank and beam-model pages;
// 3 the tank never scans on entry and missions count only a scan the trainee started after starting the mission;
// 4 the lesson's worked examples re-derived from the beam model; 5 the few-fraction margin is stated as an approximation.
import { boot } from './dom.mjs';
let bad = 0;
const check = (c, msg, extra) => { if (!c) bad++; console.log((c ? 'PASS  ' : 'FAIL  ') + msg + (extra !== undefined ? '   ' + extra : '')); };
const f = (x, d = 3) => Number(x).toFixed(d);

// ---------- 1. gamma: the MLC page and the QA page give the same numbers, equal to a brute-force search ----------
{
  const app = boot({ mods: ['mods/a_beams.js', 'mods/qa.js', 'mods/mlc.js'], quiet: true });
  if (app.errors.length) { console.log(app.errors); process.exit(1); }
  const BL = app.BL, M = BL.mlc, Q = BL.qa;
  // a 10 cm square field with a 3 mm penumbra on a 1 mm grid (a smooth plane, plateau 100)
  const n = 100, px = 1, org = -(n - 1) * px / 2, erf = BL.mlc.erf || (x => { const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x < 0 ? -y : y; });
  const edge = u => 0.5 * (erf((u + 25) / (3 * Math.SQRT2)) - erf((u - 25) / (3 * Math.SQRT2)));
  const plane = (shift, scale) => { const v = new Float64Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) v[j * n + i] = 100 * scale * edge(org + i * px - shift) * edge(org + j * px); return v; };
  // brute force: the smallest combined distance over a 0.02 mm search, from the bilinear surface of the evaluated plane
  const brute = (R, E, dd, dta) => {
    const mx = Math.max(...R), cut = 0.1 * mx, Dn = dd / 100 * mx, st = 0.02, rr = 2 * dta;
    const samp = (x, y) => { const fx = Math.min(n - 1, Math.max(0, x)), fy = Math.min(n - 1, Math.max(0, y)), x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(n - 1, x0 + 1), y1 = Math.min(n - 1, y0 + 1), tx = fx - x0, ty = fy - y0; return (E[y0 * n + x0] * (1 - tx) + E[y0 * n + x1] * tx) * (1 - ty) + (E[y1 * n + x0] * (1 - tx) + E[y1 * n + x1] * tx) * ty; };
    let np = 0, ne = 0, mxg = 0, sg = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const r = R[j * n + i]; if (r < cut) continue;
      let best = Math.pow((E[j * n + i] - r) / Dn, 2);
      if (best > 0) for (let dy = -rr; dy <= rr + 1e-9; dy += st) for (let dx = -rr; dx <= rr + 1e-9; dx += st) { const d2 = (dx * dx + dy * dy) / (dta * dta); if (d2 >= best) continue; const v = d2 + Math.pow((samp(i + dx / px, j + dy / px) - r) / Dn, 2); if (v < best) best = v; }
      const g = Math.min(2, Math.sqrt(best)); ne++; if (g <= 1 + 1e-6) np++; mxg = Math.max(mxg, g); sg += g;
    }
    return { pass: np / ne, max: mxg, mean: sg / ne, n: ne };
  };
  const G = { nx: n, ny: n, dx: px / 10, dy: px / 10 };   // the MLC page works in cm
  const R = plane(0, 1);
  const cases = [['shift 1.5 mm', plane(1.5, 1)], ['uniform scale 1.025', plane(0, 1.025)], ['shift 3 mm', plane(3, 1)]];
  // pure shift of s mm: gamma cannot exceed s / 3 mm in the distance term, so the largest gamma is about s / 3 (the review's 0.496 and 1.174 are of this kind)
  for (const [name, E] of cases) {
    const mlc = M.gamma2D(R, E, G, { dta: 0.3, dpct: 3 });
    const qa = Q.gamma2d({ w: n, h: n, px: px, data: R }, { w: n, h: n, px: px, data: E }, { dd: 3, dta: 3 });
    const bf = brute(R, E, 3, 3);
    check(mlc.pass === qa.pass && mlc.max === qa.max && Math.abs(mlc.mean - qa.mean) < 1e-9 && mlc.n === qa.n, 'gamma, ' + name + ': MLC page and QA page give the same pass rate, largest and mean gamma', 'pass ' + f(100 * mlc.pass, 2) + ' %, max ' + f(mlc.max) + ', mean ' + f(mlc.mean));
    check(Math.abs(mlc.max - bf.max) < 0.01 && Math.abs(mlc.mean - bf.mean) < 0.005 && Math.abs(mlc.pass - bf.pass) < 0.002, 'gamma, ' + name + ': equal to a 0.02 mm brute-force search', 'brute: pass ' + f(100 * bf.pass, 2) + ' %, max ' + f(bf.max) + ', mean ' + f(bf.mean));
  }
  // the old shortcut returned the dose-difference gamma at zero distance: a pure 1.5 mm shift then reported a largest gamma of about 1
  const s15 = M.gamma2D(R, cases[0][1], G, { dta: 0.3, dpct: 3 });
  check(s15.max < 0.62 && s15.max > 0.4, 'gamma, shift 1.5 mm: the largest gamma is near 1.5 / 3 = 0.5, not near 1', f(s15.max));
  // unequal pixels (the verification page uses leaf-width rows) still go through the exact routine
  const G2 = { nx: n, ny: n, dx: 0.1, dy: 0.05 }, a = M.gamma2D(R, cases[0][1], G2, { dta: 0.3, dpct: 3 });
  check(a.pass <= 1 && a.max >= 0 && isFinite(a.mean), 'gamma: pixels of unequal width and height are handled', 'max ' + f(a.max));
  // the fallback search (no qa.js) with no zero-distance shortcut is within a pixel of the exact value
  const fb = M.gamma2Dsearch(R, cases[0][1], G, { dta: 0.3, dpct: 3, sub: 10 });
  check(Math.abs(fb.max - s15.max) < 0.08 && Math.abs(fb.mean - s15.mean) < 0.08, 'gamma: the search used when qa.js is absent also reports minima, not the zero-distance value', 'max ' + f(fb.max) + ', mean ' + f(fb.mean));
  check(M.gammaText(2, 2) === '2 or more' && M.gammaText(0.5, 2) === '0.50', 'gamma: a value at the cap reads "2 or more"');
  // loaded alone, the MLC page still works
  const solo = boot({ mods: ['mods/a_beams.js', 'mods/mlc.js'], quiet: true });
  const sm = solo.BL.mlc.gamma2D(R, cases[0][1], G, { dta: 0.3, dpct: 3 });
  check(!solo.BL.qa && sm.n > 0 && isFinite(sm.max), 'gamma: the MLC page works when qa.js is not loaded', 'max ' + f(sm.max));
}

// ---------- 2. the named-machine statement ----------
{
  const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/tank.js', 'mods/beamview.js'], quiet: true });
  if (app.errors.length) { console.log(app.errors); process.exit(1); }
  const BL = app.BL, named = BL.beams.list().filter(m => /TrueBeam|Halcyon|Versa|Unity|Clinac/.test(m.name));
  check(named.length >= 3, 'the beam list names machines', named.map(m => m.name).slice(0, 3).join('; '));
  // the one line beside the picker: present, visible, says "not affiliated", and links to the full statement on the About page
  for (const [route, id] of [['tank', 'tank-notice'], ['beams', 'beams-notice']]) {
    app.visit(route);
    const el = app.$('#' + id), txt = app.text('#' + id + '-text'), link = el && el.querySelector('a');
    const sel = route === 'tank' ? app.$('#tank-beam') : app.$('#beams-models');   // the machine pickers
    check(!!el && el.tagName !== 'DETAILS' && !el.hidden && /endorsed/.test(txt) && /not the manufacturer/.test(txt) && /not affiliated/.test(txt) && txt.length < 120, route + ' page: the one-line statement (not the manufacturer data, not affiliated or endorsed) is present and visible, not folded', (txt || '').slice(0, 90));
    check(!!link && link.getAttribute('href') === '#about' && /About these data/.test(link.textContent), route + ' page: the line links to the full statement on the About page');
    // on both pages the line stands at the foot of the dock that holds the picker (wb.notice): in sight whichever group is open
    const at = '.wb-rail', foot = !!el && !!el.closest('.wb-notice-slot') && !el.closest('details, .ui-group-body[hidden]');
    check(foot && !!sel && !!sel.closest(at) && sel.closest(at) === el.closest(at), route + ' page: the line sits in the same dock as the machine picker', sel ? sel.id : 'no picker found');
  }
}
{
  // the About page holds the full statement
  const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/about.js'], quiet: true });
  if (app.errors.length) { console.log(app.errors); process.exit(1); }
  const BL = app.BL;
  app.visit('about');
  const sec = app.$('#about-machines'), txt = app.text('#about-machines-text');
  check(!!sec && txt === BL.machines.notice && /not affiliated with or endorsed by/i.test(txt) && /not the manufacturers’ data/i.test(txt), 'the About page holds the full statement of the named-machine notice', txt.slice(0, 70));
}

// ---------- 3. the tank: no scan on entry; missions count only the trainee's own scan after the start ----------
{
  const app = boot({ mods: ['mods/a_beams.js', 'mods/tank.js'], quiet: true });
  if (app.errors.length) { console.log(app.errors); process.exit(1); }
  const BL = app.BL, S = BL.tank.state, run = async () => { app.click('#tank-run'); return app.until(() => S.done, 40000); };
  const mstate = id => BL.missions.state(id);
  for (const p of BL.PRESETS.tank) {
    app.visit('tank-' + p.id);
    check(!S.running && !S.done && !S.last && S.log.length === 0 && /Press Run scan/.test(app.text('#tank-probe')), 'preset ' + p.id + ': entering runs no scan and says what to press', app.text('#tank-probe').slice(0, 60));
  }
  // a mission started from the page does not credit anything until the trainee presses Run scan
  for (const [id, preset] of [['tank-dmax', 'pdd6'], ['tank-small', 'small'], ['tank-electron', 'electrons'], ['tank-fault', 'fault']]) {
    BL.missions.start(id, { go: false }); app.visit('tank-' + preset);
    check(!mstate(id).done && mstate(id).progress === 0, id + ': starting the mission and opening its page awards nothing', 'stars ' + mstate(id).stars);
  }
  // dmax
  BL.missions.start('tank-dmax', { go: false }); app.visit('tank-pdd6');
  check(await run() && mstate('tank-dmax').done, 'tank-dmax: credited after the trainee’s own scan', 'stars ' + mstate('tank-dmax').stars);
  // a scan made before the mission started does not count, nor does one from an earlier run of the same mission
  BL.missions.stop(); app.visit('tank-pdd6'); await run();
  BL.missions.start('tank-dmax', { go: false });
  check(!mstate('tank-dmax').result, 'tank-dmax: replaying the mission clears the earlier result');
  S.last && app.click('#tank-run'); await app.until(() => S.done, 40000);
  check(!!mstate('tank-dmax').result, 'tank-dmax: a new scan after the restart counts');
  // electron: a scan made with no mission active, then the mission started and Convert toggled, gives nothing
  BL.missions.stop(); app.visit('tank-electrons'); await run();
  BL.missions.start('tank-electron', { go: false });
  app.click('#tank-convert');
  check(!mstate('tank-electron').done, 'tank-electron: switching on Convert after a scan made before the mission gives nothing');
  app.click('#tank-run'); await app.until(() => S.done, 40000);
  check(mstate('tank-electron').done, 'tank-electron: credited after a scan started after the mission', 'stars ' + mstate('tank-electron').stars);
  // small field: one scan with each kind of detector, both after the start
  BL.missions.stop(); app.visit('tank-small'); await run();   // a large-chamber scan made first, outside the mission
  BL.missions.start('tank-small', { go: false });
  app.input('#tank-det', 'diode'); await run();
  check(!mstate('tank-small').done, 'tank-small: one scan after the start plus one before it is not enough');
  app.input('#tank-det', 'farmer'); await run();
  check(mstate('tank-small').done, 'tank-small: credited after a scan with each kind of detector, both after the start', 'stars ' + mstate('tank-small').stars);
  // fault: the right name without a scan is not credited
  BL.missions.start('tank-fault', { go: false }); app.visit('tank-fault');
  app.input('#tank-fault-dx', S.fault.id); app.click('#tank-fault-check');
  check(!mstate('tank-fault').done, 'tank-fault: the right diagnosis with no scan earns nothing');
  await run(); app.click('#tank-fault-check');
  check(mstate('tank-fault').done, 'tank-fault: credited once the trainee has scanned', 'stars ' + mstate('tank-fault').stars);
  // the wording on the effective point
  const m = BL.tank.missions.find(x => x.id === 'tank-dmax');
  check(!/half a radius/i.test(m.learn) && /0\.6/.test(m.learn), 'tank-dmax: the text gives 0.6 of the radius for photons, not half a radius');
}

// ---------- 4. the lesson's worked examples, re-derived from the beam model and from the quoted textbook values ----------
{
  const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/mucalc.js'], content: 'all', quiet: true });
  const BL = app.BL, m = BL.beams.get('x6'), dm = m.cal.depth;
  const mod = BL.MODULES.find(x => x.id === 'photonbeams') || BL.MODULES.find(x => (x.lesson || []).some(s => /Mayneord/.test(s[0])));
  const text = mod ? mod.lesson.map(s => s[1]).join(' ').replace(/<[^>]+>/g, '') : '';
  check(!!mod && /Mayneord/.test(text), 'the lesson is found', mod && mod.id);
  const has = s => text.indexOf(s) >= 0;
  const F = (f1, f2, d1, d) => Math.pow((f2 + d1) / (f2 + d), 2) / Math.pow((f1 + d1) / (f1 + d), 2);
  // textbook values
  const tf = F(100, 120, 1.5, 10), tmu = 180 / (1.028 * 0.764 * Math.pow(101.5 / 106.5, 2) * 0.70 * 0.97), ttmr = 0.670 * Math.pow(110 / 101.5, 2) / 1.004;
  check(has('F = 1.0259') && Math.abs(tf - 1.0259) < 5e-5 && has('68.7%') && Math.abs(67.0 * tf - 68.7) < 0.05, 'textbook Mayneord example re-derived', 'F ' + f(tf, 4) + ', PDD ' + f(67 * tf, 2));
  check(has('MU = 180 / 0.4844 = 372') && Math.round(tmu) === 372, 'textbook MU example re-derived', f(tmu, 2) + ' MU');
  check(has('= 0.784') && Math.abs(ttmr - 0.784) < 0.0005, 'textbook TMR example re-derived', f(ttmr, 4));
  check(/textbook values/.test(text), 'the textbook values are labelled as textbook values');
  // the model's values beside them
  const p100 = m.pdd(10, 10, 100), p120 = m.pdd(10, 10, 120), mf = F(100, 120, dm, 10);
  check(has('PDD of 66.0%'), 'model: PDD(10) is quoted as 66.0 %', f(p100, 2));
  check(Math.abs(p100 - 66.0) < 0.05 && Math.abs(dm - 1.41) < 0.005 && has('dm = 1.41 cm'), 'model Mayneord inputs agree with the lesson', 'PDD ' + f(p100, 2) + ', dm ' + f(dm, 3));
  check(has('F = 1.0262') && Math.abs(mf - 1.0262) < 5e-5 && has('PDD of 67.7%') && Math.abs(p100 * mf - 67.7) < 0.05 && has('SSD 120 cm is 67.6%') && Math.abs(p120 - 67.6) < 0.05, 'model Mayneord example re-derived', 'F ' + f(mf, 4) + ', Mayneord ' + f(p100 * mf, 2) + ', model at 120 cm ' + f(p120, 2));
  // the MU page's own calculation (muPhoton) for the same set-up, with the wedge and tray factors of the lesson
  const pg = BL.mucalc.muPhoton({ model: 'x6', tech: 'SSD', D: 180, d: 8, ssd: 105, fx: 14, fy: 14 }), fac = k => pg.factors.find(x => x.sym === k).val;
  const isf = Math.pow((100 + dm) / (105 + dm), 2), dpm = pg.rate * 0.70 * 0.97, mu = 180 / dpm;
  check(Math.abs(fac('Sc') - 1.0153) < 5e-5 && Math.abs(fac('Sp') - 1.0040) < 5e-5 && Math.abs(fac('Sc') * fac('Sp') - 1.0194) < 5e-5 && has('Sc = 1.0153') && has('Sp = 1.0040') && has('Scp = 1.0194'), 'MU page factors Sc and Sp are quoted in the lesson', 'Sc ' + f(fac('Sc'), 4) + ', Sp ' + f(fac('Sp'), 4));
  check(Math.abs(m.pdd(8, 14, 105) - 75.5) < 0.05 && has('PDD 75.5%') && has('inverse-square factor is 0.9082') && Math.abs(isf - 0.9082) < 5e-5 && Math.abs(fac('ISF') - isf) < 5e-5 && has('0.4746 cGy') && Math.abs(dpm - 0.4746) < 5e-5 && has('MU = 379') && Math.round(mu) === 379, 'model MU example equals the MU page', f(dpm, 4) + ' cGy/MU, ' + f(mu, 2) + ' MU');
  check(has('about 2% more') && Math.abs(100 * (mu / 372 - 1) - 2) < 0.1 && has('would give 378') && Math.round(180 / (m.scp(14) * m.pdd(8, 14, 105) / 100 * isf * 0.70 * 0.97)) === 378, 'the lesson gives the difference from the textbook MU and from the surface-field Scp', f(100 * (mu / 372 - 1), 2) + ' %');
  const tmr = p100 / 100 * Math.pow((100 + 10) / (100 + dm), 2) / (m.sp(11) / m.sp(10));
  check(has('Sp = 1.0013'),'model TMR: the 11 against 10 cm scatter ratio is quoted', f(m.sp(11) / m.sp(10), 4));
  check(has('TMR = 0.775') && Math.abs(tmr - 0.775) < 0.0005, 'model TMR example re-derived', f(tmr, 4));
}

// ---------- 5. the few-fraction margin ----------
{
  const app = boot({ mods: ['mods/a_beams.js', 'mods/motion.js'], quiet: true });
  if (app.errors.length) { console.log(app.errors); process.exit(1); }
  const BL = app.BL, Mo = BL.motion;
  const sim = N => { const pop = Mo.population({ P: 2000, N: N, Sigma: 2.5, sigma: 3, seed: 11 }), co = { R: 20, sigp: 3 }; return { sim: Mo.marginFor(pop, co, 0.9), rc: Mo.recipe(2.5, 3, 3, { N: N }).fewFractions }; };
  const one = sim(1), five = sim(5);
  check(one.rc > one.sim + 0.5, 'at one fraction the recipe is above the simulated margin (the recipe is larger than the simulation only at one or two fractions)', 'recipe ' + f(one.rc, 1) + ' mm, simulated ' + f(one.sim, 1) + ' mm');
  check(Math.abs(five.rc - five.sim) < Math.abs(one.rc - one.sim), 'at five fractions it is closer', 'recipe ' + f(five.rc, 1) + ' mm, simulated ' + f(five.sim, 1) + ' mm');
  app.visit('motion-population'); app.input('#mo-pN', '1');
  const note = app.text('#mo-few-note');
  check(/approximation/.test(note) && /only at one or two fractions/.test(note) && !/errs on the safe side/.test(note) && /simulated margin by [+−]\d/.test(note), 'the population page says what the formula approximates and by how much it differs', note.slice(note.indexOf('for these'), note.indexOf('for these') + 70));
}

console.log(bad ? bad + ' check(s) failed' : 'all checks passed');
process.exit(bad ? 1 : 0);
