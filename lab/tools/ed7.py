import io,sys
def patch(p, pairs):
    s=io.open(p,encoding='utf-8').read()
    for a,b in pairs:
        if s.count(a)!=1: print('COUNT',s.count(a),p,a[:80]); sys.exit(1)
        s=s.replace(a,b)
    io.open(p,'w',encoding='utf-8',newline='\n').write(s)
patch('src/page.html', [
 (".field > label, .field > .legend { font-family: var(--font-d); font-weight: 600; font-size: 11.5px; letter-spacing: .09em; text-transform: uppercase; color: var(--ink-3); }",
  ".field > label, .field > .legend, .readout .legend { font-family: var(--font-d); font-weight: 600; font-size: 12.5px; letter-spacing: .03em; text-transform: none; color: var(--ink-3); }"),
])
patch('src/quiz.js', [("const grid = h('div', { class: 'grid' },\n      mode('Ten questions',", "const grid = h('div', { class: 'grid', style: 'grid-template-columns:repeat(auto-fit,minmax(min(100%,330px),1fr))' },\n      mode('Ten questions',")])
print('ok')
