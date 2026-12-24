// The kit contracts of v4 (package b0-kit): the protected markup, the key registry and the layers, the simulator page
// (wb.primary, wb.busy, wb.setup, wb.trace, html data-page, the bl:workbench event), the toolbar rule around the bench, tabs and
// their panels, number boxes out of range, the sheet, ui.reading's names, ui.px, the tiers and no live region of the kit's own.
//   node tools/t_v4_kit.mjs            (about 40 s; the real-browser part is skipped with a note when there is no Edge or Chrome)
// Expected output: one line per failed check, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1).
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { lab, src } from './files.mjs';

let n = 0, bad = 0;
const ok = (c, msg, extra) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (extra !== undefined ? '   ' + extra : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const QUICK = ['home', 'tank', 'beams', 'bench', 'chamber', 'linac', 'tps', 'mu', 'small', 'kv', 'qa', 'about'];

// ------------------------------------------------------------------ the real browser first (dom.mjs replaces globals it needs)
let realBrowser = null;
try { const b = await import('./browser.mjs'); if (b.findBrowser()) realBrowser = b; } catch (e) { /* no browser module */ }
const page = join(lab, 'beamline-lab.html');
if (!realBrowser || !existsSync(page)) console.log('note: no Edge or Chrome (or no built page), so the checks in a real browser are skipped');
else {
  const s = await realBrowser.launch({ width: 1440, height: 900, dpr: 1 });
  // a real key press (so :focus-visible and the page's own handlers see it as a person's)
  const press = async (k, mods = 0) => {
    const named = { Tab: [9, 'Tab'], Enter: [13, 'Enter'], Escape: [27, 'Escape'], ArrowDown: [40, 'ArrowDown'], ArrowUp: [38, 'ArrowUp'] };
    const nm = named[k], vk = nm ? nm[0] : k.toUpperCase().charCodeAt(0), code = nm ? nm[1] : 'Key' + k.toUpperCase();
    const text = k.length === 1 && !(mods & 2) ? k : (k === 'Enter' && !(mods & 2) ? '\r' : undefined);
    await s.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: k, code: code, windowsVirtualKeyCode: vk, modifiers: mods, text: text });
    await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: code, windowsVirtualKeyCode: vk, modifiers: mods });
    await s.wait(150);
  };
  const lum = c2 => { const m2 = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(c2 || ''); if (!m2) return null; const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(+m2[1]) + 0.7152 * f(+m2[2]) + 0.0722 * f(+m2[3]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return x === null || y === null ? 0 : (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  try {
    await s.open(page, 'tank'); await s.waitFor('!!document.querySelector("#tank-run")', 20000); await s.wait(300);
    const errs0 = s.errors().length;
    // tiers, px, reduced, onMotion
    const t = JSON.parse(await s.eval(`JSON.stringify({ tier: BL.ui.tier(), attr: document.getElementById('view').getAttribute('data-tier'), w: document.getElementById('view').clientWidth })`));
    ok(t.attr === t.tier && t.tier === (t.w < 600 ? 'compact' : t.w < 900 ? 'medium' : t.w < 1280 ? 'expanded' : t.w < 1700 ? 'wide' : 'ultra'), '#view carries data-tier from its width', JSON.stringify(t));
    const m = JSON.parse(await s.eval(`(async () => { const html = document.documentElement, was = html.getAttribute('data-motion'), wt = html.getAttribute('data-text'); let heard = null; const off = BL.ui.onMotion(p => { heard = p; });
      html.setAttribute('data-text', '150'); const px = BL.ui.px(10); if (wt === null) html.removeAttribute('data-text'); else html.setAttribute('data-text', wt);
      html.setAttribute('data-motion', 'reduce'); await new Promise(r => setTimeout(r, 50)); const red = BL.ui.reduced(), h1 = heard;
      html.setAttribute('data-motion', was || 'system'); await new Promise(r => setTimeout(r, 50)); off();
      return JSON.stringify({ px: px, red: red, heard: h1 }); })()`));
    ok(m.px === 15, 'BL.ui.px(10) is 15 at data-text 150', m.px);
    ok(m.red === true && m.heard === true, 'reduced() is true and onMotion hears it when data-motion becomes reduce', JSON.stringify(m));
    // the number box out of range: 999 cm in the field size
    const nb = JSON.parse(await s.eval(`(async () => { const said = []; const a0 = BL.ui.announce; BL.ui.announce = (x, o) => { said.push(String(x)); return a0(x, o); };
      const i = document.getElementById('tank-fx'); i.focus(); i.value = '999'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise(r => setTimeout(r, 100)); const m = document.getElementById('tank-fx-msg'), r1 = { v: i.value, inv: i.getAttribute('aria-invalid'), msg: m && !m.hidden ? m.textContent : null, desc: i.getAttribute('aria-describedby'), said: said.filter(x => /takes a value/.test(x)).length };
      const r = m.getBoundingClientRect(); r1.shown = r.height > 0 && r.width > 0;
      i.value = '10'; i.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 50));
      r1.after = { inv: i.getAttribute('aria-invalid'), hidden: m.hidden, said: said.filter(x => /takes a value/.test(x)).length }; BL.ui.announce = a0; return JSON.stringify(r1); })()`));
    ok(nb.v === '40.0' && nb.inv === 'true' && /from 0\.5 to 40(\.0)? cm/.test(nb.msg || '') && nb.shown && /tank-fx-msg/.test(nb.desc || '') && nb.said === 1, '999 in the field-size box: set to 40, the range message shows and is said once, aria-invalid', JSON.stringify(nb));
    ok(nb.after.inv === null && nb.after.hidden === true && nb.after.said === 1, 'an entry in range clears the message and aria-invalid', JSON.stringify(nb.after));
    // the range message follows the value: the same value written back keeps it, another value set by code clears it
    const rk = JSON.parse(await s.eval(`(async () => { const i = document.getElementById('tank-fx'), f = document.getElementById('tank-fx-field'), m = document.getElementById('tank-fx-msg'), st = () => ({ inv: i.getAttribute('aria-invalid'), hidden: m.hidden, v: i.value });
      i.value = '999'; i.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 50)); const a = st();
      f.set(f.value); const b = st(); f.set(10); const c = st(); return JSON.stringify({ a, b, c }); })()`));
    ok(rk.a.inv === 'true' && !rk.a.hidden && rk.b.inv === 'true' && !rk.b.hidden && rk.c.inv === null && rk.c.hidden && /^10/.test(rk.c.v), 'the range message stays when the page writes the same value back, and goes when code sets another value (aria-invalid too)', JSON.stringify(rk));
    // Ctrl Enter with a value typed but not entered: the box is committed (its change event) before the main button is pressed
    await s.eval(`(() => { const i = document.getElementById('tank-fx'); window.__ce = []; i.addEventListener('change', () => window.__ce.push('change ' + i.value), { once: true });
      document.addEventListener('click', ev => { const b = ev.target && ev.target.closest ? ev.target.closest('button') : null; if (b) window.__ce.push('click ' + b.id + ' ' + i.value); }, { capture: true, once: true });
      i.focus(); i.select(); return true; })()`);
    await s.send('Input.insertText', { text: '17' }); await s.wait(100);
    await press('Enter', 2); await s.wait(300);
    const ce = JSON.parse(await s.eval(`JSON.stringify({ log: window.__ce, primary: (BL.ui.workbenchNow() && BL.ui.workbenchNow().primary() || {}).id || null, focus: document.activeElement && document.activeElement.id })`));
    ok(ce.log.length === 2 && /^change 17(\.0)?$/.test(ce.log[0]) && ce.log[1].indexOf('click ' + ce.primary + ' 17') === 0 && ce.focus === 'tank-fx', 'Ctrl Enter after typing 17 in the field size (no Enter or Tab): the box is committed at 17 before the main button is pressed, and keeps the focus', JSON.stringify(ce));
    // target sizes
    const sz = JSON.parse(await s.eval(`JSON.stringify(['button.ui-help', 'input.ui-range', 'a.ui-notice-more'].map(q => { const e = Array.from(document.querySelectorAll(q)).find(x => x.getClientRects().length); if (!e) return [q, null]; const r = e.getBoundingClientRect(); return [q, Math.round(r.width), Math.round(r.height)]; }))`));
    ok(sz.every(x => x[1] === null || (x[1] >= 24 && x[2] >= 24)) && sz.some(x => x[1] !== null), 'small targets are at least 24 x 24', JSON.stringify(sz));
    // the selected tool in the bench toolbar, dark and light; the menu on the stage, Escape and the bench
    for (const theme of ['dark', 'light']) {
      await s.setTheme(theme);
      await s.eval(`location.hash = 'bench'`); await s.waitFor('!!document.getElementById("bench-run")', 20000); await s.wait(400);
      const c = JSON.parse(await s.eval(`(() => { const tb = BL.ui.workbenchNow().wb.toolbar, b = Array.from(tb.querySelectorAll('.btn.quiet[aria-pressed]')).find(x => x.getClientRects().length);
        if (!b) return JSON.stringify({ none: true }); const was = b.getAttribute('aria-pressed'); b.setAttribute('aria-pressed', 'true');
        const probe = (v, p) => { const d = document.createElement('div'); d.style[p] = 'var(' + v + ')'; tb.appendChild(d); const r = getComputedStyle(d)[p]; d.remove(); return r; };
        const cs = getComputedStyle(b), out = { bg: cs.backgroundColor, fg: cs.color, sh: cs.boxShadow, tint: probe('--screen-tint', 'backgroundColor'), acc2: probe('--screen-accent-2', 'color'), acc: probe('--screen-accent', 'color'), lamp: probe('--lamp', 'color'), id: b.id };
        b.setAttribute('aria-pressed', was); return JSON.stringify(out); })()`));
      ok(!c.none && c.bg === c.tint && c.fg === c.acc2 && c.sh.indexOf(c.acc) >= 0 && c.fg !== c.lamp && c.sh.indexOf(c.lamp) < 0, theme + ': a pressed quiet tool in the bench toolbar is the stage accent on the tint with an accent edge, not the lamp', JSON.stringify(c));
      const k = JSON.parse(await s.eval(`(async () => { const more = document.getElementById('bench-more'); if (!more || more.hidden) return JSON.stringify({ none: true });
        more.click(); await new Promise(r => setTimeout(r, 100)); const menu = document.getElementById(more.getAttribute('aria-controls') || '-');
        const out = { after: !!menu && more.nextElementSibling === menu, fixed: menu && getComputedStyle(menu).position, casework: menu && menu.classList.contains('casework'), focusIn: !!menu && menu.contains(document.activeElement) };
        const it = menu && menu.querySelector('.ui-menu-item'), cs = it && getComputedStyle(it), mcs = menu && getComputedStyle(menu); out.fg = cs && cs.color; out.bg = mcs && mcs.backgroundColor;
        const pr = (v, p) => { const d = document.createElement('div'); d.style[p] = 'var(' + v + ')'; document.body.appendChild(d); const r = getComputedStyle(d)[p]; d.remove(); return r; }; out.raised = pr('--raised', 'backgroundColor'); out.ink = pr('--ink', 'color');
        document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await new Promise(r => setTimeout(r, 300));
        out.closed = !document.getElementById(menu ? menu.id : '-') && more.getAttribute('aria-expanded') === 'false' && !more.hasAttribute('aria-controls'); out.back = document.activeElement === more; return JSON.stringify(out); })()`));
      ok(!k.none && k.after && k.fixed === 'fixed' && k.casework && k.focusIn, theme + ': the bench More menu opens right after its button, fixed, as casework, with the focus in it', JSON.stringify(k));
      ok(!k.none && k.bg === k.raised && k.fg === k.ink, theme + ': the menu on the stage is casework: --raised behind --ink, not the stage colours', JSON.stringify(k));
      ok(!k.none && ratio(k.fg, k.bg) >= 4.5, theme + ': menu text on the stage is at least 4.5:1', k.fg + ' on ' + k.bg + ' = ' + ratio(k.fg, k.bg).toFixed(2));
      ok(!k.none && k.closed && k.back, theme + ': one Escape closes it and the focus goes back to More', JSON.stringify(k));
      const g = JSON.parse(await s.eval(`(() => { const b = document.querySelector('#bench-scale [aria-checked="true"]'); if (!b) return JSON.stringify({ none: true });
        const d = document.createElement('div'); d.style.color = 'var(--lamp)'; b.parentNode.appendChild(d); const lamp = getComputedStyle(d).color; d.style.color = 'var(--screen-accent)'; const acc = getComputedStyle(d).color; d.remove();
        return JSON.stringify({ sh: getComputedStyle(b).boxShadow, lamp: lamp, acc: acc }); })()`));
      ok(!g.none && g.sh.indexOf(g.acc) >= 0 && g.sh.indexOf(g.lamp) < 0, theme + ': the chosen scale (#bench-scale) on the stage carries the accent edge, not the lamp', JSON.stringify(g));
    }
    await s.setTheme('dark');
    // the bench canvas keeps its aspect: backing store and box agree within one device pixel (the cap lives in measure())
    const asp = JSON.parse(await s.eval(`(() => { const c = document.getElementById('bench-canvas') || document.querySelector('#bench canvas'); return JSON.stringify({ w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight, dpr: devicePixelRatio }); })()`));
    ok(Math.abs(asp.h - asp.w * asp.ch / asp.cw) <= Math.max(1, asp.dpr) + 0.5, 'the bench canvas: height / width of the bitmap equals that of its box within one device pixel', JSON.stringify(asp));
    // the skip links of a simulator page
    const sk = JSON.parse(await s.eval(`(async () => { const a = document.getElementById('skip-stage'), out = { shown: !!a && getComputedStyle(a).display !== 'none', texts: ['skip-stage', 'skip-tiles', 'skip-rail'].map(i => { const e = document.getElementById(i); return e ? e.textContent : null; }) };
      if (a) { a.click(); await new Promise(r => setTimeout(r, 100)); const W = BL.ui.workbenchNow().wb; out.stage = document.activeElement === W.stageEl; }
      location.hash = 'home'; await new Promise(r => setTimeout(r, 1500)); out.homeHidden = !!a && getComputedStyle(a).display === 'none'; return JSON.stringify(out); })()`));
    ok(sk.shown && sk.stage && sk.texts.join('|') === 'Skip to the stage|Skip to the read-outs|Skip to set up', 'on the bench "Skip to the stage", "to the read-outs" and "to set up" follow the first skip link; the first moves the focus to the stage', JSON.stringify(sk));
    ok(sk.homeHidden, 'away from a simulator those skip links are not shown');
    // the 12 quick routes, menus closed: references, tabs, heading levels, radio groups, pictures, live regions
    const sums = { refs: 0, tabs: 0, skips: 0, radios: 0, canv: 0, live: 0, notes: [], radioIds: [] };
    for (const r of QUICK) {
      await s.eval(`location.hash = ${JSON.stringify(r)}`); await s.wait(900);
      const q = JSON.parse(await s.eval(`(() => { const v = document.getElementById('view'), out = { refs: [], tabs: 0, skips: [], radios: 0, canv: [], live: [] };
        const shown = e => !e.closest('[hidden], [aria-hidden="true"]') && e.getClientRects().length > 0;
        for (const e of document.querySelectorAll('[aria-controls], [aria-labelledby], [aria-describedby]')) for (const a of ['aria-controls', 'aria-labelledby', 'aria-describedby']) for (const id of (e.getAttribute(a) || '').split(/\\s+/).filter(Boolean)) if (!document.getElementById(id)) out.refs.push(a + ' ' + id);
        out.tabIds = []; for (const t of document.querySelectorAll('.ui-tabs [role="tab"]')) { const p = document.getElementById(t.getAttribute('aria-controls') || '-'); if (!p) { out.tabs++; out.tabIds.push(t.id); } }
        let prev = 0; for (const x of Array.from(v.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]')).filter(shown)) { const lv = x.getAttribute('aria-level') ? +x.getAttribute('aria-level') : /^H\\d$/.test(x.tagName) ? +x.tagName[1] : 2; if (prev && lv > prev + 1 && /ui-group-title|ui-panel-title|wb-about-title|ms-title/.test(x.className)) out.skips.push(x.className + ' ' + prev + '>' + lv); prev = lv; }
        for (const g of v.querySelectorAll('[role="radiogroup"]')) { const nm = g.getAttribute('aria-label') || (g.getAttribute('aria-labelledby') || '').split(/\\s+/).map(i => { const e = document.getElementById(i); return e ? e.textContent : ''; }).join(' '); if (!nm.trim()) out.radios++; }
        for (const c of v.querySelectorAll('canvas.ui-stage-canvas')) { if (c.getAttribute('tabindex') !== '0' || !(c.getAttribute('aria-label') || c.getAttribute('aria-labelledby'))) out.canv.push(c.id + ' no stop or name');
          const st = (c.getAttribute('aria-describedby') || '').split(/\\s+/).map(i => document.getElementById(i)).find(e => e && e.classList.contains('ui-stage-state')); if (!st || !st.textContent.trim()) out.canv.push(c.id + ' no state sentence'); }
        for (const e of document.querySelectorAll('.ui-pop[role], .ui-pop[aria-live], .ui-predict-out[role], .ui-predict-out[aria-live], .ms-dock [aria-live], .ms-dock [role="status"], [data-announcer]')) out.live.push(e.className || e.id);
        return JSON.stringify(out); })()`));
      // under load a route can still be drawing its radio groups at 900 ms: look again once before counting one without a
      // name, and name each that stays unnamed
      if (q.radios) {
        await s.wait(1500);
        const ids = JSON.parse(await s.eval(`JSON.stringify(Array.from(document.getElementById('view').querySelectorAll('[role="radiogroup"]')).filter(g => !(g.getAttribute('aria-label') || (g.getAttribute('aria-labelledby') || '').split(/\\s+/).map(i => { const e = document.getElementById(i); return e ? e.textContent : ''; }).join(' ')).trim()).map(g => g.id || g.className || '(no id)'))`));
        if (!ids.length) console.log('note: on ' + r + ' a radio group had its name only after 900 ms');
        q.radios = ids.length; sums.radioIds.push(...ids.map(i => r + ' ' + i));
      }
      if (q.tabs) sums.notes.push(r + ' tabs: ' + q.tabIds.join(' '));
      sums.refs += q.refs.length; sums.tabs += q.tabs; sums.skips += q.skips.length; sums.radios += q.radios; sums.canv += q.canv.length; sums.live += q.live.length;
      if (q.refs.length || q.tabs || q.skips.length || q.radios || q.canv.length || q.live.length) sums.notes.push(r + ': ' + JSON.stringify({ refs: q.refs.slice(0, 3), tabs: q.tabs, skips: q.skips.slice(0, 2), radios: q.radios, canv: q.canv.slice(0, 2), live: q.live.slice(0, 2) }));
    }
    ok(sums.refs === 0, 'twelve quick routes, menus closed: no aria-controls, -labelledby or -describedby names a missing id', sums.refs + ' ' + sums.notes.join(' | '));
    ok(sums.tabs === 0, 'twelve quick routes: no kit tab (BL.ui.tabs) without its panel', sums.tabs + ' ' + sums.notes.join(' | '));
    ok(sums.skips === 0, 'twelve quick routes: no group, panel or about heading skips a level', sums.skips);
    ok(sums.radios === 0, 'twelve quick routes: every radio group has a name', sums.radios + ' ' + sums.radioIds.join(', '));
    ok(sums.canv === 0, 'twelve quick routes: every stage picture is a Tab stop with a name and a state sentence', sums.canv + ' ' + sums.notes.filter(x => /canv/.test(x)).join(' | ').slice(0, 400));
    ok(sums.live === 0, 'twelve quick routes: the kit makes no live region but #announcer', sums.live);
    // the drawer gives the focus back to the opener it was given (900 px wide: the sidebar is a drawer)
    await s.eval(`location.hash = 'tank'`); await s.wait(600);
    const dr = JSON.parse(await s.eval(`(async () => { const o = document.getElementById('tank-run'); if (!window.matchMedia('(max-width: 1023.98px)').matches) return JSON.stringify({ wide: true });
      BL.ui.drawer.open(o); await new Promise(r => setTimeout(r, 100)); const open = BL.ui.drawer.isOpen(); BL.ui.drawer.close(); await new Promise(r => setTimeout(r, 100));
      return JSON.stringify({ open: open, back: document.activeElement === o }); })()`));
    if (dr.wide) { await s.eval(`void 0`); }
    ok(dr.wide || (dr.open && dr.back), 'drawer.open(opener): the focus goes back to that opener (not the menu button)', JSON.stringify(dr));
    // the sheet: focus to its heading, the page stays usable, Escape closes it and gives the focus back, --sheet-h
    const sh = JSON.parse(await s.eval(`(async () => { const o = document.getElementById('tank-run'); o.focus(); const S = BL.ui.sheet({ id: 'kt-sheet', title: 'Test sheet', body: document.createTextNode('Body') });
      S.open(o); await new Promise(r => setTimeout(r, 100)); const h = getComputedStyle(document.documentElement).getPropertyValue('--sheet-h').trim(), f = document.activeElement && document.activeElement.id;
      const pv = S.el.previousElementSibling, next = pv && pv.classList.contains('wb-toolbar') ? 'toolbar' : pv && pv.id, role = S.el.getAttribute('role'), z = getComputedStyle(S.el).zIndex, radius = getComputedStyle(S.el).borderTopLeftRadius;
      const inert = !!document.getElementById('shell') && document.getElementById('shell').hasAttribute('inert');
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await new Promise(r => setTimeout(r, 300));
      return JSON.stringify({ h: h, f: f, inert: inert, next: next, role: role, z: z, radius: radius, closed: !S.isOpen() && S.el.hidden, back: document.activeElement === o, h0: getComputedStyle(document.documentElement).getPropertyValue('--sheet-h').trim() }); })()`));
    ok(sh.f === 'kt-sheet-title' && /^[1-9]\d*px$/.test(sh.h) && !sh.inert, 'sheet: the focus goes to its heading, --sheet-h is its height, the page behind is not made inert', JSON.stringify(sh));
    ok(sh.closed && sh.back && sh.h0 === '0px', 'sheet: Escape closes it, the focus goes back and --sheet-h is 0px', JSON.stringify(sh));
    ok(sh.next === 'toolbar' && sh.role === 'region' && sh.z === '62' && sh.radius !== '0px', 'sheet: it sits right after its opener\'s toolbar, is a labelled region, on the --z-sheet step with rounded corners', JSON.stringify(sh));
    // the sidebar: with nothing stored the attribute is not forced to "open" (auto is the default)
    const sd = JSON.parse(await s.eval(`JSON.stringify({ stored: BL.store.get('side', null), attr: document.documentElement.getAttribute('data-side') })`));
    ok(sd.stored !== null || sd.attr !== 'open', 'nothing stored: html data-side is not forced to "open" (auto is the default)', JSON.stringify(sd));
    // bl:workbench names the primary once the page has mounted it, and the last one on leaving; the section is the id
    await s.eval(`window.__kev = []; document.addEventListener('bl:workbench', e => window.__kev.push({ id: e.detail.id, wb: e.detail.wb, p: e.detail.primary ? e.detail.primary.id : null, busy: e.detail.busy, leaving: !!e.detail.leaving }))`);
    for (const r of ['bench', 'tank', 'tps', 'home']) { await s.eval(`location.hash = ${JSON.stringify(r)}`); await s.wait(1200); }
    const ev = JSON.parse(await s.eval(`JSON.stringify(window.__kev)`));
    const first = id => ev.find(e => e.id === id && !e.leaving), left = id => ev.find(e => e.id === id && e.leaving);
    ok(first('bench') && first('bench').p === 'bench-run' && first('tank') && first('tank').p === 'tank-run', 'bl:workbench at build names the Run button on the bench and the tank', JSON.stringify(ev));
    ok(left('bench') && left('bench').p === 'bench-run' && left('tank') && left('tank').p === 'tank-run', 'bl:workbench on leaving names the last primary', JSON.stringify(ev));
    ok(first('tps') && first('tps').wb === 'tpsw' && first('tps').p === 'tps-calc', 'on the planning system the event names the section (tps), the workbench (tpsw) and Calculate', JSON.stringify(first('tps')));
    // the tank: the chart menu in light is casework with a visible ring; the skip link to the read-outs follows the strip
    await s.setTheme('light'); await s.eval(`location.hash = 'tank'`); await s.waitFor('!!document.getElementById("tank-run")', 20000); await s.wait(800);
    const st = JSON.parse(await s.eval(`(() => { const a = document.getElementById('skip-tiles'), t = BL.ui.workbenchNow().wb.tiles; return JSON.stringify({ hidden: a.hidden, shown: getComputedStyle(a).display !== 'none', full: !!t.firstElementChild }); })()`));
    ok(st.full ? !st.hidden : st.hidden, '"Skip to the read-outs" is offered only while the strip holds read-outs', JSON.stringify(st));
    await s.eval(`(() => { const b = document.querySelector('#tank .wb-stage .chart button[aria-haspopup="menu"]'); b.scrollIntoView({ block: 'center' }); b.focus(); })()`);
    await press('Enter'); await s.wait(200); await press('ArrowDown');
    const cm = JSON.parse(await s.eval(`(() => { const a = document.activeElement, m = a.closest('.chart-menu'); if (!m) return JSON.stringify({ none: a.outerHTML.slice(0, 80) });
      const pr = (v, p) => { const d = document.createElement('div'); d.style[p] = 'var(' + v + ')'; m.appendChild(d); const r = getComputedStyle(d)[p]; d.remove(); return r; };
      const cs = getComputedStyle(a), ms = getComputedStyle(m); return JSON.stringify({ bg: ms.backgroundColor, fg: cs.color, ibg: cs.backgroundColor, ring: cs.outlineStyle + ' ' + cs.outlineColor, rc: cs.outlineColor, raised: pr('--raised', 'backgroundColor'), ink: pr('--ink', 'color') }); })()`));
    ok(!cm.none && cm.bg === cm.raised && cm.fg === cm.ink && ratio(cm.fg, cm.ibg) >= 4.5, 'light: the chart menu on the tank stage is casework (--raised, --ink), text at least 4.5:1', JSON.stringify(cm));
    ok(!cm.none && /solid/.test(cm.ring) && ratio(cm.rc, cm.ibg) >= 3, 'light: its focused item has an outline ring at least 3:1', JSON.stringify(cm) + ' ' + ratio(cm.rc, cm.ibg).toFixed(2));
    await press('Escape');
    // a field on the dark stage reads in both themes: a select of views in the toolbar, a number box with its unit
    for (const theme of ['light', 'dark']) {
      await s.setTheme(theme); await s.wait(250);
      const fd = JSON.parse(await s.eval(`(() => { const ui = BL.ui, bar = document.querySelector('#tank .wb-toolbar'), hold = document.createElement('div'); bar.appendChild(hold);
        const a = ui.select({ id: 'zz-view', ariaLabel: 'View', items: [['a', 'Side view'], ['b', 'Curve']], value: 'a', onChange: () => {} }), b = ui.number({ id: 'zz-num', ariaLabel: 'Depth', value: 10, min: 0, max: 30, unit: 'cm', onChange: () => {} });
        hold.appendChild(a.el || a); hold.appendChild(b.el || b); const g = e => getComputedStyle(e), sel = hold.querySelector('select'), num = hold.querySelector('.ui-num'), box = hold.querySelector('.ui-numbox') || num, unit = hold.querySelector('.ui-unit');
        const r = { sel: [g(sel).color, g(sel).backgroundColor, g(sel).borderTopColor], num: [g(num).color, g(box).backgroundColor, g(box).borderTopColor], unit: unit ? g(unit).color : '', bar: g(bar).backgroundColor, stage: g(bar.closest('.screen')).backgroundColor }; hold.remove(); return JSON.stringify(r); })()`));
      const on = lum(fd.bar) === null || /, 0\)$/.test(fd.bar) ? fd.stage : fd.bar;
      ok(ratio(fd.sel[0], fd.sel[1]) >= 4.5 && ratio(fd.num[0], fd.num[1]) >= 4.5 && (!fd.unit || ratio(fd.unit, fd.num[1]) >= 4.5) && ratio(fd.sel[2], on) >= 3 && ratio(fd.num[2], on) >= 3, theme + ': a select and a number box on the stage read at 4.5:1 or better, their edge at 3:1', JSON.stringify(fd));
    }
    // a character key inside an open menu does nothing; the menu closes when the focus leaves it; keys1 off silences r
    await s.eval(`location.hash = 'tank'`); await s.wait(900);
    await s.eval(`document.getElementById('tank-more').focus()`); await press('Enter'); await s.wait(200);
    const r0 = JSON.parse(await s.eval(`JSON.stringify({ inMenu: !!document.activeElement.closest('.ui-menu') })`));
    await press('r');
    const r1 = JSON.parse(await s.eval(`(() => { const m = document.querySelector('#tank .ui-menu'); return JSON.stringify({ inMenu: !!document.activeElement.closest('.ui-menu'), open: !!m, exp: document.getElementById('tank-more').getAttribute('aria-expanded') }); })()`));
    ok(r0.inMenu && r1.inMenu && r1.open && r1.exp === 'true', 'r inside the open More menu does nothing: the focus stays in the menu', JSON.stringify([r0, r1]));
    await s.eval(`document.getElementById('tank-run').focus()`); await s.wait(300);
    const r2 = JSON.parse(await s.eval(`JSON.stringify({ open: !!document.querySelector('#tank .ui-menu:not([data-state="exit"])'), exp: document.getElementById('tank-more').getAttribute('aria-expanded'), layers: BL.ui.layers.list().length })`));
    ok(!r2.open && r2.exp === 'false' && r2.layers === 0, 'the menu closes when the focus moves outside it, and leaves no layer behind', JSON.stringify(r2));
    const k1 = JSON.parse(await s.eval(`(async () => { const was = BL.store.get('keys1', true); BL.store.set('keys1', false); const a = document.getElementById('tank-run'); a.focus();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true, cancelable: true })); const off = document.activeElement === a && BL.ui.keys.single() === false;
      BL.store.set('keys1', true); a.focus(); a.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true, cancelable: true })); const on = document.activeElement !== a;
      BL.store.set('keys1', was); return JSON.stringify({ off: off, on: on }); })()`));
    ok(k1.off && k1.on, 'single keys sit behind keys1: with it off r does nothing, with it on r moves to a region', JSON.stringify(k1));
    // words beside icons: the tank toolbar stays one row and More keeps its short name
    const lb = JSON.parse(await s.eval(`(async () => { const html = document.documentElement; html.setAttribute('data-labels', 'on'); await new Promise(r => setTimeout(r, 200));
      const tb = BL.ui.workbenchNow().wb.toolbar, kids = Array.from(tb.children).filter(c => c.getClientRects().length), tops = kids.map(c => Math.round(c.getBoundingClientRect().top + c.getBoundingClientRect().height / 2));
      const more = document.getElementById('tank-more'), out = { rows: new Set(tops.map(t => Math.round(t / 8))).size, spread: Math.max.apply(null, tops) - Math.min.apply(null, tops), h: Math.round(tb.getBoundingClientRect().height), short: more && more.getAttribute('data-short'), after: more && getComputedStyle(more, '::after').content };
      html.removeAttribute('data-labels'); return JSON.stringify(out); })()`));
    ok(lb.spread <= 4 && lb.h < 80 && lb.short === 'More' && /More/.test(lb.after || ''), 'words beside icons: the tank toolbar stays one row and More shows "More"', JSON.stringify(lb));
    // forced colours: the palette box and a focused menu item keep a visible ring
    await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] }); await s.wait(200);
    await s.eval(`document.getElementById('tank-run').focus()`); await press('k', 2); await s.wait(300);
    const fp = JSON.parse(await s.eval(`(() => { const i = document.getElementById('cmdk-input'), w = i && i.closest('.cmdk-search'); return JSON.stringify({ active: document.activeElement === i, ring: w ? getComputedStyle(w).outlineStyle + ' ' + getComputedStyle(w).outlineWidth : null }); })()`));
    await press('Escape'); await s.wait(200);
    await s.eval(`document.getElementById('tank-more').focus()`); await press('Enter'); await s.wait(200); await press('ArrowDown');
    const fm = JSON.parse(await s.eval(`(() => { const a = document.activeElement, cs = getComputedStyle(a); return JSON.stringify({ inMenu: !!a.closest('.ui-menu'), ring: cs.outlineStyle + ' ' + cs.outlineWidth }); })()`));
    await press('Escape');
    await s.send('Emulation.setEmulatedMedia', { features: [] }); await s.wait(100);
    ok(fp.active && /^solid [1-9]/.test(fp.ring || ''), 'forced colours: the palette search box shows an outline ring', JSON.stringify(fp));
    ok(fm.inMenu && /^solid [1-9]/.test(fm.ring), 'forced colours: a focused menu item on the stage shows an outline ring', JSON.stringify(fm));
    // the dock's group titles are siblings: one heading level for all of them
    const gl = JSON.parse(await s.eval(`(() => { const out = []; for (const r of ['tank-rail', 'linac-rail', 'bench-rail']) { const R = document.getElementById(r); if (!R) continue; const hs = Array.from(R.querySelectorAll('h2, h3, h4, [role="heading"]')).filter(x => /^H\\d$/.test(x.tagName) || x.getAttribute('role') === 'heading'); out.push({ r: r, first: hs[0] ? hs[0].tagName + ' ' + hs[0].textContent : null, groups: hs.filter(x => x.classList.contains('ui-group-title')).map(x => x.getAttribute('aria-level') || x.tagName[1]) }); } return JSON.stringify(out); })()`));
    ok(gl.length && gl.every(g => g.first === 'H2 Set up' && g.groups.every(l => l === '3')), 'the dock opens with the heading "Set up" (h2) and its group titles are h3 under it, all at one level', JSON.stringify(gl));
    ok(s.errors().length === errs0 && errs0 === 0, 'no console error in the browser', s.errors().slice(0, 3).join(' | '));
  } catch (e) { ok(false, 'the real-browser part ran to the end', String(e && e.message || e)); }
  finally { await s.close(); }
}

