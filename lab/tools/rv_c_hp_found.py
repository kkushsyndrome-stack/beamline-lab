"""Independent recomputation for the c_hp_found review (examiner's own script).
Run: py -3 tools/rv_c_hp_found.py   Prints every recomputed value; exit code 1 if any check fails.
Constants are entered here from scratch (not imported from the author's script)."""
import math, sys
ok = True
def eq(name, got, want, tol=0.01):
    global ok
    good = abs(got - want) <= tol * max(abs(want), 1e-300)
    ok &= good
    print(('ok   ' if good else 'FAIL ') + name + ': ' + format(got, '.5g') + ' vs ' + format(want, '.5g'))
NA = 6.02214076e23; yr = 365.2422 * 86400; ln2 = math.log(2)

# ---- hpnuclides lesson
eq('He-4 B MeV', (2*1.00782503 + 2*1.00866492 - 4.00260325)*931.494, 28.3, 0.005)
eq('He-4 B/A', (2*1.00782503 + 2*1.00866492 - 4.00260325)*931.494/4, 7.07, 0.005)
lamCo = ln2/(5.27*yr)
eq('Co-60 lambda', lamCo, 4.17e-9); eq('Co-60 Bq/g', lamCo*NA/59.93, 4.19e13); eq('Co-60 Ci/g', lamCo*NA/59.93/3.7e10, 1130, 0.01)
eq('seven half-lives %', 100*0.5**7, 0.8, 0.03); eq('one mean life %', 100*math.exp(-1), 36.8, 0.005); eq('mean life/T1/2', 1/ln2, 1.44, 0.005)
l1, l2 = ln2/66.0, ln2/6.0
eq('Mo lambda', l1, 0.0105); eq('Tc lambda', l2, 0.1155)
tm = math.log(l2/l1)/(l2 - l1); eq('t max', tm, 22.8); eq('ratio no branching', l2/(l2-l1), 1.10); eq('ratio with branching', 0.875*l2/(l2-l1), 0.9625, 0.001)
A = lambda t: 0.875*10*l2/(l2-l1)*(math.exp(-l1*t) - math.exp(-l2*t))
eq('p01 Tc 24 h', A(24), 6.88, 0.003); eq('p01 Tc at tmax', A(tm), 6.88, 0.003); eq('p01 Mo 24 h', 10*math.exp(-l1*24), 7.77, 0.003)
eq('p01 ratio 24 h', A(24)/(10*math.exp(-l1*24)), 0.885, 0.003)
eq('p01 e^-l1t', math.exp(-l1*24), 0.7773, 0.001); eq('p01 e^-l2t', math.exp(-l2*24), 0.0625, 0.001)
eq('P-32 range cm (E/2 rule)', 1.71/2, 0.86, 0.01); eq('P-32 brems %', 3.5e-4*6*1.71*100, 0.36, 0.01)
# CSDA check of beta range in water (Katz-Penfold) for the "about 1 cm" statements
def katz(E): return 0.412*E**(1.265 - 0.0954*math.log(E))
print('info Katz-Penfold range P-32 1.71 MeV g/cm2', round(katz(1.71), 3), ' Y-90 2.28 MeV', round(katz(2.28), 3), ' acrylic (1.18 g/cm3) Y-90 cm', round(katz(2.28)/1.18, 2))
N10 = 10*NA/58.93; R10 = N10*37e-24*2e13
eq('10 g Co atoms', N10, 1.02e23); eq('R 10 g', R10, 7.6e13); f30 = 1-math.exp(-lamCo*30*86400); eq('30 d factor', f30, 0.0107); eq('30 d TBq', R10*f30/1e12, 0.81)
eq('K-40 Bq/g K', ln2/(1.248e9*yr)*NA/39.0983*1.17e-4, 31.7); eq('K-40 adult kBq', 140*ln2/(1.248e9*yr)*NA/39.0983*1.17e-4/1e3, 4.4)
# new counting statistics paragraph
Rg, Rb = 900/300, 400/600
sg = math.sqrt(900/300**2 + 400/600**2); eq('net rate', Rg-Rb, 2.333, 0.001); eq('sigma net', sg, 0.1054, 0.002); eq('rel %', 100*sg/(Rg-Rb), 4.5, 0.01)
eq('A from net rate Bq (eff 0.20 yield 0.85)', (Rg-Rb)/(0.20*0.85), 13.7, 0.01)
eq('time for 1.0 TBq to 1 GBq Co-60 years', math.log(1000)/lamCo/yr, 52.5, 0.005)
# questions
eq('q001 mCi Bq', 3.7e7, 3.7e7)
eq('q005 330 min fraction', 0.5**(330/109.8), 0.1245, 0.003); eq('q005 740 MBq', 740*0.5**(330/109.8), 92.1, 0.003)
eq('q005 wrong hours 714', 740*0.5**(5.5/109.8), 714, 0.003); eq('q005 330/109.8', 330/109.8, 3.006, 0.001)
eq('q009 2 half-lives', 1-0.25, 0.75); eq('q009 3', 1-0.125, 0.875)
eq('q010 4.4 kBq', 140*31.7, 4438, 0.001)
eq('p02 N', 5.0*NA/58.93, 5.11e22); R5 = 5.0*NA/58.93*37e-24*1e13; eq('p02 R', R5, 1.89e13)
fr = 1-math.exp(-ln2*1.0/5.27); eq('p02 fraction', fr, 0.123, 0.003); eq('p02 A TBq', R5*fr/1e12, 2.33, 0.005)
eq('p02 kerma Gy/h', R5*fr/1e6*0.31/1e6, 0.72, 0.01); eq('p02 years to 1 GBq', 5.27/ln2*math.log(R5*fr/1e9), 59.0, 0.005)
eq('p02 half-lives', math.log2(R5*fr/1e9), 11.2, 0.01)
lI = ln2/(8.02*24); fI = math.exp(-lI*117); eq('p03 hours', 4*24+21, 117); eq('p03 factor', fI, 0.656, 0.002); eq('p03 A', 1850*fI, 1214, 0.002)
eq('p03 conc', 1850*fI/2.5, 485.6, 0.002); eq('p03 volume', 555/(1850*fI/2.5), 1.143, 0.002); eq('p03 vial left', 1850*fI-555, 659, 0.003)
eq('p03 naive vol', 555/740, 0.750, 0.001); eq('p03 delivered', 0.75*1850*fI/2.5, 364, 0.003); eq('p03 %', 100*0.75*1850*fI/2.5/555, 65.6, 0.005)

