import io,sys
def patch(p, pairs):
    s=io.open(p,encoding='utf-8').read()
    for a,b in pairs:
        if s.count(a)!=1: print('COUNT',s.count(a),p,a[:80]); sys.exit(1)
        s=s.replace(a,b)
    io.open(p,'w',encoding='utf-8',newline='\n').write(s)
patch('src/linac.js', [
 ("BL.readout('Beam', BEAMS.x.find(b => b[0] === st.beam)[1] + (st.fff ? ', no filter' : '')),", "BL.readout('Beam', BEAMS.x.find(b => b[0] === st.beam)[1]), BL.readout('Flattening filter', st.fff ? 'out' : 'in'),"),
 ("BL.readout('Beam', st.ebeam + ' MeV electrons'),", "BL.readout('Electron beam', st.ebeam + ' MeV'),"),
])
patch('src/page.html', [(".readout b { font-family: var(--font-m); font-weight: 500; font-size: 19px; font-variant-numeric: tabular-nums; letter-spacing: -.01em; white-space: nowrap; }", ".readout b { font-family: var(--font-m); font-weight: 500; font-size: 19px; font-variant-numeric: tabular-nums; letter-spacing: -.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }")])
print('ok')