// ------------------------------------------------------------------ the stand-in browser
const { boot } = await import('./dom.mjs');
const app = boot({ mods: 'all', content: 'all', quiet: true });
const BL = app.BL, U = BL.ui, doc = app.document, h = BL.h;
ok(app.errors.length === 0, 'the program loads', app.errors.map(e => e.file + ': ' + (e.error && e.error.message)).join('; '));

// the stage contract: bench.js and labs.js are the stage team's files, as last merged (line ends aside): no other package edits them.
// A new stage merge pins its own files here.
const sha = f => createHash('sha256').update(readFileSync(join(src, f), 'utf8').replace(/\r\n/g, '\n')).digest('hex');
ok(sha('bench.js') === 'c15d42ebc5491b31b1b8e98ed967347cc20194fa5c1b12614bb79001beb7a0c7' && sha('labs.js') === '0bbb6439fc4cd6d417295774dbe19d6c22b15e438746a4584224989aea8d9467', 'bench.js and labs.js are byte for byte the stage files last merged');

// the protected markup, as 3.0.2 made it
const ser = el => { if (el.nodeType === 3) return JSON.stringify(el.textContent); const at = Object.keys(el.attrs || {}).filter(k => k !== 'style').sort().map(k => k + '=' + el.getAttribute(k)).join(','); return '<' + el.localName + (at ? ' ' + at : '') + '>' + Array.from(el.childNodes || []).map(ser).join('') + '</' + el.localName + '>'; };
const snap = {
  button: ser(U.button({ id: 'kb1', label: 'Run', icon: 'play', kind: 'primary' })),
  iconOnly: ser(U.button({ id: 'kb2', icon: 'close', kind: 'quiet', size: 'small', ariaLabel: 'Close' })),
  pressed: ser(U.button({ id: 'kb3', label: 'Grid', kind: 'quiet', pressed: true })),
  icons: ['play', 'pause', 'chevron-left', 'chevron-right', 'close', 'layers', 'step'].map(i => ser(U.icon(i))).join(''),
};
const kb = U.button({ id: 'kb4', label: 'A' }); kb.setPressed(true); kb.setLabel('B'); snap.setters = ser(kb);
const md = U.modal({ id: 'km', title: 'T', body: h('p', { text: 'x' }) });
snap.modal = [md.el.localName, !!md.el.querySelector('.ui-modal-head'), !!md.el.querySelector('.ui-modal-body'), typeof md.open, typeof md.close, 'isOpen' in md].join(',');
const wbx = U.workbench({ id: 'kwb', title: 'X', stageTitle: 'Pic', missions: false });
snap.wbKeys = Object.keys(wbx).join(',');
snap.toolbar = ser(wbx.toolbar);
snap.api = [typeof U.motionPaused, typeof U.onMotion, typeof U.announce, typeof BL.calmL2.tidy, ['--screen', '--lamp'].join('')].join(',');
const WANT = {
  button: '<button class=btn primary,id=kb1,type=button><svg aria-hidden=true,class=ui-icon,data-icon=play,fill=none,focusable=false,height=18,stroke=currentColor,stroke-linecap=round,stroke-linejoin=round,stroke-width=1.8,viewBox=0 0 24 24,width=18><path d=M7.5 5.2v13.6L18.5 12z,fill=currentColor></path></svg><span class=btn-label>"Run"</span></button>',
  iconOnly: '<button aria-label=Close,class=btn quiet small icon-only,id=kb2,title=Close,type=button><svg aria-hidden=true,class=ui-icon,data-icon=close,fill=none,focusable=false,height=16,stroke=currentColor,stroke-linecap=round,stroke-linejoin=round,stroke-width=1.8,viewBox=0 0 24 24,width=16><path d=M6.5 6.5l11 11M17.5 6.5l-11 11></path></svg></button>',
  pressed: '<button aria-pressed=true,class=btn quiet,id=kb3,type=button><span class=btn-label>"Grid"</span></button>',
  setters: '<button aria-pressed=true,class=btn,id=kb4,type=button><span class=btn-label>"B"</span></button>',
  modal: 'dialog,true,true,function,function,true',
  wbKeys: 'root,head,rail,railEl,stage,stageEl,toolbar,tiles,panels,about,aboutEl,chips,setRail,dock,hint,under',
  toolbar: '<div aria-label=Pic tools,class=wb-toolbar,id=kwb-toolbar,role=toolbar><span class=wb-toolbar-label,id=kwb-toolbar-label>"Pic"</span><div class=wb-toolbar-end,id=kwb-toolbar-end><button aria-keyshortcuts=f,aria-label=Full window,aria-pressed=false,class=btn quiet small icon-only,id=kwb-expand,title=Full window (f),type=button><svg aria-hidden=true,class=ui-icon,data-icon=expand,fill=none,focusable=false,height=16,stroke=currentColor,stroke-linecap=round,stroke-linejoin=round,stroke-width=1.8,viewBox=0 0 24 24,width=16><path d=M14 4h6v6M10 20H4v-6></path><path d=M20 4l-6.5 6.5M4 20l6.5-6.5></path></svg></button></div></div>',
  api: 'function,function,function,function,--screen--lamp',
};
for (const k of Object.keys(WANT)) ok(snap[k] === WANT[k], 'protected markup as in 3.0.2: ' + k, snap[k]);
ok(/^(<svg [^>]+>(<(path|rect|circle)[^>]*><\/(path|rect|circle)>)+<\/svg>){7}$/.test(snap.icons) && snap.icons.indexOf('data-icon=chevron-left') > 0 && snap.icons.indexOf('data-icon=step') > 0, 'the seven protected icons draw as before');
ok(['expand', 'collapse', 'pin', 'pinned', 'trace', 'controls', 'results', 'sidebar', 'display', 'learn', 'next', 'home', 'labs'].every(i => U.ICONS.indexOf(i) >= 0), 'the new icons exist');

