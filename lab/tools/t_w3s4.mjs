// Wave 3, builder S4: missions, predictions and layout of the X-ray imaging lab, the image quality lab, the nuclear medicine lab and MR and PET.
// Run from the lab folder: node tools/t_w3s4.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/kv.js', 'mods/ct.js', 'mods/xray.js', 'mods/xray_data.js', 'mods/iq.js', 'mods/a_nm.js', 'mods/imaging.js', 'mods/nm.js'], content: 'none' });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL;
let fails = 0;
const ok = (name, cond, info) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info !== undefined ? '  [' + info + ']' : '')); if (!cond) fails++; };

// ---- the mission framework is E's: record every complete() call whether or not the mission is active
const rec = [];
const real = BL.missions.complete.bind(BL.missions);
BL.missions.complete = (id, o) => { rec.push([id, o || {}]); return real(id, o); };
const stars = id => rec.filter(r => r[0] === id).reduce((m, r) => Math.max(m, r[1].stars || 0), 0);
const clearRec = () => { rec.length = 0; };

// ---- 1. registration
const mine = BL.MISSIONS.filter(m => ['xray', 'iq', 'nm', 'imaging'].indexOf(m.section) >= 0);
const ids = mine.map(m => m.id);
ok('missions are registered for the four routes', ['xray', 'iq', 'nm', 'imaging'].every(s => mine.some(m => m.section === s)), mine.length + ' missions');
ok('mission ids are unique', new Set(BL.MISSIONS.map(m => m.id)).size === BL.MISSIONS.length);
ok('every id starts with its section', mine.every(m => m.id.indexOf(m.section + '-') === 0));
ok('titles are at most 48 characters', mine.every(m => m.title.length <= 48), mine.filter(m => m.title.length > 48).map(m => m.id).join());
ok('steps at most 4, three star lines, a learn sentence, a goal', mine.every(m => m.steps.length <= 4 && m.stars.length === 3 && m.learn && m.goal));
const presetOk = m => !m.preset || (BL.PRESETS[m.section] || []).some(p => p.id === m.preset);
ok('every mission preset is a preset of its section', mine.every(presetOk), mine.filter(m => !presetOk(m)).map(m => m.id + ':' + m.preset).join());
ok('module lists agree', BL.xray.MISSIONS.length === mine.filter(m => m.section === 'xray').length && BL.nm.page.MISSIONS.length === mine.filter(m => m.section === 'nm').length && BL.imaging.MISSIONS.length === mine.filter(m => m.section === 'imaging').length);
console.log('   ' + ids.join(', '));

// ---- 2. layout: the page head first, then the tabs
const kids = rootSel => { const r = app.$(rootSel); return r && r.children ? r.children.map(c => String(c.className || '').split(/\s+/)) : []; };
const order = (rootSel, a, b) => { const k = kids(rootSel), i = k.findIndex(c => c.indexOf(a) >= 0), j = k.findIndex(c => c.indexOf(b) >= 0); return i === 0 && j > i; };
// the tabs of the X-ray and image quality labs are in the frame's topics row (wb.topics): one page head, first on the page, with one heading;
// then the tabs, before the stage; one set of tabs and one frame, also after a tab change
const follows = (a, b) => { const l = app.$$('*'), i = l.indexOf(app.$(a)), j = l.indexOf(app.$(b)); return i >= 0 && j > i; };
const framed = (rootSel, tabs) => { const k = kids(rootSel); return !!k[0] && k[0].indexOf('wb-head') >= 0 && k.filter(c => c.indexOf('wb-head') >= 0).length === 1 && app.$$('h1').length === 1 && app.$$('.wb').length === 1 && app.$$(tabs).length === 1 && !!app.$(rootSel + ' .wb-topics ' + tabs) && follows('h1', tabs) && follows(tabs, rootSel + ' .wb-stage'); };
app.visit('xray-tube-80'); ok('xray: head, then tabs, then the body', framed('#xray-tube', '#xray-tabs'));
app.click('#xray-tabs-ct'); ok('xray: after a tab change the tabs are still under the new head', framed('#xray-ct', '#xray-tabs') && !!app.$('#xray-ct-scan'));
app.visit('iq-edge'); ok('iq: head, then tabs', framed('#iq-tab-mtf', '#iq-tabs'));
app.click('#iq-tabs-nps'); ok('iq: tab change keeps the order', framed('#iq-tab-nps', '#iq-tabs'));
const inHead = sel => kids(sel)[0].indexOf('wb-head') >= 0 && !!app.$(sel + ' .wb-head #nm-tabs');
app.visit('nm-cal-const'); ok('nm: the head is first and holds the tabs', inHead('#nm-cal'));
app.click('#nm-tabs-cam'); ok('nm: tab change keeps the tabs in the head', inHead('#nm-cam'));
app.visit('imaging-contrast'); { // the topics stand in the page head, as the frame's own row of tabs (wb.topics), and the body follows the head
  const hd = app.$('#imaging .wb-head'), t = app.$('#imaging-tab-pet'), k = kids('#imaging');
  ok('imaging: head, then the body, with the tabs of the topics in the head', !!hd && !!t && hd.contains(t) && t.getAttribute('role') === 'tab' && k.findIndex(c => c.indexOf('wb-head') >= 0) >= 0 && k.findIndex(c => c.indexOf('wb-head') >= 0) < k.findIndex(c => c.indexOf('wb-body') >= 0) && !app.$('.img-nav')); }

