// Wave 1 fix pass, round 2 (review of the fixes, W1F-02 and W1F-03): two missions that gave credit by a side route.   node tools/t_w1_missions2.mjs
//   Every action is made through the page's own controls, after "start the mission", on a first-run program each time.
//   imaging-pve-outline (the goal is the 12 mm sphere at the starting resolution and contrast, with the threshold or the background option moved):
//     only the lesion size changed (several sizes): nothing is credited; sizes looked at before Start, then Start and one size change: nothing;
//     only the resolution or only the contrast changed: nothing; the real route earns one, two and three stars.
//   nm-spect-tradeoff: only the number of angles changed (the values that gave a star in the review): no star; the real route earns each of three stars.
//   Each check fails when the thing it checks is wrong: a credit found after a side action fails the run with what was credited.
import { boot } from './dom.mjs';
const app = boot({ mods: 'all', content: 'all', quiet: true }), BL = app.BL, M = BL.missions;
let fails = 0, n = 0;
const ok = (name, cond, info) => { n++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (info !== undefined ? '  [' + info + ']' : '')); if (!cond) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function settle(real) { for (let i = 0; i < 12; i++) { app.pump(10, 16); await sleep(2); } await sleep(real || 150); app.pump(10, 16); }
function firstRun() { try { app.visit('home'); M.stop(); BL.store.reset(); M.reset(); BL.setRole(undefined, true); app.visit('home'); } catch (e) { /* nothing saved */ } }
const credit = id => { const s = M.state(id), t = s.steps.map((v, i) => (v ? i + 1 : 0)).filter(Boolean); return JSON.stringify({ done: s.done, stars: s.stars, result: s.result && s.result.stars, steps: t, progress: s.progress }); };
const NONE = id => { const s = M.state(id); return !s.done && s.stars === 0 && !s.result && !s.steps.some(Boolean) && s.progress === 0; };
async function act(sel, v) { app.input(sel, String(v)); await settle(); }
async function tick(sel) { app.click(sel); await settle(); }

// ---------------------------------------------------------------- imaging-pve-outline
{
  const ID = 'imaging-pve-outline', go = async (start) => { firstRun(); app.visit('imaging-pve'); await settle(); if (start) { M.start(ID); await settle(); } };
  // only the size: at the starting threshold any sphere from about 16 mm is within 10 %, and that must not count
  await go(true);
  for (const d of [16, 20, 30, 60, 8]) { await act('#pve-d', d); ok('pve: only the lesion size changed to ' + d + ' mm credits nothing', NONE(ID), credit(ID)); }
  // sizes looked at before Start
  await go(false);
  for (const d of [30, 20, 12]) await act('#pve-d', d);
  M.start(ID); await settle(); await act('#pve-d', 20);
  ok('pve: sizes viewed before Start, then Start and one size change, credit nothing', NONE(ID), credit(ID));
  // a threshold chosen before Start is not the trainee's answer to the mission: Start puts the page back to the starting set-up
  await go(false);
  await act('#pve-thr', 55); await act('#pve-d', 20);
  M.start(ID); await settle();
  { const thr = BL.$('pve-thr'), dia = BL.$('pve-d');
    ok('pve: Start puts the page back to 12 mm and 40 %, whatever was set before, and credits nothing', !!thr && !!dia && String(thr.value) === '40' && String(dia.value) === '12' && NONE(ID), (thr ? thr.value : '?') + ' %, ' + (dia ? dia.value : '?') + ' mm; ' + credit(ID));
    await act('#pve-d', 20); await act('#pve-d', 12);
    ok('pve: ... and moving the size away and back then credits nothing either (the threshold is the starting one)', NONE(ID), credit(ID)); }
  // only the resolution or only the contrast
  await go(true);
  for (const f of [3, 4, 10, 14]) { await act('#pve-fwhm', f); ok('pve: only the resolution changed to ' + f + ' mm credits nothing', NONE(ID), credit(ID)); }
  await act('#pve-fwhm', 6);
  for (const t of [1.5, 3, 12, 20]) { await act('#pve-tbr', t); ok('pve: only the contrast changed to ' + t + ' credits nothing', NONE(ID), credit(ID)); }
  // the real route: one star, two stars, three stars
  await go(true);
  // a large sphere is right at nearly any threshold, so moving the threshold while one is on the screen must not be credited:
  // the 12 mm sphere has to be shown at the new threshold first
  await act('#pve-d', 30); await act('#pve-thr', 45);
  ok('pve: the threshold moved to 45 % while a 30 mm sphere is on the screen credits nothing yet', NONE(ID), credit(ID));
  await act('#pve-d', 12);
  ok('pve: the 12 mm sphere shown at threshold 45 % (outline 12.8 mm, 6.7 % out) earns one star', M.state(ID).done && M.state(ID).stars === 1, credit(ID));
  await act('#pve-thr', 50);
  ok('pve: threshold 50 % (outline 12.0 mm) earns two stars', M.state(ID).stars === 2, credit(ID));
  await act('#pve-d', 20);
  ok('pve: then the 20 mm sphere at the same threshold (outline 20.0 mm) earns three stars', M.state(ID).stars === 3, credit(ID));
  // the list of sizes is emptied when the threshold changes: a size that passed at 50 % does not carry over to 55 %
  await act('#pve-thr', 55);
  await act('#pve-d', 12);
  ok('pve: the sizes that passed are forgotten when the threshold changes (the best result of the run is kept, three stars stays)', M.state(ID).stars === 3, credit(ID));
  await go(true);
  await tick('#pve-sub');
  ok('pve: taking the threshold above background at the starting 40 % (outline 11.8 mm, 1.9 % out) is the other route: two stars', M.state(ID).stars === 2, credit(ID));
}

// ---------------------------------------------------------------- nm-spect-tradeoff
{
  const ID = 'nm-spect-tradeoff', go = async () => { firstRun(); app.visit('nm-rec-fbp'); await settle(400); M.start(ID); await settle(200); };
  for (const na of [40, 56, 60, 80, 116, 24, 100]) { await go(); await act('#nm-spect-na', na); ok('spect: only the number of angles changed to ' + na + ': no star, nothing credited as done', !M.state(ID).done && M.state(ID).stars === 0, credit(ID)); }
  await go(); await tick('#nm-spect-orbit-360'); ok('spect: only the orbit changed: no star', M.state(ID).stars === 0, credit(ID));
  // the real route, one set of settings for each star level (one draw: the page's own noise seed)
  await go(); await tick('#nm-spect-alg-mlem'); await act('#nm-spect-iters', 12);
  ok('spect: MLEM, 12 iterations (about 88 % recovery at 9 % noise) earns one star, not two', M.state(ID).done && M.state(ID).stars === 1, credit(ID));
  await go(); await act('#nm-spect-cut', 0.85); await act('#nm-spect-counts', 1000000);
  ok('spect: Hann cut-off 0.85 with 1,000,000 counts (about 88 % at 7 % noise) earns two stars', M.state(ID).stars === 2, credit(ID));
  await go(); await act('#nm-spect-counts', 3000000); await act('#nm-spect-cut', 1);
  ok('spect: Hann cut-off 1 with 3,000,000 counts (about 94 % at 4.5 % noise) earns three stars', M.state(ID).stars === 3, credit(ID));
}
console.log(fails ? '\n' + fails + ' of ' + n + ' checks failed' : '\nall ' + n + ' checks passed');
process.exit(fails ? 1 : 0);
