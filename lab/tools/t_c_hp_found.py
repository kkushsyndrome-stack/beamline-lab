"""Arithmetic checks for the package c_hp_found (modules hpnuclides, hpquantities, hpbioeffects).
Run: py -3 tools/t_c_hp_found.py        Prints every computed value used in lessons and questions; exit code 1 if a check fails.
Then, if bank/q_c_hp_found.json exists, checks that each worked-problem answer and key multiple-choice option holds the computed number.
It does not write the question bank."""
import math, sys, json, os
ln2 = math.log(2); yr = 365.25*86400; NA = 6.022e23
V = {}          # name -> computed value
bad = []
def chk(name, got, want, tol=0.01):
    V[name] = got
    ok = abs(got - want) <= tol*abs(want)
    print(('ok   ' if ok else 'FAIL ') + name + ': ' + format(got, '.5g') + ' (stated ' + format(want, '.5g') + ')')
    if not ok: bad.append(name)

# ---------- hpnuclides: lesson numbers
u = 931.494
BE = (2*1.007825 + 2*1.008665 - 4.002603)*u
chk('He-4 binding energy MeV', BE, 28.3); chk('He-4 BE per nucleon MeV', BE/4, 7.07)
lamco = ln2/(5.27*yr)
chk('Co-60 specific activity Bq/g', lamco*NA/59.93, 4.19e13, 0.01); chk('Co-60 specific activity Ci/g', lamco*NA/59.93/3.7e10, 1130, 0.01)
chk('Co-60 lambda /s', lamco, 4.17e-9, 0.01)
l1, l2 = ln2/66.0, ln2/6.0
chk('Mo/Tc lambda1 /h', l1, 0.0105, 0.01); chk('Mo/Tc lambda2 /h', l2, 0.1155, 0.01)
tmax = math.log(l2/l1)/(l2 - l1)
chk('Tc-99m time of maximum h', tmax, 22.8, 0.01)
chk('transient equilibrium ratio', l2/(l2 - l1), 1.10, 0.01)
def tc(t, A0=10.0, b=0.875): return b*A0*l2/(l2 - l1)*(math.exp(-l1*t) - math.exp(-l2*t))
chk('Tc-99m at 24 h GBq (p01)', tc(24), 6.88, 0.005); chk('Tc-99m max GBq (p01)', tc(tmax), 6.88, 0.005)
chk('Mo-99 at 24 h GBq (p01)', 10*math.exp(-l1*24), 7.77, 0.005)
chk('A2/A1 at 24 h (p01)', tc(24)/(10*math.exp(-l1*24)), 0.885, 0.01)
chk('equilibrium A2/A1 with branching (p01)', 0.875*l2/(l2 - l1), 0.9625, 0.001)
chk('P-32 beta range cm', 0.5*1.71, 0.86, 0.02)
chk('P-32 bremsstrahlung fraction %', 3.5e-4*6*1.71*100, 0.36, 0.02)
Nco = 10*NA/58.93; R10 = Nco*37e-24*2e13
chk('10 g Co atoms', Nco, 1.02e23, 0.01); chk('10 g Co production rate /s', R10, 7.6e13, 0.01)
f30 = 1 - math.exp(-lamco*30*86400)
chk('30 d fraction of saturation', f30, 0.0107, 0.01); chk('30 d activity TBq', R10*f30/1e12, 0.81, 0.01)
lk = ln2/(1.248e9*yr); sK = lk*NA/39.098*1.17e-4
chk('K-40 Bq per g K', sK, 31.7, 0.01); chk('K-40 adult Bq', 140*sK, 4440, 0.01)
# F-18 (q005)
chk('F-18 fraction after 330 min', math.exp(-ln2*330/109.8), 0.1245, 0.01); chk('F-18 740 MBq after 330 min', 740*math.exp(-ln2*330/109.8), 92.2, 0.01)
chk('F-18 if T taken as 109.8 h', 740*math.exp(-ln2*5.5/109.8), 714, 0.01)
# p02 cobalt activation (5.0 g, 1e13, 1 y)
N5 = 5.0*NA/58.93; R5 = N5*37e-24*1e13; f1 = 1 - math.exp(-lamco*yr); A5 = R5*f1
chk('p02 N atoms', N5, 5.11e22, 0.01); chk('p02 R /s', R5, 1.89e13, 0.01); chk('p02 fraction of saturation', f1, 0.123, 0.01); chk('p02 activity TBq', A5/1e12, 2.33, 0.01)
chk('p02 air kerma rate at 1 m mGy/h', A5/1e6*0.31/1e3, 722, 0.01)
tdec = math.log(A5/1e9)/lamco/yr
chk('p02 years to decay to 1 GBq', tdec, 59.0, 0.01)
chk('p02 kerma rate at 1 m mGy/h when 1 GBq', 1e9/1e6*0.31/1e3, 0.31, 0.01)
# p03 I-131 vial
l131 = ln2/(8.02*24); fr = math.exp(-l131*117); Av = 1850*fr
chk('p03 fraction remaining 117 h', fr, 0.656, 0.01); chk('p03 activity MBq', Av, 1214, 0.01)
chk('p03 concentration MBq/mL', Av/2.5, 485.6, 0.01); chk('p03 volume mL', 555/(Av/2.5), 1.143, 0.01)
chk('p03 vial left MBq', Av - 555, 659, 0.01)
chk('p03 naive volume mL', 555/(1850/2.5), 0.75, 0.01); chk('p03 delivered MBq if naive', 0.75*Av/2.5, 364, 0.01); chk('p03 delivered fraction', 0.75*Av/2.5/555, 0.656, 0.01)

