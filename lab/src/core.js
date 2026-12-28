/* Beamline Lab core: small DOM helpers, number formats, saved state, routing, charts and the simulation runner. */
(function () {
  'use strict';
  const B = window.BeamEngine;
  const BL = window.BL = { B: B, G: window.BeamLevels, views: {} };
  // Files that failed to load: the build runs each file in its own try block and records a failure here, so the rest of
  // the program still starts (tools/dom.mjs does the same in tests). Each entry is { file, message }.
  BL.loadErrors = window.BL_LOAD_ERRORS || (window.BL_LOAD_ERRORS = []);
  try { if (!document.documentElement.getAttribute('lang')) document.documentElement.setAttribute('lang', 'en-AU'); } catch (e) { /* the page still works */ }

  // ---------- DOM ----------
  function h(tag, attrs) {
    const e = document.createElement(tag);
    if (attrs) for (const k of Object.keys(attrs)) {
      const v = attrs[k];
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v;            // only ever the app's own authored text
      else if (k === 'on') for (const ev of Object.keys(v)) e.addEventListener(ev, v[ev]);
      else if (k === 'style') e.style.cssText = v;
      else if (v === true) e.setAttribute(k, '');
      else e.setAttribute(k, String(v));
    }
    for (let i = 2; i < arguments.length; i++) add(e, arguments[i]);
    return e;
  }
  function add(e, kid) {
    if (kid === null || kid === undefined || kid === false) return;
    if (Array.isArray(kid)) { for (const k of kid) add(e, k); return; }
    e.appendChild(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  const clear = e => { while (e.firstChild) e.removeChild(e.firstChild); return e; };
  BL.h = h; BL.clear = clear; BL.$ = id => document.getElementById(id);

  // ---------- numbers ----------
  const fmt = BL.fmt = {
    sig(x, n) {
      if (!isFinite(x)) return '–';
      if (x === 0) return '0';
      let s = Number(x).toPrecision(n || 3);
      if (s.indexOf('e') >= 0) { const v = Number(s); return Math.abs(v) >= 1e6 || Math.abs(v) < 1e-4 ? v.toExponential(Math.max(0, (n || 3) - 1)).replace('e+', 'e') : String(v); }
      if (s.indexOf('.') >= 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
      return s;
    },
    fix(x, d) { return isFinite(x) ? Number(x).toFixed(d) : '–'; },
    int(x) { return isFinite(x) ? Math.round(x).toLocaleString('en-AU') : '–'; },
    pct(x, d) {
      if (!isFinite(x)) return '–';
      const v = 100 * x, a = Math.abs(v);
      return (d !== undefined ? v.toFixed(d) : a >= 10 ? v.toFixed(1) : a >= 1 ? v.toFixed(2) : a >= 0.1 ? v.toFixed(3) : v.toFixed(4)) + '%';
    },
    energy(E) { return E >= 1 ? fmt.sig(E, 3) + ' MeV' : fmt.sig(E * 1000, 3) + ' keV'; },
    count(n) { return n >= 1e6 ? fmt.sig(n / 1e6, 3) + ' M' : n >= 1e4 ? Math.round(n / 1e3) + ' k' : fmt.int(n); },
  };

  // ---------- saved state (a convenience: the page works without it) ----------
  // One JSON object under one key. It carries its format number in _v (a state saved before the number existed reads as
  // format 0 and is kept whole). Saving can fail in three ways, and the page says so in each (BL.store.ok() is false and the
  // notice #save-warn is shown, from the first view, until a later save works): storage cannot be read at load, a save is
  // refused, or the state on this device was saved by a newer program (a format above FORMAT), which this program runs from in
  // memory and never writes over. Two windows: before each save the stored copy is read again, and if another window saved
  // meanwhile only the entries this window changed are written over it; a save in another window updates the entries this
  // window has not changed. The lessons and the visit log grow in both windows, so for those two the union is kept (JOIN below). A missing key is an empty state (another window erased it) only while no save of this window has failed (a window's first save counts, so a missing key then is taken as an erase); a save is read back, so storage that accepts a save and does not keep it is told as a failed save.
  const KEY = 'beamline-lab-v1', FORMAT = 1;
  let state = {}, lastRaw = null, saveTimer = 0, saveOk = true, cleared = false, otherTold = false, newer = false;
  const dirty = new Set(), part = new Map();      // the entries changed and not yet saved; for a record saved by its id (BL.store.set), the ids in it that changed
  // The marker belongs to this device's storage record only. An import
  // replaces the whole record, including edits pending in other windows.
  const IMPORT_ID = '_blImport';
  let importId = 0;
  function acceptRecord(o) {
    const id = Number.isSafeInteger(o[IMPORT_ID]) ? o[IMPORT_ID] : 0;
    delete o[IMPORT_ID];
    if (id !== importId) {
      importId = id;
      dirty.clear(); part.clear(); clearTimeout(saveTimer);
    }
    return o;
  }
  const parseState = raw => { try { const o = JSON.parse(raw || 'null'); return o && typeof o === 'object' && !Array.isArray(o) ? o : null; } catch (e) { return null; } };
  const formatOf = o => (o && typeof o._v === 'number' && isFinite(o._v) ? o._v : 0);
  try { lastRaw = localStorage.getItem(KEY); const o = parseState(lastRaw); if (o) state = acceptRecord(o); } catch (e) { state = {}; saveOk = false; }
  const loadedFormat = formatOf(state);
  if (loadedFormat > FORMAT) { newer = true; saveOk = false; }
  // The notice sits above the page. It is made again when the reason changes; "Hide this" hides it for the session.
  function saveNotice(failed) {
    let box = BL.$('save-warn');
    if (!failed) { if (box) box.hidden = true; return; }
    const why = newer ? 'newer' : 'refused';
    if (box && box.dataset.why !== why) { box.remove(); box = null; }
    if (box && box.dataset.closed) return;
    if (!box) {
      const shell = BL.$('shell'), view = BL.$('view');
      const reason = newer ? 'The progress on this device was saved by a newer version of Beamline Lab; this version will not change it, so work in this window is kept only until this window closes. '
        : BL.desktop ? 'Studio could not write to this profile. New work is kept only until this window closes. '
        : 'This browser refused to store it (its storage may be full, blocked by a policy, or in a private window). Work done from now on is kept only until this window closes. ';
      box = h('div', { class: 'callout warn save-warn', id: 'save-warn', role: 'alert', 'data-why': why },
        h('p', null, h('b', { text: 'Your progress is not being saved. ' }), reason, !newer && BL.views.about ? h('a', { href: '#about-progress', id: 'save-warn-file', text: 'Save progress file' }) : null, !newer && BL.views.about ? ' to keep it.' : ''),
        h('button', { type: 'button', class: 'btn small quiet', id: 'save-warn-close', text: 'Hide this', on: { click: () => { box.hidden = true; box.dataset.closed = '1'; } } }));
      if (shell && view && view.parentNode === shell) shell.insertBefore(box, view); else if (document.body) document.body.appendChild(box);
    }
    box.hidden = false;
  }
  // A failing save is shown whenever it is not on the page yet, whatever the reason and whenever it began (a load that failed
  // set saveOk before there was a page); a working save hides the notice.
  function setOk(ok) { if (ok === saveOk && (ok || BL.$('save-warn'))) return; saveOk = ok; try { saveNotice(!ok); } catch (e) { /* the page itself still works */ } }
  // Two entries hold one record a lesson or a visit, so an entry changed here is joined with the stored one instead of replacing it.
  // modules: a lesson keeps every flag it has in either window and the later time. visits: a visit in both logs (the same page and
  // the same opening time) keeps its longer stay; the log stays newest first and at its full length at most.
  const isRec = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const joinRec = (a, b) => {
    const o = Object.assign({}, b);
    for (const k of Object.keys(a)) o[k] = isRec(a[k]) && isRec(b[k]) ? joinRec(a[k], b[k]) : typeof a[k] === 'number' && typeof b[k] === 'number' ? Math.max(a[k], b[k]) : a[k] || b[k];
    return o;
  };
  const JOIN = {
    modules: (a, b) => (isRec(a) && isRec(b) ? joinRec(a, b) : a),
    visits: (a, b) => {
      if (!Array.isArray(a) || !Array.isArray(b)) return a;
      const by = new Map();
      for (const v of a.concat(b)) {
        if (!v || typeof v.r !== 'string' || !isFinite(v.t)) continue;
        const k = v.t + ' ' + v.r, w = by.get(k);
        if (!w) by.set(k, Object.assign({}, v)); else if (isFinite(v.d) && v.d > (w.d || 0)) w.d = v.d;
      }
      return Array.from(by.values()).sort((x, y) => y.t - x.t).slice(0, VISIT_MAX);
    } };
  // what this window has changed and not yet saved, laid over a state read from storage
  function layMine(o) {
    for (const k of dirty) {
      const ids = part.get(k), mine = state[k];
      if (mine === undefined) delete o[k];
      else if (JOIN[k] && o[k] !== undefined) o[k] = JOIN[k](mine, o[k]);
      else if (ids && isRec(mine)) { const r = isRec(o[k]) ? o[k] : {}; for (const id of ids) { if (mine[id] === undefined) delete r[id]; else r[id] = mine[id]; } o[k] = r; }      // only what changed here, or its removal
      else o[k] = mine;
    }
  }
  // The stored copy was saved by a newer program: keep it as it is, run from it (and from what was changed here) in memory.
  function holdNewer(o, raw) {
    layMine(o);
    state = o; lastRaw = raw; newer = true; setOk(false);
  }
  BL.store = {
    FORMAT: FORMAT,
    loadedFormat: loadedFormat,          // the format the saved state had when the page opened (0: saved before formats)
    get(k, def) { return state[k] === undefined ? def : state[k]; },
    // set(k, v): the whole entry k is new. set(k, v, id), for a record that holds one entry a tutorial or an assignment: only v[id]
    // changed (or was taken out of v), so with two windows open only that is laid over what the other window stored, and the rest of
    // the other window's record stays. How a page calls it: read the record again at each save, never keep the one read when the page
    // was drawn, and name what changed: const n = rec(); n[id] = st; BL.store.set('tutorials', n, id); to remove: delete n[id], then the
    // same call. Two entries changed at once: a list of their ids. A record that is not the one held here gives its named entries only.
    set(k, v, id) {
      const had = state[k], ids = id === undefined || id === null || !isRec(v) ? null : [].concat(id).map(String);
      if (!ids) { part.delete(k); state[k] = v; }
      else {
        if (!dirty.has(k)) part.set(k, new Set());                          // an entry already changed as a whole stays so
        if (part.has(k)) for (const i of ids) part.get(k).add(i);
        if (isRec(had) && had !== v) for (const i of ids) { if (v[i] === undefined) delete had[i]; else had[i] = v[i]; } else state[k] = v;
      }
      dirty.add(k); clearTimeout(saveTimer); saveTimer = setTimeout(BL.store.flush, 400);
    },
    flush() {
      clearTimeout(saveTimer);
      if (newer) { setOk(false); return; }               // never written over: the stored copy is a newer program's
      try {
        if (!cleared) {
          const raw = localStorage.getItem(KEY);
          if (raw !== lastRaw) {                         // saved by another window (or straight to storage) since this one last read or wrote
            const o = raw === null ? (saveOk ? {} : null) : parseState(raw);      // a missing key is an empty state (another window erased it) while saves are being kept
            if (o && formatOf(o) > FORMAT) { holdNewer(o, raw); return; }
            if (o) { acceptRecord(o); layMine(o); state = o; }
            if (!dirty.size) { lastRaw = raw; setOk(true); return; }      // nothing new here: keep what is stored as it is
          }
        }
        // the format number goes with saved work; an empty state is written as {}
        if (Object.keys(state).some(k => k !== '_v')) state._v = FORMAT;
        else delete state._v;
        const s = JSON.stringify(importId ? { ...state, [IMPORT_ID]: importId } : state);
        localStorage.setItem(KEY, s);
        if (localStorage.getItem(KEY) !== s) throw new Error('storage did not keep the save');      // accepted and not kept: a failed save
        lastRaw = s; dirty.clear(); part.clear(); cleared = false; setOk(true);
      } catch (e) { setOk(false); }
    },
    // Commit an import in a single storage write. Clearing the old record first
    // loses it if the complete replacement is too large for the available space.
    // Keep this session's unsaved edits intact until storage confirms the write.
    replace(next) {
      if (newer || !isRec(next) || formatOf(next) > FORMAT) return false;
      try {
        const previous = parseState(localStorage.getItem(KEY));
        if (formatOf(previous) > FORMAT) return false;
        const oldId = previous && Number.isSafeInteger(previous[IMPORT_ID]) ? previous[IMPORT_ID] : 0;
        const id = Math.max(Date.now(), oldId < Number.MAX_SAFE_INTEGER ? oldId + 1 : 1);
        const data = Object.assign({}, next);
        delete data[IMPORT_ID];
        if (Object.keys(data).some(k => k !== '_v')) data._v = FORMAT;
        else delete data._v;
        const raw = JSON.stringify({ ...data, [IMPORT_ID]: id });
        localStorage.setItem(KEY, raw);
        if (localStorage.getItem(KEY) !== raw) return false;
        clearTimeout(saveTimer);
        state = data; lastRaw = raw; importId = id; dirty.clear(); part.clear(); cleared = false;
        setOk(true);
        return true;
      } catch (e) { return false; }
    },
    // erasing is the trainee's own act, so it also replaces a state a newer program saved
    reset() { state = {}; importId = 0; dirty.clear(); part.clear(); cleared = true; newer = false; BL.store.flush(); },
    ok: () => saveOk,
    newer: () => newer,                  // the state on this device was saved by a newer program and is not written over
    // A deep copy of this window's state (after a flush attempt): what a progress file holds, whether or not storage works.
    snapshot() { BL.store.flush(); return JSON.parse(JSON.stringify(state)); },
  };
  window.addEventListener('pagehide', () => BL.store.flush());
  window.addEventListener('storage', ev => {
    if (ev && ev.key !== KEY && ev.key !== null && ev.key !== undefined) return;
    if (newer) return;
    // An erase writes an empty state over a stored one, so what this window changed and could not save goes
    // too, else its next save would bring the erased work back. With nothing stored before (oldValue null) it is no erase: a new window closed.
    if (ev && ev.key === KEY && ev.newValue === '{}' && ev.oldValue !== null) { state = {}; importId = 0; dirty.clear(); part.clear(); clearTimeout(saveTimer); lastRaw = '{}'; }
    let raw; try { raw = localStorage.getItem(KEY); } catch (e) { return; }
    const o = raw === null ? (saveOk ? {} : null) : parseState(raw); if (!o) return;           // a missing key is an empty state while saves are being kept
    if (formatOf(o) > FORMAT) { holdNewer(o, raw); return; }
    acceptRecord(o); layMine(o);
    state = o; lastRaw = raw;
    if (dirty.size) { clearTimeout(saveTimer); saveTimer = setTimeout(BL.store.flush, 400); }
    if (!otherTold) { otherTold = true; try { BL.toast('Beamline Lab is open in another window too. Progress from both windows is kept, but work in one at a time.', 8000); } catch (e) { /* ignore */ } }
  });

  // ---------- toasts ----------
  // BL.toast(text, { kind, action, ms }) or the old form BL.toast(text, ms); text may also be an Error (always a problem). Three
  // kinds: 'done' (a thing finished), 'note' (the default: something to know) and 'problem' (something did not work). Each has an
  // icon of its own shape, so no kind is told by colour alone; a problem also carries the word "Problem", has a Dismiss button and
  // stays until it is dismissed: a problem is never taken off the screen by a newer message. One optional action
  // { label, onClick(ev) } or { label, href } sits at the end of the toast; the toast goes after it is used. A toast with an
  // action stays too (a timed action is hard to reach by keyboard) and has the Dismiss button. At most two toasts are on screen:
  // a new one takes the place of the oldest note; when both places hold a problem, the newcomer waits in a queue (it has already
  // been said once) and is shown as soon as a place is free; a note that waits longer than its own time is dropped. The old call
  // form (text, ms) is placed by what the text says (kindOf below), so the 140 call sites that name no kind still get one. One
  // announcement: the visible #toasts box is not a live region (page.html); the one status region (BL.ui.announce) says it, once.
  // The entrance and the exit are 94-motion.css's (data-state="enter" and "exit"); nothing is timed here but how long a note
  // stays. The focus: when a toast that holds it goes (Dismiss, its action, Escape), it returns to where it came from, else to
  // the page's heading. Escape with no layer open and the focus outside a text box dismisses the newest problem.
  const TOAST_KINDS = { done: 'Done', note: 'Note', problem: 'Problem' };
  const TOAST_MAX = 2, TOAST_QUEUE_MAX = 12;
  const TOAST_QUEUE = [];
  // a toast that stays until it is dismissed or used: every problem, and a toast with an action and no time of its own
  const toastStays = (kind, opt) => kind === 'problem' || !!(opt.action && opt.action.label && !(opt.ms > 0));
  // what an old call that named no kind says about itself: a failure is a problem, a finished save or load is done, the rest a note
  const PROBLEM_WORDS = /\b(could not|couldn't|cannot|can't|would not|did not start|went wrong|blocked|not available|not part of|too large|too small|came out empty|does not offer|unable|failed|damaged|not supported|not recogni[sz]ed|does not look like|is not a (tiff|dicom|png|jpeg)|larger than|cut short|shorter than|is empty|no (usable|data) rows|nothing in this file|contains patient identifiers|a different size|has no (image|dose)|text in it where numbers|too large to open|stores its pixels compressed|is compressed|is tiled|nothing to read)\b/i;
  const kindOf = text => {
    const t = String(text || '');
    if (PROBLEM_WORDS.test(t)) return 'problem';
    if (/^(Added|Copied|Loaded|Progress (erased|imported)|Your data was cleared)\b|\bsaved\b/i.test(t)) return 'done';
    return 'note';
  };
  BL.toastKind = kindOf;
  function toastIcon(kind) {
    if (kind === 'problem') {
      try { const w = BL.ui.icon('warning', { size: 18 }); if (w) { w.classList.add('toast-ic'); return w; } } catch (e) { /* the drawing below stands in */ }
      const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
      for (const [k, v] of [['viewBox', '0 0 24 24'], ['width', '18'], ['height', '18'], ['class', 'ui-icon toast-ic'], ['fill', 'none'], ['stroke', 'currentColor'], ['stroke-width', '1.8'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['aria-hidden', 'true'], ['focusable', 'false']]) svg.setAttribute(k, v);
      for (const [tag, at] of [['path', { d: 'M12 4 21 20H3z' }], ['path', { d: 'M12 10v4' }], ['path', { d: 'M12 17.2v.01' }]]) { const e = document.createElementNS(NS, tag); for (const k of Object.keys(at)) e.setAttribute(k, at[k]); svg.appendChild(e); }
      return svg;
    }
    try { const ic = BL.ui.icon(kind === 'done' ? 'check' : 'info', { size: 18 }); ic.classList.add('toast-ic'); return ic; } catch (e) { return null; }
  }
  // a message whose action works on the page it came from (onClick) goes with that page; opt.keep: the action works anywhere (an Undo
  // that opens another page, say)
  const ofPage = opt => !!(opt.action && opt.action.label && opt.action.onClick && !opt.keep);
  const toastLive = box => Array.from(box.children).filter(x => x.classList && x.classList.contains('toast') && !x.dataset.gone);
  // where the focus goes when a toast that holds it goes: where it was before it came into the toast, else the page's heading
  function toastGiveFocus(t) {
    const box = t.parentNode, a = document.activeElement;
    if (!a || !t.contains(a)) return;
    let to = box && box._from && box._from.isConnected && !box._from.closest('[hidden], [inert]') && !t.contains(box._from) && box._from.getClientRects().length ? box._from : null;
    if (!to) { to = document.querySelector('#view h1'); if (to && !to.hasAttribute('tabindex')) to.setAttribute('tabindex', '-1'); }
    if (to) { try { to.focus({ preventScroll: true }); } catch (e) { /* the browser puts it on the page */ } }
  }
  function toastGone(t, at_once) {
    if (!t || t.dataset.gone) return; t.dataset.gone = '1';
    clearTimeout(t._timer); if (t._off) { t._off(); t._off = null; }
    toastGiveFocus(t);
    const box = t.parentNode;
    const done = () => { if (t.parentNode) t.parentNode.removeChild(t); toastPump(box); };
    // the exit runs in the motion file (data-state="exit"); with no animation (reduced, paused, no style) the toast goes at once,
    // and so does one that a newer toast crowds out (two at most are on screen, an exiting one included)
    if (!at_once) { try { if (BL.ui && BL.ui.layerOut && t.isConnected) { BL.ui.layerOut(t, done); return; } } catch (e) { /* removed at once below */ } }
    done();
  }
  // a message that works on its page is over when that page is left, also while it waits
  function toastStale() { for (let i = TOAST_QUEUE.length - 1; i >= 0; i--) { const q = TOAST_QUEUE[i]; if (q.seq !== null && q.seq !== BL.navSeq) TOAST_QUEUE.splice(i, 1); } }
  // a place is free: the queue's next toast (a problem before a note; a note that waited past its own time is dropped)
  function toastPump(box) {
    box = box || BL.$('toasts'); if (!box) return;
    for (const x of Array.from(box.children)) if (x.dataset && x.dataset.gone && x.classList.contains('toast')) x.remove();
    toastStale();
    while (TOAST_QUEUE.length && toastLive(box).length < TOAST_MAX) {
      const now = Date.now();
      for (let i = TOAST_QUEUE.length - 1; i >= 0; i--) { const q = TOAST_QUEUE[i]; if (!q.stays && q.until < now) TOAST_QUEUE.splice(i, 1); }
      const i = TOAST_QUEUE.findIndex(q => q.stays), q = TOAST_QUEUE.splice(i >= 0 ? i : 0, 1)[0];
      if (q) toastShow(box, q.msg, q.opt, q.kind, true);
    }
  }
  function toastShow(box, msg, opt, kind, fromQueue) {
    const act = opt.action && opt.action.label ? opt.action : null;
    const t = h('div', { class: 'toast', 'data-kind': kind, 'data-msg': msg, 'data-state': 'enter' });
    t._at = Date.now();
    if (ofPage(opt) && BL.ui && BL.ui.onLeave) t._off = BL.ui.onLeave(() => toastGone(t, true));
    const ic = toastIcon(kind); if (ic) t.appendChild(ic);
    t.appendChild(h('span', { class: 'toast-msg' }, kind === 'problem' ? h('b', { class: 'toast-kind', text: TOAST_KINDS.problem + '. ' }) : null, msg));
    if (act) {
      const go = ev => { try { if (act.onClick) act.onClick(ev); } finally { toastGone(t); } };
      const b = act.href ? h('a', { class: 'btn small toast-act', href: act.href, text: act.label, on: { click: go } }) : BL.ui.button({ label: act.label, size: 'small', class: 'toast-act', onClick: go });
      t.appendChild(b);
    }
    // a problem and a toast with an action stay until dismissed (or used), so both have the Dismiss button
    const stays = toastStays(kind, opt);
    if (stays) t.appendChild(BL.ui.button({ icon: 'close', ariaLabel: 'Dismiss this message', kind: 'quiet', size: 'small', class: 'toast-x', onClick: () => toastGone(t) }));
    t.setAttribute('data-stays', stays ? '1' : '0');
    t.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !ev.defaultPrevented) { ev.preventDefault(); ev.stopPropagation(); toastGone(t); } });
    box.appendChild(t);
    if (typeof opt.onShow === 'function') { try { opt.onShow(t); } catch (e) { console.error(e); } }      // it is on screen now, at once or after its wait
    if (!stays) {
      const ms = opt.ms > 0 ? opt.ms : 2600;
      const arm = () => { clearTimeout(t._timer); t._timer = setTimeout(() => { if (t.matches && (t.matches(':hover') || t.contains(document.activeElement))) arm(); else toastGone(t); }, ms); };
      arm();
    }
    return t;
  }
  BL.toast = function (msg, o) {
    const box = BL.$('toasts'); if (!box) return null;
    toastStale();
    const isErr = msg instanceof Error;
    msg = String(msg === undefined || msg === null ? '' : isErr ? (msg.message || 'That could not be done.') : msg);
    const opt = o && typeof o === 'object' ? o : { ms: o };
    const kind = TOAST_KINDS[opt.kind] ? opt.kind : isErr ? 'problem' : kindOf(msg);
    // the one announcement (a queued toast is said here and not again when it comes up). It is kept, in order, behind what is being
    // said and through a page change that follows at once; only a note that goes by itself gives way to newer words
    const say = () => { try { if (BL.ui && BL.ui.announce) BL.ui.announce(kind === 'problem' ? 'Problem. ' + msg : msg, kind === 'note' && !toastStays(kind, opt) ? undefined : { keep: true }); } catch (e) { /* the toast is still on screen */ } };
    // the same problem again, shown (or waiting) already: one toast. When more than a second has passed since the last time it is a new
    // failure, so it is said again and comes to the end of the row; an error that a loop raises over and over stays quiet
    if (kind === 'problem') {
      const now = Date.now(), again = x => { const y = now - (x._at || 0) > 1000; x._at = now; if (y) say(); return y; };
      const same = Array.from(box.querySelectorAll('.toast[data-kind="problem"]')).find(x => !x.dataset.gone && x.getAttribute('data-msg') === msg);
      if (same) { if (again(same) && !same.contains(document.activeElement)) box.appendChild(same); return same; }
      const waits = TOAST_QUEUE.find(q => q.kind === 'problem' && q.msg === msg);
      if (waits) { again(waits); return null; }
    }
    for (const x of Array.from(box.children)) if (x.dataset && x.dataset.gone && x.classList.contains('toast')) x.remove();      // one still leaving makes way for the new one
    say();
    // a place: a free one, else the oldest toast that does not stay (a problem, or a toast with an action, is never taken off unread)
    if (toastLive(box).length >= TOAST_MAX) {
      const old = toastLive(box).find(x => x.getAttribute('data-stays') !== '1');
      if (old) toastGone(old, true);
    }
    if (toastLive(box).length >= TOAST_MAX) {      // both places hold a toast that stays: wait for one to be dismissed
      const stays = toastStays(kind, opt);
      if (TOAST_QUEUE.length >= TOAST_QUEUE_MAX) { const j = TOAST_QUEUE.findIndex(q => !q.stays); if (j >= 0) TOAST_QUEUE.splice(j, 1); else if (!stays) return null; }
      TOAST_QUEUE.push({ msg: msg, opt: opt, kind: kind, stays: stays, until: Date.now() + (opt.ms > 0 ? opt.ms : 2600), _at: Date.now(), seq: ofPage(opt) ? BL.navSeq : null });
      return null;
    }
    return toastShow(box, msg, opt, kind, false);
  };
  BL.toastQueued = () => { toastStale(); return TOAST_QUEUE.length; };
  // where the focus was before it came into a toast (so Dismiss can give it back), and Escape for a problem
  (function toastKeys() {
    const wire = () => {
      const box = BL.$('toasts'); if (!box || box._wired) return !!box;
      box._wired = true;
      box.addEventListener('focusin', ev => { const r = ev.relatedTarget; if (r && !box.contains(r) && r !== document.body) box._from = r; });
      return true;
    };
    document.addEventListener('keydown', ev => {
      if (ev.key !== 'Escape' || ev.defaultPrevented || ev.ctrlKey || ev.altKey || ev.metaKey) return;
      const box = BL.$('toasts'); if (!box) return;
      const prob = toastLive(box).filter(x => x.getAttribute('data-kind') === 'problem'); if (!prob.length) return;
      const t = ev.target;
      if (t && t.closest && t.closest('input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button]), textarea, select, [contenteditable="true"], [role="textbox"], [role="combobox"], [role="searchbox"], [role="spinbutton"], dialog[open], [aria-modal="true"]')) return;
      try { if (BL.ui && BL.ui.layers && BL.ui.layers.top()) return; if (BL.ui && BL.ui.tour && BL.ui.tour.isOpen && BL.ui.tour.isOpen()) return; } catch (e) { /* no layers yet */ }
      ev.preventDefault(); toastGone(prob[prob.length - 1]);
    });
    wire(); document.addEventListener('DOMContentLoaded', wire); setTimeout(wire, 0);
    BL.toastWire = wire;
  })();
  // Save a generated file (text or Blob) on an explicit click. A host page that offers its own save service sets
  // window.BL_HOST.save(filename, data), which returns true when saved and undefined when it cannot help (and may throw
  // { code: 'dismissed' } when the person declines); otherwise, for example in the desktop program, a download link.
  BL.save = async function (filename, data, mime) {
    if (window.BL_HOST && typeof window.BL_HOST.save === 'function') {
      try { const r = await window.BL_HOST.save(filename, data); if (r !== undefined) return !!r; }
      catch (e) { if (e && e.code === 'dismissed') return false; }
    }
    try {
      const blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'application/octet-stream' });
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = filename; a.style.display = 'none'; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
      return true;
    } catch (e) { BL.toast('This browser blocked the download. Copy the text instead.'); return false; }
  };
  // Errors outside a page's enter() (event handlers, animation frames, promises) are recorded in BL.errors (the last 20,
  // for the About page) and told once per session. The browser's "ResizeObserver loop" notice is not a fault.
  BL.errors = [];
  let errorTold = false;
  BL.noteError = function (msg) {
    const m = String(msg || '').slice(0, 300);
    if (!m || /ResizeObserver loop/i.test(m)) return;
    BL.errors.push({ at: new Date().toISOString(), route: String(location.hash || ''), message: m });
    if (BL.errors.length > 20) BL.errors.splice(0, BL.errors.length - 20);
    if (errorTold) return;
    errorTold = true;
    try { BL.toast('Something went wrong on this page (' + m.slice(0, 140) + '). The rest of the program still works; opening the page again usually clears it.', 9000); } catch (e) { /* ignore */ }
  };
  const errorText = (err, fallback) => (err && err.message ? err.message : typeof err === 'string' ? err : fallback || (err ? String(err) : ''));
  window.addEventListener('error', ev => { if (!ev || (ev.target && ev.target !== window && ev.target.nodeType === 1)) return; BL.noteError(errorText(ev.error, ev.message)); });
  window.addEventListener('unhandledrejection', ev => BL.noteError(errorText(ev && ev.reason, 'A background task failed')));
  BL.copy = function (text, done) {
    const ok = () => BL.toast(done || 'Copied');
    try { navigator.clipboard.writeText(text).then(ok, () => BL.toast('Copy is blocked here. Select the text and copy it by hand.')); }
    catch (e) { BL.toast('Copy is blocked here. Select the text and copy it by hand.'); }
  };

  // ---------- theme: charts redraw when the tokens change (the theme and the display settings that reach a canvas) ----------
  const themeSubs = new Set();
  function themeChanged() { cssCache = {}; for (const f of themeSubs) f(); }
  let cssCache = {};
  BL.css = function (name) {
    if (!(name in cssCache)) cssCache[name] = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return cssCache[name];
  };
  try {
    new MutationObserver(themeChanged).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-text', 'data-contrast', 'data-size', 'data-marks', 'data-map'] });
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', themeChanged);
  } catch (e) { /* older browsers: charts keep the first palette */ }
  BL.onTheme = f => { themeSubs.add(f); return () => themeSubs.delete(f); };

  // ---------- routing on plain #names: section, or section-argument ----------
  // Sections sit in groups. A file adds its own section: BL.addSection('beamlab', 'tank', 'Water tank', 20).
  BL.GROUPS = [['learn', 'Learn'], ['physics', 'Physics lab'], ['beamlab', 'Beam lab'], ['planning', 'Planning'], ['imaging', 'Imaging lab'], ['clinic', 'Brachytherapy'],
    ['protect', 'Radiation protection'], ['assess', 'Assess'], ['ref', 'Reference']];
  // Training pathways. A section, module or tutorial may list the roles it serves; with none listed it serves all.
  BL.ROLES = [['romp', 'Radiation oncology medical physics', 'ROMP'], ['dimp', 'Diagnostic imaging medical physics', 'DIMP'], ['hp', 'Health physics and radiation safety', 'Health physics']];
  BL.role = () => { const r = BL.store.get('role', null); return BL.ROLES.some(x => x[0] === r) ? r : null; };
  BL.showAll = () => !!BL.store.get('navAll', false) || !BL.role();
  BL.serves = (item, role) => { const r = role || BL.role(); return !r || !item || !Array.isArray(item.roles) || !item.roles.length || item.roles.indexOf(r) >= 0; };
  const roleSubs = new Set();
  BL.onRole = f => { roleSubs.add(f); return () => roleSubs.delete(f); };
  BL.setRole = function (r, all) {
    if (r !== undefined) BL.store.set('role', r);
    if (all !== undefined) BL.store.set('navAll', !!all);
    BL.store.flush();
    // a switch used inside the rail's More fly-out (the foot) keeps the fly-out open and the focus on it across the redraw
    const inFoot = fly && isFoot(fly.ul) && fly.ul.contains(document.activeElement) ? document.activeElement : null;
    for (const f of roleSubs) { try { f(BL.role()); } catch (e) { console.error(e); } }
    const cur = parseHash(); drawNav(ALIAS[cur.name] || cur.name);
    const more = BL.$('nav-more'), foot = BL.$('side-foot');
    if (inFoot && navForm === 'rail' && more && foot && !fly) { openFly(more, foot); if (inFoot.isConnected) { try { inFoot.focus(); } catch (e) { /* focus is a nicety */ } } }
  };
  const sections = [];
  const ALIAS = { module: 'home', assignment: 'assignments', challenge: 'challenges' };
  BL.addSection = function (group, id, title, order, roles) {
    const at = sections.findIndex(s => s.id === id), s = { group: group, id: id, title: title, order: order === undefined ? 50 : order, roles: Array.isArray(roles) ? roles : null };
    if (at >= 0) sections[at] = s; else sections.push(s);
  };
  BL.sectionRoles = function (id, roles) { const s = sections.find(x => x.id === id); if (s) s.roles = roles; };
  BL.alias = function (sub, top) { ALIAS[sub] = top; };          // a sub-page that belongs under another section's tab
  // sections(group) lists what the navigation shows: for a chosen role only the sections that serve it, unless "show all" is on.
  BL.sections = function (group, every) { return sections.filter(s => (!group || s.group === group) && (every || BL.showAll() || BL.serves(s))).sort((a, b) => a.order - b.order); };
  BL.addSection('learn', 'home', 'Home', 10);
  BL.addSection('physics', 'bench', 'Monte Carlo bench', 10); BL.addSection('physics', 'linac', 'Linac', 20); BL.addSection('physics', 'chamber', 'Chamber lab', 40);
  BL.addSection('assess', 'questions', 'Questions', 10); BL.addSection('assess', 'assignments', 'Assignments', 20); BL.addSection('assess', 'challenges', 'Challenges', 30);
  BL.addSection('ref', 'data', 'Data', 10);
  // One stylesheet per file that needs its own rules: BL.addStyle('tank', '.tank-x { ... }').
  BL.addStyle = function (id, css) {
    if (document.getElementById('style-' + id)) return;
    const s = document.createElement('style'); s.id = 'style-' + id; s.textContent = css; document.head.appendChild(s);
  };
  // Registries that any file may add to. Views read them when they are entered, never when the file loads.
  BL.MODULES = []; BL.TUTORIALS = []; BL.TOPICS = []; BL.SCENES = []; BL.ASSIGNMENTS = []; BL.DRILLS = []; BL.REFS = {}; BL.PRESETS = {};
  BL.AREAS = [['physics', 'Radiation physics'], ['dosimetry', 'Dosimetry and detectors'], ['machines', 'Treatment machines'], ['beams', 'Photon and electron beams'],
    ['planning', 'Treatment planning'], ['delivery', 'Delivery techniques'], ['brachy', 'Brachytherapy'], ['imaging', 'Imaging'], ['kv', 'Kilovoltage therapy'],
    ['particles', 'Protons, ions and MR-linacs'], ['protection', 'Radiation protection'], ['qa', 'Quality and safety'], ['radbio', 'Radiobiology'], ['professional', 'Professional practice'],
    // diagnostic imaging pathway
    ['ximaging', 'X-ray imaging'], ['fluoro', 'Fluoroscopy and interventional'], ['mammo', 'Mammography'], ['ctimaging', 'CT imaging'], ['mrimaging', 'MRI'],
    ['usimaging', 'Ultrasound'], ['nmimaging', 'Nuclear medicine imaging'], ['imagequality', 'Image quality'], ['imagingdose', 'Patient dosimetry in imaging'],
    ['imagingprotection', 'Protection in imaging'], ['imagingqa', 'Imaging QA programmes'],
    // health physics pathway
    ['hpfundamentals', 'Radiation physics for protection'], ['hpdosimetry', 'External dosimetry'], ['hpinternal', 'Internal dosimetry'],
    ['hpinstruments', 'Instruments and measurement'], ['hpshielding', 'Shielding and source control'], ['hpenvironment', 'Environment, waste and transport'],
    ['hpemergency', 'Emergencies and accidents'], ['hpregulation', 'Regulation and programmes'], ['hpmedical', 'Medical, industrial and nuclear uses']];
  const addTo = (list, item, what) => { if (!item || !item.id) throw new Error(what + ' needs an id'); const at = list.findIndex(x => x.id === item.id); if (at >= 0) list[at] = item; else list.push(item); return item; };
  BL.addModule = m => addTo(BL.MODULES, m, 'A module');
  BL.addTutorial = t => addTo(BL.TUTORIALS, t, 'A tutorial');
  BL.addScene = s => addTo(BL.SCENES, s, 'A scene');
  BL.addAssignment = a => addTo(BL.ASSIGNMENTS, a, 'An assignment');
  BL.addDrill = d => addTo(BL.DRILLS, d, 'A drill');
  BL.addTopic = function (key, name, area) { const at = BL.TOPICS.findIndex(t => t[0] === key), t = [key, name, area || 'physics']; if (at >= 0) BL.TOPICS[at] = t; else BL.TOPICS.push(t); };
  BL.addRefs = function (map) { for (const k of Object.keys(map)) BL.REFS[k] = Object.assign({ key: k }, BL.REFS[k], map[k]); };
  BL.addPresets = function (view, list) { BL.PRESETS[view] = (BL.PRESETS[view] || []).filter(p => !list.some(q => q.id === p.id)).concat(list); };

  // ---------- activity: the days on which the trainee did something (the streak on the home page) ----------
  // BL.store 'activity' = { d: { 'YYYY-MM-DD': count }, best }. mark(kind) is called by questions, tutorials, lessons and missions.
  const dayKey = t => { const d = new Date(t === undefined ? Date.now() : t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  function actLoad() { let a = BL.store.get('activity', null); if (!a || typeof a !== 'object' || Array.isArray(a)) a = {}; if (!a.d || typeof a.d !== 'object' || Array.isArray(a.d)) a.d = {}; if (!(a.best >= 0)) a.best = 0; return a; }
  function streakOf(days, now) {
    const d = new Date(now); d.setHours(12, 0, 0, 0);
    const today = !!days[dayKey(d.getTime())];
    if (!today) d.setDate(d.getDate() - 1);
    let n = 0; while (days[dayKey(d.getTime())] && n < 4000) { n++; d.setDate(d.getDate() - 1); }
    return { current: n, today: today };
  }
  BL.activity = {
    clock: () => Date.now(),
    day: dayKey,
    mark(kind) {
      const a = actLoad(), now = BL.activity.clock(), k = dayKey(now);
      a.d[k] = (a.d[k] || 0) + 1;
      const keys = Object.keys(a.d).sort(); if (keys.length > 400) for (const x of keys.slice(0, keys.length - 400)) delete a.d[x];
      a.best = Math.max(a.best, streakOf(a.d, now).current);
      if (kind) a.last = String(kind);
      BL.store.set('activity', a);
      return k;
    },
    days() { return Object.assign({}, actLoad().d); },
    // { current: days in a row up to today (or up to yesterday while today is still open), today: active today, best }
    streak(now) { const a = actLoad(), s = streakOf(a.d, now === undefined ? BL.activity.clock() : now); s.best = Math.max(a.best, s.current); return s; },
  };

  // ---------- missions: short goals on a section, with up to three stars (DESIGN.md, "Missions") ----------
  // BL.addMission({ id, section, title, goal, level, roles, preset, steps, hint, learn, stars, auto }) registers one at load time.
  // The section's own code calls BL.missions.step, .progress and .complete when the trainee's action meets the goal; the
  // workbench shows the section's missions in its dock (ui.js). Only the active mission listens, unless it is `auto` (the
  // learning-page missions, which count whatever page the trainee is on). Saved under BL.store 'missions' =
  // { active, m: { id: { s: first start, d: first done, st: best stars, b: best result, r: this run's start, k: steps ticked,
  // p: progress, pn: progress note, c: this run's result } } }, so the progress file carries it.
  BL.MISSIONS = [];
  let mSeq = 0;
  BL.addMission = function (m) {
    if (!m || typeof m !== 'object' || !m.id) throw new Error('A mission needs an id');
    if (typeof m.section !== 'string' || !/^[a-z]+$/.test(m.section)) throw new Error('Mission ' + m.id + ' needs a section (the route it lives on)');
    const x = Object.assign({}, m), old = BL.MISSIONS.find(y => y.id === m.id);
    x.id = String(x.id); x.title = String(x.title || x.id); x.goal = x.goal ? String(x.goal) : '';
    x.level = [1, 2, 3].indexOf(+x.level) >= 0 ? +x.level : 1;
    x.steps = Array.isArray(x.steps) ? x.steps.map(String) : [];
    x.stars = Array.isArray(x.stars) ? x.stars.slice(0, 3).map(String) : [];
    x.roles = Array.isArray(x.roles) && x.roles.length ? x.roles.slice() : null;
    x.preset = x.preset === undefined || x.preset === null || x.preset === '' ? null : String(x.preset);
    x.auto = !!x.auto; x._n = old ? old._n : ++mSeq;
    return addTo(BL.MISSIONS, x, 'A mission');
  };
  const MKEY = 'missions';
  function mLoad() {
    let s = BL.store.get(MKEY, null);
    if (!s || typeof s !== 'object' || Array.isArray(s)) s = {};
    if (!s.m || typeof s.m !== 'object' || Array.isArray(s.m)) s.m = {};
    if (typeof s.active !== 'string') s.active = null;
    return s;
  }
  const mPut = s => BL.store.set(MKEY, s);
  const mGet = id => BL.MISSIONS.find(x => x.id === id) || null;
  const mSubs = new Set();
  const mEmit = ev => { for (const f of Array.from(mSubs)) { try { f(ev); } catch (e) { console.error(e); } } };
  // A started mission is "armed" only once the trainee has acted after the start: a pointer press, a key, a click, or an
  // input or change that the trainee made (event.isTrusted; events a page makes itself do not count), anywhere in the
  // document. Until then step, progress and complete are quiet, so a page whose default set-up already meets a goal
  // credits nothing on "Start". The event that started the mission does not count. Not saved: a mission still active from
  // an earlier session is armed by the trainee's first action in this one. Automatic missions are never started and are exempt.
  let mArm = { id: null, on: false, skip: null };
  const mIsArmed = id => mArm.id === id && mArm.on;
  function mArmOn(ev) {
    if (!ev || ev.isTrusted === false || ev === mArm.skip) return;
    const s = mLoad(); if (!s.active) return;
    if (mArm.id !== s.active) mArm = { id: s.active, on: false, skip: null };
    mArm.on = true;
  }
  const ARM_TYPES = ['pointerdown', 'keydown', 'click', 'input', 'change'];
  for (const t of ARM_TYPES) { try { document.addEventListener(t, mArmOn, true); } catch (e) { /* no document: nothing to arm */ } }
  // a page that reports from inside the trainee's own event (a click handler that completes the goal at once) is armed by
  // that event, whatever order the listeners run in
  const mArmNow = () => { try { const ev = window.event; if (ev && ARM_TYPES.indexOf(ev.type) >= 0) mArmOn(ev); } catch (e) { /* no current event */ } };
  const mLive = (m, s) => { if (!m) return false; if (m.auto) return true; if (s.active !== m.id) return false; if (!mIsArmed(m.id)) mArmNow(); return mIsArmed(m.id); };
  const mRec = (s, id) => s.m[id] || (s.m[id] = { s: Date.now(), r: Date.now() });
  const secVisible = id => !!BL.views[id] && sections.some(q => q.id === id) && BL.sections(null).some(q => q.id === id);
  const secGroup = id => { const q = sections.find(x => x.id === id); return q ? q.group : null; };
  BL.missions = {
    KEY: MKEY,
    get: mGet,
    // the missions of a section (or of every section), for the chosen pathway unless `every` (or "show all sections") is set
    list(section, every) {
      return BL.MISSIONS.filter(m => (!section || m.section === section) && (every || BL.showAll() || BL.serves(m))).sort((a, b) => a.level - b.level || a._n - b._n);
    },
    active() { const s = mLoad(); return s.active && mGet(s.active) ? s.active : null; },
    // { started, done, stars (best, 0 to 3), best: { stars, value, unit, note, t }, progress (0 to 1), steps: [ticked], active, result (this run), note }
    state(id) {
      const s = mLoad(), e = s.m[id] || {}, m = mGet(id), n = m ? m.steps.length : 0, act = s.active === id;
      const k = []; for (let i = 0; i < n; i++) k.push(!!(Array.isArray(e.k) && e.k[i]));
      const run = e.c ? 1 : Math.max(0, Math.min(1, Math.max(+e.p || 0, n ? k.filter(Boolean).length / n : 0)));
      return { started: !!e.s, done: !!e.d, stars: e.st || 0, best: e.b ? Object.assign({}, e.b) : null, progress: e.d && !act ? 1 : run,
        steps: k, active: act, result: e.c ? Object.assign({}, e.c) : null, note: e.pn || '' };
    },
    // start (or replay) a mission: it becomes the active one and its preset is loaded (go: false only marks it)
    start(id, o) {
      const m = mGet(id); if (!m) return false;
      const s = mLoad(), e = s.m[id] || (s.m[id] = {});
      if (!e.s) e.s = Date.now();
      e.r = Date.now(); e.k = []; e.p = 0; e.pn = ''; e.c = null;
      s.active = id; mPut(s); BL.activity.mark('mission');
      mArm = { id: id, on: false, skip: (typeof window !== 'undefined' && window.event) || null };      // a new run, unarmed (a replay too)
      mEmit({ type: 'start', id: id, mission: m });
      if (!(o && o.go === false) && BL.views[m.section]) { const cur = parseHash(); if (m.preset || cur.name !== m.section) BL.go(m.section + (m.preset ? '-' + m.preset : '')); }
      return true;
    },
    stop() { const s = mLoad(), id = s.active; if (!id) return false; s.active = null; mPut(s); mArm = { id: null, on: false, skip: null }; mEmit({ type: 'stop', id: id, mission: mGet(id) }); return true; },
    // whether the active mission has seen the trainee act since it was started (it credits nothing before)
    armed() { const s = mLoad(); return !!s.active && mIsArmed(s.active); },
    // tick a checklist step (0-based); quiet unless the mission is active
    step(id, index) {
      const m = mGet(id), s = mLoad(), i = Math.floor(+index);
      if (!mLive(m, s) || !(i >= 0) || i >= m.steps.length) return false;
      const e = mRec(s, id); if (!Array.isArray(e.k)) e.k = [];
      if (e.k[i]) return false;
      e.k[i] = true; mPut(s); BL.activity.mark('mission');
      mEmit({ type: 'step', id: id, index: i, mission: m });
      return true;
    },
    // partial progress, 0 to 1, with an optional note ("2 of 3 depths"); quiet unless the mission is active
    progress(id, fraction, note) {
      const m = mGet(id), s = mLoad();
      if (!mLive(m, s) || !isFinite(+fraction) || fraction === null) return false;
      const e = mRec(s, id), v = Math.max(0, Math.min(1, +fraction)), nt = note === undefined || note === null ? '' : String(note);
      if (e.p === v && (e.pn || '') === nt) return false;
      e.p = v; e.pn = nt; mPut(s);
      mEmit({ type: 'progress', id: id, progress: v, note: nt, mission: m });
      return true;
    },
    // the goal is met: { stars 1 to 3, value, unit, note }. Idempotent: the same or fewer stars in this run change nothing; the
    // best result is kept. Quiet (returns false) unless the mission is active. It ticks no step (only step() does); a record that an
    // older completion ticked in full loads as it is.
    complete(id, o) {
      const m = mGet(id), s = mLoad();
      if (!mLive(m, s)) return false;
      o = o || {};
      const e = mRec(s, id), raw = o.stars;
      const st = raw !== undefined && raw !== null && raw !== '' && isFinite(+raw) ? Math.max(1, Math.min(3, Math.round(+raw))) : (m.stars.length ? 1 : 3);
      if (e.c && st <= (e.c.stars || 0)) return false;
      const val = typeof o.value === 'number' ? (isFinite(o.value) ? o.value : null) : o.value === undefined || o.value === null ? null : String(o.value);
      const rec = { stars: st, value: val, unit: o.unit ? String(o.unit) : '', note: o.note ? String(o.note) : '', t: Date.now() };
      const first = !e.d, better = st > (e.st || 0);
      e.c = rec; e.p = 1;
      if (first) e.d = rec.t;
      if (better) { e.st = st; e.b = rec; }
      // a completion ticks no step: only step() does, so a record shows which steps the trainee took (progress is still 1 through e.c)
      mPut(s); BL.store.flush(); BL.activity.mark('mission');
      mEmit({ type: 'complete', id: id, mission: m, stars: st, first: first, better: better, result: rec });
      return true;
    },
    // the mission to suggest after this one: the next open one in the same section, then the same area, then anywhere
    next(id) {
      const m = mGet(id), s = mLoad(), all = BL.missions.list(null), sec = m ? m.section : null, g = sec ? secGroup(sec) : null;
      const open = x => x.id !== id && !x.auto && !(s.m[x.id] && s.m[x.id].d);
      return all.find(x => x.section === sec && open(x)) || all.find(x => g && x.section !== sec && secGroup(x.section) === g && open(x) && secVisible(x.section))
        || all.find(x => open(x) && secVisible(x.section)) || null;
    },
    // totals over a list of missions (default: every mission for the pathway)
    summary(list) {
      const L = list || BL.missions.list(null), s = mLoad(); let done = 0, stars = 0, started = 0, three = 0;
      for (const m of L) { const e = s.m[m.id]; if (!e) continue; if (e.s) started++; if (e.d) done++; stars += e.st || 0; if (e.st === 3) three++; }
      return { total: L.length, done: done, stars: stars, max: 3 * L.length, started: started, three: three };
    },
    on(fn) { if (typeof fn === 'function') mSubs.add(fn); return () => mSubs.delete(fn); },
    // forget one mission's record (or every record with no id): for "start again" and for tests
    reset(id) { const s = mLoad(); if (id) { delete s.m[id]; if (s.active === id) s.active = null; } else { s.m = {}; s.active = null; } mPut(s); mEmit({ type: 'reset', id: id || null }); },
  };

  // ---------- names: the sidebar name of a section is its title in the section facts (BL.meta: two renames, home and bench) ----------
  function nameOf(id) {
    try { const m = BL.meta ? BL.meta(id) : null; if (m && m.title) return m.title; } catch (e) { /* the registry name stands */ }
    const s = sections.find(x => x.id === id);
    return s ? s.title : (BL.views[id] && BL.views[id].title) || (id ? id.charAt(0).toUpperCase() + id.slice(1) : '');
  }
  const groupName = g => { const x = BL.GROUPS.find(y => y[0] === g); return x ? x[1] : ''; };
  const groupShort = g => { try { const m = BL.meta && BL.meta.group ? BL.meta.group(g) : null; if (m && m.short) return m.short; } catch (e) { /* the full name */ } return groupName(g); };
  const icon = (name, o) => { try { return BL.ui && BL.ui.icon ? BL.ui.icon(name, o) : null; } catch (e) { return null; } };
  const glyphOf = (id, size) => { try { return BL.glyph && BL.meta && BL.meta(id) ? BL.glyph(id, { size: size || 24 }) : null; } catch (e) { return null; } };
  function splitRoute(route) { const m = String(route || '').match(/^([a-z]+)(?:-([a-z0-9-]+))?$/); return m ? { name: m[1], arg: m[2] || '' } : null; }
  const routeOf = r => r.name + (r.arg ? '-' + r.arg : '');
  // the name of what a route opens: the set-up, lesson, tutorial, assignment or scene, else the section or page
  function routeName(route) {
    const r = splitRoute(route); if (!r) return '';
    const find = list => { const x = (list || []).find(y => y && y.id === r.arg); return x ? String(x.title || x.name || '') : ''; };
    if (r.arg && r.name === 'module') return find(BL.MODULES);
    if (r.arg && r.name === 'tutorial') return find(BL.TUTORIALS);
    if (r.arg && r.name === 'assignment') return find(BL.ASSIGNMENTS);
    if (r.arg && r.name === 'challenge') return find(BL.G && BL.G.LEVELS);       // a challenge: its level's title
    const sub = r.arg ? (find(BL.PRESETS && BL.PRESETS[r.name]) || (r.name === 'bench' ? find(BL.SCENES) : '')) : '';
    if (sub) return sub;
    if (r.name === 'labs') return r.arg ? groupName(r.arg) : 'All labs';
    return sections.some(s => s.id === r.name) ? nameOf(r.name) : (BL.views[r.name] && BL.views[r.name].title) || '';
  }

  // ---------- visits: one log of the pages opened (store key visits, newest first, at most 200) ----------
  // Each visit is { r: route, t: when it opened (ms), d: how long it stayed open (ms; null for one read in from 3.0.2) }. The
  // first reading fills the log once from what 3.0.2 kept: the places, the palette's recent rows (cmdkRecent) and the lesson
  // and tutorial records, so a returning trainee's Continue is never empty. BL.places(), Continue (BL.resume), Recent and the
  // palette read it; the old keys are left as they were.
  const PLACE_GROUPS = ['physics', 'beamlab', 'planning', 'imaging', 'clinic', 'protect'];
  const VISIT_MAX = 200, DWELL_MIN = 5000, PIN_MAX = 8, RECENT_N = 3;
  function placeKey(route) {
    const r = splitRoute(route); if (!r) return null;
    const sec = sections.find(s => s.id === r.name);
    if (sec && PLACE_GROUPS.indexOf(sec.group) >= 0) return r.name;
    if (r.arg && (r.name === 'tutorial' || r.name === 'module')) return route;
    if (r.arg && r.name === 'challenge') return r.name;
    return null;
  }
  function seedVisits() {
    const out = [], add = (r, t) => { if (typeof r === 'string' && splitRoute(r) && isFinite(t) && t > 0) out.push({ r: r, t: +t, d: null }); };
    const pl = BL.store.get('places', []);
    if (Array.isArray(pl)) for (const p of pl) if (p) add(p.r, p.t);
    const mods = BL.store.get('modules', {});
    if (mods && typeof mods === 'object') for (const id of Object.keys(mods)) { const m = mods[id]; if (m && isFinite(m.t)) add('module-' + id, m.t); }
    const tut = BL.store.get('tutorials', {});
    if (tut && typeof tut === 'object') for (const id of Object.keys(tut)) {
      const x = tut[id]; if (id === '_f' || !x || typeof x !== 'object' || !(x.step > 0 || x.max > 0 || x.done)) continue;
      let t = isFinite(x.t) ? +x.t : 0;
      if (x.a && typeof x.a === 'object') for (const k of Object.keys(x.a)) { const e = x.a[k]; if (e && isFinite(e.mt) && e.mt > t) t = +e.mt; }
      add('tutorial-' + id, t || 1);
    }
    // the palette's rows carry no time: they keep their order, just older than everything above
    const oldest = out.reduce((m, v) => Math.min(m, v.t), Date.now());
    const ck = BL.store.get('cmdkRecent', []);
    if (Array.isArray(ck)) ck.forEach((x, i) => { if (x && !/^action-/.test(String(x.r))) add(x.r, oldest - 1000 * (i + 1)); });
    out.sort((a, b) => b.t - a.t);
    const seen = new Set(), log = out.filter(v => { if (seen.has(v.r)) return false; seen.add(v.r); return true; }).slice(0, VISIT_MAX);
    if (log.length) BL.store.set('visits', log);      // nothing to seed writes nothing, so reading an erased state leaves it empty
    return log;
  }
  function visitList() {
    const raw = BL.store.get('visits', null);
    const l = Array.isArray(raw) ? raw : seedVisits();
    return l.filter(v => v && typeof v.r === 'string' && isFinite(v.t));
  }
  let visitNow = null;                  // the visit being made: { r, t, d0: dwell before this stretch, at: start of this stretch }
  function dwellNow(final) {
    if (!visitNow) return;
    const l = visitList(), v = l.find(x => x.r === visitNow.r && x.t === visitNow.t);
    if (v) { v.d = Math.max(0, visitNow.d0 + Date.now() - visitNow.at); BL.store.set('visits', l); }
    if (final) visitNow = null;
  }
  // The same page as the newest visit (a reload, the same address again, the page drawn again for a pathway change) goes on
  // with that visit, adding to its dwell, rather than logging the page a second time.
  function noteVisit(route) {
    if (!splitRoute(route) || /^lost\b/.test(route)) return;
    const l = visitList(), top = l[0], now = Date.now();
    if (top && top.r === route) { visitNow = { r: top.r, t: top.t, d0: isFinite(top.d) && top.d > 0 ? +top.d : 0, at: now }; return; }
    const v = { r: route, t: now, d: 0 };
    BL.store.set('visits', [v].concat(l).slice(0, VISIT_MAX));
    visitNow = { r: v.r, t: v.t, d0: 0, at: now };
  }
  try {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { dwellNow(false); BL.store.flush(); } });
    window.addEventListener('pagehide', () => { dwellNow(false); BL.store.flush(); });
  } catch (e) { /* the dwell is counted at the next page */ }
  // BL.visits(): the log, newest first (a copy)
  BL.visits = () => visitList().map(v => ({ r: v.r, t: v.t, d: v.d === undefined ? null : v.d }));
  // BL.places(): the simulators, tutorials, modules and challenges opened most recently, one per section, at most eight,
  // as 3.0.2 gave them: [{ r: route, t: time }]
  BL.places = function () {
    const out = [], seen = new Set();
    for (const v of visitList()) { const k = placeKey(v.r); if (!k || seen.has(k)) continue; seen.add(k); out.push({ r: v.r, t: v.t }); if (out.length >= 8) break; }
    return out;
  };
  // BL.resume(): where Continue goes: the newest place that is not the page open now, { r, t, name }, or null. A lesson read to its
  // end is passed over: there is nothing in it to continue
  BL.resume = function () {
    const cur = current ? currentRoute() : '', ck = cur ? placeKey(cur) : null;
    for (const p of BL.places()) {
      if (p.r === cur || (ck && placeKey(p.r) === ck)) continue;
      const sp = splitRoute(p.r); if (!sp || !BL.views[sp.name]) continue;
      if (sp.name === 'module' && BL.syllabus && BL.syllabus.isRead && BL.syllabus.isRead(sp.arg)) continue;
      const nm = routeName(p.r); if (nm) return { r: p.r, t: p.t, name: nm };
    }
    return null;
  };
  // the three newest pages that stayed open at least 5 s, other than the page open now, Home, All labs and Continue's place
  function recentList(cur) {
    const res = BL.resume(), out = [], skip = new Set([cur, res ? res.r : '', 'home', 'labs']);
    for (const v of visitList()) {
      if (out.length >= RECENT_N) break;
      if (skip.has(v.r) || !(v.d === null || v.d === undefined || v.d >= DWELL_MIN)) continue;
      const sp = splitRoute(v.r); if (!sp || !BL.views[sp.name] || sp.name === 'lost') continue;
      const nm = routeName(v.r); if (!nm) continue;
      skip.add(v.r); out.push({ r: v.r, name: nm });
    }
    return out;
  }

  // ---------- pins: up to eight sections kept at the top of the sidebar (store key pins) ----------
  const pinSubs = new Set();
  function pinList() {
    const l = BL.store.get('pins', []);
    return Array.isArray(l) ? l.filter((x, i) => typeof x === 'string' && l.indexOf(x) === i && sections.some(s => s.id === x)).slice(0, PIN_MAX) : [];
  }
  BL.pins = {
    list: () => pinList(),
    has: id => pinList().indexOf(id) >= 0,
    // toggle(id, on): pins or unpins a section (on: true or false forces it); gives whether it is pinned afterwards
    toggle(id, on) {
      const l = pinList(), at = l.indexOf(id), want = on === undefined ? at < 0 : !!on;
      if (!sections.some(s => s.id === id)) return false;
      if (want && at < 0) {
        if (l.length >= PIN_MAX) { BL.toast('Up to eight sections can be pinned. Unpin one first.'); return false; }
        l.push(id);
      } else if (!want && at >= 0) l.splice(at, 1);
      BL.store.set('pins', l);
      drawPins();
      try { if (BL.ui && BL.ui.announce) BL.ui.announce(nameOf(id) + (want ? ' pinned' : ' unpinned')); } catch (e) { /* the announcement is a convenience */ }
      for (const f of Array.from(pinSubs)) { try { f(l.slice()); } catch (e) { console.error(e); } }
      return want;
    },
    // on(fn): fn(list) after every change; gives its off
    on(fn) { if (typeof fn === 'function') pinSubs.add(fn); return () => pinSubs.delete(fn); },
  };
  BL.navSeq = 0;

  let current = null;
  // A plain #name or #name-argument. No hash is home; a name no view has, or an address of another form, opens the lost page.
  function parseHash() {
    const raw = (location.hash || '').replace(/^#/, '');
    if (!raw) return { name: 'home', arg: '' };
    const m = raw.match(/^([a-z]+)(?:-([a-z0-9-]+))?$/);
    // the lost page reads the address as typed: escapes are decoded (#Water%20tank asks for "Water tank")
    if (!m || !BL.views[m[1]]) { let asked = raw; try { asked = decodeURIComponent(raw); } catch (e) { /* a broken escape stays as it is */ } return { name: 'lost', arg: '', asked: asked }; }
    return { name: m[1], arg: m[2] || '' };
  }

  // ---------- the sidebar's form: drawer under 1024 px, rail to 1279, from 1280 as html[data-side] says ----------
  // html[data-side-now] is the form in use ('drawer', 'rail' or 'open'); 11-nav.css keys on it. Auto (no data-side, or 'auto')
  // gives the rail on a simulator and on All labs (html[data-page] 'simulator' or 'launcher'), the open sidebar elsewhere.
  const MQ = { drawer: '(max-width: 1023.98px)', mid: '(min-width: 1024px) and (max-width: 1279.98px)', wide: '(min-width: 1280px)' };
  const mq = q => { try { return !!(window.matchMedia && window.matchMedia(q).matches); } catch (e) { return false; } };
  function sideForm() {
    if (mq(MQ.drawer)) return 'drawer';
    if (mq(MQ.mid)) return 'rail';
    if (!mq(MQ.wide)) return 'open';
    const root = document.documentElement, s = root.getAttribute('data-side') || 'auto';
    if (s === 'rail' || s === 'open') return s;
    return /^(simulator|launcher)$/.test(root.getAttribute('data-page') || '') ? 'rail' : 'open';
  }
  let navForm = null, navTop = null;
  function syncSide() {
    const f = sideForm();
    try { if (document.documentElement.getAttribute('data-side-now') !== f) document.documentElement.setAttribute('data-side-now', f); } catch (e) { /* the attribute only styles the shell */ }
    if (navForm !== null && f !== navForm && navTop !== null) drawNav(navTop);
    return f;
  }
  // BL.sideNow(): the sidebar takes its form at once (ui.workbench calls it when it marks a simulator page), so a page that
  // measures itself while it is built measures the width it will keep, not the width before the sidebar folds
  BL.sideNow = () => syncSide();
  try {
    for (const q of [MQ.drawer, MQ.mid, MQ.wide]) { const m = window.matchMedia ? window.matchMedia(q) : null; if (m && m.addEventListener) m.addEventListener('change', () => syncSide()); }
    if (window.MutationObserver) new MutationObserver(() => syncSide()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-side', 'data-page'] });
  } catch (e) { /* the form is set again at each page */ }

  // ---------- the rail's fly-out: the group's own list (#nav-list-<g>), shown beside the rail ----------
  // A group button opens it; the focus goes to the current (or first) section; arrows, Home and End move; Escape closes it and
  // returns to the button; it closes when the focus leaves it (Tab past the last link lands on the next rail button), on a
  // click outside and on a page change. Closed, the list is hidden (display: none, out of the accessibility tree).
  let fly = null;
  function flyOutside(ev) { if (fly && !fly.ul.contains(ev.target) && !fly.btn.contains(ev.target)) closeFly(false); }
  function placeFly() {
    if (!fly) return;
    let b; try { b = fly.btn.getBoundingClientRect(); } catch (e) { return; }
    const vh = window.innerHeight || 800, topBar = document.querySelector('.top'), tb = topBar ? topBar.getBoundingClientRect().bottom : 0;
    fly.ul.style.maxHeight = Math.max(160, vh - 16) + 'px';
    const hh = fly.ul.offsetHeight || 0;
    let top = Math.max(b.top, tb + 4, 8);
    if (top + hh > vh - 8) top = Math.max(8, vh - 8 - hh);
    fly.ul.style.top = Math.round(top) + 'px';
  }
  // The sidebar's foot (#side-foot: pathway, "Show all sections", Display and access, version) has no room in the rail: there the
  // rail's last button, #nav-more ("More"), opens it as a fly-out in the same way. The foot is never hidden by this code (in
  // the open sidebar and the drawer it stays where it is); in the rail 11-nav.css shows it only while it is a fly-out.
  const isFoot = el => !!el && el.id === 'side-foot';
  function openFly(btn, ul) {
    closeFly(false);
    if (!isFoot(ul)) ul.hidden = false;
    ul.classList.add('flyout', 'casework'); ul.setAttribute('data-state', 'enter');
    btn.setAttribute('aria-expanded', 'true');
    const L = { el: ul, kind: 'menu', close: why => closeFly(why === 'escape') };
    fly = { btn: btn, ul: ul, L: L };
    placeFly();
    try { if (BL.ui && BL.ui.layers) BL.ui.layers.push(L); } catch (e) { /* Escape is also handled by the list */ }
    document.addEventListener('pointerdown', flyOutside, true);
    window.addEventListener('resize', placeFly);
    const nav = BL.$('nav'); if (nav) nav.addEventListener('scroll', placeFly);
    const shown = e => !!e && e.getClientRects().length > 0;
    const cur = ul.querySelector('a[aria-current="page"]'), first = isFoot(ul) ? Array.from(ul.querySelectorAll('a[href], button, input, select')).find(shown) : ul.querySelector('a[href]');
    try { (cur || first || ul).focus(); } catch (e) { /* focus is a nicety */ }
  }
  function closeFly(focusBack) {
    if (!fly) return;
    const f = fly; fly = null;
    if (!isFoot(f.ul)) f.ul.hidden = true;
    f.ul.classList.remove('flyout', 'casework'); f.ul.removeAttribute('data-state');
    f.ul.style.top = ''; f.ul.style.maxHeight = '';
    f.btn.setAttribute('aria-expanded', 'false');
    try { if (BL.ui && BL.ui.layers) BL.ui.layers.remove(f.L); } catch (e) { /* ignore */ }
    document.removeEventListener('pointerdown', flyOutside, true);
    window.removeEventListener('resize', placeFly);
    const nav = BL.$('nav'); if (nav) nav.removeEventListener('scroll', placeFly);
    if (focusBack) { try { f.btn.focus(); } catch (e) { /* ignore */ } }
  }
  function flyKeys(ev, ul) {
    if (!fly || fly.ul !== ul) return;
    if (ev.key === 'Escape') { ev.preventDefault(); if (ev.stopPropagation) ev.stopPropagation(); closeFly(true); return; }
    const links = Array.from(ul.querySelectorAll('a[href]')), i = links.indexOf(document.activeElement);
    let j = -1;
    if (ev.key === 'ArrowDown') j = i < 0 ? 0 : (i + 1) % links.length;
    else if (ev.key === 'ArrowUp') j = i < 0 ? links.length - 1 : (i - 1 + links.length) % links.length;
    else if (ev.key === 'Home') j = 0; else if (ev.key === 'End') j = links.length - 1;
    if (j >= 0 && links[j]) { ev.preventDefault(); links[j].focus(); }
  }

  // BL.noBreak(text): the text with a no-break space between a number and its unit ("6 MV") and on both sides of a
  // multiplication sign between sizes ("10 \u00d7 10 cm"), so a line never parts them. For words drawn on the page only: a stored
  // name, a title and a name for speech stay as they are. Doing it twice changes nothing. The kit joins the words of a page's
  // heads, hints, notes and lines with it (ui.js, joinWords).
  const NBSP = String.fromCharCode(160);
  const UNIT_WORD = '%|\u00b0C?|(?:[munp\u00b5\u03bckMGT]?(?:Gy|Sv|Bq|eV|Hz|T|A|C|V|W|J|s|m|g)|[ckMh]?Pa|c[mg]|dm|cGy|cSv|kVp|MVp|mAs|MU|HU|ppm|dB|min|h|K)(?![A-Za-z\u00c0-\u024f\u0370-\u03ff])';
  const UNIT_GAP = new RegExp('([0-9]) (?=(?:' + UNIT_WORD + '))', 'g'), CROSS_GAP = /([0-9]|[0-9][ \u00a0][cm]m) ([\u00d7x]) (?=[0-9])|(\u00d7) (?=[0-9])/g;
  BL.noBreak = t => {
    t = String(t === undefined || t === null ? '' : t);
    return t.indexOf(' ') < 0 ? t : t.replace(CROSS_GAP, (m, a, x, y) => (y || a + NBSP + x) + NBSP).replace(UNIT_GAP, '$1' + NBSP);
  };

  // ---------- the navigation (#nav, the sidebar) ----------
  // Top to bottom: #nav-home, #nav-labs, #nav-resume (Continue), #nav-pins, #nav-recent, then every group (area) that has
  // sections for the chosen pathway: #nav-g-<g> (data-g, aria-controls nav-list-<g>) over #nav-list-<g> of a.side-link[data-s].
  // Open (and in the drawer) a group button opens and closes its list; the current section's group opens; one the trainee
  // opened or closed keeps its state (BL.store navOpen). In the rail a group button opens its list as a fly-out. One element says
  // where the page is: aria-current="page" on the page's own row (a set-up counts as its section), and aria-current="true" on
  // Home for a page that belongs to Home without being it (search, the pathway chooser) and on the group Learn for a lesson, which
  // stands in no list; none on the lost page.
  // While the current section's list is hidden (the rail, or its group closed), its group button carries aria-current="true", so the visible sidebar still says where the page is.
  // Everything is drawn from the store on each page change.
  function navRow(o) {
    return h('a', { class: 'nav-row' + (o.cls ? ' ' + o.cls : ''), id: o.id || null, href: o.href, 'data-s': o.s || null, 'aria-current': o.current === true ? 'page' : o.current || null, 'aria-label': o.aria || null },
      o.icon ? h('span', { class: 'nav-well', 'aria-hidden': 'true' }, icon(o.icon, { size: 20 })) : o.glyph ? h('span', { class: 'nav-well', 'aria-hidden': 'true' }, glyphOf(o.glyph, 20)) : null,
      h('span', { class: 'nav-label', text: o.label }), o.end ? h('span', { class: 'nav-end', text: o.end }) : null);
  }
  function blockOf(id, title, rows) {
    const box = BL.$(id) || h('div', { class: 'nav-block', id: id });
    clear(box);
    box.hidden = !rows.length;
    if (rows.length) box.appendChild(h('p', { class: 'nav-eyebrow', id: id + '-h', text: title }));
    if (rows.length) box.appendChild(h('ul', { class: 'nav-list', 'aria-labelledby': id + '-h' }, rows.map(r => h('li', null, r))));
    return box;
  }
  function drawPins() {
    const rows = pinList().filter(id => BL.views[id]).map(id => navRow({ href: '#' + id, label: nameOf(id), glyph: id, cls: 'nav-sub' }));
    return blockOf('nav-pins', 'Pinned', rows);
  }
  function drawRecent(cur) {
    const rows = recentList(cur).map(v => navRow({ href: '#' + v.r, label: BL.noBreak(v.name), cls: 'nav-sub' }));
    return blockOf('nav-recent', 'Recent', rows);
  }
  // Continue: the newest place (BL.resume). With nothing to continue the row reads "Start" and leads to the lesson Home offers: the
  // first of the pathway, or the next one not yet read; with every lesson read, to the study plan (the same id, #nav-resume).
  function resumeRow() {
    let res = BL.resume(), word = 'Continue';
    if (!res) {         // nothing to continue: the next lesson of the pathway, other than the one open now
      let first = null, all = false;
      try { if (BL.syllabus && BL.syllabus.nextLesson) { first = BL.syllabus.nextLesson(current ? currentRoute() : ''); all = !first && BL.syllabus.flat().length > 1; } } catch (e) { first = null; }
      if (all && BL.views.plan) res = { r: 'plan', name: nameOf('plan') };
      const m = res ? null : first || (BL.MODULES || []).find(x => x && BL.serves(x)) || (BL.MODULES || [])[0];
      if (m && BL.views.module) { res = { r: 'module-' + m.id, name: String(m.title || '') }; word = 'Start'; }
    }
    if (!res) return null;
    return navRow({ id: 'nav-resume', href: '#' + res.r, label: word, end: BL.noBreak(res.name), icon: 'next', cls: 'nav-solo nav-resume', aria: word + ': ' + res.name });
  }
  function drawNav(top) {
    const nav = BL.$('nav'), sec = sections.find(s => s.id === top), g = sec ? sec.group : null;
    const form = sideForm(), rail = form === 'rail';
    closeFly(false);
    navForm = form; navTop = top;
    try { document.documentElement.setAttribute('data-side-now', form); } catch (e) { /* the attribute only styles the shell */ }
    const icons = (BL.ui && BL.ui.GROUP_ICON) || {};
    let open = BL.store.get('navOpen', {});
    if (!open || typeof open !== 'object') open = {};
    if (g && g !== navGroup) { navGroup = g; if (open[g] === false) { open = Object.assign({}, open); delete open[g]; BL.store.set('navOpen', open); } }
    const tg = BL.$('side-toggle');
    if (tg && !tg.firstChild) { const ic = icon('sidebar', { size: 20 }); if (ic) { tg.appendChild(ic); tg.hidden = false; } }
    if (nav) {
      const cur = current ? currentRoute() : '', onHome = top === 'home' && (!cur || cur === 'home'), lesson = /^module-/.test(cur);
      clear(nav);
      const count = sections.filter(s => BL.views[s.id] && s.id !== 'home').length;      // as All labs counts them: Home is not one of them
      nav.appendChild(h('ul', { class: 'nav-list nav-top' },
        h('li', null, navRow({ id: 'nav-home', href: '#home', s: 'home', label: nameOf('home'), icon: 'home', current: onHome || (top === 'home' && !lesson && 'true'), cls: 'nav-solo', aria: nameOf('home') })),
        BL.views.labs ? h('li', null, navRow({ id: 'nav-labs', href: '#labs', label: 'All labs', end: String(count), icon: 'labs', current: top === 'labs', cls: 'nav-solo', aria: 'All labs, ' + count + ' sections' })) : null,
        h('li', null, resumeRow())));
      nav.appendChild(drawPins());
      nav.appendChild(drawRecent(cur));
      nav.appendChild(h('div', { class: 'nav-sep', 'aria-hidden': 'true' }));
      for (const gr of BL.GROUPS) {
        const list = BL.sections(gr[0]).filter(s => BL.views[s.id] && s.id !== 'home');
        if (!list.length) continue;
        const isOpen = !rail && (open[gr[0]] === undefined ? gr[0] === g : !!open[gr[0]]), lid = 'nav-list-' + gr[0];
        // the name holds the words shown: in the rail a short name the full one does not contain comes first ("Beams, Beam lab")
        const sh = groupShort(gr[0]), gname = rail && sh && gr[1].toLowerCase().indexOf(sh.toLowerCase()) < 0 ? sh + ', ' + gr[1] : gr[1];
        // on Home, search and the pathway chooser the Home row is the one mark: its group (Learn) is not marked a second time. A
        // lesson stands in no list of the sidebar, so its group is the mark, open or shut
        const here = gr[0] === g && (top !== 'home' || lesson);
        const btn = h('button', { type: 'button', class: 'side-gh' + (here ? ' is-current' : ''), id: 'nav-g-' + gr[0], 'data-g': gr[0], 'aria-expanded': String(isOpen), 'aria-controls': lid, 'aria-label': gname, 'aria-current': here && (!isOpen || lesson) ? 'true' : null },
          h('span', { class: 'nav-well', 'aria-hidden': 'true' }, icon(icons[gr[0]] || 'book', { size: 20, class: 'side-gi' })), h('span', { class: 'side-gt', text: gr[1] }),
          h('span', { class: 'nav-short', 'aria-hidden': 'true', text: groupShort(gr[0]) }), icon('chevron-down', { size: 16, class: 'side-chev' }));
        const ul = h('ul', { class: 'side-list', id: lid, hidden: !isOpen, 'aria-label': gr[1] },
          h('li', { class: 'flyout-h', 'aria-hidden': 'true' }, h('span', { class: 'flyout-name', text: gr[1] }), h('span', { class: 'flyout-count', text: list.length + (list.length === 1 ? ' section' : ' sections') })),
          list.map(s => h('li', null, h('a', { class: 'side-link', href: '#' + s.id, 'data-s': s.id, 'aria-current': s.id === top ? 'page' : null },
            h('span', { class: 'side-glyph', 'aria-hidden': 'true' }, glyphOf(s.id, 20)), h('span', { class: 'side-lt', text: nameOf(s.id) })))));
        btn.addEventListener('click', () => {
          if (navForm === 'rail') { if (fly && fly.ul === ul) closeFly(false); else openFly(btn, ul); return; }
          const on = btn.getAttribute('aria-expanded') !== 'true', o = Object.assign({}, BL.store.get('navOpen', {}));
          btn.setAttribute('aria-expanded', String(on)); ul.hidden = !on; o[gr[0]] = on; BL.store.set('navOpen', o);
          if (here && !lesson) { if (on) btn.removeAttribute('aria-current'); else btn.setAttribute('aria-current', 'true'); }
        });
        ul.addEventListener('keydown', ev => flyKeys(ev, ul));
        ul.addEventListener('focusout', ev => { const to = ev.relatedTarget; if (fly && fly.ul === ul && to && !ul.contains(to)) closeFly(false); });
        nav.appendChild(h('div', { class: 'side-group' }, btn, ul));
      }
      // the rail's last button: the sidebar's foot as a fly-out (11-nav.css shows the button in the rail only)
      const foot = BL.$('side-foot');
      if (foot) {
        const more = h('button', { type: 'button', class: 'nav-more', id: 'nav-more', 'aria-expanded': 'false', 'aria-controls': 'side-foot', 'aria-label': 'More: pathway, all sections, display and access' },
          h('span', { class: 'nav-well', 'aria-hidden': 'true' }, icon('more', { size: 20 })), h('span', { class: 'nav-short', 'aria-hidden': 'true', text: 'More' }));
        more.addEventListener('click', () => { if (fly && fly.ul === foot) closeFly(false); else openFly(more, foot); });
        nav.appendChild(more);
        if (!foot.dataset.fly) {
          foot.dataset.fly = '1';
          foot.addEventListener('keydown', ev => { if (ev.key === 'Escape' && fly && fly.ul === foot) { ev.preventDefault(); if (ev.stopPropagation) ev.stopPropagation(); closeFly(true); } });
          foot.addEventListener('focusout', ev => { const to = ev.relatedTarget; if (fly && fly.ul === foot && to && !foot.contains(to)) closeFly(false); });
        }
      }
      railCut();
    }
  }
  // the rail scrolls when the window is short: a fade at its foot says there is more below (class is-more-below on #nav)
  function railCut() {
    const nav = BL.$('nav'); if (!nav) return;
    let more = false;
    // more than the rail's own end padding (8 px) left below: a focused last item scrolled into view leaves only that padding
    try { more = navForm === 'rail' && nav.scrollHeight - nav.clientHeight - nav.scrollTop > 12; } catch (e) { more = false; }
    if (nav.classList.contains('is-more-below') !== more) nav.classList.toggle('is-more-below', more);
  }
  try {
    const nav0 = BL.$('nav');
    if (nav0) nav0.addEventListener('scroll', railCut, { passive: true });
    window.addEventListener('resize', railCut);
    if (window.ResizeObserver && nav0) new ResizeObserver(() => railCut()).observe(nav0);
  } catch (e) { /* the fade is a hint */ }
  let navGroup = null;

  // ---------- the breadcrumb (#crumbs): Area › Section › Here ----------
  // The area is a menu button (#crumb-area) listing the area's sections with their glyphs and "All of this area"; the section
  // is a link back when something below it is open; the last part (#crumb-here, or the section itself) is the page
  // (aria-current). A lesson is named after the area, without "Home". Below 600 px a back chevron and the last part show.
  let crumbMenu = null, crumbHere = '';
  function drawCrumbs(r, root) {
    const crumbs = BL.$('crumbs'); if (!crumbs) return;
    if (crumbMenu && crumbMenu.isOpen()) { try { crumbMenu.close(false); } catch (e) { /* ignore */ } }
    crumbMenu = null;
    clear(crumbs);
    const top = ALIAS[r.name] || r.name, sec = sections.find(s => s.id === top), g = sec ? sec.group : null;
    let here = '';
    if (r.name === 'labs') here = r.arg ? groupName(r.arg) : '';      // an unknown area is All labs itself (BL.unknownArg says so)
    else if (crumbHere) here = crumbHere;
    else if (!(sec && r.name === sec.id && !r.arg)) { const pp = pageParts(r, root); here = pp.length > 1 ? pp[pp.length - 1] : (sec && r.name !== top ? (root ? pp[0] : routeName(routeOf(r))) : ''); }
    const items = [];
    let back = null;
    if (g && r.name !== 'home') {          // Home is the crumb's only part on Home
      const btn = h('button', { type: 'button', class: 'crumb-btn', id: 'crumb-area' }, h('span', { text: groupName(g) }), icon('chevron-down', { size: 16 }));
      items.push(h('li', { class: 'crumb-area' }, btn));
      const secs = BL.sections(g).filter(s => BL.views[s.id]);
      try {
        if (BL.ui && BL.ui.menu) crumbMenu = BL.ui.menu(btn, { id: 'crumb-menu', label: groupName(g), title: groupName(g) + ' · ' + secs.length + (secs.length === 1 ? ' section' : ' sections'),
          items: () => secs.map(s => ({ label: nameOf(s.id), href: '#' + s.id, current: s.id === top })).concat(BL.views.labs ? [{ label: 'All of this area', href: '#labs-' + g, id: 'crumb-menu-all' }] : []),
          onOpen: M => { for (const it of M.el.querySelectorAll('.ui-menu-item')) { const id = (it.getAttribute('href') || '').replace(/^#/, ''); const gl = id.indexOf('labs-') === 0 ? icon('labs', { size: 20 }) : glyphOf(id, 20); if (gl) it.insertBefore(h('span', { class: 'crumb-gl', 'aria-hidden': 'true' }, gl), it.firstChild); } } });
      } catch (e) { crumbMenu = null; }
    }
    const showSec = sec && !(top === 'home' && r.name !== 'home');
    if (showSec) {
      items.push(h('li', { class: 'crumb-sec' }, here ? h('a', { href: '#' + sec.id, text: nameOf(sec.id) }) : h('span', { 'aria-current': 'page', text: nameOf(sec.id) })));
      back = here ? { href: '#' + sec.id, name: nameOf(sec.id) } : (BL.views.labs ? { href: '#labs-' + g, name: groupName(g) } : null);
    } else if (r.name === 'labs') {
      items.push(h('li', { class: 'crumb-sec' }, here ? h('a', { href: '#labs', text: 'All labs' }) : h('span', { 'aria-current': 'page', text: 'All labs' })));
      if (here) back = { href: '#labs', name: 'All labs' };
    } else if (!sec) {
      const own = r.name === 'lost' ? 'Page not found' : (BL.views[r.name] && BL.views[r.name].title) || (root && root.querySelector && root.querySelector('h1') ? String(root.querySelector('h1').textContent || '').trim() : '') || r.name.charAt(0).toUpperCase() + r.name.slice(1);
      items.push(h('li', { class: 'crumb-sec' }, h('span', { 'aria-current': 'page', text: BL.noBreak(own) })));
      here = '';
    } else if (here) back = { href: '#home', name: nameOf('home') };
    if (back && top === 'home' && !here) back = null;
    if (here) items.push(h('li', { class: 'crumb-here' }, h('span', { id: 'crumb-here', 'aria-current': 'page', text: BL.noBreak(here) })));
    if (items.length) {
      items[items.length - 1].classList.add('is-last');
      // below 600 px the last part keeps to one line and may end in an ellipsis (11-nav.css): the whole name is the page's h1 or
      // its set-up switcher just below, and the window title; screen readers read the whole text. The page test allows this cut.
      const kid = items[items.length - 1].firstElementChild; if (kid) kid.setAttribute('data-v4-allow-clip', 'crumb');
    }
    if (back) items.unshift(h('li', { class: 'crumb-back' }, h('a', { class: 'crumb-back-link', href: back.href, 'aria-label': 'Back to ' + back.name }, icon('chevron-left', { size: 20 }))));
    crumbs.appendChild(h('ol', null, items));
  }

  // ---------- history: every entry keeps its place ----------
  // history.scrollRestoration is manual; each entry carries a counter (history.state.bl). An entry with no counter is a new
  // page (push), the entry the program last showed is a repeat, any other is a step back or forward through the history
  // (back); the first page is a load. A push or a load starts at the top with the focus on the h1; a step back or forward
  // restores the scroll position (tried over frames for up to 1.5 s, given up as soon as the trainee scrolls or types) and
  // the element that had the focus. Positions are kept in memory and, a little later (at once when the page is left), in the
  // entry's own state, so they survive a reload: a load of an entry that already has a saved place (a reload, or Back to a
  // page opened from a file after leaving it) goes back to that place, as 3.0.2 did; a load with none stays at the top.
  // BL.navKind() gives 'load', 'push' or 'back' for the page being built.
  const HIST = { seq: 0, cur: null, kind: 'load', mem: {}, started: false, target: null, persistT: 0 };
  try { if (window.history && 'scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch (e) { /* the browser restores as it likes */ }
  const histState = () => { try { const s = history.state; return s && typeof s === 'object' && typeof s.bl === 'number' ? s : null; } catch (e) { return null; } };
  function putState(extra) {
    try { const s = history.state && typeof history.state === 'object' ? history.state : {}; history.replaceState(Object.assign({}, s, extra), '', location.href); } catch (e) { /* the place is kept in memory only */ }
  }
  function focusDesc() {
    const a = document.activeElement, app = BL.$('app') || document.body;
    if (!a || a === document.body || a === document.documentElement || !app || !app.contains(a)) return null;
    const path = [];
    for (let n = a; n && n !== app; n = n.parentElement) { const p = n.parentElement; if (!p) return null; path.unshift(Array.prototype.indexOf.call(p.children, n)); }
    return { id: a.id || '', tag: a.tagName, path: path };
  }
  function focusFrom(d) {
    if (!d || !Array.isArray(d.path)) return false;
    let n = BL.$('app') || document.body;
    for (const i of d.path) { n = n && n.children ? n.children[i] : null; if (!n) break; }
    let el = n && n.tagName === d.tag && (n.id || '') === d.id ? n : null;
    if (!el && d.id && !/\d$/.test(d.id)) { const e = document.getElementById(d.id); if (e && e.tagName === d.tag) el = e; }
    if (!el && n && n.tagName === d.tag) el = n;
    if (!el || (el.closest && el.closest('[hidden]'))) return false;
    try { if (el.tagName === 'H1' && !el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); } catch (e) { return false; }
    return document.activeElement === el;
  }
  function persistNow() {
    if (HIST.persistT) { clearTimeout(HIST.persistT); HIST.persistT = 0; }
    const c = HIST.cur; if (!c || location.hash !== c.hash) return;
    const m = HIST.mem[c.bl] || {}; putState({ bl: c.bl, y: m.y || 0, f: focusDesc() });
  }
  function persistSoon() {
    if (HIST.persistT) return;
    HIST.persistT = setTimeout(persistNow, 400);
  }
  try {
    window.addEventListener('scroll', () => {
      const c = HIST.cur; if (!c || location.hash !== c.hash) return;
      (HIST.mem[c.bl] = HIST.mem[c.bl] || {}).y = window.scrollY || window.pageYOffset || 0;
      persistSoon();
    }, { passive: true });
    document.addEventListener('focusin', () => { if (HIST.cur && location.hash === HIST.cur.hash) persistSoon(); });
    window.addEventListener('pagehide', () => { if (HIST.persistT) persistNow(); });     // a reload within 400 ms of a scroll keeps it
  } catch (e) { /* the place is not kept */ }
  function navStart() {
    if (HIST.cur) { const m = HIST.mem[HIST.cur.bl] = HIST.mem[HIST.cur.bl] || {}; m.f = focusDesc(); }
    const st = histState();
    let kind;
    if (!HIST.started) { kind = 'load'; HIST.started = true; }
    else if (!st || (HIST.cur && st.bl === HIST.cur.bl)) kind = 'push';
    else kind = 'back';
    let bl = st ? st.bl : null;
    if (bl === null) { HIST.seq = Math.max(HIST.seq + 1, Date.now()); bl = HIST.seq; putState({ bl: bl }); }
    HIST.target = null;
    if (kind === 'back') { const m = HIST.mem[bl], y = m && isFinite(m.y) ? m.y : st && isFinite(st.y) ? st.y : 0; HIST.target = { y: y, f: m && m.f !== undefined ? m.f : st ? st.f : null }; }
    // a load of an entry with a saved place below the top (a reload; Back to a page opened from a file): that place again
    else if (kind === 'load' && st && isFinite(st.y) && st.y > 0) HIST.target = { y: +st.y, f: st.f || null };
    HIST.cur = { bl: bl, hash: location.hash };
    HIST.kind = kind;
    return kind;
  }
  BL.navKind = () => HIST.kind;
  const INPUTS = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
  function onFirstInput(fn) {
    const once = () => { for (const t of INPUTS) window.removeEventListener(t, once, true); fn(); };
    for (const t of INPUTS) window.addEventListener(t, once, { capture: true, passive: true });
    return once;
  }
  function restoreScroll(y) {
    const cur = HIST.cur, t0 = performance.now(); let stop = false;
    const off = onFirstInput(() => { stop = true; });
    const step = () => {
      if (stop || HIST.cur !== cur) return;
      try { window.scrollTo(0, y); } catch (e) { return; }
      if (Math.abs((window.scrollY || window.pageYOffset || 0) - y) <= 2 || performance.now() - t0 > 1500) { stop = true; off(); return; }
      requestAnimationFrame(step);
    };
    step();
  }
  // a fresh load: the browser's own jump to an element whose id equals the route is undone once the page has loaded,
  // unless the trainee has scrolled or typed in the meantime (the window and the boxes around that element). The same jump takes the focus off the h1 (the browser moves its
  // focus starting point to that element and leaves the focus on the body): it goes back to the h1, without the ring.
  // A load that restores a saved place (target { y, f }) holds that place instead of the top, and gives the focus back to the
  // element that had it there when it is found (else the h1).
  function holdTopOnLoad(root, target) {
    const cur = HIST.cur, y0 = target && isFinite(target.y) ? target.y : 0; let user = false;
    const off = onFirstInput(() => { user = true; });
    const reset = () => {
      if (user || HIST.cur !== cur) return;
      if (Math.abs((window.scrollY || window.pageYOffset || 0) - y0) > 2) { try { window.scrollTo(0, y0); } catch (e) { /* ignore */ } }
      // the jump also scrolls the boxes around that element (a control rail, a panel): they go back to their start too
      try {
        const t = document.getElementById(decodeURIComponent((location.hash || '').slice(1)));
        for (let p = t && t.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) { if (p.scrollTop) p.scrollTop = 0; if (p.scrollLeft) p.scrollLeft = 0; }
      } catch (e) { /* a convenience */ }
      const a = document.activeElement;
      if (root && root.isConnected && (!a || a === document.body || a === document.documentElement)) { if (!(target && focusFrom(target.f))) focusViewAt(root, true); }
    };
    const later = () => { reset(); requestAnimationFrame(() => requestAnimationFrame(reset)); setTimeout(() => { reset(); off(); }, 600); };
    if (document.readyState === 'complete') later(); else window.addEventListener('load', later, { once: true });
    requestAnimationFrame(() => requestAnimationFrame(reset));
  }

  // ---------- page changes ----------
  // Every page change goes through BL.swapView(fn): the one place where the animated page change lives. fn leaves the old view,
  // builds the new one and scrolls to the top; it is called exactly once per change, at once or a frame later. The change is
  // always animated the same way: the old page fades out in --t-press, then the new one fades in over
  // --t-mid with a 6 px rise, never both at once (the motion is 94-motion.css: it styles the browser's view-transition groups).
  // It is animated with document.startViewTransition whenever the browser has it, motion is not reduced and not paused (the
  // system setting, the program's setting or the "Pause motion" button: BL.ui.motionPaused), it is not the first page and the
  // document is visible. A slow build no longer switches the next change off: the old page simply waits on screen until the new
  // one is built. A change that arrives while one is animating skips it and runs at once; the browser still calls the skipped
  // change's callback, so that one is marked done first and never builds a second time. Only the shell's content area is
  // named (view-transition-name on #view, while a change runs): the stage and its canvas are not, and #view carries no
  // transform, filter or containment once the change is over. BL.swapStats = { last, max, count } is the time fn took (ms)
  // for the last change, the longest, and the number of changes.
  // While the new page fades in the browser shows a picture of it, which takes no presses: a press then ends the fade at once (the
  // press that does so may not reach the control under it, the next one does). The sidebar and the bars take presses all the time, and
  // the picture is cut to the room between the bars (94-motion.css: ::view-transition). A press on a row of page names is not lost: the
  // row stands where it stood, so the name under the press is followed once the fade is over. The picture would lie over the first tour's card, so
  // under the tour a page changes at once.
  const swap = { shown: false, busy: null, cancel: null, built: false };
  try {
    document.addEventListener('pointerdown', () => { swap.early = !!(swap.busy && swap.built); if (swap.early) { try { swap.busy.skipTransition(); } catch (e) { /* it is over already */ } } }, true);
    document.addEventListener('click', ev => {
      const early = swap.early; swap.early = false;
      if (!early || !ev.isTrusted || ev.button || (ev.target.closest && ev.target.closest('#view, #nav, header, dialog'))) return;       // it reached a control
      const follow = left => {
        const at = document.elementFromPoint(ev.clientX, ev.clientY), name = at && at.closest ? at.closest('.wb-topics [role="tab"], .wb-topics a[href], .wb-topics button') : null;
        if (name) name.click(); else if (left > 0) requestAnimationFrame(() => follow(left - 1));
      };
      follow(3);
    }, true);
  } catch (e) { /* no page to press on */ }
  BL.swapStats = { last: 0, max: 0, count: 0 };
  BL.swapView = function (fn) {
    let called = false;
    const run = () => {
      if (called) return; called = true;
      const t0 = performance.now();
      try { fn(); } finally {
        const dt = performance.now() - t0, st = BL.swapStats;
        st.last = dt; st.count++; if (dt > st.max) st.max = dt;
        swap.built = true;
      }
    };
    const first = !swap.shown; swap.shown = true;
    if (swap.busy) {
      if (swap.cancel) { try { swap.cancel(); } catch (e) { /* ignore */ } }          // the old change is done: a browser that calls its callback after the skip finds nothing to do
      try { swap.busy.skipTransition(); } catch (e) { /* the old change is over either way */ }
      swap.busy = null; swap.cancel = null; run(); return;
    }
    let animate = false;
    try {
      const still = BL.ui ? (BL.ui.motionPaused ? BL.ui.motionPaused() : BL.ui.reduced ? BL.ui.reduced() : false) : false;
      // During a document transition Windows hit testing sees the old shell
      // over the new controls. Make a desktop page interactive on its first frame.
      animate = !first && !BL.desktop && typeof document.startViewTransition === 'function' && document.visibilityState !== 'hidden' && !still && !document.documentElement.classList.contains('tour-on');
    } catch (e) { animate = false; }
    if (!animate) { run(); return; }
    const root = document.documentElement;
    let vt = null;
    const over = () => { if (swap.busy === vt) { swap.busy = null; swap.cancel = null; } try { root.classList.remove('vt-page'); } catch (e) { /* the class only names the view */ } };
    try {
      root.classList.add('vt-page'); swap.built = false;
      vt = document.startViewTransition(run);
      swap.busy = vt; swap.cancel = () => { called = true; };
      if (vt && vt.finished && vt.finished.then) vt.finished.then(over, over); else over();
      if (vt && vt.ready && vt.ready.catch) vt.ready.catch(() => { /* a skipped change rejects ready: that is not a fault */ });
      if (vt && vt.updateCallbackDone && vt.updateCallbackDone.catch) vt.updateCallbackDone.catch(() => { /* fn's own errors are shown by the page */ });
      setTimeout(() => { if (!called) { try { vt.skipTransition(); } catch (e) { /* ignore */ } run(); } }, 500);     // a browser that never calls back still gets its page
    } catch (e) { over(); run(); }
  };
  // The focus and the announcement after a page is built (WCAG 2.4.3 and 4.1.3). A fresh load puts the focus on the page's h1
  // (tabindex -1, no ring unless :focus-visible) and says nothing. A new section moves the focus to the h1 and says
  // "<Title>, page loaded" once. A change inside the same section keeps the focus on the control it was on when that control
  // (found again by id) is still there: a set-up says "Set-up: <title>", any other sub-page (the tabs of mrphys or about, a
  // tutorial) says only its title, so a keyboard user moving along a tab list stays on the tab. A step back or forward puts
  // the focus back where it was on that page, else on the h1. A view that could not use its argument adds one line
  // (BL.unknownArg), which is said after the title.
  let lastShown = null, argNote = '';
  const currentRoute = () => (lastShown ? routeOf(lastShown) : '');
  function focusState() {
    const a = document.activeElement, v = BL.$('view');
    if (!a || a === document.body || !v || !v.contains(a)) return null;
    const up = a.parentNode && a.parentNode.closest ? a.parentNode.closest('[id]') : null;
    return { id: a.id || '', parent: up && up !== v ? up.id : '' };
  }
  function focusViewAt(root, quiet) {
    const head = root.querySelector('h1'), t = head || root;
    // on a fresh load nothing was pressed yet: the focus goes to the h1 without the ring (focusVisible: false)
    try { if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1'); t.focus(quiet ? { preventScroll: true, focusVisible: false } : { preventScroll: true }); } catch (e) { /* the page is open anyway */ }
  }
  function pageArrived(r, prev, keep, root, kind, placed) {
    const say = text => { try { if (BL.ui && BL.ui.announce) BL.ui.announce(text); } catch (e) { /* the announcement is a convenience */ } };
    // the unknown-argument line is a sentence of its own after the page's words
    const note = argNote ? '. ' + argNote : '', focusView = focusViewAt;
    // a view that placed its own focus (view.place) keeps it, on every way in: the same words are said, the focus is not moved
    if (placed) {
      if (!prev) { if (argNote) say(argNote); return; }
      const said = pageParts(r, root), same = prev.name === r.name && kind !== 'back', sets = BL.PRESETS && BL.PRESETS[r.name];
      if (same && prev.arg === r.arg) return;
      say(same ? (sets && (!r.arg || sets.some(x => x && x.id === r.arg)) ? 'Set-up: ' : '') + said[said.length - 1] + note : said.join(', ') + ', page loaded' + note);
      return;
    }
    if (!prev) { if (!(kind === 'load' && HIST.target && focusFrom(HIST.target.f))) focusView(root, true); if (argNote) say(argNote); return; }
    const parts = pageParts(r, root);
    if (kind === 'back' && HIST.target && focusFrom(HIST.target.f)) { say(parts.join(', ') + ', page loaded' + note); return; }
    if (prev.name === r.name && prev.arg === r.arg) { if (!root.contains(document.activeElement)) focusView(root); return; }
    const presets = BL.PRESETS && BL.PRESETS[r.name];
    const isPreset = prev.name === r.name && presets && (!r.arg || presets.some(x => x && x.id === r.arg));
    if (prev.name === r.name) {
      let el = keep && keep.id ? document.getElementById(keep.id) : null;
      if (!el && isPreset && keep && keep.parent) { const p = document.getElementById(keep.parent); el = p && p.querySelector ? p.querySelector('button, a[href], [tabindex="0"]') : null; }
      if (el && root.contains(el)) {
        // the kept element may be the new page's h1 (same id), which has no tabindex yet; a focus that fails goes to the h1
        try { if (el.tagName === 'H1' && !el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
        if (document.activeElement !== el) focusView(root);
        say((isPreset ? 'Set-up: ' : '') + parts[parts.length - 1] + note);
        return;
      }
      if (isPreset) { const a = document.activeElement; if (!a || a === document.body || !a.isConnected) focusView(root); say('Set-up: ' + parts[parts.length - 1] + note); return; }
    }
    focusView(root);
    say(parts.join(', ') + ', page loaded' + note);
  }
  function navigate() { BL.swapView(showRoute); }
  function showRoute() {
    const kind = navStart();
    const r = parseHash(), view = BL.views[r.name], keep = focusState();
    if (current && current.leave) { try { current.leave(); } catch (e) { console.error(e); } }
    dwellNow(true);
    current = view; argNote = ''; crumbHere = ''; titleText = ''; linkName = ''; lostAsked = r.asked || '';
    const prev = lastShown; lastShown = { name: r.name, arg: r.arg };
    try { document.documentElement.setAttribute('data-route', r.name); } catch (e) { /* the attribute only styles the shell */ }
    drawNav(ALIAS[r.name] || r.name);
    drawCrumbs(r, null);
    const root = clear(BL.$('view'));
    BL.navSeq++;
    try { if (BL.ui && BL.ui.pageChanged) BL.ui.pageChanged(); else document.documentElement.removeAttribute('data-page'); } catch (e) { /* the pause button is a convenience */ }
    syncSide();         // the form for a page that is not a simulator, before it is built (a simulator's comes from ui.workbench)
    try { view.enter(root, r.arg); try { noteVisit(routeOf(r)); } catch (e2) { /* the visit log is a convenience */ } }
    catch (e) {
      console.error(e);
      clear(root).appendChild(h('div', { class: 'wrap' }, h('div', { class: 'callout warn' }, h('b', { text: 'This section failed to open. ' }), 'The rest of the program still works. Details: ' + (e && e.message ? e.message : String(e)))));
      if (BL.onViewError) BL.onViewError(r.name, e);
    }
    syncSide();
    drawCrumbs(r, root);
    try { document.title = pageTitle(r, root); } catch (e) { /* the title is a convenience */ }
    // A view may keep its own place and focus: view.place(root, arg, { kind, target }) is called once the page is built and gives
    // true when it has put the scroll and the focus where it wants them (a band of All labs, say). Core then leaves both alone
    // (no scroll to the top, no saved place, no hold on a fresh load, no focus on the h1); the page's words are still said.
    let placed = false;
    if (view && typeof view.place === 'function') { try { placed = !!view.place(root, r.arg, { kind: kind, target: HIST.target || null }); } catch (e) { console.error(e); placed = false; } }
    if (placed) { /* the view has placed itself */ }
    else if (HIST.target) restoreScroll(HIST.target.y || 0);
    else { try { window.scrollTo(0, 0); } catch (e) { /* ignore */ } }
    if (kind === 'load' && !placed) holdTopOnLoad(root, HIST.target);
    try { pageArrived(r, prev, keep, root, kind, placed); } catch (e) { /* focus and announcement are conveniences */ }
  }
  // The window title names the page: "<set-up or page> · <section> · Beamline Lab" (the set-up, module, tutorial or other
  // sub-page from the registries, else the page's own heading); BL.setTitle(text) puts a page's own state in front.
  function pageParts(r, root) {
    const sec = sections.find(s => s.id === r.name), head = root && root.querySelector ? root.querySelector('h1') : null;
    const headText = head ? String(head.textContent || '').replace(/\s+/g, ' ').trim() : '';
    const first = sec ? nameOf(sec.id) : r.name === 'home' ? 'Home' : (BL.views[r.name] && BL.views[r.name].title) || headText || r.name.charAt(0).toUpperCase() + r.name.slice(1);
    let sub = linkName;                 // the name BL.link was given, else the registries, else the h1
    if (!sub && r.arg) {
      const find = (list, key) => { const x = (list || []).find(y => y && y.id === r.arg); return x ? String(x[key || 'title'] || x.name || '') : ''; };
      sub = find(BL.PRESETS && BL.PRESETS[r.name]) || (r.name === 'module' ? find(BL.MODULES) : r.name === 'tutorial' ? find(BL.TUTORIALS) : r.name === 'assignment' ? find(BL.ASSIGNMENTS) : r.name === 'bench' ? find(BL.SCENES) : r.name === 'labs' ? groupName(r.arg) : '') || headText;
    }
    const parts = [first]; if (sub && sub !== first) parts.push(sub);
    return parts;
  }
  let titleText = '', lostAsked = '', linkName = '';
  function pageTitle(r, root) {
    const parts = pageParts(r, root);
    if (titleText) { if (parts.length > 1) parts[parts.length - 1] = titleText; else if (titleText !== parts[0]) parts.push(titleText); }
    return parts.slice().reverse().join(' · ') + ' · Beamline Lab';
  }
  // The name of the page being built, as the window title will give it ("Section, set-up"), for a canvas whose maker gave it
  // no name of its own (BL.ui.stage and BL.Chart use it: "<page name> picture"). Safe to call while the page is still being built.
  BL.pageName = function () {
    try { return pageParts(parseHash(), BL.$('view')).join(', '); } catch (e) { return 'This page'; }
  };
  BL.route = () => parseHash();
  BL.go = function (name) { if (location.hash === '#' + name) navigate(); else location.hash = name; };
  // BL.link(route): the address becomes #route in place (history.replaceState, keeping history.state) for a tab or set-up a
  // page changes by itself: the crumb's last part and the window title follow and the visit is logged; the view is not
  // entered again and no hashchange fires. Gives false for a route no view has, and for a route of another view than the one
  // on screen (that is a page change: BL.go). name (optional) is the name of what the route now shows (a tab's own title); without
  // it the name comes from the registries (set-up, lesson, tutorial), else from the h1 on screen at the moment of the call, so
  // a caller with no registry entry passes name, or swaps its content first, or follows with BL.setTitle.
  BL.link = function (route, name) {
    const r = splitRoute(String(route || '').replace(/^#/, ''));
    if (!r || !BL.views[r.name] || !lastShown || r.name !== lastShown.name) return false;
    try { history.replaceState(history.state, '', '#' + routeOf(r)); } catch (e) { return false; }
    if (HIST.cur) HIST.cur.hash = '#' + routeOf(r);
    const root = BL.$('view'), same = lastShown.arg === r.arg, nm = name ? String(name).replace(/\s+/g, ' ').trim() : '';
    if (same && nm === linkName) return true;
    linkName = nm;
    if (same) { drawCrumbs(r, root); try { document.title = pageTitle(r, root); } catch (e) { /* the title is a convenience */ } return true; }
    dwellNow(true);
    lastShown = { name: r.name, arg: r.arg }; crumbHere = ''; titleText = '';
    drawCrumbs(r, root);
    try { document.title = pageTitle(r, root); } catch (e) { /* the title is a convenience */ }
    try { noteVisit(routeOf(r)); } catch (e) { /* the visit log is a convenience */ }
    return true;
  };
  // BL.setTitle(text): the page's own state (a question in a session, a tab) as the first part of the window title and the
  // crumb's last part, until the next page change; no text gives the page's own name back.
  BL.setTitle = function (text) {
    const r = lastShown || parseHash(), root = BL.$('view');
    titleText = text ? String(text).replace(/\s+/g, ' ').trim() : '';
    crumbHere = titleText;
    drawCrumbs(r, root);
    try { document.title = pageTitle(r, root); } catch (e) { /* the title is a convenience */ }
  };
  // BL.unknownArg(name, arg, what): a view handed an argument it does not know opens as usual and calls this: one line under
  // the page's heading says so (#unknown-arg), and it is said after the page's title. what names the kind (default "set-up").
  BL.unknownArg = function (name, arg, what) {
    const root = BL.$('view'); if (!root) return null;
    const old = BL.$('unknown-arg'); if (old && old.parentNode) old.parentNode.removeChild(old);
    const text = 'The ' + (what || 'set-up') + ' “' + String(arg).slice(0, 60) + '” was not found in ' + nameOf(name) + ', so it opens as usual.';
    const p = h('p', { class: 'unknown-arg', id: 'unknown-arg', text: text });
    const h1 = root.querySelector('h1'), at = h1 ? (h1.parentNode && h1.parentNode !== root && h1.parentNode.parentNode ? h1.parentNode : h1) : null;
    if (at && at.parentNode) at.parentNode.insertBefore(p, at.nextSibling); else root.insertBefore(p, root.firstChild);
    argNote = text;
    return p;
  };

  // ---------- a view without a section: the lost page (All labs is launcher.js) ----------
  function similar(a, b) {
    a = String(a || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); b = String(b || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!a || !b) return 0;
    if (a === b) return 2;
    const grams = s => { const g = new Map(), t = ' ' + s + ' '; for (let i = 0; i < t.length - 1; i++) { const k = t.slice(i, i + 2); g.set(k, (g.get(k) || 0) + 1); } return g; };
    const ga = grams(a), gb = grams(b); let both = 0, na = 0, nb = 0;
    for (const v of ga.values()) na += v; for (const v of gb.values()) nb += v;
    for (const [k, v] of ga) if (gb.has(k)) both += Math.min(v, gb.get(k));
    return 2 * both / (na + nb) + (b.indexOf(a) >= 0 || a.indexOf(b) >= 0 ? 0.5 : 0);
  }
  const NEAR = 0.5;
  function nearest(asked, n) {
    const q = String(asked || '').replace(/[-_]+/g, ' '), cands = [];
    // the old names of the two renamed sections still find them
    const ALSO = { home: ['syllabus'], bench: ['bench', 'monte carlo'] };
    for (const s of sections) if (BL.views[s.id]) cands.push({ r: s.id, name: nameOf(s.id), sub: groupName(s.group), also: ALSO[s.id] || [] });
    for (const id of Object.keys(BL.PRESETS || {})) if (BL.views[id]) for (const p of BL.PRESETS[id] || []) if (p && p.id && p.title && /^[a-z0-9-]+$/.test(p.id)) cands.push({ r: id + '-' + p.id, name: String(p.title), sub: nameOf(id) });
    if (BL.views.module) for (const m of BL.MODULES || []) if (m && m.id) cands.push({ r: 'module-' + m.id, name: String(m.title || m.id), sub: 'Lesson' });
    if (BL.views.tutorial) for (const t of BL.TUTORIALS || []) if (t && t.id) cands.push({ r: 'tutorial-' + t.id, name: String(t.title || t.id), sub: 'Tutorial' });
    for (const c of cands) c.score = Math.max(similar(q, c.r.replace(/-/g, ' ')), similar(q, c.name), ...(c.also || []).map(w => similar(q, w))) + (c.r.indexOf('-') < 0 ? 0.05 : 0);
    // a weak likeness is no match: "nosuchpage" must not be sent to whatever shares two letters with it
    // one row a name: a set-up that shares its name with another section's set-up shows once (the better match)
    const seen = new Set();
    return cands.filter(c => c.score >= NEAR).sort((x, y) => y.score - x.score || x.name.localeCompare(y.name)).filter(c => { const k = c.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, n);
  }
  BL.views.lost = {
    title: 'Page not found',
    enter(root) {
      const asked = lostAsked, near = nearest(asked, 5), words = String(asked || '').replace(/[-_#]+/g, ' ').trim().slice(0, 60);
      // search is the next step for a mistyped address: it opens the palette with the asked words
      let find = null;
      try {
        if (BL.ui && BL.ui.button && BL.ui.palette) find = BL.ui.button({ id: 'lost-search', label: words ? 'Search for “' + words + '”' : 'Search', icon: 'search', kind: 'primary', class: 'lost-search', onClick: () => BL.ui.palette.open(words) });
      } catch (e) { find = null; }
      // with nothing like it, four good places to go instead of a guess
      const places = near.length ? null : [['home', 'home'], ['labs', 'labs'], ['questions', ''], ['tutorials', '']].filter(p => BL.views[p[0]]).map(p => {
        const s = sections.find(x => x.id === p[0]), m = p[0] !== 'labs' && BL.meta ? BL.meta(p[0]) : null;
        return h('li', null, h('a', { href: '#' + p[0] }, h('span', { class: 'lost-name', text: s ? nameOf(p[0]) : 'All labs' }), h('span', { class: 'lost-sub', text: m && m.blurb ? m.blurb : 'Every lab and page, by area.' })));
      });
      root.appendChild(h('div', { class: 'wrap lost' },
        h('h1', { class: 'lost-h', text: 'Page not found' }),
        h('p', { class: 'lost-lead', text: asked ? 'Nothing in Beamline Lab is at the address “#' + asked.slice(0, 60) + '”. It may be mistyped, or from another version.' : 'Nothing in Beamline Lab is at this address.' }),
        find ? h('p', { class: 'lost-find' }, find) : null,
        h('h2', { class: 'lost-h2', id: 'lost-near-h', text: places ? 'Good places to go' : 'Nearest matches' }),
        h('ul', { class: 'lost-list', id: 'lost-list', 'aria-labelledby': 'lost-near-h' }, places || near.map(c => h('li', null, h('a', { href: '#' + c.r }, h('span', { class: 'lost-name', text: c.name }), h('span', { class: 'lost-sub', text: c.sub }))))),
        places ? null : h('p', { class: 'lost-more' }, 'Or go to ', h('a', { href: '#labs', text: 'All labs' }), ' or ', h('a', { href: '#home', text: 'Home' }), '.')));
    },
  };

  BL.start = function () {
    window.addEventListener('hashchange', navigate);
    navigate();
    if (!saveOk) { try { saveNotice(true); } catch (e) { /* the page itself still works */ } }      // saving failed before there was a page to say so
    BL.started = true;
  };

  // ---------- charts ----------
  // spec: { x: { label, name, unit, min, max, log, whole }, y: { label, name, unit, min, max, log, decades, whole },
  //     (whole: a count, such as a fraction or a leaf number: ticks stand at whole numbers only)
  //   series: [{ name, color, pts: [[x, y], ...], type: 'line' | 'step' | 'bars', dash, width, fill,
  //              band: [[x, lo, hi], ...], bandStyle: 'area' | 'bars', markers: true | 'circle' | 'square' | 'triangle' | 'diamond' }],
  //   marks: [{ x, label, color }], legendAlways, label, empty, file,
  //   diff: { label, unit, name, series: [...], min, max, symmetric, share } }   (a second panel below, sharing x)
  // A stored run may also come as columns: { x: [x values], series: [{ name, y: [y values] }] } (lastRun); it is read as
  // points, nothing is computed again.
  // options: new BL.Chart(el, { aspect, maxH, minH, screen, plate, fill, label })
  //   screen   true: stage colours; false: paper; left out: stage colours inside a dark stage's body (.wb-stage-body in .screen)
  //   plate    a lit plate (home's lit window): stage colours, no tools, no keys, not a Tab stop, role img with the label as its
  //            name; it draws what it is handed and computes nothing
  //   titles   a plate with the titles of its axes where it is wide enough (a lesson's figure)
  //   letter   fn(context, plot): a figure's own lettering, drawn last (src/mods/figures.js); x.ticks in the spec: at most so many marks
  //   fill     the plot takes the height it has room for: in a stage body the room under --stage-h, else the parent's height
  // Size: width x aspect between minH and maxH. Inside a stage body the cap is --stage-h instead of maxH: the whole chart (its
  // legend row, the plot and a second panel) fits under the stage budget, a chart in a pane (.wb-pane) fills it, and at the
  // compact tier the first picture of a stage is at least 240 px high. Every stage chart measures again on bl:stagebudget.
  // Lines: a lab's own dashes stand; a series with no dash takes the kit's (solid, dashed, dotted, dash-dot, the widest line
  // first); whenever two series share a dash each takes a marker (squares, triangles, diamonds, circles) in the plot, the
  // legend and the crosshair chip; html[data-marks="always"] marks every series. In forced colours it draws in system colours.
  // The legend hides and shows series; the crosshair stands on the x values of the data (arrow keys move it when the chart has
  // focus, Escape clears it) and lists every series at that x in a chip; chart.onCursor(fn) hears it and chart.cursorTo(x)
  // moves it; zoom by the buttons, by + - 0 or by dragging across the plot; the chart menu (BL.ui.menu) copies CSV, saves a
  // PNG or shows the data as a table. A plot narrower than 420 px times the text scale is lean: no axis titles, the unit on
  // the last tick of each axis, tags cut to their first words.
  const SUPER = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const pow10 = e => '10' + String(e).split('').map(ch => SUPER[ch] || ch).join('');
  function niceStep(span, n) { const raw = span / Math.max(1, n), mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag; return (f < 1.4 ? 1 : f < 2.2 ? 2 : f < 3.1 ? 2.5 : f < 7 ? 5 : 10) * mag; }
  function niceTicks(lo, hi, n, whole) {
    const span = hi - lo, out = [];
    if (!(span > 0)) { out.push(lo); out.step = 1; return out; }
    let step = niceStep(span, n);
    if (whole) step = step <= 1 ? 1 : Math.abs(step - 2.5) < 1e-9 ? 5 : Math.round(step);
    for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : +v.toPrecision(12));
    out.step = step;
    return out;
  }
  function logTicks(lo, hi) {
    const out = [], minor = [];
    for (let p = Math.floor(Math.log10(lo)); p <= Math.ceil(Math.log10(hi)); p++) {
      const v = Math.pow(10, p); if (v >= lo * 0.999 && v <= hi * 1.001) out.push(v);
      for (let k = 2; k <= 9; k++) { const m = k * v; if (m > lo && m < hi) minor.push(m); }
    }
    out.minor = minor; out.log = true;
    return out;
  }
  // one formatter for all the ticks of an axis: the same number of decimals, a real minus sign, separators for thousands
  function tickFormat(ticks) {
    if (ticks.log) { const span = ticks.length ? Math.log10(ticks[ticks.length - 1] / ticks[0]) : 0; return v => (v >= 1e4 || v < 1e-2 || span > 4 ? pow10(Math.round(Math.log10(v))) : fmt.sig(v, 3)); }
    const st = ticks.step || 1, big = ticks.some(v => Math.abs(v) >= 1e6), tiny = st < 1e-4;
    if (big || tiny) return v => { if (v === 0) return '0'; const e = Math.floor(Math.log10(Math.abs(v))), d = Math.max(0, Math.min(3, Math.round(e - Math.log10(st)))); return v.toExponential(d).replace('e+', 'e').replace(/-/g, '−'); };
    const m = st / Math.pow(10, Math.floor(Math.log10(st) + 1e-9)), dec = Math.max(0, -Math.floor(Math.log10(st) + 1e-9) + (Math.abs(m - 2.5) < 1e-6 ? 1 : 0));
    return v => (v === 0 ? '0' : (v < 0 ? '−' : '') + Math.abs(v).toLocaleString('en-AU', { minimumFractionDigits: dec, maximumFractionDigits: dec }));
  }
  const tickText = v => (v === 0 ? '0' : Math.abs(v) >= 1e4 || Math.abs(v) < 1e-3 ? v.toExponential(0).replace('e+', 'e') : fmt.sig(v, 4));
  // the unit is added unless it stands in the label as a word of its own (the h of "Time after the injection" does not count)
  const hasUnit = (l, u) => { const w = c => !!c && /[\p{L}\d]/u.test(c); for (let i = l.indexOf(u); i >= 0; i = l.indexOf(u, i + 1)) if (!(w(l[i - 1]) && w(u[0])) && !(w(u[u.length - 1]) && w(l[i + u.length]))) return true; return false; };
  const axisText = A => { const l = A.label || '', u = A.unit || ''; return !u || !l ? l || (u ? '(' + u + ')' : '') : hasUnit(l, u) ? l : l + ' (' + u + ')'; };
  // The title drawn on a plot, in one form for every lab: the quantity with a capital, its unit in brackets ("depth in water, cm"
  // reads "Depth in water (cm)"; "dose, % of target dose" reads "Dose (% of target dose)"). A symbol keeps its own letters (x, b-value,
  // pGy cm²). The label itself is not changed: the table and the file keep the lab's words. -> { text, unit }; unit is for the last tick.
  const UNITS = new Set(('%|cm|mm|m|km|µm|μm|nm|cm²|cm³|mm²|mm³|m²|cm²/g|g/cm²|g/cm³|MeV cm²/g|s|ms|µs|μs|ns|min|h|d|a.u.|Gy|cGy|mGy|µGy|μGy|kGy|Gy/min|cGy/min|cGy/h|mGy/h|µGy/h|μGy/h|Sv|mSv|µSv|μSv|µSv/h|μSv/h|mSv/h|'
    + 'eV|keV|MeV|keV/µm|keV/μm|MeV/cm|kV|MV|V|mV|Hz|kHz|MHz|mmHg|HU|MU|MU/min|MU/degree|C|nC|pC|nA|mA|A|mAs|T|mT|K|mK|°C|°|degrees|Ω|Bq|kBq|MBq|GBq|cm/s|mm/s|T/s|T/m|mT/m|% per mm|% per cm|counts per s|1/cm|1/mm|cm⁻¹|mm⁻¹|nC⁻¹|V⁻¹|V⁻²').split('|'));
  const NOT_WORDS = /^(log|sqrt|rms|exp|sin|cos|tan)$/;
  function axisTitle(A) {
    let l = String(A.label || '').trim(), u = String(A.unit || '').trim(), note = '', m;
    if ((m = /^(.*\S)\s*\((log scale)\)$/.exec(l))) { l = m[1]; note = m[2]; }
    if (l && l !== u) {
      if ((m = /^(.*\S)\s*\(([^()]+)\)$/.exec(l)) && (m[2] === u || (!u && UNITS.has(m[2])))) { l = m[1]; u = m[2]; }
      else if ((m = /^(.*\S),\s+(\S[^,]*)$/.exec(l)) && (m[2] === u || UNITS.has(m[2]) || (/^% of \S/.test(m[2]) && (!u || u === '%')))) { l = m[1]; u = m[2]; }
      else if (u && (' ' + l.replace(/[(),]/g, ' ') + ' ').indexOf(' ' + u + ' ') >= 0) u = '';      // the words already carry it ("% of the centred reading")
    } else if (l) u = '';
    const w = /^[a-z]{3,}(?=[\s\-,/.:()]|$)/.exec(l); if (w && !NOT_WORDS.test(w[0])) l = l[0].toUpperCase() + l.slice(1);
    const tail = [u, note].filter(Boolean).join(', ');
    return { text: l + (tail ? (l ? ' ' : '') + '(' + tail + ')' : ''), unit: A.unit || (UNITS.has(u) ? u : '') };
  }
  const sorted = new WeakMap();
  function isSorted(pts) { if (sorted.has(pts)) return sorted.get(pts); let ok = true; for (let i = 1; i < pts.length; i++) if (!(pts[i][0] >= pts[i - 1][0])) { ok = false; break; } sorted.set(pts, ok); return ok; }
  // the value of a series at x: straight-line interpolation (a step for 'step', the nearest bar for 'bars'); NaN outside
  function valueAt(pts, x, type, col) {
    const n = pts.length, k = col || 1;
    if (!n) return NaN;
    if (type === 'bars' || !isSorted(pts)) { let best = null, bd = Infinity; for (const p of pts) { const d = Math.abs(p[0] - x); if (d < bd) { bd = d; best = p; } } const sp = n > 1 ? Math.abs(pts[n - 1][0] - pts[0][0]) / (n - 1) : Infinity; return best && bd <= 0.6 * sp ? best[k] : NaN; }
    if (x < pts[0][0] || x > pts[n - 1][0]) return NaN;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m][0] <= x) lo = m; else hi = m; }
    if (type === 'step') return pts[x >= pts[hi][0] ? hi : lo][k];
    const a = pts[lo], b = pts[hi], d = b[0] - a[0];
    return d > 0 ? a[k] + (x - a[0]) / d * (b[k] - a[k]) : a[k];
  }
  const csvCell = v => { const s = typeof v === 'number' ? (isFinite(v) ? String(+v.toPrecision(7)) : '') : String(v === undefined || v === null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const plainCell = v => (typeof v === 'number' ? (isFinite(v) ? String(+v.toPrecision(7)) : '') : String(v === undefined || v === null ? '' : v));
  const TABLE_ROWS = 1000;
  let chartSeq = 0;
  // the kit's line forms: dashes for series that set none (the first is solid), marker shapes, and the stage order of the series
  // colours (on a lit plate the second series is --ss4 and the orange --ss2, close to the lamp's amber, comes last)
  const KIT_DASH = [[], [7, 4], [2, 3], [9, 3, 2, 3]];
  const SHAPES = ['square', 'triangle', 'diamond', 'circle'];
  const STAGE_ORDER = ['--ss1', '--ss4', '--ss3', '--ss2'], PAPER_ORDER = ['--s1', '--s2', '--s3', '--s4'];
  // a dash is read by its look, as a greyscale photo shows it: solid, dashed (long), dotted (short) or dash-dot; [6,4] and [7,4]
  // are the same dash
  const dashKey = d => (!d || !d.length ? 'solid' : d.length >= 4 ? 'dashdot' : d[0] >= 4 ? 'dashed' : 'dotted');
  // what a series says of its line: a pattern, null or false for solid, or true for "dashed" (as a stored run says it)
  const dashOf = s => (s.dash === true ? [6, 4] : Array.isArray(s.dash) ? s.dash : []);
  const isLine = s => !!(s && s.type !== 'bars' && s.pts && s.pts.length > 1);
  const unitOf = A => (A && A.unit ? (A.unit === '%' ? '' : NBSP) + A.unit : '');
  // how each series is drawn: { dash, marker, kit } for the line series of one panel (a Map by series)
  function lineForms(list, always) {
    const out = new Map(), lines = list.filter(isLine), used = new Map();
    const add = k => used.set(k, (used.get(k) || 0) + 1);
    for (const s of lines) if (s.dash !== undefined) { const d = dashOf(s); out.set(s, { dash: d, kit: false }); add(dashKey(d)); }
    const free = lines.filter(s => s.dash === undefined).map((s, i) => [s, i]).sort((a, b) => (b[0].width || 2) - (a[0].width || 2) || a[1] - b[1]).map(a => a[0]);
    for (const s of free) {
      let pick = KIT_DASH.find(d => !used.has(dashKey(d)));
      // none free: the least used, the solid last of equals (the lead line keeps it to itself where it can)
      if (!pick) pick = KIT_DASH.slice(1).concat([KIT_DASH[0]]).sort((a, b) => (used.get(dashKey(a)) || 0) - (used.get(dashKey(b)) || 0))[0];
      add(dashKey(pick)); out.set(s, { dash: pick, kit: true });
    }
    const groups = new Map();
    for (const s of lines) { const k = dashKey(out.get(s).dash); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
    const need = new Set();
    for (const g of groups.values()) if (g.length > 1) for (const s of g) need.add(s);
    if (always) for (const s of lines) need.add(s);
    const taken = new Set();
    for (const s of lines) if (s.markers) { const f = out.get(s); f.marker = s.markers === true ? 'circle' : s.markers; taken.add(f.marker); }
    let k = 0;
    for (const s of lines) {
      const f = out.get(s);
      if (f.marker || !need.has(s)) continue;
      const mates = new Set(groups.get(dashKey(f.dash)).map(x => out.get(x).marker).filter(Boolean));
      const shape = SHAPES.find(x => !taken.has(x) && !mates.has(x)) || SHAPES.find(x => !mates.has(x)) || SHAPES[k % SHAPES.length];
      f.marker = shape; f.kitMarker = true; taken.add(shape); k++;
    }
    return out;
  }
  // a marker shape on a canvas, centred at x, y, of radius r
  function markerPath(c, shape, x, y, r) {
    c.beginPath();
    if (shape === 'square') c.rect(x - r, y - r, 2 * r, 2 * r);
    else if (shape === 'triangle') { c.moveTo(x, y - r * 1.25); c.lineTo(x + r * 1.15, y + r * 0.85); c.lineTo(x - r * 1.15, y + r * 0.85); c.closePath(); }
    else if (shape === 'diamond') { c.moveTo(x, y - r * 1.3); c.lineTo(x + r * 1.3, y); c.lineTo(x, y + r * 1.3); c.lineTo(x - r * 1.3, y); c.closePath(); }
    else c.arc(x, y, r, 0, 6.2832);
  }
  // the same shape as an SVG path (the legend's and the chip's swatches)
  function markerD(shape, x, y, r) {
    const f = v => Math.round(v * 100) / 100;
    if (shape === 'square') return 'M' + f(x - r) + ' ' + f(y - r) + 'h' + f(2 * r) + 'v' + f(2 * r) + 'h' + f(-2 * r) + 'z';
    if (shape === 'triangle') return 'M' + f(x) + ' ' + f(y - r * 1.25) + 'L' + f(x + r * 1.15) + ' ' + f(y + r * 0.85) + 'L' + f(x - r * 1.15) + ' ' + f(y + r * 0.85) + 'z';
    if (shape === 'diamond') return 'M' + f(x) + ' ' + f(y - r * 1.3) + 'L' + f(x + r * 1.3) + ' ' + f(y) + 'L' + f(x) + ' ' + f(y + r * 1.3) + 'L' + f(x - r * 1.3) + ' ' + f(y) + 'z';
    return 'M' + f(x - r) + ' ' + f(y) + 'a' + f(r) + ' ' + f(r) + ' 0 1 0 ' + f(2 * r) + ' 0a' + f(r) + ' ' + f(r) + ' 0 1 0 ' + f(-2 * r) + ' 0z';
  }
  // a swatch of a series as an inline SVG drawn in currentColor: its line with its dash (or a block for bars, a band behind a
  // banded line) and its marker; hidden from speech (the name is the text beside it)
  const SVGNS = 'http://www.w3.org/2000/svg';
  function swatch(s, form, colour) {
    const sv = document.createElementNS(SVGNS, 'svg');
    sv.setAttribute('class', 'chart-sw'); sv.setAttribute('width', '26'); sv.setAttribute('height', '12'); sv.setAttribute('viewBox', '0 0 26 12');
    sv.setAttribute('aria-hidden', 'true'); sv.setAttribute('focusable', 'false');
    if (colour) sv.style.color = colour;
    const el = (tag, a) => { const e = document.createElementNS(SVGNS, tag); for (const k in a) e.setAttribute(k, a[k]); sv.appendChild(e); return e; };
    if (s.type === 'bars') el('rect', { x: '7', y: '2', width: '12', height: '9', fill: 'currentColor' });
    else {
      // a series drawn as points only (a hair-thin line, or one point) shows its marker alone, so the legend promises no line
      const dotsOnly = (s.width !== undefined && s.width < 0.5) || !(s.pts && s.pts.length > 1);
      if (s.band && s.bandStyle !== 'bars') el('rect', { x: '1', y: '2', width: '24', height: '8', fill: 'currentColor', 'fill-opacity': '0.22' });
      const d = form ? form.dash : dashOf(s);
      if (!dotsOnly) el('line', { x1: '1', y1: '6', x2: '25', y2: '6', stroke: 'currentColor', 'stroke-width': '2', 'stroke-dasharray': d && d.length ? d.join(' ') : 'none' });
      const mk = (form && form.marker) || (s.markers ? (s.markers === true ? 'circle' : s.markers) : null) || (dotsOnly ? 'circle' : null);
      if (mk) el('path', { d: markerD(mk, 13, 6, dotsOnly ? 3.8 : 3.4), fill: 'currentColor' });
    }
    return sv;
  }
  // the chart's zoom icons, in the icon grammar of BL.ui.icon (24 x 24, 1.8 px round strokes in currentColor): the two ends of
  // the x range with a plus (in), a minus (out) or arrows to both ends (the whole range)
  const RANGE_ICON = { in: 'M3.5 6v12M20.5 6v12M8 12h8M12 8v8', out: 'M3.5 6v12M20.5 6v12M8 12h8', all: 'M3.5 6v12M20.5 6v12M7 12h10M9.5 9.5L7 12l2.5 2.5M14.5 9.5L17 12l-2.5 2.5' };
  function rangeIcon(k) {
    const sv = document.createElementNS(SVGNS, 'svg'), at = { viewBox: '0 0 24 24', width: 16, height: 16, class: 'ui-icon', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' };
    for (const a in at) sv.setAttribute(a, String(at[a]));
    const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', RANGE_ICON[k]); sv.appendChild(p);
    return sv;
  }
  // a stored run handed over as columns ({ x: [...], series: [{ name, y: [...] }] }) read as points; any other spec as it is
  function asPoints(spec) {
    if (!spec || !Array.isArray(spec.x)) return spec;
    const xs = spec.x, out = Object.assign({}, spec, { x: Object.assign({}, spec.xAxis || {}) });
    out.series = (spec.series || []).map(s => (s && !s.pts && Array.isArray(s.y) ? Object.assign({}, s, { pts: xs.map((x, i) => [x, s.y[i]]).filter(p => isFinite(p[0]) && isFinite(p[1])) }) : s));
    if (spec.yAxis) out.y = spec.yAxis; else if (!spec.y || Array.isArray(spec.y)) out.y = {};
    return out;
  }
  // system colours for forced-colours mode, resolved to rgb through a probe (a canvas cannot read the keywords itself)
  let sysCache = null;
  function sysColours() {
    if (sysCache) return sysCache;
    const out = {};
    try {
      const p = document.createElement('span'); p.style.cssText = 'position:absolute;visibility:hidden;forced-color-adjust:none'; document.body.appendChild(p);
      for (const k of ['Canvas', 'CanvasText', 'GrayText', 'Highlight', 'HighlightText']) { p.style.color = k; out[k] = getComputedStyle(p).color || k; }
      p.remove();
    } catch (e) { for (const k of ['Canvas', 'CanvasText', 'GrayText', 'Highlight', 'HighlightText']) out[k] = k; }
    return (sysCache = out);
  }
  const forcedNow = () => { try { return !!(window.matchMedia && window.matchMedia('(forced-colors: active)').matches); } catch (e) { return false; } };
  try { if (window.matchMedia) window.matchMedia('(forced-colors: active)').addEventListener('change', () => { sysCache = null; themeChanged(); }); } catch (e) { /* charts keep the colours they had */ }
  try { if (window.matchMedia) window.matchMedia('(prefers-contrast: more)').addEventListener('change', themeChanged); } catch (e) { /* as above */ }
  class Chart {
    constructor(el, opts) {
      const o = opts || {};
      this.el = el; el.classList.add('chart'); el.blChart = this;          // el.blChart: the chart drawn in this element (home's lit window and the tests read it)
      this.opts = o; this.plate = !!o.plate;
      this.screen = this.plate || !!o.screen;
      if (this.screen) el.classList.add('on-screen');
      if (this.plate) el.classList.add('is-plate');
      this.aspect = o.aspect || 0.5; this.maxH = o.maxH || 320; this.minH = o.minH || (this.plate ? 120 : 170);
      this.legend = h('div', { class: 'chart-legend', role: this.plate ? null : 'group', 'aria-label': this.plate ? null : 'Series: press to hide or show', 'aria-hidden': this.plate ? 'true' : null });
      this.tools = h('div', { class: 'chart-tools' });
      this.top = h('div', { class: 'chart-top' }, this.plate ? null : this.tools, this.legend);     // the tools first: they float at the right of the legend's first row
      this.baseLabel = o.label || (BL.pageName ? BL.pageName() : 'This page') + ' chart';
      this.canvas = h('canvas', { role: 'img', tabindex: this.plate ? null : '0', 'aria-label': this.baseLabel });   // a name from the start; draw() replaces it with the spec's label
      this.tip = h('div', { class: 'chart-tip', hidden: true });
      this.live = h('div', { class: 'sr', 'aria-hidden': 'true' });          // the last thing said (zoom, keyboard readout); it is spoken through BL.ui.announce, the one status region
      this.sum = h('p', { class: 'sr chart-summary', id: 'chart-sum-' + (++chartSeq) });
      this.seq = chartSeq;
      if (!this.plate) this.canvas.setAttribute('aria-describedby', this.sum.id);
      this.sumStale = true;
      this.tableBox = h('div', { class: 'chart-table-wrap', role: 'region', tabindex: '0', 'aria-label': 'Chart data as a table', hidden: true });
      el.appendChild(this.top); el.appendChild(this.canvas);
      if (!this.plate) { el.appendChild(this.sum); el.appendChild(this.tip); el.appendChild(this.live); el.appendChild(this.tableBox); }
      this.spec = null; this.hover = null; this.curX = null; this.hidden = new Set(); this.zoomX = null; this.sel = null; this.geo = null; this.dead = false;
      this.cursorFns = []; this.forms = new Map();
      this.off = BL.onTheme(() => { this.dirty = true; this.drawLegend(); this.draw(); });
      // the redraw waits for the next frame: drawing inside the observer changes the chart's height, which the browser
      // reports as a "ResizeObserver loop" error
      this.soon = () => { if (this.roFrame || this.dead) return; this.roFrame = requestAnimationFrame(() => { this.roFrame = 0; if (!this.dead) { this.dirty = true; this.draw(); } }); };
      if (window.ResizeObserver) { this.ro = new ResizeObserver(() => { const w = this.el.clientWidth || 0, topH = this.top.offsetHeight; if (Math.abs(w - (this.lastW || 0)) > 0.5 || topH !== this.lastTopH) { this.lastTopH = topH; this.soon(); } }); this.ro.observe(el); this.ro.observe(this.top); }
      this.offLeave = BL.ui && BL.ui.onLeave ? BL.ui.onLeave(() => this.destroy()) : null;      // a chart its page forgets goes with the page
      // the stage budget: a chart on the stage measures again whenever what --stage-h is made of changes (one event, at most once a frame)
      this.onBudget = () => { if (this.el.closest && this.el.closest('.wb-stage-body')) this.soon(); };
      document.addEventListener('bl:stagebudget', this.onBudget); window.addEventListener('resize', this.onBudget);
      if (this.plate) return;
      const icon = n => (BL.ui && BL.ui.icon ? BL.ui.icon(n, { size: 16 }) : null);
      // the chart's zoom acts on its x range: its icons are a plus, a minus and two arrows between two bars (the ends of the
      // range), so they are not taken for the stage toolbar's magnifiers
      const tool = (cls, ic, label, title, fn) => h('button', { type: 'button', class: 'btn small quiet icon-only ' + cls, 'aria-label': label, title: title, on: { click: fn } }, rangeIcon(ic));
      this.zoomInBtn = tool('chart-zoom-in', 'in', 'Zoom in on the chart', 'Zoom in on the chart (or + with the chart focused)', () => this.zoomBy(1 / 1.6, this.crossPx()));
      this.zoomOutBtn = tool('chart-zoom-out', 'out', 'Zoom out of the chart', 'Zoom out of the chart (or -)', () => { if (this.zoomX) this.zoomBy(1.6, this.crossPx()); });
      this.resetBtn = tool('chart-zoom-reset', 'all', 'Show the whole chart', 'Show the whole x range again (or 0, or double-click the chart)', () => this.resetZoom());
      this.resetBtn.hidden = true;
      this.zoomOutBtn.setAttribute('aria-disabled', 'true'); this.zoomInBtn.setAttribute('aria-disabled', 'true');     // live once there is data to zoom
      this.menuBtn = h('button', { type: 'button', class: 'btn small quiet chart-menu-btn', title: 'Copy the data, save a picture or show the data as a table' }, icon('download'), this.menuWord = h('span', { class: 'chart-menu-word', text: 'Chart' }), h('span', { class: 'sr', text: ' options' }));
      for (const b of [this.zoomInBtn, this.zoomOutBtn, this.resetBtn, this.menuBtn]) this.tools.appendChild(b);
      const items = () => [
        { id: 'chart-' + this.seq + '-csv', label: 'Copy data as CSV', onSelect: () => { BL.copy(this.csv(), 'Copied the chart data as CSV: paste it into a spreadsheet'); } },
        { id: 'chart-' + this.seq + '-png', label: 'Download as PNG', onSelect: () => { this.downloadPNG(); } },
        { id: 'chart-' + this.seq + '-table', label: this.tableBox.hidden ? 'Show the data as a table' : 'Hide the table', onSelect: () => { this.showTable(this.tableBox.hidden); } }];
      const ICON_OF = { csv: 'copy', png: 'image', table: 'table' };
      if (BL.ui && BL.ui.menu) {
        this.M = BL.ui.menu(this.menuBtn, { id: 'chart-' + this.seq + '-menu', label: 'Chart options', items: items,
          onOpen: M => { for (const it of M.el.querySelectorAll('.ui-menu-item')) { const k = String(it.id).split('-').pop(), ic = ICON_OF[k] && BL.ui.icon(ICON_OF[k], { size: 16 }); if (ic) { ic.classList.add('chart-menu-ic'); it.insertBefore(ic, it.firstChild); } } } });
        this.menu = this.M.el; this.menu.classList.add('chart-menu');
        // 3.0.2's menu was hidden when shut; this one leaves the page. chart.menu.hidden still tells whether it is shut.
        try { const M = this.M; Object.defineProperty(this.menu, 'hidden', { configurable: true, get: () => !M.isOpen(), set: () => {} }); } catch (e) { /* a reader then sees the attribute */ }
      } else this.menu = h('div', { class: 'chart-menu', hidden: true });
      const can = this.canvas, pos = ev => { const r = can.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
      can.style.touchAction = 'pan-y';
      can.addEventListener('pointerdown', ev => {
        const p = pos(ev), g = this.geo;
        if (!g || ev.button > 0 || ev.pointerType === 'touch' || p[0] < g.L || p[0] > g.L + g.pw || p[1] < g.T || p[1] > g.bottom) return;
        this.sel = { a: p[0], b: p[0], id: ev.pointerId }; try { can.setPointerCapture(ev.pointerId); } catch (e) { /* not essential */ }
      });
      can.addEventListener('pointermove', ev => { const p = pos(ev); this.hover = p; this.curX = null; this.keyX = null; this.byCode = false; this.dropLayer(); if (this.sel) this.sel.b = p[0]; this.draw(); });
      can.addEventListener('pointerup', ev => { const s = this.sel; this.sel = null; if (s && Math.abs(s.b - s.a) > 8) this.zoomTo(s.a, s.b); else this.draw(); });
      can.addEventListener('pointercancel', () => { this.sel = null; this.draw(); });
      can.addEventListener('pointerleave', () => { if (this.sel || this.keyX) return; this.hover = null; this.draw(); this.tellCursor(null); });
      can.addEventListener('dblclick', () => this.resetZoom());
      // a crosshair made by keys goes when the focus leaves the chart (its tools and menu are part of it), as in 3.0.2; one
      // placed by cursorTo stays, because its caller owns it
      this.el.addEventListener('focusout', () => { setTimeout(() => { if (this.dead || !this.keyX || this.byCode) return; const a = document.activeElement; if (a && a !== document.body && this.el.contains(a)) return; this.clearCursor(); }, 0); });
      can.addEventListener('keydown', ev => {
        const g = this.geo; if (!g) return;
        const k = ev.key;
        if (k === 'Escape') { if (!this.hover) return; ev.preventDefault(); this.clearCursor(); return; }
        if ((k === '+' || k === '=' || k === '-' || k === '_' || k === '0') && !(ev.ctrlKey || ev.metaKey || ev.altKey)) {       // keyboard zoom about the crosshair (Ctrl with these keys is the browser's own zoom)
          ev.preventDefault();
          if (k === '0') this.resetZoom(); else this.zoomBy(k === '-' || k === '_' ? 1.6 : 1 / 1.6, this.crossPx());
          return;
        }
        if (k !== 'ArrowRight' && k !== 'ArrowLeft' && k !== 'Home' && k !== 'End') return;
        if (ev.altKey || ev.ctrlKey || ev.metaKey) return;      // Alt with an arrow is the browser's (back and forward); Ctrl and Cmd keep their own meanings
        ev.preventDefault();
        this.stepCursor(k, ev.shiftKey);
      });
    }
    destroy() {
      this.dead = true; if (this.offLeave) { this.offLeave(); this.offLeave = null; } clearTimeout(this.tableT); this.tableT = 0; this.off(); if (this.ro) this.ro.disconnect(); if (this.roFrame) { cancelAnimationFrame(this.roFrame); this.roFrame = 0; }
      document.removeEventListener('bl:stagebudget', this.onBudget); window.removeEventListener('resize', this.onBudget);
      if (this.M && this.M.isOpen()) this.M.close(false);
      this.dropLayer(); this.cursorFns = [];
    }
    // what the chart tells a listener (zoom, the keyboard crosshair): kept in this.live and said through the one status region
    say(text) { this.live.textContent = text; try { if (BL.ui && BL.ui.announce) BL.ui.announce(text); } catch (e) { /* the text is still in this.live */ } }
    set(spec) { spec = asPoints(spec); this.spec = spec; this.dirty = true; this.sumStale = true; this.gridX = null; if (this.zoomX && spec && spec.keepZoom === false) this.zoomX = null; this.drawLegend(); this.refreshTable(); this.draw(); }
    // a colour token: a series with none takes the next of the order (paper s1 to s4; on the stage and a plate ss1, ss4, ss3, ss2,
    // the orange last); a paper token on the stage is its stage twin; in forced colours every series is the system's text colour
    col(c, i) {
      if (this.forced) return sysColours().CanvasText;
      let t = this.plate && i !== undefined ? STAGE_ORDER[i % 4] : c || (this.screen ? STAGE_ORDER : PAPER_ORDER)[(i || 0) % 4];   // a plate takes the stage order whatever it was handed
      if (this.screen && /^--s[1-4]$/.test(t)) t = '--ss' + t.slice(3);          // a lab's own colour keeps its hue on the stage (its text may name it)
      return BL.css(t) || t;
    }
    visible(list) { return (list || []).filter(s => !(s.name && this.hidden.has(s.name))); }
    // the line forms of both panels, worked out again whenever the series, the hidden set or data-marks change
    formsNow() {
      const spec = this.spec; if (!spec) return this.forms;
      const always = document.documentElement.getAttribute('data-marks') === 'always';
      const f = lineForms(spec.series || [], always);
      if (spec.diff && spec.diff.series) for (const [k, v] of lineForms(spec.diff.series, always)) f.set(k, v);
      this.forms = f; return f;
    }
    // stage or paper: a chart that was not told takes the stage's colours inside a dark stage's body
    stageNow() {
      if (this.plate || this.opts.screen !== undefined) return;
      const on = !!(this.el.closest && this.el.closest('.wb-stage-body') && this.el.closest('.screen'));
      if (on !== this.screen) { this.screen = on; this.el.classList.toggle('on-screen', on); this.dirty = true; this.drawLegend(); }
    }
    drawLegend() {
      clear(this.legend);
      if (!this.spec) return;
      this.forced = forcedNow();
      const forms = this.formsNow(), all = this.spec.series.map((x, i) => [x, i]);
      const s = all.filter(x => x[0].name).concat(this.spec.diff && this.spec.diff.series ? this.spec.diff.series.map((x, i) => [x, i]).filter(x => x[0].name && !this.spec.series.some(y => y.name === x[0].name)) : []);
      this.legend.hidden = s.length < 2 && !this.spec.legendAlways;
      for (const [x, i] of s) {
        const sw = swatch(x, forms.get(x), this.col(x.color, i)), on = !this.hidden.has(x.name);
        if (this.plate) { this.legend.appendChild(h('span', null, sw, x.name)); continue; }
        this.legend.appendChild(h('button', { type: 'button', 'aria-pressed': String(on), title: (on ? 'Hide ' : 'Show ') + x.name, on: { click: () => { if (this.hidden.has(x.name)) this.hidden.delete(x.name); else this.hidden.add(x.name); this.dirty = true; this.sumStale = true; this.gridX = null; this.drawLegend(); this.refreshTable(); this.draw(); } } }, sw, x.name));
      }
    }
    toggleMenu(on) {
      if (!this.M) return;
      const show = on === undefined ? !this.M.isOpen() : !!on;
      if (show) this.M.open(); else this.M.close(true);
    }
    // the crosshair: a pixel x (this.hover) drawn on the nearest x of the data (curX once set by keys or cursorTo)
    crossPx() { const g = this.geo; if (!g || !this.hover) return null; return this.hover[0]; }
    // the x values the cursor stands on: those of the lead series (the widest line, the first of equals) in the view
    cursorGrid() {
      if (this.gridX) return this.gridX;
      const list = this.visible(this.spec ? this.spec.series : []).filter(s => s.pts && s.pts.length);
      let lead = null; for (const s of list) if (!lead || (s.width || 2) > (lead.width || 2)) lead = s;
      const xs = lead ? lead.pts.map(p => p[0]).filter(v => isFinite(v)) : [];
      xs.sort((a, b) => a - b);
      return (this.gridX = xs.filter((v, i) => i === 0 || v !== xs[i - 1]));
    }
    snapX(x, inView) {
      const g = this.geo, xs = this.cursorGrid().filter(v => !inView || !g || (v >= g.x0 - 1e-12 && v <= g.x1 + 1e-12));
      if (!xs.length) return x;
      let best = xs[0];
      for (const v of xs) if (Math.abs(v - x) < Math.abs(best - x)) best = v;
      return best;
    }
    pxToX(px) { const g = this.geo; const f = Math.max(0, Math.min(1, (px - g.L) / g.pw)); return g.lx ? g.x0 * Math.pow(g.x1 / g.x0, f) : g.x0 + f * (g.x1 - g.x0); }
    xToPx(x) { const g = this.geo; return g.L + g.pw * (g.lx ? Math.log(x / g.x0) / Math.log(g.x1 / g.x0) : (x - g.x0) / (g.x1 - g.x0)); }
    stepCursor(k, big) {
      const g = this.geo; if (!g || !g.ok) return;
      const xs = this.cursorGrid().filter(v => v >= g.x0 - 1e-12 && v <= g.x1 + 1e-12);
      const now = this.curX !== null ? this.curX : this.hover ? this.pxToX(this.hover[0]) : this.pxToX(g.L + g.pw / 2);
      let x;
      if (!xs.length) {
        let px = this.xToPx(now) + (k === 'ArrowRight' ? 1 : k === 'ArrowLeft' ? -1 : 0) * g.pw * (big ? 0.1 : 0.02);
        if (k === 'Home') px = g.L; else if (k === 'End') px = g.L + g.pw;
        x = this.pxToX(Math.max(g.L, Math.min(g.L + g.pw, px)));
      } else if (k === 'Home') x = xs[0];
      else if (k === 'End') x = xs[xs.length - 1];
      else {
        const dir = k === 'ArrowRight' ? 1 : -1, px = Math.max(g.L, Math.min(g.L + g.pw, this.xToPx(now) + dir * g.pw * (big ? 0.1 : 0.02)));
        x = this.snapX(this.pxToX(px), true);
        if (!(dir > 0 ? x > now + 1e-12 : x < now - 1e-12)) { const nx = dir > 0 ? xs.find(v => v > now + 1e-12) : xs.slice().reverse().find(v => v < now - 1e-12); x = nx !== undefined ? nx : x; }
      }
      const r = this.putCursor(x, true);
      // the reading is said once for each new x, here and nowhere else (a redraw, a new data set or cursorTo says nothing)
      if (r && r.x !== this.saidX) { this.saidX = r.x; this.say(r.xHead + ': ' + r.rows.map(q => q.name + ' ' + q.yText).join('; ')); }
    }
    // chart.cursorTo(x): the crosshair to the data x nearest x (zoomed out first if x is outside the view); fires onCursor
    cursorTo(x) {
      if (!this.spec || !isFinite(x)) return null;
      if (this.zoomX && (x < this.zoomX[0] || x > this.zoomX[1])) { this.zoomX = null; if (this.resetBtn) this.resetBtn.hidden = true; this.dirty = true; this.sumStale = true; }
      if (!this.geo) this.draw();
      return this.putCursor(this.snapX(x, false), false);
    }
    putCursor(x, byKey) {
      const g = this.geo; if (!g) return null;
      this.curX = x; this.keyX = true; this.byCode = !byKey; this.hover = [this.xToPx(x), g.T + g.ph * 0.35];
      this.holdLayer(); this.draw();
      return this.lastCursor || null;
    }
    // chart.onCursor(fn): fn({ x, xText, rows: [{ name, y, yText, marker, dash, color }] }) when the crosshair moves, fn(null)
    // when it goes; returns off()
    onCursor(fn) { this.cursorFns.push(fn); return () => { this.cursorFns = this.cursorFns.filter(f => f !== fn); }; }
    tellCursor(r) {
      const key = r ? r.x + '|' + r.rows.map(q => q.y).join(',') : '';
      if (key === this.cursorKey) return;
      this.cursorKey = key; this.lastCursor = r;
      for (const f of this.cursorFns.slice()) { try { f(r); } catch (e) { console.error(e); } }
    }
    clearCursor() { this.hover = null; this.curX = null; this.keyX = null; this.byCode = false; this.saidX = undefined; this.dropLayer(); this.draw(); this.tellCursor(null); }
    // a crosshair set by keys or cursorTo is a layer: Escape closes the innermost open thing first, then the crosshair
    holdLayer() { if (this.layerOff || !(BL.ui && BL.ui.layers)) return; this.layerOff = BL.ui.layers.push(this.el, { kind: 'cursor', close: () => this.clearCursor() }); }
    dropLayer() { if (this.layerOff) { const f = this.layerOff; this.layerOff = null; f(); } }
    zoomTo(pa, pb) {
      const g = this.geo; if (!g) return;
      const inv = px => this.pxToX(px);
      const a = inv(Math.min(pa, pb)), b = inv(Math.max(pa, pb));
      if (b > a) { this.zoomX = [a, b]; this.zoomed(true); this.dirty = true; this.sumStale = true; }
      this.draw();
    }
    zoomed(on) { if (this.resetBtn) this.resetBtn.hidden = !on; if (this.zoomOutBtn) this.zoomOutBtn.setAttribute('aria-disabled', String(!on)); }
    resetZoom() { if (!this.zoomX) return; if (this.resetBtn && document.activeElement === this.resetBtn) this.zoomInBtn.focus(); this.zoomX = null; this.zoomed(false); this.dirty = true; this.sumStale = true; this.draw(); this.say('Zoom reset: the whole x range is shown'); }
    // zoom about a pixel (the crosshair): f below 1 zooms in, above 1 out; zooming out past the whole range resets
    zoomBy(f, px) {
      const g = this.geo; if (!g || !g.ok) return;
      const xp = px === undefined || px === null ? g.L + g.pw / 2 : px, full = this.fullX;
      const frac = Math.max(0, Math.min(1, (xp - g.L) / g.pw)), c = g.lx ? g.x0 * Math.pow(g.x1 / g.x0, frac) : g.x0 + frac * (g.x1 - g.x0);
      let a, b;
      if (g.lx) { a = c * Math.pow(g.x0 / c, f); b = c * Math.pow(g.x1 / c, f); } else { a = c - (c - g.x0) * f; b = c + (g.x1 - c) * f; }
      if (full && (g.lx ? a <= full[0] * 1.0001 && b >= full[1] / 1.0001 : a <= full[0] + (full[1] - full[0]) * 1e-4 && b >= full[1] - (full[1] - full[0]) * 1e-4)) { this.resetZoom(); return; }
      if (full) { a = Math.max(a, full[0]); b = Math.min(b, full[1]); }
      if (!(b > a) || (full && (g.lx ? b / a < 1.002 : b - a < (full[1] - full[0]) * 1e-3))) return;          // no deeper than a thousandth of the range
      this.zoomX = [a, b]; this.zoomed(true); this.dirty = true; this.sumStale = true; this.draw();
      const X = this.spec.x || {}, u = X.unit ? (X.unit === '%' ? '%' : ' ' + X.unit) : '';
      this.say('Zoomed: ' + (X.name || X.label || 'x') + ' from ' + fmt.sig(a, 4) + ' to ' + fmt.sig(b, 4) + u);
    }
    // a run as home's lit window keeps it (lastRun): the axes and at most max visible line series (the lead first) of at most
    // n points each, taken from the points plotted (the first, the last and evenly between); nothing is computed
    snapshot(n, max) {
      const spec = this.spec; if (!spec) return null;
      n = n || 64; max = max || 2;
      const list = this.visible(spec.series).filter(isLine);
      let lead = null; for (const s of list) if (!lead || (s.width || 2) > (lead.width || 2)) lead = s;
      const pick = (lead ? [lead] : []).concat(list.filter(s => s !== lead)).slice(0, max);
      const thin = pts => { if (pts.length <= n) return pts.slice(); const out = []; for (let i = 0; i < n; i++) out.push(pts[Math.round(i * (pts.length - 1) / (n - 1))]); return out; };
      return { x: Object.assign({}, spec.x || {}), y: Object.assign({}, spec.y || {}), label: spec.label || '', series: pick.map(s => ({ name: s.name || '', color: s.color, dash: s.dash, pts: thin(s.pts) })) };
    }
    // the rows of the data of the visible series (what the CSV and the table both show): one x column when the series share
    // their x values, otherwise series, x and value per row
    rows() {
      const spec = this.spec; if (!spec) return null;
      const X = spec.x || {}, Y = spec.y || {}, xn = (X.name || X.label || 'x') + (X.unit ? ' (' + X.unit + ')' : ''), list = this.visible(spec.series).filter(s => s.pts && s.pts.length);
      const D = spec.diff, dl = D ? this.visible(D.series || []).filter(s => s.pts && s.pts.length) : [];
      const all = list.map(s => [s, Y]).concat(dl.map(s => [s, { unit: D.unit }]));
      if (!all.length) return null;
      const name = (s, A, i) => (s[0].name || A.name || 'series ' + (i + 1)) + (A.unit ? ' (' + A.unit + ')' : '');
      const same = all.every(q => q[0].pts.length === all[0][0].pts.length && q[0].pts.every((p, i) => p[0] === all[0][0].pts[i][0]));
      const rows = [];
      if (same) { all[0][0].pts.forEach((p, i) => rows.push([p[0]].concat(all.map(q => q[0].pts[i][1])))); return { head: [xn].concat(all.map((q, i) => name(q, q[1], i))), rows: rows, same: true }; }
      all.forEach((q, i) => { for (const p of q[0].pts) rows.push([name(q, q[1], i), p[0], p[1]]); });
      return { head: ['series', xn, 'value'], rows: rows, same: false };
    }
    // the data as an HTML table under the chart (the chart menu: "Show the data as a table"); at most TABLE_ROWS rows are drawn
    showTable(on) {
      this.tableBox.hidden = !on;
      clearTimeout(this.tableT); this.tableT = 0;
      if (on) this.buildTable();
      else clear(this.tableBox);
      try { if (BL.ui && BL.ui.announce) BL.ui.announce(on ? 'The data table is shown under the chart.' : 'The data table is hidden.'); } catch (e) { /* ignore */ }
    }
    // the table is rebuilt at most about every 150 ms while it is open (a drag or a run sets the spec many times a second);
    // showTable builds it at once
    refreshTable() {
      if (this.tableBox.hidden || this.tableT) return;
      this.tableT = setTimeout(() => { this.tableT = 0; if (!this.dead && !this.tableBox.hidden) this.buildTable(); }, 150);
    }
    buildTable() {
      if (this.tableBox.hidden) return;
      clear(this.tableBox);
      const t = this.rows();
      if (!t) { this.tableBox.appendChild(h('p', { class: 'chart-table-note', text: 'No data to show yet.' })); return; }
      const cap = Math.min(t.rows.length, TABLE_ROWS), cell = v => plainCell(v);
      const tb = h('tbody'); for (let i = 0; i < cap; i++) tb.appendChild(h('tr', null, t.rows[i].map((v, j) => h(!t.same && j === 0 ? 'th' : 'td', { scope: !t.same && j === 0 ? 'row' : null, text: cell(v) }))));
      this.tableBox.appendChild(h('table', { class: 'chart-table' }, h('caption', { class: 'sr', text: (this.spec.label || 'Chart') + ': data' }), h('thead', null, h('tr', null, t.head.map(c => h('th', { scope: 'col', text: c })))), tb));
      if (t.rows.length > cap) this.tableBox.appendChild(h('p', { class: 'chart-table-note', text: 'The first ' + cap + ' of ' + t.rows.length + ' rows are shown. Copy the data as CSV for all of them.' }));
    }
    // one plain sentence about what the chart shows, from the spec and the data: the series, the ranges (of the zoomed view when
    // zoomed) with units, and for one series where its maximum is. spec.label stays the first part.
    summary(noLead) {
      const spec = this.spec; if (!spec) return '';
      const X = spec.x || {}, Y = spec.y || {}, zx = this.zoomX, list = this.visible(spec.series).filter(s => s.pts && s.pts.length);
      const lead = noLead ? '' : spec.label ? String(spec.label).replace(/[.\s]+$/, '') + '. ' : 'Chart. ';
      const u = A => (A.unit ? (A.unit === '%' ? '%' : ' ' + A.unit) : ''), num = v => fmt.sig(v, 3).replace(/^-/, '−');
      if (!list.length) return lead + (spec.series.length ? 'Every series is hidden.' : 'No data yet.');
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, best = null;
      for (const s of list) for (const p of s.pts) {
        if (!isFinite(p[0]) || !isFinite(p[1]) || (Y.log && !(p[1] > 0)) || (zx && (p[0] < zx[0] || p[0] > zx[1]))) continue;
        if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1];
        if (p[1] > y1) { y1 = p[1]; best = p; }
      }
      if (zx) { x0 = zx[0]; x1 = zx[1]; }
      const names = list.filter(s => s.name).map(s => s.name), shown = names.slice(0, 6).join(', ') + (names.length > 6 ? ' and ' + (names.length - 6) + ' more' : '');
      let t = lead + (list.length === 1 ? 'One series' + (names.length ? ': ' + shown : '') : list.length + ' series' + (names.length ? ': ' + shown : '')) + '.';
      if (!isFinite(x0) || !isFinite(y0)) return t;
      t += ' ' + (X.name || X.label || 'x') + ' from ' + num(x0) + ' to ' + num(x1) + u(X) + '; ' + (Y.name || Y.label || 'y') + ' from ' + num(y0) + ' to ' + num(y1) + u(Y) + '.';
      if (list.length === 1 && best) t += ' The maximum is ' + num(best[1]) + u(Y) + ' at ' + (X.name || X.label || 'x') + ' ' + num(best[0]) + u(X) + '.';
      if (spec.diff && spec.diff.series && spec.diff.series.length) t += ' A second panel shows ' + (spec.diff.label || 'the difference') + '.';
      if (zx) t += ' Zoomed in.';
      return t;
    }
    // the data of the visible series as CSV: one x column when the series share their x values, otherwise x and y per series
    csv() {
      const t = this.rows(); if (!t) return '';
      return [t.head.map(csvCell).join(',')].concat(t.rows.map(r => r.map(csvCell).join(','))).join('\n') + '\n';
    }
    // a PNG of the chart with its legend, at twice the size on screen; resolves with the blob (and starts a download)
    downloadPNG(noSave) {
      // Export at a readable intrinsic size, independently of a narrow rail or phone.
      const w = Math.max(640, this.lastW || this.el.clientWidth || 640), k = 2;
      const spec = this.spec, D = spec && spec.diff && spec.diff.series ? spec.diff : null;
      const main = Math.round(Math.max(this.minH, Math.min(this.maxH, w * this.aspect)));
      const H = main + (D ? Math.round(Math.max(110, main * (D.share || 0.42))) : 0);
      const cv = document.createElement('canvas'), c = cv.getContext('2d');
      const fb = BL.css('--font-b'), ink = this.forced ? sysColours().CanvasText : BL.css(this.screen ? '--screen-ink' : '--ink-2');
      const forms = this.formsNow();
      const entries = spec ? this.visible(spec.series).filter(s => s.name).map(s => ({ series: s, prefix: '', i: spec.series.indexOf(s) })) : [];
      if (D) for (const s of this.visible(D.series).filter(s => s.name)) entries.push({ series: s, prefix: 'Residual: ', i: D.series.indexOf(s) });
      // Measure before resizing: every legend entry owns its rows, including long names.
      c.font = '12px ' + fb;
      const wrap = (value, max) => {
        const lines = []; let line = '';
        for (const word of String(value).split(/\s+/)) {
          if (line && c.measureText(line + ' ' + word).width > max) { lines.push(line); line = ''; }
          if (c.measureText(word).width > max) {
            for (const ch of Array.from(word)) { if (line && c.measureText(line + ch).width > max) { lines.push(line); line = ''; } line += ch; }
          } else line += (line ? ' ' : '') + word;
        }
        if (line) lines.push(line);
        return lines;
      };
      const title = spec && spec.label ? wrap(spec.label, w - 32) : [];
      const legend = entries.map(e => ({ series: e.series, i: e.i, lines: wrap(e.prefix + e.series.name + (e.series.band ? (e.series.bandStyle === 'bars' ? ' (uncertainty bars)' : ' (uncertainty band)') : ''), w - 76) }));
      const top = 12 + title.length * 18 + (title.length ? 8 : 0);
      const legendH = legend.reduce((n, e) => n + Math.max(22, e.lines.length * 17 + 5), 0);
      const offset = top + legendH + 8;
      cv.width = Math.round(w * k); cv.height = Math.round((H + offset + 12) * k);
      c.setTransform(k, 0, 0, k, 0, 0);
      c.fillStyle = this.forced ? sysColours().Canvas : BL.css(this.screen ? '--screen' : '--surface') || '#fff'; c.fillRect(0, 0, w, H + offset + 12);
      c.font = '12px ' + fb; c.textBaseline = 'top'; c.fillStyle = ink;
      title.forEach((line, i) => c.fillText(line, 16, 12 + i * 18));
      let y = top;
      for (const entry of legend) {
        const s = entry.series, colour = this.col(s.color, entry.i), mid = y + 8, f = forms.get(s);
        if (s.band && s.bandStyle !== 'bars') { c.globalAlpha = 0.18; c.fillStyle = colour; c.fillRect(16, mid - 5, 30, 10); c.globalAlpha = 1; }
        c.strokeStyle = colour; c.fillStyle = colour; c.lineWidth = s.width || 2;
        const dotsOnly = s.type !== 'bars' && ((s.width !== undefined && s.width < 0.5) || !(s.pts && s.pts.length > 1));
        if (!dotsOnly) { c.setLineDash(f ? f.dash : dashOf(s)); c.beginPath(); c.moveTo(16, mid); c.lineTo(46, mid); c.stroke(); c.setLineDash([]); }
        if (s.band && s.bandStyle === 'bars') { c.lineWidth = 1.2; c.beginPath(); c.moveTo(31, mid - 6); c.lineTo(31, mid + 6); c.moveTo(27, mid - 6); c.lineTo(35, mid - 6); c.moveTo(27, mid + 6); c.lineTo(35, mid + 6); c.stroke(); }
        const mk = (f && f.marker) || (s.markers ? (s.markers === true ? 'circle' : s.markers) : null) || (dotsOnly ? 'circle' : null);
        if (mk) { markerPath(c, mk, 31, mid, 3.4); c.fill(); }
        c.fillStyle = ink; entry.lines.forEach((line, i) => c.fillText(line, 58, y + i * 17));
        y += Math.max(22, entry.lines.length * 17 + 5);
      }
      c.translate(0, offset);
      // render uses mainH and updates pointer transforms; an export must not change the live chart.
      const previous = { mainH: this.mainH, geo: this.geo, map: this.map };
      try { this.mainH = main; this.render(c, w, H, k, true); }
      finally { this.mainH = previous.mainH; this.geo = previous.geo; this.map = previous.map; }
      const slug = String((this.spec && (this.spec.file || this.spec.label)) || 'chart').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'chart';
      return new Promise(res => {
        const done = blob => {
          if (blob && !noSave) { try { const url = URL.createObjectURL(blob), a = h('a', { href: url, download: 'beamline-' + slug + '.png' }); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); } catch (e) { BL.toast('This browser would not save the picture.'); } }
          res(blob || null);
        };
        try { cv.toBlob(done, 'image/png'); } catch (e) { BL.toast('This browser would not make the picture.'); res(null); }
      });
    }
    // the room a chart has on the stage: null off the stage; else { room (px for the plot and its second panel), floor, fill }
    stageRoom() {
      const body = this.el.closest ? this.el.closest('.wb-stage-body') : null;
      const fillOpt = this.opts.fill;
      if (!body) {
        if (fillOpt === true && this.el.parentNode && this.el.parentNode.clientHeight) { const top = this.top.hidden || !this.top.offsetHeight ? 0 : this.top.offsetHeight + 4; return { room: this.el.parentNode.clientHeight - top - 2, floor: 0, fill: true, free: true }; }
        return null;
      }
      let cap = Infinity;
      try {
        if (!this.capProbe) this.capProbe = h('div', { 'aria-hidden': 'true', style: 'position:absolute;left:0;top:0;visibility:hidden;width:0;height:var(--stage-h)' });
        this.el.appendChild(this.capProbe); const v = this.capProbe.offsetHeight; this.capProbe.remove();
        if (v > 0) cap = v;
      } catch (e) { cap = Infinity; }
      // the first picture of the stage at the compact tier is at least 240 px high
      let floor = 0;
      try {
        if (BL.ui && BL.ui.tier && BL.ui.tier() === 'compact') {
          let first = true;
          for (const c of body.querySelectorAll('canvas')) { if (c === this.canvas) break; if (c.offsetHeight > 0) { first = false; break; } }
          if (first) floor = 240;
        }
      } catch (e) { floor = 0; }
      // in a pane --stage-h is the height of the pane's own box, under its title
      const pane = this.el.closest('.wb-pane'), box = (pane && this.el.closest('.wb-pane-box')) || pane || body;
      let off = 0;
      try { off = Math.max(0, this.el.getBoundingClientRect().top - box.getBoundingClientRect().top); } catch (e) { off = 0; }
      if (!(off < cap / 2)) off = 0;           // a chart under another picture: the cap is for the chart itself
      const top = this.top.hidden || !this.top.offsetHeight ? 0 : this.top.offsetHeight + 4, room = cap - off - top - 2;
      // while a sheet or the full window sets the stage's height, a pane is no taller than its room: the picture keeps to it, so
      // the depth axis stays in sight (never under 110 px)
      if (floor && isFinite(room)) { const wbr = this.el.closest('.wb'); if (wbr && wbr.matches('[data-ctl-cap], [data-dsp-cap], .lab-focused')) floor = Math.min(floor, Math.max(110, room)); }
      return { room: room, floor: floor, fill: fillOpt === true || (fillOpt !== false && !!pane) };
    }
    // the height of the main plot for a canvas w wide (the second panel goes under it)
    mainHeight(w, D) {
      const nat = w * this.aspect, share = D ? (D.share || 0.42) : 0, st = this.plate && this.opts.fill !== true ? null : this.stageRoom();
      if (!st || !isFinite(st.room)) { let m = Math.max(this.minH, Math.min(this.maxH, nat)); if (st && st.floor) m = Math.max(m, st.floor); return Math.round(m); }
      let fit = st.room;
      if (D) { const a = st.room / (1 + share); fit = a * share >= 110 ? a : st.room - 110; }
      let m = st.fill ? fit : Math.min(nat, fit);
      // Text spacing can leave less than the preferred minimum; keep the plot and its labels inside the stage budget.
      m = Math.max(m, st.free ? 60 : Math.min(this.minH, Math.max(110, fit)), st.floor || 0);
      return Math.round(m);
    }
    draw() {
      const spec = this.spec, can = this.canvas;
      if (!spec || this.dead) return;
      this.stageNow();
      const fc = forcedNow(); if (fc !== this.forced) { this.forced = fc; this.drawLegend(); }
      const w = Math.max(160, this.el.clientWidth || 320), D = spec.diff && spec.diff.series ? spec.diff : null;
      const main = this.mainHeight(w, D);
      const hh = main + (D ? Math.round(Math.max(110, main * (D.share || 0.42))) : 0), dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
      if (can.width !== Math.round(w * dpr) || can.height !== Math.round(hh * dpr)) { can.width = Math.round(w * dpr); can.height = Math.round(hh * dpr); this.dirty = true; }
      can.style.height = hh + 'px';
      this.lastW = w; this.lastH = hh; this.mainH = main;
      const c = can.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, hh);
      this.render(c, w, hh, dpr, false);
      // a lean plot shows its menu button as icon and chevron (the name stays); Zoom in is live once there is data to zoom
      const g = this.geo || {};
      if (this.el.classList.contains('is-lean') !== !!g.lean) { this.el.classList.toggle('is-lean', !!g.lean); if (this.menuWord) this.menuWord.classList.toggle('sr', !!g.lean); }
      if (this.zoomInBtn && this.zoomInBtn.getAttribute('aria-disabled') !== String(!g.ok)) this.zoomInBtn.setAttribute('aria-disabled', String(!g.ok));
      if (this.sumStale) {            // the name and the description change with the data, the zoom and the hidden series, not on every hover
        this.sumStale = false;
        can.setAttribute('aria-label', this.plate && this.opts.label ? this.opts.label : spec.label ? String(spec.label).replace(/[.\s]+$/, '') : this.baseLabel);
        if (!this.plate) { const sum = this.summary(true); if (this.sum.textContent !== sum) this.sum.textContent = sum; }
      }
    }
    // draws everything; exporting leaves out the crosshair and the tooltip
    render(c, w, hh, dpr, exporting) {
      // lettering follows the text size the trainee chose (BL.ui.px), and so do the margins that hold it
      const tsk = exporting || !(BL.ui && BL.ui.px) ? 1 : Math.max(1, BL.ui.px(1)), fz = n => (Math.round(n * tsk * 10) / 10) + 'px ';
      const spec = this.spec, D = spec.diff && spec.diff.series ? spec.diff : null, scr = this.screen, fc = !!this.forced && !exporting, sys = fc ? sysColours() : null;
      const ink3 = fc ? sys.CanvasText : BL.css(scr ? '--screen-dim' : '--ink-3'), ink2 = fc ? sys.CanvasText : BL.css(scr ? '--screen-dim' : '--ink-2'), ink = fc ? sys.CanvasText : BL.css(scr ? '--screen-ink' : '--ink');
      const grid = fc ? sys.GrayText : BL.css(scr ? '--screen-grid' : '--grid'), axis = fc ? sys.CanvasText : BL.css(scr ? '--screen-line' : '--axis'), surf = fc ? sys.Canvas : BL.css(scr ? '--screen' : '--surface');
      const plateBg = fc ? sys.Canvas : BL.css(scr ? '--screen-2' : '--raised'), plateLine = fc ? sys.CanvasText : BL.css(scr ? '--screen-line' : '--line-2');
      const fm = BL.css('--font-m'), fb = BL.css('--font-b'), fd = BL.css('--font-d');
      const hair = Math.max(1, Math.round(dpr * 0.6)) / dpr, snap = (v, lw) => { const d = Math.round(lw * dpr); return Math.round(v * dpr) / dpr + (d % 2 ? 0.5 / dpr : 0); };
      const X = spec.x || {}, Y = spec.y || {}, tX = axisTitle(X), tY = axisTitle(Y), vis = this.visible(spec.series), base = vis.length ? vis : spec.series;
      const forms = this.formsNow(), idx = new Map(); spec.series.forEach((s, i) => idx.set(s, i)); if (D) D.series.forEach((s, i) => idx.set(s, i));
      const colOf = s => this.col(s.color, idx.get(s));
      const TK = 12, lineH = Math.round(TK * tsk * 1.25);
      // ranges
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, any = false;
      const zx = this.zoomX;
      for (const s of spec.series) for (const p of s.pts) { if (!isFinite(p[0]) || !isFinite(p[1]) || (Y.log && !(p[1] > 0))) continue; if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; }
      if (X.min !== undefined) x0 = X.min; if (X.max !== undefined) x1 = X.max;
      if (zx) { x0 = zx[0]; x1 = zx[1]; } else this.fullX = [x0, x1];
      const inX = x => (zx ? x >= x0 - (x1 - x0) * 0.02 && x <= x1 + (x1 - x0) * 0.02 : true);
      for (const s of base) {
        for (const p of s.pts) { if (!isFinite(p[0]) || !isFinite(p[1]) || (Y.log && !(p[1] > 0)) || !inX(p[0])) continue; any = true; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
        if (s.band) for (const b of s.band) { if (!inX(b[0])) continue; if (isFinite(b[1]) && (!Y.log || b[1] > 0) && b[1] < y0) y0 = b[1]; if (isFinite(b[2]) && b[2] > y1) y1 = b[2]; }
        // zoomed: a line's values at the edges of the view count too (a view between two points still shows the line)
        if (zx && isLine(s)) for (const e of [x0, x1]) { const v = valueAt(s.pts, e, s.type); if (!isFinite(v) || (Y.log && !(v > 0))) continue; any = true; if (v < y0) y0 = v; if (v > y1) y1 = v; }
      }
      if (!Y.log && y0 > 0 && Y.min === undefined) y0 = 0;
      if (Y.min !== undefined) y0 = Y.min; if (Y.max !== undefined) y1 = Y.max; else if (!Y.log && any) y1 = y1 + (y1 - y0) * 0.06;
      if (Y.log && any) { if (Y.min === undefined) y0 = Math.max(y0, y1 * (Y.decades ? Math.pow(10, -Y.decades) : 1e-4)); y1 *= 1.6; y0 /= 1.3; }
      // layout: the y title sits above the plot, left aligned; x ticks and title below the lowest panel. The tick count follows
      // the room (a label at least 24 px from the next); a plot narrower than 420 px times the text scale is lean.
      const yDraft = Y.log && any ? logTicks(y0, y1) : niceTicks(y0, y1, 5, Y.whole), yfDraft = tickFormat(yDraft);
      c.font = fz(TK) + fm;
      let lw = 0; for (const v of yDraft) lw = Math.max(lw, c.measureText(yfDraft(v)).width);
      const L0 = Math.max(Math.round(42 * tsk), Math.ceil(lw) + Math.round(14 * tsk)), R = Math.round(16 * tsk), pw0 = Math.max(40, w - L0 - R);
      const lean = (this.plate && !this.opts.titles) || (!exporting && pw0 < 420 * tsk);
      const T = lean ? Math.round(12 * tsk) : Math.round(26 * tsk), Bm = lean ? Math.round(26 * tsk) : Math.round(40 * tsk);
      const dmain = this.mainH || hh, gap = D ? Math.round(30 * tsk) : 0;
      const ph = D ? Math.max(40, dmain - 8 - T) : Math.max(40, hh - T - Bm);
      // y ticks for the room this panel has
      const yGap = Math.max(24, lineH + 6);
      const yt = Y.log && any ? logTicks(y0, y1) : niceTicks(y0, y1, Math.max(2, Math.min(6, Math.floor(ph / (yGap * 1.6)))), Y.whole), yf0 = tickFormat(yt);
      // the unit on the top tick when lean
      const yTop = yt.length ? yt[yt.length - 1] : null, yf = v => yf0(v) + (lean && v === yTop && tY.unit ? unitOf(tY) : '');
      lw = 0; for (const v of yt) lw = Math.max(lw, c.measureText(yf(v)).width);
      const L = Math.max(Math.round(42 * tsk), Math.ceil(lw) + Math.round(14 * tsk)), pw = Math.max(40, w - L - R);
      const T2 = T + ph + gap, ph2 = D ? Math.max(48, hh - T2 - Bm) : 0, bottom = D ? T2 + ph2 : T + ph;
      const ok = any && x1 > x0 && y1 > y0;
      const lx = X.log, ly = Y.log;
      const sx = v => L + pw * (lx ? Math.log(v / x0) / Math.log(x1 / x0) : (v - x0) / (x1 - x0));
      const sy = v => T + ph - ph * (ly ? Math.log(v / y0) / Math.log(y1 / y0) : (v - y0) / (y1 - y0));
      // the geometry the pointer and the keys use; labels and tickPx tell what lettering was drawn where (read by the tests)
      const lbls = [];
      this.geo = { L: L, T: T, pw: pw, ph: ph, bottom: bottom, x0: x0, x1: x1, lx: lx, ok: ok, lean: lean, labels: lbls, tickPx: TK * tsk };
      this.map = { sx: sx, x0: x0, x1: x1, L: L, pw: pw, lx: lx };
      const axisLines = (yb, top) => { c.strokeStyle = axis; c.lineWidth = 1; c.beginPath(); c.moveTo(snap(L, 1), top); c.lineTo(snap(L, 1), snap(yb, 1)); c.lineTo(L + pw, snap(yb, 1)); c.stroke(); };
      const titles = (yb) => {
        if (lean) return;
        c.fillStyle = ink2; c.font = fz(12) + fb;
        if (X.label || X.unit) { c.textAlign = 'right'; c.textBaseline = 'alphabetic'; c.fillText(tX.text, L + pw, yb + Math.round(34 * tsk)); }
        if (Y.label || Y.unit) { c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillText(tY.text, Math.max(4, L - lw - 10), T - Math.round(10 * tsk)); }
      };
      // x ticks: as many as their own labels leave room for, so that each one is labelled and the numbers run evenly
      const xTicks = () => {
        c.font = fz(TK) + fm;
        const l0 = niceTicks(x0, x1, 5, X.whole), f0 = tickFormat(l0); let w0 = 0; for (const v of l0) w0 = Math.max(w0, c.measureText(f0(v)).width);
        for (let n = Math.max(2, Math.min(X.ticks || 12, Math.floor(pw / (w0 + 28 * tsk)))); ; n--) {
          const list = niceTicks(x0, x1, n, X.whole), f = tickFormat(list), seen = list.filter(v => sx(v) >= L - 0.5 && sx(v) <= L + pw + 0.5); let end = -Infinity, clear = true;
          seen.forEach((v, i) => { const tw = c.measureText(f(v) + (lean && i === seen.length - 1 && X.unit ? unitOf(X) : '')).width, cx = Math.max(tw / 2 + 2, Math.min(w - tw / 2 - 2, sx(v))); if (cx - tw / 2 < end + 8 * tsk) clear = false; end = cx + tw / 2; });
          if (clear || n <= 2) return list;
        }
      };
      if (!ok) {
        // an empty chart: its axes, their titles and one sentence; its scales too, when the page gives both ranges
        const scales = !lx && !ly && [X.min, X.max, Y.min, Y.max].every(v => isFinite(v)) && x1 > x0 && y1 > y0;
        if (scales) {
          const xs = xTicks().filter(v => sx(v) >= L - 0.5 && sx(v) <= L + pw + 0.5), xfE = tickFormat(xs), foot = T + ph;
          c.lineWidth = hair; c.strokeStyle = grid; c.beginPath();
          for (const v of yt) { const y = snap(sy(v), hair); if (y >= T - 0.5 && y <= foot + 0.5) { c.moveTo(L, y); c.lineTo(L + pw, y); } }
          for (const v of xs) { const x = snap(sx(v), 1); c.moveTo(x, foot); c.lineTo(x, foot + 4); } c.stroke();
          c.font = fz(TK) + fm; c.fillStyle = ink3; c.textAlign = 'right'; c.textBaseline = 'middle';
          for (const v of yt) if (sy(v) >= T - 0.5 && sy(v) <= foot + 0.5) c.fillText(yf(v), L - Math.round(7 * tsk), sy(v));
          c.textAlign = 'center'; c.textBaseline = 'top';
          xs.forEach((v, i) => { const s = xfE(v) + (lean && i === xs.length - 1 && X.unit ? unitOf(X) : ''), tw = c.measureText(s).width; c.fillText(s, Math.max(tw / 2 + 2, Math.min(w - tw / 2 - 2, sx(v))), foot + Math.round(7 * tsk)); lbls.push({ axis: 'x', t: s }); });
        }
        axisLines(T + ph, T); titles(T + ph);
        c.fillStyle = ink3; c.font = fz(13) + fb; c.textAlign = 'center'; c.textBaseline = 'middle';
        {   // the one sentence wraps inside the plot, on as many lines as it needs (a long word is the only thing ever squeezed)
          const say = vis.length || !spec.series.length ? spec.empty || 'Run the beam to fill this in.' : 'Every series is hidden: press a name above to show it.';
          const room = Math.max(60, pw - 16), lh = Math.round(13 * tsk * 1.35), words = String(say).split(/\s+/), lines = []; let cur = '';
          for (const w of words) { const t = cur ? cur + ' ' + w : w; if (cur && c.measureText(t).width > room) { lines.push(cur); cur = w; } else cur = t; }
          if (cur) lines.push(cur);
          const top = T + ph / 2 - (lines.length - 1) * lh / 2;
          if (scales) { const bw = Math.min(pw, Math.max(...lines.map(q => c.measureText(q).width)) + 24 * tsk), bh = lines.length * lh + 16 * tsk, bx = snap(L + (pw - bw) / 2, 1), by = snap(T + ph / 2 - bh / 2, 1); c.fillStyle = plateBg; c.fillRect(bx, by, Math.round(bw), Math.round(bh)); c.strokeStyle = plateLine; c.lineWidth = 1; c.strokeRect(bx, by, Math.round(bw), Math.round(bh)); c.fillStyle = scr && !fc ? BL.css('--screen-ink') : ink3; }      // the sentence stands on a plate, clear of the grid
          lines.forEach((ln, i) => c.fillText(ln, L + pw / 2, top + i * lh, room));
        }
        if (!exporting) { this.tip.hidden = true; if (this.hover) this.tellCursor(null); }
        return;
      }
      // log axes: a minor line only where a decade has 40 px, a label on every n-th decade so labels stand 24 px apart
      const decStep = (span, px, need) => { const per = px / Math.max(1e-9, Math.log10(span)); return { per: per, n: Math.max(1, Math.ceil(need / Math.max(1e-9, per))) }; };
      const decOk = (v, n) => n <= 1 || Math.round(Math.log10(v)) % n === 0;
      // x ticks: as many as the labels allow
      c.font = fz(TK) + fm;
      const xDraft = lx ? logTicks(x0, x1) : niceTicks(x0, x1, 5, X.whole), xfD = tickFormat(xDraft);
      let xw = 0; for (const v of xDraft) xw = Math.max(xw, c.measureText(xfD(v)).width);
      const xt = lx ? logTicks(x0, x1) : xTicks(), xf0 = tickFormat(xt);
      const xLast = (() => { for (let i = xt.length - 1; i >= 0; i--) { const x = sx(xt[i]); if (x >= L - 0.5 && x <= L + pw + 0.5) return xt[i]; } return null; })();
      const xf = v => xf0(v) + (lean && v === xLast && tX.unit ? unitOf(tX) : '');
      const xLog = lx ? decStep(x1 / x0, pw, xw + 12 * tsk) : null, yLog = ly ? decStep(y1 / y0, ph, yGap) : null;
      const panelGrid = (top, height, ticks, f, sc, minor, logInfo) => {
        c.lineWidth = hair; c.strokeStyle = grid;
        if (minor && (!logInfo || logInfo.per >= 40)) { c.globalAlpha = 0.55; c.beginPath(); for (const v of minor) { const y = snap(sc(v), hair); c.moveTo(L, y); c.lineTo(L + pw, y); } c.stroke(); c.globalAlpha = 1; }
        c.beginPath(); for (const v of ticks) { const y = snap(sc(v), hair); if (y < top - 0.5 || y > top + height + 0.5) continue; c.moveTo(L, y); c.lineTo(L + pw, y); } c.stroke();
        c.font = fz(TK) + fm; c.fillStyle = ink3; c.textAlign = 'right'; c.textBaseline = 'middle';
        let last = Infinity;
        for (const v of ticks) { const y = sc(v); if (y < top - 0.5 || y > top + height + 0.5) continue; if (logInfo && !decOk(v, logInfo.n)) continue; if (last - y < lineH && last !== Infinity) continue; const t = f(v), tw = c.measureText(t).width, xr = L - Math.round(7 * tsk); c.fillText(t, xr, y); lbls.push({ axis: 'y', t: t, x0: xr - tw, x1: xr, y0: y - lineH / 2, y1: y + lineH / 2 }); last = y; }
      };
      if (lx && xLog && xLog.per >= 40 && xt.minor) { c.lineWidth = hair; c.strokeStyle = grid; c.globalAlpha = 0.4; c.beginPath(); for (const v of xt.minor) { const x = snap(sx(v), hair); c.moveTo(x, T); c.lineTo(x, bottom); } c.stroke(); c.globalAlpha = 1; }
      panelGrid(T, ph, yt, yf, sy, yt.minor, yLog);
      const xAxis = (yb, labels) => {
        c.strokeStyle = axis; c.lineWidth = 1; c.beginPath();
        for (const v of xt) { const x = snap(sx(v), 1); if (x < L - 0.5 || x > L + pw + 0.5) continue; c.moveTo(x, yb); c.lineTo(x, yb + 4); } c.stroke();
        if (labels) {
          c.font = fz(TK) + fm; c.fillStyle = ink3; c.textBaseline = 'top';
          // every label that fits, the last one (with the unit when lean) always; none touches the next
          const items = []; for (const v of xt) { const x = sx(v); if (x < L - 0.5 || x > L + pw + 0.5) continue; if (xLog && !decOk(v, xLog.n) && v !== xLast) continue; const t = xf(v), tw = c.measureText(t).width; const cx = Math.max(tw / 2 + 2, Math.min(w - tw / 2 - 2, x)); items.push({ t: t, a: cx - tw / 2, b: cx + tw / 2, cx: cx }); }
          const keep = []; const lastIt = items[items.length - 1];
          for (const it of items) { if (it === lastIt) break; if (keep.length && it.a < keep[keep.length - 1].b + 8 * tsk) continue; if (lastIt && it.b > lastIt.a - 8 * tsk) continue; keep.push(it); }
          if (lastIt) keep.push(lastIt);
          c.textAlign = 'center'; for (const it of keep) { c.fillText(it.t, it.cx, yb + Math.round(7 * tsk)); lbls.push({ axis: 'x', t: it.t, x0: it.a, x1: it.b, y0: yb + Math.round(7 * tsk), y1: yb + Math.round(7 * tsk) + lineH }); }
        }
        axisLines(yb, yb - (yb === T + ph ? ph : ph2));
      };
      xAxis(T + ph, !D);
      titles(bottom);
      if (!ly && y0 < 0 && y1 > 0) { c.strokeStyle = axis; c.lineWidth = 1; c.beginPath(); c.moveTo(L, snap(sy(0), 1)); c.lineTo(L + pw, snap(sy(0), 1)); c.stroke(); }
      // the series: bands first, then lines, then markers
      const drawSeries = (list, sY, top, height, yLogS) => {
        c.save(); c.beginPath(); c.rect(L, top - 1, pw, height + 2); c.clip();
        for (const s of list) {
          const colr = colOf(s);
          if (s.band && s.band.length) {
            c.fillStyle = colr; c.strokeStyle = colr;
            if (s.bandStyle === 'bars') { c.lineWidth = 1.2; c.globalAlpha = 0.85; c.beginPath(); for (const b of s.band) { if (!isFinite(b[1]) || !isFinite(b[2])) continue; const x = sx(b[0]), ya = sY(b[1]), yb = sY(b[2]); c.moveTo(x, ya); c.lineTo(x, yb); c.moveTo(x - 3, ya); c.lineTo(x + 3, ya); c.moveTo(x - 3, yb); c.lineTo(x + 3, yb); } c.stroke(); }
            else { c.globalAlpha = fc ? 0.12 : scr ? 0.24 : 0.16; c.beginPath(); let started = false; for (const b of s.band) { if (!isFinite(b[2])) continue; const x = sx(b[0]), y = sY(b[2]); if (!started) { c.moveTo(x, y); started = true; } else c.lineTo(x, y); } for (let i = s.band.length - 1; i >= 0; i--) { const b = s.band[i]; if (!isFinite(b[1])) continue; c.lineTo(sx(b[0]), sY(yLogS ? Math.max(b[1], 1e-300) : b[1])); } c.closePath(); c.fill(); }
            c.globalAlpha = 1;
          }
        }
        // a lit plate shades the area under its first series, fading down
        if (this.plate && !fc && list[0] && isLine(list[0]) && c.createLinearGradient) {
          const s = list[0], colr = colOf(s), gr = c.createLinearGradient(0, top, 0, top + height);
          gr.addColorStop(0, colr); gr.addColorStop(1, 'rgba(0,0,0,0)');
          c.save(); c.globalAlpha = 0.22; c.fillStyle = gr; c.beginPath(); let st = false, lastX = 0;
          for (const p of s.pts) { if (!isFinite(p[0]) || !isFinite(p[1]) || (yLogS && !(p[1] > 0))) continue; const x = sx(p[0]), y = sY(p[1]); if (!st) { c.moveTo(x, top + height); c.lineTo(x, y); st = true; } else c.lineTo(x, y); lastX = x; }
          if (st) { c.lineTo(lastX, top + height); c.closePath(); c.fill(); }
          c.restore();
        }
        for (const s of list) {
          const colr = colOf(s), f = forms.get(s);
          c.strokeStyle = colr; c.fillStyle = colr; c.lineWidth = s.width || 2; c.lineJoin = 'round'; c.lineCap = f && f.dash.length ? 'butt' : 'round'; c.setLineDash(f ? f.dash : dashOf(s));
          if (s.type === 'bars') {
            const bw = Math.max(1, pw / Math.max(1, s.pts.length) - 2);
            for (const p of s.pts) { if (yLogS && !(p[1] > 0)) continue; const y = sY(p[1]); c.fillRect(Math.round(sx(p[0]) - bw / 2), y, Math.max(1, Math.round(bw)), top + height - y); }
            if (fc) { c.lineWidth = 1; c.strokeStyle = surf; for (const p of s.pts) { if (yLogS && !(p[1] > 0)) continue; const y = sY(p[1]); c.strokeRect(Math.round(sx(p[0]) - bw / 2) + 0.5, y + 0.5, Math.max(1, Math.round(bw)) - 1, top + height - y - 1); } }
            continue;
          }
          c.beginPath();
          let pen = false, py = 0;
          for (const p of s.pts) {
            if (!isFinite(p[1]) || !isFinite(p[0]) || (yLogS && !(p[1] > 0))) { pen = false; continue; }
            const x = sx(p[0]), y = sY(p[1]);
            if (!pen) { c.moveTo(x, y); pen = true; } else { if (s.type === 'step') c.lineTo(x, py); c.lineTo(x, y); }
            py = y;
          }
          c.stroke(); c.setLineDash([]);
          if (s.fill && s.pts.length > 1) { c.globalAlpha = fc ? 0.08 : scr ? 0.14 : 0.09; c.lineTo(sx(s.pts[s.pts.length - 1][0]), top + height); c.lineTo(sx(s.pts[0][0]), top + height); c.closePath(); c.fill(); c.globalAlpha = 1; }
          const shape = f && f.marker ? f.marker : s.markers ? (s.markers === true ? 'circle' : s.markers) : null;
          if (shape) {
            const r = s.markerSize || 3.5, kitM = !!(f && f.kitMarker);
            // a lab's markers on every n-th point; the kit's about every 44 px, each series set off from the others
            const every = Math.max(1, Math.ceil(s.pts.length / 60)), step = 44 * tsk, phase = kitM ? ((idx.get(s) || 0) * 11 * tsk) % step : 0;
            let nextX = -Infinity;
            s.pts.forEach((p, i) => {
              if (!isFinite(p[1]) || !isFinite(p[0]) || (yLogS && !(p[1] > 0))) return;
              const x = sx(p[0]), y = sY(p[1]);
              if (x < L - r || x > L + pw + r) return;
              if (kitM) { if (nextX === -Infinity) nextX = L + phase; if (x < nextX) return; nextX = x + step; } else if (i % every) return;
              markerPath(c, shape, x, y, r);
              c.fillStyle = colr; c.fill(); c.lineWidth = 1.5; c.strokeStyle = surf; c.stroke();
            });
          }
        }
        c.restore();
      };
      // marks: a line down each panel, never through the title of the second one
      const downPanels = x => { c.beginPath(); c.moveTo(x, T); c.lineTo(x, T + ph); if (D) { c.moveTo(x, T2); c.lineTo(x, bottom); } c.stroke(); };
      c.save(); c.beginPath(); c.rect(L, T, pw, bottom - T); c.clip();
      for (const m of spec.marks || []) { if (!(m.x >= x0 && m.x <= x1)) continue; const x = snap(sx(m.x), 1); c.strokeStyle = fc ? sys.CanvasText : this.col(m.color || (scr ? '--screen-dim' : '--ink-3')); c.lineWidth = 1; c.setLineDash([4, 3]); downPanels(x); c.setLineDash([]); }
      c.restore();
      drawSeries(vis, sy, T, ph, ly);
      // the difference panel
      let syD = null, dmin = 0, dmax = 1;
      if (D) {
        const dl = this.visible(D.series);
        let lo = Infinity, hi = -Infinity;
        for (const s of dl) for (const p of s.pts) { if (!isFinite(p[1]) || !(p[0] >= x0 && p[0] <= x1)) continue; if (p[1] < lo) lo = p[1]; if (p[1] > hi) hi = p[1]; }
        if (!isFinite(lo)) { lo = -1; hi = 1; }
        if (D.symmetric !== false) { const m = Math.max(Math.abs(lo), Math.abs(hi), 1e-9) * 1.15; lo = -m; hi = m; } else { const pad = (hi - lo || 1) * 0.1; lo -= pad; hi += pad; }
        dmin = D.min !== undefined ? D.min : lo; dmax = D.max !== undefined ? D.max : hi;
        syD = v => T2 + ph2 - ph2 * (v - dmin) / (dmax - dmin);
        const dt = niceTicks(dmin, dmax, Math.max(3, Math.min(5, Math.floor(ph2 / (yGap * 1.4))))), df = tickFormat(dt);     // at least three ticks: a short panel still has a scale (the label pass drops any too close)
        panelGrid(T2, ph2, dt, df, syD, null, null);
        if (dmin < 0 && dmax > 0) { c.strokeStyle = axis; c.lineWidth = 1; c.beginPath(); c.moveTo(L, snap(syD(0), 1)); c.lineTo(L + pw, snap(syD(0), 1)); c.stroke(); }
        xAxis(T2 + ph2, true);
        c.fillStyle = ink2; c.font = fz(12) + fb; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
        c.fillText(axisTitle({ label: D.label || 'Difference', unit: D.unit }).text, Math.max(4, L - lw - 10), T2 - Math.round(9 * tsk));
        drawSeries(dl, syD, T2, ph2, false);
      }
      // mark labels: tags on a solid plate; a lean plot keeps their first two words
      c.font = '600 ' + fz(12) + fd; c.textBaseline = 'middle';
      const tagH = Math.round(12 * tsk * 1.5), tags = [];
      (spec.marks || []).forEach((m, k) => {
        if (!(m.x >= x0 && m.x <= x1) || !m.label) return;
        const label = lean ? String(m.label).split(/\s+/).slice(0, 2).join(' ') : String(m.label);
        const x = sx(m.x), tw = c.measureText(label).width + 8 * tsk, right = x + 5 + tw > L + pw;
        const bx = right ? x - 5 - tw : x + 5, by = T + 3 + (tagH + 3) * (k % 3);
        tags.push({ x0: bx, x1: bx + tw, y0: by, y1: by + tagH });
        c.fillStyle = plateBg; c.fillRect(bx, by, tw, tagH); c.strokeStyle = plateLine; c.lineWidth = 1; c.strokeRect(snap(bx, 1), snap(by, 1), Math.round(tw), tagH);
        c.fillStyle = fc ? sys.CanvasText : this.col(m.color || (scr ? '--screen-ink' : '--ink-2')); c.textAlign = 'left'; c.fillText(label, bx + 4 * tsk, by + tagH / 2 + 0.5);
      });
      this.geo.tags = tags;            // the boxes of the mark tags (the chip keeps clear of them; read by the tests)
      if (this.opts.letter && ok) this.opts.letter(c, { L: L, T: T, pw: pw, ph: ph, x0: x0, x1: x1, lx: lx, ly: ly, sx: sx, sy: sy, k: tsk, fz: fz, fm: fm, fb: fb, fd: fd, ink: ink, dim: ink3, surf: surf, plateBg: plateBg, ctl: fc ? sys.CanvasText : BL.css('--screen-ctl'), accent: fc ? sys.CanvasText : BL.css('--screen-accent'), colOf: colOf, vis: vis, lean: lean, fc: fc });
      if (exporting || this.plate) return;
      // the drag-to-zoom selection
      if (this.sel) { const a = Math.max(L, Math.min(this.sel.a, this.sel.b)), b = Math.min(L + pw, Math.max(this.sel.a, this.sel.b)); c.fillStyle = fc ? sys.Highlight : BL.css(scr ? '--screen-accent' : '--accent'); c.globalAlpha = 0.16; c.fillRect(a, T, b - a, bottom - T); c.globalAlpha = 1; }
      // crosshair and its chip: every series at the data x nearest the pointer (or the x set by keys or cursorTo)
      const hv = this.hover;
      const inPlot = hv && (this.curX !== null || (hv[0] >= L && hv[0] <= L + pw && hv[1] >= T - 4 && hv[1] <= bottom + 4));
      if (inPlot) {
        let xv = this.curX !== null ? this.curX : this.pxToX(hv[0]);
        if (this.curX === null) xv = this.snapX(xv, true);
        if (!(xv >= x0 - 1e-12 && xv <= x1 + 1e-12)) { this.tip.hidden = true; return; }
        const xs = snap(sx(xv), 1); hv[0] = sx(xv);
        c.strokeStyle = fc ? sys.Highlight : scr ? BL.css('--screen-datum') : ink3; c.lineWidth = 1; c.globalAlpha = fc ? 1 : 0.85; downPanels(xs); c.globalAlpha = 1;
        const rows = [], out = [];
        const dot = (x, y, colr, shape) => { markerPath(c, shape || 'circle', x, y, 5); c.fillStyle = surf; c.fill(); markerPath(c, shape || 'circle', x, y, 3.3); c.fillStyle = colr; c.fill(); };
        const one = (s, A, sY, yLogS) => {
          if (!s.pts.length) return;
          const v = valueAt(s.pts, xv, s.type);
          if (!isFinite(v)) return;
          let e = '';
          if (s.band) { const lo = valueAt(s.band, xv, s.type, 1), hi = valueAt(s.band, xv, s.type, 2); if (isFinite(lo) && isFinite(hi)) e = ' ± ' + fmt.sig((hi - lo) / 2, 2); }
          const f = forms.get(s), mk = f && f.marker ? f.marker : s.markers ? (s.markers === true ? 'circle' : s.markers) : null;
          const yText = fmt.sig(v, 4).replace(/^-/, '−') + e + (A.unit ? (A.unit === '%' ? '%' : ' ' + A.unit) : '');
          rows.push({ s: s, f: f, colr: colOf(s), name: (s.name || A.name || 'y') + ' ', val: yText });
          out.push({ name: s.name || A.name || 'y', y: v, yText: yText, marker: mk, dash: (f ? f.dash : dashOf(s)).slice(), color: s.color || null });
          if (!(yLogS && !(v > 0))) dot(sx(xv), sY(v), colOf(s), mk);
        };
        for (const s of vis) one(s, Y, sy, ly);
        if (D) for (const s of this.visible(D.series)) one(s, { name: D.name || 'difference', unit: D.unit }, syD, false);
        clear(this.tip);
        const xText = fmt.sig(xv, 4).replace(/^-/, '−') + (X.unit ? ' ' + X.unit : '');
        const head = (X.name || X.label || 'x') + ' ' + xText;
        this.tip.appendChild(h('div', { class: 'tip-x', text: head }));
        for (const r of rows) this.tip.appendChild(h('div', null, swatch(r.s, r.f, r.colr), h('span', { class: 'tip-n', text: r.name }), h('b', { text: r.val })));
        this.tip.hidden = !rows.length && !this.keyX;
        // the chip stands beside the cursor: right or left of it, just above or below the lead line's point there, or at the
        // top or the foot of the plot; it takes the place that covers no mark tag and the fewest plotted points (the nearest
        // to the point of equals), so the peak and its tag stay in sight
        const tw = this.tip.offsetWidth || 160, th = this.tip.offsetHeight || 60, px = hv[0];
        let lead = null; for (const s of vis) if (isLine(s) && (!lead || (s.width || 2) > (lead.width || 2))) lead = s;
        const lv = lead ? valueAt(lead.pts, xv, lead.type) : NaN, py = isFinite(lv) && !(ly && !(lv > 0)) ? sy(lv) : T + ph * 0.35;
        const dots = [];
        const addDots = (list, sY, yLogS) => { for (const s of list) { if (!s.pts) continue; const st = Math.max(1, Math.floor(s.pts.length / 400)); for (let i = 0; i < s.pts.length; i += st) { const p = s.pts[i]; if (!isFinite(p[0]) || !isFinite(p[1]) || (yLogS && !(p[1] > 0)) || p[0] < x0 || p[0] > x1) continue; dots.push(sx(p[0]), sY(p[1])); } } };
        addDots(vis, sy, ly); if (D) addDots(this.visible(D.series), syD, false);
        let best = null;
        for (const side of ['right', 'left']) for (const vert of ['above', 'below', 'top', 'foot']) {
          let x = side === 'right' ? px + 12 : px - 12 - tw, cost = 0;
          let y = vert === 'above' ? py - 12 - th : vert === 'below' ? py + 12 : vert === 'top' ? T + 4 : T + ph - th - 4;
          cost += Math.abs(y + th / 2 - py) / 1000;
          if (x < 2 || x + tw > w - 2) { cost += 500; x = Math.max(2, Math.min(w - 2 - tw, x)); }
          if (y < T + 2 || y + th > bottom - 2) { cost += 40; y = Math.max(T + 2, Math.min(bottom - 2 - th, y)); }
          if (x < px + 4 && x + tw > px - 4) cost += 200;                       // pushed over the cursor line
          for (let i = 0; i < dots.length; i += 2) if (dots[i] >= x - 3 && dots[i] <= x + tw + 3 && dots[i + 1] >= y - 3 && dots[i + 1] <= y + th + 3) cost += 1;
          for (const t of tags) if (t.x0 < x + tw && x < t.x1 && t.y0 < y + th && y < t.y1) cost += 1000;
          if (!best || cost < best.cost) best = { cost: cost, x: x, y: y, side: side, vert: vert };
        }
        this.tip.style.left = Math.round(best.x) + 'px';
        this.tip.style.top = Math.round(this.canvas.offsetTop + best.y) + 'px';
        this.tip.setAttribute('data-side', best.side); this.tip.setAttribute('data-vert', best.vert);
        this.tellCursor({ x: xv, xText: xText, xHead: head, rows: out });
      } else { this.tip.hidden = true; if (this.lastCursor && !this.hover) this.tellCursor(null); }
    }
  }
  BL.Chart = Chart;
  BL.chartTicks = { nice: niceTicks, log: logTicks, format: tickFormat, valueAt: valueAt, axisText: axisText, axisTitle: axisTitle, tickText: tickText, lineForms: lineForms };

  // ---------- the simulation runner ----------
  // Histories are run on worker threads where the browser allows it, and the tallies are added into the world on
  // this thread. A few histories a frame are also run here with tracks drawn, so there is always something to see.
  const WORKER_MAIN = `
    var B = self.BeamEngine, W = null, job = 0, beams = null, running = false, chunk = 400, last = 0, every = 200;
    function step() {
      if (!running) return;
      var t0 = performance.now();
      do { B.run(W, beams, chunk); } while (performance.now() - t0 < 40);
      if (performance.now() - last > every) {
        // close the open batch first, so only whole batches of B.BATCH histories travel: a partial batch added on the
        // page would be closed there as one batch of the page's own and inflate the stated uncertainty
        if (W.bCount) B.run(W, beams, B.BATCH - W.bCount);
        var t = B.takeTallies(W), list = [];
        for (var k in t) if (t[k] && t[k].buffer) list.push(t[k].buffer);
        self.postMessage({ job: job, t: t }, list);
        B.resetTallies(W); last = performance.now();
      }
      setTimeout(step, 0);
    }
    self.onmessage = function (ev) {
      var m = ev.data;
      if (m.stop) { running = false; return; }
      W = B.createWorld(m.nx, m.ny, m.h, m.opts);
      W.mat.set(m.mat); W.bz.set(m.bz); W.reg.set(m.reg);
      for (var k in m.props) W[k] = m.props[k];
      beams = m.beams; job = m.job; every = m.every; chunk = m.chunk;
      B.seed(m.seed); running = true; last = performance.now();
      setTimeout(step, 0);
    };`;
  const PROPS = ['pt', 'ecut', 'thMax', 'mirrorY', 'fluReg', 'specMax', 'cspecMax', 'cspecU', 'colW'];
  const sim = BL.sim = { workers: null, ok: null, job: 0, cur: null, threads: 0 };
  function makeWorkers() {
    if (sim.ok !== null) return;
    sim.ok = false;
    try {
      const src = document.getElementById('src-engine').textContent + WORKER_MAIN;
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      const n = Math.max(1, Math.min(10, (navigator.hardwareConcurrency || 4) - 1));
      sim.workers = [];
      for (let i = 0; i < n; i++) {
        const w = new Worker(url);
        w.onmessage = ev => { const c = sim.cur; if (c && ev.data.job === sim.job) { B.addTallies(c.W, ev.data.t); c.dirty = true; sim.ok = true; } };
        w.onerror = () => { sim.failed = true; };
        sim.workers.push(w);
      }
      sim.ok = true; sim.threads = n;
    } catch (e) { sim.workers = null; sim.ok = false; }
  }
  // job: { W, beams, target, trace(q, x0, y0, x1, y1) | null, onTick(done), slow: bool }
  sim.start = function (job) {
    sim.stop();
    makeWorkers();
    sim.job++;
    const c = sim.cur = Object.assign({ dirty: true, t0: performance.now(), n0: job.W.nPrim }, job);
    const W = c.W, cells = W.nx * W.ny;
    if (sim.ok && sim.workers && !sim.failed && !c.mainOnly) {
      const props = {};
      for (const k of PROPS) props[k] = W[k];
      sim.workers.forEach((w, i) => w.postMessage({ job: sim.job, nx: W.nx, ny: W.ny, h: W.h, opts: { kerma: !!W.kerma, plane: !!W.colN },
        mat: W.mat, bz: W.bz, reg: W.reg, props: props, beams: c.beams, seed: ((Math.random() * 1e9) | 0) + i * 7919,
        every: Math.max(180, Math.min(900, cells / 150)), chunk: c.chunk || 300 }));
      c.threaded = true;
    }
    return c;
  };
  sim.stop = function () {
    if (sim.cur && sim.cur.threaded && sim.workers) for (const w of sim.workers) w.postMessage({ stop: true });
    sim.job++;                                             // late messages from the old job are ignored
    sim.cur = null;
  };
  // Called once a frame by whoever owns the job. Returns true while the job is still running.
  sim.frame = function () {
    const c = sim.cur;
    if (!c) return false;
    const W = c.W, t0 = performance.now(), budget = c.threaded ? 4 : 13;
    W.trace = c.trace || null;
    let n = 0;
    do { B.run(W, c.beams, 2); n += 2; } while (performance.now() - t0 < budget && (c.trace ? n < 40 : true) && W.nPrim < c.target);
    W.trace = null;
    if (!c.trace && !c.threaded) { while (performance.now() - t0 < budget && W.nPrim < c.target) B.run(W, c.beams, 50); }
    c.dirty = true;
    if (W.nPrim >= c.target) { const done = c.onDone; sim.stop(); if (done) done(W); return false; }
    return true;
  };
  sim.rate = function () { const c = sim.cur; if (!c) return 0; const dt = (performance.now() - c.t0) / 1000; return dt > 0.2 ? (c.W.nPrim - c.n0) / dt : 0; };
})();