# ---- hpquantities lesson
eq('Psi', 3e8*1.602177e-13, 4.8e-5, 0.003); eq('R in mGy', 2.58e-4*33.97*1e3, 8.76, 0.002)
eq('mu from HVL 0.65', ln2/0.65, 1.07, 0.005); eq('4 HVL %', 100*0.5**(2.6/0.65), 6.25, 0.001); eq('TVL/HVL', math.log(10)/ln2, 3.32, 0.001)
eq('K_col mGy', 1e9*1.25*0.0267*1.602177e-13*1e3*1e3, 5.3, 0.01)
eq('C-12 max loss %', 100*4*12/13**2, 28, 0.02); eq('Fe-56', 100*4*56/57**2, 7, 0.03); eq('5 MeV after C', 5*(1-4*12/13**2), 3.6, 0.01)
eq('wT sum 103', 6*0.12 + 0.08 + 4*0.04 + 4*0.01, 1.0, 1e-9); eq('wT sum NRC', 0.25+0.15+0.12+0.12+0.03+0.03+0.30, 1.0, 1e-9)
eq('lesson H alpha+gamma', 2*20 + 10, 50); eq('lesson E', 10*0.12 + 20*0.04 + 5*0.12, 2.6, 1e-9)
eq('20.1004 5e8', 5e8/25e6, 20); eq('0.5 MeV 2e7', 2e7/39e6*10, 5.1, 0.01)
phi = 1e9*2/(4*math.pi*100**2); eq('Co-60 phi', phi, 1.59e4, 0.003)
kr = phi*1.25*0.0267*1.602177e-13*1e3; eq('Co-60 Gy/s', kr, 8.5e-8, 0.005); eq('Co-60 uGy/h per GBq', kr*3600*1e6, 306, 0.005)
eq('Am-Be phi', 1e6/(4*math.pi*1e4), 7.96, 0.002); eq('Am-Be uSv/h', 1e6/(4*math.pi*1e4)/25e6*3600*1e4, 11.5, 0.005)
eq('q015', 20*1.5 + 8, 38); eq('q015 d1', 1.5+8, 9.5); eq('q015 d3', 20*8+1.5*0, 160) if False else None
eq('q015 wrong 190', 20*(1.5+8), 190); eq('q016', 0.04*40 + 0.12*15 + 0.12*10, 4.6, 1e-9); eq('q016 mean', (40+15+10)/3, 21.7, 0.002)
eq('q020', 1e8/25e6*10, 40); eq('q020 inverse', 25e6/1e8*10, 2.5)
eq('p04 n05', 2.0e7/39e6*10, 5.13, 0.002); eq('p04 th', 4.9e8/980e6*10, 5.00, 0.001); tot = 3.0 + 2.0e7/39e6*10 + 4.9e8/980e6*10
eq('p04 total', tot, 13.13, 0.001); eq('p04 %limit', 100*tot/50, 26.3, 0.003); eq('p04 neutron share', 100*(tot-3.0)/tot, 77.1, 0.003); eq('p04 ratio to gamma', tot/3.0, 4.4, 0.01)
K1 = 40e3*0.31; eq('p05 1 m uGy/h', K1, 12400, 1e-6); eq('p05 3 m', K1/9, 1378, 0.001); eq('p05 H', 1.1*K1/9, 1516, 0.001)
eq('p05 stay min', 100/(1.1*K1/9)*60, 3.96, 0.005); eq('p05 d', math.sqrt(1.1*K1/7.5), 42.6, 0.002)
eq('p06 x', math.log(1000/7.5)/1.2, 4.08, 0.002); eq('p06 HVL', ln2/1.2, 0.578, 0.002); eq('p06 TVL', math.log(10)/1.2, 1.92, 0.003)
eq('p06 n HVL', math.log(1000/7.5)/1.2/(ln2/1.2), 7.06, 0.002); eq('p06 n TVL', math.log10(1000/7.5), 2.125, 0.002)
eq('p06 build-up', 2.0*7.5, 15); eq('p06 extra', ln2/1.2, 0.58, 0.005); eq('p06 total', math.log(1000/7.5/1)/1.2 + ln2/1.2, 4.66, 0.002)
# new committed and collective paragraph
eq('collective', 200*1.5e-3, 0.30, 0.001)
eq('committed example', 50*0.0005, 0.025, 1e-9)

