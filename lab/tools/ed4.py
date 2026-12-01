import io,sys
def patch(p, pairs):
    s=io.open(p,encoding='utf-8').read()
    for a,b in pairs:
        if s.count(a)!=1: print('COUNT',s.count(a),p,a[:80]); sys.exit(1)
        s=s.replace(a,b)
    io.open(p,'w',encoding='utf-8',newline='\n').write(s)
patch('src/linac.js', [
 ("function label(x, y, text, anchor) { return S('text', { x: x, y: y, style: LBL, 'text-anchor': anchor || 'start', text: text }); }",
  "let FS = 12.5;                          // label size, in the units of the figure being drawn\n  function label(x, y, text, anchor) { return S('text', { x: x, y: y, style: 'font-size:' + FS + 'px', 'text-anchor': anchor || 'start', text: text }); }"),
 ("const svg = S('svg', { viewBox: '0 0 960 520', role: 'img', 'aria-label': 'Cutaway of a generic medical linear accelerator", "FS = 13.5;\n    const svg = S('svg', { viewBox: '0 66 960 434', role: 'img', 'aria-label': 'Cutaway of a generic medical linear accelerator"),
 ("const svg = S('svg', { viewBox: '0 0 560 640', role: 'img', 'aria-label': 'The treatment head in order from the target", "FS = 15;\n    const svg = S('svg', { viewBox: '0 0 610 640', role: 'img', 'aria-label': 'The treatment head in order from the target"),
 ("row('chamber', Y(15.4), 'Monitor chambers (two)',", "row('chamber', Y(15.4), 'Monitor chambers',"),
 ("row('jaws', Y(36.5), 'Jaws (two pairs)',", "row('jaws', Y(32), 'Jaws, two pairs',"),
 ("svg.appendChild(label(cx, Y(41.8), 'second pair, seen end on', 'middle'));", "svg.appendChild(label(cx, Y(41.9), 'second pair, end on', 'middle'));"),
 ("const svg = S('svg', { viewBox: '0 0 520 124', role: 'img', style: 'max-width:520px',", "FS = 13;\n    const svg = S('svg', { viewBox: '0 0 520 124', role: 'img', style: 'max-width:520px',"),
])
print('ok')