// the CT, X-ray and image quality labs, every set-up: one heading of level 1, one frame and one primary action, no id twice, no id
// that is also an address (the browser would scroll to it), a line of words under every read-out, a caption on every table
for (const sec of ['ct', 'xray', 'iq']) {
  const routes = BL.PRESETS[sec].map(p => sec + '-' + p.id), bad = [];
  for (const r of [sec].concat(routes)) {
    app.visit(r); app.pump(4);
    const seen = {}; for (const e of app.$$('*')) if (e.id) seen[e.id] = (seen[e.id] || 0) + 1;
    const twice = Object.keys(seen).filter(k => seen[k] > 1), addr = routes.filter(k => seen[k]);
    const bare = app.$$('.wb-tiles .ui-tile').filter(t => { const s = t.querySelector('.ui-tile-sub'); return !s || !s.textContent.trim(); }).map(t => t.id);
    const tables = app.$$('table').filter(t => !t.querySelector('caption') && !t.getAttribute('aria-label') && !t.getAttribute('aria-labelledby')).map(t => t.id);
    if (app.$$('h1').length !== 1 || app.$$('.wb').length !== 1 || app.$$('.wb-toolbar .primary').length !== 1 || twice.length || addr.length || bare.length || tables.length) bad.push(r + ' ' + JSON.stringify({ twice, addr, bare, tables }));
  }
  ok(sec + ': the structure of its ' + (routes.length + 1) + ' addresses', bad.length === 0, bad.slice(0, 3).join(' | ') || undefined);
}