# ---- hpbioeffects lesson
eq('LQ lesson', math.exp(-0.2*2 - 0.02*4), 0.62, 0.01); eq('LQ 6 Gy', math.exp(-0.25*6 - 0.025*36), 0.091, 0.01); eq('clonogens', 1e6*math.exp(-2.4), 9.1e4, 0.01)
eq('risk 12 mSv', 0.05*0.012, 6e-4, 1e-9); eq('1 in', 1/(0.05*0.012), 1667, 0.001); eq('excess 2000', 2000*0.05*0.012, 1.2, 1e-9)
eq('sd', math.sqrt(2000*0.2*0.8), 17.9, 0.005); eq('p07 excess/sd', 1.2/math.sqrt(320), 0.067, 0.01)
eq('N 5e-4', 8*0.2*0.8/(5e-4)**2, 5.12e6, 0.001); eq("p07 N 6e-4", 8*0.2*0.8/(6e-4)**2, 3.56e6, 0.002)
# derivation of N: two groups, SE of difference = sqrt(2p(1-p)/N); two SE = dp
N = 8*0.2*0.8/(5e-4)**2; eq('derivation check', 2*math.sqrt(2*0.2*0.8/N), 5e-4, 1e-9)
eq('q025', 0.05*0.020, 1e-3, 1e-9); eq('q025 200 mSv', 0.05*0.2, 0.01, 1e-9); eq('q025 2 mSv', 0.05*0.002, 1e-4, 1e-9)
eq('q028', math.exp(-0.3*3 - 0.03*9), 0.31, 0.01); eq('q028 alpha only', math.exp(-0.9), 0.41, 0.01); eq('q028 one Gy', math.exp(-0.3), 0.74, 0.01)
eq('q028 beta 0.3 slip', math.exp(-0.9 - 0.3*9), 0.027, 0.02); eq('q028 -3.6', math.exp(-3.6), 0.027, 0.02)
eq('30 mSv detriment', 0.05*0.030, 1.5e-3, 1e-9); eq('2.4 mSv/y', 0.05*0.0024, 1.2e-4, 1e-9)
eq('foetal', 0.05*7, 0.35, 1e-9); eq('foetal % of 100 mGy', 0.35/100*100, 0.35, 1e-9)
eq('mutation illustration %', 0.030/1.0*100, 3.0, 1e-9)
D1 = (-0.25 + math.sqrt(0.25**2 + 4*0.025*math.log(1e7)))/(2*0.025)
eq('p08 ln 1e7', math.log(1e7), 16.118, 0.001); eq('p08 D', D1, 20.9, 0.003); eq('p08 check', 0.25*D1 + 0.025*D1**2, math.log(1e7), 1e-9)
eq('p08 S4', math.exp(-1.4), 0.247, 0.003); eq('p08 survivors', 1e7*math.exp(-1.4), 2.47e6, 0.003); eq('p08 S2', math.exp(-0.6), 0.549, 0.002)
eq('p08 2x2', math.exp(-0.6)**2, 0.301, 0.002); eq('p08 lost %', 100*(1-math.exp(-1.4)), 75.3, 0.003)
print('ALL OK' if ok else 'SOME CHECK FAILED'); sys.exit(0 if ok else 1)
