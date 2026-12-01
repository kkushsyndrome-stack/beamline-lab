import io,sys
def patch(p, pairs):
    s=io.open(p,encoding='utf-8').read()
    for a,b in pairs:
        if s.count(a)!=1: print('COUNT',s.count(a),p,a[:80]); sys.exit(1)
        s=s.replace(a,b)
    io.open(p,'w',encoding='utf-8',newline='\n').write(s)
patch('src/page.html', [(".linac-fig svg { display: block; width: 100%; height: auto; }", ".linac-fig { overflow-x: auto; }\n.linac-fig svg { display: block; width: 100%; height: auto; }\n.linac-fig svg.wide { min-width: 660px; }")])
patch('src/linac.js', [("const svg = S('svg', { viewBox: '0 66 960 434', role: 'img',", "const svg = S('svg', { viewBox: '0 66 960 434', class: 'wide', role: 'img',")])
print('ok')
