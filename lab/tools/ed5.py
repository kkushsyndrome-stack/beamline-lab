import io,sys
def patch(p, pairs):
    s=io.open(p,encoding='utf-8').read()
    for a,b in pairs:
        if s.count(a)!=1: print('COUNT',s.count(a),p,a[:80]); sys.exit(1)
        s=s.replace(a,b)
    io.open(p,'w',encoding='utf-8',newline='\n').write(s)
patch('src/engine.js', [
 ("""  function collect(W, cell, E, u, s) {
    if (W.colN && s === 0) { W.colN[cell] += wgt; W.colE[cell] += E * wgt; }""",
  """  function collect(W, cell, E, u, s, w) {
    // With W.colW set, only particles travelling nearly in the plane of the bench are counted: the tallies then
    // show a cut through the beam and not the sum over every direction out of the plane.
    if (W.colW > 0 && (w > W.colW || w < -W.colW)) return;
    if (W.colN && s === 0) { W.colN[cell] += wgt; W.colE[cell] += E * wgt; }"""),
 ("collect(W, iy * nx + ix, p.E, u, 0);", "collect(W, iy * nx + ix, p.E, u, 0, p.w);"),
 ("if (m === COL) { collect(W, cell, E, p.u, 1); deposit(W, cell, COL, E + rest, sp); return; }", "if (m === COL) { collect(W, cell, E, p.u, 1, p.w); deposit(W, cell, COL, E + rest, sp); return; }"),
 ("cspec: new Float64Array((NREG + 1) * 2 * NCS), cspecMax: 0, cspecU: -1,", "cspec: new Float64Array((NREG + 1) * 2 * NCS), cspecMax: 0, cspecU: -1, colW: 0,"),
])
patch('src/core.js', [("const PROPS = ['pt', 'ecut', 'thMax', 'mirrorY', 'fluReg', 'specMax', 'cspecMax', 'cspecU'];", "const PROPS = ['pt', 'ecut', 'thMax', 'mirrorY', 'fluReg', 'specMax', 'cspecMax', 'cspecU', 'colW'];")])
patch('src/bench.js', [("for (const k of ['mirrorY', 'ecut', 'thMax', 'fluReg', 'cspecMax', 'cspecU']) if (wo[k] !== undefined) W[k] = wo[k];", "for (const k of ['mirrorY', 'ecut', 'thMax', 'fluReg', 'cspecMax', 'cspecU', 'colW']) if (wo[k] !== undefined) W[k] = wo[k];")])
patch('src/linac.js', [
 ("world: { plane: true, ecut: 0.3, cspecMax: e0 * 1.02, cspecU: 0.97 },", "world: { plane: true, ecut: 0.5, cspecMax: e0 * 1.02, cspecU: 0.97, colW: 0.08 },"),
 ("if (o.filter) { const t = { mv6: 2.2, mv10: 3.0, mv15: 3.6, mv18: 4.2 }[o.beam], r = 2.6; ops.push(['poly', 'copper', [[13, yc - r], [13.3, yc - r], [13.3, yc + r], [13, yc + r], [13 - t, yc]]]); }",
  "if (o.filter) { const t = o.height || { mv6: 2.2, mv10: 3.0, mv15: 3.6, mv18: 4.2 }[o.beam], r = o.radius || 2.6; ops.push(['poly', 'copper', [[13, yc - r], [13.3, yc - r], [13.3, yc + r], [13, yc + r], [13 - t, yc]]]); }"),
])
print('ok')