// keys
{
  const said = [];
  const r1 = U.keys.add({ id: 'kt-a', keys: 'Ctrl+J', run: () => { said.push('a'); } });
  ok(typeof r1 === 'function', 'keys.add returns its remove()');
  ok(U.keys.add({ id: 'kt-b', keys: 'ctrl j', run: () => {} }) === null, 'a second owner of a key is refused');
  ok(U.keys.add({ id: 'kt-c', keys: 'F2', run: () => {} }) === null && U.keys.add({ id: 'kt-d', keys: 'Alt+ArrowLeft', run: () => {} }) === null, 'function keys and Alt with an arrow are refused');
  const list = U.keys.list();
  ok(list.length > 3 && list.every(x => !/(^|\+|\s)F\d+$/i.test(x.keys.join(' ')) && !/alt.*arrow/i.test(x.keys.join(' '))), 'list(): no function key and no Alt with an arrow', list.map(x => x.keys.join('/')).join(' '));
  ok(['kit-search', 'kit-escape', 'kit-primary', 'kit-region'].every(i => list.some(x => x.id === i)), 'the kit registers Ctrl K, Escape, Ctrl Enter and r');
  const ev = (k, init) => app.fire('body', 'keydown', Object.assign({ key: k }, init || {}));
  ev('j', { ctrlKey: true }); ok(said.length === 1, 'a registered key runs');
  const pre = h('button', { id: 'kt-pre' }); doc.body.appendChild(pre); pre.addEventListener('keydown', e => e.preventDefault());
  app.fire('#kt-pre', 'keydown', { key: 'j', ctrlKey: true }); ok(said.length === 1, 'a key press already handled (defaultPrevented) is left alone');
  const r2 = U.keys.add({ id: 'kt-single', keys: 'y', run: () => { said.push('y'); } });
  const inp = h('input', { id: 'kt-inp', type: 'text' }); doc.body.appendChild(inp);
  app.fire('#kt-inp', 'keydown', { key: 'y' }); ok(said.indexOf('y') < 0, 'a single key does nothing while a person types');
  ev('y'); ok(said.indexOf('y') >= 0, 'and works elsewhere');
  r1(); r2(); ev('j', { ctrlKey: true }); ok(said.length === 2, 'remove() takes the key away');
  app.visit('tank');
  const rv = U.keys.add({ id: 'kt-view', keys: 'Ctrl+U', run: () => {} }); U.keys.describe({ id: 'kt-desc', keys: ['Arrow keys'], label: 'Move', where: 'Water tank' });
  ok(typeof rv === 'function' && U.keys.list().some(x => x.id === 'kt-desc' && x.described), 'describe() lists keys handled elsewhere');
  app.visit('beams'); ok(!U.keys.list().some(x => x.id === 'kt-view' || x.id === 'kt-desc'), 'a registration made by a page goes when the page changes');
}

