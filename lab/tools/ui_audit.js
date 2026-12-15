// In-page layout audit for Beamline Lab. Paste into the browser (or run with the browser pane's javascript tool) on
// http://localhost:8777/preview.html, then:  await __audit()            (all routes)
//                                           await __audit(['xray','mlc']) (some routes)
// Returns one row per route: horizontal overflow, elements sticking out, truncated text (ellipsis), text under 12 px,
// height of the page head (.wb-head) and of the set-up chips, the page height, and shellOver (anything in the top bar or
// the visible sidebar that sticks out of its bar or is cut short). __auditBad(rows) keeps the rows with a problem,
// including a page head over 220 px (260 px below 600 px wide). Run it at 1280, 1024, 768, 390 and 320 px wide (320 x 640 is the
// reflow size: no horizontal scroll), in light and dark themes. The Node DOM stand-in cannot measure layout: this is the only layout check.
(function () {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  window.__audit = async function (ids, waitMs) {
    ids = ids || BL.sections(null, true).map(s => s.id);
    // the layout viewport without the scroll bar: innerWidth includes the bar, which hides small overflows
    const W = document.documentElement.clientWidth || innerWidth, out = [];
    for (const id of ids) {
      location.hash = '#' + id; await sleep(waitMs || 700);
      const main = document.querySelector('main') || document.body;
      const r = { id, width: W, docOver: Math.max(0, document.documentElement.scrollWidth - W) };
      const over = [];
      for (const el of main.querySelectorAll('*')) {
        const b = el.getBoundingClientRect(); if (!b.width || b.right <= W + 1) continue;
        let p = el.parentElement, clipped = false;
        while (p && p !== document.body) { const s = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowX) && p.getBoundingClientRect().right <= W + 1) { clipped = true; break; } p = p.parentElement; }
        if (!clipped) over.push((typeof el.className === 'string' && el.className ? el.className.split(' ')[0] : el.tagName.toLowerCase()) + ':' + Math.round(b.right - W));
      }
      r.over = [...new Set(over)].slice(0, 8);
      const trunc = [];
      for (const el of main.querySelectorAll('*')) { const s = getComputedStyle(el); if (s.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1 && el.offsetParent) trunc.push(el.textContent.trim().slice(0, 48)); }
      r.trunc = trunc.slice(0, 10); r.nTrunc = trunc.length;
      let tiny = 0; const tinyEx = [];
      for (const el of main.querySelectorAll('*')) {
        if (!el.offsetParent || el.closest('svg')) continue;
        if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
        const fs = parseFloat(getComputedStyle(el).fontSize); if (fs < 12) { tiny++; if (tinyEx.length < 4) tinyEx.push(el.tagName.toLowerCase() + '.' + (typeof el.className === 'string' ? el.className.split(' ')[0] : '') + ' ' + fs + 'px'); }
      }
      r.tiny = tiny; r.tinyEx = tinyEx;
      const head = main.querySelector('.wb-head'); r.headH = head ? head.offsetHeight : 0;
      const chips = [...main.querySelectorAll('nav.ui-chips')].filter(e => e.offsetParent);
      r.chipsH = chips.length ? Math.max(...chips.map(e => e.offsetHeight)) : 0;
      r.pageH = document.documentElement.scrollHeight;
      const top = document.querySelector('header'); r.topH = top ? top.offsetHeight : 0;
      r.navClipped = [...document.querySelectorAll('header nav, aside nav')].some(n => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflowX !== 'auto');
      // the shell: nothing in the top bar or the (visible) sidebar sticks out of its bar or the window, or is cut short
      const side = document.getElementById('side'), sideShown = side && getComputedStyle(side).visibility !== 'hidden';
      const shellOver = [];
      for (const box of document.querySelectorAll('.top-in' + (sideShown ? ', .side-head, .side-nav, .side-foot' : ''))) {
        const bb = box.getBoundingClientRect(); if (!bb.width) continue;
        for (const el of box.querySelectorAll('*')) {
          const b = el.getBoundingClientRect(); if (!b.width || !el.offsetParent || el.closest('[hidden]')) continue;
          if (b.right > Math.min(W, bb.right) + 1 || b.left < Math.max(0, bb.left) - 1) shellOver.push((typeof el.className === 'string' && el.className ? el.className.split(' ')[0] : el.tagName.toLowerCase()) + ':' + Math.round(Math.max(b.right - Math.min(W, bb.right), Math.max(0, bb.left) - b.left)));
          const s = getComputedStyle(el); if (s.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) shellOver.push('cut:' + el.textContent.trim().slice(0, 30));
        }
      }
      r.shellOver = [...new Set(shellOver)].slice(0, 8);
      out.push(r);
    }
    return out;
  };
  // the targets of the UI overhaul: page head at most 220 px tall on a wide screen and 260 px on a phone
  window.__auditBad = rows => rows.filter(r => r.docOver || r.over.length || r.nTrunc || r.tiny || r.navClipped || (r.shellOver && r.shellOver.length) || r.headH > (r.width < 600 ? 260 : 220));
})();
