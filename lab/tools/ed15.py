import io,sys
p='src/page.html'; s=io.open(p,encoding='utf-8').read()
a=".btn:hover:not(:disabled) { border-color: var(--ink-3); }"
b=".btn, a.btn { color: var(--ink); text-decoration: none; }\n.btn:hover:not(:disabled) { border-color: var(--ink-3); }"
assert s.count(a)==1; s=s.replace(a,b)
a2=".btn.primary { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }"
assert s.count(a2)==1; s=s.replace(a2, ".btn.primary, a.btn.primary { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }")
io.open(p,'w',encoding='utf-8',newline='\n').write(s); print('ok')
