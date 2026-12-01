import io,sys
def patch(p, pairs):
    s=io.open(p,encoding='utf-8').read()
    for a,b in pairs:
        if s.count(a)!=1: print('COUNT',s.count(a),p,a[:80]); sys.exit(1)
        s=s.replace(a,b)
    io.open(p,'w',encoding='utf-8',newline='\n').write(s)
patch('src/chamber.js', [
 ("const cx = FRONT[o.beam] + 1.5, cy = 3, r = o.radius, wt = 0.05, ops = [];", "const cx = FRONT[o.beam] + 1.5, cy = 1.5, r = o.radius, wt = 0.05, ops = [];"),
 ("ops.push(['reg', 2, cx - 0.3, cx + 0.3, 0.3, 1.5]); ops.push(['reg', 3, cx - 0.3, cx + 0.3, 4.5, 5.7]);", "ops.push(['reg', 2, cx - 0.3, cx + 0.3, 0.1, 0.8]); ops.push(['reg', 3, cx - 0.3, cx + 0.3, 2.2, 2.9]);"),
 ("grid: [Math.round((cx + 2) / 0.025), 240, 0.025], fill: 'water', world: { mirrorY: true, fluReg: 2 }, edit: 'none', lockSource: true, ops: ops,\n      regions: [{ id: 1, name: 'cavity' }, { id: 2, name: 'water, same depth' }, { id: 3, name: 'water, same depth' }]",
  "grid: [Math.round((cx + 1.5) / 0.025), 120, 0.025], fill: 'water', world: { mirrorY: true, fluReg: 2 }, edit: 'none', lockSource: true, ops: ops,\n      regions: [{ id: 1, name: 'cavity' }, { id: 2, name: 'water, same depth' }, { id: 3, name: 'water, same depth' }]"),
 ("source: { q: 0, spec: o.beam, geom: 'parallel', y: 3, width: 6, x: 0.0001 }, target: 200000000,", "source: { q: 0, spec: o.beam, geom: 'parallel', y: 1.5, width: 3, x: 0.0001 }, target: 200000000,"),
])
print('ok')