# ---------- hpquantities
chk('1 R in air mGy', 2.58e-4*33.97*1e3, 8.76, 0.005)
chk('Psi J/cm2 (3e8 cm-2, 1 MeV)', 3e8*1.602e-13, 4.8e-5, 0.01)
chk('K_col mGy (1e9, 1.25 MeV, 0.0267)', 1e9*1.25*0.0267*1.602e-13*1000*1e3, 5.3, 0.01)
chk('C-12 max energy loss %', 4*12/13**2*100, 28, 0.02); chk('Fe max loss %', 4*56/57**2*100, 7, 0.03)
chk('5 MeV neutron after C-12 MeV', 5*(1 - 4*12/13**2), 3.6, 0.01)
chk('HVL 0.65 -> mu', ln2/0.65, 1.07, 0.01); chk('4 HVL transmission %', 100/16, 6.25, 0.001); chk('3 HVL %', 100/8, 12.5, 0.001)
chk('Co-60 phi at 1 m for 1 GBq /cm2/s', 1e9*2/(4*math.pi*100**2), 1.59e4, 0.01)
kc = 1e9*2*1.25/(4*math.pi*100**2)*0.0267*1.602e-13*1000
chk('Co-60 air kerma rate Gy/s per GBq', kc, 8.5e-8, 0.01); chk('Co-60 air kerma rate uGy/h per GBq', kc*3600*1e6, 306, 0.01)
chk('Am-Be fluence rate /cm2/s at 1 m', 1e6/(4*math.pi*1e4), 7.96, 0.01); chk('Am-Be uSv/h', 1e6/(4*math.pi*1e4)/25e6*3600*1e4, 11.5, 0.01)
chk('5e8/25e6 rem', 5e8/25e6, 20, 0.001); chk('0.5 MeV 2e7 mSv', 2e7/39e6*10, 5.13, 0.01)
chk('q015 equivalent dose mSv', 1.5*20 + 8, 38, 0.001)
chk('q016 effective dose mSv', 40*0.04 + 15*0.12 + 10*0.12, 4.6, 0.001)
chk('q020 1e8 neutrons mSv', 1e8/25e6*10, 40, 0.001)
chk('wT sum ICRP103', 6*0.12 + 0.08 + 4*0.04 + 4*0.01, 1.0, 0.001)
chk('wT sum NRC', 0.25 + 0.15 + 0.12 + 0.12 + 0.03 + 0.03 + 0.30, 1.0, 0.001)
chk('lesson effective dose mSv', 10*0.12 + 20*0.04 + 5*0.12, 2.6, 0.001)
# p04 neutron + gamma (NRC table): gamma 3.0 mSv; 0.5 MeV 2.0e7 /cm2 (39e6 per rem); thermal 4.9e8 /cm2 (980e6 per rem)
n05 = 2.0e7/39e6*10; nth = 4.9e8/980e6*10
chk('p04 0.5 MeV neutron mSv', n05, 5.13, 0.01); chk('p04 thermal neutron mSv', nth, 5.0, 0.001)
chk('p04 total mSv', 3.0 + n05 + nth, 13.13, 0.005); chk('p04 fraction of 50 mSv %', (3.0 + n05 + nth)/50*100, 26.3, 0.01)
chk('p04 neutron share %', (n05 + nth)/(3.0 + n05 + nth)*100, 77, 0.01)
# p05 Co-60 40 GBq
K1 = 40000*0.31          # uGy/h at 1 m
chk('p05 kerma uGy/h at 1 m', K1, 12400, 0.001); chk('p05 kerma uGy/h at 3 m', K1/9, 1378, 0.001)
chk('p05 H uSv/h at 3 m', K1/9*1.1, 1516, 0.001); chk('p05 stay time min for 100 uSv', 100/(K1/9*1.1)*60, 3.96, 0.005)
chk('p05 distance m for 7.5 uSv/h', math.sqrt(K1*1.1/7.5), 42.6, 0.005)
# p06 lead
mu = 1.2
chk('p06 thickness cm', math.log(1000/7.5)/mu, 4.08, 0.005); chk('p06 HVL cm', ln2/mu, 0.578, 0.005); chk('p06 TVL cm', math.log(10)/mu, 1.92, 0.005)
chk('p06 number of TVL', math.log10(1000/7.5), 2.125, 0.005); chk('p06 extra thickness cm for B=2', ln2/mu, 0.578, 0.005)

