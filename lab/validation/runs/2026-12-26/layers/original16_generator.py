from pathlib import Path
import sys, json
sys.path.insert(0,str(Path('briefs/stage/models/mod-hpdose/referee').resolve()))
import mc
import numpy as np
# Additional prospective points between the four historical two-shell cases.
rng=np.random.default_rng(261226)
for mat in ('lead','tungsten'):
 for E,cm in [(0.316,0.5),(0.468,2.),(0.661655,2.),(1.25,4.),(.4,1.),(.55,1.5),(.8,3.),(1.,3.)]:
  a,s=mc.shells(E, [(mat,cm), ('concrete',20.)],80000,rng)
  print(json.dumps(dict(inner=mat,E=E,cm=cm,mean=a[0],SE=s[0],N=80000)),flush=True)