// the simulator page on the water tank and the beams
{
  const heard = []; doc.addEventListener('bl:workbench', e => heard.push(e.detail));
  app.visit('tank'); const I = U.workbenchNow(), wb = I && I.wb;
  ok(!!wb && wb.primary() === app.$('#tank-run'), 'wb.primary() is the tank\'s Run');
  ok(doc.documentElement.getAttribute('data-page') === 'simulator', 'html data-page is simulator on the tank');
  ok(Object.keys(wb).length === 16, 'the workbench object keeps its sixteen keys', Object.keys(wb).length);
  ok(heard.some(d => d.id === 'tank' && d.busy === false && d.primary === app.$('#tank-run')), 'bl:workbench is sent at build, naming the tank\'s Run');
  heard.length = 0; wb.busy(true);
  ok(wb.stageEl.getAttribute('aria-busy') === 'true' && app.$('#tank-run').getAttribute('aria-disabled') === 'true' && heard.some(d => d.busy === true), 'wb.busy(true): aria-busy on the stage, aria-disabled on the primary, the event says busy');
  wb.busy(true, { stop: true }); ok(!app.$('#tank-run').hasAttribute('aria-disabled'), 'wb.busy(true, { stop: true }) leaves the primary live');
  wb.busy(false); ok(!wb.stageEl.hasAttribute('aria-busy') && !app.$('#tank-run').hasAttribute('aria-disabled') && heard[heard.length - 1].busy === false, 'wb.busy(false) clears both');
  let applied = null; ok(wb.setup('x1', a => { applied = a; }) === true && applied === 'x1' && wb.setups().slice(-1)[0].arg === 'x1', 'wb.setup records and applies its argument');
  const tr = { step: 'one' }; wb.trace(tr); ok(wb.traces().slice(-1)[0] === tr, 'wb.trace records its argument');
  heard.length = 0; app.visit('beams');
  ok(heard.some(d => d.id === 'tank' && d.leaving === true), 'bl:workbench says the tank is left');
  ok(doc.documentElement.getAttribute('data-page') === 'simulator' && U.workbenchNow() && U.workbenchNow().id === 'beams', 'html data-page is simulator on the beams');
  app.visit('about'); ok(!doc.documentElement.hasAttribute('data-page') || doc.documentElement.getAttribute('data-page') !== 'simulator' || !!U.workbenchNow(), 'data-page goes with the workbench');
}

