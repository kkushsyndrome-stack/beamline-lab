import io,sys
p='src/chamber.js'; s=io.open(p,encoding='utf-8').read()
def rep(a,b):
    global s
    if s.count(a)!=1: print('COUNT',s.count(a),a[:60]); sys.exit(1)
    s=s.replace(a,b)
rep("mv10: { name: '10 MV', dd10: 73.4, pdd2010: 0.625, pb: 73.6, pion: 1.006 }, mv18: { name: '18 MV', dd10: 79.6, pdd2010: 0.660, pb: 81.0, pion: 1.008 }", "mv10: { name: '10 MV', dd10: 73.6, pdd2010: 0.630, pb: 73.4, pion: 1.006 }, mv18: { name: '18 MV', dd10: 79.0, pdd2010: 0.663, pb: 79.3, pion: 1.008 }")
rep("const m = t.dose10 / (t.kq * day.N * t.ptp * pion) * pol / (1 + (volts > 0 ? 0 : 0));", "const m = t.dose10 / (t.kq * day.N * t.ptp * pion) * pol;")
rep("if (d.pb) rows.push(", "if (d.pb && tg()) rows.push(")
io.open(p,'w',encoding='utf-8',newline='\n').write(s); print('ok')
