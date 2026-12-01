import io,sys
def patch(p, pairs):
    s=io.open(p,encoding='utf-8').read()
    for a,b in pairs:
        if s.count(a)!=1: print('COUNT',s.count(a),p,a[:80]); sys.exit(1)
        s=s.replace(a,b)
    io.open(p,'w',encoding='utf-8',newline='\n').write(s)
patch('src/assign.js', [(" /*__HEAD__*/ };", ", flatOut: 18.7, flatIn: 5.3, meanAxis: 1.68 };"),
 ("{ k: 'num', q: 'With the filter out, what is the flatness of the photon energy fluence over the central 80% of the field?', unit: '%', ans: T.flatOut, abs: 6, why: 'About ' + T.flatOut + '% on this bench: the raw beam is strongly peaked forward.' },",
  "{ k: 'num', q: 'With the filter out, what is the flatness of the photon energy fluence over the central 80% of the field?', unit: '%', ans: T.flatOut, abs: 6, why: 'About ' + T.flatOut + '% on this bench: the raw beam is peaked forward, and falls to about two-thirds of its central value 16 cm off the axis (projected to 100 cm).' },"),
 ("why: 'About ' + T.meanAxis + ' MeV for 6.6 MeV electrons: roughly a third of the peak energy.' },", "why: 'About ' + T.meanAxis + ' MeV for 6.6 MeV electrons: roughly a quarter to a third of the peak energy. Without the filter it is about 1.35 MeV.' },"),
])
print('ok')