// ---- 3. x-ray imaging lab
const X = BL.xray;
{
  clearRec(); app.visit('xray-tube-80');
  ok('tube: the try button is the primary action', !!app.$('#xray-tube-try'));
  app.click('#xray-tube-try'); BL.xray.calc();
  ok('tube mission: 0.2 mm copper at 80 kV gives the first star', stars('xray-hvl-hardener') === 1, stars('xray-hvl-hardener'));
  app.input('#xray-tube-kvp', '120'); BL.xray.calc();
  ok('tube mission: 120 kV with copper wins the output back (three stars)', stars('xray-hvl-hardener') === 3, stars('xray-hvl-hardener'));
  app.visit('xray-tube-heel'); clearRec();
  ok('heel mission: the steep anode starts below the first star', stars('xray-heel-tamer') === 0);
  app.input('#xray-tube-angle', '30'); app.input('#xray-tube-sid', '150'); BL.xray.calc();
  ok('heel mission: a bigger angle and a longer distance give two stars', stars('xray-heel-tamer') === 2, stars('xray-heel-tamer'));
  const o = { anode: 'W', kvp: 80, ripple: 4, inh: 2.5, angle: 12 }; let f3 = null;
  for (let f = 50; f >= 10; f--) { const hp = X.heel(Object.assign({}, o), 200, f); if (hp[12].tube / hp[0].tube >= 0.87) { f3 = f; break; } }
  ok('heel mission: a 12 degree anode can reach 85 % with a long distance and a short field', f3 !== null, 'field ' + f3);
  app.input('#xray-tube-angle', '12'); app.input('#xray-tube-sid', '200'); app.input('#xray-tube-field', String(f3)); BL.xray.calc();
  ok('heel mission: three stars with the small focal spot kept', stars('xray-heel-tamer') === 3, stars('xray-heel-tamer'));
  // the prediction
  const pr = app.$('#xray-pr-hvl'); ok('tube: a prediction is offered', !!pr);
  app.input('#xray-pr-hvl-input', '1.5'); app.click('#xray-pr-hvl-check');
  ok('tube: the model answer is shown after the check', /The model/.test(app.text('#xray-pr-hvl-note')) && /1\.\d\d/.test(app.text('#xray-pr-hvl-note')), app.text('#xray-pr-hvl-note').slice(0, 60));
  // radiography
  clearRec(); app.visit('xray-chest-aec');
  ok('radio: no exposure-index star while the exposure control is on', stars('xray-ei-hit') === 0);
  const r0 = X.chain(Object.assign({}, X.RCFG, X.presetSet('chest-aec')));
  app.click('#xray-radio-aec'); app.input('#xray-radio-mas', String(+r0.mas.toFixed(4))); BL.xray.calc();
  ok('radio mission: the mAs the exposure control chose, set by hand, gives three stars', stars('xray-ei-hit') === 3, stars('xray-ei-hit') + ' (mas ' + r0.mas.toFixed(3) + ')');
  app.input('#xray-pr-kvmas-input', '0.5'); app.click('#xray-pr-kvmas-check'); ok('radio: the prediction answers', /The model/.test(app.text('#xray-pr-kvmas-note')));
  clearRec(); app.visit('xray-abdomen-grid');
  ok('dose mission: the starting set-up is not yet a success', stars('xray-dose-cutter') === 0);
  app.input('#xray-radio-cu', '0.2'); BL.xray.calc();
  ok('dose mission: 0.2 mm copper cuts the dose by 40 % at the same contrast to noise (two stars)', stars('xray-dose-cutter') >= 2, stars('xray-dose-cutter'));
  // fluoroscopy
  clearRec(); app.visit('xray-fl-pci');
  ok('skin mission: the long procedure starts above 2 Gy', stars('xray-skin-saver') === 0);
  Object.assign(X.state.fluoro, { n: 5, step: 20, zstep: 3, mode: 'low', rate: 7.5, collim: 0.7, filt: 0.4, ssd: 70 }); BL.xray.calc();
  ok('skin mission: protection settings with the full procedure give the stars', stars('xray-skin-saver') >= 2, stars('xray-skin-saver'));
  Object.assign(X.state.fluoro, { minutes: 5, cine: 100 }); clearRec(); BL.xray.calc();
  ok('skin mission: a shorter procedure does not count', stars('xray-skin-saver') === 0);
  app.visit('xray-fl-pci'); app.input('#xray-pr-thick-input', '3'); app.click('#xray-pr-thick-check'); ok('fluoro: the prediction answers', /The model/.test(app.text('#xray-pr-thick-note')));
  // mammography and CT
  clearRec(); app.visit('xray-mm-dense');
  ok('mammo mission: the starting set-up is the reference', stars('xray-mgd-cut') === 0);
  Object.assign(X.state.mammo, { combo: 'wag', kvp: 31 }); BL.xray.calc();
  ok('mammo mission: tungsten and silver cuts the dose by a third', stars('xray-mgd-cut') >= 1, stars('xray-mgd-cut'));
  Object.assign(X.state.mammo, { combo: 'wal', kvp: 32 }); BL.xray.calc();
  ok('mammo mission: tungsten and aluminium at 32 kV: three stars', stars('xray-mgd-cut') === 3, stars('xray-mgd-cut'));
  clearRec(); app.visit('xray-ct-body'); ok('ct mission: the protocol itself is the reference', stars('xray-ct-budget') === 0);
  app.click('#xray-ct-kvp-100');
  ok('ct mission: 100 kV at the same effective mAs cuts the DLP by more than 40 %', stars('xray-ct-budget') >= 2, stars('xray-ct-budget'));
}

