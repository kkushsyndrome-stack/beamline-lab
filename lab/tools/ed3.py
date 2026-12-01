import io,sys
def patch(p, pairs):
    s=io.open(p,encoding='utf-8').read()
    for a,b in pairs:
        if s.count(a)!=1: print('COUNT',s.count(a),p,a[:80]); sys.exit(1)
        s=s.replace(a,b)
    io.open(p,'w',encoding='utf-8',newline='\n').write(s)
patch('src/linac.js', [
 ("label(125, 364, 'RF source', 'middle')]));", "label(112, 228, 'RF source', 'end')]));"),
 ("const el = st.mode === 'e', cx = 300, y0 = 44, k = 8.6,", "const el = st.mode === 'e', cx = 262, y0 = 44, k = 8.6,"),
 ("""    svg.appendChild(S('line', { x1: 70, y1: y0, x2: 70, y2: Y(58), style: THIN }));
    for (const d of [0, 10, 20, 30, 40, 50]) { svg.appendChild(S('line', { x1: 64, y1: Y(d), x2: 70, y2: Y(d), style: THIN })); svg.appendChild(label(58, Y(d) + 4, d + ' cm', 'end')); }
    svg.appendChild(S('path', { d: `M62 ${Y(60)} l16 -6 M62 ${Y(62)} l16 -6`, style: THIN }));
    svg.appendChild(label(58, 618, '100 cm', 'end'));
    svg.appendChild(label(20, 24, 'DISTANCE FROM THE SOURCE'));""",
  """    svg.appendChild(S('line', { x1: 64, y1: y0, x2: 64, y2: Y(58), style: THIN }));
    for (const d of [0, 10, 20, 30, 40, 50]) { svg.appendChild(S('line', { x1: 58, y1: Y(d), x2: 64, y2: Y(d), style: THIN })); svg.appendChild(label(52, Y(d) + 4, d + ' cm', 'end')); }
    svg.appendChild(S('path', { d: `M56 ${Y(60)} l16 -6 M56 ${Y(62)} l16 -6`, style: THIN }));
    svg.appendChild(label(52, 614, '100 cm', 'end'));
    svg.appendChild(label(8, 18, 'DISTANCE FROM THE SOURCE'));"""),
 ("svg.appendChild(S('line', { x1: 90, y1: 610, x2: 470, y2: 610, style: 'stroke:var(--ink-2);stroke-width:1.5' }));", "svg.appendChild(S('line', { x1: 70, y1: 610, x2: 410, y2: 610, style: 'stroke:var(--ink-2);stroke-width:1.5' }));"),
 ("""    const svg = S('svg', { viewBox: '0 0 520 120', role: 'img', 'aria-label': 'Radiation is delivered in pulses a few microseconds long, a few milliseconds apart' });
    svg.appendChild(S('line', { x1: 20, y1: 86, x2: 500, y2: 86, style: THIN }));
    for (let i = 0; i < 4; i++) svg.appendChild(S('rect', { x: 60 + i * 130, y: 26, width: 6, height: 60, style: 'fill:' + PH }));
    svg.appendChild(S('path', { d: 'M63 100 h130 M63 96 v8 M193 96 v8', style: THIN })); svg.appendChild(label(128, 114, 'about 5 ms (200 pulses a second)', 'middle'));
    svg.appendChild(S('path', { d: 'M330 20 l-9 -6 M330 20 l9 -6', style: THIN })); svg.appendChild(label(344, 18, 'each pulse about 5 μs: the beam is on 0.1% of the time'));
    return svg;""",
  """    const svg = S('svg', { viewBox: '0 0 520 124', role: 'img', style: 'max-width:520px', 'aria-label': 'Radiation is delivered in pulses a few microseconds long, a few milliseconds apart' });
    svg.appendChild(S('line', { x1: 16, y1: 84, x2: 504, y2: 84, style: THIN }));
    for (let i = 0; i < 4; i++) svg.appendChild(S('rect', { x: 50 + i * 136, y: 30, width: 5, height: 54, style: 'fill:' + PH }));
    svg.appendChild(S('path', { d: 'M52 100 h136 M52 95 v10 M188 95 v10', style: THIN })); svg.appendChild(label(120, 119, 'about 5 ms', 'middle'));
    svg.appendChild(S('path', { d: 'M325 24 l-6 -9 M325 24 l6 -9', style: THIN })); svg.appendChild(label(336, 20, 'about 5 μs wide'));
    svg.appendChild(label(504, 119, 'time', 'end'));
    return svg;"""),
 ("wrap.appendChild(h('div', { class: 'split wide-side' }, h('div', { class: 'stack' }, fig1, facts), h('div', { class: 'stack' }, info, fig2)));",
  "info.style.cssText = 'position:sticky;top:64px';\n      wrap.appendChild(h('div', { class: 'split wide-side' }, h('div', { class: 'stack' }, fig1, h('div', { class: 'split even' }, fig2, facts)), h('div', { style: 'align-self:stretch;min-width:0' }, info)));"),
 ("h('figcaption', { text: 'The dose arrives in short pulses. Dose per pulse, not mean dose rate, is what governs recombination in an ionisation chamber.' })", "h('figcaption', { text: 'The dose arrives in short pulses, a few hundred a second: the beam is on about 0.1% of the time. Dose per pulse, not mean dose rate, is what governs recombination in an ionisation chamber.' })"),
])
patch('src/core.js', [
 ("const L = 52, R = 14, T = 10, Bm = 38, pw = w - L - R, ph = hh - T - Bm;", "const L = 52, R = 14, T = 24, Bm = 38, pw = w - L - R, ph = hh - T - Bm;"),
 ("if (Y.label) { c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText(Y.label, L + 8, T + 1); }", "if (Y.label) { c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText(Y.label, 4, 4); }"),
 ("c.fillText(m.label, x + (x > L + pw - 70 ? -5 : 5), T + 16 + 13 * (k % 3)); });", "c.fillText(m.label, x + (x > L + pw - 70 ? -5 : 5), T + 4 + 13 * (k % 3)); });"),
])
print('ok')
