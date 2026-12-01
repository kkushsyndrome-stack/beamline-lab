import io,sys
p='src/page.html'; s=io.open(p,encoding='utf-8').read()
a=".row > .grow { flex: 1; min-width: 0; }"
b=".row > .grow { flex: 1; min-width: 0; }\n.row > div.grow { flex: 1 1 260px; }"
assert s.count(a)==1
s=s.replace(a,b)
io.open(p,'w',encoding='utf-8',newline='\n').write(s); print('ok')
