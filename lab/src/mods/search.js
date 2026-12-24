/* Beamline Lab search: the engine behind the Ctrl+K palette, the one way to find anything.
   Six kinds, in this order: sections, set-ups, tutorials, lessons (module titles and lesson headings), lesson text, question stems.
   Titles, aliases and keywords are matched live. Text (lesson bodies, tutorial steps, question stems) is matched through an
   inverted word index (word -> the texts that hold it). build.mjs makes that index once and embeds it in the page
   (BL.SEARCH_INDEX, read on first use); with no embedded index, or one that does not match the registries, the same index is
   made from the registries at first use. Snippets always come from the live text, so the index holds no copy of it.
   "/" and the box on the home page open the palette; #search still resolves, to a plain results page built from the same engine.

   The palette itself (BL.ui.palette, Ctrl+K) is built at the end of this file and replaces the plain one that ui.js makes: the same
   names (open, close, isOpen, addSource, addAction, setPreview, state), with an empty state (Continue, Pinned, Recent; four starts
   for a newcomer), results in groups with glyphs, actions, rows that open exactly what they show (a question, the passage of a
   lesson, a set-up), scope chips (the first character: > @ # ?) and, from the medium tier, a preview pane. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h;
  BL.alias('search', 'home');
  const arr = x => (Array.isArray(x) ? x : []);
  const str = x => (x === undefined || x === null ? '' : String(x));
  const plain = s => str(s).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
  // small letters; the micro sign of a keyboard (U+00B5) and the Greek letter mu (U+03BC) look the same and count as one letter
  const lower = s => { const l = s.toLowerCase().replace(/\u00b5/g, '\u03bc'); return l.length === s.length ? l : s; };   // keeps offsets valid for snippets
  // key, plural label (the results page), singular label (the palette), icon
  const KINDS = [['section', 'Sections', 'Section', 'beam'], ['setup', 'Set-ups', 'Set-up', 'settings'], ['tutorial', 'Tutorials', 'Tutorial', 'flask'], ['lesson', 'Lessons', 'Lesson', 'book'], ['text', 'Lesson text', 'Lesson text', 'layers'], ['question', 'Questions', 'Question', 'target']];
  const KI = {}; KINDS.forEach((k, i) => { KI[k[0]] = i; });

  // ---- what each section is also called: words a trainee may type that its title does not hold (keyed by section id) ----
  const KW = {
    home: 'syllabus curriculum pathway progress start',
    bench: 'experiment monte carlo scene bench virtual experiment',
    questions: 'exam mcq multiple choice past paper practice written',
    data: 'reference data tables cross sections stopping power attenuation coefficients',
    beams: 'beam model commissioning profile percentage depth dose pdd gamma analysis',
    brachy: 'hdr ldr afterloader source seeds dose rate tg-43 applicator',
    hpfield: 'radiation protection survey meter contamination monitor geiger instruments gamma spectrum',
    tps: 'treatment planning system dose calculation algorithm convolution dvh optimisation plan comparison gamma analysis',
    xray: 'diagnostic radiography radiology kvp hvl fluoroscopy mammography tube spectrum',
    missions: 'tasks goals stars challenges',
    plan: 'study plan schedule revision timetable',
    uncert: 'statistics error propagation uncertainty type a type b roc confidence interval budget gamma pass rate',
    linac: 'linear accelerator head target flattening filter collimator jaws treatment head',
    assignments: 'homework set tasks marked',
    about: 'validation model limits licence credits version',
    hpdose: 'effective dose committed dose emergency internal dosimetry icrp incident',
    iq: 'image quality mtf nps dqe cnr contrast noise resolution phantom',
    tutorials: 'guided walkthrough lessons step by step',
    mlc: 'imrt vmat multileaf collimator leaf fluence verification gamma analysis gamma index dynalog',
    shielding: 'barrier ncrp workload occupancy transmission tvl primary secondary leakage bunker room design',
    tank: 'water phantom scanning pdd percentage depth dose profile tmr ocr output',
    validation: 'benchmarks checks verification accuracy comparison published',
    machines: 'treatment machine units linac cobalt stereotactic',
    accel: 'accelerator physics magnetron klystron waveguide bending magnet electron gun rf',
    challenges: 'levels game puzzles',
    ct: 'computed tomography hounsfield ctdi reconstruction artefact scan',
    dosimetry: 'reference dosimetry tg-51 trs-398 absolute dose calibration kq ion chamber',
    geom: 'geometry coordinates isocentre gantry couch collimator rotation',
    map: 'curriculum map coverage items syllabus',
    nm: 'nuclear medicine gamma camera spect pet uniformity technetium',
    mrphys: 'mri magnetic resonance physics t1 t2 bloch k-space pulse sequence relaxation',
    mu: 'monitor units mu calculation output factor tpr sad ssd',
    chamber: 'ionisation chamber ion recombination polarity saturation farmer',
    imaging: 'mri pet magnetic resonance positron emission',
    library: 'references reading list papers reports books citations figures pictures plots gallery',
    small: 'small field output factor stereotactic detector volume averaging',
    detectors: 'diode film tld osld scintillator ion chamber response',
    kv: 'orthovoltage superficial kilovoltage hvl x-ray therapy',
    motion: 'respiratory 4d ct itv margins gating tracking ptv internal margin',
    particles: 'proton ion bragg peak carbon spread out bragg peak let hadron',
    qa: 'gamma index gamma analysis quality assurance pass rate winston-lutz picket fence star shot output constancy tolerances',
    radbio: 'radiobiology bed eqd2 lq model alpha beta ntcp tcp fractionation survival curve',
    mrl: 'mr-linac magnetic field electron return effect mr guided',
  };
  // words a trainee types for a section that neither its title nor BL.meta keywords hold (added to both)
  const KW2 = {
    kv: 'half value layer half-value layer hvl',
    xray: 'half value layer half-value layer hvl',
    bench: 'attenuation narrow beam',
    hpfield: 'inverse square law inverse-square distance dose rate',
    tps: 'isodose isodose lines isodose curves dose distribution',
    questions: 'quiz quizzes test yourself quick ten rapid fire revision',
    plan: 'reminders calendar ics export dates',
    about: 'model limits disclaimer progress file export',
    home: 'continue next step',
  };
  // everything that names a section besides its title: BL.meta keywords, the words above, the extra words
  function kwOf(id) {
    let m = null; try { m = BL.meta ? BL.meta(id) : null; } catch (e) { m = null; }
    return [m && Array.isArray(m.keywords) ? m.keywords.join(' ') : '', KW[id] || '', KW2[id] || ''].filter(Boolean).join(' ');
  }

  // ---- words ----
  const TOK = /[a-z0-9µα-ω]+(?:\.[0-9]+)?/g;
  const tok = s => lower(str(s)).match(TOK) || [];
  // "trs398" is "trs" and "398", "10mv" is "10" and "mv" (two letters or more on the letter side, two digits or more after letters,
  // so "t1", "t2", "3d" and "h2o" stay whole). A query always uses the parts; the index and the titles hold the whole word and the parts.
  const parts = w => { const m = /^([a-zµα-ω]{2,})([0-9]{2,})$/.exec(w) || /^([0-9]+)([a-zµα-ω]{2,})$/.exec(w); return m ? [m[1], m[2]] : null; };
  const tokX = s => { const out = []; for (const w of tok(s)) { out.push(w); const p = parts(w); if (p) out.push(p[0], p[1]); } return out; };
  const STOP = new Set(('the and for are but not you all any can had her was one our out has have been from that this with they them then than what when which who how why will would should could into onto more most much such only also same each both over under about between their there these those other some its it is in on of to a an as at by be or if so no do does did we us up per via may use used using one two')
    .split(' '));
  const variants = tok0 => {
    const v = [tok0];
    if (/is(e|ed|es|ing|ation)/.test(tok0)) v.push(tok0.replace(/is(e|ed|es|ing|ation)/, 'iz$1'));
    if (/iz(e|ed|es|ing|ation)/.test(tok0)) v.push(tok0.replace(/iz(e|ed|es|ing|ation)/, 'is$1'));
    if (/re$/.test(tok0) && tok0.length > 4) v.push(tok0.replace(/re$/, 'er'));   // centre, metre
    if (/er$/.test(tok0) && tok0.length > 4) v.push(tok0.replace(/er$/, 're'));
    return v;
  };
  const words = q => { const out = []; for (const w of tok(q)) { const p = parts(w); if (p) out.push(p[0], p[1]); else out.push(w); } return out.slice(0, 8); };
  const atWord = (s, w) => { let i = s.indexOf(w); while (i >= 0) { if (i === 0 || !/[a-z0-9]/.test(s.charAt(i - 1))) return i; i = s.indexOf(w, i + 1); } return -1; };
  // one typing error (a letter changed, dropped, added, or two swapped)
  function near(a, b) {
    if (a === b) return true;
    const la = a.length, lb = b.length;
    if (Math.abs(la - lb) > 1) return false;
    let i = 0; while (i < la && i < lb && a.charCodeAt(i) === b.charCodeAt(i)) i++;
    if (la === lb) return a.slice(i + 1) === b.slice(i + 1) || (a.charAt(i) === b.charAt(i + 1) && a.charAt(i + 1) === b.charAt(i) && a.slice(i + 2) === b.slice(i + 2));
    return la > lb ? a.slice(i + 1) === b.slice(i) : b.slice(i + 1) === a.slice(i);
  }

  // ---- the registries, as the index reads them (the same list the build and the runtime both use) ----
  function moduleList() {
    const seen = new Set(), mods = [];
    for (const m of arr(BL.MODULES)) { if (!m || !m.id || seen.has(m.id)) continue; seen.add(m.id); mods.push(m); }
    const ids = new Set(mods.map(m => m.id));
    return mods.filter(m => !(m.supersededBy && m.supersededBy !== m.id && ids.has(m.supersededBy)));
  }
  const overview = m => [m.blurb, m.teap, m.abr, arr(m.facts).map(plain).join(' ')].map(plain).join(' ').trim();
  const sectionCount = m => arr(m.lesson).length + (overview(m) ? 1 : 0);
  function lessonParts(m) {   // [{ head, body }]: the overview first, then every lesson section
    const out = [], ov = overview(m);
    if (ov) out.push({ head: '', body: ov });
    arr(m.lesson).forEach(s => out.push({ head: Array.isArray(s) ? str(s[0]) : '', body: plain(Array.isArray(s) ? s[1] : s) }));
    return out;
  }
  const tutorialList = () => arr(BL.TUTORIALS).filter(t => t && t.id);
  const tutorialBody = t => plain(t.summary) + ' ' + arr(t.steps).map(s => str(s && s.h) + ' ' + plain(s && s.body) + ' ' + plain(s && s.ask && s.ask.q)).join(' ');
  const tutorialText = t => str(t.title) + ' ' + tutorialBody(t);
  const questionList = () => arr(BL.BANK).filter(q => q && q.q);
  const keyNow = () => [arr(BL.MODULES).length, arr(BL.TUTORIALS).length, arr(BL.BANK).length, Object.keys(BL.PRESETS || {}).reduce((a, k) => a + BL.PRESETS[k].length, 0), BL.sections(null, true).length, Object.keys(BL.views || {}).length].join(':');

  // ---- the text index: word -> ordinals of the texts that hold it ----
  // ordinals: lesson sections of the visible modules in order (an overview first where a module has one), then tutorials, then questions
  function makeIndex() {
    const mods = moduleList(), tuts = tutorialList(), bank = questionList();
    const vocab = new Map(); let ord = 0;
    const add = text => {
      const seen = new Set();
      for (const w of tokX(text)) {
        if (w.length < 2 || w.length > 30 || STOP.has(w) || seen.has(w)) continue;
        seen.add(w); let a = vocab.get(w); if (!a) vocab.set(w, a = []); a.push(ord);
      }
      ord++;
    };
    const m = [];
    for (const mod of mods) { const parts = lessonParts(mod); m.push([mod.id, parts.length]); for (const p of parts) add(p.head + ' ' + p.body); }
    const nL = ord;
    for (const t of tuts) add(tutorialText(t));
    const nT = ord - nL;
    for (const q of bank) add(plain(q.q));
    const ws = Array.from(vocab.keys()).sort();
    return { v: 1, nL: nL, nT: nT, nQ: bank.length, m: m, t: tuts.map(t => t.id), q: bank.length ? [str(bank[0].id), str(bank[bank.length - 1].id)] : ['', ''], words: ws, post: ws.map(w => vocab.get(w)) };
  }
  const enc = a => { let p = 0; return a.map(o => { const d = o - p; p = o; return d.toString(36); }).join(','); };
  // the index as text for the page: sections (with their keywords) and set-ups for anyone who reads it, the word index for the program
  function serialise(ix) {
    const secs = BL.sections(null, true).filter(s => BL.views[s.id]).map(s => [s.id, s.title, s.group, kwOf(s.id)]);
    const sets = []; for (const v of Object.keys(BL.PRESETS || {})) for (const p of arr(BL.PRESETS[v])) if (p && p.id) sets.push([v + '-' + p.id, str(p.title || p.id)]);
    return JSON.stringify({ v: 1, n: [ix.nL, ix.nT, ix.nQ], m: ix.m, t: ix.t, q: ix.q, s: secs, p: sets, w: ix.words.join(' '), x: ix.post.map(enc).join(' ') });
  }
  function parseIndex(raw) {
    const o = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!o || o.v !== 1) throw new Error('index version');
    const words = o.w ? o.w.split(' ') : [], xs = o.x ? o.x.split(' ') : [];
    if (words.length !== xs.length) throw new Error('index size');
    const post = xs.map(s => { let p = 0; return s.split(',').map(d => (p += parseInt(d, 36))); });
    const kw = {}; for (const s of arr(o.s)) if (s[3]) kw[s[0]] = s[3];
    return { v: 1, nL: o.n[0], nT: o.n[1], nQ: o.n[2], m: o.m, t: o.t, q: o.q, words: words, post: post, kw: kw };
  }
  function matchesLive(ix) {
    try {
      const mods = moduleList(), tuts = tutorialList(), bank = questionList();
      if (ix.m.length !== mods.length || ix.t.length !== tuts.length || ix.nQ !== bank.length) return false;
      for (let i = 0; i < mods.length; i++) if (ix.m[i][0] !== mods[i].id || ix.m[i][1] !== sectionCount(mods[i])) return false;
      for (let i = 0; i < tuts.length; i++) if (ix.t[i] !== tuts[i].id) return false;
      if (bank.length && (ix.q[0] !== str(bank[0].id) || ix.q[1] !== str(bank[bank.length - 1].id))) return false;
      return true;
    } catch (e) { return false; }
  }

  // ---- what the program holds right now: the index, a map of ordinals to live texts, the title-level documents ----
  let DATA = null, DATA_KEY = '';
  function load() {
    const key = keyNow();
    if (DATA && key === DATA_KEY) return DATA;
    let ix = null, source = 'runtime';
    if (BL.SEARCH_INDEX) { try { const e = parseIndex(BL.SEARCH_INDEX); if (matchesLive(e)) { ix = e; source = 'embedded'; } } catch (e) { ix = null; } }
    if (!ix) { ix = makeIndex(); ix.kw = {}; }
    const mods = moduleList(), tuts = tutorialList(), bank = questionList();
    ix.mods = mods; ix.tuts = tuts; ix.bank = bank; ix.source = source;
    ix.lessonAt = [];   // ordinal -> [module, part index]
    mods.forEach(m => { for (let i = 0; i < sectionCount(m); i++) ix.lessonAt.push([m, i]); });
    ix.map = new Map(); ix.words.forEach((w, i) => ix.map.set(w, i));
    ix.cache = new Map();
    DATA = ix; DATA_KEY = key; TITLES = null; VOCAB = null; TVOCAB = null;
    return ix;
  }
  const field = s => { const t = str(s); return { s: lower(t), t: tokX(t) }; };
  let TITLES = null;
  function titleDocs(ix) {
    if (TITLES) return TITLES;
    const S = BL.syllabus || {}, rolesOf = m => (S.rolesOf ? S.rolesOf(m) : m.roles) || null;
    const gname = {}; for (const g of arr(BL.GROUPS)) gname[g[0]] = g[1];
    const secs = BL.sections(null, true), docs = [];
    const ok = r => /^[a-z]+(-[a-z0-9-]+)?$/.test(r);
    const add = (k, title, sub, route, o) => { if (!ok(route)) return; o = o || {}; docs.push({ k: k, title: str(title), sub: str(sub), route: route, T: field(title), S: o.searchSub ? field(sub) : null, K: o.kw ? field(o.kw) : null, R: o.route ? field(route) : null, K2: o.kw2 ? field(o.kw2) : null, rt: o.roles || null, tord: o.tord === undefined ? -1 : o.tord, n: docs.length, sec: o.sec === undefined ? -1 : o.sec }); };
    for (const s of secs) if (BL.views[s.id]) add('section', s.title, gname[s.group] || '', s.id, { searchSub: true, kw: kwOf(s.id), kw2: (KW[s.id] || '') + ' ' + (KW2[s.id] || ''), roles: s.roles, route: true });
    for (const v of Object.keys(BL.PRESETS || {})) {
      if (!BL.views[v]) continue;
      const sec = secs.find(s => s.id === v);
      for (const p of arr(BL.PRESETS[v])) if (p && p.id) add('setup', p.title || p.id, sec ? sec.title : v, v + '-' + p.id, { searchSub: true, kw: plain(p.blurb || ''), roles: sec ? sec.roles : null, route: true });
    }
    ix.tuts.forEach((t, i) => add('tutorial', t.title || t.id, t.minutes ? t.minutes + ' min' : '', 'tutorial-' + t.id, { roles: S.tutorialRoles ? S.tutorialRoles(t) : t.roles, tord: i }));
    const topicRoles = {};
    for (const m of ix.mods) {
      const r = rolesOf(m), area = S.areaName ? S.areaName(m.area || 'other') : str(m.area), title = str(m.title) || str(m.id);
      for (const t of arr(m.topics).length ? arr(m.topics) : [m.id]) { if (topicRoles[t] === null) continue; if (!r) topicRoles[t] = null; else topicRoles[t] = Array.from(new Set((topicRoles[t] || []).concat(r))); }
      add('lesson', title, area, 'module-' + m.id, { searchSub: true, roles: r });
      arr(m.lesson).forEach((s, si) => { const hd = Array.isArray(s) ? str(s[0]) : ''; if (hd) add('lesson', hd, title, 'module-' + m.id, { roles: r, sec: si }); });
    }
    ix.topicRoles = topicRoles;
    return (TITLES = docs);
  }
  // every word the program knows, with how many texts hold it (for the one-typing-error correction)
  let VOCAB = null, TVOCAB = null;
  function vocab(ix) {
    if (VOCAB) return VOCAB;
    const v = new Map();
    ix.words.forEach((w, i) => v.set(w, ix.post[i].length));
    for (const d of titleDocs(ix)) for (const t of d.T.t) v.set(t, (v.get(t) || 0) + 1);
    return (VOCAB = v);
  }
  // the words of titles and keywords only, with the number of documents that hold them (the pool for a four-letter word)
  function tvocab(ix) {
    if (TVOCAB) return TVOCAB;
    const v = new Map();
    for (const d of titleDocs(ix)) for (const f of [d.T, d.K]) if (f) for (const t of f.t) if (t.length >= 4 && !STOP.has(t) && /[a-zµα-ω]/.test(t)) v.set(t, (v.get(t) || 0) + 1);
    return (TVOCAB = v);
  }
  // One typing error. Five letters or more: against every word the program knows. Four letters: only against the words of titles and
  // keywords that begin with the same letter ("gama" reaches "gamma"; "dose" is never turned into "does", a word the search skips).
  function correct(ix, w) {
    if (w.length < 4 || /[0-9]/.test(w)) return [];
    const out = [];
    if (w.length === 4) { for (const [x, n] of tvocab(ix)) if (x.charAt(0) === w.charAt(0) && x !== w && near(w, x)) out.push([x, n]); }
    else for (const [x, n] of vocab(ix)) if (Math.abs(x.length - w.length) <= 1 && x !== w && near(w, x)) out.push([x, n]);
    return out.sort((a, b) => b[1] - a[1]).slice(0, 3).map(a => ({ w: a[0], f: 0.35 }));
  }

  // ---- scoring ----
  const TF = [0, 0, 0.4, 0.75, 1];   // none, substring, prefix of a word, the whole word
  function tier(f, w) {
    if (!f || !f.s) return 0;
    let best = 0;
    for (const t of f.t) { if (t === w) return 4; if (best < 3 && t.length > w.length && t.lastIndexOf(w, 0) === 0) best = 3; }
    return best || (f.s.indexOf(w) >= 0 ? 2 : 0);
  }
  const lowerBound = (a, w) => { let lo = 0, hi = a.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] < w) lo = mid + 1; else hi = mid; } return lo; };
  // text weight of the ordinals that hold a query word (or one of its variants): Map ordinal -> weight
  function textMap(ix, alts) {
    const m = new Map();
    for (const a of alts) {
      const w = a.w, hits = [], e = ix.map.get(w);
      if (e !== undefined) hits.push([e, 4]);
      for (let i = lowerBound(ix.words, w), c = 0; i < ix.words.length && c < 400 && ix.words[i].lastIndexOf(w, 0) === 0; i++) if (ix.words[i] !== w) { hits.push([i, 3]); c++; }
      if (w.length >= 3) for (let i = 0, c = 0; i < ix.words.length && c < 400; i++) { const x = ix.words[i]; if (x.length > w.length && x.indexOf(w) > 0) { hits.push([i, 2]); c++; } }
      for (const hh of hits) { const wt = 26 * TF[hh[1]] * a.f, p = ix.post[hh[0]]; for (let j = 0; j < p.length; j++) { const o = p[j]; if ((m.get(o) || 0) < wt) m.set(o, wt); } }
    }
    return m;
  }
  const PHRASE_BODY = 30;   // the bonus for the whole phrase found in body text (lesson text, tutorial steps, question stems)
  let BY_TEXT = false;
  function scoreDoc(d, qw, hit, tmap, phrase) {
    let sum = 0, ok = true; BY_TEXT = false;
    for (let i = 0; i < qw.length; i++) {
      let best = 0, viaText = 0;
      for (const a of qw[i].alts) {
        let v = tier(d.T, a.w); if (v) best = Math.max(best, 100 * TF[v] * a.f);
        if (d.K) { v = tier(d.K, a.w); if (v) best = Math.max(best, 80 * TF[v] * a.f); }
        if (d.K2) { v = tier(d.K2, a.w); if (v >= 3) best = Math.max(best, 80 * TF[v] * a.f + 1.5); }   // a word that this file chose for the section outranks a tie with the section facts' words
        if (d.S) { v = tier(d.S, a.w); if (v) best = Math.max(best, 30 * TF[v] * a.f); }
        if (d.R) { v = tier(d.R, a.w); if (v) best = Math.max(best, 20 * TF[v] * a.f); }
      }
      if (tmap) { const t = tmap[i].get(d.tordOrd) || 0; if (t) { viaText = t; if (t > best) { best = t; } } }
      if (!best) { ok = false; continue; }
      hit[i] = true; sum += best; if (viaText && viaText >= best) BY_TEXT = true;
    }
    if (!ok) return 0;
    if (phrase) { if (d.T.s.indexOf(phrase) >= 0) sum += d.T.s.indexOf(phrase) === 0 ? 50 : 40; else if (d.K && d.K.s.indexOf(phrase) >= 0) sum += d.K.s.indexOf(phrase) === 0 ? 40 : 30; }
    return sum - Math.min(8, d.title.length / 15);
  }

  function snippetOf(text, qw) {   // [before, match, after] around the first hit, about 150 characters wide
    const x = lower(text);
    let at = -1, len = 0;
    for (const q of qw) for (const a of q.alts) { if (a.f < 1) continue; const p = atWord(x, a.w); if (p >= 0 && (at < 0 || p < at)) { at = p; len = a.w.length; } }
    if (at < 0) for (const q of qw) for (const a of q.alts) { const p = x.indexOf(a.w); if (p >= 0 && (at < 0 || p < at)) { at = p; len = a.w.length; } }
    if (at < 0) return [text.length > 150 ? text.slice(0, 150) + '…' : text, '', ''];
    const a0 = Math.max(0, at - 60), b0 = Math.min(text.length, at + len + 90);
    return [(a0 > 0 ? '…' : '') + text.slice(a0, at), text.slice(at, at + len), text.slice(at + len, b0) + (b0 < text.length ? '…' : '')];
  }

  // search(query, opts) -> { query, total, lessons (how many lessons match, each counted once), corrected, groups: [{ kind, label, one, total, items: [...] }] }
  //   opts.per: how many items a kind lists (a number, or { section: 6, ... }); opts.all lists up to 100 a kind
  function search(query, opts) {
    const o = opts || {}, res = { query: str(query), total: 0, corrected: [], groups: [] };
    let toks = words(query);
    if (toks.some(w => !STOP.has(w))) toks = toks.filter(w => !STOP.has(w));
    if (!toks.length) return res;
    const ix = load(), role = BL.role ? BL.role() : null;
    const phrase = toks.length > 1 && tok(query).length > 1 ? lower(str(query)).replace(/\s+/g, ' ').trim() : '';
    const mk = list => list.map(w => ({ w: w, alts: variants(w).map(v => ({ w: v, f: 1 })) }));
    let qw = mk(toks), out = run(ix, qw, phrase, role, o);
    if (out.hit.some(x => !x)) {   // a word nothing holds: try the nearest words (one typing error), for words of four letters or more
      let changed = false;
      qw = qw.map((q, i) => { if (out.hit[i]) return q; const c = correct(ix, q.w); if (!c.length) return q; changed = true; res.corrected.push([q.w, c[0].w]); return { w: q.w, alts: q.alts.concat(c) }; });
      if (changed) out = run(ix, qw, phrase, role, o);
    }
    for (const k of KINDS) {
      const g = out.kinds[k[0]]; if (!g || !g.total) continue;
      res.groups.push({ kind: k[0], label: k[1], one: k[2], total: g.total, items: g.items });
      res.total += g.total;
    }
    res.lessons = out.lessons;
    // The kinds keep their order, with one exception: if the whole phrase is in a title or keyword of the best item of a later kind
    // and not of the first kind's best item, that later kind leads ("inverse square" lists the lesson on the inverse square law
    // before a tutorial that only has "inverse" in its title). A section that holds the phrase stays first: then a tutorial
    // that does not is passed in the same way.
    if (phrase && res.groups.length > 1) {
      const ph = g => !!(g.items[0] && g.items[0].phrase);
      let from = 0; while (from < res.groups.length && res.groups[from].kind === 'section' && ph(res.groups[from])) from++;
      if (from < res.groups.length && !ph(res.groups[from]) && (from === 0 || res.groups[from].kind === 'tutorial')) {
        const at = res.groups.findIndex((g, i) => i > from && ph(g));
        if (at > from) res.groups.splice(from, 0, res.groups.splice(at, 1)[0]);
      }
    }
    return res;
  }
  function run(ix, qw, phrase, role, o) {
    const n = qw.length, hit = new Array(n).fill(false), nL = ix.nL, nT = ix.nT;
    const maps = qw.map(q => textMap(ix, q.alts));
    maps.forEach((m, i) => { if (m.size) hit[i] = true; });
    const docs = titleDocs(ix), found = { section: [], setup: [], tutorial: [], lesson: [], text: [], question: [] };
    const other = rt => (role && !BL.serves({ roles: rt }, role) ? 1 : 0);
    for (const d of docs) {
      d.tordOrd = d.tord >= 0 ? nL + d.tord : -1;
      let s = scoreDoc(d, qw, hit, d.tord >= 0 ? maps : null, phrase);
      if (s > 0 && phrase && d.tord >= 0) {   // a phrase typed whole counts in a tutorial's steps as well as in its title
        if (d.B === undefined) d.B = lower(tutorialBody(ix.tuts[d.tord]));
        if (d.B.indexOf(phrase) >= 0) s += PHRASE_BODY;
      }
      if (s > 0) found[d.k].push({ d: d, score: s, byText: BY_TEXT, other: other(d.rt), n: d.n, ph: !!phrase && (d.T.s.indexOf(phrase) >= 0 || !!(d.K && d.K.s.indexOf(phrase) >= 0)) });
    }
    // texts: lesson sections and questions, from the words they hold (all words must be held)
    const cands = [];
    if (maps.length && maps.every(m => m.size)) {
      let base = maps[0]; for (const m of maps) if (m.size < base.size) base = m;
      for (const o2 of base.keys()) {
        if (o2 >= nL && o2 < nL + nT) continue;
        let s = 0; for (const m of maps) { const v = m.get(o2); if (v === undefined) { s = -1; break; } s += v; }
        if (s > 0) cands.push({ ord: o2, score: s });
      }
    }
    cands.sort((a, b) => b.score - a.score || a.ord - b.ord);
    const headSeen = new Set(found.lesson.map(x => x.d.route + '|' + x.d.title));
    const textOf = ord => {   // the live text of an ordinal, once
      let t = ix.cache.get(ord); if (t !== undefined) return t;
      if (ord < nL) { const la = ix.lessonAt[ord], p = lessonParts(la[0])[la[1]]; t = { mod: la[0], head: p.head, body: p.body }; }
      else { const q = ix.bank[ord - nL - nT]; t = { q: q, body: plain(q.q) }; }
      ix.cache.set(ord, t); return t;
    };
    let nText = 0, nQ = 0;
    const lessons = new Set(found.lesson.map(x => x.d.route));       // the lessons that match, however many of their passages do
    const roleOfTopic = t => (ix.topicRoles && ix.topicRoles[t]) || null;
    const S = BL.syllabus || {}, rolesOf = m => (S.rolesOf ? S.rolesOf(m) : m.roles) || null;
    const modTitle = id => { const m = ix.mods.find(x => x.id === id); return m ? str(m.title) || id : id; };
    const topN = Math.max(60, o.all ? 100 : 0);
    for (const c of cands) {
      if (c.ord < nL) {
        const la = ix.lessonAt[c.ord];
        lessons.add('module-' + la[0].id);
        if (nText >= topN) { nText++; continue; }
        const t = textOf(c.ord);
        if (t.head && headSeen.has('module-' + t.mod.id + '|' + t.head)) continue;
        nText++;
        let sc = c.score; if (phrase && lower(t.body).indexOf(phrase) >= 0) sc += PHRASE_BODY;
        found.text.push({ ord: c.ord, score: sc, other: other(rolesOf(la[0])), n: c.ord });
      } else {
        if (nQ >= topN) { nQ++; continue; }
        nQ++;
        const t = textOf(c.ord); let sc = c.score; if (phrase && lower(t.body).indexOf(phrase) >= 0) sc += PHRASE_BODY;
        found.question.push({ ord: c.ord, score: sc, other: other(roleOfTopic(t.q.t)), n: c.ord });
      }
    }
    const kinds = {};
    const per = k => (o.all ? 100 : typeof o.per === 'number' ? o.per : (o.per && o.per[k]) || 8);
    for (const k of Object.keys(found)) {
      const list = found[k]; if (!list.length) continue;
      list.sort((a, b) => a.other - b.other || b.score - a.score || a.n - b.n);
      const total = k === 'text' ? nText : k === 'question' ? nQ : list.length;
      const items = list.slice(0, per(k)).map(x => {
        if (x.d) {
          const d = x.d; let snippet = null;
          if (d.k === 'tutorial' && x.byText) snippet = snippetOf(tutorialBody(ix.tuts[d.tord]), qw);
          return { kind: k, title: d.title, sub: d.sub, route: d.route, href: '#' + d.route, score: x.score, other: !!x.other, snippet: snippet, phrase: !!x.ph, sec: d.sec };
        }
        const t = textOf(x.ord);
        if (t.mod) { const la = ix.lessonAt[x.ord], at = la ? la[1] - (overview(t.mod) ? 1 : 0) : -1; return { kind: k, title: t.head || str(t.mod.title) || t.mod.id, sub: str(t.mod.title) || t.mod.id, route: 'module-' + t.mod.id, href: '#module-' + t.mod.id, score: x.score, other: !!x.other, snippet: snippetOf(t.body, qw), sec: at, head: t.head || '' }; }
        const q = t.q, qid = str(q.id), route = 'questions' + (q.t && /^[a-z0-9-]+$/.test(q.t) ? '-' + q.t : ''), qroute = /^[a-z0-9-]+$/.test(qid) ? 'questions-' + qid : route;   // route: the topic's page; qroute: this question
        return { kind: k, title: t.body.length > 160 ? t.body.slice(0, 160) + '…' : t.body, sub: (q.kind === 'sa' ? 'Written' : q.kind === 'wp' ? 'Worked problem' : 'Multiple choice') + (q.t ? ', ' + modTitle(q.t) : ''), route: route, href: '#' + route, score: x.score, other: !!x.other, snippet: null, qid: qid, qroute: qroute, topic: str(q.t) };
      });
      kinds[k] = { total: total, items: items };
    }
    return { hit: hit, kinds: kinds, lessons: lessons.size };
  }

  BL.search = {
    search: search,
    rebuild() { DATA = null; DATA_KEY = ''; TITLES = null; VOCAB = null; TVOCAB = null; },
    size() { const ix = load(); return ix.nL + ix.nT + ix.nQ + titleDocs(ix).length; },
    info() { const ix = load(); return { source: ix.source, words: ix.words.length, lessonTexts: ix.nL, tutorials: ix.nT, questions: ix.nQ }; },
    exportIndex() { return serialise(makeIndex()); },     // build.mjs: the index as one JSON text
    KINDS: KINDS.map(k => ({ kind: k[0], label: k[1], one: k[2], icon: k[3] })),
    // a lesson opened at a place of it from elsewhere (a figure of the Library): { sec: number of the section, id: of a part in it, head: its
    // name }. The place is brought into view and takes the focus, without the mark of a search
    openAt(route, o) { BL.search.target = { route: route, sec: o.sec, id: o.id || '', words: [], head: o.head || '', quiet: true }; const at = BL.navSeq; BL.go(route); followTarget(at); },
    pending: '',
  };

  BL.addStyle('search', `
    .search-group { display: flex; flex-direction: column; gap: var(--sp-2); scroll-margin-top: calc(var(--top-h) + var(--sp-3)); }
    .search-group h2 { margin: var(--sp-2) 0 0; font-size: var(--t-l); display: flex; align-items: baseline; gap: var(--sp-2); }
    .search-group h2 .num { color: var(--ink-3); font-size: var(--t-s); }
    .search-group > .btn { align-self: flex-start; }
    .search-bar { display: flex; flex-wrap: wrap; gap: var(--sp-2) var(--sp-3); align-items: flex-end; margin: 0; }
    .search-bar > .ui-field { flex: 1 1 240px; max-width: 480px; }
    .search-bar .input { width: 100%; }
    #search-page .item-title { font-size: var(--t-m); overflow-wrap: anywhere; }
    #search-count { margin: 0; }
  `);
  const ICON = {}; KINDS.forEach(k => { ICON[k[0]] = k[3]; });
  const ROWS_FIRST = 10;      // rows of a kind shown before "Show all"
  // The words of a search in the address, and back. An address holds a to z, 0 to 9 and the hyphen only, so a letter of another script
  // is written as u and its four-digit code ("μ/ρ" is search-u03bc-u03c1) and read back as that letter. The point inside a number is written the same way ("1.25 MeV" is search-1u002e25-mev).
  const slug = q => {
    const s = q.toLowerCase().replace(/(\d)\.(?=\d)/g, '$1u002e').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/[^a-z0-9-]/gu, c => (c.length === 1 ? 'u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4) : '-')).replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '');
    return s.length <= 80 ? s : s.slice(0, 81).replace(/-[^-]*$/, '').slice(0, 80);
  };
  const unslug = a => a.replace(/(\d)u002e(?=\d)/g, '$1.').replace(/u(0[0-9a-f]{3})/g, (m, x) => { const c = String.fromCharCode(parseInt(x, 16)); return parseInt(x, 16) > 127 && /\p{L}/u.test(c) ? c : m; }).replace(/-/g, ' ');

  // One result as an item row: the section's glyph where the row has a section, else the kind's icon.
  function resultRow(it, kind) {
    const sec = kind === 'section' || kind === 'setup' ? it.route.split('-')[0] : '', snip = it.snippet;
    return BL.ui.item({ density: 'row', level: 3, glyph: sec && BL.meta && BL.meta(sec) ? sec : ICON[kind] || 'search', title: it.title.length > 160 ? it.title.slice(0, 160) + '…' : it.title,
      href: it.qroute ? '#' + it.qroute : it.href, meta: [it.sub, it.other ? 'other pathway' : ''], snippet: snip ? h('span', null, snip[0], snip[1] ? h('mark', { text: snip[1] }) : null, snip[2]) : null });
  }

  // The #search address is kept, so links and bookmarks still work: a results page from the same engine, with a box of its own.
  // Reached from the home page's box, or bare, it opens the palette (the one search over everything, Ctrl+K) as well.
  BL.views.search = {
    enter(root, arg) {
      const fromBox = !!BL.search.pending;
      let q = (BL.search.pending || (arg ? unslug(arg) : '')).trim(); BL.search.pending = '';
      const titleOf = t => (t ? 'Results for “' + t + '”' : 'Find anything in the syllabus');
      const page = BL.ui.page({ id: 'search-page', title: titleOf(q), eyebrow: 'Search', glyph: false, purpose: 'Sections, set-ups, tutorials, lessons and their text, and questions. Press Ctrl+K or / on any page to search from there.' });
      root.appendChild(page.root);
      const out = h('div', { class: 'stack', id: 'search-results' });
      const open = () => { if (BL.ui.palette) BL.ui.palette.open(q); };
      const box = h('input', { class: 'input', type: 'search', id: 'search-q', autocomplete: 'off', spellcheck: 'false' }); box.value = q;
      const form = h('form', { class: 'search-bar', role: 'search', id: 'search-form' }, BL.ui.field('Words to find', box, { id: 'search-q' }), h('button', { type: 'submit', class: 'btn primary', id: 'search-run', text: 'Search' }),
        BL.ui.button({ id: 'search-open', label: 'Search as you type', kind: 'quiet', icon: 'search', onClick: open }));
      form.addEventListener('submit', ev => {
        ev.preventDefault();
        q = box.value.trim();
        const t = BL.$('search-page-title'); if (t) t.textContent = titleOf(q);
        BL.link(slug(q) ? 'search-' + slug(q) : 'search', titleOf(q));
        BL.ui.announce(draw());
      });
      page.body.appendChild(form); page.body.appendChild(out);
      // the results for q; returns the sentence that says how many
      function draw() {
        BL.clear(out);
        if (!q) { out.appendChild(BL.ui.callout('note', h('p', { id: 'search-hint', text: 'The search covers sections, set-ups, tutorials, lessons and their text, and question stems.' }))); return 'Type the words to find.'; }
        const r = search(q, { all: true });
        if (!r.total) { const t = 'Nothing found for “' + q + '”. Try a shorter or different word.'; out.appendChild(BL.ui.callout('note', t, { id: 'search-none' })); return t; }
        const say = r.total + (r.total === 1 ? ' result' : ' results') + (r.corrected.length ? ', allowing for “' + r.corrected.map(c => c[0] + '” as “' + c[1]).join('”, “') + '”' : '');
        out.appendChild(h('p', { class: 'small muted', id: 'search-count', text: say }));
        for (const g of r.groups) {
          const list = h('div', { class: 'items rows' }, g.items.slice(0, ROWS_FIRST).map(it => resultRow(it, g.kind))), rest = g.items.slice(ROWS_FIRST);
          const more = rest.length ? BL.ui.button({ id: 'search-more-' + g.kind, label: g.items.length < g.total ? 'Show the best ' + g.items.length : 'Show all ' + g.total, kind: 'quiet', size: 'small', icon: 'chevron-down', onClick: (ev, b) => {
            const els = rest.map(it => resultRow(it, g.kind)); for (const e of els) list.appendChild(e);
            b.remove(); const a = els[0].querySelector('a'); if (a) a.focus();        // the button is gone: on to the first new row
          } }) : null;
          out.appendChild(h('section', { class: 'search-group', id: 'search-g-' + g.kind, 'aria-labelledby': 'search-g-' + g.kind + '-title' }, h('h2', { id: 'search-g-' + g.kind + '-title' }, g.label, ' ', h('span', { class: 'num', text: String(g.total) })), list, more));
        }
        return say;
      }
      draw();
      if (!q || fromBox) open();
    },
  };

  // ================================================================ exact targets: the passage of a lesson, a question, a practice mode
  // A row that opens a lesson at a passage hands the place over here: BL.search.target = { route, sec, words }. When the page has
  // been built, the passage (a lesson section, id syl-sec-<n>) is scrolled to, marked with a tag and its words underlined,
  // and said once through the announcer. The mark goes with the page: the next page is built afresh.
  const ui = BL.ui;
  let ARRIVE = 0;
  function noteTarget(it, w) {
    BL.search.target = it && it.sec >= 0 && /^module-/.test(it.route) ? { route: it.route, sec: it.sec, words: w || [], head: it.head || '' } : null;
  }
  function followTarget(seq0) {
    const t = BL.search.target; if (!t) return;
    const id = ++ARRIVE; let n = 0;
    const tick = () => {
      if (id !== ARRIVE || BL.search.target !== t) return;
      const view = BL.$('view'), el = BL.navSeq > seq0 && view ? view.querySelector('#syl-sec-' + t.sec) : null;
      if (el) { BL.search.target = null; markPassage(el, t); return; }
      if (++n < 60) setTimeout(tick, 50); else BL.search.target = null;
    };
    setTimeout(tick, 0);
  }
  function wrapWords(root, ws) {
    // a short word ("up", "dose") is underlined only as a whole word (or its plural), never inside a longer one ("upstream"); a longer
    // word may be the start of one, since the search finds words from their first letters
    const list = Array.from(new Set(ws.filter(w => w && w.length >= 2))).sort((a, b) => b.length - a.length).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (w.length <= 3 ? '(?=s?(?:[^a-z0-9µα-ω]|$))' : ''));
    if (!root || !list.length) return 0;
    const re = new RegExp('(^|[^a-z0-9µα-ω])(' + list.join('|') + ')', 'gi');
    const nodes = [];
    const walk = el => { for (const c of Array.from(el.childNodes || [])) { if (c.nodeType === 3) { if (c.nodeValue) nodes.push(c); } else if (c.nodeType === 1 && !/^(MARK|SCRIPT|STYLE|BUTTON|SVG)$/i.test(c.nodeName)) walk(c); } };
    walk(root);
    let made = 0;
    for (const nd of nodes) {
      if (made >= 24) break;
      const text = nd.nodeValue; re.lastIndex = 0;
      let last = 0, m, frag = null;
      while (made < 24 && (m = re.exec(text))) {
        const at = m.index + m[1].length;
        frag = frag || document.createDocumentFragment();
        frag.appendChild(document.createTextNode(text.slice(last, at)));
        frag.appendChild(h('mark', { class: 'search-mark', text: m[2] }));
        last = at + m[2].length; made++;
      }
      if (frag) { frag.appendChild(document.createTextNode(text.slice(last))); nd.parentNode.replaceChild(frag, nd); }
    }
    return made;
  }
  function markPassage(el, t) {
    for (const old of Array.from(document.querySelectorAll('.search-hit'))) old.classList.remove('search-hit');
    const head = el.querySelector('h3, h2'), name = (head && head.textContent) || t.head || 'this passage';
    if (t.quiet) {
      const at = (t.id && document.getElementById(t.id)) || el;
      try { at.setAttribute('tabindex', '-1'); at.scrollIntoView({ block: at !== el && at.offsetHeight < window.innerHeight * 0.7 ? 'center' : 'start' }); at.focus({ preventScroll: true }); ui.announce(name); } catch (e) { /* the lesson is open */ }
      return;
    }
    el.classList.add('search-hit');
    if (!el.querySelector('.search-hit-tag')) el.insertBefore(h('p', { class: 'search-hit-tag', text: 'Found by your search' }), el.firstChild);
    wrapWords(el, t.words || []);
    try { el.setAttribute('tabindex', '-1'); el.scrollIntoView({ block: 'start' }); el.focus({ preventScroll: true }); } catch (e) { /* the mark is still there */ }
    try { if (ui && ui.announce) ui.announce('Found by your search: ' + name); } catch (e) { /* a convenience */ }
  }
  // A question by its id (questions-<id>) and the practice modes that have no route of their own (questions-ten and the rest).
  // quiz.js builds the menu and keeps its sessions private, so the menu is built and the button of the mode, or the "Try" button
  // of the question found by its own words, is pressed. The quiz box searches only the topics that are ticked and that the chosen
  // pathway serves, and the palette lists a question from any topic: so for the one search the question's own topic counts as ticked
  // and the pathway as lifted (the quiz reads its two choices, quizOff and quizAllRoles, through BL.store.get; nothing is saved, and
  // the menu the trainee comes back to has the trainee's own choices). Where the question still cannot be found (the trainer cannot
  // show it), the question's own topic is entered, as #questions-<topic> does.
  const QMODE = { ten: 'go-ten', worked: 'go-wp', written: 'go-written', calc: 'go-calc', wrong: 'go-wrong', flagged: 'go-flagged', level: 'go-level' };
  const bankById = id => { for (const q of arr(BL.BANK)) if (q && str(q.id) === id) return q; return null; };
  // runs fn with the quiz's own two choices read as "this topic is ticked, every pathway served"; the store is put back in any case
  function withTopicTicked(topic, fn) {
    const store = BL.store, get = store.get;
    store.get = function (k, def) {
      const v = get.apply(store, arguments);
      if (k === 'quizAllRoles') return true;
      if (k === 'quizOff' && Array.isArray(v)) return v.filter(t => t !== topic);
      if (k === 'quizTopics' && Array.isArray(v)) return v.indexOf(topic) < 0 ? v.concat(topic) : v;   // an older save lists the topics that are ticked
      return v;
    };
    try { return fn(); } finally { store.get = get; }
  }
  if (BL.views.questions && !BL.views.questions.__byRow) {
    const QV = BL.views.questions, orig = QV.enter;
    QV.__byRow = true;
    // the whole stem is typed (the quiz search wants every word), and the hit is the one whose line is the stem itself: two stems can
    // share their first 60 characters, so a prefix of the line is not enough. The stem is typed as the quiz reads it (tags to spaces,
    // entities as written), so that a stem with "&amp;" or "&lt;" in it still finds itself. Gives true when the question was opened.
    const tryQuestion = (root, q) => {
      const stem = String(q.q).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(), want = plain(stem), box = root.querySelector('#quiz-search');
      if (!box) return false;
      box.value = stem;
      box.dispatchEvent(new Event('input', { bubbles: true }));
      const lines = Array.from(root.querySelectorAll('.quiz-hit')).map(el => ({ el: el, t: plain((el.querySelector('.small') || el).textContent).replace(/\s+/g, ' ').replace(/…$/, '').trim() })).filter(x => x.t && want.indexOf(x.t) === 0);
      const exact = lines.filter(x => x.t === want), pick = exact.length ? exact[0] : lines.sort((a, b) => b.t.length - a.t.length)[0];
      const go = pick && pick.el.querySelector('button');
      if (go) go.click();
      return !!go;
    };
    QV.enter = function (root, arg) {
      const mode = arg && QMODE[arg] ? QMODE[arg] : '', q = !mode && arg ? bankById(arg) : null;
      if (q) {
        let opened = false, r0;
        try { opened = withTopicTicked(str(q.t), () => { r0 = orig.call(this, root, ''); return tryQuestion(root, q); }); } catch (e) { console.error(e); }
        if (opened) return r0;
        // not shown by the trainer (a stem it does not take, or a copy of an id it already has): the question's own topic
        try { if (this.leave) this.leave(); BL.clear(root); } catch (e) { console.error(e); }
        return orig.call(this, root, str(q.t));
      }
      const r = orig.call(this, root, mode ? '' : arg);
      try { if (mode) { const b = root.querySelector('#' + mode); if (b) b.click(); } } catch (e) { console.error(e); }
      return r;
    };
  }

  // ================================================================ the palette
  const PAL_SRC = [], PAL_ACT = [];
  let palPreview = null, palSayT = 0;
  const PAL = { m: null, input: null, list: null, count: null, say: null, chips: null, pane: null, items: [], shown: [], groups: [], active: 0, opener: null, scope: 'all' };
  const metaOf = id => { try { return BL.meta ? BL.meta(id) : null; } catch (e) { return null; } };
  const splitRoute = r => { const m = /^([a-z]+)(?:-([a-z0-9-]+))?$/.exec(str(r)); return m ? { name: m[1], arg: m[2] || '' } : null; };
  const secTitle = id => { const m = metaOf(id); if (m && m.title) return m.title; const s = BL.sections(null, true).find(x => x.id === id); return s ? s.title : ''; };
  const hasView = id => !!(BL.views && BL.views[id]);
  const kindWord = id => { const m = metaOf(id), k = m && m.kind; return k === 'simulator' ? 'Lab' : k === 'reference' ? 'Reference' : k === 'reading' ? 'Reading' : k === 'planner' ? 'Planner' : k === 'assessment' ? 'Assessment' : 'Section'; };
  const ago = t => { const d = Math.floor((Date.now() - t) / 86400000); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 14 ? d + ' days ago' : d < 60 ? Math.round(d / 7) + ' weeks ago' : 'a while ago'; };
  const total = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const iconOk = n => !!(ui.ICONS && ui.ICONS.indexOf(n) >= 0);
  // what a route opens, for the empty state: { kind, title, sub, glyph, icon }
  function routeInfo(route) {
    const r = splitRoute(route); if (!r) return null;
    const find = list => arr(list).find(y => y && y.id === r.arg) || null;
    if (r.name === 'module' && r.arg) { const m = find(BL.MODULES); return m ? { kind: 'Lesson', title: str(m.title) || m.id, sub: 'Lesson', icon: 'book' } : null; }
    if (r.name === 'tutorial' && r.arg) { const t = find(BL.TUTORIALS); return t ? { kind: 'Tutorial', title: str(t.title) || t.id, sub: 'Tutorial', icon: 'flask' } : null; }
    if (r.name === 'assignment' && r.arg) { const a = find(BL.ASSIGNMENTS); return a ? { kind: 'Assignment', title: str(a.title), sub: 'Assignment', icon: 'clipboard' } : null; }
    if (r.name === 'challenge' && r.arg) { const c = find(BL.G && BL.G.LEVELS); return c ? { kind: 'Challenge', title: str(c.title), sub: 'Challenge', icon: 'target' } : null; }
    if (r.name === 'labs') return { kind: 'Section', title: 'All labs', sub: 'Every lab and set-up', icon: 'labs' };
    if (!hasView(r.name) || r.name === 'lost') return null;
    const sec = secTitle(r.name);
    if (r.arg) { const p = find(BL.PRESETS && BL.PRESETS[r.name]); if (p) return { kind: 'Set-up', title: str(p.title || p.id), sub: 'Set-up · ' + (sec || r.name), glyph: r.name, icon: 'settings' }; }
    if (!sec) return null;
    const ms = metaOf(r.name);
    return { kind: 'Section', title: sec, sub: kindWord(r.name) + (ms && ms.setups ? ' · ' + total(ms.setups, 'set-up', 'set-ups') : ''), glyph: r.name, icon: 'labs' };
  }
  // ---- scoring of the rows that do not come from the engine (sources and actions): every word must match, in the title, the words or the sub
  const qWords = qt => { let t = words(qt); if (t.some(w => !STOP.has(w))) t = t.filter(w => !STOP.has(w)); return t; };
  function scoreRow(r, qw) {
    if (!qw.length) return 1;
    r._T = r._T || field(r.title); r._K = r._K || field(r.words || ''); r._S = r._S || field(r.sub || '');
    let sum = 0, strong = true;
    for (const w of qw) {
      let best = 0, top = 0;
      for (const a of variants(w)) for (const f of [[r._T, 100], [r._K, 80], [r._S, 25]]) { const v = tier(f[0], a); if (v) { best = Math.max(best, f[1] * TF[v]); if (f[1] > 25) top = Math.max(top, v); } }
      if (!best) return 0;
      if (top < 3) strong = false;
      sum += best;
    }
    r.strong = strong;
    const v = sum - Math.min(8, r.title.length / 15);
    return r.use ? Math.max(0.5, v * 0.3) : v;   // an action that would change nothing now follows the others that match
  }
  const rowOf = o => Object.assign({ kind: 'Section', title: '', sub: '', route: '', icon: '', glyph: '', snippet: null, sec: -1, words: null }, o);
  function actionRows() {
    const out = [];
    for (const a of PAL_ACT) {
      let on = true, now = false;
      try { on = !a.when || !!a.when(); } catch (e) { on = true; }
      try { now = !!(a.use && a.use()); } catch (e) { now = false; }
      if (on) out.push(rowOf({ kind: 'Action', title: a.label, sub: now ? 'In use now' : a.sub || '', route: 'action-' + a.id, run: a.run, keys: a.keys, words: a.words || '', icon: a.icon || 'bolt', id: a.id, use: now }));
    }
    return out;
  }
  function sourceRows() {
    const out = [];
    for (const fn of PAL_SRC) { try { for (const r of fn() || []) if (r && r.title && (r.route || r.run)) out.push(rowOf({ kind: r.kind || 'Section', title: str(r.title), sub: str(r.sub), route: str(r.route) || 'action-source', run: r.run, words: str(r.words), glyph: r.glyph || '', icon: r.icon || '', pv: r.preview || null })); } catch (e) { console.error(e); } }
    return out;
  }
  const GROUP_OF = { Section: 'section', 'Set-up': 'setup', Page: 'page', Tutorial: 'tutorial', Lesson: 'lesson', 'Lesson text': 'lesson', Question: 'question', Mission: 'task', Challenge: 'task', Assignment: 'task', Action: 'action' };
  const GROUP_LABEL = { section: 'Sections', setup: 'Set-ups', page: 'Pages', tutorial: 'Tutorials', lesson: 'Lessons', task: 'Missions and challenges', question: 'Questions', action: 'Actions' };
  const GROUP_RANK = { section: 1, setup: 2, page: 3, tutorial: 4, lesson: 5, task: 6, question: 7, action: 8 };
  const groupKey = kind => GROUP_OF[kind] || str(kind).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const groupLabel = (key, kind) => GROUP_LABEL[key] || (str(kind) + 's');
  const KIND_WORD = { section: 'Section', setup: 'Set-up', tutorial: 'Tutorial', lesson: 'Lesson', text: 'Lesson', question: 'Question' };
  const PER = { section: 5, setup: 6, tutorial: 4, lesson: 5, text: 8, question: 5 };
  // one row for each lesson, however many of its passages match: the best of them leads and says how many more there are
  function lessonRows(items, qw) {
    const by = new Map(), order = [];
    for (const it of items) {
      let g = by.get(it.route);
      if (!g) { g = { best: it, n: 0, text: null }; by.set(it.route, g); order.push(g); }
      g.n++;
      if (it.score > g.best.score) g.best = it;
      if (it.snippet && (!g.text || it.score > g.text.score)) g.text = it;
    }
    const ix = load();
    return order.map(g => {
      const b = g.best, mod = ix.mods.find(m => 'module-' + m.id === b.route) || null, mt = mod ? str(mod.title) || mod.id : b.sub || b.title;
      const parts = mod ? arr(mod.lesson) : [];
      // the passage: the best hit's own section, or (for a hit on the module title) the section of the best text hit
      let sec = typeof b.sec === 'number' ? b.sec : -1;
      if (sec < 0 && g.text && typeof g.text.sec === 'number') sec = g.text.sec;
      const head = sec >= 0 && Array.isArray(parts[sec]) ? str(parts[sec][0]) : '';
      const more = g.n - 1, tx = g.text || b;
      return rowOf({ kind: 'Lesson', title: sec >= 0 && head ? head : mt, route: b.route, sec: sec, head: head, icon: 'book', score: b.score, words: qw, snippet: tx.snippet || null, other: !!b.other,
        sub: (sec >= 0 && head ? mt + ' · section ' + (sec + 1) : 'Lesson') + (more > 0 ? ' · ' + total(more, 'more match', 'more matches') : '') });
    });
  }
  function engineGroups(qt, only) {
    const res = { groups: [], corrected: [], lead: '' };
    let r = null;
    try { r = search(qt, { per: PER }); } catch (e) { console.error(e); return res; }
    res.corrected = r.corrected || [];
    const qw = qWords(qt).concat(res.corrected.map(c => c[1]));
    const lessonItems = []; let lessonAt = -1;
    for (const g of r.groups) {
      if (only && only.indexOf(g.kind) < 0) continue;
      if (g.kind === 'lesson' || g.kind === 'text') {
        for (const it of g.items) lessonItems.push(it);
        if (lessonAt < 0) { lessonAt = res.groups.length; res.groups.push({ key: 'lesson', kind: 'Lesson', rows: null, total: 0 }); }
        res.groups[lessonAt].total = r.lessons; continue;      // the group shows one row a lesson, so it counts lessons, not passages
      }
      const rows = g.items.map(it => {
        if (g.kind === 'section') return rowOf({ kind: 'Section', title: it.title, sub: it.sub, route: it.route, glyph: it.route, icon: 'labs', score: it.score, other: it.other });
        if (g.kind === 'setup') return rowOf({ kind: 'Set-up', title: it.title, sub: it.sub, route: it.route, glyph: it.route.split('-')[0], icon: 'settings', score: it.score, other: it.other });
        if (g.kind === 'tutorial') return rowOf({ kind: 'Tutorial', title: it.title, sub: it.sub, route: it.route, icon: 'flask', snippet: it.snippet, words: qw, score: it.score, other: it.other });
        return rowOf({ kind: 'Question', title: it.title, sub: it.sub, route: it.qroute || it.route, icon: 'help', qid: it.qid, topic: it.topic, score: it.score, other: it.other });
      });
      res.groups.push({ key: groupKey(KIND_WORD[g.kind]), kind: KIND_WORD[g.kind], rows: rows, total: g.total });
    }
    if (lessonAt >= 0) res.groups[lessonAt].rows = lessonRows(lessonItems, qw).slice(0, PER.lesson);
    res.lead = r.groups.length ? groupKey(KIND_WORD[r.groups[0].kind]) : '';
    return res;
  }
  // the typed words, and the scope its first character picks: > actions, @ set-ups, # lessons, ? questions
  const SCOPES = [['all', 'All', ''], ['actions', 'Actions', '>'], ['setups', 'Set-ups', '@'], ['lessons', 'Lessons', '#'], ['questions', 'Questions', '?']];
  function scopeOf(v) {
    const s = str(v), c = s.charAt(0), hit = SCOPES.find(x => x[2] && x[2] === c);
    return hit ? { name: hit[0], rest: s.slice(1), ch: c } : { name: 'all', rest: s, ch: '' };
  }
  const SCOPE_KINDS = { setups: ['section', 'setup'], lessons: ['lesson', 'text', 'tutorial'], questions: ['question'] };
  const SCOPE_GROUPS = { setups: ['section', 'setup'], lessons: ['lesson', 'tutorial'], questions: ['question'] };
  function findGroups(sc, qt) {
    const out = { groups: [], corrected: [], total: 0 }, qw = qWords(qt);
    const only = SCOPE_KINDS[sc.name] || null, onlyG = SCOPE_GROUPS[sc.name] || null;
    if (sc.name === 'all' || sc.name === 'actions') {
      const a = actionRows().map(r => [scoreRow(r, qw), r]).filter(x => x[0] > 0).sort((x, y) => y[0] - x[0]);
      if (a.length) out.groups.push({ key: 'action', kind: 'Action', rows: a.slice(0, sc.name === 'actions' ? 12 : 4).map(x => x[1]), total: a.length, lead: sc.name === 'actions' || (qw.length <= 3 && a[0][1].strong) });
    }
    if (sc.name === 'actions') { out.total = out.groups.reduce((n, g) => n + g.rows.length, 0); return out; }
    let eg = { groups: [], corrected: [], lead: '' };
    if (qw.length) eg = engineGroups(qt, only);
    out.corrected = eg.corrected;
    const byKey = {};
    for (const g of eg.groups) { byKey[g.key] = g; out.groups.push(g); }
    // rows from sources (pages, missions, challenges, assignments and whatever else is registered): their own groups, or a group of the engine
    const sr = sourceRows().map(r => [scoreRow(r, qw), r]).filter(x => x[0] > 0 && (!onlyG || onlyG.indexOf(groupKey(x[1].kind)) >= 0)).sort((x, y) => y[0] - x[0]);
    for (const x of sr) {
      const k = groupKey(x[1].kind); let g = byKey[k];
      if (!g) { g = byKey[k] = { key: k, kind: x[1].kind, rows: [], total: 0 }; out.groups.push(g); }
      g.total++; if (g.rows.length < (k === 'task' ? 4 : 5)) g.rows.push(x[1]);
    }
    out.groups = out.groups.filter(g => g.rows && g.rows.length);
    // the order: the actions first when the words name them outright; then by rank, except that the kind the engine put first (a phrase found whole in a title) keeps its lead
    const rank = g => (g.lead ? 0 : g.key === eg.lead ? 0.5 : GROUP_RANK[g.key] || 9);
    out.groups.sort((a, b) => rank(a) - rank(b));
    out.total = out.groups.reduce((n, g) => n + g.rows.length, 0);
    return out;
  }
  // ---- the empty state: Continue, Pinned and Recent; four starts for a newcomer
  function dueRow() {
    let n = 0; try { n = BL.quizDue ? BL.quizDue() : 0; } catch (e) { n = 0; }
    return n > 0 && hasView('questions') ? rowOf({ kind: 'Action', title: 'Review the ' + total(n, 'question that is', 'questions that are') + ' due', sub: 'Questions · spaced review', route: 'questions-due', icon: 'repeat' }) : null;
  }
  function recentRows(skip) {
    const out = [], seen = new Set(skip);
    try { const cur = BL.route(); seen.add(cur.name + (cur.arg ? '-' + cur.arg : '')); } catch (e) { /* no current page */ }
    seen.add('home'); seen.add('labs');
    for (const v of BL.visits ? BL.visits() : []) {
      if (out.length >= 4) break;
      if (seen.has(v.r) || /^(lost$|questions-)/.test(v.r) || (v.d !== null && v.d !== undefined && v.d < 5000)) continue;
      const i = routeInfo(v.r); if (!i) continue;
      seen.add(v.r); out.push(rowOf({ kind: i.kind, title: i.title, sub: i.sub + ' · ' + ago(v.t), route: v.r, glyph: i.glyph || '', icon: i.icon }));
    }
    return out;
  }
  function startRows() {
    const out = [], role = BL.role ? BL.role() : null;
    let first = null;
    try { first = BL.syllabus && BL.syllabus.flat ? BL.syllabus.flat(role || 'romp')[0] : null; } catch (e) { first = null; }
    first = first || arr(BL.MODULES).find(x => x && BL.serves(x)) || arr(BL.MODULES)[0];
    if (first && hasView('module')) {
      const wc = arr(first.lesson).reduce((a, s) => a + plain(Array.isArray(s) ? s[1] : s).split(/\s+/).filter(Boolean).length, 0);
      out.push(rowOf({ kind: 'Lesson', title: 'Read your first lesson: ' + (str(first.title) || first.id), sub: 'Lesson' + (wc ? ' · about ' + Math.max(1, Math.round(wc / 200)) + ' minutes' : ''), route: 'module-' + first.id, icon: 'book' }));
    }
    let feat = null; try { feat = BL.syllabus && BL.syllabus.featured ? BL.syllabus.featured(role || 'romp', 1)[0] : null; } catch (e) { feat = null; }
    const fid = feat && (feat.id || feat);
    if (fid && hasView(fid)) { const pr = arr(BL.PRESETS && BL.PRESETS[fid])[0]; out.push(rowOf({ kind: pr ? 'Set-up' : 'Section', title: 'Run your first lab: ' + secTitle(fid), sub: pr ? 'Set-up · ' + str(pr.title || pr.id) : kindWord(fid), route: fid + (pr && pr.id ? '-' + pr.id : ''), glyph: fid, icon: 'labs' })); }
    if (hasView('questions')) out.push(rowOf({ kind: 'Action', title: 'Answer ten questions', sub: 'Quick ten · explained as you go', route: 'questions-ten', icon: 'bolt' }));
    if (!role && hasView('role')) out.push(rowOf({ kind: 'Action', title: 'Choose your pathway', sub: 'It decides which lessons and labs come first', route: 'role', icon: 'compass' }));
    else if (hasView('labs')) out.push(rowOf({ kind: 'Section', title: 'See every lab', sub: 'All labs · every set-up in one place', route: 'labs', icon: 'labs' }));
    return out.slice(0, 4);
  }
  function emptyGroups() {
    const groups = [], res = BL.resume ? BL.resume() : null;
    const resRow = res ? (() => { const i = routeInfo(res.r) || { kind: 'Section', title: res.name, sub: '', icon: 'next' }; return rowOf({ kind: i.kind, title: res.name || i.title, sub: (i.sub ? i.sub + ' · ' : '') + ago(res.t), route: res.r, glyph: i.glyph || '', icon: i.icon || 'next' }); })() : null;
    const due = dueRow(), pins = BL.pins ? BL.pins.list().filter(hasView) : [];
    const cont = [resRow, due].filter(Boolean);
    const pinned = pins.filter(id => !res || res.r !== id).slice(0, 4).map(id => { const m = metaOf(id); return rowOf({ kind: 'Section', title: secTitle(id), sub: kindWord(id) + (m && m.setups ? ' · ' + total(m.setups, 'set-up', 'set-ups') : ''), route: id, glyph: id, icon: 'labs' }); });
    const recent = recentRows([res ? res.r : ''].concat(pinned.map(r => r.route)));   // each place once: Continue, then Pinned, then Recent
    if (!cont.length && !pinned.length && !recent.length) groups.push({ key: 'start', kind: 'Start', label: 'Start here', rows: startRows() });
    else {
      if (cont.length) groups.push({ key: 'continue', kind: 'Continue', label: 'Continue', rows: cont });
      if (pinned.length) groups.push({ key: 'pinned', kind: 'Pinned', label: 'Pinned', rows: pinned });
      if (recent.length) groups.push({ key: 'recent', kind: 'Recent', label: 'Recent', rows: recent });
    }
    return groups;
  }
  // ---- drawing
  function markText(text, qw) {
    text = str(text);
    if (!qw || !qw.length) return [text];
    const lo = lower(text), spans = [];
    for (const w0 of qw) for (const w of variants(w0)) { const p = atWord(lo, w); if (p >= 0) { spans.push([p, p + w.length]); break; } }
    if (!spans.length) return [text];
    spans.sort((a, b) => a[0] - b[0]);
    const merged = []; for (const s of spans) { const l = merged[merged.length - 1]; if (l && s[0] <= l[1]) l[1] = Math.max(l[1], s[1]); else merged.push(s.slice()); }
    const out = []; let at = 0;
    for (const s of merged) { if (s[0] > at) out.push(text.slice(at, s[0])); out.push(h('mark', { text: text.slice(s[0], s[1]) })); at = s[1]; }
    if (at < text.length) out.push(text.slice(at));
    return out;
  }
  function visual(row) {
    if (row.glyph && BL.litWindow && metaOf(row.glyph)) return h('span', { class: 'cmdk-ic is-lit', 'aria-hidden': 'true' }, BL.litWindow(row.glyph, { size: 36 }));
    return h('span', { class: 'cmdk-ic', 'aria-hidden': 'true' }, ui.icon(iconOk(row.icon) ? row.icon : 'search', { size: 20 }));
  }
  // the count is said once for each settled query (after a short wait), through the one live region of the dialog
  function say(text) {
    clearTimeout(palSayT);
    if (!PAL.say) return;
    if (!text) { PAL.say.textContent = ''; return; }
    palSayT = setTimeout(() => { if (PAL.say) PAL.say.textContent = text; }, 350);
  }
  function render() {
    const sc = scopeOf(PAL.input.value), qt = sc.rest.trim(), qw = qWords(qt);
    PAL.scope = sc.name;
    let groups, note = '', nres = 0;
    if (!qt && sc.name === 'all') groups = emptyGroups();
    else if (!qt && sc.name !== 'actions') groups = [];
    else {
      const f = findGroups(sc, qt);
      groups = f.groups.map(g => ({ key: g.key, kind: g.kind, label: groupLabel(g.key, g.kind), rows: g.rows, total: g.total }));
      if (f.corrected.length) note = 'Showing results for ' + f.corrected.map(c => '“' + c[1] + '”').join(', ') + ' (you typed ' + f.corrected.map(c => '“' + c[0] + '”').join(', ') + ').';
      nres = f.groups.reduce((n, g) => n + Math.max(g.total || 0, g.rows.length), 0);
    }
    PAL.groups = groups;
    PAL.shown = []; for (const g of groups) for (const r of g.rows) PAL.shown.push(r);
    PAL.active = Math.min(PAL.active, Math.max(0, PAL.shown.length - 1));
    BL.clear(PAL.list);
    if (note) PAL.list.appendChild(h('li', { class: 'cmdk-note', role: 'presentation', text: note }));
    if (!PAL.shown.length) {
      PAL.list.appendChild(h('li', { class: 'cmdk-empty', role: 'presentation', text: qt ? 'Nothing matches “' + qt + '”. Try fewer words or another spelling.' : sc.name === 'setups' ? 'Type the name of a lab or a set-up. For example: water tank, 6 MV depth dose.' : sc.name === 'lessons' ? 'Type a topic to find lessons and tutorials. For example: inverse square.' : sc.name === 'questions' ? 'Type words from a question. For example: gamma index.' : 'Type to search sections, set-ups, tutorials, lessons and questions.' }));
    }
    let i = 0, gi = 0;
    for (const g of groups) {
      // the group's name is read with its first row (aria-describedby), so a listener hears Continue, Pinned, Recent or Actions
      const hid = 'cmdk-h-' + gi++;
      PAL.list.appendChild(h('li', { class: 'cmdk-h', role: 'presentation' }, h('span', { id: hid, text: g.label }), h('span', { class: 'num', text: qt && g.total > g.rows.length ? g.rows.length + ' of ' + g.total : String(g.rows.length) })));
      let firstRow = true;
      for (const it of g.rows) { const o = optionOf(it, i, qw); if (firstRow) { o.setAttribute('aria-describedby', hid); firstRow = false; } PAL.list.appendChild(o); i++; }
    }
    PAL.input.setAttribute('aria-expanded', String(PAL.shown.length > 0));
    paintChips();
    palMark(true);
    const n = PAL.shown.length;
    if (qt || sc.name === 'actions') {
      // the rows shown, and how many matches there are in all when each group shows only its best
      PAL.count.textContent = nres > n ? n + ' shown of ' + nres + ' matches' : n + (n === 1 ? ' result' : ' results');
      say(PAL.count.textContent + (note ? '. ' + note : ''));
    } else {
      PAL.count.textContent = PAL.groups[0] && PAL.groups[0].key === 'start' ? 'Four ways to start' : total(n, 'place', 'places');
      say('');
    }
  }
  function optionOf(it, i, qw) {
    const sn = it.snippet;
    const li = h('li', { role: 'option', id: 'cmdk-opt-' + i, class: 'cmdk-opt', 'aria-selected': String(i === PAL.active), 'data-route': it.route, 'data-kind': it.kind },
      visual(it),
      h('span', { class: 'cmdk-main' }, h('span', { class: 'cmdk-title' }, markText(it.title, it.kind === 'Question' ? [] : qw)), it.sub ? h('span', { class: 'cmdk-sub', text: it.sub }) : null,
        sn ? h('span', { class: 'cmdk-snip' }, sn[0], sn[1] ? h('mark', { text: sn[1] }) : null, sn[2]) : null),
      h('span', { class: 'cmdk-end' }, it.keys && it.kind === 'Action' ? h('kbd', { class: 'cmdk-keycap', text: str(it.keys) }) : null, h('span', { class: 'cmdk-kind', text: it.kind }),
        h('span', { class: 'cmdk-open', 'aria-hidden': 'true', text: it.kind === 'Action' || typeof it.run === 'function' ? 'Run ⏎' : 'Open ⏎' })));
    li.addEventListener('pointermove', () => { if (PAL.active !== i) { PAL.active = i; palMark(true); } });
    li.addEventListener('click', () => go(i));
    return li;
  }
  function palMark(still) {
    for (const li of PAL.list.children) {
      if (li.getAttribute('role') !== 'option') continue;
      const i = +String(li.id || '').replace('cmdk-opt-', '');
      li.setAttribute('aria-selected', String(i === PAL.active));
      if (i === PAL.active && !still) { try { li.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ } }
    }
    if (PAL.shown.length) PAL.input.setAttribute('aria-activedescendant', 'cmdk-opt-' + PAL.active); else PAL.input.removeAttribute('aria-activedescendant');
    const row = PAL.shown[PAL.active] || null;
    paintPane(row);
    if (palPreview) { try { palPreview(row); } catch (e) { console.error(e); } }
  }
  function go(i) {
    const it = PAL.shown[i]; if (!it) return;
    const typed = PAL.input.value, w = it.words && it.words.length && typeof it.words !== 'string' ? it.words : qWords(scopeOf(typed).rest);
    if (typeof it.run === 'function') { PAL.m.close('go'); try { it.run(it); } catch (e) { console.error(e); } return; }
    if (!/^action-/.test(it.route)) {
      const old = BL.store.get('cmdkRecent', []);
      BL.store.set('cmdkRecent', [{ r: it.route, k: it.kind, t: it.title.length > 90 ? it.title.slice(0, 90) + '…' : it.title, s: it.sub || '' }].concat((Array.isArray(old) ? old : []).filter(x => x && x.r !== it.route && !/^action-/.test(String(x.r)))).slice(0, 8));
    }
    PAL.m.close('go');
    noteTarget(it, w);
    const seq0 = BL.navSeq;
    BL.go(it.route);
    followTarget(seq0);
  }
  // ---- scope chips: the first character of the box is the scope; a chip writes or removes it
  function setScope(name) {
    const sc = scopeOf(PAL.input.value), hit = SCOPES.find(x => x[0] === name) || SCOPES[0];
    PAL.input.value = hit[2] + sc.rest; PAL.active = 0; render();
    try { PAL.input.focus(); } catch (e) { /* the chip keeps it */ }
  }
  function paintChips() {
    if (!PAL.chips) return;
    for (const b of PAL.chips.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.getAttribute('data-scope') === PAL.scope));
  }
  // ---- the preview pane (the medium tier and up): what the row in focus opens
  const paneOn = () => { try { return ui.tier() !== 'compact'; } catch (e) { return false; } };
  function previewOf(row) {
    if (!row) return null;
    if (row.pv) return row.pv;
    const r = splitRoute(row.route), m = r ? metaOf(r.name) : null;
    if (row.kind === 'Section' && m) return { glyph: r.name, eyebrow: kindWord(r.name), title: row.title, body: m.blurb, facts: [m.setups ? total(m.setups, 'set-up', 'set-ups') : '', m.missions ? total(m.missions, 'mission', 'missions') : '', m.has3d ? '3D view' : ''].filter(Boolean) };
    if (row.kind === 'Set-up' && r) { const p = arr(BL.PRESETS && BL.PRESETS[r.name]).find(x => x && x.id === r.arg); return { glyph: r.name, eyebrow: 'Set-up', title: row.title, body: plain(p && p.blurb) || ('Opens ' + (secTitle(r.name) || r.name) + ' with this set-up loaded.'), facts: [secTitle(r.name)].filter(Boolean) }; }
    if (row.kind === 'Lesson' && r) {
      const mod = arr(BL.MODULES).find(x => x && x.id === r.arg), sn = row.snippet ? row.snippet.join('') : '';
      return { icon: 'book', eyebrow: 'Lesson', title: row.title, body: sn || plain(mod && mod.blurb), facts: [row.sec >= 0 ? 'Opens at this passage' : '', mod ? total(arr(mod.lesson).length, 'section', 'sections') : ''].filter(Boolean) };
    }
    if (row.kind === 'Question') { const q = bankById(row.qid || ''); return { icon: 'help', eyebrow: 'Question', title: q ? plain(q.q) : row.title, body: '', facts: [row.sub, 'Opens this question'].filter(Boolean) }; }
    if (row.kind === 'Tutorial' && r) { const t = arr(BL.TUTORIALS).find(x => x && x.id === r.arg); return { icon: 'flask', eyebrow: 'Tutorial', title: row.title, body: plain(t && t.summary), facts: [t && t.minutes ? t.minutes + ' minutes' : '', t ? total(arr(t.steps).length, 'step', 'steps') : ''].filter(Boolean) }; }
    return { icon: row.icon || 'bolt', eyebrow: row.kind, title: row.title, body: row.sub, facts: [] };
  }
  function paintPane(row) {
    const p = PAL.pane; if (!p) return;
    const on = paneOn(); p.hidden = !on;
    if (PAL.m) PAL.m.el.classList.toggle('has-preview', on);
    if (!on) return;
    BL.clear(p);
    const pv = previewOf(row);
    if (!pv) { p.appendChild(h('p', { class: 'cmdk-pv-none', text: 'Nothing selected' })); return; }
    p.appendChild(pv.glyph && BL.litWindow && metaOf(pv.glyph) ? h('span', { class: 'cmdk-pv-ic is-lit' }, BL.litWindow(pv.glyph, { size: 148 })) : h('span', { class: 'cmdk-pv-ic' }, ui.icon(iconOk(pv.icon) ? pv.icon : 'search', { size: 32 })));
    p.appendChild(h('p', { class: 'cmdk-pv-eye', text: pv.eyebrow || '' }));
    p.appendChild(h('p', { class: 'cmdk-pv-title', text: pv.title || '' }));
    if (pv.body) p.appendChild(h('p', { class: 'cmdk-pv-body', text: pv.body.length > 420 ? pv.body.slice(0, 420) + '…' : pv.body }));
    if (pv.facts && pv.facts.length) p.appendChild(h('p', { class: 'cmdk-pv-facts', text: pv.facts.join(' · ') }));
  }
  // ---- the palette object
  // the box's hint: the whole list of what it finds; shorter on a phone, and just "Search" at 125 % text and above
  function hint() {
    let big = false, small = false;
    try { big = parseFloat(document.documentElement.getAttribute('data-text')) >= 125; } catch (e) { big = false; }
    try { small = ui.tier() === 'compact' || window.innerWidth < 560; } catch (e) { small = false; }
    return big ? 'Search' : small ? 'Search or jump to' : 'Search labs, set-ups, lessons, questions and actions';
  }
  function build() {
    const mac = /Mac|iPhone|iPad/.test(String(navigator.platform || navigator.userAgent || '')), K = mac ? '⌘ K' : 'Ctrl K';
    PAL.input = h('input', { class: 'cmdk-input', id: 'cmdk-input', type: 'text', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'cmdk-list', 'aria-haspopup': 'listbox', 'aria-autocomplete': 'list', autocomplete: 'off', spellcheck: 'false', placeholder: 'Search labs, set-ups, lessons, questions and actions', 'aria-label': 'Search Beamline Lab' });
    PAL.list = h('ul', { class: 'cmdk-list', id: 'cmdk-list', role: 'listbox', 'aria-label': 'Results' });
    PAL.count = h('span', { class: 'cmdk-count' });
    PAL.say = h('span', { class: 'sr', id: 'cmdk-say', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
    PAL.chips = h('div', { class: 'cmdk-scope', role: 'group', 'aria-label': 'Search in' }, SCOPES.map(s => {
      const b = h('button', { type: 'button', class: 'cmdk-chip', id: 'cmdk-scope-' + s[0], 'data-scope': s[0], 'aria-pressed': String(s[0] === 'all') }, h('span', { text: s[1] }), s[2] ? h('kbd', { 'aria-hidden': 'true', text: s[2] }) : null);
      b.addEventListener('click', () => setScope(s[0]));
      return b;
    }));
    PAL.pane = h('aside', { class: 'cmdk-preview', id: 'cmdk-preview', 'aria-label': 'Preview', hidden: true });
    PAL.input.addEventListener('input', () => { PAL.active = 0; render(); });
    PAL.input.addEventListener('keydown', ev => {
      const n = PAL.shown.length;
      if (ev.key === 'ArrowDown') { ev.preventDefault(); if (n) { PAL.active = (PAL.active + 1) % n; palMark(); } }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); if (n) { PAL.active = (PAL.active - 1 + n) % n; palMark(); } }
      else if (ev.key === 'PageDown' || ev.key === 'PageUp') {
        ev.preventDefault();
        if (n) {
          const starts = []; let k = 0; for (const g of PAL.groups) { starts.push(k); k += g.rows.length; }
          let gi = 0; for (let j = 0; j < starts.length; j++) if (PAL.active >= starts[j]) gi = j;
          gi = ev.key === 'PageDown' ? (gi + 1) % starts.length : (gi - 1 + starts.length) % starts.length;
          PAL.active = starts[gi]; palMark();
        }
      }
      else if (ev.key === 'Enter') { ev.preventDefault(); go(PAL.active); }
      else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); PAL.m.close('escape'); }
      else if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && String(ev.key).toLowerCase() === 'k') { ev.preventDefault(); PAL.m.close('escape'); }
    });
    const keys = [['↑ ↓', 'move'], ['Enter', 'open'], ['Esc', 'close'], [K, 'open or close'], ['/', 'open'], ['?', 'all shortcuts']];
    const foot = h('div', { class: 'cmdk-foot' }, h('ul', { class: 'cmdk-keys', 'aria-label': 'Keyboard shortcuts' }, keys.map(k => h('li', null, h('kbd', { text: k[0] }), ' ' + k[1]))), PAL.count, PAL.say);
    const body = h('div', { class: 'cmdk' }, h('div', { class: 'cmdk-search' }, ui.icon('search'), PAL.input, h('kbd', { class: 'cmdk-esc', 'aria-hidden': 'true', text: 'Esc' })), PAL.chips, h('div', { class: 'cmdk-body' }, PAL.list, PAL.pane), foot);
    PAL.m = ui.modal({ id: 'cmdk', title: 'Search', onClose: why => { const o = PAL.opener; PAL.opener = null; if (why !== 'go' && o && o !== document.body && o.isConnected !== false && document.activeElement !== o) { try { o.focus(); } catch (e) { /* ignore */ } } }, body: body });
    PAL.m.el.classList.add('cmdk-dialog');
    PAL.m.el.setAttribute('role', 'dialog'); PAL.m.el.setAttribute('aria-modal', 'true'); PAL.m.el.setAttribute('aria-label', 'Search Beamline Lab'); PAL.m.el.removeAttribute('aria-labelledby');
    try { ui.onTier(() => { if (PAL.m && PAL.m.isOpen) paintPane(PAL.shown[PAL.active] || null); }); } catch (e) { /* the pane follows the next move */ }
  }
  const palette = {
    open(q) {
      if (!PAL.m) build();
      if (!PAL.m.isOpen) PAL.opener = document.activeElement;
      PAL.active = 0; PAL.input.value = q || ''; PAL.input.setAttribute('placeholder', hint());
      PAL.m.open(); render();
      try { PAL.input.focus(); } catch (e) { /* ignore */ }
      return PAL;
    },
    close() { if (PAL.m) PAL.m.close('api'); },
    isOpen() { return !!(PAL.m && PAL.m.isOpen); },
    // addSource(fn): fn() gives rows { kind, title, sub, route | run, words, glyph, icon, preview }; returns remove()
    addSource(fn) { if (typeof fn !== 'function') return null; PAL_SRC.push(fn); return () => { const i = PAL_SRC.indexOf(fn); if (i >= 0) PAL_SRC.splice(i, 1); }; },
    // addAction({ id, label, keys, sub, words, icon, when, use, run }): a row that runs; words are what else it is called; when() says
    // whether it is offered; use() says it would change nothing now (the row says so and sorts after the others that match)
    addAction(a) {
      if (!a || !a.id || typeof a.run !== 'function') return null;
      const id = String(a.id).toLowerCase().replace(/_/g, '-').replace(/[^a-z0-9-]/g, '-');
      if (PAL_ACT.some(x => x.id === id)) return null;
      const A = { id: id, label: a.label || a.id, keys: a.keys || '', sub: a.sub || '', words: a.words || '', icon: a.icon || 'bolt', when: a.when, use: a.use, run: a.run };
      PAL_ACT.push(A); return () => { const i = PAL_ACT.indexOf(A); if (i >= 0) PAL_ACT.splice(i, 1); };
    },
    setPreview(fn) { palPreview = typeof fn === 'function' ? fn : null; },
    state: PAL,
  };
  // Whatever was registered with the palette that ui.js made, before this file loaded, is taken over when that palette lets the lists
  // be read (ui.palette.sources() and ui.palette.actions(); see the report's needs). A registration made after this point lands here.
  if (ui) {
    const prev = ui.palette;
    ui.palette = palette;
    try {
      if (prev && prev !== palette) {
        if (typeof prev.sources === 'function') for (const fn of prev.sources()) palette.addSource(fn);
        if (typeof prev.actions === 'function') for (const a of prev.actions()) palette.addAction(a);
      }
    } catch (e) { console.error(e); }
  }
  // ---- what the program offers as actions
  const themeNow = () => { try { return BL.store.get('theme', 'auto'); } catch (e) { return 'auto'; } };
  function setTheme(want) {
    const b = BL.$('top-theme');
    if (b) { for (let i = 0; i < 3 && themeNow() !== want; i++) b.click(); return; }
    BL.store.set('theme', want); const root = document.documentElement;
    if (want === 'light' || want === 'dark') root.setAttribute('data-theme', want); else root.removeAttribute('data-theme');
  }
  if (ui && ui.palette) {
    const A = a => ui.palette.addAction(a);
    A({ id: 'pal-theme-dark', label: 'Use the dark theme', sub: 'Dark mode', words: 'theme dark mode night appearance colour scheme', icon: 'moon', use: () => themeNow() === 'dark', run: () => setTheme('dark') });
    A({ id: 'pal-theme-light', label: 'Use the light theme', sub: 'Light mode', words: 'theme light mode day appearance colour scheme', icon: 'sun', use: () => themeNow() === 'light', run: () => setTheme('light') });
    A({ id: 'pal-theme-auto', label: 'Follow the system theme', sub: 'Dark or light as your device is set', words: 'theme system automatic mode appearance colour scheme', icon: 'contrast', use: () => themeNow() === 'auto', run: () => setTheme('auto') });
    A({ id: 'pal-display', label: 'Open display and access', sub: 'Theme, text size, contrast, motion', words: 'display access accessibility text size contrast motion settings spacing', icon: 'display', when: () => typeof ui.display === 'function', run: () => ui.display(BL.$('top-display')) });
    A({ id: 'pal-motion', label: 'Pause or resume motion', sub: 'Stops animation on this page', words: 'motion pause animation reduce stop', icon: 'pause', run: () => ui.setMotionPaused(!BL.store.get('motionPaused', false)) });
    A({ id: 'pal-shortcuts', label: 'Keyboard shortcuts', sub: 'Every key, by page', keys: '?', words: 'shortcuts keys keyboard hotkeys help', icon: 'keyboard', when: () => !!(ui.keys && ui.keys.open), run: () => ui.keys.open() });
    A({ id: 'pal-tour', label: 'Take the tour', sub: 'A short walk through the program', words: 'tour help welcome introduction walkthrough first run guide', icon: 'help', when: () => !!(ui.tour && ui.tour.start), run: () => ui.tour.start() });
    A({ id: 'pal-export', label: 'Export your progress file', sub: 'Save, move or hand in what you have done', words: 'export progress file save backup download restore import', icon: 'download', when: () => hasView('about'), run: () => BL.go('about-progress') });
    A({ id: 'pal-pathway', label: 'Change your pathway', sub: 'ROMP, DIMP or health physics', words: 'pathway role romp dimp health physics change choose', icon: 'compass', when: () => hasView('role'), run: () => BL.go('role') });
    A({ id: 'pal-quick-ten', label: 'Start a quick ten', sub: 'Ten questions from your pathway', words: 'quick ten questions practice test', icon: 'bolt', when: () => hasView('questions'), run: () => BL.go('questions-ten') });
    A({ id: 'pal-due', label: 'Review the questions that are due', sub: 'Spaced review of what you missed', words: 'due review questions spaced repetition', icon: 'repeat', when: () => hasView('questions') && (BL.quizDue ? BL.quizDue() > 0 : false), run: () => BL.go('questions-due') });
    A({ id: 'pal-continue', label: 'Continue where you left off', sub: 'Back to your last place', words: 'continue resume last carry on', icon: 'next', when: () => !!(BL.resume && BL.resume()), run: () => { const r = BL.resume(); if (r) BL.go(r.r); } });
    A({ id: 'pal-labs', label: 'Open All labs', sub: 'Every lab and set-up in one view', words: 'labs map all laboratory simulators', icon: 'labs', when: () => hasView('labs'), run: () => BL.go('labs') });
    A({ id: 'pal-pin', label: 'Pin or unpin this section', sub: 'Keeps it at the top of the sidebar', words: 'pin unpin favourite bookmark keep sidebar', icon: 'pin',
      when: () => { try { const r = BL.route(); return !!(r && BL.pins && BL.sections(null, true).some(s => s.id === r.name)); } catch (e) { return false; } }, run: () => { const r = BL.route(); if (r && BL.pins) BL.pins.toggle(r.name); } });
    // pages that have no row of their own among the sections: the About pages, the views of the Library, the study plan's tabs, the practice modes
    ui.palette.addSource(() => {
      const out = [];
      if (hasView('about')) for (const p of [['about', 'About this program', 'version licence credits what it is'], ['about-validation', 'Validation report', 'benchmarks checks published data accuracy'], ['about-limits', 'Model limits', 'limits what it is not disclaimer'], ['about-sources', 'Sources and licences', 'references licence credits data'], ['about-access', 'Accessibility', 'accessibility keyboard screen reader contrast text size motion wcag'], ['about-instructors', 'For instructors', 'teachers marking classes'], ['about-progress', 'Your progress file', 'export import save backup restore progress']]) out.push({ kind: 'Page', title: p[1], sub: 'About', route: p[0], words: p[2], icon: 'info' });
      if (hasView('library')) for (const p of [['library-figures', 'Figures of the lessons', 'figures pictures charts curves diagrams wall all lessons', () => BL.figures && BL.figures.all().length], ['library-plan', 'Reading plan', 'reading plan books order what to read by area']]) if (!p[3] || p[3]()) out.push({ kind: 'Page', title: p[1], sub: 'Library', route: p[0], words: p[2], icon: 'library' });
      if (hasView('plan')) for (const p of [['plan-plan', 'Study plan: your plan', 'timeline items due'], ['plan-month', 'Study plan: month view', 'calendar month timetable'], ['plan-setup', 'Study plan: set up', 'exam dates targets items add'], ['plan-remind', 'Study plan: reminders', 'calendar ics reminders export dates phone'], ['plan-supervisor', 'Study plan: supervisor sheet', 'supervisor report print']]) out.push({ kind: 'Page', title: p[1], sub: 'Learn', route: p[0], words: p[2], icon: 'calendar' });
      if (hasView('questions')) for (const p of [['questions-ten', 'Quick ten', 'ten questions quiz practice'], ['questions-rapid', 'Rapid fire', 'twenty quick questions streak quiz'], ['questions-due', 'Questions due for review', 'review spaced repetition due'], ['questions-worked', 'Worked problems', 'calculations exam problems'], ['questions-written', 'Written answers', 'short answer prompts essay'], ['questions-calc', 'Calculation drills', 'drills arithmetic numbers decay attenuation'], ['questions-wrong', 'Review your mistakes', 'wrong mistakes errors'], ['questions-flagged', 'Review flagged questions', 'flagged marked'], ['questions-dash', 'Questions dashboard', 'dashboard statistics accuracy progress']]) out.push({ kind: 'Page', title: p[1], sub: 'Questions · practice mode', route: p[0], words: p[2], icon: 'bolt' });
      return out;
    });
    // missions, challenges and assignments
    ui.palette.addSource(() => {
      const out = [];
      try { if (BL.missions) for (const m of BL.missions.list(null, true)) { const sid = str(m.section); out.push({ kind: 'Mission', title: str(m.title), sub: (secTitle(sid) || sid) + ' · mission, level ' + (m.level || 1), words: 'mission goal stars ' + plain(m.goal), glyph: sid, icon: 'flag', run: () => BL.missions.start(m.id) }); } } catch (e) { /* missions are optional */ }
      try { if (hasView('challenge') && BL.G && BL.G.LEVELS) BL.G.LEVELS.forEach((L, i) => out.push({ kind: 'Challenge', title: str(L.title), sub: 'Challenge ' + (i + 1) + ' of ' + BL.G.LEVELS.length, route: 'challenge-' + L.id, words: 'challenge design budget stars ' + plain(L.brief), icon: 'target' })); } catch (e) { /* challenges are optional */ }
      try { if (hasView('assignment')) for (const a of arr(BL.ASSIGNMENTS)) out.push({ kind: 'Assignment', title: str(a.title), sub: 'Assignment' + (a.time ? ' · ' + a.time : ''), route: 'assignment-' + a.id, words: 'assignment measure readings homework ' + plain(a.brief), icon: 'clipboard' }); } catch (e) { /* assignments are optional */ }
      return out;
    });
  }
})();
