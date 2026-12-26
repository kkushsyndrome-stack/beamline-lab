"""Reproduce all 16 historical values, plus finite-value/primary lower-bound checks."""
from pathlib import Path
import importlib.util, json
import numpy as np
import transport as mc

OUT=Path(__file__).resolve().parent
ROOT=OUT.parents[4]
spec=importlib.util.spec_from_file_location('upstream_mc', ROOT/'lab/briefs/stage/models/mod-hpdose/referee/mc.py')
upstream=importlib.util.module_from_spec(spec); spec.loader.exec_module(upstream)
checks=[]
for mat in mc.RHO:
    checks.append(dict(check='extracted_table_exact',material=mat,passed=all(np.array_equal(a,b) for a,b in zip(mc.TAB[mat],upstream.TAB[mat]))))
checks.append(dict(check='air_table_exact',passed=np.array_equal(mc.AE,upstream.AE) and np.array_equal(mc.AM,upstream.AM)))
rng=np.random.default_rng(261226)
rows=[json.loads(x) for x in (OUT/'original16.jsonl').read_text().splitlines()]
for p in rows:
    a,s=mc.shells(p['E'],[(p['inner'],p['cm']),('concrete',20.)],p['N'],rng)
    checks.append(dict(check='historical_seed_replay',inner=p['inner'],E=p['E'],mean=float(a[0]),SE=float(s[0]),mean_abs_difference=abs(float(a[0])-p['mean']),SE_abs_difference=abs(float(s[0])-p['SE']),passed=abs(float(a[0])-p['mean'])<1e-15 and abs(float(s[0])-p['SE'])<1e-15))
for p in [json.loads(x) for x in (OUT/'fresh_mc.jsonl').read_text().splitlines()]:
    tau=float(mc.mus(p['inner'],np.array([p['E']]))[0][0]*p['cm']+mc.mus('concrete',np.array([p['E']]))[0][0]*p['concrete_cm'])
    primary=float(np.exp(-tau))
    checks.append(dict(check='fresh_primary_bound_finite',case=p['case'],primary=primary,mean=p['mean'],passed=bool(np.isfinite(p['mean']) and np.isfinite(p['SE']) and primary<=p['mean']<=1 and p['SE']>0)))
result=dict(checks=checks,passed=sum(c['passed'] for c in checks),total=len(checks),tolerance_historical_absolute=1e-15)
(OUT/'checks.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps(result,indent=2))
assert result['passed']==result['total']
