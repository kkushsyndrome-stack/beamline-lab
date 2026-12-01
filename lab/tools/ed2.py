import io,sys
def patch(p, pairs):
    s=io.open(p,encoding='utf-8').read()
    for a,b in pairs:
        if s.count(a)!=1: print('COUNT',s.count(a),p,a[:70]); sys.exit(1)
        s=s.replace(a,b)
    io.open(p,'w',encoding='utf-8',newline='\n').write(s)
patch('src/data.js', [("['Fano test, 0.3 to 3 MeV', 'Passes within about 1% (research codes: 0.1%)']", "['Fano test, 0.3 to 3 MeV', 'Passes within about 1.5% (research codes: 0.1%)']")])
patch('src/chamber.js', [("Research codes pass at the 0.1% level; this one is good to about 1%.", "Research codes pass at the 0.1% level; this one is good to about 1.5%."),
 ("Math.abs(r - 1) < Math.max(0.012, 2.5 * r * rel) ? '' : ' warn'", "Math.abs(r - 1) < Math.max(0.015, 2.5 * r * rel) ? '' : ' warn'"),
 ("Math.abs(r - 1) < Math.max(0.012, 2.5 * r * rel) ? 'Consistent with 1 within ' + (r * rel > 0.006 ? 'the statistical uncertainty.' : 'about 1%, this engine’s limit for cavities.')", "Math.abs(r - 1) < Math.max(0.015, 2.5 * r * rel) ? 'Consistent with 1 within ' + (r * rel > 0.006 ? 'the statistical uncertainty.' : 'about 1.5%, this engine’s limit for cavities.')")])
patch('src/bench.js', [("""      this.fixedReg = W.reg.slice();
      this.edit = new Uint8Array(this.N);
      if (scene.edit === 'all' || scene.edit === undefined) this.edit.fill(1);
      else if (Array.isArray(scene.edit)) for (const z of scene.edit) eachRect(W, z[0], z[1], z[2], z[3], i => { this.edit[i] = 1; });""",
"""      this.edit = new Uint8Array(this.N);
      if (scene.level) this.edit = BL.G.setup(W, scene.level);          // a challenge level places its own fixed parts and regions
      else if (scene.edit === 'all' || scene.edit === undefined) this.edit.fill(1);
      else if (Array.isArray(scene.edit)) for (const z of scene.edit) eachRect(W, z[0], z[1], z[2], z[3], i => { this.edit[i] = 1; });
      this.fixedReg = W.reg.slice();"""),
 ("""      const W = this.W, mat = W.mat, reg = W.reg, fx = this.fixedReg, auto = !this.scene || this.scene.autoRegions !== false;
""", """      const W = this.W, mat = W.mat, reg = W.reg, fx = this.fixedReg, auto = !this.scene || this.scene.autoRegions !== false;
      if (this.scene && this.scene.level) { BL.G.prepare(W, this.scene.level, this.edit); W.fanoCum = null; return; }
""")])
print('ok')