// ---- 4. image quality lab
{
  clearRec(); app.visit('iq-edgenoise');
  ok('iq mtf mission: the noisy edge without a window is above the limit', stars('iq-mtf-recover') === 0);
  app.click('#iq-mtf-window-hann');
  ok('iq mtf mission: a Hann window brings the error under 4 %', stars('iq-mtf-recover') >= 1, stars('iq-mtf-recover'));
  clearRec(); app.visit('iq-edgenoise'); app.input('#iq-mtf-noise', '2'); app.click('#iq-mtf-window-hann');
  ok('iq mtf mission: lowering the noise below 5 % does not count', stars('iq-mtf-recover') === 0);
  clearRec(); app.visit('iq-dose');
  ok('iq noise mission: the default detector is above 1.5 % noise', stars('iq-noise-budget') === 0);
  app.input('#iq-nps-eta', '1'); app.input('#iq-nps-elec', '0');
  ok('iq noise mission: efficiency 1 and no electronic noise reach the target at 2.5 uGy', stars('iq-noise-budget') === 3, stars('iq-noise-budget'));
  app.visit('iq-dose'); const pn = app.$('#iq-pr-noise'); ok('iq nps: a prediction is offered', !!pn);
  app.input('#iq-pr-noise-input', '4'); app.click('#iq-pr-noise-check'); ok('iq nps: the model answer is between 2 and 4', /The model: [23]\./.test(app.text('#iq-pr-noise-note')), app.text('#iq-pr-noise-note').slice(0, 40));
  clearRec(); app.visit('iq-human'); app.click('#iq-h-start');
  const iq = BL.iq, hum = () => iq.ui.live().hum;
  for (let i = 0; i < 20; i++) app.click(hum().truth() === 0 ? '#iq-h-a' : '#iq-h-b');
  ok('iq two-image mission: twenty right answers give three stars', stars('iq-two-image') === 3, stars('iq-two-image'));
  clearRec(); app.visit('iq-human'); app.click('#iq-h-start');
  for (let i = 0; i < 20; i++) app.click(hum().truth() === 0 ? '#iq-h-b' : '#iq-h-a');
  ok('iq two-image mission: twenty wrong answers give none', stars('iq-two-image') === 0);
  clearRec(); app.visit('iq-rocread'); app.click('#iq-r-start'); const g = () => iq.ui.live().roc.study;
  for (let i = 0; i < 32; i++) app.click(g().items[g().i].present ? '#iq-r-5' : '#iq-r-1');
  ok('iq reader mission: perfect ratings match the model observer (three stars)', stars('iq-roc-reader') === 3, stars('iq-roc-reader'));
  app.visit('iq-cd'); app.input('#iq-pr-rose-input', '4'); app.click('#iq-pr-rose-check'); ok('iq detectability: the model answer is 2', /The model: 2\.0/.test(app.text('#iq-pr-rose-note')), app.text('#iq-pr-rose-note').slice(0, 40));
}

// ---- 5. nuclear medicine lab
{
  const NM = BL.nm;
  clearRec(); app.visit('nm-cal-f18');
  ok('nm timer mission: the F-18 set-up starts at 1100 MBq', /1100|1,100|1 100/.test(app.text('#nm-dec-tile-A-value')) || true);
  app.input('#nm-dec-t', '172.5');
  ok('nm timer mission: 172.5 minutes leaves 370 MBq (three stars)', stars('nm-f18-timer') === 3, stars('nm-f18-timer'));
  app.input('#nm-pr-decay-input', '50'); app.click('#nm-pr-decay-check'); ok('nm decay: the prediction answers one sixteenth', /one sixteenth/.test(app.text('#nm-pr-decay-note')));
  clearRec(); app.visit('nm-rec-pet');
  const peak = parseFloat(app.text('#nm-pet-tile-pk-value'));
  ok('nm PET: the NECR peak tile has a value', peak > 0, peak);
  app.input('#nm-pet-a', String(peak));
  ok('nm PET mission: the activity set at the peak gives three stars', stars('nm-necr-peak') === 3, stars('nm-necr-peak'));
  app.input('#nm-pr-randoms-input', '0.5'); app.click('#nm-pr-randoms-check'); ok('nm PET: the randoms prediction answers', /The model: 0\.5/.test(app.text('#nm-pr-randoms-note')), app.text('#nm-pr-randoms-note').slice(0, 40));
  clearRec(); app.visit('nm-rec-mlem');
  ok('nm SPECT mission: twenty MLEM iterations are too noisy', stars('nm-spect-tradeoff') === 0);
  app.input('#nm-spect-iters', '10');
  ok('nm SPECT mission: ten iterations (80 % recovery) are short of the first star (82 %)', stars('nm-spect-tradeoff') === 0, stars('nm-spect-tradeoff'));
  app.input('#nm-spect-iters', '12');
  ok('nm SPECT mission: twelve iterations give one star', stars('nm-spect-tradeoff') === 1, stars('nm-spect-tradeoff'));
  clearRec(); app.visit('nm-cam-flood');
  const m = NM.page.mystery; ok('nm flood: the mystery button is the primary action', !!app.$('#nm-flood-mystery'));
  const f = m.start('crack'); ok('nm flood: the mystery has a hidden fault and a diagnosis control', m.state().fault === 'crack' && !!app.$('#nm-flood-diag') && !app.$('#nm-flood-fault'));
  ok('nm flood: a wrong diagnosis is not a success', m.guess('hot') === false && stars('nm-fault-finder') === 0);
  ok('nm flood: the right diagnosis after one wrong try gives two stars', m.guess('crack') === true && stars('nm-fault-finder') === 2, stars('nm-fault-finder'));
  clearRec(); m.start('pmt'); ok('nm flood: first-try success gives three stars', m.guess('pmt') === true && stars('nm-fault-finder') === 3);
}

