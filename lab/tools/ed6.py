import io,sys
def patch(p, pairs):
    s=io.open(p,encoding='utf-8').read()
    for a,b in pairs:
        if s.count(a)!=1: print('COUNT',s.count(a),p,a[:80]); sys.exit(1)
        s=s.replace(a,b)
    io.open(p,'w',encoding='utf-8',newline='\n').write(s)
patch('src/assign.js', [
 ("{ k: 'num', q: 'So by what factor has the field raised the dose at the exit surface, relative to the dose at 9 to 10 cm depth?', unit: '', ans: T.ereFactor, abs: 0.12, why: 'About ' + T.ereFactor + ' on this bench. Published measurements at 1.5 T report rises of this order, depending on beam, field size and cavity.' },",
  "{ k: 'num', q: 'So by what factor has the field raised the dose at the exit surface? Divide your second reading by your first.', unit: '', ans: v => v[1] / v[0], tol: 0.02, why: 'About ' + (T.ere15 / T.ere0).toFixed(2) + ' on this bench, averaged over the last few millimetres of water. Published measurements at 1.5 T report rises of this order, depending on beam, field size and cavity; right at the surface the rise is larger than this bench’s 2.5 mm cells can show.' },"),
])
print('ok')