# ---------- hpbioeffects
chk('LQ S(2 Gy) a0.2 b0.02', math.exp(-0.2*2 - 0.02*4), 0.62, 0.01)
chk('LQ S(6 Gy) a0.25 b0.025', math.exp(-0.25*6 - 0.025*36), 0.091, 0.01); chk('clonogens survive of 1e6', 1e6*math.exp(-2.4), 9.1e4, 0.01)
chk('risk 12 mSv', 0.05*0.012, 6e-4, 0.001); chk('1 in', 1/(0.05*0.012), 1667, 0.001); chk('excess in 2000', 2000*0.05*0.012, 1.2, 0.001)
chk('baseline cases 2000', 2000*0.2, 400, 0.001); chk('sd baseline', math.sqrt(2000*0.2*0.8), 17.9, 0.01)
chk('q027 N per group 5e-4', 8*0.2*0.8/(5e-4)**2, 5.12e6, 0.01)
chk('p07 N per group 6e-4', 8*0.2*0.8/(6e-4)**2, 3.56e6, 0.01); chk('p07 excess/sd', 1.2/math.sqrt(2000*0.2*0.8), 0.067, 0.02)
chk('q025 20 mSv risk', 0.05*0.020, 1e-3, 0.001)
chk('q028 LQ S(3 Gy) a0.3 b0.03', math.exp(-0.3*3 - 0.03*9), 0.31, 0.01); chk('q028 alpha only', math.exp(-0.9), 0.41, 0.01); chk('q028 exp(-0.3)', math.exp(-0.3), 0.74, 0.01); chk('q028 exp(-3.6)', math.exp(-3.6), 0.027, 0.02)
chk('30 mSv lifetime detriment', 0.05*0.030, 1.5e-3, 0.001)
chk('background risk per year 2.4 mSv', 0.05*0.0024, 1.2e-4, 0.01)
chk('foetal dose mSv', 0.05*7, 0.35, 0.001)
chk('heritable illustration %', 0.030/1.0*100, 3.0, 0.001)
# p08
D1 = (-0.25 + math.sqrt(0.25**2 + 4*0.025*math.log(1e7)))/(2*0.025)
chk('p08 ln(1e7)', math.log(1e7), 16.118, 0.001); chk('p08 dose for 1 survivor Gy', D1, 20.9, 0.005)
chk('p08 S(2 Gy)', math.exp(-0.5 - 0.1), 0.549, 0.005); chk('p08 S(4 Gy)', math.exp(-1 - 0.4), 0.2466, 0.005)
chk('p08 survivors of 1e7 at 4 Gy', 1e7*math.exp(-1.4), 2.47e6, 0.005); chk('p08 S two 2 Gy fractions', math.exp(-0.6)**2, 0.301, 0.005)
chk('p08 killed fraction % at 4 Gy', (1 - math.exp(-1.4))*100, 75.3, 0.005)

# ---------- cross-check with the bank (if present)
here = os.path.dirname(os.path.abspath(__file__)); bp = os.path.join(here, '..', 'bank', 'q_c_hp_found.json')
if os.path.exists(bp):
    bank = json.load(open(bp, encoding='utf8')); by = {q['id']: q for q in bank}
    def has(qid, s, where='ans'):
        q = by[qid]; txt = q[where] if where != 'key' else q['o'][q['a']]
        ok = s in txt
        print(('ok   ' if ok else 'FAIL ') + qid + ' ' + where + ' contains "' + s + '"')
        if not ok: bad.append(qid)
    has('hfa-005', '92', 'key'); has('hfa-006', '1.10', 'key'); has('hfa-010', '4.4 kBq', 'key')
    has('hfa-015', '38 mSv', 'key'); has('hfa-016', '4.6 mSv', 'key'); has('hfa-018', '6.3%', 'key'); has('hfa-020', '40 mSv', 'key')
    has('hfa-025', '1 in 1000', 'key'); has('hfa-027', '5 million', 'key'); has('hfa-028', '0.31', 'key')
    has('hfa-p01', '6.88 GBq'); has('hfa-p02', '2.3 TBq'); has('hfa-p03', '1.14 mL')
    has('hfa-p04', '13.1 mSv'); has('hfa-p05', '4.0 min'); has('hfa-p06', '4.1 cm'); has('hfa-p07', '1.2'); has('hfa-p08', '20.9 Gy')
    ids = [q['id'] for q in bank]; assert len(ids) == len(set(ids))
    cnt = {}
    for q in bank:
        c = cnt.setdefault(q['t'], [0, 0, 0]); c[0 if 'kind' not in q else (1 if q['kind'] == 'sa' else 2)] += 1
    print('counts (mcq, sa, wp):', cnt)
print('FAILED: ' + ', '.join(bad) if bad else 'all checks passed'); sys.exit(1 if bad else 0)
