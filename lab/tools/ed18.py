import io,sys
p='src/bench.js'; s=io.open(p,encoding='utf-8').read()
a="if (R.name) { const lx = R.at.x0 * SC, ly = R.at.y0 * SC; if (ly > 18 * k) this.label(R.name, lx, ly - 6 * k, R.color); else this.label(R.name, R.at.x1 * SC + SC + 6 * k, ly + 12 * k, R.color); }"
b="""if (R.name) {
          const lx = R.at.x0 * SC, ly = R.at.y0 * SC;
          if (lx > CW - 170 * k) this.label(R.name, lx - 6 * k, ly + 13 * k, R.color, 'right');      // near the right edge: label to the left
          else if (ly > 18 * k) this.label(R.name, lx, ly - 6 * k, R.color);
          else this.label(R.name, R.at.x1 * SC + SC + 6 * k, ly + 12 * k, R.color);
        }"""
assert s.count(a)==1; s=s.replace(a,b)
io.open(p,'w',encoding='utf-8',newline='\n').write(s); print('ok')
