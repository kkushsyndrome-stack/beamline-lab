"""Run from lab: python validation/runs/2026-12-27/proton/summarize.py"""
from pathlib import Path
import json, statistics
p=Path(__file__).resolve().parent
def summarize(name):
 d=json.loads((p/name).read_text())
 rows=[]
 for e in sorted(set(r['energy_MeV'] for r in d['runs'])):
  a=[r for r in d['runs'] if r['energy_MeV']==e]
  rows.append(dict(energy_MeV=e,measured_r80_cm=a[0]['r80_cm']-a[0]['delta_r80_mm']/10,engine_r80_mean_cm=statistics.mean(r['r80_cm'] for r in a),seed_sd_mm=10*statistics.stdev(r['r80_cm'] for r in a),residual_mm=statistics.mean(r['delta_r80_mm'] for r in a)))
 return rows
out=dict(coarse=summarize('comparison.json'),fine=summarize('comparison-fine.json'))
(p/'after.json').write_text(json.dumps(out,indent=2)+'\n')
