/* Beamline Lab search: the engine behind the Ctrl+K palette, the one way to find anything.
   Six kinds, in this order: sections, set-ups, tutorials, lessons (module titles and lesson headings), lesson text, question stems.
   Titles, aliases and keywords are matched live. Text (lesson bodies, tutorial steps, question stems) is matched through an
   inverted word index (word -> the texts that hold it). build.mjs makes that index once and embeds it in the page
   (BL.SEARCH_INDEX, read on first use); with no embedded index, or one that does not match the registries, the same index is
   made from the registries at first use. Snippets always come from the live text, so the index holds no copy of it.
   "/" and the box on the home page open the palette; #search still resolves, to a plain results page built from the same engine. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h;
  BL.alias('search', 'home');
  const arr = x => (Array.isArray(x) ? x : []);
  const str = x => (x === undefined || x === null ? '' : String(x));
  const plain = s => str(s).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
  const lower = s => { const l = s.toLowerCase(); return l.length === s.length ? l : s; };   // keeps offsets valid for snippets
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
    library: 'references reading list papers reports books citations',
    small: 'small field output factor stereotactic detector volume averaging',
    detectors: 'diode film tld osld scintillator ion chamber response',
    kv: 'orthovoltage superficial kilovoltage hvl x-ray therapy',
    motion: 'respiratory 4d ct itv margins gating tracking ptv internal margin',
    particles: 'proton ion bragg peak carbon spread out bragg peak let hadron',
    qa: 'gamma index gamma analysis quality assurance pass rate winston-lutz picket fence star shot output constancy tolerances',
    radbio: 'radiobiology bed eqd2 lq model alpha beta ntcp tcp fractionation survival curve',
    mrl: 'mr-linac magnetic field electron return effect mr guided',
  };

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
    const secs = BL.sections(null, true).filter(s => BL.views[s.id]).map(s => [s.id, s.title, s.group, KW[s.id] || '']);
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
    const add = (k, title, sub, route, o) => { if (!ok(route)) return; o = o || {}; docs.push({ k: k, title: str(title), sub: str(sub), route: route, T: field(title), S: o.searchSub ? field(sub) : null, K: o.kw ? field(o.kw) : null, R: o.route ? field(route) : null, rt: o.roles || null, tord: o.tord === undefined ? -1 : o.tord, n: docs.length }); };
    for (const s of secs) if (BL.views[s.id]) add('section', s.title, gname[s.group] || '', s.id, { searchSub: true, kw: ix.kw[s.id] || KW[s.id] || '', roles: s.roles, route: true });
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
      for (const s of arr(m.lesson)) { const hd = Array.isArray(s) ? str(s[0]) : ''; if (hd) add('lesson', hd, title, 'module-' + m.id, { roles: r }); }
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

  // search(query, opts) -> { query, total, corrected, groups: [{ kind, label, one, total, items: [...] }] }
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
    // The kinds keep their order, with one exception: if the whole phrase is in a title or keyword of the best item of a later kind
    // and not of the first kind's best item, that later kind leads ("inverse square" lists the lesson on the inverse square law
    // before a tutorial that only has "inverse" in its title).
    if (phrase && res.groups.length > 1 && !(res.groups[0].items[0] && res.groups[0].items[0].phrase)) {
      const at = res.groups.findIndex(g => g.items[0] && g.items[0].phrase);
      if (at > 0) res.groups.unshift(res.groups.splice(at, 1)[0]);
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
    const roleOfTopic = t => (ix.topicRoles && ix.topicRoles[t]) || null;
    const S = BL.syllabus || {}, rolesOf = m => (S.rolesOf ? S.rolesOf(m) : m.roles) || null;
    const modTitle = id => { const m = ix.mods.find(x => x.id === id); return m ? str(m.title) || id : id; };
    const topN = Math.max(60, o.all ? 100 : 0);
    for (const c of cands) {
      if (c.ord < nL) {
        const la = ix.lessonAt[c.ord];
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
          return { kind: k, title: d.title, sub: d.sub, route: d.route, href: '#' + d.route, score: x.score, other: !!x.other, snippet: snippet, phrase: !!x.ph };
        }
        const t = textOf(x.ord);
        if (t.mod) return { kind: k, title: t.head || str(t.mod.title) || t.mod.id, sub: str(t.mod.title) || t.mod.id, route: 'module-' + t.mod.id, href: '#module-' + t.mod.id, score: x.score, other: !!x.other, snippet: snippetOf(t.body, qw) };
        const q = t.q, route = 'questions' + (q.t && /^[a-z0-9-]+$/.test(q.t) ? '-' + q.t : '');
        return { kind: k, title: t.body.length > 160 ? t.body.slice(0, 160) + '…' : t.body, sub: (q.kind === 'sa' ? 'Written' : q.kind === 'wp' ? 'Worked problem' : 'Multiple choice') + (q.t ? ', ' + modTitle(q.t) : ''), route: route, href: '#' + route, score: x.score, other: !!x.other, snippet: null };
      });
      kinds[k] = { total: total, items: items };
    }
    return { hit: hit, kinds: kinds };
  }

  BL.search = {
    search: search,
    rebuild() { DATA = null; DATA_KEY = ''; TITLES = null; VOCAB = null; TVOCAB = null; },
    size() { const ix = load(); return ix.nL + ix.nT + ix.nQ + titleDocs(ix).length; },
    info() { const ix = load(); return { source: ix.source, words: ix.words.length, lessonTexts: ix.nL, tutorials: ix.nT, questions: ix.nQ }; },
    exportIndex() { return serialise(makeIndex()); },     // build.mjs: the index as one JSON text
    KINDS: KINDS.map(k => ({ kind: k[0], label: k[1], one: k[2], icon: k[3] })),
    pending: '',
  };

  BL.addStyle('search', `
    .search-group { scroll-margin-top: calc(var(--top-h, 92px) + 12px); }
    .search-sub { font-size: var(--t-s); color: var(--ink-3); }
    .search-snip { font-size: var(--t-s); color: var(--ink-2); margin-top: 2px; line-height: 1.5; }
    .search-bar { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; }
    .syl-hit { display: grid; grid-template-columns: 30px minmax(0, 1fr); gap: 2px 10px; align-items: start; }
    .syl-hit .si { grid-row: 1 / 3; display: grid; place-items: center; width: 28px; height: 28px; border-radius: var(--r-s); background: var(--well); color: var(--ink-2); }
    .syl-hit > div { min-width: 0; } .syl-hit > div:last-child { grid-column: 2; }
  `);
  const ICON = {}; KINDS.forEach(k => { ICON[k[0]] = k[3]; });

  // The #search address is kept, so links and bookmarks still work. It is a plain results page from the same engine (no box
  // of its own); the palette is the box. Reached from the home page's box, or bare, it opens the palette.
  BL.views.search = {
    enter(root, arg) {
      const wrap = h('div', { class: 'wrap pg' });
      root.appendChild(wrap);
      const fromBox = !!BL.search.pending;
      const q = (BL.search.pending || (arg ? arg.replace(/-/g, ' ') : '')).trim(); BL.search.pending = '';
      const out = h('div', { class: 'stack', id: 'search-results', 'aria-live': 'polite' });
      const open = () => { if (BL.ui.palette) BL.ui.palette.open(q); };
      wrap.appendChild(BL.pg.head({ eyebrow: 'Search', title: q ? 'Results for “' + q + '”' : 'Find anything in the syllabus' }));
      wrap.appendChild(h('div', { class: 'search-bar' }, BL.ui.button({ id: 'search-open', label: q ? 'Change the search' : 'Open the search', icon: 'search', onClick: open }), h('span', { class: 'small dim', text: 'Press Ctrl+K or / on any page to search.' })));
      wrap.appendChild(out);
      if (!q) { out.appendChild(BL.ui.callout('note', h('p', { id: 'search-hint', text: 'The search covers sections, set-ups, tutorials, lessons and their text, and question stems.' }))); open(); return; }
      const r = search(q, { all: true });
      if (!r.total) { out.appendChild(BL.ui.callout('note', 'Nothing found for “' + q + '”. Try a shorter or different word.', { id: 'search-none' })); }
      else {
        out.appendChild(h('p', { class: 'small dim', id: 'search-count', text: r.total + (r.total === 1 ? ' result' : ' results') + (r.corrected.length ? ', allowing for “' + r.corrected.map(c => c[0] + '” as “' + c[1]).join('”, “') + '”' : '') }));
        for (const g of r.groups) {
          const list = h('div', { class: 'stack', style: 'gap:2px' }, g.items.map(it => h('a', { class: 'syl-hit', href: it.href },
            h('span', { class: 'si' }, BL.ui.icon(ICON[g.kind] || 'search', { size: 16 })),
            h('div', null, h('b', { text: it.title.length > 160 ? it.title.slice(0, 160) + '…' : it.title }), it.sub || it.other ? h('span', { class: 'search-sub', text: '  ' + [it.sub, it.other ? 'other pathway' : ''].filter(Boolean).join(', ') }) : null),
            it.snippet ? h('div', { class: 'search-snip' }, it.snippet[0], it.snippet[1] ? h('mark', { text: it.snippet[1] }) : null, it.snippet[2]) : null)));
          out.appendChild(BL.ui.panel(g.label + ' (' + g.total + ')', list, { id: 'search-g-' + g.kind, class: 'search-group' }));
        }
      }
      if (fromBox) open();
    },
  };

  // "/" opens the palette from anywhere, unless the person is typing.
  if (!BL.__searchKey) {
    BL.__searchKey = true;
    document.addEventListener('keydown', ev => {
      if (ev.key !== '/' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const t = ev.target, tag = t && t.tagName ? String(t.tagName).toUpperCase() : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && (t.isContentEditable || (t.getAttribute && t.getAttribute('contenteditable') === 'true')))) return;
      if (!BL.ui || !BL.ui.palette || BL.ui.palette.isOpen()) return;
      ev.preventDefault();
      BL.ui.palette.open();
    });
  }
})();
