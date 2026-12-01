import io,sys
def patch(p, pairs):
    s=io.open(p,encoding='utf-8').read()
    for a,b in pairs:
        if s.count(a)!=1: print('COUNT',s.count(a),p,a[:80]); sys.exit(1)
        s=s.replace(a,b)
    io.open(p,'w',encoding='utf-8',newline='\n').write(s)
patch('src/linac.js', [
 ("if (o.filter) { const t = o.height || { mv6: 2.2, mv10: 3.0, mv15: 3.6, mv18: 4.2 }[o.beam], r = o.radius || 2.6; ops.push(['poly', 'copper', [[13, yc - r], [13.3, yc - r], [13.3, yc + r], [13, yc + r], [13 - t, yc]]]); }\n    else ops.push(['mat', 'copper', 13, 13.2, yc - 2.6, yc + 2.6]);",
  """if (o.filter) {
      // the filter: thickness of copper against distance from the axis, on a 2 mm plate
      const sh = o.shape || SHAPES[o.beam], pts = [];
      for (let i = sh.length - 1; i >= 0; i--) pts.push([13 - sh[i][1], yc - sh[i][0]]);
      for (let i = 1; i < sh.length; i++) pts.push([13 - sh[i][1], yc + sh[i][0]]);
      ops.push(['poly', 'copper', pts]);
    }
    ops.push(['mat', 'copper', 13, 13.2, yc - 4, yc + 4]);"""),
 ("  const E0 = { mv6: 6.6, mv10: 10.5, mv15: 14, mv18: 19 };", "  const E0 = { mv6: 6.6, mv10: 10.5, mv15: 14, mv18: 19 };\n  // [distance from the axis, thickness] in cm, tuned so that a 40 cm field comes out flat on this bench\n  const SHAPES = /*__SHAPES__*/{ mv6: [[0, 1.5], [3, 0]], mv10: [[0, 2.2], [3, 0]], mv15: [[0, 2.8], [3, 0]], mv18: [[0, 3.2], [3, 0]] };"),
])
print('ok')
