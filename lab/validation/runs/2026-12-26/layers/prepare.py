"""Extract public NIST numerical inputs and preserve the independent transport code.
Run from the repository root. No HTML or proprietary source is copied.
"""
from pathlib import Path
import hashlib, importlib.util, json, platform, shutil
import numpy as np

ROOT = Path(__file__).resolve().parents[5]
OUT = Path(__file__).resolve().parent
REF = ROOT / 'lab/briefs/stage/models/mod-hpdose/referee'
spec = importlib.util.spec_from_file_location('original_mc', REF / 'mc.py')
mc = importlib.util.module_from_spec(spec); spec.loader.exec_module(mc)
tables = {k: [x.tolist() for x in v] for k, v in mc.TAB.items()}
tables['air'] = [mc.AE.tolist(), mc.AM.tolist()]
(OUT / 'transport_inputs.json').write_text(json.dumps(tables, indent=2)+'\n')
source = (REF / 'mc.py').read_text()
start = source.index('W = ')
end = source.index('def kerma(')
replacement = '''import json
from pathlib import Path
_data = json.loads(Path(__file__).with_name('transport_inputs.json').read_text())
RHO = {'lead': 11.35, 'iron': 7.874, 'concrete': 2.3, 'tungsten': 19.3}
TAB = {k: tuple(np.array(x) for x in _data[k]) for k in RHO}
AE, AM = (np.array(x) for x in _data['air'])
def mus(mat, E):
    l, i, t = TAB[mat]; x = np.log(E); return np.exp(np.interp(x, l, t)) * RHO[mat], np.exp(np.interp(x, l, i)) * RHO[mat]
'''
(OUT / 'transport.py').write_text(source[:start]+replacement+source[end:])
shutil.copyfile(ROOT / 'lab/local/finish/layer_ref.jsonl', OUT / 'original16.jsonl')
shutil.copyfile(ROOT / 'lab/local/finish/check_layers.py', OUT / 'original16_generator.py')
paths = [REF/'mc.py', ROOT/'lab/local/finish/check_layers.py', ROOT/'lab/local/finish/layer_ref.jsonl']
paths += [REF/'web'/f for f in ('xcom_82.html','xcom_74.html','xcom_26.html','xcom_conc.html','air.html')]
manifest = {'python':platform.python_version(),'numpy':np.__version__, 'source_files':{str(p.relative_to(ROOT)).replace('\\','/'):hashlib.sha256(p.read_bytes()).hexdigest() for p in paths}, 'links':{'XCOM':'https://physics.nist.gov/PhysRefData/Xcom/html/xcom1.html','XCOM_method':'https://physics.nist.gov/PhysRefData/Xcom/Text/intro.html','air':'https://physics.nist.gov/PhysRefData/XrayMassCoef/ComTab/air.html'},'extraction':'Arrays preserve the original parser output in natural logarithms: material arrays [ln E (MeV), ln incoherent mass coefficient (cm2/g), ln total without coherent mass coefficient (cm2/g)]; air [ln E, ln mu_en/rho]. Duplicate edge energies retain original perturbations.'}
(OUT/'input_provenance.json').write_text(json.dumps(manifest,indent=2)+'\n')
print('Prepared independent transport snapshot and numerical inputs:', OUT)
