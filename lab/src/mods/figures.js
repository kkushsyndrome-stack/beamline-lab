/* Beamline Lab: the lit figures of the lessons.

   A figure is made by the program's own models when its lesson opens: nothing is stored, and every number in its words is the number
   that was drawn. The lesson page (syllabus.js) calls BL.figures.put; the figures themselves stand in src/content/f_*.js.

   BL.figure({
     lesson: 'photonbeams',                 the lesson's id
     section: 'Depth dose: ...',            the title of the section as it stands in the lesson
     after: 1,                              it stands after this many blocks of the section (paragraphs, lists, tables); 1 if left out
     caption: 'Per cent depth dose ...',    one to three sentences; the first says what is drawn, and for which conditions
     lab: 'tank-pdd6',                      the page that makes it (a route), or null
     draw: F => ({ ... })                   computes with the program's own functions; at most a few tens of milliseconds
   })
   draw returns one picture and its words:
     chart: spec                            a spec of BL.Chart, or two of them, each with its title in `label` (side by side; one under the other
                                              on a phone). A long unit stands in the axis's label, the short one in its unit (a narrow chart writes
                                              only that, on the last mark): y: { label: 'Dose (% of maximum)', unit: '%' }. With it:
                                              tags: false                     no names on the lines (a legend instead)
                                              rings: [{ s, x, text, value }]  a point picked out on series s, with its value
                                              zones: [{ x0, x1, label }]      a part of the x range shaded and named
                                              levels: [{ y, label }]          a level, as a dashed line across the plot
     aspect: 0.42                           height over width of the chart
     pictures: [{ w, h, data, lo, hi, title, note, map }]    one to four pictures side by side, data row by row from the top left; map: a map of
                                              BL.ui.colormap ('grey'); tall: height over width of one element; smooth: false for hard elements;
                                              marks: [{ ring: [x, y, r] | box: [x, y, w, h] | line: [x1, y1, x2, y2], text }]
     svg: (w, k) => ({ h, body })           a drawing for a plate w px wide (k: the size of the text), made with the F.* pieces below;
                                              svg: F.bars(rows, o) for things with names (organs, methods, materials) beside one another
     label: 'text'                          the picture's name for a screen reader (the caption's first sentence if left out)
     words: html                            what there is to see, in words and numbers (numbers through F.n)

   F.n(v, decimals, unit)   a number of the words              F.curve(fn, x0, x1, n)   [[x, y], ...] of a function
   F.at(pts, x)             a curve's value at x                F.peak(pts)              [x, y] of its largest value
   F.cross(pts, y, from)    the first x beyond `from` at which the curve passes y (NaN if it does not)
   Pieces of a drawing (all return SVG text; the class names are in styles/71-figures.css):
   F.seg(x1, y1, x2, y2, c)  F.arrow(x1, y1, x2, y2, c)  F.wave(x1, y1, x2, y2, c)  F.path(d, c)  F.poly(points, c)
   F.box(x, y, w, h, c, r)   F.disc(x, y, r, c)          F.text(x, y, s, c, anchor) F.dim(x1, y1, x2, y2, s)
   F.arc(cx, cy, r, a0, a1, c)  angles in degrees, anticlockwise from the right
   F.bars([{ name, v, text, c }], { max, log, min })  one bar a row, longest name to the left (above its bar on a narrow plate), text (the value
                            with its unit) at the end; c: f1 to f4; log: a logarithmic length from min to max */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt, NB = '\u00a0';
  const ALL = [];
  const plain = s => String(s === undefined || s === null ? '' : s).replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  const esc = s => String(s === undefined || s === null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const at = (pts, x) => BL.chartTicks.valueAt(pts, x, 'line');

  // ---------------------------------------------------------------- the tools handed to draw()
  const r1 = v => Math.round(v * 10) / 10, cls = c => (c ? ' class="' + esc(c) + '"' : '');
  const F = {
    n: (v, d, u) => '<span class="num">' + (d === undefined ? fmt.sig(v, 3) : fmt.fix(v, d)).replace(/^-/, '−') + '</span>' + (u ? (u === '%' ? '%' : NB + esc(u)) : ''),
    curve: (fn, x0, x1, n) => { const N = Math.max(1, n || 120), out = []; for (let i = 0; i <= N; i++) { const x = x0 + (x1 - x0) * i / N; out.push([x, fn(x)]); } return out; },
    at: at,
    peak: pts => pts.reduce((a, p) => (p[1] > a[1] ? p : a), [NaN, -Infinity]),
    cross: (pts, y, from) => {
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        if (from !== undefined && b[0] <= from) continue;
        if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) { const x = a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]); if (from === undefined || x > from) return x; }
      }
      return NaN;
    },
    esc: esc,
    seg: (x1, y1, x2, y2, c) => '<line x1="' + r1(x1) + '" y1="' + r1(y1) + '" x2="' + r1(x2) + '" y2="' + r1(y2) + '"' + cls(c || 'k') + '/>',
    path: (d, c) => '<path d="' + esc(d) + '"' + cls(c || 'k') + '/>',
    poly: (p, c) => '<polygon points="' + p.map(q => r1(q[0]) + ',' + r1(q[1])).join(' ') + '"' + cls(c || 'body') + '/>',
    box: (x, y, w, hh, c, r) => '<rect x="' + r1(x) + '" y="' + r1(y) + '" width="' + r1(Math.max(0, w)) + '" height="' + r1(Math.max(0, hh)) + '"' + (r ? ' rx="' + r + '"' : '') + cls(c || 'body') + '/>',
    disc: (x, y, r, c) => '<circle cx="' + r1(x) + '" cy="' + r1(y) + '" r="' + r1(r) + '"' + cls(c || 'body') + '/>',
    text: (x, y, s, c, a) => '<text x="' + r1(x) + '" y="' + r1(y) + '"' + (a && a !== 'start' ? ' text-anchor="' + a + '"' : '') + cls(c) + '>' + esc(s) + '</text>',
    // the head of an arrow is drawn, not a marker: a marker needs an id, and a page may hold several figures
    arrow: (x1, y1, x2, y2, c) => {
      const L = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / L, uy = (y2 - y1) / L, n = 9, w = 3.6, bx = x2 - ux * n, by = y2 - uy * n;
      return F.seg(x1, y1, x2 - ux * n * 0.8, y2 - uy * n * 0.8, c || 'k') + F.poly([[x2, y2], [bx - uy * w, by + ux * w], [bx + uy * w, by - ux * w]], 'head ' + (c || 'k'));
    },
    // a photon: a wave with an arrow head
    wave: (x1, y1, x2, y2, c, amp) => {
      const L = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / L, uy = (y2 - y1) / L, A = amp || 4.5, run = Math.max(0, L - 11), N = Math.max(1, Math.round(run / 13)), step = run / N;
      let d = 'M' + r1(x1) + ' ' + r1(y1);
      for (let i = 0; i < N; i++) { const s = i % 2 ? -1 : 1, mx = x1 + ux * (i + 0.5) * step - uy * 2 * A * s, my = y1 + uy * (i + 0.5) * step + ux * 2 * A * s, ex = x1 + ux * (i + 1) * step, ey = y1 + uy * (i + 1) * step; d += 'Q' + r1(mx) + ' ' + r1(my) + ' ' + r1(ex) + ' ' + r1(ey); }
      return F.path(d, c || 'k1') + F.poly([[x2, y2], [x2 - ux * 10 - uy * 4, y2 - uy * 10 + ux * 4], [x2 - ux * 10 + uy * 4, y2 - uy * 10 - ux * 4]], 'head ' + (c || 'k1'));
    },
    // a length with its value: a line with a short stop at each end, the text on it
    dim: (x1, y1, x2, y2, s) => {
      const L = Math.hypot(x2 - x1, y2 - y1) || 1, nx = -(y2 - y1) / L * 4, ny = (x2 - x1) / L * 4, up = Math.abs(x2 - x1) >= Math.abs(y2 - y1);
      return F.seg(x1, y1, x2, y2, 'kd') + F.seg(x1 - nx, y1 - ny, x1 + nx, y1 + ny, 'kd') + F.seg(x2 - nx, y2 - ny, x2 + nx, y2 + ny, 'kd') +
        (s ? (up ? F.text((x1 + x2) / 2, Math.min(y1, y2) - 6, s, 'dim', 'middle') : F.text(Math.max(x1, x2) + 8, (y1 + y2) / 2 + 4, s, 'dim')) : '');
    },
    bars: (rows, o) => (w, k) => {
      const O = o || {}, top = O.max || Math.max.apply(null, rows.map(r => r.v)), low = O.log ? O.min || Math.min.apply(null, rows.map(r => r.v)) / 2 : 0, len = s => plain(s).length * 7 * k;
      const names = Math.max.apply(null, rows.map(r => len(r.name))), vals = Math.max.apply(null, rows.map(r => len(r.text) * 1.12)), wide = names + vals + 180 < w, x = wide ? names + 22 : 12, room = w - x - vals - 20, step = (wide ? 30 : 46) * k, bh = 14 * k;
      let body = F.seg(x, 8, x, 12 + rows.length * step, 'kd');
      rows.forEach((r, i) => {
        const y = 12 + i * step, by = wide ? y + (step - bh) / 2 : y + 22 * k, f = O.log ? Math.log(Math.max(r.v, low) / low) / Math.log(top / low) : r.v / top, L = Math.max(1, room * Math.max(0, Math.min(1, f)));
        body += F.text(wide ? x - 10 : x + 6, wide ? by + bh / 2 + 4.5 * k : y + 14 * k, r.name, '', wide ? 'end' : 'start') + F.box(x, by, L, bh, r.c || 'f1') + F.text(x + L + 8, by + bh / 2 + 4.5 * k, r.text, 'num');
      });
      return { h: 20 + rows.length * step, body: body };
    },
    arc: (cx, cy, r, a0, a1, c) => {
      const q = a => [cx + r * Math.cos(a * Math.PI / 180), cy - r * Math.sin(a * Math.PI / 180)], p = q(a0), e = q(a1);
      return F.path('M' + r1(p[0]) + ' ' + r1(p[1]) + 'A' + r1(r) + ' ' + r1(r) + ' 0 ' + (Math.abs(a1 - a0) > 180 ? 1 : 0) + ' ' + (a1 > a0 ? 0 : 1) + ' ' + r1(e[0]) + ' ' + r1(e[1]), c || 'kd');
    },
  };

  // ---------------------------------------------------------------- the lettering of a chart
  // A name on each line, the points picked out, the parts of the x range and the levels: drawn by the chart when everything else is
  // drawn (option `letter`). A name goes where it covers no curve and no other name.
  function lettering(spec) {
    return (c, P) => {
      const boxes = [], dots = [], right = P.L + P.pw, foot = P.T + P.ph, k = P.k;
      const xAt = px => { const f = (px - P.L) / P.pw; return P.lx ? P.x0 * Math.pow(P.x1 / P.x0, f) : P.x0 + f * (P.x1 - P.x0); };
      const line = s => s.type !== 'bars' && s.pts && s.pts.length > 1, inside = y => y >= P.T - 1 && y <= foot + 1;
      const yAt = (s, x) => { const v = BL.chartTicks.valueAt(s.pts, x, s.type); return isFinite(v) && !(P.ly && !(v > 0)) ? P.sy(v) : NaN; };
      for (const s of P.vis) if (line(s)) for (let px = P.L; px <= right; px += 5) { const y = yAt(s, xAt(px)); if (isFinite(y) && inside(y)) dots.push(px, y); }
      const cost = (x, y, w, hh) => {
        let n = 0;
        if (x < P.L + 3) n += 400; if (x + w > right - 2) n += 400; if (y < P.T + 2) n += 400; if (y + hh > foot - 2) n += 400;
        for (let i = 0; i < dots.length; i += 2) if (dots[i] > x - 4 && dots[i] < x + w + 4 && dots[i + 1] > y - 3 && dots[i + 1] < y + hh + 3) n += 2;
        for (const b of boxes) if (b.x < x + w + 4 && x < b.x + b.w + 4 && b.y < y + hh + 3 && y < b.y + b.h + 3) n += 1000;
        return n;
      };
      const best = list => list.reduce((a, b) => (b.n < a.n ? b : a), { n: Infinity });
      const plate = (b, edge) => { c.fillStyle = P.plateBg; c.globalAlpha = 0.94; c.fillRect(b.x, b.y, b.w, b.h); c.globalAlpha = 1; c.strokeStyle = edge; c.lineWidth = 1; c.strokeRect(Math.round(b.x) + 0.5, Math.round(b.y) + 0.5, Math.round(b.w) - 1, Math.round(b.h) - 1); };
      c.save(); c.textBaseline = 'middle'; c.setLineDash([]);
      // the parts of the range: a light band, its name at the top
      (spec.zones || []).forEach((z, i) => {
        const a = P.sx(Math.max(P.x0, z.x0)), b = P.sx(Math.min(P.x1, z.x1)); if (!(b > a)) return;
        c.fillStyle = P.fc ? P.ink : P.accent; c.globalAlpha = P.fc ? 0.06 : i % 2 ? 0.045 : 0.1; c.fillRect(a, P.T, b - a, P.ph); c.globalAlpha = 1;
        if (!z.label) return;
        c.font = '600 ' + P.fz(12) + P.fd; const w = c.measureText(z.label).width;
        // in the middle of its part, or beside a part too narrow for it; at the top or at the foot; left out where nothing is free
        const hh = 18 * k, xs = w + 6 <= b - a ? [(a + b - w) / 2] : [b + 5, a - w - 5], spot = best([P.T + 3, foot - hh - 3].flatMap((y, j) => xs.map((x, m) => ({ x: x - 2, y: y, w: w + 4, h: hh, n: cost(x - 2, y, w + 4, hh) + j * 3 + m * 0.5 }))));
        if (spot.n >= 400) return;
        c.fillStyle = P.dim; c.textAlign = 'left'; c.fillText(z.label, spot.x + 2, spot.y + hh / 2); boxes.push(spot);
      });
      // the levels
      for (const q of spec.levels || []) {
        const y = P.sy(q.y); if (!inside(y)) continue;
        c.strokeStyle = P.dim; c.lineWidth = 1; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(P.L, Math.round(y) + 0.5); c.lineTo(right, Math.round(y) + 0.5); c.stroke(); c.setLineDash([]);
        if (!q.label) continue;
        c.font = P.fz(12) + P.fb; const w = c.measureText(q.label).width, hh = 16 * k;
        const b = best([[right - w - 6, y - hh - 1], [right - w - 6, y + 2], [P.L + 6, y - hh - 1], [P.L + 6, y + 2]].map((p, i) => ({ x: p[0], y: p[1], w: w, h: hh, n: cost(p[0], p[1], w, hh) + i * 0.2 })));
        c.fillStyle = P.dim; c.textAlign = 'left'; c.fillText(q.label, b.x, b.y + hh / 2); boxes.push(b);
      }
      // the points picked out: a dashed line, a ring on the curve and the value beside it
      for (const q of spec.rings || []) {
        const s = spec.series[q.s || 0]; if (!s || P.vis.indexOf(s) < 0 || !(q.x >= P.x0 && q.x <= P.x1)) continue;
        const x = P.sx(q.x), y = yAt(s, q.x); if (!isFinite(y) || !inside(y)) continue;
        c.strokeStyle = P.dim; c.lineWidth = 1; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(Math.round(x) + 0.5, P.T); c.lineTo(Math.round(x) + 0.5, foot); c.stroke(); c.setLineDash([]);
        c.beginPath(); c.arc(x, y, 4.5, 0, 6.2832); c.fillStyle = P.surf; c.fill(); c.lineWidth = 2; c.strokeStyle = P.colOf(s); c.stroke();
        const words = P.lean && String(q.text || '').length > 8 ? '' : String(q.text || ''), val = String(q.value || ''), pad = 7 * k, hh = 22 * k;
        c.font = P.fz(12) + P.fb; const w1 = words ? c.measureText(words).width + (val ? 8 * k : 0) : 0; c.font = '600 ' + P.fz(13) + P.fm; const w2 = val ? c.measureText(val).width : 0, w = w1 + w2 + 2 * pad;
        if (!(w1 + w2)) continue;
        const near = [[x + 10, y - hh - 8], [x - 10 - w, y - hh - 8], [x + 10, y + 8], [x - 10 - w, y + 8], [x + 10, y - hh - 30], [x - 10 - w, y - hh - 30], [x + 10, y + 30], [x - 10 - w, y + 30], [x - w / 2, y - hh - 12], [x - w / 2, y + 12], [x - w / 2, y - hh - 40], [x - w / 2, y + 40]];
        const b = best(near.map((p, i) => { const bx = Math.max(P.L + 4, Math.min(right - w - 3, p[0])), by = Math.max(P.T + 3, Math.min(foot - hh - 3, p[1])), over = bx < x + 7 && bx + w > x - 7 && by < y + 7 && by + hh > y - 7; return { x: bx, y: by, w: w, h: hh, n: cost(bx, by, w, hh) + i * 0.4 + (over ? 500 : 0) }; }));
        plate(b, P.ctl); c.textAlign = 'left';
        if (words) { c.font = P.fz(12) + P.fb; c.fillStyle = P.dim; c.fillText(words, b.x + pad, b.y + hh / 2 + 0.5); }
        if (val) { c.font = '600 ' + P.fz(13) + P.fm; c.fillStyle = P.ink; c.fillText(val, b.x + pad + w1, b.y + hh / 2 + 0.5); }
        boxes.push(b);
      }
      // the names of the lines
      if (spec.tags !== false && P.vis.filter(s => s.name).length > 1) for (const s of P.vis) {
        if (!s.name || !line(s)) continue;
        c.font = '600 ' + P.fz(12) + P.fd; const w = c.measureText(s.name).width + 12 * k, hh = 19 * k, list = [];
        [0.6, 0.7, 0.5, 0.8, 0.4, 0.3, 0.9, 0.2, 0.12].forEach((f, i) => {
          const px = P.L + P.pw * f, y = yAt(s, xAt(px)); if (!isFinite(y) || !inside(y)) return;
          const ya = yAt(s, xAt(px - 12)), yb = yAt(s, xAt(px + 12)), fall = (isFinite(yb) ? yb : y) - (isFinite(ya) ? ya : y);
          for (const up of [true, false]) {
            const bx = Math.abs(fall) < 2 ? px - w / 2 : (fall > 0) === up ? px + 3 : px - 3 - w, by = up ? y - hh - 6 : y + 6;
            list.push({ x: bx, y: by, w: w, h: hh, n: cost(bx, by, w, hh) + i * 0.6 + (up ? 0 : 0.3) });
          }
        });
        if (!list.length) continue;
        const b = best(list); plate(b, P.colOf(s)); c.fillStyle = P.ink; c.textAlign = 'center'; c.fillText(s.name, b.x + w / 2, b.y + hh / 2 + 0.5); boxes.push(b);
      }
      c.restore();
    };
  }

  // ---------------------------------------------------------------- the three kinds of picture
  function chartPlate(spec, label, aspect, title, fill) {
    const el = h('div', { class: 'lf-chart' }), box = title ? h('div', { class: 'lf-pic' }, h('div', { class: 'lf-pic-t', html: title }), el) : el, tagged = spec.tags !== false && spec.series.every(s => !s.name || (s.type !== 'bars' && s.pts && s.pts.length > 1));
    if (tagged) el.classList.add('is-tagged');
    return { el: box, mount: () => { el.blFigure = new BL.Chart(el, { plate: true, titles: true, letter: lettering(tagged ? spec : Object.assign({}, spec, { tags: false })), label: label, fill: !!fill, aspect: aspect || 0.42, minH: 210, maxH: 320 }); el.blFigure.set(Object.assign({}, spec, { x: Object.assign({ ticks: 7 }, spec.x) })); } };
  }
  // a picture is painted at the size it is shown, with its marks over it: { ring: [x, y, r] }, { box: [x, y, w, h] } or
  // { line: [x1, y1, x2, y2] } in picture elements, each with a text if it needs one
  function picture(p) {
    const can = h('canvas', { role: 'img', 'aria-label': plain(p.title) + (p.note ? '. ' + plain(p.note) : ''), style: 'aspect-ratio:' + p.w + '/' + p.h * (p.tall || 1) }), lo = p.lo, span = (p.hi - p.lo) || 1;
    let last = '';
    const paint = () => {
      const w = Math.round(can.clientWidth || 200), hh = Math.round(w * p.h * (p.tall || 1) / p.w), dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1)), k = BL.ui.px(1), key = w + ':' + dpr + ':' + k; if (key === last) return; last = key;
      const raw = document.createElement('canvas'); raw.width = p.w; raw.height = p.h; can.width = Math.round(w * dpr); can.height = Math.round(hh * dpr);
      const c = can.getContext('2d'), q = raw.getContext('2d'); if (!c || !q || !q.createImageData) return;
      const im = q.createImageData(p.w, p.h), map = p.map && p.map !== 'grey' ? BL.ui.colormap(p.map) : null, lut = map && map.lut;
      for (let i = 0; i < p.w * p.h; i++) {
        const j = Math.round(255 * Math.max(0, Math.min(1, (p.data[i] - lo) / span)));
        for (let m = 0; m < 3; m++) im.data[4 * i + m] = lut ? lut[3 * j + m] : j;
        im.data[4 * i + 3] = 255;
      }
      q.putImageData(im, 0, 0);
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.imageSmoothingEnabled = p.smooth !== false; c.imageSmoothingQuality = 'high'; c.drawImage(raw, 0, 0, w, hh);
      const sx = w / p.w, sy = hh / p.h, ink = BL.css('--screen-datum'), hot = BL.css('--screen-accent');
      const both = f => { c.lineWidth = 3.5; c.strokeStyle = 'rgba(0,0,0,.65)'; f(); c.stroke(); c.lineWidth = 1.5; c.strokeStyle = hot; f(); c.stroke(); };
      for (const m of p.marks || []) {
        let tx = 0, ty = 0, left = 0;
        if (m.ring) { both(() => { c.beginPath(); c.arc(m.ring[0] * sx, m.ring[1] * sy, m.ring[2] * sx, 0, 6.2832); }); tx = (m.ring[0] + m.ring[2]) * sx; left = (m.ring[0] - m.ring[2]) * sx; ty = m.ring[1] * sy; }
        else if (m.box) { both(() => { c.beginPath(); c.rect(m.box[0] * sx, m.box[1] * sy, m.box[2] * sx, m.box[3] * sy); }); tx = (m.box[0] + m.box[2]) * sx; left = m.box[0] * sx; ty = (m.box[1] + m.box[3] / 2) * sy; }
        else if (m.line) { both(() => { c.beginPath(); c.moveTo(m.line[0] * sx, m.line[1] * sy); c.lineTo(m.line[2] * sx, m.line[3] * sy); }); tx = Math.max(m.line[0], m.line[2]) * sx; left = Math.min(m.line[0], m.line[2]) * sx; ty = m.line[3] * sy; }
        if (!m.text) continue;
        c.font = '600 ' + Math.round(12 * k) + 'px ' + BL.css('--font-d'); c.textBaseline = 'middle'; c.textAlign = 'left'; tx += 5;
        if (tx + c.measureText(m.text).width > w - 3) { c.textAlign = 'right'; tx = left - 5; }
        c.lineWidth = 3; c.lineJoin = 'round'; c.strokeStyle = 'rgba(0,0,0,.75)'; c.strokeText(m.text, tx, ty); c.fillStyle = ink; c.fillText(m.text, tx, ty);
      }
    };
    return { el: h('div', { class: 'lf-pic' }, h('div', { class: 'lf-pic-t', html: p.title || '' }), can, p.note ? h('div', { class: 'lf-pic-n', html: p.note }) : null), mount: () => { paint(); BL.ui.onSize(can, paint); } };
  }
  function drawing(fn, label) {
    const el = h('div', { class: 'lf-svg', role: 'img', 'aria-label': label }); let last = '';
    const paint = () => {
      const w = Math.max(240, Math.round(el.clientWidth || 640)), k = BL.ui.px(1), key = w + ':' + k; if (key === last) return; last = key;
      const d = fn(w, k); el.innerHTML = '<svg viewBox="0 0 ' + w + ' ' + r1(d.h) + '" width="' + w + '" height="' + r1(d.h) + '" aria-hidden="true" focusable="false">' + d.body + '</svg>';
    };
    return { el: el, mount: () => { paint(); BL.ui.onSize(el, paint); } };
  }

  const nameOf = route => { const m = /^([a-z0-9]+)/i.exec(String(route || '')), s = m && BL.sections(undefined, true).find(x => x.id === m[1]); return s ? s.title : ''; };
  function build(f, n, o) {
    const d = f.draw(F), first = plain((/^[\s\S]*?[.](?=\s|$)/.exec(String(f.caption)) || [f.caption])[0]).replace(/\.$/, ''), label = d.label || first, parts = [];
    let plate;
    if (d.chart) { const list = Array.isArray(d.chart) ? d.chart : [d.chart]; list.forEach((s, i) => parts.push(chartPlate(s, list.length > 1 && s.label ? s.label : label + (list.length > 1 ? ', ' + (i + 1) + ' of ' + list.length : ''), d.aspect || (list.length > 1 ? 0.72 : 0), list.length > 1 ? s.label : ''))); plate = h('div', { class: 'lf-plate' + (list.length > 1 ? ' is-pair' : '') }, parts.map(p => p.el)); }
    else if (d.pictures) { d.pictures.forEach(p => parts.push(picture(p))); plate = h('div', { class: 'lf-plate lf-pics', 'data-n': d.pictures.length }, parts.map(p => p.el)); }
    else { parts.push(drawing(d.svg, label)); plate = h('div', { class: 'lf-plate' }, parts[0].el); }
    const name = f.lab ? f.labName || nameOf(f.lab) : '';
    const el = h('figure', { class: 'lf', id: 'fig-' + f.lesson + '-' + n }, plate,
      h('div', { class: 'lf-foot' }, h('figcaption', { html: '<b>Figure ' + n + '.</b> ' + f.caption }),
        f.lab ? h('a', { class: 'btn', href: '#' + f.lab, on: { click: () => { if (o && o.onLab) o.onLab(); } } }, h('span', { class: 'btn-label' }, 'See it in the lab', name ? h('span', { class: 'sr', text: ': ' + name }) : null), BL.ui.icon('arrow-right')) : null),
      d.words ? h('div', { class: 'lf-words' }, h('div', { class: 'lf-words-t', text: 'In words' }), h('p', { html: d.words })) : null);
    return { el: el, plate: plate, mount: () => parts.forEach(p => p.mount()) };
  }

  // a curve draws itself once, when the reader comes to it (94-motion.css; not under reduced motion, and never without an observer)
  function drawOnce(plate) {
    if (typeof IntersectionObserver !== 'function' || (BL.ui.motionPaused && BL.ui.motionPaused()) || !plate.querySelector('.lf-chart')) return;
    let still = false; try { still = window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.getAttribute('data-motion') === 'reduce'; } catch (e) { still = true; }
    if (still) return;
    plate.setAttribute('data-draw', 'start');
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); off(); plate.setAttribute('data-draw', 'done'); } }, { threshold: 0.25 });
    const off = BL.ui.onLeave(() => io.disconnect()); io.observe(plate);
  }

  // put(id, sections: [{ el, title }], { onLab }) -> how many were set: the figures of one lesson, numbered as they come. A figure that
  // cannot be made is left out, and the error is told to the console: the text stands without it.
  function put(id, sections, o) {
    const mine = ALL.filter(f => f.lesson === String(id)); let n = 0;
    if (!mine.length) return 0;
    for (const s of sections) for (const f of mine.filter(x => plain(x.section) === plain(s.title)).sort((a, b) => (a.after === undefined ? 1 : a.after) - (b.after === undefined ? 1 : b.after))) {
      const prose = s.el.querySelector('.prose'); if (!prose) continue;
      try {
        const g = build(f, n + 1, o), kids = Array.from(prose.children).filter(k => !k.classList.contains('lf'));
        prose.insertBefore(g.el, kids[f.after === undefined ? 1 : f.after] || null);
        try { g.mount(); drawOnce(g.plate); n++; } catch (e) { g.el.remove(); throw e; }
      } catch (e) { console.error('Figure of ' + id + ', ' + plain(f.section) + ': ' + (e && e.message ? e.message : e)); }
    }
    return n;
  }

  // cover(id) -> null, or { el, title, mount }: a lesson's first figure without its caption and words, for a window elsewhere (Home).
  // It fills the box it is put into. mount() computes it, so a page can stand before its figure does; it throws when it cannot be made.
  function cover(id) {
    const m = (BL.MODULES || []).find(x => x && String(x.id) === String(id)), heads = (m && Array.isArray(m.lesson) ? m.lesson : []).map(s => plain(Array.isArray(s) ? s[0] : s && s.title));
    const place = f => { const i = heads.indexOf(plain(f.section)); return (i < 0 ? 999 : i) * 1000 + (f.after === undefined ? 1 : f.after); };
    const f = ALL.filter(x => x.lesson === String(id)).sort((a, b) => place(a) - place(b))[0]; if (!f) return null;
    const el = h('div', { class: 'lf-cover' });
    return { el: el, title: plain(f.section), mount: () => {
      const d = f.draw(F), label = d.label || plain(f.section);
      if (d.chart) { const p = chartPlate(Array.isArray(d.chart) ? d.chart[0] : d.chart, label, 0, '', true); p.el.classList.add('lw-chart'); el.appendChild(p.el); p.mount(); return; }
      if (!d.pictures) { const p = drawing(d.svg, label); el.appendChild(p.el); p.mount(); return; }
      // pictures: one row, as wide as the height of the box allows
      const n = d.pictures.length, tall = Math.max.apply(null, d.pictures.map(p => p.h * (p.tall || 1) / p.w)), parts = d.pictures.map(p => picture(Object.assign({}, p, { note: '' }))), row = h('div', { class: 'lf-pics', 'data-n': n }, parts.map(p => p.el));
      const fit = () => { const W = el.clientWidth, H = el.clientHeight, gap = 12, head = 24 * BL.ui.px(1); if (W && H) row.style.width = Math.round(Math.min(W, Math.max(80, (H - head) / tall) * n + gap * (n - 1))) + 'px'; };
      el.appendChild(row); fit(); parts.forEach(p => p.mount()); BL.ui.onSize(el, fit);
    } };
  }

  BL.figure = f => { ALL.push(f); };
  BL.figures = { all: () => ALL.slice(), of: id => ALL.filter(f => f.lesson === String(id)), put: put, cover: cover, tools: F, plain: plain };
})();