// the toolbar rule around the bench
{
  app.visit('bench'); const wb = U.workbenchNow().wb, tb = wb.toolbar, run = app.$('#bench-run');
  ok(!!run && run.parentNode === tb, 'the bench Run sits directly in the toolbar');
  const endLast = () => tb.lastElementChild && tb.lastElementChild.classList.contains('wb-toolbar-end');
  ok(endLast(), 'the end group is the toolbar\'s last child');
  const mine = h('button', { id: 'kt-next', type: 'button', text: 'x' }); tb.insertBefore(mine, run.nextSibling);
  ok(run.nextSibling === mine && mine.parentNode === tb, 'insertBefore(el, run.nextSibling) puts a tool right after Run');
  mine.remove();
  run.focus(); app.fire(run, 'keydown', { key: 'ArrowRight' }); const nx = doc.activeElement;
  ok(nx !== run && tb.contains(nx) && !nx.closest('.calm2-moved'), 'ArrowRight in the toolbar moves to the next tool', nx && (nx.id || nx.className));
  app.fire(nx, 'keydown', { key: 'ArrowLeft' }); ok(doc.activeElement === run, 'ArrowLeft comes back to Run');
  const rg = tb.querySelector('[role="radiogroup"]');
  if (rg) { const r0 = rg.querySelector('[aria-checked="true"]'); r0.focus(); app.fire(r0, 'keydown', { key: 'ArrowRight' }); ok(rg.contains(doc.activeElement), 'arrows inside a radio group stay in the group'); }
  ok(Array.from(tb.children).every(c => c.classList.contains('wb-toolbar-end') || c.matches('.btn, .seg, .ui-seg, .bench-tb-group, .bench-nums, .lamp, span, div')) && !tb.querySelector('.wb-toolbar > div:not(.wb-toolbar-end):not(.seg):not(.ui-seg):not(.bench-tb-group) > #bench-run'), 'nothing wraps a toolbar child');
  app.visit('home'); ok(!run.isConnected, 'the bench toolbar goes when the page is left');
  // Ctrl Enter on the planning system: one calculation
  app.visit('tps'); const calc = app.$('#tps-calc'); let clicks = 0, prevented = null;
  calc.addEventListener('click', () => clicks++);
  doc.addEventListener('keydown', e => { if (e.key === 'Enter' && e.ctrlKey) prevented = e.defaultPrevented; });
  ok(U.workbenchNow().primary() === calc, 'the planning system\'s primary is Calculate');
  app.fire('body', 'keydown', { key: 'Enter', ctrlKey: true });
  ok(clicks === 1 && prevented === true, 'Ctrl Enter runs one calculation (the kit presses Calculate once; the page\'s own handler sees it handled)', clicks + ' ' + prevented);
}

