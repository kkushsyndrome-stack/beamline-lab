import io,sys
def patch(p, pairs):
    s=io.open(p,encoding='utf-8').read()
    for a,b in pairs:
        if s.count(a)!=1: print('COUNT',s.count(a),p,a[:80]); sys.exit(1)
        s=s.replace(a,b)
    io.open(p,'w',encoding='utf-8',newline='\n').write(s)
patch('src/linac.js', [
 ("const st = Object.assign({ mode: 'x', beam: 'mv6', ebeam: '9', fff: false, part: 'guide', field: 20 }, BL.store.get('linac', {}));", "const st = Object.assign({ mode: 'x', beam: 'mv6', ebeam: '9', fff: false, part: 'guide', field: 40 }, BL.store.get('linac', {}));"),
 ("BL.seg('head-field', [[5, '5 cm'], [10, '10 cm'], [20, '20 cm'], [30, '30 cm']], st.field,", "BL.seg('head-field', [[10, '10 cm'], [20, '20 cm'], [30, '30 cm'], [40, '40 cm']], st.field,"),
 ("html: 'The same parts as a slice 40 cm long, with the real transport physics: ' + sc.source.E + ' MeV electrons strike the target on the left, and everything that reaches the right-hand edge is counted. Press <b>Run</b> and give it half a minute: only about one electron in a hundred makes a photon that gets out. Then take the filter out. The filter is yours to reshape: the build zone is the space around it.' })));",
  "html: 'The same parts as a slice 40 cm long, with the real transport physics: ' + sc.source.E + ' MeV electrons strike the target on the left, and photons are counted where they cross the right-hand edge. Press <b>Run</b> and give it a minute or two: only about one electron in a hundred makes a photon that gets out. Then take the filter out with the switch at the top of the page, and try 18 MV, where the raw beam is more sharply peaked. The filter is yours to reshape: the build zone is the space around it.' })));"),
 ("lab.appendChild(h('p', { class: 'small dim prose', text: 'This is a slice, so the “cone” is a wedge and the flattening is in one direction only. The spectrum panel compares the axis with a point three-quarters of the way to the field edge: with the filter in, the axis is the harder of the two.' }));",
  "lab.appendChild(h('p', { class: 'small dim prose', text: 'This is a slice, so the “cone” is a wedge. Only photons travelling within about 5° of the plane of the slice are counted, so that the profile is a true cut through the beam and not a sum over every direction out of the screen; that costs statistics. The spectrum panel compares the axis with a point three-quarters of the way to the field edge: with the filter in, the axis is the harder of the two.' }));"),
])
patch('src/panels.js', [("const el = card('Photon energy reaching the exit plane', [box, outs]);", "const el = card('Photon energy fluence across the exit plane', [box, outs]);")])
patch('src/assign.js', [
 ("brief: 'On the linac page, run the treatment head with its filter, then without it, at a 20 cm field. Then reshape the filter yourself. Give each run a million electrons or more.',", "brief: 'On the linac page, run the 6 MV treatment head with its filter, then without it, at a 40 cm field. Then reshape the filter yourself. Give each run two million electrons or more.',"),
])
print('ok')
