import io,sys
def patch(p, pairs):
    s=io.open(p,encoding='utf-8').read()
    for a,b in pairs:
        if s.count(a)!=1: print('COUNT',s.count(a),p,a[:80]); sys.exit(1)
        s=s.replace(a,b)
    io.open(p,'w',encoding='utf-8',newline='\n').write(s)
patch('src/assign.js', [
 ("const T = /*__TRUTH__*/{};", "const T = { dmaxCo: 0.67, betaCo: 1.004, gCo: 0.22, dmax18: 4.1, g18: 2.0, dmax6: 1.65, d10: 66.3, r2010: 0.576, d10ssd80: 65.2, r50e9: 3.75, rpe9: 4.41, r90e9: 3.07, spr18: 1.089,\n    r150: 15.8, rBone: 14.43, rLung: 20.28, ere0: 57.4, ere15: 75.3, t10: 9.67, t20: 0.864, t30: 0.08 /*__HEAD__*/ };"),
 ("  BL.ASSIGNMENTS = A;", "  if (T.flatOut === undefined) A.splice(A.findIndex(a => a.id === 'head'), 1);   // waits for its reference answers\n  BL.ASSIGNMENTS = A;"),
])
print('ok')
