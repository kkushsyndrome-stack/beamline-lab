"""Run from lab. Fetch official NIST form, POST result and composition; parse six rows."""
from pathlib import Path
import requests, re, json, hashlib, datetime
p=Path(__file__).resolve().parent
s=requests.Session()
urls={"nist-form.html":"https://physics.nist.gov/PhysRefData/Star/Text/PSTAR-t.html", "nist-water-composition.html":"https://physics.nist.gov/cgi-bin/Star/compos.pl?matno=276"}
meta=[]
for name,url in urls.items():
    r=s.get(url,timeout=45);r.raise_for_status()
    meta.append(dict(file=name,url=r.url,status=r.status_code,sha256=hashlib.sha256(r.content).hexdigest()))
url='https://physics.nist.gov/cgi-bin/Star/ap_table-t.pl'
payload=dict(prog='PSTAR',matno='276',Energies='10\n50\n100\n150\n200\n250',ShowDefault='on')
r=s.post(url,data=payload,timeout=45);r.raise_for_status()
meta.append(dict(file='nist-post-response.html',url=r.url,method='POST',payload=payload,status=r.status_code,sha256=hashlib.sha256(r.content).hexdigest()))
rows=[]
for line in re.split(r'<br\s*/?>',r.text):
    vals=line.split()
    if len(vals)==7:
        try: nums=list(map(float,vals))
        except ValueError: continue
        if nums[0] in [10,50,100,150,200,250]: rows.append(dict(energy_MeV=nums[0],electronic_MeV_cm2_g=nums[1],total_MeV_cm2_g=nums[3],csda_g_cm2=nums[4],projected_g_cm2=nums[5]))
assert len(rows)==6,rows
# Yeap et al., Table 1: direct measured PTW water-tank columns ONLY, not calibrated MLFC.
measured=[(70.2,3.992,4.025,4.04),(81.8,5.319,5.361,5.382),(94.6,6.92,6.976,6.999),(116.4,10.038,10.111,10.142),(142.4,14.373,14.49,14.534),(150.2,15.762,15.89,15.943),(168.0,19.153,19.325,19.386),(187.5,23.202,23.39,23.461),(208.3,27.898,28.084,28.167),(228.7,32.778,33.003,33.099)]
reference=dict(nist=rows,measured=[dict(energy_MeV=e,peak_cm=pk,r90_cm=r90,r80_cm=r80) for e,pk,r90,r80 in measured],measured_source='https://journals.sagepub.com/doi/10.1177/15330338241262610',measured_table=1,measured_note='PTW MP3 water tank and PTW 34089 ionization chamber, Table 1; manually transcribed and checked against publisher full text. Nominal beamline energies. No water-tank uncertainties given in table.')
(p/'references.json').write_text(json.dumps(reference,indent=2)+'\n')
(p/'fetch-provenance.json').write_text(json.dumps(dict(retrieved_utc=datetime.datetime.now(datetime.timezone.utc).isoformat(),requests_version=requests.__version__,sources=meta),indent=2)+'\n')
print(json.dumps(rows,indent=2))