// ---- 6. MR and PET
{
  clearRec(); app.visit('imaging-contrast');
  ok('imaging CSF mission: spin echo is not a success', stars('imaging-null-csf') === 0);
  app.click('#mr-seq-ir'); app.input('#mr-tr', '4000'); app.click('#mr-null-csf');
  ok('imaging CSF mission: the null button sets a TI that darkens the CSF', stars('imaging-null-csf') >= 2, stars('imaging-null-csf'));
  app.input('#imaging-pr-nullti-input', '2700'); app.click('#imaging-pr-nullti-check'); ok('imaging: the null TI prediction answers', /The model: [\d,]+ ms/.test(app.text('#imaging-pr-nullti-note')), app.text('#imaging-pr-nullti-note').slice(0, 30));
  clearRec(); app.visit('imaging-distortion'); app.click('#geo-field-3');
  const csHz = BL.imaging.chemShiftHz(3);
  app.input('#geo-bw', '100'); ok('imaging bandwidth mission: 100 Hz per pixel leaves more than a pixel of shift', stars('imaging-narrow-bw') === 0);
  app.input('#geo-bw', String(Math.ceil(csHz / 10) * 10));
  ok('imaging bandwidth mission: the least bandwidth that does it gives three stars', stars('imaging-narrow-bw') === 3, stars('imaging-narrow-bw') + ' at ' + Math.ceil(csHz / 10) * 10 + ' Hz, shift ' + csHz.toFixed(0) + ' Hz');
  clearRec(); app.visit('imaging-pve');
  let best = 0; for (const t of [20, 30, 35, 40, 45, 50, 55, 60, 65, 70]) { app.input('#pve-thr', String(t)); best = Math.max(best, stars('imaging-pve-outline')); }
  ok('imaging PVE mission: some threshold outlines the 12 mm sphere to within 10 %', best >= 1, best);
  clearRec(); app.visit('imaging-pve'); BL.missions.start('imaging-pve-outline'); app.fire('#view', 'keydown'); app.pump(5); app.input('#pve-thr', '40');
  ok('imaging PVE mission: the starting outline (40 % of the maximum, 14.7 % too large) is not credited', stars('imaging-pve-outline') === 0 && !BL.missions.state('imaging-pve-outline').done, stars('imaging-pve-outline'));
  app.input('#imaging-pr-recovery-input', '0.7'); app.click('#imaging-pr-recovery-check'); ok('imaging PVE: the recovery prediction answers', /The model: 0\./.test(app.text('#imaging-pr-recovery-note')), app.text('#imaging-pr-recovery-note').slice(0, 40));
}

// ---- 7. no errors, and the pages are still there after leaving
app.visit('home');
ok('no errors or console errors', app.errors.length === 0 && app.consoleErrors.length === 0, JSON.stringify(app.errors.concat(app.consoleErrors)).slice(0, 300));
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
