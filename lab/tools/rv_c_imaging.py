"""Independent re-derivation (reviewer) of every number in package c_imaging. Run: py -3 tools/rv_c_imaging.py"""
import math
e = math.exp; ln = math.log; sq = math.sqrt
g = 42.577e6  # Hz/T, 1H (CODATA 42.577478)
def show(n, v): print(f"{n:48s} {v:.5g}")
print('--- imaging fundamentals')
show('contrast 1-exp(-0.02)', 1-e(-0.02))
show('Ug mm (0.6*20/80)', 0.6*20/80); show('M', 100/80)
show('mAs 12 at 180 cm', 12*1.8**2)
show('Nyquist 0.2 mm', 1/(2*0.2)); show('Nyquist 0.25 mm', 1/(2*0.25))
show('noise 3% x sqrt(4)', 3*sq(8/2))
show('depth 130 us (cm)', 1540*130e-6/2*100); show('us per cm', 2*0.01/1540*1e6)
Z0, Zs, Zb = 0.0004, 1.63, 7.8
R = lambda a, b: ((b-a)/(b+a))**2
show('R soft/air', R(Zs, Z0)); show('R soft/bone', R(Zs, Zb))
show('lambda mm 3.5 MHz', 1540/3.5e6*1e3); show('max depth 5 kHz cm', 1540/(2*5000)*100)
show('echo t 8 cm us', 0.16/1540*1e6)
show('atten 16 cm dB', 0.5*3.5*16); show('intensity frac', 10**-2.8)
# p01
m2 = 12*(180/100)**2; out = 45*(100/160)**2; K = out*m2
show('p01 mAs', m2); show('p01 out160', out); show('p01 K uGy', K); show('p01 ESAK', K*1.35)
# p02
pit = 350/2048; show('p02 pitch', pit); show('p02 Nyq', 1/(2*pit))
show('p02 rel noise %', 100/sq(1e4)); show('p02 CNR', 4/1.0)
N = (5/0.04)**2; show('p02 N', N); show('p02 dose +%', (N/1e4-1)*100)
print('--- CT')
show('HU', 1000*(0.209-0.190)/0.190); show('wrong HU /mu', 1000*0.019/0.209)
show('pixel mm', 500/512)
show('noise slice thickness x', sq(5/2.5)); show('noise pitch 1.5', sq(1.5)); show('CTDIvol ratio', 1/1.5)
w = 20/3+2*24/3; v = w/0.8; d = v*40
show('CTDIw', w); show('CTDIvol', v); show('DLP', d); show('E mSv', d*0.015)
# p05
tab = 0.1*24; sp = tab/0.5
show('p05 table/rot', tab); show('p05 speed', sp); show('p05 dwell', 24/sp)
show('p05 pmax 4.0', 0.5/4.5); show('p05 pmax 5.5', 0.5/6.0); show('p05 scan t', 200/sp)
show('p05 dwell requirement 5.5', 5.5+0.5)
# p06
ref = (-2.5, -20, -150); iso = (12.5, -45, -180)
sh = [i-r for i, r in zip(iso, ref)]; print('p06 shift', sh); show('p06 |shift|', sq(sum(s*s for s in sh)))
print('--- MRI')
for B in (0.35, 0.5, 1.5, 2, 3): show(f'Larmor {B} T MHz', g*B/1e6)
show('slice mm', 1000/(g*0.010)*1e3)
for B in (1.5, 3): show(f'fat-water Hz {B} T', 3.5e-6*g*B)
show('fw px 1.5T/217', 3.5e-6*g*1.5/217); show('fw px 3T/200', 3.5e-6*g*3/200)
show('TI STIR', 260*ln(2)); show('TI FLAIR', 4000*ln(2)); show('Mz at TI=T1 (full recov)', 1-2*e(-1))
show('1-exp(-1)', 1-e(-1))
show('polarisation per T at 310 K', 1.054571817e-34*2*math.pi*g/(2*1.380649e-23*310))
S = lambda pd, t1, t2, tr, te: pd*(1-e(-tr/t1))*e(-te/t2)
for nm, tr, te in (('i', 500, 15), ('ii', 4000, 100)):
    a = S(0.8, 1000, 100, tr, te); b = S(1.0, 4000, 2000, tr, te)
    show(f'p07 {nm} GM', a); show(f'p07 {nm} CSF', b); show(f'p07 {nm} C', (a-b)/(a+b))
show('p08 t1', 0.5*256*2); show('p08 t2', 0.5*192)
show('p08 SNR', (256/192)*sq(192*1)/sq(256*2)); show('p08 speedup', 256/96)
G = 200/(g*1e-3); dB = 2e-6*3
show('p09 dB uT', dB*1e6); show('p09 df Hz', g*dB); show('p09 G mT/m', G*1e3)
show('p09 shift mm', dB/G*1e3); show('p09 shift 400', dB/(2*G)*1e3)
show('p09 fw 3T Hz', 3.5e-6*g*3); show('p09 fw px', 3.5e-6*g*3/200)
print('--- nuclear medicine')
show('F18 740 after 120 min', 740*2**(-120/109.77)); show('F18 halflife 109.8', 740*2**(-120/109.8))
show('Teff I131 8.04/80', 1/(1/8.04+1/80)); show('Teff I131 8.02/80', 1/(1/8.02+1/80))
show('Teff mean/sum', (8.04+80)/2); show('ln2 factor', 1/ln(2))
show('TOF 400 ps cm', 3e10*400e-12/2)
show('non-collinearity mm 80 cm', 0.0022*800)
show('20% window lo', 140.5*0.9); show('20% window hi', 140.5*1.1)
# generator
lp = ln(2)/65.94; ld = ln(2)/6.007
show('Tc tmax h', ln(ld/lp)/(ld-lp)); show('Ad/Ap', ld/(ld-lp))
show('decay F18 65 min', 2**(-65/109.77)); A = 370*2**(-65/109.77); show('p10 A MBq', A)
show('p10 conc/g kBq', A*1e3/80e3); show('p10 SUV', 14/(A*1e3/80e3)); show('p10 SUV nodecay', 14/(370e3/80e3))
show('p10 under %', (1-(14/(370e3/80e3))/(14/(A*1e3/80e3)))*100)
# Y90: mean beta E 0.9337 MeV, T 64.05 h
E = 1e9*64.05*3600/ln(2)*0.9337*1.602177e-13; show('Y90 J per GBq (Gy kg/GBq)', E)
show('p11 lung GBq', 0.08*2); show('p11 liver GBq', 2*0.92)
show('p11 liver Gy', 50*1.84/1.6); show('p11 lung Gy', 50*0.16/1.0)
r0 = 0.05*3700/1000; tot = r0*ln(2)**-1*120/1; 
show('p12 r0 mSv/h', r0); show('p12 total', r0*(1/ln(2))*120); show('p12 occupancy', r0*(1/ln(2))*120*0.25)
show('p12 A max GBq', 3.7*5/(r0*(1/ln(2))*120*0.25))
show('FDG 370 mSv', 0.019*370); show('MDP 740 mSv', 0.0057*740)
show('HVL Pb 511 mm (mu=0.168? approx 0.17 cm2/g)', ln(2)/(0.17*11.35)*10)