// layers: Escape closes the innermost
{
  app.visit('tank');
  const hb = U.help('Some help.', { id: 'kt-help', label: 'Thing' }); app.$('#view').appendChild(hb);
  app.click('#kt-help'); ok(!app.$('#kt-help-pop').hidden && U.layers.top() && U.layers.top().el === app.$('#kt-help-pop'), 'an open help is the top layer');
  ok(!app.$('#kt-help-pop').hasAttribute('role') && !app.$('#kt-help-pop').hasAttribute('aria-live'), 'help is no live region of its own');
  app.fire('#kt-help', 'keydown', { key: 'Escape' }); ok(app.$('#kt-help-pop').hidden && !U.layers.top(), 'Escape closes it');
}

// layers in the published form: push(el, { close, kind }), remove(el), top(), list(), closeAll(kind)
{
  app.visit('tank');
  const mk = id => { const e = h('div', { id: id, text: id }); app.$('#view').appendChild(e); return e; };
  const a = mk('kt-la'), b = mk('kt-lb'); let ca = 0, cb = 0;
  const offA = U.layers.push(a, { close: () => { ca++; a.hidden = true; }, kind: 'menu' });
  U.layers.push(b, { close: () => { cb++; b.hidden = true; }, kind: 'popover' });
  ok(typeof offA === 'function' && U.layers.list().length === 2 && U.layers.top().el === b && U.layers.top().kind === 'popover', 'layers.push(el, { close, kind }): listed, innermost on top, with its kind', U.layers.list().length);
  U.layers.closeAll('menu'); ok(ca === 1 && cb === 0 && U.layers.list().length === 1 && U.layers.top().el === b, 'closeAll(kind) closes only that kind');
  app.fire('body', 'keydown', { key: 'Escape' }); ok(cb === 1 && !U.layers.top(), 'Escape closes a layer pushed in the published form');
  const c = mk('kt-lc'); U.layers.push(c, { kind: 'sheet' }); U.layers.remove(c); ok(!U.layers.top() && !c.hidden, 'remove(el) takes it off without closing it');
  U.layers.push(c, { kind: 'sheet' }); U.layers.push({ el: a, close: () => {} }); a.hidden = false; U.layers.closeAll(); ok(c.hidden && U.layers.list().length === 0, 'closeAll() closes every kind; with no close the element is hidden');
  a.remove(); b.remove(); c.remove();
}
// single keys: keys1 switches them off; a character key in an open layer does nothing
{
  app.visit('tank'); let hit = 0; const off = U.keys.add({ id: 'kt-one', keys: 'y', run: () => { hit++; } });
  U.keys.single(false); app.fire('body', 'keydown', { key: 'y' }); ok(hit === 0 && U.keys.single() === false && BL.store.get('keys1', true) === false, 'keys1 off: a single key does nothing');
  U.keys.single(true); app.fire('body', 'keydown', { key: 'y' }); ok(hit === 1, 'keys1 on: it acts again');
  ok(U.keys.isSingle('Shift+r') && U.keys.isSingle('/') && !U.keys.isSingle('Ctrl+K') && !U.keys.isSingle('Escape'), 'keys.isSingle tells character keys from the rest');
  const L = h('div', { id: 'kt-lay' }, h('button', { id: 'kt-lay-b', type: 'button', text: 'x' })); app.$('#view').appendChild(L); U.layers.push(L, { close: () => { L.hidden = true; }, kind: 'menu' });
  app.fire('#kt-lay-b', 'keydown', { key: 'y' }); ok(hit === 1, 'a single key pressed inside an open layer does nothing');
  U.layers.closeAll(); L.remove(); off();
}
// the event bl:workbench: after the page has mounted, with its primary; the section id on the planning system
{
  const got = []; const f = e => got.push(e.detail); doc.addEventListener('bl:workbench', f);
  app.visit('bench'); app.pump(3); app.visit('tps'); app.pump(3); app.visit('home'); app.pump(2);
  doc.removeEventListener('bl:workbench', f);
  const b0 = got.find(d => d.id === 'bench' && !d.leaving), bl = got.find(d => d.id === 'bench' && d.leaving), t0 = got.find(d => d.id === 'tps' && !d.leaving);
  ok(!!b0 && !!b0.primary && b0.primary.id === 'bench-run', 'bl:workbench at build: the bench\'s primary is its Run', b0 && String(b0.primary && b0.primary.id));
  ok(!!bl && bl.primary && bl.primary.id === 'bench-run', 'bl:workbench on leaving the bench still names its Run', bl && String(bl.primary && bl.primary.id));
  ok(!!t0 && t0.wb === 'tpsw' && t0.primary && t0.primary.id === 'tps-calc', 'on tps the event id is the section and wb the workbench id', JSON.stringify(t0 && { id: t0.id, wb: t0.wb }));
}
// the sheet sits after its opener
{
  app.visit('tank'); const o = h('button', { id: 'kt-sh-o', type: 'button', text: 'o' }); app.$('#view').appendChild(o);
  const S = U.sheet({ id: 'kt-sh2', title: 'T' }); S.open(o); ok(o.nextElementSibling === S.el && S.el.getAttribute('role') === 'region', 'sheet.open(opener) puts the sheet right after its opener, as a region'); S.close(); o.remove(); S.el.remove();
}
// reading pages through the old names
{
  const before = app.consoleErrors.length;
  app.visit('assignments'); const a = app.$$('#view a').find(x => /^#assignment-/.test(x.getAttribute('href') || ''));
  if (a) app.visit(a.getAttribute('href').slice(1));
  ok(!!a && !!app.$('#as-page') && app.$('#as-page h1') && app.$('#as-page .rd-head h1').nextElementSibling, 'an assignment opens', a && a.getAttribute('href'));
  app.visit('tutorials'); ok(app.$$('#view h1').length === 1, 'the tutorials page opens');
  app.visit('module-photonbeams'); ok(app.$$('#view .rd-body').length === 1, 'a lesson opens');
  ok(app.consoleErrors.length === before && app.errors.length === 0, 'with no console error', app.consoleErrors.slice(before).join(' | ').slice(0, 300));
}

// the workbench h1 is the section name; a different caller title is the subtitle
{
  app.visit('bench');
  ok(app.text('#bench-title') === BL.meta('bench').title && !!app.$('#bench-subtitle') && app.text('#bench-subtitle').length > 0, 'the bench h1 is "Monte Carlo bench"; the scene is #bench-subtitle', app.text('#bench-title') + ' / ' + (app.$('#bench-subtitle') && app.text('#bench-subtitle')));
  app.visit('tank'); ok(app.text('#tank-title') === BL.meta('tank').title && !app.$('#tank-subtitle'), 'the tank h1 is its name, with no subtitle when the titles agree');
}

// the palette: more rows, an action, a preview; it closes when the page changes
{
  let ran = 0, seen = null;
  const offS = U.palette.addSource(() => [{ kind: 'Section', title: 'Kit test row zebra', sub: 'x', route: 'tank' }]);
  const offA = U.palette.addAction({ id: 'kt-act', label: 'Kit test action quokka', keys: 'Ctrl Q', run: () => { ran++; } });
  U.palette.setPreview(r => { seen = r; });
  U.palette.open('quokka'); app.pump(2);
  ok(U.palette.state.shown.some(r => r.kind === 'Action' && /quokka/.test(r.title)) && seen && /quokka/.test(seen.title), 'palette.addAction adds a row and setPreview hears the active one');
  app.fire('#cmdk-input', 'keydown', { key: 'Enter' }); ok(ran === 1 && !U.palette.isOpen(), 'choosing an action runs it and closes the palette');
  ok(!(BL.store.get('cmdkRecent', []) || []).some(x => /^action-/.test(String(x && x.r))), 'an action is not kept among the recent places');
  U.palette.open(''); app.pump(2); ok(!U.palette.state.shown.some(r => /^action-/.test(String(r.route))), 'and the empty palette offers no action row as a place'); U.palette.close();
  U.palette.open('zebra'); app.pump(2); ok(U.palette.state.shown.some(r => /zebra/.test(r.title)), 'palette.addSource adds rows');
  app.visit('beams'); ok(!U.palette.isOpen(), 'the palette closes when the page changes');
  offS(); offA(); U.palette.setPreview(null);
  U.palette.open('zebra'); app.pump(2); ok(!U.palette.state.shown.some(r => /zebra|quokka/.test(r.title)), 'and the rows go with their remove()'); U.palette.close();
}
// ui.tabs: hash hands over to BL.link when it exists (N1)
{
  const had = BL.link, got = []; BL.link = r => { got.push(r); };
  const T = U.tabs({ id: 'kt-tabs', items: [['a', 'A'], ['b', 'B']], value: 'a', panel: false, hash: v => 'tank-' + v });
  app.$('#view').appendChild(T); app.pump(3);
  app.fire('#kt-tabs-b', 'click'); ok(got.join() === 'tank-b' && app.$('#kt-tabs-b').getAttribute('aria-pressed') === 'true', 'ui.tabs hash: the chosen value goes to BL.link; panel: false gives pressed buttons', got.join());
  T.remove(); if (had) BL.link = had; else delete BL.link;
}
// tiers
ok(['compact', 'medium', 'expanded', 'wide', 'ultra'].indexOf(U.tier()) >= 0 && typeof U.onTier(() => {}) === 'function', 'BL.ui.tier() names a tier and onTier gives its off', U.tier());

console.log((bad ? 'FAILED: ' + bad + ' of ' : 'ok: all ') + n + ' checks');
process.exit(bad ? 1 : 0);
